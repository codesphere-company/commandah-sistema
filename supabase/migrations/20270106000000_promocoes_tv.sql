-- Promoções na TV (13/12/2026, pedido do dono, visual B): o dono cadastra os anúncios do Monitor de Pedidos e da
-- TV da cozinha no sistema (Promoções e cupons › Na TV), sem depender de publicação.
--   cantina2:promocoesTv          lista dos anúncios (produto ou arte, dias, horário, ligado)
--   cantina2:promoTvImg:<id>      a arte de cada anúncio (imagem reduzida), uma linha por arte: só a TV baixa,
--                                 e só quando a arte muda (não entra nas configurações que todo aparelho baixa)
-- As duas na classe 'catalogo': todos os papéis leem (a TV entra com o colaborador Cozinha) e só admin/dono grava.
-- Recria app_data_key_class copiando a definição mais recente (20261208000000_maquininhas_chave.sql) e acrescenta
-- só as linhas novas. Sem elas, as chaves caem no 'admin' (fail-closed) e a TV não lê.
--
-- ROLLBACK: rodar de novo o bloco "create or replace function public.app_data_key_class" de
-- 20261208000000_maquininhas_chave.sql. As linhas já gravadas ficam, mas voltam a ser só de admin.

create or replace function public.app_data_key_class(p_key text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case when p_key like 'cantina2:promoTvImg:%' then 'catalogo' else case p_key
    -- catalogo: lido por todos os papeis, escrito so por admin/dono
    when 'cantina2:products'        then 'catalogo'
    when 'cantina2:categorias'      then 'catalogo'
    when 'cantina2:complementos'    then 'catalogo'
    when 'cantina2:observacoes'     then 'catalogo'
    when 'cantina2:perguntas'       then 'catalogo'
    when 'cantina2:paymentMethods'  then 'catalogo'
    when 'cantina2:cardBrands'      then 'catalogo'
    when 'cantina2:coupons'         then 'catalogo'
    when 'cantina2:locais'          then 'catalogo'
    when 'cantina2:impressoras'     then 'catalogo'
    when 'cantina2:estacoes'        then 'catalogo'
    when 'cantina2:origens'         then 'catalogo'
    when 'cantina2:settings'        then 'catalogo'
    when 'cantina2:users'           then 'catalogo'
    when 'cantina2:quemLevou'       then 'catalogo'  -- auditoria 03/11 (M4)
    when 'cantina2:maquininhas'     then 'catalogo'  -- t-maq (30/11): caixa e garçom escolhem a maquininha
    when 'cantina2:promocoesTv'     then 'catalogo'  -- 13/12: anúncios da TV (Monitor de Pedidos e cozinha)
    -- operacional: dinheiro e estoque do expediente
    when 'cantina2:sales'           then 'operacional'
    when 'cantina2:requests'        then 'operacional'
    when 'cantina2:scheduled'       then 'operacional'
    when 'cantina2:cashSession'     then 'operacional'
    when 'cantina2:cashHistory'     then 'operacional'
    when 'cantina2:cashMovements'   then 'operacional'
    when 'cantina2:orderCounter'    then 'operacional'
    when 'cantina2:insumos'         then 'operacional'
    when 'cantina2:stockMovements'  then 'operacional'
    -- auditoria: congelada
    when 'cantina2:logs'            then 'auditoria'
    -- retaguarda
    when 'cantina2:contas'          then 'admin'
    when 'cantina2:contaCategorias' then 'admin'
    when 'cantina2:fornecedores'    then 'admin'
    when 'cantina2:eventQueue'      then 'admin'
    else 'admin'  -- fail-closed (inclui 'cantina2:orders', migrado pra tabela)
  end end;
$function$;
