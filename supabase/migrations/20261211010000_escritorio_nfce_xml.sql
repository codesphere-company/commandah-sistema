-- Escritório de contabilidade: notas fiscais (NFC-e) e XML (pedido do dono, 01/12/2026).
-- escritorio_notas_fiscais(tenant, mês): lista das NFC-e de produção do mês (sem XML), para a aba "Notas fiscais".
-- escritorio_nfce_xml(tenant, de, até, offset): as notas autorizadas e canceladas do período, com XML e evento de
-- cancelamento, em páginas de 100 (a página monta o .zip). Período de até 366 dias. Só produção (ambiente 1),
-- como o pacote do dono (Relatórios › Cupons Fiscais). Acesso: _escritorio_pode (mesma regra das outras abas).

create or replace function public.escritorio_notas_fiscais(p_tenant text, p_mes date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_ini timestamptz;
  v_fim timestamptz;
begin
  perform public._escritorio_pode(p_tenant);
  if p_mes is null then raise exception 'mes invalido'; end if;
  v_ini := (date_trunc('month', p_mes)::date)::timestamp at time zone 'America/Sao_Paulo';
  v_fim := ((date_trunc('month', p_mes) + interval '1 month')::date)::timestamp at time zone 'America/Sao_Paulo';
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'numero', n.numero, 'serie', n.serie, 'em', n.created_at, 'valor', n.valor, 'status', n.status,
      'chave', n.chave, 'protocolo', n.protocolo, 'motivo', n.motivo, 'cancelada_em', n.cancelada_em,
      'tem_xml', n.xml is not null and n.xml <> '') order by n.created_at)
    from public.nfce_notas n
    where n.tenant_id = p_tenant and n.ambiente = 1 and n.created_at >= v_ini and n.created_at < v_fim
  ), '[]'::jsonb);
end;
$function$;

create or replace function public.escritorio_nfce_xml(p_tenant text, p_de date, p_ate date, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_ini timestamptz;
  v_fim timestamptz;
begin
  perform public._escritorio_pode(p_tenant);
  if p_de is null or p_ate is null or p_ate < p_de then raise exception 'periodo invalido'; end if;
  if p_ate - p_de > 366 then raise exception 'periodo maior que um ano'; end if;
  v_ini := p_de::timestamp at time zone 'America/Sao_Paulo';
  v_fim := (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo';
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'numero', x.numero, 'serie', x.serie, 'em', x.created_at, 'valor', x.valor, 'status', x.status,
      'chave', x.chave, 'protocolo', x.protocolo, 'motivo', x.motivo, 'cancelada_em', x.cancelada_em,
      'cancel_protocolo', x.cancel_protocolo, 'xml', x.xml, 'xml_cancelamento', x.xml_cancelamento) order by x.created_at, x.id)
    from (
      select n.* from public.nfce_notas n
      where n.tenant_id = p_tenant and n.ambiente = 1 and n.created_at >= v_ini and n.created_at < v_fim
      order by n.created_at, n.id
      offset greatest(coalesce(p_offset, 0), 0) limit 100
    ) x
  ), '[]'::jsonb);
end;
$function$;

revoke all on function public.escritorio_notas_fiscais(text, date) from public, anon;
revoke all on function public.escritorio_nfce_xml(text, date, date, int) from public, anon;
grant execute on function public.escritorio_notas_fiscais(text, date) to authenticated;
grant execute on function public.escritorio_nfce_xml(text, date, date, int) to authenticated;
