-- 15/12/2026 (pedido do dono): propaganda em vídeo, tela cheia, no Monitor de Pedidos (Marketing › Na TV, tipo Vídeo).
-- O vídeo é grande demais para o app_data (as artes ficam lá): vai para o Storage, pasta = estabelecimento.
-- Bucket privado. Lê quem é do estabelecimento (a TV baixa uma vez e guarda no aparelho); grava e apaga só dono
-- ou administrador, como o resto do cadastro dos anúncios. Limite 150 MB por arquivo.
-- Banco sem Storage (bancada local, teste de isolamento do CI): não faz nada.
do $m$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'sem storage: propaganda-tv ignorado';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('propaganda-tv', 'propaganda-tv', false, 157286400, array['video/mp4','video/webm'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

  execute 'drop policy if exists "propaganda_tv_ler" on storage.objects';
  execute $q$create policy "propaganda_tv_ler" on storage.objects for select to authenticated
    using (bucket_id = 'propaganda-tv' and (storage.foldername(name))[1] = public.current_tenant_id())$q$;

  execute 'drop policy if exists "propaganda_tv_enviar" on storage.objects';
  execute $q$create policy "propaganda_tv_enviar" on storage.objects for insert to authenticated
    with check (bucket_id = 'propaganda-tv' and (storage.foldername(name))[1] = public.current_tenant_id()
      and public.current_staff_role() in ('owner','admin'))$q$;

  execute 'drop policy if exists "propaganda_tv_trocar" on storage.objects';
  execute $q$create policy "propaganda_tv_trocar" on storage.objects for update to authenticated
    using (bucket_id = 'propaganda-tv' and (storage.foldername(name))[1] = public.current_tenant_id()
      and public.current_staff_role() in ('owner','admin'))
    with check (bucket_id = 'propaganda-tv' and (storage.foldername(name))[1] = public.current_tenant_id()
      and public.current_staff_role() in ('owner','admin'))$q$;

  execute 'drop policy if exists "propaganda_tv_apagar" on storage.objects';
  execute $q$create policy "propaganda_tv_apagar" on storage.objects for delete to authenticated
    using (bucket_id = 'propaganda-tv' and (storage.foldername(name))[1] = public.current_tenant_id()
      and public.current_staff_role() in ('owner','admin'))$q$;
end
$m$;
