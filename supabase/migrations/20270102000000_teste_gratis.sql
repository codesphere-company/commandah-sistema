-- Teste grátis de 14 dias (07/12/2026, decisão do dono; spec docs/superpowers/specs/2026-12-07-teste-gratis-design.md).
--   * Cadastro sem convite cria a assinatura plano 'teste' / situação 'teste' com teste_ate = hoje + 14 (Brasília).
--   * A rotina das 07:10 passa para 'teste_vencido' quem tem teste_ate < hoje. Teste sem teste_ate (convites antigos)
--     e o clube ('isento') nunca vencem sozinhos.
--   * 'teste_vencido' = só consulta (trava em 20270102010000). Pagar a mensalidade leva a 'ativa'.
--   * Durante o teste o dono escolhe o plano (assinatura_escolher_plano) para abrir a 1ª mensalidade.
begin;

alter table public.assinaturas add column if not exists teste_ate date;
alter table public.assinaturas drop constraint if exists assinaturas_situacao_check;
alter table public.assinaturas add constraint assinaturas_situacao_check
  check (situacao in ('isento', 'teste', 'teste_vencido', 'ativa', 'atrasada', 'suspensa', 'cancelada'));

-- Limite de cadastros sem convite por endereço de internet (função cadastro, 3 por dia).
create table if not exists public.cadastro_tentativas (
  ip  text not null,
  dia date not null,
  n   int  not null default 0,
  primary key (ip, dia)
);
alter table public.cadastro_tentativas enable row level security;
revoke all on public.cadastro_tentativas from public, anon, authenticated;
grant select, insert, update, delete on public.cadastro_tentativas to service_role;

