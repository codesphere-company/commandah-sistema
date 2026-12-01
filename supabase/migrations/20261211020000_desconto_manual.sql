-- Desconto manual na cobrança (pedido do dono, 01/12/2026): a conferência no servidor aceita desconto sem cupom quando a
-- venda diz discountKind = 'manual' e quem deu (discountBy), até o valor dos itens. O resto da função é o mesmo
-- (copiado da versão em produção com pg_get_functiondef em 01/12).
CREATE OR REPLACE FUNCTION public.venda_conferir(p_tenant text, p_sale jsonb, p_credito_antes numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_achados jsonb := '[]'::jsonb;
  v_produtos jsonb;
  v_cupons jsonb;
  v_settings jsonb;
  v_items jsonb;
  v_pagtos jsonb;
  v_item jsonb;
  v_prod jsonb;
  v_ref text;
  v_preco numeric;
  v_piso numeric;
  v_tam jsonb;
  v_liberado boolean;
  v_soma numeric := 0;
  v_tem_subtotal boolean;
  v_subtotal numeric;
  v_base numeric;
  v_desc numeric := public._num_json(p_sale -> 'discount');
  v_staff numeric := public._num_json(p_sale -> 'staffDiscount');
  v_credito numeric := public._num_json(p_sale -> 'creditApplied');
  v_pago numeric := 0;
  v_cupom jsonb;
  v_codigo text := nullif(p_sale ->> 'couponCode', '');
  v_hoje text := to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD');
  v_limite numeric;
  v_valor numeric;
  v_kind text;
  v_pct numeric;
begin
  v_produtos := (select value from public.app_data where tenant_id = p_tenant and key = 'cantina2:products');
  v_cupons   := (select value from public.app_data where tenant_id = p_tenant and key = 'cantina2:coupons');
  v_settings := (select value from public.app_data where tenant_id = p_tenant and key = 'cantina2:settings');
  if v_produtos is null or jsonb_typeof(v_produtos) <> 'array' then v_produtos := '[]'::jsonb; end if;
  if v_cupons is null or jsonb_typeof(v_cupons) <> 'array' then v_cupons := '[]'::jsonb; end if;
  if v_settings is null or jsonb_typeof(v_settings) <> 'object' then v_settings := '{}'::jsonb; end if;

  v_items := p_sale -> 'items';
  if v_items is null or jsonb_typeof(v_items) <> 'array' then v_items := '[]'::jsonb; end if;
  v_pagtos := p_sale -> 'payments';
  if v_pagtos is null or jsonb_typeof(v_pagtos) <> 'array' then v_pagtos := '[]'::jsonb; end if;

  for v_item in select e from jsonb_array_elements(v_items) e
                 where jsonb_typeof(e) = 'object' and coalesce(e -> 'canceled', 'false'::jsonb) <> 'true'::jsonb
  loop
    v_ref := coalesce(nullif(v_item ->> 'lineId', ''), v_item ->> 'name');
    v_soma := v_soma + public._num_json(v_item -> 'price') * public._num_json(v_item -> 'qty');

    v_prod := null;
    if nullif(v_item ->> 'productId', '') is not null then
      select p into v_prod from jsonb_array_elements(v_produtos) p
       where p ->> 'id' = v_item ->> 'productId' limit 1;
    end if;
    if v_prod is null then
      v_achados := v_achados || jsonb_build_object('codigo', 'produto_desconhecido', 'item', v_ref, 'esperado', null, 'recebido', null);
      continue;
    end if;

    -- Piso do item. Produto com tamanhos (grade): product.sizes Ã© objeto { <sizeId>: { price,
    -- active, channels } } (sizesForChannel em core/opcoes.js). Item com customization.sizeId de
    -- um tamanho do produto: o piso Ã© o preÃ§o desse tamanho. Sem isso: o menor entre product.price
    -- e os preÃ§os dos tamanhos ativos. "Alterar em lote â€º preÃ§o" muda sÃ³ product.price, e o
    -- tamanho menor nÃ£o pode virar preco_abaixo por isso (revisÃ£o final, item 4 da auditoria 11/11).
    v_piso := public._num_json(v_prod -> 'price');
    if jsonb_typeof(v_prod -> 'sizes') = 'object' then
      v_tam := v_prod -> 'sizes' -> (v_item #>> '{customization,sizeId}');
      if nullif(v_item #>> '{customization,sizeId}', '') is not null
         and jsonb_typeof(v_tam) = 'object' and jsonb_typeof(v_tam -> 'price') = 'number' then
        v_piso := public._num_json(v_tam -> 'price');
      else
        select least(v_piso, min(public._num_json(t.value -> 'price'))) into v_piso
          from jsonb_each(v_prod -> 'sizes') t
         where jsonb_typeof(t.value) = 'object'
           and coalesce(t.value -> 'active', 'true'::jsonb) <> 'false'::jsonb
           and jsonb_typeof(t.value -> 'price') = 'number';
        v_piso := coalesce(v_piso, public._num_json(v_prod -> 'price'));
      end if;
    end if;
    if jsonb_typeof(v_item -> 'weight') = 'object' then
      -- Item pesado: o piso vale para o preÃ§o por kg, salvo liberaÃ§Ã£o.
      v_preco := public._num_json(v_item -> 'weight' -> 'pricePerKg');
      if v_preco < v_piso - 0.01 then
        v_liberado := exists (
          select 1 from public.audit_log a
           where a.tenant_id = p_tenant and a.entity = 'product' and a.entity_id = v_item ->> 'productId'
             and a.at >= now() - interval '24 hours'
             and abs(public._num_json(a.meta -> 'price') - v_preco) <= 0.01
        );
        if not v_liberado and coalesce(v_item -> 'weight' -> 'override', 'null'::jsonb) not in ('null'::jsonb, 'false'::jsonb) then
          v_liberado := exists (
            select 1 from public.tenant_staff s
             where s.tenant_id = p_tenant and s.id = v_item ->> 'addedById'
               and s.active = true and s.role = 'admin'
          );
        end if;
        if not v_liberado then
          v_achados := v_achados || jsonb_build_object('codigo', 'preco_abaixo', 'item', v_ref, 'esperado', v_piso, 'recebido', v_preco);
        end if;
      end if;
    else
      v_preco := public._num_json(v_item -> 'price');
      if v_preco < v_piso - 0.01 then
        v_achados := v_achados || jsonb_build_object('codigo', 'preco_abaixo', 'item', v_ref, 'esperado', v_piso, 'recebido', v_preco);
      end if;
    end if;
  end loop;

  -- Taxa de entrega do delivery: draftTotal() (vendas/venda.js) soma deliveryFee ao subtotal
  -- que o pagamento grava, entÃ£o entra na soma (revisÃ£o final, item 4 da auditoria 11/11).
  v_soma := v_soma + public._num_json(p_sale -> 'deliveryFee');

  -- Subtotal declarado x soma dos itens (sÃ³ confere se a venda traz subtotal).
  v_tem_subtotal := jsonb_typeof(p_sale -> 'subtotal') in ('number', 'string');
  v_subtotal := public._num_json(p_sale -> 'subtotal');
  if v_tem_subtotal and abs(v_soma - v_subtotal) > 0.01 then
    v_achados := v_achados || jsonb_build_object('codigo', 'subtotal', 'item', null, 'esperado', v_soma, 'recebido', v_subtotal);
  end if;
  v_base := case when v_tem_subtotal then v_subtotal else v_soma end;

  -- Cupom: existe, estÃ¡ ativo e na validade, e o desconto cabe no limite.
  -- 01/12 (dono): desconto manual em R$ ou %, dado por administrador (ou autorizado com o PIN dele). A venda leva
  -- discountKind = 'manual' e discountBy; vale até o valor dos itens. Sem cupom, não é divergência de cupom.
  if v_desc > 0.01 and coalesce(p_sale ->> 'discountKind', '') = 'manual' then
    if coalesce(nullif(trim(p_sale ->> 'discountBy'), ''), '') = '' or v_desc > v_base + 0.01 then
      v_achados := v_achados || jsonb_build_object('codigo', 'desconto_manual', 'item', null, 'esperado', v_base, 'recebido', v_desc);
    end if;
  elsif v_desc > 0.01 then
    select c into v_cupom from jsonb_array_elements(v_cupons) c
     where v_codigo is not null and c ->> 'code' = v_codigo limit 1;
    if v_cupom is null
       or coalesce(v_cupom -> 'active', 'false'::jsonb) <> 'true'::jsonb
       or (coalesce(v_cupom ->> 'startDate', '') <> '' and v_cupom ->> 'startDate' > v_hoje)
       or (coalesce(v_cupom ->> 'endDate', '') <> '' and v_cupom ->> 'endDate' < v_hoje) then
      v_achados := v_achados || jsonb_build_object('codigo', 'cupom', 'item', null, 'esperado', null, 'recebido', v_desc);
    else
      v_valor := public._num_json(v_cupom -> 'value');
      if v_cupom ->> 'type' = 'percent' then
        v_limite := round(v_base * v_valor) / 100;
      else
        v_limite := least(v_base, v_valor);
      end if;
      if v_desc > v_limite + 0.01 then
        v_achados := v_achados || jsonb_build_object('codigo', 'cupom', 'item', null, 'esperado', v_limite, 'recebido', v_desc);
      end if;
    end if;
  end if;

  -- Desconto de colaborador: cliente tem que ser colaborador e o valor cabe no percentual.
  if v_staff > 0.01 then
    if jsonb_typeof(v_settings -> 'staffDiscountPct') in ('number', 'string') then
      v_pct := public._num_json(v_settings -> 'staffDiscountPct');
    else
      v_pct := 20;
    end if;
    v_pct := greatest(0, least(100, v_pct));
    v_limite := round(v_base * v_pct / 100, 2);
    select m.kind into v_kind from public.members m
     where m.tenant_id = p_tenant and m.id = p_sale ->> 'memberId';
    if v_kind is distinct from 'colaborador' or v_staff > v_limite + 0.01 then
      v_achados := v_achados || jsonb_build_object('codigo', 'desconto_colaborador', 'item', null,
        'esperado', case when v_kind is distinct from 'colaborador' then 0 else v_limite end, 'recebido', v_staff);
    end if;
  end if;

  -- CrÃ©dito usado x saldo antes da venda.
  if v_credito > coalesce(p_credito_antes, 0) + 0.01 then
    v_achados := v_achados || jsonb_build_object('codigo', 'credito', 'item', null,
      'esperado', coalesce(p_credito_antes, 0), 'recebido', v_credito);
  end if;

  -- Pagamento: os parciais jÃ¡ estÃ£o em payments; o serviÃ§o fica fora do piso.
  select coalesce(sum(public._num_json(e -> 'amount')), 0) into v_pago
    from jsonb_array_elements(v_pagtos) e where jsonb_typeof(e) = 'object';
  v_limite := v_base - v_staff - v_desc - v_credito;
  if v_pago < v_limite - 0.01 then
    v_achados := v_achados || jsonb_build_object('codigo', 'pagamento_abaixo', 'item', null, 'esperado', v_limite, 'recebido', v_pago);
  end if;

  return v_achados;
end;
$function$;
