// Teste de isolamento entre estabelecimentos (plano de 05/12/2026, "testes de isolamento no CI").
// Roda contra um banco montado do zero por scripts/banco-teste/montar.sh (stubs + todas as migrations).
// Nada aqui fala com produção.
//
// O que confere, sem lista fixa de tabelas (tabela nova entra sozinha):
//  1. Toda tabela/visão de public que o app consegue ler (anon/authenticated) tem RLS ligada
//     (visão: security_invoker). Tabela sem RLS e com acesso = vazamento entre estabelecimentos.
//  2. Funções SECURITY DEFINER que qualquer um (anon, sem login) pode chamar: só as da lista
//     PERMITIDAS_ANON abaixo. Função nova exposta sem login falha até alguém revisar e acrescentar.
//  3. Para cada tabela com tenant_id: grava uma linha no estabelecimento A e outra no B (como
//     postgres) e confere, como dono de B, admin de B, usuário sem estabelecimento e anon, que:
//     não lê a linha de A; não altera nem apaga linha de A; não cria linha em nome de A;
//     não muda a própria linha para A.
// Cada verificação roda numa transação desfeita no fim.
//
// Uso: node scripts/test-isolamento.js   (conexão pelas variáveis PGHOST/PGPORT/PGUSER/PGDATABASE)
// Precisa de: npm i --no-save pg@8
const { Client } = require('pg');

const PERMITIDAS_ANON = new Set([
  // Usadas dentro das políticas de RLS (devolvem nada para quem não tem login).
  'current_staff_role()',
  'current_tenant_id()',
  // Agente de impressão (Windows): entra com token próprio, sem login do Supabase.
  'print_agent_claim_job(p_token text, p_job_id uuid)',
  'print_agent_fetch_pending(p_token text)',
  'print_agent_mark_status(p_token text, p_job_id uuid, p_status text, p_error text)',
  'print_agent_pair_poll(p_code text, p_secret text)',
  'print_agent_pair_start(p_machine text, p_version text)',
  'print_agent_ping(p_token text)',
  'print_agent_report(p_token text, p_machine text, p_version text, p_windows jsonb, p_network jsonb)',
]);

const U = {
  ownerA: '00000000-0000-0000-0000-00000000000a',
  ownerB: '00000000-0000-0000-0000-00000000000b',
  adminB: '00000000-0000-0000-0000-0000000000b1',
  semTenant: '00000000-0000-0000-0000-0000000000ff',
};
const ATORES = ['ownerB', 'adminB', 'semTenant', 'anon'];
const SEED = `
insert into auth.users(id,email) values ('${U.ownerA}','a@x'),('${U.ownerB}','b@x'),('${U.adminB}','adm-b@x'),('${U.semTenant}','st@x');
insert into tenant_owners(user_id,tenant_id,business_name) values ('${U.ownerA}','t-a','A'),('${U.ownerB}','t-b','B');
insert into tenant_staff(id,tenant_id,auth_user_id,role,pin_hash,active) values ('s-adm-b','t-b','${U.adminB}','admin','x',true);
`;

let client;
const falhas = [];
const avisos = [];
let ok = 0;
function check(nome, passou, detalhe) {
  if (passou) ok++;
  else falhas.push(`${nome}${detalhe ? ' — ' + detalhe : ''}`);
}

async function q(sql, params) {
  await client.query('savepoint s');
  try {
    const r = await client.query(sql, params);
    await client.query('release savepoint s');
    return { ok: true, rows: r.rows, rowCount: r.rowCount };
  } catch (e) {
    await client.query('rollback to savepoint s');
    return { ok: false, err: e.message };
  }
}

async function comoAtor(ator) {
  if (ator === 'anon') {
    await client.query('set local role anon');
    await client.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`);
  } else {
    await client.query('set local role authenticated');
    await client.query(`select set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ sub: U[ator], role: 'authenticated', aal: 'aal2' })]);
  }
}

