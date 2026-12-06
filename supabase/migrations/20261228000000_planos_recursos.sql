-- Trava por plano (06/12/2026, decisão do dono; plano estratégico item 2).
-- Planos: balcao < salao < clube. Adicionais (qualquer plano): nfce, whatsapp, tef, caixa_extra.
--   comandas, garcom, financeiro, fiado (simples), delivery : Salão
--   nfce                                                    : Salão (ou adicional no Balcão)
--   cobranca (cota, cobrança automática, Pix do fiado)      : Clube
--   whatsapp                                                : Clube (incluso) ou adicional
--   tef                                                     : adicional em qualquer plano
-- Plano antigo/fora da lista ('isento', 'teste', 'pro'): libera tudo. 'padrao' (antigo, sem Pro) vale como Balcão.
-- Assinatura suspensa ou cancelada: nada pago liberado. Sem linha em assinaturas: libera (o navegador faz igual).
-- A tabela de recursos é espelhada em assets/js/core/planos.js (mesma regra no navegador).

alter table public.assinaturas add column if not exists adicionais text[] not null default '{}';
do $$ begin
  alter table public.assinaturas add constraint assinaturas_adicionais_validos
    check (adicionais <@ array['nfce', 'whatsapp', 'tef', 'caixa_extra']::text[]);
exception when duplicate_object then null; end $$;

create or replace function public.plano_libera(p_tenant text, p_recurso text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plano text; v_sit text; v_adic text[]; v_nivel int; v_min int; v_adicional text;
begin
  select a.plano, a.situacao, a.adicionais into v_plano, v_sit, v_adic from public.assinaturas a where a.tenant_id = p_tenant;
  if not found then return true; end if; -- sem assinatura (não acontece pelo cadastro): igual ao navegador, não trava
  if v_sit in ('suspensa', 'cancelada') then return false; end if;
  v_nivel := case v_plano when 'balcao' then 0 when 'padrao' then 0 when 'salao' then 1 when 'clube' then 2 else null end;
  if v_nivel is null then return true; end if; -- isento, teste, pro: tudo
  v_min := case p_recurso
    when 'comandas' then 1 when 'garcom' then 1 when 'financeiro' then 1 when 'fiado' then 1 when 'delivery' then 1
    when 'nfce' then 1 when 'cobranca' then 2 when 'whatsapp' then 2
    else null end;
  v_adicional := case p_recurso when 'nfce' then 'nfce' when 'whatsapp' then 'whatsapp' when 'tef' then 'tef' else null end;
  if v_min is not null and v_nivel >= v_min then return true; end if;
  if v_adicional is not null and v_adicional = any(coalesce(v_adic, '{}')) then return true; end if;
  return v_min is null and v_adicional is null; -- recurso desconhecido: não trava
end
$$;
revoke all on function public.plano_libera(text, text) from public, anon, authenticated;
grant execute on function public.plano_libera(text, text) to service_role;

-- Para o navegador: plano, adicionais e situação do estabelecimento de quem está logado.
create or replace function public.meu_plano_info()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('plano', a.plano, 'situacao', a.situacao, 'adicionais', to_jsonb(coalesce(a.adicionais, '{}')))
    from public.assinaturas a where a.tenant_id = public.current_tenant_id();
$$;
revoke all on function public.meu_plano_info() from public, anon;
grant execute on function public.meu_plano_info() to authenticated;

-- WhatsApp passa a seguir a regra dos planos (antes: plano 'pro' ou 'isento').
create or replace function public.whatsapp_plano_pro(p_tenant text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.plano_libera(p_tenant, 'whatsapp');
$$;
