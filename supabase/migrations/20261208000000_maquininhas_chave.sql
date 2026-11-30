-- Maquininhas, etapa 1 (30/11/2026, t-maq): bloco cantina2:maquininhas (cadastro de maquininhas
-- de cartão com taxa e prazo) na classe 'catalogo': todos os papéis leem (o caixa e o garçom
-- precisam para escolher a maquininha ao receber) e só admin/dono grava.
-- Recria app_data_key_class copiando a definição mais recente (20261103000000_auditoria_lote3.sql)
-- e acrescenta só a linha nova. Sem a linha, a chave cai no 'admin' (fail-closed) e o caixa não lê.
--
-- ROLLBACK: rodar de novo o bloco "create or replace function public.app_data_key_class" de
-- 20261103000000_auditoria_lote3.sql (sem a linha de cantina2:maquininhas). O bloco
-- cantina2:maquininhas que já estiver gravado fica, mas volta a ser só de admin.

create or replace function public.app_data_key_class(p_key text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case p_key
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
  end;
$function$;
