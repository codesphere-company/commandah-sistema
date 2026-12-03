-- Notas de compra: "Tratar no sistema" (03/12/2026, pedido do dono).
-- Nota emitida antes da data de início fica "tratada fora" (só consulta). O administrador pode trazer uma nota
-- específica de volta para o sistema (conferir, estoque, contas). A marca tratar_no_sistema é permanente: salvar a
-- data de início de novo (notas_entrada_config_salvar) ou a busca completar o XML (função notas-entrada, que
-- recalcula fora) não devolvem a nota para "fora" — o gatilho abaixo segura.

alter table public.notas_entrada add column if not exists tratar_no_sistema boolean not null default false;

create or replace function public.notas_entrada_manter_no_sistema()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tratar_no_sistema then new.fora := false; end if;
  return new;
end;
$$;
revoke all on function public.notas_entrada_manter_no_sistema() from public, anon, authenticated;
drop trigger if exists notas_entrada_manter_no_sistema on public.notas_entrada;
create trigger notas_entrada_manter_no_sistema
  before insert or update on public.notas_entrada
  for each row execute function public.notas_entrada_manter_no_sistema();

create or replace function public.notas_entrada_tratar_no_sistema(p_chave text, p_por text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant text := public.current_tenant_id();
  v_nota public.notas_entrada%rowtype;
begin
  -- Mesma regra da data de início (notas_entrada_config_salvar): só dono e administrador.
  if v_tenant is null or coalesce(public.current_staff_role(), '') not in ('owner', 'admin') then
    raise exception 'sem permissao para tratar a nota no sistema';
  end if;
  select * into v_nota from public.notas_entrada where tenant_id = v_tenant and chave = p_chave for update;
  if not found then raise exception 'nota nao encontrada'; end if;
  if not v_nota.fora then return; end if; -- já está no sistema: nada a fazer
  update public.notas_entrada set tratar_no_sistema = true, fora = false
   where tenant_id = v_tenant and chave = p_chave;
  insert into public.audit_log (tenant_id, actor_name, action, entity, entity_id, meta)
  values (v_tenant, left(coalesce(nullif(trim(p_por), ''), public.current_staff_role(), ''), 80), 'Nota de compra trazida para o sistema (estava tratada fora)',
          'notas_entrada', p_chave, jsonb_build_object('numero', v_nota.numero, 'emitente', v_nota.emitente_nome, 'emissao', v_nota.emissao));
end;
$$;
revoke all on function public.notas_entrada_tratar_no_sistema(text, text) from public, anon;
grant execute on function public.notas_entrada_tratar_no_sistema(text, text) to authenticated;
