# Recebimentos integrados — Etapa 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir a base dos recebimentos integrados sem depender de fornecedor: tabelas, regras no banco, Edge Function `cobranca` com contrato único e fornecedor simulado, tela para cadastrar **qualquer** fornecedor (TEF house, Pix, link) e Financeiro › Cobranças com a fila Conferir.

**Architecture:** O banco guarda conectores, terminais, cobranças e eventos; só o servidor grava, e a baixa é uma função única que trava a linha. A Edge Function `cobranca` traduz cada fornecedor para o contrato (`criar`, `consultar`, `cancelar`, `devolver`, `lerAviso`, `testar`) por um catálogo; a lógica fica em módulos puros testados com Node, e `index.ts` só liga HTTP, JWT e Supabase. O site lê pelo RLS e age pela função.

**Tech Stack:** Postgres (Supabase, Vault, pg_cron/pg_net), Edge Function Deno/TS, front em JS clássico sem build, bancada `../auditoria-2026-11-03` (Postgres local, Playwright, `node --test` com TS nativo do Node 24).

**Spec:** `docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md` (aprovado em 03/12; respostas do item 11 registradas na Tarefa 1).

## Global Constraints

- Tudo entra **desligado**: sem conector cadastrado, nenhuma tela de venda, caixa, garçom ou fiado muda.
- O fornecedor simulado (`simulado`) **nunca** aparece em produção: só existe com o secret `COBRANCA_SIMULADO=1` (bancada).
- Segredos só no Vault, por estabelecimento; nunca voltam ao navegador nem aos registros (`cobranca_eventos`, `audit_log`, `console`). A tela mostra "configurado em dd/mm".
- Número de cartão nunca passa pelo Commandah; `dados_autorizacao` guarda só bandeira, parcelas, NSU, autorização, últimos 4.
- Situações comuns, exatamente: `criada`, `aguardando`, `paga`, `recusada`, `cancelada`, `expirada`, `devolvida`, `desconhecida`.
- Capacidades, exatamente: `pix`, `link_cartao`, `maquininha`. Origens: `fiado`, `venda`, `cardapio`.
- Validade padrão do link do fiado: 3 dias; do Pix no cardápio: 5 minutos (usadas a partir da etapa 2; a Tarefa 2 aceita `expira_em` de quem cria).
- Cadastrar conector, pausar e encerrar à mão: só administrador (`is_admin_like()`); cobrar: as permissões atuais de receber.
- Valores em centavos (`integer`) no banco e na função.
- Tela nova no padrão visual do sistema (central/cartões, toque mínimo 44 px), textos em português, escape com `h`/`jsArg`, ações que gravam por `singleFlight`.
- Depois de mexer em `assets/`: `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js`.
- TEF que roda no PC do caixa (DLL pelo agente) está **fora** (dono, 03/12).

## Review Focus

1. **Aviso e consulta ao mesmo tempo** (o fornecedor avisa enquanto a verificação agendada consulta): a baixa acontece uma vez só. Teste: Tarefa 2, `baixa concorrente lança uma vez`.
2. **Valor pago diferente do cobrado** (centavo a mais ou a menos): não vira `paga` limpa; vai para Conferir com motivo `valor_diferente`. Teste: Tarefa 2.
3. **Rede caiu no meio do `criar`** (fornecedor não respondeu): a cobrança fica `desconhecida` e uma nova cobrança para a mesma origem é recusada até consultar. Teste: Tarefa 4, `queda no criar vira desconhecida e bloqueia nova`.
4. **Aviso falso** (corpo forjado ou de outro conector): não muda nada; a situação vem sempre de `consultar`. Teste: Tarefa 4, `aviso falso não muda situação`.
5. **Estabelecimento B tentando ler ou agir na cobrança de A** (id adivinhado): RLS esconde e a função recusa. Teste: Tarefa 1 (RLS) e Tarefa 4 (`outro estabelecimento recebe 404`).

---