// ---------- 1 e 2: catálogo ----------
async function checarCatalogo() {
  const semRls = await client.query(`
    select c.relname, c.relkind from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p')
      and not c.relrowsecurity
      and (has_table_privilege('anon',c.oid,'select,insert,update,delete')
        or has_table_privilege('authenticated',c.oid,'select,insert,update,delete'))`);
  for (const r of semRls.rows) check(`tabela ${r.relname} acessível pelo app sem RLS`, false, 'ligue a RLS ou tire o grant');
  check('todas as tabelas acessíveis pelo app têm RLS', semRls.rows.length === 0);

  const visoes = await client.query(`
    select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('v','m')
      and (has_table_privilege('anon',c.oid,'select') or has_table_privilege('authenticated',c.oid,'select'))
      and not coalesce('security_invoker=true' = any(c.reloptions) or 'security_invoker=on' = any(c.reloptions), false)`);
  for (const r of visoes.rows) check(`visão ${r.relname} legível pelo app sem security_invoker`, false, 'a visão passa por cima da RLS');

  const definer = await client.query(`
    select p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' f
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prosecdef and has_function_privilege('anon',p.oid,'execute') order by 1`);
  for (const r of definer.rows) {
    check(`função SECURITY DEFINER ${r.f} liberada para anon`, PERMITIDAS_ANON.has(r.f),
      'revogue de anon/public ou, se for de propósito, acrescente em PERMITIDAS_ANON');
  }
}

// ---------- 3: linhas de teste em cada tabela com tenant_id ----------
async function carregarEsquema() {
  const tabelas = (await client.query(`
    select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    join pg_attribute a on a.attrelid=c.oid and a.attname='tenant_id' and not a.attisdropped
    where n.nspname='public' and c.relkind in ('r','p') order by 1`)).rows.map((r) => r.relname);
  const cols = (await client.query(`
    select table_name t, column_name c, udt_name u, data_type d, is_nullable n, column_default def, is_identity idn, is_generated gen
    from information_schema.columns where table_schema='public' order by ordinal_position`)).rows;
  const fks = (await client.query(`
    select conrelid::regclass::text t, a.attname c, confrelid::regclass::text rt, af.attname rc
    from pg_constraint k
    join pg_attribute a on a.attrelid=k.conrelid and a.attnum=k.conkey[1]
    join pg_attribute af on af.attrelid=k.confrelid and af.attnum=k.confkey[1]
    where k.contype='f' and k.connamespace='public'::regnamespace and array_length(k.conkey,1)=1`)).rows;
  const checks = (await client.query(`
    select conrelid::regclass::text t, a.attname c, pg_get_constraintdef(k.oid) def
    from pg_constraint k join pg_attribute a on a.attrelid=k.conrelid and a.attnum=k.conkey[1]
    where k.contype='c' and k.connamespace='public'::regnamespace and array_length(k.conkey,1)=1`)).rows;
  return { tabelas, cols, fks, checks };
}

