-- =====================================================================
-- 20270107020000_contas_trava_blob.sql — t-esc-editar (14/12/2026)
-- =====================================================================
-- Fecha a escrita direta do blob cantina2:contas (storageApi.set / upsert em app_data):
-- depois desta migration, as contas só mudam por contas_apply (20270107000000).
--
-- APLICAR SÓ DEPOIS DE PUBLICAR O SITE NOVO (com os aparelhos já recarregados).
-- O site velho grava as contas pelo blob inteiro; com esta trava no ar ele recebe
-- "row-level security" em toda gravação de contas (Contas a Pagar/Receber, Quitar,
-- Recebi, Pagamento da nota de compra, restauração de backup) até recarregar.
-- Por isso ela foi separada da 20270107000000 (funções, compatíveis com o site velho).
-- Ordem: 1) 000000 + 010000; 2) merge e publicação; 3) no dia seguinte, esta; 4) só
-- então o dono liga "Escritório pode editar".
--
-- RETESTE: com o site novo, salvar uma conta em Contas a Pagar (passa por contas_apply);
-- um upsert direto de cantina2:contas pelo login do dono é recusado (row-level security).
-- =====================================================================

-- Escrita direta do blob fechada: um aparelho com a versão velha em cache (storageApi.set) ou a
-- restauração de backup antiga regravaria a lista inteira e desfaria as edições do escritório.
-- Agora cantina2:contas só muda por contas_apply (security definer, passa pela RLS). Mesmas policies
-- de 20261108000000_perfil_garcom.sql, mais "key <> 'cantina2:contas'".
drop policy if exists app_data_insert_por_papel on public.app_data;
create policy app_data_insert_por_papel
  on public.app_data
  for insert
  to authenticated
  with check (
    tenant_id = (select public.current_tenant_id())
    and key <> 'cantina2:contas'
    and public.app_data_key_class(key) <> 'auditoria'
    and (
      (select public.is_admin_like())
      or (
        (select public.current_staff_role()) in ('caixa', 'garcom')
        and public.app_data_key_class(key) in ('pedidos','operacional')
        and key not in ('cantina2:orderCounter','cantina2:insumos','cantina2:cashSession','cantina2:cashHistory','cantina2:cashMovements')
      )
      or (
        (select public.current_staff_role()) = 'cozinha'
        and public.app_data_key_class(key) = 'pedidos'
      )
    )
  );

drop policy if exists app_data_update_por_papel on public.app_data;
create policy app_data_update_por_papel
  on public.app_data
  for update
  to authenticated
  using (
    tenant_id = (select public.current_tenant_id())
    and key <> 'cantina2:contas'
    and public.app_data_key_class(key) <> 'auditoria'
    and (
      (select public.is_admin_like())
      or (
        (select public.current_staff_role()) in ('caixa', 'garcom')
        and public.app_data_key_class(key) in ('pedidos','operacional')
        and key not in ('cantina2:orderCounter','cantina2:insumos','cantina2:cashSession','cantina2:cashHistory','cantina2:cashMovements')
      )
      or (
        (select public.current_staff_role()) = 'cozinha'
        and public.app_data_key_class(key) = 'pedidos'
      )
    )
  )
  with check (
    tenant_id = (select public.current_tenant_id())
    and key <> 'cantina2:contas'
    and public.app_data_key_class(key) <> 'auditoria'
    and (
      (select public.is_admin_like())
      or (
        (select public.current_staff_role()) in ('caixa', 'garcom')
        and public.app_data_key_class(key) in ('pedidos','operacional')
        and key not in ('cantina2:orderCounter','cantina2:insumos','cantina2:cashSession','cantina2:cashHistory','cantina2:cashMovements')
      )
      or (
        (select public.current_staff_role()) = 'cozinha'
        and public.app_data_key_class(key) = 'pedidos'
      )
    )
  );

-- =====================================================================
-- ROLLBACK (volta às policies de 20261108000000_perfil_garcom.sql, sem key <> 'cantina2:contas')
-- =====================================================================
-- drop policy if exists app_data_insert_por_papel on public.app_data;
-- create policy app_data_insert_por_papel
--   on public.app_data
--   for insert
--   to authenticated
--   with check (
--     tenant_id = (select public.current_tenant_id())
--     and public.app_data_key_class(key) <> 'auditoria'
--     and (
--       (select public.is_admin_like())
--       or (
--         (select public.current_staff_role()) in ('caixa', 'garcom')
--         and public.app_data_key_class(key) in ('pedidos','operacional')
--         and key not in ('cantina2:orderCounter','cantina2:insumos','cantina2:cashSession','cantina2:cashHistory','cantina2:cashMovements')
--       )
--       or (
--         (select public.current_staff_role()) = 'cozinha'
--         and public.app_data_key_class(key) = 'pedidos'
--       )
--     )
--   );
--
-- drop policy if exists app_data_update_por_papel on public.app_data;
-- create policy app_data_update_por_papel
--   on public.app_data
--   for update
--   to authenticated
--   using (
--     tenant_id = (select public.current_tenant_id())
--     and public.app_data_key_class(key) <> 'auditoria'
--     and (
--       (select public.is_admin_like())
--       or (
--         (select public.current_staff_role()) in ('caixa', 'garcom')
--         and public.app_data_key_class(key) in ('pedidos','operacional')
--         and key not in ('cantina2:orderCounter','cantina2:insumos','cantina2:cashSession','cantina2:cashHistory','cantina2:cashMovements')
--       )
--       or (
--         (select public.current_staff_role()) = 'cozinha'
--         and public.app_data_key_class(key) = 'pedidos'
--       )
--     )
--   )
--   with check (
--     tenant_id = (select public.current_tenant_id())
--     and public.app_data_key_class(key) <> 'auditoria'
--     and (
--       (select public.is_admin_like())
--       or (
--         (select public.current_staff_role()) in ('caixa', 'garcom')
--         and public.app_data_key_class(key) in ('pedidos','operacional')
--         and key not in ('cantina2:orderCounter','cantina2:insumos','cantina2:cashSession','cantina2:cashHistory','cantina2:cashMovements')
--       )
--       or (
--         (select public.current_staff_role()) = 'cozinha'
--         and public.app_data_key_class(key) = 'pedidos'
--       )
--     )
--   );
