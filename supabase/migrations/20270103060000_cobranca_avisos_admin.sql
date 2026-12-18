-- WhatsApp oficial (Meta), tarefa 6 (09/12/2026, t-wameta): avisos ao administrador sobre cobranças.
-- No motor Meta o aviso "cobrança paga com valor diferente / devolvida..." não sai por WhatsApp (modelo pago para falar com o
-- próprio dono); a fila marca a linha como enviada com falha='no_sistema' e a tela lê por esta função.
-- Só administrador (dono ou admin ativo, is_admin_like); só as linhas tipo 'admin' do próprio estabelecimento.
--
-- Para desfazer: drop function if exists public.cobranca_avisos_admin(integer);

create or replace function public.cobranca_avisos_admin(p_dias integer default 7)
returns table (id bigint, criada_em timestamptz, texto text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.criada_em, m.texto
    from public.cobranca_mensagens m
   where m.tenant_id = (select public.current_tenant_id())
     and (select public.is_admin_like())
     and m.tipo = 'admin'
     and m.criada_em > now() - make_interval(days => greatest(1, least(coalesce(p_dias, 7), 90)))
   order by m.id desc
   limit 200;
$$;
revoke all on function public.cobranca_avisos_admin(integer) from public, anon;
grant execute on function public.cobranca_avisos_admin(integer) to authenticated, service_role;