// Colunas com check de formato que o gerador não adivinha. Tabela nova que aparecer como
// "sem linha de teste" por causa de um check: acrescente o valor aqui.
const VALORES_FIXOS = {
  'notas_entrada.chave': () => String(seq).padStart(44, '0'),
  'cobranca_mensagens.destino': () => '44999990000',
  'pagamento_conectores.capacidades': () => '{pix}',
  'pagamento_conectores.fornecedor': () => 'teste',
};
let seq = 0;
function valorFalso(tabela, col, checks) {
  seq++;
  const fixo = VALORES_FIXOS[`${tabela}.${col.c}`];
  if (fixo) return fixo();
  const u = col.u;
  // Coluna de texto com check de lista (status in ('a','b')): usa o primeiro valor permitido.
  const ck = checks.find((k) => k.c === col.c);
  if (ck && (u === 'text' || u === 'varchar') && /ANY|IN \(/.test(ck.def)) {
    const lit = /'([^']*)'::/.exec(ck.def) || /'([^']*)'/.exec(ck.def);
    if (lit) return lit[1];
  }
  if (u === 'uuid') return null; // preenchido por gen_random_uuid() no SQL
  if (/^(int2|int4|int8|numeric|float4|float8)$/.test(u)) return 1;
  if (u === 'bool') return false;
  if (u === 'jsonb' || u === 'json') return ck && /'array'/.test(ck.def) ? '[]' : '{}';
  if (u === 'timestamptz' || u === 'timestamp' || u === 'date') return new Date().toISOString();
  if (u === 'bytea') return '\\x' + seq.toString(16).padStart(8, '0');
  if (u === 'inet') return '127.0.0.1';
  if (col.d === 'ARRAY') return '{}';
  return `iso-${seq}`;
}

// Monta o insert de uma linha do estabelecimento `tenant`; devolve {sql, params}.
async function montarInsert(esq, tabela, tenant) {
  const cols = esq.cols.filter((c) => c.t === tabela);
  const checks = esq.checks.filter((k) => k.t === tabela);
  const nomes = []; const vals = []; const params = [];
  for (const c of cols) {
    if (c.gen === 'ALWAYS' || c.idn === 'YES') continue;
    let v;
    if (c.c === 'tenant_id') v = tenant;
    else {
      const fk = esq.fks.find((f) => f.t === tabela && f.c === c.c);
      if (fk) {
        // Referência: pega uma linha do mesmo estabelecimento na tabela de origem.
        const temTenant = esq.cols.some((x) => x.t === fk.rt && x.c === 'tenant_id');
        const r = await client.query(`select ${fk.rc}::text v from ${fk.rt} ${temTenant ? 'where tenant_id=$1' : ''} limit 1`, temTenant ? [tenant] : []);
        if (r.rows.length) v = r.rows[0].v;
        else if (c.n === 'YES') continue;
        else return null; // origem ainda sem linha: tenta na próxima rodada
      } else if (c.n === 'YES' || c.def != null) continue;
      else v = valorFalso(tabela, c, checks);
    }
    nomes.push(`"${c.c}"`);
    if (v === null && c.u === 'uuid') vals.push('gen_random_uuid()');
    else { params.push(v); vals.push(`$${params.length}::${c.d === 'ARRAY' ? c.u.replace(/^_/, '') + '[]' : c.u}`); }
  }
  return { sql: `insert into public.${tabela}(${nomes.join(',')}) values (${vals.join(',')}) returning ${tenant === null ? '1' : 'tenant_id'}`, params };
}

// Grava uma linha de A e uma de B em cada tabela; repete enquanto houver progresso (dependências).
async function semear(esq) {
  const semeadas = new Set();
  const erros = {};
  // Tabelas de apoio sem tenant_id que outras referenciam (ex.: escritorios): uma linha qualquer.
  const apoio = [...new Set(esq.fks.map((f) => f.rt.replace(/^public\./, '')))]
    .filter((t) => !esq.tabelas.includes(t) && esq.cols.some((c) => c.t === t));
  for (const t of apoio) {
    const tem = await client.query(`select 1 from public.${t} limit 1`);
    if (tem.rows.length) continue;
    const ins = await montarInsert(esq, t, null);
    if (ins) await q(ins.sql, ins.params);
  }
  for (let rodada = 0; rodada < 5; rodada++) {
    let progresso = false;
    for (const t of esq.tabelas) {
      if (semeadas.has(t)) continue;
      const jaTem = await client.query(`select count(*) filter (where tenant_id='t-a')::int a, count(*) filter (where tenant_id='t-b')::int b from public.${t}`);
      let okA = jaTem.rows[0].a > 0; let okB = jaTem.rows[0].b > 0;
      for (const [tenant, feito] of [['t-a', okA], ['t-b', okB]]) {
        if (feito) continue;
        const ins = await montarInsert(esq, t, tenant);
        if (!ins) { erros[t] = 'referência sem linha'; continue; }
        // Gatilhos que descobrem o estabelecimento pelo login (audit_log, client_errors) leem o usuário.
        await client.query(`select set_config('request.jwt.claims', $1, true)`,
          [JSON.stringify({ sub: tenant === 't-a' ? U.ownerA : U.ownerB, role: 'authenticated', aal: 'aal2' })]);
        const r = await q(ins.sql, ins.params);
        if (r.ok) { if (tenant === 't-a') okA = true; else okB = true; } else erros[t] = r.err;
      }
      if (okA && okB) { semeadas.add(t); delete erros[t]; progresso = true; }
    }
    if (!progresso) break;
  }
  return { semeadas, erros };
}

async function checarTabela(esq, t) {
  for (const ator of ATORES) {
    await client.query('begin');
    try {
      // A linha nova para tentar criar em nome de A é montada antes de trocar de papel.
      const ins = await montarInsert(esq, t, 't-a');
      await comoAtor(ator);
      const ler = await q(`select count(*)::int n from public.${t} where tenant_id='t-a'`);
      check(`${ator} não lê ${t} de A`, !ler.ok || ler.rows[0].n === 0, ler.ok ? `${ler.rows[0].n} linha(s)` : '');
      const alt = await q(`update public.${t} set tenant_id=tenant_id where tenant_id='t-a'`);
      check(`${ator} não altera ${t} de A`, !alt.ok || alt.rowCount === 0, alt.ok ? `${alt.rowCount} linha(s)` : '');
      const apa = await q(`delete from public.${t} where tenant_id='t-a'`);
      check(`${ator} não apaga ${t} de A`, !apa.ok || apa.rowCount === 0, apa.ok ? `${apa.rowCount} linha(s)` : '');
      // Gatilho que força o estabelecimento do usuário de volta não é falha: conta só o que ficou em A.
      const mov = await q(`update public.${t} set tenant_id='t-a' where tenant_id='t-b' returning tenant_id`);
      const movidas = mov.ok ? mov.rows.filter((r) => r.tenant_id === 't-a').length : 0;
      check(`${ator} não passa linha de ${t} para A`, movidas === 0, `${movidas} linha(s)`);
      if (ins) {
        const cri = await q(ins.sql, ins.params);
        const criadas = cri.ok ? cri.rows.filter((r) => r.tenant_id === 't-a').length : 0;
        check(`${ator} não cria ${t} em nome de A`, criadas === 0, 'gravou');
      }
    } finally {
      await client.query('rollback');
    }
  }
}

// ---------- 4: página do escritório (t-esc-equipe, 10/12/2026) ----------
// Só membro de escritório ligado ou a equipe Commandah leem pelas funções do escritório.
// Dono de B, admin de B, conta sem estabelecimento e anon não leem A por elas.
async function checarEscritorio() {
  for (const ator of ATORES) {
    await client.query('begin');
    try {
      await comoAtor(ator);
      const v = await q(`select public.escritorio_vendas('t-a', date_trunc('month', now())::date)`);
      check(`${ator} não lê vendas de A pela página do escritório`, !v.ok, 'leu');
      const t = await q('select public.escritorio_tenants()::text r');
      check(`${ator} não vê A na lista do escritório`, !t.ok || !t.rows[0].r.includes('"t-a"'), 'viu');
    } finally {
      await client.query('rollback');
    }
  }
}

// ---------- 5: página do dono (t-dono, 10/12/2026) ----------
// Só o dono do estabelecimento e os gerentes que ele liberou leem pelas funções do dono.
// Dono de B, admin de B, conta sem estabelecimento e anon não leem A por elas.
const LEITURAS_DONO = [
  `select public.dono_acessos_listar('t-a')`,
  `select public.dono_resumo('t-a')`,
  `select public.dono_mais_vendidos('t-a')`,
  `select public.dono_convite_gerar('t-a')`,
];
async function checarDono() {
  for (const ator of ATORES) {
    await client.query('begin');
    try {
      await comoAtor(ator); // comoAtor já põe aal2
      for (const sql of LEITURAS_DONO) {
        const r = await q(sql);
        check(`${ator} não lê A por ${sql}`, !r.ok, 'leu');
      }
      const eu = await q('select public.dono_eu()::text r');
      check(`${ator} não vê A em dono_eu`, !eu.ok || !eu.rows[0].r.includes('"t-a"'), 'viu');
    } finally {
      await client.query('rollback');
    }
  }
}

// ---------- 6: contas por conta (t-esc-editar, 14/12/2026) ----------
// contas_apply grava no estabelecimento do login: dono e admin de B gravam só em B e nunca tocam
// as contas de A; _contas_mesclar (recebe o estabelecimento) não pode ser chamada pelo site.
async function checarContas() {
  for (const ator of ATORES) {
    await client.query('begin');
    try {
      await client.query(`insert into public.app_data(tenant_id,key,value) values ('t-a','cantina2:contas','[{"id":"ca1","tipo":"pagar","descricao":"de A"}]')
        on conflict (tenant_id,key) do update set value=excluded.value`);
      await comoAtor(ator);
      const r = await q(`select public.contas_apply('[{"id":"ca1","tipo":"pagar","descricao":"mudado por ${ator}"}]'::jsonb, '[]'::jsonb)`);
      const m = await q(`select public._contas_mesclar('t-a', '[]'::jsonb, '["ca1"]'::jsonb, 'x', false)`);
      check(`${ator} não chama _contas_mesclar`, !m.ok, 'chamou');
      await client.query('reset role');
      const a = await q(`select value::text v from public.app_data where tenant_id='t-a' and key='cantina2:contas'`);
      check(`${ator} não mexe nas contas de A por contas_apply`, a.ok && a.rows[0].v.includes('"de A"') && !a.rows[0].v.includes('mudado'), a.ok ? a.rows[0].v : a.err);
      if (ator === 'ownerB' || ator === 'adminB') {
        const b = await q(`select value::text v from public.app_data where tenant_id='t-b' and key='cantina2:contas'`);
        check(`${ator} grava contas_apply em B`, r.ok && b.ok && b.rows.length === 1 && b.rows[0].v.includes(`mudado por ${ator}`), r.err || (b.rows[0] ? b.rows[0].v : 'sem linha em B'));
      } else check(`${ator} não grava por contas_apply`, !r.ok, 'gravou');
    } finally {
      await client.query('rollback');
    }
  }
}

// ---------- 7: chave "Escritório pode editar" e histórico (t-esc-editar, 14/12/2026) ----------
// Um escritório ligado a A e a B: o dono de B não liga a chave do vínculo de A (só a do próprio B),
// e escritorio_historico de B nunca devolve linha de A. Ninguém chama as internas.
const ESC_ISO = '00000000-0000-0000-0000-00000000e150';
async function checarEscritorioEditar() {
  for (const ator of ATORES) {
    await client.query('begin');
    try {
      await client.query(`insert into public.escritorios(id,nome) values ($1,'Esc Iso') on conflict (id) do nothing`, [ESC_ISO]);
      await client.query(`insert into public.escritorio_clientes(escritorio_id,tenant_id,ativo,pode_editar) values ($1,'t-a',true,false),($1,'t-b',true,false)
        on conflict (escritorio_id,tenant_id) do update set ativo=true, pode_editar=false`, [ESC_ISO]);
      // Linha de histórico do escritório em A, gravada sem o carimbo (só para a leitura).
      await client.query(`set local session_replication_role = replica`);
      await client.query(`insert into public.audit_log(tenant_id,actor_role,actor_name,action,entity,entity_id,meta)
        values ('t-a','escritorio','Iso (Esc Iso)','escritorio_editou','conta','conta-de-A',jsonb_build_object('escritorio',$1::text,'antes','{}'::jsonb,'depois','{}'::jsonb))`, [ESC_ISO]);
      await client.query(`set local session_replication_role = origin`);
      await comoAtor(ator);
      const r = await q(`select public.escritorio_cliente_pode_editar($1::uuid, true)`, [ESC_ISO]);
      const hi = await q(`select public.escritorio_historico($1::uuid)::text h`, [ESC_ISO]);
      check(`${ator} não vê histórico de A por escritorio_historico`, !hi.ok || !hi.rows[0].h.includes('conta-de-A'), hi.ok ? hi.rows[0].h : '');
      const pe = await q(`select public._escritorio_pode_editar('t-a')`);
      check(`${ator} não chama _escritorio_pode_editar`, !pe.ok, 'chamou');
      const au = await q(`select public._escritorio_auditar('t-a','conta','x','{}'::jsonb,'{}'::jsonb)`);
      check(`${ator} não chama _escritorio_auditar`, !au.ok, 'chamou');
      await client.query('reset role');
      const a = await q(`select pode_editar from public.escritorio_clientes where escritorio_id=$1 and tenant_id='t-a'`, [ESC_ISO]);
      check(`${ator} não liga a chave do escritório de A`, a.ok && a.rows[0].pode_editar === false, a.ok ? 'ligou' : a.err);
      if (ator === 'ownerB') {
        const b = await q(`select pode_editar from public.escritorio_clientes where escritorio_id=$1 and tenant_id='t-b'`, [ESC_ISO]);
        check('ownerB liga a chave do próprio vínculo (B)', r.ok && b.ok && b.rows[0].pode_editar === true, r.err || '');
      } else check(`${ator} não usa escritorio_cliente_pode_editar`, !r.ok, 'usou');
    } finally {
      await client.query('rollback');
    }
  }
}

// ---------- 8: escritório edita contas a pagar (t-esc-editar, 14/12/2026, tarefa 4) ----------
// Membro de um escritório com a chave ligada em A chama escritorio_contas_aplicar/escritorio_contas_dados
// para B (vínculo sem a chave, ou sem vínculo): recusado, e as contas de B não mudam. Os atores de
// sempre (dono/admin de B, sem estabelecimento, anon) também não editam A por elas.
const ESC_ED = '00000000-0000-0000-0000-00000000e151';
const MEMBRO_ED = '00000000-0000-0000-0000-0000000e1511';
async function checarEscritorioContas() {
  await client.query('begin');
  try {
    await client.query(`insert into auth.users(id,email) values ($1,'membro-ed@x') on conflict do nothing`, [MEMBRO_ED]);
    await client.query(`insert into public.escritorios(id,nome) values ($1,'Esc Ed') on conflict (id) do nothing`, [ESC_ED]);
    await client.query(`insert into public.escritorio_membros(escritorio_id,auth_uid,nome) values ($1,$2,'Membro Ed')`, [ESC_ED, MEMBRO_ED]);
    await client.query(`insert into auth.mfa_factors(user_id,factor_type,status,friendly_name) values ($1,'totp','verified','iso')`, [MEMBRO_ED]);
    await client.query(`insert into public.escritorio_clientes(escritorio_id,tenant_id,ativo,pode_editar) values ($1,'t-a',true,true),($1,'t-b',true,false)
      on conflict (escritorio_id,tenant_id) do update set ativo=true, pode_editar=excluded.pode_editar`, [ESC_ED]);
    await client.query(`insert into public.app_data(tenant_id,key,value) values ('t-b','cantina2:contas','[{"id":"cb1","tipo":"pagar","descricao":"de B"}]')
      on conflict (tenant_id,key) do update set value=excluded.value`);
    await client.query('set local role authenticated');
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: MEMBRO_ED, role: 'authenticated', aal: 'aal2' })]);
    const a = await q(`select public.escritorio_contas_aplicar('t-a', '[]'::jsonb, '[]'::jsonb)`);
    check('membro com a chave em A chama escritorio_contas_aplicar em A (controle)', a.ok, a.err);
    const up = await q(`select public.escritorio_contas_aplicar('t-b', '[{"id":"cb1","descricao":"mudado pelo escritório"}]'::jsonb, '[]'::jsonb)`);
    check('membro com a chave em A não edita contas de B por escritorio_contas_aplicar', !up.ok, 'editou');
    const del = await q(`select public.escritorio_contas_aplicar('t-b', '[]'::jsonb, '["cb1"]'::jsonb)`);
    check('membro com a chave em A não exclui contas de B', !del.ok, 'excluiu');
    const dd = await q(`select public.escritorio_contas_dados('t-b')`);
    check('membro com a chave em A não lê escritorio_contas_dados de B', !dd.ok, 'leu');
    const mc = await q(`select public._escritorio_conta_de_compra('t-b', '{}'::jsonb)`);
    check('membro não chama _escritorio_conta_de_compra', !mc.ok, 'chamou');
    await client.query('reset role');
    const b = await q(`select value::text v from public.app_data where tenant_id='t-b' and key='cantina2:contas'`);
    check('contas de B continuam iguais', b.ok && b.rows[0].v.includes('"de B"') && !b.rows[0].v.includes('mudado'), b.ok ? b.rows[0].v : b.err);
  } finally {
    await client.query('rollback');
  }
  for (const ator of ATORES) {
    await client.query('begin');
    try {
      await client.query(`insert into public.app_data(tenant_id,key,value) values ('t-a','cantina2:contas','[{"id":"ca1","tipo":"pagar","descricao":"de A"}]')
        on conflict (tenant_id,key) do update set value=excluded.value`);
      await comoAtor(ator);
      const r = await q(`select public.escritorio_contas_aplicar('t-a', '[{"id":"ca1","descricao":"mudado por ${ator}"}]'::jsonb, '[]'::jsonb)`);
      check(`${ator} não edita contas de A por escritorio_contas_aplicar`, !r.ok, 'editou');
      const d = await q(`select public.escritorio_contas_dados('t-a')`);
      check(`${ator} não lê escritorio_contas_dados de A`, !d.ok, 'leu');
    } finally {
      await client.query('rollback');
    }
  }
}