## File Structure

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/20261217000000_recebimentos_tabelas.sql` | tabelas, índices, RLS, grants |
| `supabase/migrations/20261217010000_recebimentos_funcoes.sql` | RPCs do servidor (criar, situação/baixa, segredos, encerrar, pendentes) e leitura para o site |
| `supabase/migrations/20261217020000_recebimentos_cron.sql` | verificação agendada das pendentes (pg_cron → função) |
| `supabase/functions/cobranca/contrato.ts` | tipos do contrato e das situações; sem imports externos |
| `supabase/functions/cobranca/simulado.ts` | fornecedor simulado com comportamentos por valor |
| `supabase/functions/cobranca/fornecedores.ts` | catálogo: id → campos de cadastro, capacidades, fábrica |
| `supabase/functions/cobranca/servico.ts` | regras das ações com dependências injetadas (banco, catálogo, relógio) |
| `supabase/functions/cobranca/index.ts` | HTTP, CORS, JWT, cliente Supabase, roteamento para `servico.ts` |
| `assets/js/sistema/recebimentos.js` | Configurações › Integrações › Recebimentos |
| `assets/js/gestao/cobrancas.js` | Financeiro › Cobranças e Conferir |
| `assets/js/core/config.js`, `core/navegacao.js`, `index.html` | menu, views, ordem dos scripts |
| bancada `db/t-recebimentos.js` | banco: RLS, baixa, idempotência |
| bancada `fn/t-cobranca.test.ts` | módulos da função com `node --test` |
| bancada `e2e/t152-recebimentos-config.js`, `e2e/t153-cobrancas.js` | telas |

---

### Task 1: Tabelas e RLS

**Files:**
- Create: `supabase/migrations/20261217000000_recebimentos_tabelas.sql`
- Modify: `docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md` (cabeçalho "Aprovado em 03/12/2026"; item 11 vira "Respostas do dono (03/12)": 3 dias; só quando alguém mandar; clube paga a taxa; WhatsApp ao admin só Conferir e devoluções; fiado começa só com Pix; visitante nome e celular obrigatórios, CPF opcional; TEF pelo agente fora)
- Test: bancada `db/t-recebimentos.js`

**Interfaces:**
- Produces (tabelas, todas com `tenant_id text not null references tenant_owners(tenant_id) on delete cascade`):
  - `pagamento_conectores(id uuid pk default gen_random_uuid(), tenant_id, fornecedor text not null, apelido text not null, capacidades text[] not null check (capacidades <@ array['pix','link_cartao','maquininha']), ambiente text not null check in ('teste','producao'), situacao text not null default 'ativo' check in ('ativo','pausado'), dados_publicos jsonb not null default '{}', segredos_id uuid, segredos_em timestamptz, criado_em, criado_por text)`
  - `pagamento_usos(tenant_id, uso text check in capacidades, conector_id uuid references pagamento_conectores on delete cascade, primary key (tenant_id, uso))`
  - `pagamento_terminais(id uuid pk, tenant_id, maquininha_id text not null, conector_id uuid not null references pagamento_conectores on delete cascade, codigo text not null, unique (tenant_id, maquininha_id), unique (conector_id, codigo))`
  - `cobrancas(id uuid pk, tenant_id, origem text check in ('fiado','venda','cardapio'), origem_id text not null, valor_centavos integer not null check > 0, capacidade text, conector_id uuid references pagamento_conectores, terminal_id uuid references pagamento_terminais, situacao text not null default 'criada' check in (as 8), chave text not null unique, referencia text, token_publico text unique, expira_em timestamptz, pago_em timestamptz, valor_pago_centavos integer, dados_autorizacao jsonb not null default '{}', conferir text check in ('valor_diferente','pago_apos_encerrar','encerrada_a_mao','devolvida') , conferido_em timestamptz, conferido_por text, criada_em timestamptz default now(), criada_por text, atualizada_em timestamptz default now(), unique (conector_id, referencia))`
  - `cobranca_eventos(id bigint identity pk, tenant_id, cobranca_id uuid references cobrancas on delete cascade, tipo text not null check in ('criar','aviso','consulta','mudanca','cancelar','devolver','encerrar','erro'), situacao text, detalhe jsonb not null default '{}', em timestamptz default now())`
  - Índices: `cobrancas(tenant_id, criada_em desc)`, parcial `cobrancas(situacao) where situacao in ('criada','aguardando','desconhecida')`, parcial `cobrancas(tenant_id) where conferir is not null and conferido_em is null`.
  - RLS ligado nas 5; `revoke all ... from public, anon, authenticated`; `grant all ... to service_role`; `grant select` a `authenticated` com policies:
    - `pagamento_conectores`, `pagamento_usos`, `pagamento_terminais`: `tenant_id = current_tenant_id()` (todos os papéis leem: o caixa precisa saber se há maquininha integrada; segredos não estão na tabela).
    - `cobrancas`, `cobranca_eventos`: `tenant_id = current_tenant_id()`.
  - Nenhuma policy de escrita.

- [ ] **Step 1: Write the failing test** `db/t-recebimentos.js` no molde de `db/t-escritorio-acesso.js` (PREP com `t-a`, `t-b`, admin e caixa de `t-a`; `como(ator)`; `caso()` em transação desfeita). Casos:

```js
await caso('caixa de A lê conector, uso e terminal de A', async () => {
  await como('postgres'); const k = await conector('t-a'); await uso('t-a','maquininha',k); await terminal('t-a','mq1',k,'T1');
  await como('caixa');
  assert.strictEqual((await um('select count(*)::int n from pagamento_conectores')).n, 1);
  assert.strictEqual((await um('select count(*)::int n from pagamento_usos')).n, 1);
  assert.strictEqual((await um('select count(*)::int n from pagamento_terminais')).n, 1);
});
await caso('dono de B não vê nada de A', async () => { /* cria em t-a; como ownerB: 0 em todas as 5 tabelas */ });
await caso('authenticated não grava em nenhuma das 5', async () => {
  await como('admin');
  assert.match(await erro(`insert into cobrancas(tenant_id,origem,origem_id,valor_centavos,chave) values ('t-a','venda','v1',100,'k1')`), /permission denied/);
  /* idem update em pagamento_conectores e delete em cobranca_eventos */
});
await caso('check recusa situação, capacidade e valor inválidos', async () => {
  await como('postgres');
  assert.match(await erro(`insert into cobrancas(tenant_id,origem,origem_id,valor_centavos,chave,situacao) values ('t-a','venda','v1',100,'k1','pago')`), /check/);
  assert.match(await erro(`insert into cobrancas(tenant_id,origem,origem_id,valor_centavos,chave) values ('t-a','venda','v1',0,'k2')`), /check/);
  assert.match(await erro(`insert into pagamento_conectores(tenant_id,fornecedor,apelido,capacidades,ambiente) values ('t-a','x','x',array['boleto'],'teste')`), /check/);
});
await caso('chave única e referência única por conector', async () => { /* 2º insert com mesma chave → duplicate key; mesma referencia em outro conector → ok */ });
```

- [ ] **Step 2: Run test to verify it fails**

Run (na bancada): `REPO=<worktree> bash db/up.sh > db/up-rec.log 2>&1 </dev/null && node db/t-recebimentos.js`
Expected: FALHOU (`relation "pagamento_conectores" does not exist`).

- [ ] **Step 3: Write the migration** com cabeçalho no padrão (data, t-rec, porquê, ROLLBACK: `drop table` das 5 na ordem inversa). Atualizar o spec (cabeçalho e item 11).

- [ ] **Step 4: Run test to verify it passes** — mesmo comando. Expected: todos `ok`, `up-rec.log` termina com `ok 20261217000000_recebimentos_tabelas.sql`.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261217000000_recebimentos_tabelas.sql docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md
git commit -m "Recebimentos etapa 1: tabelas e RLS (t-rec)"
```

---

### Task 2: Regras no banco (criar, baixa única, segredos, encerrar)

