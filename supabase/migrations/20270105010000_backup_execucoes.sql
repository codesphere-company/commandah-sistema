-- 11/12/2026 (dono, tela de Backup visual A): a tela mostra quando o backup automático deu certo.
-- O workflow backup-supabase.yml grava uma linha no fim (ok = true) ou quando falha (ok = false).
-- O navegador não lê a tabela: só a função backup_ultimo() (datas, sem detalhe). Guarda 120 dias.
create table if not exists public.backup_execucoes (
  id bigserial primary key,
  feito_em timestamptz not null default now(),
  ok boolean not null,
  detalhe text
);
alter table public.backup_execucoes enable row level security;
revoke all on public.backup_execucoes from anon, authenticated;

create or replace function public.backup_ultimo()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ultimoOk', (select max(feito_em) from public.backup_execucoes where ok),
    'ultimo', (select jsonb_build_object('em', feito_em, 'ok', ok) from public.backup_execucoes order by feito_em desc limit 1)
  );
$$;
revoke all on function public.backup_ultimo() from public, anon;
grant execute on function public.backup_ultimo() to authenticated;

select cron.schedule('limpar-backup-execucoes', '25 10 * * *',
  $$delete from public.backup_execucoes where feito_em < now() - interval '120 days'$$);

-- Backups que já deram certo antes desta tabela (GitHub Actions; o agendamento das 02:37 sai horas depois).
insert into public.backup_execucoes (feito_em, ok, detalhe)
select v.em::timestamptz, true, 'run '||v.run from (values
  ('2026-12-08T18:46:03Z','48133780149'), ('2026-12-09T19:22:44Z','48384934616'), ('2026-12-10T21:17:58Z','48649504220')
) v(em, run)
where not exists (select 1 from public.backup_execucoes);
