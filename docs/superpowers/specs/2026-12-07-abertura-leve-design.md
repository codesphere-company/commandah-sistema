# Abertura mais leve — desenho

07/12/2026. Aprovação do caminho: dono ("pode fazer sua recomendação", opção 1). Etapa 2 (abrir com a cópia e atualizar por trás) fica para depois.

## Por quê

O dono quer as duas coisas: **gastar menos tráfego do Supabase** (limite de 250 GB/mês, ~25 clientes pela conta de 05/12) e **abrir mais rápido** nos celulares do garçom com Wi-Fi fraco.

Medição de 07/12 (bancada `e2e/medir-abertura.js` + tamanhos reais do clube):
- Aparelho ligado parado gasta quase nada (só `members_saldos` a cada 30 s).
- O gasto está na **abertura** (login, recarregar, aparelho que reabre). Fora as vendas, que já vêm só com o que mudou (#541), cada abertura baixa ~1,1 MB:

| Leitura | Clube hoje | Cresce |
|---|---|---|
| `app_data` (uma leitura com ~30 chaves): produtos 336 KB, estoque 215 KB, configurações 94 KB, resto | ~700 KB | estoque todo dia |
| `members_list` (1.614 sócios) | 280 KB | devagar |
| `member_debt_entries` (1.011) | 186 KB | todo dia |
| `member_dependents_list` | pequeno | devagar |
| `orders` (abertos + 2 dias) | janela fixa | não |

## Objetivo

- Segunda abertura em diante, no mesmo aparelho: **menos de 100 KB** quando pouco mudou (fora as vendas, que já são leves).
- Nada muda para quem usa: mesma tela, mesmos dados, mesmas regras de fiado e bloqueio.
- Sem cópia (aparelho novo, cópia velha, navegador sem IndexedDB, modo privado): funciona exatamente como hoje.

**Não é objetivo:** mudar o polling de 30 s, a janela dos pedidos, o formato das vendas, ou abrir a tela antes de sincronizar (etapa 2).

**Seria fracasso mesmo funcionando:** um aparelho mostrar sócio desbloqueado que já está bloqueado, saldo de fiado errado, produto com preço antigo, ou dado de outro estabelecimento.

## Caminhos considerados

1. **Cópia no aparelho para tudo, igual às vendas** — escolhido. Maior ganho em tráfego e tempo; reaproveita o padrão do #541 (`core/vendas-cache.js`).
2. Abrir com a cópia e atualizar por trás — mais rápido para o usuário, mas mostra dado velho por 1–3 s. Fica como etapa 2, em cima do 1.
3. Cortar no servidor (estoque só 30 dias, fiado só em aberto) — barato, mas não resolve produtos/sócios/configurações e obriga mexer em cada tela de histórico.

## Como funciona

Uma cópia por **estabelecimento + papel** (o garçom recebe menos campos do sócio que o administrador; cópias de papéis diferentes não se misturam). Validade de 3 dias, como as vendas. Guarda só o que veio do servidor, nunca mudança local ainda não gravada.

### A. Configurações e cadastros (`app_data`)
- A tabela já tem `version` (gatilho `trg_app_data_bump_version`).
- Abertura: lê só `key, version` das chaves (poucos bytes); baixa `value` só das chaves cuja versão difere da cópia. As outras vêm da cópia.
- **`cantina2:stockMovements` sai da abertura.** Já existe `atualizarMovimentosDoServidor()` (core/dados.js) que as telas de histórico chamam antes de ler; a gravação já é só das linhas novas (`stock_movements_append`). Toda tela/relatório que lê `state.stockMovements` passa a chamar essa função antes (ex.: contagens recentes em `cadastros/insumos.js`).
- **`cantina2:users` não vai para a cópia** (decisão do Claude: dados de login ficam fora do aparelho); continua vindo do servidor a cada abertura (~11 KB).

### B. Sócios (`members`)
- Migration: gatilho que grava `updated_at = now()` em todo `update` de `members` (hoje parte das gravações manda a hora do aparelho; o recálculo da dívida já atualiza). Hora do servidor evita relógio errado do celular.
- `members_list` ganha o parâmetro opcional `p_desde timestamptz` (só linhas com `updated_at > p_desde`), mantendo o filtro por papel. Sem o parâmetro, igual a hoje.
- Abertura com cópia: busca o que mudou desde o cursor menos 15 s (folga igual às vendas) e confere a **contagem** de sócios no servidor, com o mesmo filtro que a `members_list` usa para aquele papel; se não bater (sócio apagado de vez), baixa tudo.

### C. Lançamentos do fiado (`member_debt_entries`)
- Migration: coluna `updated_at timestamptz not null default now()`, gatilho em `update` (o estorno muda `reversed`), preenchida uma vez com `greatest(created_at, reversed_at, at)`; índice `(tenant_id, updated_at)`.
- Abertura com cópia: busca só `updated_at > cursor − 15 s` + confere a contagem; não bateu, baixa tudo.
- O saldo do sócio continua vindo do servidor (`members.debt`) e o bloqueio continua chamando `refreshOne` antes de decidir (nada muda nessa regra).

### D. Dependentes e pedidos
- Ficam como hoje (pequenos ou já em janela).

### Segurança da cópia
- Chave = `tenantId + visão` (o garçom tem duas: `garcom-inteiro` quando opera o caixa e `garcom-resumo` quando não). **Trocar/reconfigurar este aparelho apaga todas** (como as vendas). O Sair do operador não apaga: é troca de turno e anularia o ganho (decisão na execução, 07/12).
- Validade de 3 dias contada da última **leitura completa** (`baseEm`), não da última gravação; relógio do aparelho voltando = leitura completa.
- `updated_at` de sócios e lançamentos é sempre a hora do servidor (gatilho em insert e update); a migration corrige horas no futuro.
- Tokens de integração das configurações não vão para a cópia.
- Backup na nuvem busca o histórico de estoque do servidor antes de exportar.
- Erro em qualquer passo da leitura com cópia = descarta a cópia daquele item e baixa tudo, como hoje.
- Versão do formato da cópia (`v:1`); formato diferente = descarta.

## Como saber que deu certo
- Bancada com volume parecido com o do clube (≥1.500 sócios, ≥1.000 lançamentos, catálogo de ~300 KB): `medir-abertura.js` antes/depois; segunda abertura < 100 KB fora as vendas.
- Testes de igualdade: depois da abertura com cópia, `state.members`, `state.products`, `state.settings` e extratos iguais aos da abertura sem cópia, nos casos: nada mudou; sócio editado em outro aparelho; fiado lançado e estornado em outro aparelho; sócio apagado de vez; produto alterado; cópia de outro papel; cópia com mais de 3 dias.
- Bloqueio por fiado: sócio bloqueado em outro aparelho aparece bloqueado depois da abertura com cópia.

## Publicação
Duas migrations (gatilho de `members`, coluna em `member_debt_entries` + `members_list` com `p_desde`) aplicadas antes do merge, com o "sim" do dono. Código novo tolera banco sem as migrations (faz a leitura completa). NOVIDADES + artigo na Central de Ajuda. Janela das 07:00.

## Fica para quem constrói
- Nome e organização dos arquivos (estender `vendas-cache.js` para um cache genérico ou criar `core/copia-local.js`).
- Tamanho das páginas e ordem das leituras em paralelo.
- Como medir na bancada com volume do clube (gerar dados ou copiar formato).
