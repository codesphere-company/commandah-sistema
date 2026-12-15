# Ver como o escritório (equipe Commandah) — desenho curto

Data: 10/12/2026. Aprovado pelo dono no chat ("aprovo, pode seguir sem maquete").

## Por quê
O dono do Commandah quer abrir a página do escritório de contabilidade (`?escritorio`) com a própria conta
para conferir o que o contador vê. Hoje a página só aceita conta de escritório (`escritorio_membros`) com aal2.

## Quem entra
Só a conta da **equipe Commandah** (`equipe_commandah`, a mesma do `painel/`), com sessão aal2 (`sou_equipe()`).
Dono de estabelecimento, colaborador (admin por PIN) e operador da plataforma continuam recusados.

## Objetivos
- Equipe vê, só leitura, qualquer estabelecimento na página do escritório: todas as abas que já existem.
- Botão "Ver como o escritório" na ficha do cliente no `painel/`, abrindo `?escritorio&cliente=<tenant>`.

## Não objetivos
- Dono de estabelecimento ver o próprio (descartado: não foi pedido).
- Equipe ligar cliente com código, gerar convite ou mudar qualquer coisa.
- Maquetes (dono dispensou: é só uma faixa e um botão).

## Abordagens
1. **Escolhida:** abrir a regra do banco para a equipe em 3 funções (`_escritorio_pode`, `escritorio_tenants`,
   `escritorio_eu`). Todas as leituras já passam por `_escritorio_pode`, então nada mais muda no banco.
2. Criar conta de escritório para o dono com outro e-mail — dono recusou em 09/12.
3. Funções de leitura duplicadas só para a equipe — duplica ~12 funções; descartada.

## Como
**Banco** — migration `20270102050000_escritorio_equipe.sql` (create or replace, mesmos revoke/grant):
- `_escritorio_pode(p_tenant)`: passa se `sou_equipe()` e o tenant existe em `tenant_owners`; senão, regra de hoje.
- `escritorio_tenants()`: se `sou_equipe()`, todos os `tenant_owners` (nome, tenant) em ordem de nome;
  senão, regra de hoje.
- `escritorio_eu()`: acrescenta `'equipe'` = conta em `equipe_commandah` (responde em aal1 também, como hoje).
- `escritorio_aceitar_convite` e o lado do dono ficam como estão (equipe não é membro: recusada).

**Página (`assets/js/sistema/escritorio.js`)**
- `escritorioDecidir`: não membro mas `eu.equipe` → aal2 abre o painel; aal1 pede o código do autenticador
  (a conta da equipe já tem fator; sem fator → tela "não é escritório").
- Painel no modo equipe: faixa no topo "Vendo como o escritório (equipe Commandah) · só leitura";
  título "Equipe Commandah"; sem o campo "Código de um cliente novo"; seletor de cliente sempre visível.
- `?escritorio&cliente=<tenant>` escolhe o cliente ao abrir (se estiver na lista).
- A sessão do `painel/` usa outra storageKey: na primeira vez a equipe entra de novo (e-mail, senha, código).

**Painel (`painel/painel.js`)** — botão "Ver como o escritório" na ficha (cartão Uso), link para
`../?escritorio&cliente=<tenant>` em nova aba.

**Testes**
- Bancada `db/t-escritorio-acesso.js` (casos novos): equipe aal2 lê `escritorio_vendas` de qualquer tenant e lista
  todos em `escritorio_tenants`; equipe aal1 recusada; equipe em tenant inexistente recusada; dono de B, admin
  de B e operador continuam recusados em A; equipe não aceita convite.
- CI `scripts/test-isolamento.js`: dono de B, admin de B e sem estabelecimento não leem `escritorio_vendas('t-a')`
  nem veem A em `escritorio_tenants`.
- Tela (e2e): equipe entra em `?escritorio`, vê a faixa, sem campo de código; `cliente=` escolhe o cliente.

**Ajuda** — linha no artigo do escritório em `ajuda/artigos.js`. Sem entrada em NOVIDADES (só a equipe vê).

## Chamadas do Claude
- Sem registro de acesso no `audit_log` (`_escritorio_pode` é `stable`); dá para acrescentar depois.
- Link do painel abre em nova aba.

## Publicação
Migration em produção só com "sim" do dono; publicar às 07:00 ou com ok dele.