**Files:**
- Create: `supabase/migrations/20261217010000_recebimentos_funcoes.sql`
- Test: bancada `db/t-recebimentos.js` (acrescentar casos)

**Interfaces:**
- Consumes: tabelas da Tarefa 1.
- Produces (todas `security definer set search_path = ''`; as de servidor com `revoke ... from public, anon, authenticated; grant execute to service_role`):
  - `cobranca_criar(p_tenant text, p_origem text, p_origem_id text, p_valor integer, p_capacidade text, p_conector uuid, p_terminal uuid, p_chave text, p_expira timestamptz, p_por text) returns public.cobrancas` — mesma `p_chave` devolve a linha existente sem criar; outra chave com cobrança da mesma `(tenant, origem, origem_id)` em `criada|aguardando|desconhecida` → `raise exception 'COBRANCA_ABERTA'`; terminal com cobrança em `criada|aguardando|desconhecida` → `'TERMINAL_OCUPADO'`; conector pausado, de outro tenant ou sem a capacidade → `'CONECTOR_INDISPONIVEL'`; grava evento `criar`.
  - `cobranca_situacao(p_id uuid, p_situacao text, p_referencia text, p_valor_pago integer, p_dados jsonb, p_evento text) returns public.cobrancas` — **a baixa única**: `select ... for update`; grava evento sempre; regras:
    - situação final (`paga`, `recusada`, `cancelada`, `expirada`, `devolvida`) não volta para `criada|aguardando|desconhecida`;
    - `paga` vinda de `cancelada` ou `expirada` → situação `paga` e `conferir='pago_apos_encerrar'`;
    - `paga` com `p_valor_pago` diferente de `valor_centavos` → `conferir='valor_diferente'` (situação `paga`, `pago_em` gravado);
    - `paga` repetida não muda nada além do evento (aviso repetido);
    - `devolvida` → `conferir='devolvida'`;
    - `p_dados` só aceita as chaves `bandeira, parcelas, nsu, autorizacao, final_cartao, mensagem` (as outras são descartadas);
    - `referencia` só é gravada se ainda for nula.
  - `cobranca_pendentes(p_limite integer default 200) returns setof public.cobrancas` — `criada|aguardando|desconhecida` com `criada_em < now() - interval '20 seconds'`, mais antigas primeiro.
  - `conector_salvar(p_tenant text, p_id uuid, p_fornecedor text, p_apelido text, p_capacidades text[], p_ambiente text, p_publicos jsonb, p_segredos jsonb, p_por text) returns uuid` — cria ou atualiza; `p_segredos` não nulo vai para o Vault (`vault.create_secret`/`update_secret`, nome `cobranca_conector:<id>`), grava `segredos_em = now()`; segredos nunca no `audit_log` (grava só `{fornecedor, apelido, segredos_trocados: bool}`).
  - `conector_segredos(p_id uuid) returns jsonb` — decifra do Vault (só service_role).
  - `pagamento_uso_definir(p_tenant text, p_uso text, p_conector uuid)` — `p_conector` nulo apaga o uso; conector de outro tenant, pausado ou sem a capacidade → `'CONECTOR_INDISPONIVEL'`.
  - `pagamento_terminal_definir(p_tenant text, p_maquininha text, p_conector uuid, p_codigo text)` — código vazio apaga; conector de outro tenant ou sem `maquininha` → `'CONECTOR_INDISPONIVEL'`; terminal com cobrança aberta não muda (`'TERMINAL_OCUPADO'`).
  - `conector_remover(p_tenant text, p_id uuid, p_por text)` — recusa com `'CONECTOR_EM_USO'` se houver cobrança aberta; apaga segredo do Vault.
  - `cobranca_encerrar(p_id uuid, p_situacao text, p_motivo text) returns public.cobrancas` — **authenticated**, `is_admin_like()` e mesmo tenant (senão `'SEM_PERMISSAO'`); só de `desconhecida|aguardando|criada` para `cancelada|paga`; motivo com 5+ caracteres (`'MOTIVO_OBRIGATORIO'`); marca `conferir='encerrada_a_mao'`; grava evento `encerrar` e `audit_log(entity 'cobranca')`.
  - `cobranca_conferido(p_id uuid, p_nota text)` — authenticated, admin do tenant; grava `conferido_em/por`; evento `mudanca` com a nota.
  - Origem: dentro de `cobranca_situacao`, comentário marcando o ponto onde as etapas 2–4 lançam fiado/venda/cardápio **na mesma transação** (nada lança na etapa 1).

- [ ] **Step 1: Write the failing tests** (acrescentar em `db/t-recebimentos.js`, helper `cria(opts)` chamando `cobranca_criar` como postgres):

