-- 04/12/2026 — auditoria de segurança (SEG-0412). Cardápio digital, confirmação da cota pelo WhatsApp.
--
-- SEG-0412-1 (Alta): a função "cardapio" lia `tentativas`, comparava o código e só depois gravava tentativas + 1.
--   Pedidos em paralelo liam o mesmo valor e furavam o limite de 5, e o código tinha só 4 números: dava para
--   adivinhar em rajada e ganhar a sessão da cota (pedir no fiado e ver o consumo). Agora a conferência é uma
--   operação só no banco (cardapio_codigo_conferir): a tentativa é gasta com a linha travada ANTES de comparar,
--   e o código passa a ter 6 números (na função).
-- SEG-0412-2 (Média): pedir código não tinha limite por IP nem por estabelecimento (WhatsApp em massa pelo número
--   do clube e descoberta de quais cotas existem). cardapio_limite_contar guarda cada pedido numa janela de tempo,
--   com a chave já resumida pela função (hash do IP, nunca o IP em claro).
--
-- Só a função "cardapio" (service role) chama as duas. Desfazer:
--   drop function if exists public.cardapio_codigo_conferir(text, text);
--   drop function if exists public.cardapio_limite_contar(text, int, int);
--   drop table if exists public.cardapio_limites;
--   (e voltar cardapio_limpar_antigos para a versão de 20261127020000_cardapio_pedidos.sql)

create or replace function public.cardapio_codigo_conferir(p_member text, p_hash text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_hash text;
begin
  -- Trava o código mais recente ainda não usado da cota: pedidos concorrentes esperam este terminar.
  select c.id into v_id
    from public.cardapio_codigos c
   where c.member_id = p_member and c.usado_em is null
   order by c.criado_em desc
   limit 1
   for update;
  if v_id is null then return false; end if;

  -- Gasta a tentativa antes de comparar; vencido ou com 5 tentativas não conta mais.
  update public.cardapio_codigos c
     set tentativas = c.tentativas + 1
   where c.id = v_id and c.tentativas < 5 and c.expira_em > now()
  returning c.codigo_hash into v_hash;
  if v_hash is null or v_hash <> p_hash then return false; end if;

  update public.cardapio_codigos c set usado_em = now() where c.id = v_id and c.usado_em is null;
  return found;
end
$function$;
revoke all on function public.cardapio_codigo_conferir(text, text) from public, anon, authenticated;
grant execute on function public.cardapio_codigo_conferir(text, text) to service_role;

create table if not exists public.cardapio_limites (
  id        bigint generated always as identity primary key,
  chave     text not null check (length(chave) between 1 and 200),
  criado_em timestamptz not null default now()
);
create index if not exists idx_cardapio_limites_chave on public.cardapio_limites (chave, criado_em desc);
alter table public.cardapio_limites enable row level security;
revoke all on public.cardapio_limites from public, anon, authenticated;
grant select, insert, delete on public.cardapio_limites to service_role;

-- true = cabe (e já conta este pedido); false = passou de p_max na janela de p_janela segundos.
create or replace function public.cardapio_limite_contar(p_chave text, p_janela int, p_max int)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  n int;
begin
  -- Uma chave por vez (pedidos em paralelo com a mesma chave não furam o limite).
  perform pg_advisory_xact_lock(hashtextextended('cardapio_limite:' || p_chave, 0));
  select count(*) into n from public.cardapio_limites l
   where l.chave = p_chave and l.criado_em > now() - make_interval(secs => p_janela);
  if n >= p_max then return false; end if;
  insert into public.cardapio_limites (chave) values (p_chave);
  return true;
end
$function$;
revoke all on function public.cardapio_limite_contar(text, int, int) from public, anon, authenticated;
grant execute on function public.cardapio_limite_contar(text, int, int) to service_role;

-- Limpeza diária (cron cardapio-limpar-antigos, já agendado): as janelas vão até 1 hora; guarda 1 dia.
create or replace function public.cardapio_limpar_antigos()
returns void
language sql
security definer
set search_path to ''
as $function$
  delete from public.cardapio_codigos where criado_em < now() - interval '1 day';
  delete from public.cardapio_pedidos where criado_em < now() - interval '90 days';
  delete from public.cardapio_limites where criado_em < now() - interval '1 day';
$function$;
revoke all on function public.cardapio_limpar_antigos() from public, anon, authenticated;
grant execute on function public.cardapio_limpar_antigos() to service_role;