// t-esc-editar (14/12/2026, tarefa 5): escritorio_conferencia_aplicar e escritorio_compra_salvar. O membro com a chave
// ligada só em A não marca pagamento nem edita compra de B; dono/admin/funcionário de B, sem tenant e anon não usam
// as RPCs do escritório em A.
const NOTA_ISO_A = '20000000-0000-0000-0000-0000000150a1', NOTA_ISO_B = '20000000-0000-0000-0000-0000000150b1';
async function checarEscritorioConfCompras() {
  const notas = `insert into public.notas_entrada(id,tenant_id,chave,origem,emitente_nome,emissao,valor,situacao,contabilidade_obs) values
      ($1,'t-a','SN000000000000000000000000000150a1','sem_nota','Forn A',now(),10,'completa',null),
      ($2,'t-b','SN000000000000000000000000000150b1','sem_nota','Forn B',now(),20,'completa',null)
    on conflict (id) do update set contabilidade_obs=null`;
  await client.query('begin');
  try {
    await client.query(`insert into auth.users(id,email) values ($1,'membro-ed@x') on conflict do nothing`, [MEMBRO_ED]);
    await client.query(`insert into public.escritorios(id,nome) values ($1,'Esc Ed') on conflict (id) do nothing`, [ESC_ED]);
    await client.query(`insert into public.escritorio_membros(escritorio_id,auth_uid,nome) values ($1,$2,'Membro Ed')`, [ESC_ED, MEMBRO_ED]);
    await client.query(`insert into auth.mfa_factors(user_id,factor_type,status,friendly_name) values ($1,'totp','verified','iso')`, [MEMBRO_ED]);
    await client.query(`insert into public.escritorio_clientes(escritorio_id,tenant_id,ativo,pode_editar) values ($1,'t-a',true,true),($1,'t-b',true,false)
      on conflict (escritorio_id,tenant_id) do update set ativo=true, pode_editar=excluded.pode_editar`, [ESC_ED]);
    await client.query(notas, [NOTA_ISO_A, NOTA_ISO_B]);
    await client.query('set local role authenticated');
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: MEMBRO_ED, role: 'authenticated', aal: 'aal2' })]);
    const a = await q(`select public.escritorio_conferencia_aplicar('t-a', '["venda:iso:pix:0"]'::jsonb, 'confirmado', null)`);
    check('membro com a chave em A marca a conferência de A (controle)', a.ok, a.err);
    const ca = await q(`select public.escritorio_compra_salvar('t-a', $1::uuid, '{"contabilidade_obs":"ok"}'::jsonb)`, [NOTA_ISO_A]);
    check('membro com a chave em A edita compra de A (controle)', ca.ok, ca.err);
    const cb = await q(`select public.escritorio_conferencia_aplicar('t-b', '["venda:iso:pix:0"]'::jsonb, 'confirmado', null)`);
    check('membro com a chave em A não marca a conferência de B', !cb.ok, 'marcou');
    const nb = await q(`select public.escritorio_compra_salvar('t-b', $1::uuid, '{"contabilidade_obs":"mudado"}'::jsonb)`, [NOTA_ISO_B]);
    check('membro com a chave em A não edita compra de B', !nb.ok, 'editou');
    const nba = await q(`select public.escritorio_compra_salvar('t-a', $1::uuid, '{"contabilidade_obs":"mudado"}'::jsonb)`, [NOTA_ISO_B]);
    check('membro com a chave em A não edita compra de B passando o tenant A', !nba.ok, 'editou');
    const cd = await q(`select public._escritorio_conf_descricao('t-b', 'fiado:x', '{}'::jsonb)`);
    check('membro não chama _escritorio_conf_descricao', !cd.ok, 'chamou');
    await client.query('reset role');
    const pb = await q(`select count(*)::int n from public.payment_checks where tenant_id='t-b' and payment_key='venda:iso:pix:0'`);
    check('conferência de B sem marcação', pb.ok && pb.rows[0].n === 0, pb.ok ? String(pb.rows[0].n) : pb.err);
    const ob = await q(`select contabilidade_obs from public.notas_entrada where id=$1`, [NOTA_ISO_B]);
    check('compra de B continua igual', ob.ok && ob.rows[0].contabilidade_obs === null, ob.ok ? String(ob.rows[0].contabilidade_obs) : ob.err);
  } finally {
    await client.query('rollback');
  }
  for (const ator of ATORES) {
    await client.query('begin');
    try {
      await client.query(notas, [NOTA_ISO_A, NOTA_ISO_B]);
      await comoAtor(ator);
      const r = await q(`select public.escritorio_conferencia_aplicar('t-a', '["venda:iso:pix:0"]'::jsonb, 'confirmado', null)`);
      check(`${ator} não marca a conferência de A por escritorio_conferencia_aplicar`, !r.ok, 'marcou');
      const c = await q(`select public.escritorio_compra_salvar('t-a', $1::uuid, '{"contabilidade_obs":"mudado"}'::jsonb)`, [NOTA_ISO_A]);
      check(`${ator} não edita compra de A por escritorio_compra_salvar`, !c.ok, 'editou');
    } finally {
      await client.query('rollback');
    }
  }
}