```js
await caso('mesma chave devolve a mesma cobrança', async () => { const a = await cria({chave:'k1'}); const b = await cria({chave:'k1'}); assert.strictEqual(a.id, b.id); assert.strictEqual(await qtd('cobrancas'), 1); });
await caso('outra cobrança da mesma origem aberta é recusada', async () => { await cria({chave:'k1'}); assert.match(await erro(criaSql({chave:'k2'})), /COBRANCA_ABERTA/); });
await caso('desconhecida também bloqueia nova cobrança da origem', async () => { const a = await cria({chave:'k1'}); await sit(a.id,'desconhecida'); assert.match(await erro(criaSql({chave:'k2'})), /COBRANCA_ABERTA/); });
await caso('terminal ocupado', async () => { await cria({chave:'k1', origem_id:'v1', terminal:T}); assert.match(await erro(criaSql({chave:'k2', origem_id:'v2', terminal:T})), /TERMINAL_OCUPADO/); });
await caso('conector pausado ou sem a capacidade', async () => { /* pausar → CONECTOR_INDISPONIVEL; capacidade pix em conector só maquininha → idem */ });
await caso('paga com valor certo: pago_em, sem conferir', async () => { const a = await cria({}); const r = await sit(a.id,'paga',{valor_pago:a.valor_centavos}); assert.strictEqual(r.situacao,'paga'); assert.ok(r.pago_em); assert.strictEqual(r.conferir, null); });
await caso('aviso repetido não muda pago_em', async () => { /* paga 2x; pago_em igual; 2 eventos */ });
await caso('valor diferente vai para Conferir', async () => { const a = await cria({valor:1000}); const r = await sit(a.id,'paga',{valor_pago:999}); assert.strictEqual(r.conferir,'valor_diferente'); });
await caso('pago depois de expirar vai para Conferir', async () => { const a = await cria({}); await sit(a.id,'expirada'); const r = await sit(a.id,'paga',{valor_pago:a.valor_centavos}); assert.strictEqual(r.situacao,'paga'); assert.strictEqual(r.conferir,'pago_apos_encerrar'); });
await caso('final não volta para aguardando', async () => { const a = await cria({}); await sit(a.id,'recusada'); assert.strictEqual((await sit(a.id,'aguardando')).situacao,'recusada'); });
await caso('baixa concorrente lança uma vez', async () => {
  // duas conexões: c1 abre transação e chama cobranca_situacao(paga) sem commit; c2 chama a mesma e espera o lock;
  // c1 commit; c2 termina. Esperado: 1 linha paga, pago_em igual ao de c1, 2 eventos 'aviso'/'consulta'.
});
await caso('dados_autorizacao descarta chave desconhecida (ex.: numero_cartao)', async () => { const a = await cria({}); const r = await sit(a.id,'paga',{valor_pago:a.valor_centavos, dados:{nsu:'1', numero_cartao:'4111111111111111'}}); assert.deepStrictEqual(Object.keys(r.dados_autorizacao), ['nsu']); });
await caso('conector_salvar guarda segredo no Vault e não no audit_log', async () => {
  const id = await salvarConector({segredos:{token:'SEGREDO-XYZ-123'}});
  assert.strictEqual((await um(`select public.conector_segredos($1) s`,[id])).s.token, 'SEGREDO-XYZ-123');
  assert.ok(!(await um(`select bool_or(meta::text like '%SEGREDO-XYZ%') v from audit_log`)).v);
  assert.ok(!(await um(`select bool_or(detalhe::text like '%SEGREDO-XYZ%') v from cobranca_eventos`)).v);
});
await caso('authenticated não chama as funções de servidor', async () => { await como('admin'); assert.match(await erro(criaSql({})), /permission denied/); /* idem conector_segredos */ });
await caso('encerrar: só admin, com motivo, marca Conferir', async () => {
  const a = await cria({}); await sit(a.id,'desconhecida');
  await como('caixa'); assert.match(await erro(`select public.cobranca_encerrar($1,'cancelada','não passou')`,[a.id]), /SEM_PERMISSAO/);
  await como('admin'); assert.match(await erro(`select public.cobranca_encerrar($1,'cancelada','x')`,[a.id]), /MOTIVO_OBRIGATORIO/);
  const r = await um(`select (public.cobranca_encerrar($1,'cancelada','cliente desistiu')).*`,[a.id]);
  assert.strictEqual(r.situacao,'cancelada'); assert.strictEqual(r.conferir,'encerrada_a_mao');
});
await caso('admin de B não encerra cobrança de A', async () => { /* ownerB → SEM_PERMISSAO */ });
await caso('pendentes: só abertas com mais de 20 s', async () => { /* uma criada agora, uma com criada_em -1min, uma paga → só a de -1min */ });
await caso('uso e terminal: só conector do próprio tenant e com a capacidade', async () => { /* conector de t-b em pagamento_uso_definir('t-a',...) → CONECTOR_INDISPONIVEL; conector só pix em terminal → idem; nulo/vazio apaga */ });
```

- [ ] **Step 2: Run** `node db/t-recebimentos.js` depois de `up.sh` — Expected: FALHOU nos casos novos (`function public.cobranca_criar ... does not exist`).

- [ ] **Step 3: Write the migration** com as funções acima (cabeçalho, ROLLBACK com `drop function` de cada uma).

- [ ] **Step 4: Run** de novo — Expected: todos `ok`.

- [ ] **Step 5: Commit** `git commit -m "Recebimentos etapa 1: criar, baixa única, segredos e encerrar no banco (t-rec)"`

---

### Task 3: Contrato, fornecedor simulado e catálogo

**Files:**
- Create: `supabase/functions/cobranca/contrato.ts`, `supabase/functions/cobranca/simulado.ts`, `supabase/functions/cobranca/fornecedores.ts`
- Test: bancada `fn/t-cobranca.test.ts` (roda com `node --test fn/t-cobranca.test.ts`; Node 24 tira os tipos sozinho; os módulos não podem ter `npm:`/`jsr:` nem `Deno.*`)

**Interfaces:**
- Produces (`contrato.ts`):

```ts
export type Situacao = "criada" | "aguardando" | "paga" | "recusada" | "cancelada" | "expirada" | "devolvida" | "desconhecida";
export type Capacidade = "pix" | "link_cartao" | "maquininha";
export type Autorizacao = { bandeira?: string; parcelas?: number; nsu?: string; autorizacao?: string; final_cartao?: string; mensagem?: string };
export type PedidoCobranca = { chave: string; valorCentavos: number; capacidade: Capacidade; terminal?: string; expiraEm?: string; descricao: string };
export type Exibir = { tipo: "qr"; copiaECola: string } | { tipo: "link"; url: string } | { tipo: "terminal" };
export type Resultado = { situacao: Situacao; valorPagoCentavos?: number; autorizacao?: Autorizacao; motivo?: string };
export interface Conector {
  criar(p: PedidoCobranca): Promise<{ referencia: string; exibir: Exibir }>;
  consultar(referencia: string): Promise<Resultado>;
  cancelar(referencia: string): Promise<{ cancelado: boolean }>;           // false = "não dá mais"
  devolver?(referencia: string, valorCentavos: number): Promise<Resultado>; // ausente = capacidade some da tela
  lerAviso(req: { cabecalhos: Record<string, string>; corpo: string }): Promise<{ referencia: string } | null>; // null = aviso não autêntico
  testar(): Promise<{ ok: true } | { ok: false; motivo: string }>;
}
export const FINAIS: Situacao[] = ["paga", "recusada", "cancelada", "expirada", "devolvida"];
export class ErroFornecedor extends Error { constructor(public tipo: "fora_do_ar" | "credencial" | "recusado", msg: string) { super(msg); } }
```

