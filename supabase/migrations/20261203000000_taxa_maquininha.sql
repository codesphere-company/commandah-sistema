-- t-taxa (etapa 1 do escritório contábil): taxa da maquininha e prazo gravados em cada recebimento.
-- Por que: o relatório do escritório precisa do que valia na hora do pagamento; mudar a forma depois
-- não pode reescrever o passado. Venda e parcial guardam taxaPct/prazoDias dentro do próprio pagamento
-- (JSON da venda); o recebimento de fiado é linha de member_debt_entries e ganha as duas colunas.
-- Lançamento antigo fica null, e o app lê null como 0 (sem taxa).

alter table public.member_debt_entries
  add column if not exists taxa_pct numeric(5,2),
  add column if not exists prazo_dias smallint;

alter table public.member_debt_entries drop constraint if exists member_debt_entries_taxa_pct_chk;
alter table public.member_debt_entries
  add constraint member_debt_entries_taxa_pct_chk check (taxa_pct is null or taxa_pct between 0 and 20);

alter table public.member_debt_entries drop constraint if exists member_debt_entries_prazo_dias_chk;
alter table public.member_debt_entries
  add constraint member_debt_entries_prazo_dias_chk check (prazo_dias is null or prazo_dias between 0 and 120);

-- ROLLBACK (manual)
--   alter table public.member_debt_entries drop constraint if exists member_debt_entries_taxa_pct_chk;
--   alter table public.member_debt_entries drop constraint if exists member_debt_entries_prazo_dias_chk;
--   alter table public.member_debt_entries drop column if exists taxa_pct, drop column if exists prazo_dias;
