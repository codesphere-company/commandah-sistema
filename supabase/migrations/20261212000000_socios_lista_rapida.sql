-- 01/12/2026 (CPU do Supabase): members_list() levava ~2,1 s por chamada (3,4 s medidos com EXPLAIN ANALYZE
-- para 1.609 sócios) no caminho do garçom sem caixa. Causa: "(jsonb_populate_record(...)).*" no SELECT faz o
-- Postgres avaliar a função (e o jsonb_each por dentro) UMA VEZ POR COLUNA da tabela (~27 vezes por sócio).
-- Com CROSS JOIN LATERAL o registro é montado uma vez só: 98 ms medidos. Mesma correção em
-- member_dependents_list(). Regras de papel, colunas entregues e ordem continuam iguais; os grants
-- existentes ficam (CREATE OR REPLACE não mexe neles).

create or replace function public.members_list(p_id text default null, p_so_com_saldo boolean default false)
returns setof public.members
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_papel text := public.current_staff_role();
  v_inteiro boolean;
begin
  if v_tenant is null or v_papel is null or v_papel not in ('owner', 'admin', 'caixa', 'garcom') then
    raise exception 'sem permissao' using errcode = '42501';
  end if;
  v_inteiro := public.lgpd_le_cadastro_inteiro();
  if v_inteiro then
    return query
      select m.* from public.members m
       where m.tenant_id = v_tenant
         and (p_id is null or m.id = p_id)
         and (not p_so_com_saldo or m.debt <> 0 or m.debt_release is not null)
       order by m.id;
  else
    return query
      select r.*
        from public.members m
        cross join lateral jsonb_populate_record(null::public.members,
               (select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(m)) e
                 where e.key in ('id', 'tenant_id', 'name', 'code', 'kind', 'debt', 'credit_limit', 'active',
                                 'archived', 'debt_release', 'anonymized_at', 'created_at', 'updated_at'))
               || jsonb_build_object('tags', '[]'::jsonb, 'points_history', '[]'::jsonb, 'points', 0, 'marketing_opt_in', false)) r
       where m.tenant_id = v_tenant
         and (p_id is null or m.id = p_id)
         and (not p_so_com_saldo or m.debt <> 0 or m.debt_release is not null)
       order by m.id;
  end if;
end;
$function$;

create or replace function public.member_dependents_list(p_member_id text default null)
returns setof public.member_dependents
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_papel text := public.current_staff_role();
  v_inteiro boolean;
begin
  if v_tenant is null or v_papel is null or v_papel not in ('owner', 'admin', 'caixa', 'garcom') then
    raise exception 'sem permissao' using errcode = '42501';
  end if;
  v_inteiro := public.lgpd_le_cadastro_inteiro();
  return query
    -- Garçom sem caixa: só as colunas da lista (coluna nova vem nula até entrar aqui).
    select r.*
      from public.member_dependents d
      cross join lateral jsonb_populate_record(null::public.member_dependents,
             case when v_inteiro then to_jsonb(d)
                  else (select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(d)) e
                         where e.key in ('id', 'tenant_id', 'member_id', 'name', 'relationship', 'can_order',
                                         'created_at', 'updated_at'))
             end) r
     where d.tenant_id = v_tenant
       and (p_member_id is null or d.member_id = p_member_id)
     order by d.id;
end;
$function$;
