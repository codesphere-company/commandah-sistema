-- Delivery fase 1, etapa 2 (15/12/2026): sinal de vida dos aparelhos, token das plataformas e agendamentos.
-- Plano: docs/superpowers/plans/2026-12-15-delivery-fase1-etapa2.md (Task 1).

-- Último sinal de vida de um aparelho com o Commandah aberto. Sem sinal há 2 min o servidor não aceita
-- pedido sozinho (ninguém veria o pedido aceito).
alter table public.delivery_config add column if not exists sinal_em timestamptz;

-- Token de acesso das plataformas (um por app/ambiente, não por estabelecimento). Só o servidor lê.
create table if not exists public.delivery_tokens (
  plataforma text not null check (plataforma in ('ifood', '99food', 'keeta', 'rappi')),
  ambiente   text not null check (ambiente in ('producao', 'teste')),
  token      text not null,
  expira_em  timestamptz not null,
  primary key (plataforma, ambiente)
);
alter table public.delivery_tokens enable row level security;
revoke all on public.delivery_tokens from public, anon, authenticated;
-- sem policy: só service role.

-- Sinal de vida: chamado a cada 60 s por aparelho logado com a tela de delivery liberada.
-- Linha nova nasce com aceite manual: a tela Configurar (etapa 4) é quem liga o automático.
create or replace function public.delivery_sinal()
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare v_tenant text := public.current_tenant_id();
begin
  if v_tenant is null then
    raise exception 'sem estabelecimento';
  end if;
  insert into public.delivery_config (tenant_id, aceite, sinal_em)
  values (v_tenant, 'manual', now())
  on conflict (tenant_id) do update set sinal_em = excluded.sinal_em;
end;
$function$;
revoke all on function public.delivery_sinal() from public, anon;
grant execute on function public.delivery_sinal() to authenticated;

-- Agendamentos: busca de pedidos a cada 30 s (só com loja ligada) e limpeza diária.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    execute $q$select cron.schedule('delivery-buscar', '30 seconds', $cmd$
      select net.http_post(
        url := 'https://ezfoymdesmarpunmixbs.supabase.co/functions/v1/delivery',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-segredo', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'delivery_segredo'), '')),
        body := '{"rota":"buscar"}'::jsonb,
        timeout_milliseconds := 25000)
      where exists (select 1 from public.delivery_lojas where ligado)
    $cmd$)$q$;
    execute $q$select cron.schedule('delivery-limpar', '10 4 * * *', $cmd$
      delete from public.delivery_eventos where recebido_em < now() - interval '7 days';
      update public.delivery_pedidos set bruto = null where bruto is not null and criado_em < now() - interval '90 days';
    $cmd$)$q$;
  else
    raise notice 'pg_cron/pg_net indisponivel: agendamentos do delivery nao criados (banco local)';
  end if;
end
$$;