- Produces (`fornecedores.ts`):

```ts
export type Campo = { nome: string; rotulo: string; segredo: boolean; obrigatorio: boolean };
export type Fornecedor = { id: string; nome: string; capacidades: Capacidade[]; campos: Campo[]; terminal?: { rotulo: string }; fabrica(publicos: Record<string,string>, segredos: Record<string,string>, ambiente: "teste"|"producao"): Conector };
export function catalogo(env: { simulado: boolean }): Fornecedor[]; // sem simulado em produção
export function fornecedor(id: string, env: { simulado: boolean }): Fornecedor | null;
```
  Etapa 1 cadastra só `simulado` (capacidades as 3, campos `token` segredo obrigatório, `loja` público opcional; terminal "Código do terminal"). Cada fornecedor real entra na etapa 5 como um item a mais, sem mexer nas telas.

- Produces (`simulado.ts`): `export function criarSimulado(segredos: Record<string,string>, estado?: Map<string, Resultado>): Conector`. Comportamento pelos centavos do valor (determinístico, para a bancada):
  - `…01` → `consultar` devolve `recusada` com `motivo: "Saldo insuficiente"`;
  - `…02` → `aguardando` nas 2 primeiras consultas, depois `paga`;
  - `…03` → `criar` lança `ErroFornecedor("fora_do_ar")` **depois** de registrar a referência (queda no meio);
  - `…04` → `paga` com `valorPagoCentavos = valor - 1`;
  - demais → `paga` na primeira consulta, com `autorizacao {bandeira:"VISA", parcelas:1, nsu:"SIM"+n, autorizacao:"A"+n}` na maquininha;
  - `cancelar` de referência já `paga` → `{cancelado:false}`;
  - `lerAviso`: aceita só cabeçalho `x-simulado-assinatura` igual a HMAC-SHA256 do corpo com o `token` (Web Crypto `crypto.subtle`, que existe no Node e no Deno); corpo `{"referencia":"..."}`;
  - `testar`: `token` vazio → `{ok:false, motivo:"Token não informado"}`.

- [ ] **Step 1: Write the failing test** `fn/t-cobranca.test.ts`:

```ts
import { test } from "node:test"; import assert from "node:assert/strict";
const R = process.env.REPO + "/supabase/functions/cobranca/";
const { criarSimulado } = await import(R + "simulado.ts"); const { catalogo, fornecedor } = await import(R + "fornecedores.ts");
test("catálogo de produção não tem o simulado", () => { assert.equal(catalogo({ simulado: false }).some(f => f.id === "simulado"), false); assert.equal(fornecedor("simulado", { simulado: false }), null); });
test("simulado aprovado traz autorização sem número de cartão", async () => { const c = criarSimulado({ token: "t" }); const { referencia } = await c.criar({ chave: "k", valorCentavos: 1000, capacidade: "maquininha", descricao: "x" }); const r = await c.consultar(referencia); assert.equal(r.situacao, "paga"); assert.equal(r.autorizacao?.bandeira, "VISA"); assert.equal(JSON.stringify(r).includes("4111"), false); });
test("…01 recusa com motivo", async () => { /* 1001 → recusada, "Saldo insuficiente" */ });
test("…02 demora duas consultas", async () => { /* aguardando, aguardando, paga */ });
test("…03 cai no meio do criar", async () => { /* criar lança ErroFornecedor tipo fora_do_ar */ });
test("…04 paga com valor diferente", async () => { /* valorPagoCentavos 1003 para 1004 */ });
test("cancelar já paga não cancela", async () => { /* {cancelado:false} */ });
test("aviso com assinatura errada é recusado", async () => { /* lerAviso → null; com HMAC certo → {referencia} */ });
test("testar sem token explica o motivo", async () => { /* ok:false, motivo "Token não informado" */ });
```

- [ ] **Step 2: Run** `REPO=<worktree> node --test fn/t-cobranca.test.ts` — Expected: FAIL (`Cannot find module .../simulado.ts`).
- [ ] **Step 3: Implement** os três arquivos (o estado do simulado vive num `Map` por instância; `index.ts` guarda uma instância por conector enquanto a função está quente — na bancada basta).
- [ ] **Step 4: Run** de novo — Expected: todos `ok`.
- [ ] **Step 5: Commit** `git commit -m "Recebimentos etapa 1: contrato, catálogo e fornecedor simulado (t-rec)"`

---

### Task 4: Edge Function `cobranca`

**Files:**
- Create: `supabase/functions/cobranca/servico.ts`, `supabase/functions/cobranca/index.ts`
- Test: bancada `fn/t-cobranca.test.ts` (acrescentar; `servico.ts` testado com banco falso em memória)

**Interfaces:**
- Consumes: RPCs da Tarefa 2; `Conector`, `catalogo`, `fornecedor` da Tarefa 3.
- Produces (`servico.ts`):