-- Mesmo corpo de cadastro_por_convite, sem convite: só a função cadastro (service_role) chama, depois do Turnstile.
create or replace function public.cadastro_teste_gratis(p_user uuid, p_nome text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
  v_slug text;
  v_tenant text;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  alfabeto constant text := '23456789abcdefghjkmnpqrstuvwxyz';
  b bytea;
  i int;
begin
  if p_user is null then raise exception 'USUARIO_AUSENTE'; end if;
  if char_length(v_nome) < 2 or char_length(v_nome) > 80 then
    raise exception 'NOME_INVALIDO: o nome precisa ter de 2 a 80 caracteres';
  end if;
  if exists (select 1 from public.tenant_owners where user_id = p_user)
     or exists (select 1 from public.tenant_staff where auth_user_id = p_user) then
    raise exception 'JA_TEM_ESTABELECIMENTO: esta conta já pertence a um estabelecimento';
  end if;

  v_slug := lower(translate(v_nome,
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'));
  v_slug := trim(both '-' from regexp_replace(v_slug, '[^a-z0-9]+', '-', 'g'));
  v_slug := trim(both '-' from left(v_slug, 40));
  if v_slug = '' then v_slug := 'estabelecimento'; end if;
  loop
    b := uuid_send(gen_random_uuid());
    v_tenant := v_slug || '-';
    foreach i in array array[0,1,2,3,4,5] loop
      v_tenant := v_tenant || substr(alfabeto, (get_byte(b, i) % 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.tenant_owners where tenant_id = v_tenant)
          and not exists (select 1 from public.app_data where tenant_id = v_tenant)
          and not exists (select 1 from public.tenant_staff where tenant_id = v_tenant);
  end loop;

  insert into public.tenant_owners (user_id, tenant_id, business_name) values (p_user, v_tenant, v_nome);
  insert into public.assinaturas (tenant_id, plano, situacao, teste_ate, obs)
  values (v_tenant, 'teste', 'teste', v_hoje + 14, 'teste grátis');
  return v_tenant;
end;
$$;
revoke all on function public.cadastro_teste_gratis(uuid, text) from public, anon, authenticated;
grant execute on function public.cadastro_teste_gratis(uuid, text) to service_role;

-- Rotina diária: igual a 20261229000000, mais o vencimento do teste grátis.
create or replace function public.mensalidades_rotina()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_abertas int := 0; v_atrasadas int := 0; v_suspensas int := 0; v_testes int := 0; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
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

  with v as (
    update public.assinaturas a set situacao = 'teste_vencido', atualizado_em = now()
     where a.situacao = 'teste' and a.teste_ate is not null and a.teste_ate < v_hoje returning 1)
  select count(*) into v_testes from v;

  return jsonb_build_object('abertas', v_abertas, 'atrasadas', v_atrasadas, 'suspensas', v_suspensas, 'testes_vencidos', v_testes);
end
$$;

-- Pagar com teste vencido também reabre.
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
     -- 08/12 (revisão): vindo do teste, o mês pago conta do dia do pagamento (não do dia em que escolheu o plano).
     set vence_em = case when situacao in ('teste', 'teste_vencido')
                         then ((now() at time zone 'America/Sao_Paulo')::date + interval '1 month')::date
                         else (greatest(coalesce(vence_em, v_m.vence_em), v_m.vence_em) + interval '1 month')::date end,
         situacao = case when situacao in ('atrasada', 'suspensa', 'teste', 'teste_vencido') then 'ativa' else situacao end,
         atualizado_em = now()
   where tenant_id = v_m.tenant_id;
  return true;
end
$$;
revoke all on function public.mensalidades_rotina(), public.mensalidade_paga(bigint, text, text) from public, anon, authenticated;
grant execute on function public.mensalidades_rotina(), public.mensalidade_paga(bigint, text, text) to service_role;

create or replace function public.meu_plano_info()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('plano', a.plano, 'situacao', a.situacao, 'adicionais', to_jsonb(coalesce(a.adicionais, '{}')),
                            'vence_em', a.vence_em, 'tolerancia_dias', a.tolerancia_dias, 'teste_ate', a.teste_ate)
    from public.assinaturas a where a.tenant_id = public.current_tenant_id();
$$;

-- Dono/administrador escolhe o plano durante o teste (ou com ele vencido) para pagar a 1ª mensalidade hoje.
create or replace function public.assinatura_escolher_plano(p_plano text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_tenant text := public.current_tenant_id(); v_sit text; v_plano text;
begin
  if v_tenant is null or not public.is_admin_like() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if p_plano is null or p_plano not in ('balcao', 'salao', 'clube') then raise exception 'plano inválido'; end if;
  select situacao, plano into v_sit, v_plano from public.assinaturas where tenant_id = v_tenant for update;
  if v_sit is null or v_sit not in ('teste', 'teste_vencido') then raise exception 'o plano só é escolhido aqui durante o teste'; end if;
  if p_plano is not distinct from v_plano then return; end if; -- mesmo plano: nada a trocar (o Pix gerado continua)
  -- 08/12 (revisão): um Pix ainda válido é do preço antigo; trocar agora faria pagar o valor errado.
  if exists (select 1 from public.mensalidades m where m.tenant_id = v_tenant and m.situacao = 'pendente'
              and m.pix_copia is not null and m.pix_expira_em > now()) then
    raise exception 'Já existe um Pix gerado para o plano anterior. Pague ou espere ele vencer (até 30 minutos) para trocar.';
  end if;
  update public.assinaturas set plano = p_plano, vence_em = (now() at time zone 'America/Sao_Paulo')::date, atualizado_em = now()
   where tenant_id = v_tenant;
  -- A mensalidade já aberta passa ao preço do plano novo (o Pix vencido sai).
  update public.mensalidades set valor_centavos = public.assinatura_valor(v_tenant), pix_copia = null, pix_qr = null,
         pix_expira_em = null, mp_pagamento_id = null
   where tenant_id = v_tenant and situacao = 'pendente';
end;
$$;
revoke all on function public.assinatura_escolher_plano(text) from public, anon;
grant execute on function public.assinatura_escolher_plano(text) to authenticated;

-- Painel da equipe: estender o teste (volta a 'teste' se já tinha vencido e a data nova não passou).
create or replace function public.painel_estender_teste(p_tenant text, p_teste_ate date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_sit text;
begin
  perform public.exigir_equipe();
  if p_teste_ate is null then raise exception 'informe a data'; end if;
  select situacao into v_sit from public.assinaturas where tenant_id = p_tenant for update;
  if v_sit is null or v_sit not in ('teste', 'teste_vencido') then raise exception 'este estabelecimento não está em teste'; end if;
  update public.assinaturas
     set teste_ate = p_teste_ate,
         situacao = case when p_teste_ate >= (now() at time zone 'America/Sao_Paulo')::date then 'teste' else situacao end,
         atualizado_em = now()
   where tenant_id = p_tenant;
end;
$$;
revoke all on function public.painel_estender_teste(text, date) from public, anon;
grant execute on function public.painel_estender_teste(text, date) to authenticated;

commit;

-- ROLLBACK: drop function public.painel_estender_teste(text, date); drop function public.assinatura_escolher_plano(text);
-- drop function public.cadastro_teste_gratis(uuid, text); drop table public.cadastro_tentativas;
-- recriar mensalidades_rotina, mensalidade_paga e meu_plano_info de 20261229000000; check de situacao sem 'teste_vencido';
-- alter table public.assinaturas drop column teste_ate;
