-- =====================================================================
-- Garçom que opera o caixa recebe fiado (02/12/2026).
-- A tela e tem_permissao('receber-fiado') já liberavam o garçom marcado com "Pode operar
-- caixa" (caixa por operador ligado), mas a policy de member_debt_entries só aceitava
-- owner/admin/caixa: a baixa era recusada (42501) e a tela dizia "Confira a internet".
--
-- * insert: esse garçom grava só pagamento; a permissão continua conferida pelo guard.
-- * select: vê o extrato, como já vê o cadastro (lgpd_le_cadastro_inteiro).
-- * recalc_member_debt passa a SECURITY DEFINER (o garçom não altera members). Por isso
--   confere o estabelecimento: lançamento só mexe no saldo de sócio do mesmo tenant.
-- =====================================================================
set lock_timeout = '5s';

create or replace function public.recalc_member_debt()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  target_member_id text;
  target_tenant_id text;
begin
  target_member_id := coalesce(new.member_id, old.member_id);
  target_tenant_id := coalesce(new.tenant_id, old.tenant_id);

  -- Serializa lançamentos concorrentes do mesmo sócio. O UPDATE abaixo é
  -- um comando novo, então enxerga o que o concorrente já commitou.
  perform 1 from public.members where id = target_member_id and tenant_id = target_tenant_id for update;

  update public.members
  set debt = (
        select coalesce(sum(case when type='debt' then value when type='payment' then -value else 0 end), 0)
        from public.member_debt_entries
        where member_id = target_member_id and tenant_id = target_tenant_id and not reversed
      ),
      updated_at = now()
  where id = target_member_id and tenant_id = target_tenant_id;
  return null;
end;
$function$;
-- É só gatilho: ninguém precisa chamar.
revoke all on function public.recalc_member_debt() from public, anon, authenticated;

drop policy if exists debt_entries_select_por_papel on public.member_debt_entries;
create policy debt_entries_select_por_papel
  on public.member_debt_entries
  for select
  to authenticated
  using (
    tenant_id = (select public.current_tenant_id())
    and (
      (select public.current_staff_role()) in ('owner','admin','caixa')
      or (select public.lgpd_le_cadastro_inteiro())
    )
  );

drop policy if exists debt_entries_insert_por_papel on public.member_debt_entries;
create policy debt_entries_insert_por_papel
  on public.member_debt_entries
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_tenant_id())
    and (
      (select public.current_staff_role()) in ('owner','admin','caixa')
      or (type = 'payment'
          and (select public.lgpd_le_cadastro_inteiro())
          and (select public.tem_permissao('receber-fiado')))
    )
  );

-- ROLLBACK: recriar as duas policies de 20260901000000_rls_por_papel.sql (só owner/admin/caixa),
-- recalc_member_debt como em produção antes (security invoker, sem filtro de tenant) e
-- grant execute on function public.recalc_member_debt() to authenticated;