```ts
export type Quem = { tenantId: string; papel: string; nome: string; admin: boolean; podeReceber: boolean };
export type Banco = {
  rpc(nome: string, args: Record<string, unknown>): Promise<unknown>;   // lança Error(message) como o supabase-js
  conector(id: string): Promise<{ id: string; tenant_id: string; fornecedor: string; ambiente: "teste"|"producao"; situacao: string; capacidades: string[]; dados_publicos: Record<string,string> } | null>;
  cobranca(id: string): Promise<{ id: string; tenant_id: string; conector_id: string; referencia: string|null; situacao: string; valor_centavos: number; expira_em: string|null } | null>;
  terminal(id: string): Promise<{ id: string; tenant_id: string; conector_id: string; codigo: string } | null>;
};
export function servico(deps: { banco: Banco; env: { simulado: boolean }; agora: () => Date }): {
  fornecedores(): { id: string; nome: string; capacidades: string[]; campos: Campo[]; terminal?: { rotulo: string } }[];
  salvarConector(q: Quem, b: { id?: string; fornecedor: string; apelido: string; capacidades: string[]; ambiente: string; publicos: Record<string,string>; segredos?: Record<string,string>; usos?: Capacidade[]; terminais?: { maquininhaId: string; codigo: string }[]; situacao?: "ativo"|"pausado" }): Promise<{ id: string }>;
  testarConector(q: Quem, id: string): Promise<{ ok: boolean; motivo?: string }>;
  cobrar(q: Quem, b: { origem: string; origemId: string; valorCentavos: number; capacidade: string; terminalId?: string; chave: string; expiraEm?: string }): Promise<{ cobranca: unknown; exibir?: Exibir }>;
  consultar(q: Quem, id: string): Promise<{ cobranca: unknown }>;
  cancelar(q: Quem, id: string): Promise<{ cobranca: unknown; naoDaMais?: boolean }>;
  aviso(conectorId: string, req: { cabecalhos: Record<string,string>; corpo: string }): Promise<{ status: number }>;
  verificar(): Promise<{ vistas: number }>;
};
export class ErroPublico extends Error { constructor(public status: number, msg: string) { super(msg); } }
```
  Regras: `salvarConector`/`testarConector` só `admin` (403 "Só o administrador cadastra recebimentos."); fornecedor fora do catálogo → 400; segredo obrigatório faltando num conector novo → 400. `cobrar` exige `podeReceber` e que conector/terminal sejam do tenant (senão 404); cria pela RPC (idempotente), chama `criar` do conector; `ErroFornecedor` ou exceção no `criar` → `cobranca_situacao(desconhecida, evento 'erro')` e resposta 502 "Não deu para falar com {apelido}. Confira na maquininha antes de cobrar de novo."; erro `COBRANCA_ABERTA` → 409 "Já existe uma cobrança em andamento para isto."; `TERMINAL_OCUPADO` → 409 "A maquininha está ocupada com outra cobrança.". `consultar` chama `consultar` do conector e grava por `cobranca_situacao(..., 'consulta')`. `cancelar`: `{cancelado:false}` → consulta e devolve `naoDaMais:true`. `aviso`: `lerAviso` null → 401 e nada muda; referência de outro conector → 404; válido → `consultar` e grava com evento `aviso` (a situação vem só da consulta). `verificar`: para cada `cobranca_pendentes`, consulta; `aguardando|criada` com `expira_em` passado → `cancelar` no fornecedor e grava `expirada` (se `cancelar` disser não dá mais, só consulta). Mensagens de erro nunca incluem segredos nem a resposta crua do fornecedor (vai só para `cobranca_eventos.detalhe.motivo`, cortado em 200).

- `index.ts`: rotas `POST /cobranca` com `{ acao, ... }` (`fornecedores|salvar|testar|cobrar|consultar|cancelar|verificar`) e `POST /cobranca/aviso/<conectorId>`. JWT conferido como em `notas-entrada/index.ts` (`caller`, `donoSessaoOk`); `podeReceber` = admin ou `tem_permissao('receber')` ou `tem_permissao('receber-fiado')` com o JWT de quem chama; `verificar` só com cabeçalho `x-segredo` igual ao secret `COBRANCA_SEGREDO`; `aviso` sem JWT. Deploy com `--no-verify-jwt`. `env.simulado = Deno.env.get("COBRANCA_SIMULADO") === "1"`.

- [ ] **Step 1: Write the failing tests** (em `fn/t-cobranca.test.ts`, com `bancoFalso()` que implementa as RPCs da Tarefa 2 em memória o suficiente):

```ts
test("caixa não cadastra conector", async () => { await assert.rejects(s.salvarConector(caixa, {...}), { status: 403 }); });
test("cobrar aprovado na maquininha grava paga pela consulta", async () => { const r = await s.cobrar(caixa, { origem:"venda", origemId:"v1", valorCentavos:1000, capacidade:"maquininha", terminalId:T, chave:"k1" }); await s.consultar(caixa, r.cobranca.id); assert.equal(banco.linha(r.cobranca.id).situacao, "paga"); });
test("queda no criar vira desconhecida e bloqueia nova", async () => { await assert.rejects(s.cobrar(caixa, {..., valorCentavos:1003, chave:"k1"}), { status: 502 }); assert.equal(banco.unica().situacao, "desconhecida"); await assert.rejects(s.cobrar(caixa, {..., chave:"k2"}), { status: 409 }); });
test("repetir o cobrar com a mesma chave não cria outra", async () => { /* 2 chamadas, 1 linha, criar do conector chamado 1x */ });
test("aviso falso não muda situação", async () => { const r = await s.aviso(K, { cabecalhos: { "x-simulado-assinatura": "errada" }, corpo: '{"referencia":"x"}' }); assert.equal(r.status, 401); assert.equal(banco.unica().situacao, "aguardando"); });
test("aviso repetido e fora de ordem: uma baixa", async () => { /* 2 avisos válidos + 1 consulta → 1 pago_em */ });
test("outro estabelecimento recebe 404", async () => { await assert.rejects(s.consultar(caixaB, idDeA), { status: 404 }); });
test("cancelar já paga devolve naoDaMais e situação paga", async () => {});
test("verificar expira a pendente vencida", async () => { /* expira_em no passado, valor …02 → expirada */ });
test("mensagem de erro não vaza segredo", async () => { /* conector com token 'SEGREDO-1'; erro do fornecedor com o token no texto → mensagem pública sem 'SEGREDO-1' */ });
```

