-- Recebimentos, etapa 5 (t-ctef, 03/12/2026): conector ConnectTEF (maquininhas Smart POS L400 Rede / P2 Stone).
-- O estorno da ConnectTEF exige de volta, exatamente como vieram na aprovação: dadosFinalizacao, tipoPagamento,
-- dataTransacao e horaTransacao. Acrescenta esses campos (e a forma escolhida na maquininha) à lista do que pode
-- ser guardado em cobrancas.dados_autorizacao. Continua sem número de cartão; cada valor com até 300 caracteres (texto puro).
create or replace function public.cobranca_autorizacao_limpa(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
  from jsonb_each(coalesce(p, '{}'::jsonb)) as e(k, v)
  where k in ('bandeira','parcelas','nsu','autorizacao','final_cartao','mensagem',
              'forma','dados_finalizacao','tipo_pagamento','data_transacao','hora_transacao')
    and length(coalesce(v #>> '{}', '')) <= 300;
$$;
revoke all on function public.cobranca_autorizacao_limpa(jsonb) from public, anon, authenticated;
grant execute on function public.cobranca_autorizacao_limpa(jsonb) to service_role;
