-- Mensalidade do Commandah pelo Mercado Pago da plataforma (06/12/2026, pedido do dono: "conseguimos pelo mercado
-- pago?"; a conta é a do dono do Commandah, NÃO a da lanchonete do clube). Função: supabase/functions/mensalidade.
--   * Pix: a rotina diária abre a mensalidade 5 dias antes do vencimento; o cliente paga em Minha Assinatura.
--   * Cartão: assinatura recorrente do Mercado Pago (preapproval); cada cobrança aprovada paga a mensalidade aberta.
--   * Pagou: assinaturas.vence_em anda 1 mês e a situação volta a 'ativa'.
--   * Não pagou: 'atrasada' depois do vencimento; 'suspensa' depois de tolerancia_dias (padrão 7, escolha do Claude
--     confirmada pelo dono). Suspensa: plano_libera() trava os recursos pagos; o caixa e a ficha seguem funcionando.
--   * Plano isento/teste/pro (fora da tabela): não gera mensalidade.
-- Valor: assinaturas.valor_centavos (fundador, combinado) ou a tabela de 05/12: Balcão 149, Salão 299, Clube 499;
-- adicionais NFC-e 79, WhatsApp 59 (incluso no Clube), TEF 49, caixa extra 29.

alter table public.assinaturas add column if not exists valor_centavos int check (valor_centavos is null or valor_centavos between 100 and 10000000);
alter table public.assinaturas add column if not exists forma text not null default 'pix';
alter table public.assinaturas add column if not exists mp_assinatura_id text;
alter table public.assinaturas add column if not exists tolerancia_dias int not null default 7 check (tolerancia_dias between 0 and 60);
do $$ begin
  alter table public.assinaturas add constraint assinaturas_forma_valida check (forma in ('pix', 'cartao'));
exception when duplicate_object then null; end $$;

create table if not exists public.mensalidades (
  id            bigint generated always as identity primary key,
  tenant_id     text not null references public.tenant_owners(tenant_id) on delete cascade,
  vence_em      date not null,
  valor_centavos int not null check (valor_centavos > 0),
  situacao      text not null default 'pendente' check (situacao in ('pendente', 'paga', 'cancelada')),
  mp_pagamento_id text,
  pix_copia     text,
  pix_qr        text,
  pix_expira_em timestamptz,
  forma_paga    text,
  pago_em       timestamptz,
  criada_em     timestamptz not null default now(),
  unique (tenant_id, vence_em)
);
create index if not exists mensalidades_pendentes on public.mensalidades (tenant_id) where situacao = 'pendente';
alter table public.mensalidades enable row level security;
revoke all on public.mensalidades from public, anon, authenticated;
grant select, insert, update on public.mensalidades to service_role;

create or replace function public.assinatura_valor(p_tenant text)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(a.valor_centavos,
    case a.plano when 'balcao' then 14900 when 'padrao' then 14900 when 'salao' then 29900 when 'clube' then 49900 else null end
    + case when 'nfce' = any(a.adicionais) and a.plano in ('balcao', 'padrao') then 7900 else 0 end
    + case when 'whatsapp' = any(a.adicionais) and a.plano <> 'clube' then 5900 else 0 end
    + case when 'tef' = any(a.adicionais) then 4900 else 0 end
    + case when 'caixa_extra' = any(a.adicionais) then 2900 else 0 end)
  from public.assinaturas a where a.tenant_id = p_tenant;
$$;

-- Paga a mensalidade (aviso do Mercado Pago já conferido na API). Idempotente: a segunda vez não anda o vencimento.
create or replace function public.mensalidade_paga(p_id bigint, p_mp_id text, p_forma text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare v_m public.mensalidades;
begin
  update public.mensalidades set situacao = 'paga', mp_pagamento_id = p_mp_id, forma_paga = p_forma, pago_em = now(),
         pix_copia = null, pix_qr = null
   where id = p_id and situacao = 'pendente' returning * into v_m;
  if not found then return false; end if;
  update public.assinaturas
     set vence_em = (greatest(coalesce(vence_em, v_m.vence_em), v_m.vence_em) + interval '1 month')::date,
         situacao = case when situacao in ('atrasada', 'suspensa', 'teste') then 'ativa' else situacao end,
         atualizado_em = now()
   where tenant_id = v_m.tenant_id;
  return true;
end
$$;

-- Rotina diária (cron): abre a mensalidade do próximo vencimento e marca atrasada/suspensa.
create or replace function public.mensalidades_rotina()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_abertas int := 0; v_atrasadas int := 0; v_suspensas int := 0; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  with novas as (
    insert into public.mensalidades (tenant_id, vence_em, valor_centavos)
    select a.tenant_id, a.vence_em, public.assinatura_valor(a.tenant_id)
      from public.assinaturas a
     where a.plano in ('balcao', 'padrao', 'salao', 'clube') and a.situacao in ('ativa', 'atrasada', 'suspensa')
       and a.vence_em is not null and a.vence_em - 5 <= v_hoje and coalesce(public.assinatura_valor(a.tenant_id), 0) > 0
    on conflict (tenant_id, vence_em) do nothing returning 1)
  select count(*) into v_abertas from novas;

  with s as (
    update public.assinaturas a set situacao = 'suspensa', atualizado_em = now()
     where a.plano in ('balcao', 'padrao', 'salao', 'clube') and a.situacao in ('ativa', 'atrasada')
       and a.vence_em is not null and v_hoje > a.vence_em + a.tolerancia_dias returning 1)
  select count(*) into v_suspensas from s;

  with t as (
    update public.assinaturas a set situacao = 'atrasada', atualizado_em = now()
     where a.plano in ('balcao', 'padrao', 'salao', 'clube') and a.situacao = 'ativa'
       and a.vence_em is not null and v_hoje > a.vence_em returning 1)
  select count(*) into v_atrasadas from t;

  return jsonb_build_object('abertas', v_abertas, 'atrasadas', v_atrasadas, 'suspensas', v_suspensas);
end
$$;

revoke all on function public.assinatura_valor(text), public.mensalidade_paga(bigint, text, text), public.mensalidades_rotina()
  from public, anon, authenticated;
grant execute on function public.assinatura_valor(text), public.mensalidade_paga(bigint, text, text), public.mensalidades_rotina()
  to service_role;

-- O navegador também recebe o vencimento (faixa "mensalidade vencida").
create or replace function public.meu_plano_info()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('plano', a.plano, 'situacao', a.situacao, 'adicionais', to_jsonb(coalesce(a.adicionais, '{}')),
                            'vence_em', a.vence_em, 'tolerancia_dias', a.tolerancia_dias)
    from public.assinaturas a where a.tenant_id = public.current_tenant_id();
$$;

-- Rotina às 07:10 de Brasília (10:10 UTC). O segredo vem do Vault (mensalidade_segredo), como o da cobranca.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule('mensalidades') where exists (select 1 from cron.job where jobname = 'mensalidades');
    perform cron.schedule('mensalidades', '10 10 * * *', $c$
      select net.http_post(
        url := 'https://ezfoymdesmarpunmixbs.supabase.co/functions/v1/mensalidade',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-segredo', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'mensalidade_segredo'), '')),
        body := '{"acao":"rotina"}'::jsonb);
    $c$);
  end if;
end $$;
