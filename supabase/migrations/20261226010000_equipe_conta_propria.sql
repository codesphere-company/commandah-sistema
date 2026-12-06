-- 05/12/2026 (dono): a equipe Commandah usa conta própria (contato@commandah.com.br), não a conta do clube
-- ("o do clube é do clube, o dono é outra empresa"). Conta criada pela API de administração, sem senha:
-- a senha é definida pelo link "Primeiro acesso ou esqueci a senha" do painel. Já aplicada em produção.
delete from public.equipe_commandah;
insert into public.equipe_commandah (user_id)
select id from auth.users where lower(email) = 'contato@commandah.com.br'
on conflict do nothing;