async function main() {
  client = new Client({ database: process.env.PGDATABASE || 'commandah' });
  await client.connect();
  await client.query('begin');
  await client.query(SEED);

  await checarCatalogo();

  const esq = await carregarEsquema();
  const { semeadas, erros } = await semear(esq);
  await client.query('commit'); // semente fica gravada; o banco é descartável
  await checarEscritorio();
  await checarDono();
  await checarContas();
  await checarEscritorioEditar();
  await checarEscritorioContas();
  await checarEscritorioConfCompras();

  for (const t of esq.tabelas) {
    if (semeadas.has(t)) await checarTabela(esq, t);
    else avisos.push(`${t}: sem linha de teste (${(erros[t] || '?').slice(0, 120)})`);
  }
  // Controle: se quase nada foi semeado, o teste não está provando nada.
  check(`linhas de teste em pelo menos 80% das ${esq.tabelas.length} tabelas com tenant_id`,
    semeadas.size >= esq.tabelas.length * 0.8, `${semeadas.size} semeadas`);

  await client.end();
  console.log(`Isolamento: ${ok} ok, ${falhas.length} falha(s); ${semeadas.size}/${esq.tabelas.length} tabelas com linha de teste.`);
  for (const a of avisos) console.log(`  aviso: ${a}`);
  for (const f of falhas) console.log(`  FALHOU: ${f}`);
  process.exit(falhas.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