- [ ] **Step 2: Run** `REPO=<worktree> node --test fn/t-cobranca.test.ts` — Expected: FAIL (`servico.ts` não existe).
- [ ] **Step 3: Implement** `servico.ts` e `index.ts`.
- [ ] **Step 4: Run** de novo — Expected: todos `ok`. Conferir o tipo de `index.ts` com `npx --yes deno@2 check supabase/functions/cobranca/index.ts` (se o `npx deno` não rodar nesta máquina, registrar no PR e conferir no deploy de teste).
- [ ] **Step 5: Commit** `git commit -m "Recebimentos etapa 1: Edge Function cobranca com contrato único (t-rec)"`

---

### Task 5: Verificação agendada

**Files:**
- Create: `supabase/migrations/20261217020000_recebimentos_cron.sql`

**Interfaces:**
- Consumes: ação `verificar` (Tarefa 4).
- Produces: job `cobranca-verificar`, a cada minuto, `net.http_post` para `/functions/v1/cobranca` com corpo `{"acao":"verificar"}` e cabeçalho `x-segredo` do Vault `cobranca_segredo`; no molde de `20261128010000_notas_entrada_cron.sql` (só avisa quando não há pg_cron/pg_net; passos de publicação no cabeçalho; ROLLBACK `cron.unschedule('cobranca-verificar')`). Sem conector cadastrado, `cobranca_pendentes` volta vazio e a função não chama ninguém.

- [ ] **Step 1:** Rodar `bash db/up.sh` na bancada — Expected antes da migration: nada a testar além da subida.
- [ ] **Step 2: Write** a migration.
- [ ] **Step 3: Run** `bash db/up.sh` — Expected: `ok 20261217020000_recebimentos_cron.sql` e o aviso `pg_cron/pg_net indisponivel` no log; `node db/t-recebimentos.js` continua todo `ok`.
- [ ] **Step 4: Commit** `git commit -m "Recebimentos etapa 1: verificação agendada das pendentes (t-rec)"`

---

### Task 6: Tela Configurações › Integrações › Recebimentos

**Files:**
- Create: `assets/js/sistema/recebimentos.js`
- Modify: `assets/js/core/config.js` (grupo novo `{ label:'Integrações', items:[ {label:'Recebimentos', icon:ICN.plug, perm:'config-sistema', soAdmin:true, view:'recebimentos', desc:'Pix, link e maquininha integrados: cadastre os fornecedores.'} ] }` na central de Configurações; título da view em `navegacao.js` linha 7), `assets/js/core/navegacao.js` (render da view como a de `conferencia`), `index.html` (`<div class="view" id="view-recebimentos">` e a tag do script depois de `sistema/` anteriores, com o mesmo `?v=`)
- Test: bancada `e2e/t152-recebimentos-config.js`

**Interfaces:**
- Consumes: tabelas (leitura pelo RLS: `pagamento_conectores`, `pagamento_usos`, `pagamento_terminais`); função `cobranca` ações `fornecedores`, `salvar`, `testar`; `state.maquininhas` (cadastro existente).
- Produces: `renderRecebimentos(el?)`, `recebimentosEstado`, `recebimentosSalvar` (singleFlight), `recebimentosTestar(id)`, `recebimentosPausar(id)`, `recebimentosUso(uso, conectorId)`, `recebimentosTerminal(maquininhaId, conectorId, codigo)`. Para as telas das etapas 3–4: `recebimentosAtivo(uso): {conectorId, apelido} | null` (lê o que foi carregado; sem conector = `null`, e as telas de venda ficam como hoje).

Tela (no padrão da central: cartões, "‹ Voltar" + título):
- Início: lista de conectores (apelido, fornecedor, capacidades, ambiente "Teste"/"Produção", situação, "Senha configurada em dd/mm"); botão **Adicionar recebimento**; bloco "Qual atende cada uso" com três selects (Pix, Link de cartão, Maquininha) só com os conectores ativos daquela capacidade e "Nenhum".
- Adicionar/editar: escolher fornecedor (lista do catálogo da função; vazia → "Nenhum fornecedor disponível ainda. Fale com o suporte do Commandah."), apelido, ambiente, capacidades (só as do fornecedor), campos do fornecedor (segredo em `type="password"`, `autocomplete="off"`, nunca preenchido de volta; editar mostra "deixe em branco para manter"), **Testar conexão** (mostra o motivo devolvido), **Pausar/Reativar**.
- Maquininhas do conector (se tiver `maquininha`): uma linha por maquininha cadastrada com o código do terminal.
- Usos, terminais e Pausar/Reativar gravam pela ação `salvar` (`usos`, `terminais`, `situacao`), que chama `pagamento_uso_definir` e `pagamento_terminal_definir` (Tarefa 2).

- [ ] **Step 1: Write the failing test** `e2e/t152-recebimentos-config.js` (molde `t149`; a chamada à função é interceptada com `page.route('**/functions/v1/cobranca', ...)` devolvendo o catálogo com o `simulado` e gravando o corpo recebido; as tabelas vêm do `fakesupa`):

```js
check('item Recebimentos aparece em Configurações para o admin', ...);
check('caixa não vê o item', ...);
check('sem fornecedor no catálogo: aviso "Nenhum fornecedor disponível ainda"', ...);
check('adicionar simulado: campos token (password) e loja; salvar manda segredos e não guarda na tela', /* corpo.segredos.token === 'abc'; depois, input do token vazio e texto "Senha configurada em" */);
check('Testar conexão mostra o motivo', /* rota devolve {ok:false,motivo:'Token não informado'} → texto na tela */);
check('uso Maquininha só lista conector com essa capacidade', ...);
check('código do terminal por maquininha vai no salvar', /* corpo.terminais[0] = {maquininhaId:'mq1', codigo:'T1'} */);
check('apelido com HTML é escapado', ...);
check('sem conector: tela de pagamento igual à de hoje (sem "Cobrar na maquininha")', ...);
```

