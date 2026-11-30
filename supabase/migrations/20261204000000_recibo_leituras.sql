-- Ler recibo na Compra sem nota (t-recibo, tarefa 1, 29/11/2026). Desenho:
-- docs/superpowers/specs/2026-11-29-leitura-recibo-design.md; plano docs/superpowers/plans/2026-11-29-leitura-recibo.md.
--
-- Limite diário de leituras por IA (Gemini, plano grátis) por estabelecimento, para a cota grátis não acabar e
-- o custo não fugir quando o Commandah for vendido. Só a Edge Function recibo-ler conta (service role); o site
-- não lê nem grava aqui. plataforma_uso_diario não serve: não tem estabelecimento e só o operador lê.
-- Conta toda chamada ao Gemini (inclusive as que falham); a consulta à SEFAZ não conta. Dia em Brasília.

create table if not exists public.recibo_leituras (
  tenant_id text not null,
  dia date not null,
  quantidade int not null default 0,
  primary key (tenant_id, dia)
);
alter table public.recibo_leituras enable row level security;
revoke all on public.recibo_leituras from anon, authenticated;

-- Incrementa a contagem do dia e diz se a leitura ainda cabe no limite. Atômico: duas leituras ao mesmo tempo
-- não passam do limite (o update só acontece com quantidade < p_limite; sem linha devolvida = não cabe).
-- Passou do limite: não incrementa (a contagem para no limite e a leitura é recusada antes de chamar o Gemini).
create or replace function public.recibo_leitura_contar(p_tenant text, p_limite int)
returns boolean language plpgsql security definer set search_path to '' as $function$
declare
  v_dia date := (now() at time zone 'America/Sao_Paulo')::date;
  v_qtd int;
begin
  if p_tenant is null or p_tenant = '' or p_limite is null or p_limite <= 0 then return false; end if;
  insert into public.recibo_leituras as r (tenant_id, dia, quantidade) values (p_tenant, v_dia, 1)
  on conflict (tenant_id, dia) do update set quantidade = r.quantidade + 1 where r.quantidade < p_limite
  returning r.quantidade into v_qtd;
  return v_qtd is not null;
end;
$function$;
revoke all on function public.recibo_leitura_contar(text, int) from public, anon, authenticated;
grant execute on function public.recibo_leitura_contar(text, int) to service_role;

-- =====================================================================
-- ROLLBACK (manual):
-- drop function if exists public.recibo_leitura_contar(text, int);
-- drop table if exists public.recibo_leituras;
-- =====================================================================
