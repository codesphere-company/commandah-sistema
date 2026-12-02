-- 02/12/2026: fiado de comanda reaberta e fechada de novo sumia da Conta Corrente.
-- O fechamento grava o lançamento com id fixo por venda ('<venda>-fiado', '-credito', '-troco', para nova
-- tentativa não duplicar). Reabrir estorna essa linha, mas ela continua na tabela; no segundo fechamento o
-- "on conflict (id) do nothing" descartava o lançamento novo. Agora cada reabertura soma '-r<n>' ao id.
-- O resto dos corpos é o de 20261117000000_conferencia_no_servidor.sql, sem mudança.
-- ROLLBACK: recriar as duas funções de 20261117000000.

create or replace function public.close_sale(p_sale_id text, p_existing boolean, p_sale_patch jsonb, p_debt_entries jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tenant text;
  v_result jsonb;
  v_current jsonb;
  v_sale jsonb;
  v_debt jsonb := coalesce(p_debt_entries, '[]'::jsonb);
  v_garcom boolean := public.current_staff_role() = 'garcom';
  v_credito numeric;
  v_r jsonb;
  v_sufixo text := '';
begin
  if not public.pode_vender() then
    raise exception 'sem permissao para fechar venda';
  end if;

  -- 08/11 (pedido do dono): garçom não fecha fiado nem recebe pendência do sócio. O único
  -- lançamento aceito dele é o uso de crédito desta venda, como o finalizeSale do site monta
  -- (vendas/pagamento.js): id '<venda>-credito', type 'debt', sale_id da própria venda.
  -- Valor e sócio são conferidos mais abaixo, depois do recibo (nova tentativa não é recusada).
  if v_garcom and (
       jsonb_typeof(v_debt) <> 'array'
       or jsonb_array_length(v_debt) > 1
       or exists (select 1 from jsonb_array_elements(v_debt) e
                   where jsonb_typeof(e) <> 'object'
                      or e->>'id' is distinct from p_sale_id || '-credito'
                      or e->>'type' is distinct from 'debt'
                      or coalesce(nullif(e->>'sale_id', ''), p_sale_id) is distinct from p_sale_id)) then
    raise exception 'garcom nao fecha fiado' using errcode = '42501';
  end if;

  v_tenant := public.current_tenant_id();
  if v_tenant is null then
    raise exception 'sem tenant resolvido para o usuario atual';
  end if;

  if p_sale_id is null or length(p_sale_id) = 0 then
    raise exception 'p_sale_id obrigatorio';
  end if;

  if p_sale_patch is null or jsonb_typeof(p_sale_patch) <> 'object' then
    raise exception 'p_sale_patch deve ser um objeto JSON';
  end if;

  -- M9: lançamentos do sócio validados antes de gravar qualquer coisa.
  if jsonb_typeof(v_debt) <> 'array' or jsonb_array_length(v_debt) > 20 then
    raise exception 'lancamentos de fiado invalidos';
  end if;
  if exists (select 1 from jsonb_array_elements(v_debt) e
              where jsonb_typeof(e) <> 'object'
                 or coalesce(e->>'id', '') = '' or coalesce(e->>'member_id', '') = ''
                 or coalesce(e->>'type', '') not in ('debt', 'payment')
                 or jsonb_typeof(e->'value') <> 'number' or (e->>'value')::numeric <= 0) then
    raise exception 'lancamento de fiado invalido';
  end if;
  if exists (select 1 from jsonb_array_elements(v_debt) e
              where not exists (select 1 from public.members m where m.id = e->>'member_id' and m.tenant_id = v_tenant)) then
    raise exception 'socio do lancamento nao encontrado';
  end if;

  insert into public.sale_close_receipts (tenant_id, sale_id)
  values (v_tenant, p_sale_id)
  on conflict (tenant_id, sale_id) do nothing;

  select result into v_result
    from public.sale_close_receipts
   where tenant_id = v_tenant and sale_id = p_sale_id
   for update;

  if v_result is not null then
    return v_result; -- retry idempotente: ja foi processado (com os lancamentos), nao repete
  end if;

  select data into v_current
    from public.sales
   where tenant_id = v_tenant and id = p_sale_id and deleted_at is null
   for update;

  -- A4 (20261103000000): venda ja fechada sem recibo so e regravada por dono/admin.
  if v_current is not null and coalesce(v_current->>'status', '') = 'closed' and not public.is_admin_like() then
    raise exception 'esta venda ja esta fechada' using errcode = '42501';
  end if;

  if p_existing then
    if v_current is null then
      raise exception 'venda % nao encontrada para atualizar', p_sale_id;
    end if;
    v_sale := v_current || p_sale_patch || jsonb_build_object('id', p_sale_id);
  else
    v_sale := p_sale_patch || jsonb_build_object('id', p_sale_id);
  end if;

  -- 08/11 (pedido do dono): nem pagamento 'fiado' sem lançamento. Mesmo critério do
  -- methodBucket do site (assets/js/core/config.js): só method = 'fiado' cai no grupo fiado.
  -- Confere a venda já juntada, para pegar também os pagamentos que vieram da venda gravada.
  if v_garcom
     and exists (select 1 from jsonb_array_elements(
                   case when jsonb_typeof(v_sale->'payments') = 'array' then v_sale->'payments' else '[]'::jsonb end) p
                  where p->>'method' = 'fiado') then
    raise exception 'garcom nao fecha fiado' using errcode = '42501';
  end if;

  -- 08/11 (pedido do dono): o uso de crédito do garçom só consome crédito que o sócio da venda
  -- já tem (members.debt negativo = crédito, como memberAvailableCredit no site). Nunca cria
  -- nem aumenta dívida.
  if v_garcom and jsonb_array_length(v_debt) = 1 then
    if (v_debt->0->>'member_id') is distinct from (v_sale->>'memberId') then
      raise exception 'garcom nao fecha fiado' using errcode = '42501';
    end if;
    select greatest(0, -coalesce(m.debt, 0)) into v_credito
      from public.members m
     where m.id = v_debt->0->>'member_id' and m.tenant_id = v_tenant
       for update;
    if coalesce(v_credito, 0) + 0.005 < (v_debt->0->>'value')::numeric then
      raise exception 'garcom nao fecha fiado' using errcode = '42501';
    end if;
  end if;

  -- Item 4 (auditoria 11/11): cancelar item que estava ativo (por lineId) ou a venda inteira
  -- exige 'cancelar-comanda'. Compara a venda já juntada com a gravada.
  if public._venda_cancela(v_current, v_sale) and not public.tem_permissao('cancelar-comanda') then
    raise exception 'sem permissao para cancelar' using errcode = '42501';
  end if;

  -- Item 4 (auditoria 11/11): conferência na passagem para fechada, depois do recibo (nova
  -- tentativa devolve o resultado gravado sem conferir de novo) e antes de gravar venda e
  -- lançamentos. Crédito antes = saldo do sócio lido (for update) antes de inserir os lançamentos
  -- desta venda. Venda já fechada (regravação do admin) mantém a marca gravada em v_current.
  -- Recusada (barrar ligado e divergência que não é só preco_abaixo), a exceção desfaz tudo,
  -- recibo incluído: a próxima tentativa confere de novo.
  v_r := public.venda_conferencia_aplicar(v_tenant, p_sale_id, v_sale, v_current);
  if (v_r->>'recusar')::boolean then
    raise exception 'venda_divergente' using errcode = '42501', detail = (v_r->'divergencias')::text;
  end if;
  v_sale := v_r->'venda';

  insert into public.sales as s (tenant_id, id, data)
  values (v_tenant, p_sale_id, v_sale)
  on conflict (tenant_id, id) do update
    set data = excluded.data, updated_at = now(), deleted_at = null, version = s.version + 1;

  -- M9: fiado/crédito da venda na mesma transação. O gatilho recalc_member_debt atualiza a dívida.
  -- 02/12: comanda reaberta fecha de novo com id próprio ('<venda>-fiado-r1'). O da primeira vez ficou
  -- estornado na tabela e o on conflict descartava o lançamento novo (o fiado sumia da conta).
  if jsonb_typeof(v_current->'reopenHistory') = 'array' and jsonb_array_length(v_current->'reopenHistory') > 0 then
    v_sufixo := '-r' || jsonb_array_length(v_current->'reopenHistory');
  end if;
  insert into public.member_debt_entries (id, tenant_id, member_id, type, value, reason, info, method, sale_id, created_by, at)
  select (e->>'id') || v_sufixo, v_tenant, e->>'member_id', e->>'type', (e->>'value')::numeric,
         nullif(e->>'reason', ''), nullif(e->>'info', ''), nullif(e->>'method', ''),
         coalesce(nullif(e->>'sale_id', ''), p_sale_id), nullif(e->>'created_by', ''),
         coalesce((e->>'at')::timestamptz, now())
    from jsonb_array_elements(v_debt) e
  on conflict (id) do nothing;

  update public.sale_close_receipts
     set result = v_sale
   where tenant_id = v_tenant and sale_id = p_sale_id;

  return v_sale;
end;
$function$
;

create or replace function public._venda_credito_antes(p_tenant text, p_sale_id text, p_member text)
returns numeric
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_credito numeric;
  v_usado numeric;
begin
  if nullif(p_member, '') is null then return 0; end if;
  select greatest(0, -coalesce(m.debt, 0)) into v_credito
    from public.members m
   where m.tenant_id = p_tenant and m.id = p_member
     for update;
  if not found then return 0; end if;
  select coalesce(sum(d.value), 0) into v_usado
    from public.member_debt_entries d
   where d.tenant_id = p_tenant and d.member_id = p_member
     and (d.id = p_sale_id || '-credito' or (d.sale_id = p_sale_id and starts_with(d.id, p_sale_id || '-credito-r'))) and d.type = 'debt' and not d.reversed;
  return v_credito + v_usado;
end;
$function$;