- [ ] **Step 2: Run** `FAKE_STAFF_AUTH=1 node e2e/t152-recebimentos-config.js <worktree>` — Expected: FALHA (`item Recebimentos aparece...`).
- [ ] **Step 3: Implement** a tela, o menu, a view e a tag; `node scripts/bump-version.js`.
- [ ] **Step 4: Run** o teste — Expected: todos `ok`; `node scripts/check-app.js` e `node scripts/check-load-order.js` sem erro; capturas em `out-t152/` claras e escuras conferidas no Chrome.
- [ ] **Step 5: Commit** `git commit -m "Recebimentos etapa 1: tela Configurações › Integrações › Recebimentos (t-rec)"`

---

### Task 7: Financeiro › Cobranças e Conferir

**Files:**
- Create: `assets/js/gestao/cobrancas.js`
- Modify: `assets/js/core/config.js` (Financeiro › grupo `Conferência`: `{label:'Cobranças', desc:'Pix, link e maquininha integrados, e o que precisa conferir.', icon:ICN.listCheck, perm:'conferir-pagamentos', soAdmin:true, view:'cobrancas', escondeSemPerm:true}`; o item só aparece com ao menos um conector — usar a mesma regra de esconder já usada por `itemEscondido` com uma condição nova `soComRecebimentos:true`), `assets/js/core/navegacao.js`, `index.html`
- Test: bancada `e2e/t153-cobrancas.js`

**Interfaces:**
- Consumes: `cobrancas`, `cobranca_eventos` (RLS), `cobranca_encerrar`, `cobranca_conferido` (RPC authenticated, Tarefa 2), `recebimentosEstado.conectores` (Tarefa 6).
- Produces: `renderCobrancas(el?)`, `cobEstado {de, ate, situacao, capacidade, origem, aba:'todas'|'conferir'}`, `cobrancasEncerrar(id)`, `cobrancasConferido(id)`.

Tela (molde `gestao/conferencia.js`): filtros De/Até (padrão últimos 7 dias), Situação, Forma (Pix/Link/Maquininha), Origem (Fiado/Venda/Cardápio); totais por situação; tabela Data, Hora, Valor, Forma, Conector, Origem, Situação, Autorização (bandeira · parcelas · NSU), Quem criou; aba **Conferir** com contador (linhas com `conferir` e sem `conferido_em`) e motivo em texto: `valor_diferente` "Pago com valor diferente (R$ x de R$ y)", `pago_apos_encerrar` "Pago depois de cancelada ou vencida", `encerrada_a_mao` "Encerrada à mão: {motivo}", `devolvida` "Devolvida". Linha `desconhecida` mostra **Conferindo** e o botão **Encerrar à mão** (admin; janela com Paga/Cancelada e motivo obrigatório). Na Conferir, **Marcar como conferido** com nota opcional. Clique na linha abre os eventos (data, tipo, situação; sem detalhe técnico além do motivo). Exportar planilha como na Conferência.

- [ ] **Step 1: Write the failing test** `e2e/t153-cobrancas.js` (semente no `fakesupa` com 6 cobranças: paga, recusada, desconhecida, paga+valor_diferente, paga+pago_apos_encerrar, de outro tenant; RPCs interceptadas):

```js
check('sem conector, o item Cobranças não aparece no Financeiro', ...);
check('com conector, aparece e abre com os últimos 7 dias', ...);
check('lista 5 cobranças (a de outro estabelecimento não)', ...);
check('Conferir mostra 2 com os motivos em texto', /Pago com valor diferente \(R\$ 9,99 de R\$ 10,00\)/ e /Pago depois de cancelada ou vencida/);
check('desconhecida mostra Conferindo e Encerrar à mão', ...);
check('Encerrar sem motivo não envia', ...);
check('Encerrar com motivo chama cobranca_encerrar e a linha vira Cancelada', ...);
check('caixa não vê Encerrar nem Conferir', ...);
check('Marcar como conferido tira da aba Conferir', ...);
check('autorização mostra VISA · 1x · NSU e nunca número de cartão', ...);
check('filtro Forma = Pix deixa só as de Pix', ...);
```

- [ ] **Step 2: Run** `FAKE_STAFF_AUTH=1 node e2e/t153-cobrancas.js <worktree>` — Expected: FALHA.
- [ ] **Step 3: Implement**; `node scripts/bump-version.js`.
- [ ] **Step 4: Run** o teste, `check-app`, `check-load-order` — Expected: todos `ok`; capturas conferidas; rodar também `t2`, `t82` e `t100` para ver que caixa e venda ficaram iguais à `main`.
- [ ] **Step 5: Commit** `git commit -m "Recebimentos etapa 1: Financeiro › Cobranças e Conferir (t-rec)"`

---

### Task 8: Fechamento da etapa

**Files:**
- Modify: `docs/HANDOFF.md` (seção nova "Recebimentos integrados": o que existe, tudo desligado, passos de publicação), `assets/js/sistema/novidades.js` (entrada só ao publicar)

- [ ] **Step 1:** Rodar tudo: `bash db/up.sh && node db/t-recebimentos.js`; `node --test fn/t-cobranca.test.ts`; `t152`, `t153`, `t2`, `t82`, `t100` — Expected: todos `ok` (falhas já conhecidas da `main` em t2 anotadas no HANDOFF continuam iguais).
- [ ] **Step 2:** Escrever no PR os passos de publicação (só com o "sim" do dono, fora do horário: 03:00): migrations 20261217000000, 010000, 020000 + `migration repair`; `COBRANCA_SEGREDO` (secret + Vault `cobranca_segredo`); deploy `npx supabase functions deploy cobranca --project-ref ezfoymdesmarpunmixbs --use-api --no-verify-jwt --yes`; **não** criar `COBRANCA_SIMULADO` em produção; merge.
- [ ] **Step 3:** Revisão final por outro agente (sonnet) no branch inteiro; corrigir; abrir o PR.
- [ ] **Step 4: Commit** `git commit -m "Recebimentos etapa 1: handoff e passos de publicação (t-rec)"`
