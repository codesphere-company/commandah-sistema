/* ============ MEMBERS (sócios) — tabelas relacionais em modo nuvem, blob em modo local ============ */
function isCloudMode(){ return storageApi && storageApi.mode==='Nuvem (Supabase)'; }
function memberFromRow(row, dependents, debtHistory){
  return {
    id: row.id, name: row.name, code: row.code||'', kind: row.kind==='colaborador'?'colaborador':'socio', phone: row.phone||'', email: row.email||'',
    gender: row.gender||'', document: row.document||'', registry: row.registry||'',
    birthDate: row.birth_date||'', zip: row.zip||'', address: row.address||'',
    addressNumber: row.address_number||'', addressComplement: row.address_complement||'',
    district: row.district||'', city: row.city||'', uf: row.uf||'', reference: row.reference||'',
    ibge: row.ibge||'', tags: row.tags||[], notes: row.notes||'',
    points: Number(row.points)||0, pointsHistory: row.points_history||[],
    debt: Number(row.debt)||0, creditLimit: Number(row.credit_limit)||0,
    active: row.active!==false, archived: !!row.archived,
    archivedAt: row.archived_at||undefined, archivedBy: row.archived_by||undefined,
    latitude: row.latitude==null?undefined:row.latitude, longitude: row.longitude==null?undefined:row.longitude,
    geoStatus: row.geo_status||undefined, debtRelease: row.debt_release||null,
    marketingOptIn: !!row.marketing_opt_in, anonymizedAt: row.anonymized_at||null,
    dependents: dependents||[], debtHistory: debtHistory||[]
  };
}
function memberDependentFromRow(row){
  return { id: row.id, name: row.name, relationship: row.relationship||'', document: row.document||'', canOrder: row.can_order!==false };
}
function debtEntryFromRow(row){
  return { id: row.id, type: row.type, value: Number(row.value)||0, reason: row.reason||'', info: row.info||'',
    method: row.method||'', at: row.at, user: row.created_by||'', reversed: !!row.reversed, saleId: row.sale_id||null,
    reversedAt: row.reversed_at||undefined, reversedBy: row.reversed_by||undefined,
    taxaPct: Number(row.taxa_pct)||0, prazoDias: Number(row.prazo_dias)||0 }; // t-taxa: lançamento antigo (null) vale 0
}
function memberFieldsToRow(data){
  return {
    name: data.name, code: data.code||null, phone: data.phone||null, email: data.email||null,
    gender: data.gender||null, document: data.document||null, registry: data.registry||null,
    birth_date: data.birthDate||null, zip: data.zip||null, address: data.address||null,
    address_number: data.addressNumber||null, address_complement: data.addressComplement||null,
    district: data.district||null, city: data.city||null, uf: data.uf||null,
    reference: data.reference||null, ibge: data.ibge||null, tags: data.tags||[], notes: data.notes||null,
    ...('marketingOptIn' in data ? { marketing_opt_in: !!data.marketingOptIn } : {}),
    // Tipo de cliente (D2, 08/11, pedido do dono): só vai quando quem chama manda `kind`. No banco só
    // o admin define colaborador ou troca o tipo (trg_members_guard_kind); o caixa e a anonimização
    // LGPD não mandam kind, então nunca mudam o tipo.
    ...('kind' in data ? { kind: data.kind==='colaborador' ? 'colaborador' : 'socio' } : {}),
    updated_at: new Date().toISOString()
  };
}
function recalcMemberDebtLocal(member){
  const debt = (member.debtHistory||[]).reduce((sum,x)=>{
    if(x.reversed) return sum;
    return sum + (x.type==='debt'?Number(x.value)||0:-(Number(x.value)||0));
  },0);
  member.debt = debt;
}
async function fetchAllRows(makeQuery){
  const out = [];
  for(let from = 0; ; from += 1000){
    const { data, error } = await makeQuery().range(from, from + 999);
    if(error) throw error;
    out.push(...(data||[]));
    if(!data || data.length < 1000) return out;
  }
}
// Item 6 (auditoria 11/11): o cadastro do sócio é lido pelas funções do banco, que entregam só o que o
// papel pode ver (garçom sem caixa recebe nome, cota, saldo e liberação; o resto vem vazio). O papel que
// nem lê cadastro (cozinha) recebe 42501: vale lista vazia, como a leitura direta já devolvia, e o login segue.
async function lerCadastroPelaFuncao(nome, args){
  try{ return await fetchAllRows(()=>supabaseClient.rpc(nome, args).order('id')); }
  // Só a recusa da própria função ("sem permissao") vale lista vazia. Outro 42501 (ex.: "permission denied
  // for function", grant faltando) é erro de verdade e sobe (revisão final, T5).
  catch(e){ if(e && e.code==='42501' && /sem permissao/.test(e.message||'')) return []; throw e; }
}
function montarSocios(rows, deps, entries){
  const depsByMember = {}, entriesByMember = {};
  (deps||[]).forEach(d=>{ (depsByMember[d.member_id] = depsByMember[d.member_id]||[]).push(memberDependentFromRow(d)); });
  (entries||[]).forEach(e=>{ (entriesByMember[e.member_id] = entriesByMember[e.member_id]||[]).push(debtEntryFromRow(e)); });
  return (rows||[]).map(r=>memberFromRow(r, depsByMember[r.id], entriesByMember[r.id]));
}
/* Abertura leve (07/12): cópia local dos sócios e do fiado (core/copia-local.js). O cursor é o maior updated_at
   recebido do servidor (gatilho com a hora do servidor, migration 20270101000000); sem updated_at nos lançamentos
   (banco sem a migration) não guarda nada e a próxima abertura lê tudo, como antes. */
function maiorUpdatedAt(linhas){ let max = null; (linhas||[]).forEach(r=>{ if(r && r.updated_at && (!max || r.updated_at > max)) max = r.updated_at; }); return max; }
const CURSOR_VAZIO = '1970-01-01T00:00:00Z'; // nenhum lançamento visível (garçom sem caixa): busca desde o início
// 18/12/2026 (dono, cota 3133): versão de cada sócio lido do servidor, para a atualização da lista a cada 30 s.
let sociosCursor = null, sociosVersao = new Map();
function guardarCopiaDosSocios(rows, entries, baseEm){
  const cursorM = maiorUpdatedAt(rows), cursorE = maiorUpdatedAt(entries) || (entries.length ? null : CURSOR_VAZIO);
  sociosCursor = cursorM; sociosVersao = new Map((rows||[]).map(r=>[r.id, r.updated_at]));
  if(!cursorM || !cursorE) return; // lançamento sem updated_at = banco sem a migration
  CopiaLocal.gravar('socios', { cursorM, cursorE, membros: rows, lancamentos: entries, baseEm: baseEm || Date.now() });
}
// Com cópia: só o que mudou desde ela (menos 15 s de folga) + conferência das contagens. Devolve null para a
// leitura completa: sem cópia, contagem diferente (apagado de vez), banco sem a migration ou qualquer erro.
async function carregarSociosComCopia(tenantId){
  const c = await CopiaLocal.ler('socios');
  if(!c || !c.cursorM || !c.cursorE || !Array.isArray(c.membros) || !Array.isArray(c.lancamentos)) return null;
  try{
    const folga = iso => iso===CURSOR_VAZIO ? iso : new Date(new Date(iso).getTime() - 15000).toISOString();
    const [novosM, deps, novosE, totalM, totalE] = await Promise.all([
      fetchAllRows(()=>supabaseClient.rpc('members_list', { p_desde: folga(c.cursorM) }).order('id')),
      lerCadastroPelaFuncao('member_dependents_list', {}),
      fetchAllRows(()=>supabaseClient.from('member_debt_entries').select('*').eq('tenant_id', tenantId).gt('updated_at', folga(c.cursorE)).order('updated_at').order('id')),
      Promise.resolve(supabaseClient.rpc('members_total')).then(r=>{ if(r.error) throw r.error; return Number(r.data); }),
      Promise.resolve(supabaseClient.rpc('member_debt_entries_total')).then(r=>{ if(r.error) throw r.error; return Number(r.data); })
    ]);
    const juntar = (base, novos) => {
      const pos = new Map(base.map((r, i)=>[r.id, i])), out = base.slice();
      (novos||[]).forEach(r=>{ if(pos.has(r.id)) out[pos.get(r.id)] = r; else { pos.set(r.id, out.length); out.push(r); } });
      return out;
    };
    const membros = juntar(c.membros, novosM);
    // Lançamento novo é o mais recente: mantém a ordem da leitura completa (at desc).
    const lancamentos = juntar(c.lancamentos, novosE).sort((a, b)=>a.at===b.at ? 0 : (a.at > b.at ? -1 : 1));
    if(membros.length !== totalM || lancamentos.length !== totalE) return null;
    guardarCopiaDosSocios(membros, lancamentos, c.baseEm);
    return montarSocios(membros, deps, lancamentos);
  }catch(e){ return null; }
}
const MembersStore = {
  async load(){
    if(isCloudMode()){
      const tenantId = storageApi.tenantId;
      // O Supabase devolve no máximo 1000 linhas por consulta: o clube tem mais de 1000 sócios e
      // o extrato de fiado passa disso. Sem paginar, sócio e lançamento ficavam de fora (e o
      // saldo recalculado no aparelho saía errado).
      const comCopia = await carregarSociosComCopia(tenantId);
      if(comCopia) return comCopia;
      const [rows, deps, entries] = await Promise.all([
        lerCadastroPelaFuncao('members_list', {}),
        lerCadastroPelaFuncao('member_dependents_list', {}),
        fetchAllRows(()=>supabaseClient.from('member_debt_entries').select('*').eq('tenant_id', tenantId).order('at',{ascending:false}).order('id'))
      ]);
      guardarCopiaDosSocios(rows||[], entries||[]);
      return montarSocios(rows, deps, entries);
    }
    const r = await storageApi.get(STORE.members);
    return r ? JSON.parse(r.value) : [];
  },
  // Relê um sócio inteiro (cadastro, dependentes e extrato) do servidor. Usado antes de checar o
  // bloqueio por fiado: o fiado pode ter sido lançado em outro aparelho.
  async refreshOne(id){
    if(!isCloudMode()) return state.members.find(x=>x.id===id)||null;
    const [rowsM,deps,entries] = await Promise.all([
      lerCadastroPelaFuncao('members_list', { p_id: id }),
      lerCadastroPelaFuncao('member_dependents_list', { p_member_id: id }),
      fetchAllRows(()=>supabaseClient.from('member_debt_entries').select('*').eq('member_id', id).order('at',{ascending:false}).order('id'))
    ]);
    const row = rowsM[0];
    if(!row) return null;
    const fresh = memberFromRow(row, (deps||[]).map(memberDependentFromRow), (entries||[]).map(debtEntryFromRow));
    const cur = state.members.find(x=>x.id===id);
    if(cur){ Object.assign(cur, fresh); return cur; }
    state.members.push(fresh); return fresh;
  },
  /* 18/12/2026 (dono, cota 3133): sócio excluído, criado ou editado em outro aparelho só aparecia ao reabrir.
     A cada 30 s: busca só quem mudou desde a última leitura (members_list p_desde, 15 s de folga) e confere o total
     (members_total); total diferente = alguém foi excluído de vez: relê a lista (com a cópia local, como na abertura).
     Devolve true se a lista mudou. Sem cursor (banco sem updated_at) ou sem permissão (cozinha): não faz nada. */
  async refreshList(){
    if(!isCloudMode() || !sociosCursor) return false;
    const desde = new Date(new Date(sociosCursor).getTime() - 15000).toISOString();
    const [rows, total] = await Promise.all([
      fetchAllRows(()=>supabaseClient.rpc('members_list', { p_desde: desde }).order('id')),
      Promise.resolve(supabaseClient.rpc('members_total')).then(r=>{ if(r.error) throw r.error; return Number(r.data); })
    ]);
    const novos = (rows||[]).filter(r=>sociosVersao.get(r.id)!==r.updated_at);
    const contaCerta = state.members.length + novos.filter(r=>!state.members.some(m=>m.id===r.id)).length === total;
    if(novos.length > 30 || !contaCerta){ state.members = await this.load(); return true; }
    if(!novos.length) return false;
    for(const r of novos){ await this.refreshOne(r.id); sociosVersao.set(r.id, r.updated_at); }
    const c = maiorUpdatedAt(novos); if(c && c > sociosCursor) sociosCursor = c;
    return true;
  },
  // A cada 30 s: acerta a dívida e a liberação dos sócios que mudaram em outro aparelho.
  async refreshDebts(){
    if(!isCloudMode()) return false;
    // Egress (04/12, auditoria de desempenho do banco): members_saldos devolve só id, debt e debt_release (~17 KB);
    // a lista com saldo trazia o cadastro inteiro (~228 KB a cada 30 s em cada aparelho). Banco sem a função
    // (migration 20261223000000 ainda não aplicada): usa a lista antiga, como antes.
    let rows;
    try{ rows = await lerCadastroPelaFuncao('members_saldos', {}); }
    catch(e){
      if(!e || (e.code!=='PGRST202' && e.code!=='42883')) throw e;
      rows = await lerCadastroPelaFuncao('members_list', { p_so_com_saldo: true });
    }
    const seen = new Set(), changed = [];
    rows.forEach(r=>{ seen.add(r.id); const m=state.members.find(x=>x.id===r.id); if(!m) return; if(Math.abs((Number(r.debt)||0)-(Number(m.debt)||0))>TOLERANCIA_CENTAVO || JSON.stringify(r.debt_release||null)!==JSON.stringify(m.debtRelease||null)) changed.push(m.id); });
    // Egress (26/11): conta zerada com liberação antiga gravada não conta como mudança (era recarregada com o
    // extrato inteiro a cada 30 s, em todo aparelho); liberação só importa com dívida, e aí o cliente vem na lista.
    state.members.forEach(m=>{ if(!seen.has(m.id) && Math.abs(Number(m.debt)||0)>TOLERANCIA_CENTAVO) changed.push(m.id); });
    for(const id of changed.slice(0,20)){ try{ await this.refreshOne(id); }catch(e){} }
    return changed.length>0;
  },
  async create(data){
    if(isCloudMode()){
      const id = uid();
      const row = { id, tenant_id: storageApi.tenantId, ...memberFieldsToRow(data), credit_limit: Number(data.creditLimit)||0, created_at: new Date().toISOString() };
      const { error } = await supabaseClient.from('members').insert(row);
      if(error) throw error;
      const member = memberFromRow({...row, debt:0, points:0, points_history:[], active:true, archived:false}, [], []);
      state.members.push(member);
      return member;
    }
    const member = { id: uid(), debt:0, ...data };
    state.members.push(member);
    await save('members');
    return member;
  },
  async update(id, data){
    const member = state.members.find(x=>x.id===id);
    if(!member) return null;
    if(isCloudMode()){
      const row = memberFieldsToRow(data);
      if('creditLimit' in data) row.credit_limit = Number(data.creditLimit)||0;
      const { error } = await supabaseClient.from('members').update(row).eq('id', id);
      if(error) throw error;
    }
    Object.assign(member, data);
    if(!isCloudMode()) await save('members');
    return member;
  },
  async saveDependents(memberId, dependents){
    const member = state.members.find(x=>x.id===memberId);
    if(!member) return;
    if(isCloudMode()){
      // Auditoria 03/11 (B9): apagar e inserir numa transação só (member_dependents_save). Antes eram
      // dois pedidos; uma falha entre eles apagava os dependentes.
      const rows = dependents.map(d=>({ id: d.id||uid(), name: d.name, relationship: d.relationship||null, document: d.document||null, can_order: d.canOrder!==false }));
      const { data, error } = await supabaseClient.rpc('member_dependents_save', { p_member_id: memberId, p_dependents: rows });
      if(error) throw error;
      member.dependents = (data||[]).map(memberDependentFromRow);
    } else {
      member.dependents = dependents;
      await save('members');
    }
  },
  async archive(id, archivedBy){
    const member = state.members.find(x=>x.id===id);
    if(!member) return;
    const archivedAt = new Date().toISOString();
    if(isCloudMode()){
      const { error } = await supabaseClient.from('members').update({ archived:true, archived_at:archivedAt, archived_by:archivedBy, updated_at:archivedAt }).eq('id', id);
      if(error) throw error;
    }
    member.archived = true; member.archivedAt = archivedAt; member.archivedBy = archivedBy;
    if(!isCloudMode()) await save('members');
  },
  async restore(id){
    const member = state.members.find(x=>x.id===id);
    if(!member) return;
    if(isCloudMode()){
      const { error } = await supabaseClient.from('members').update({ archived:false, archived_at:null, archived_by:null, updated_at:new Date().toISOString() }).eq('id', id);
      if(error) throw error;
    }
    member.archived = false; delete member.archivedAt; delete member.archivedBy;
    if(!isCloudMode()) await save('members');
  },
  async setArchived(id, archived, archivedBy){
    return archived ? this.archive(id, archivedBy) : this.restore(id);
  },
  async recordDebtEntry(memberId, type, value, extra){
    extra = extra||{};
    const member = state.members.find(x=>x.id===memberId);
    if(!member) return;
    const at = extra.at || new Date().toISOString();
    const createdBy = extra.createdBy || (currentUser&&currentUser.name) || '';
    if(isCloudMode()){
      const row = {
        id: extra.id||uid(), tenant_id: storageApi.tenantId, member_id: memberId, type, value: Number(value),
        reason: extra.reason||null, info: extra.info||null, method: extra.method||null,
        sale_id: extra.saleId||null, created_by: createdBy, at
      };
      // t-taxa: só manda taxa_pct/prazo_dias quando há taxa (recebimento em cartão). Se o front sair antes da migration,
      // o PostgREST recusa coluna desconhecida (PGRST204); assim o estrago fica só nos recebimentos de cartão.
      if(extra.taxaPct!=null){ row.taxa_pct = Number(extra.taxaPct); row.prazo_dias = extra.prazoDias==null?0:Number(extra.prazoDias); }
      const { error } = await supabaseClient.from('member_debt_entries').insert(row);
      // 23505 = o mesmo id já gravou numa tentativa anterior cuja resposta se perdeu.
      if(error && error.code!=='23505') throw error;
      member.debtHistory = member.debtHistory||[];
      if(!member.debtHistory.some(x=>x.id===row.id)) member.debtHistory.unshift(debtEntryFromRow(row));
      recalcMemberDebtLocal(member);
      return row.id;
    }
    const id = extra.id||uid();
    member.debtHistory = Array.isArray(member.debtHistory)?member.debtHistory:[];
    member.debtHistory.unshift({ id, type, value:Number(value), reason:extra.reason||'', info:extra.info||'', method:extra.method||'', at, user:createdBy, reversed:false, saleId:extra.saleId||null, taxaPct:Number(extra.taxaPct)||0, prazoDias:Number(extra.prazoDias)||0 });
    await save('members');
    recalcMemberDebtLocal(member);
    return id;
  },
  async reverseDebtEntry(memberId, entryId, reversedBy){
    const member = state.members.find(x=>x.id===memberId);
    if(!member) return;
    const entry = (member.debtHistory||[]).find(x=>x.id===entryId);
    if(!entry || entry.reversed) return;
    const reversedAt = new Date().toISOString();
    if(isCloudMode()){
      const { error } = await supabaseClient.from('member_debt_entries').update({ reversed:true, reversed_at:reversedAt, reversed_by:reversedBy }).eq('id', entryId);
      if(error) throw error;
    }
    entry.reversed = true; entry.reversedAt = reversedAt; entry.reversedBy = reversedBy;
    if(!isCloudMode()) await save('members');
    recalcMemberDebtLocal(member);
  },
  async bulkImport(newMembers){
    // D2 (08/11, pedido do dono): só o admin cadastra colaborador. Importação feita por quem não é
    // admin pula as linhas de colaborador com aviso, em vez de o banco recusar o lote inteiro.
    if(!isAdminUser()){
      const pulados = newMembers.filter(m=>m && m.kind==='colaborador');
      if(pulados.length){
        newMembers = newMembers.filter(m=>!(m && m.kind==='colaborador'));
        toast(pulados.length+' cliente(s) do tipo Colaborador não importado(s): só o administrador cadastra colaborador.','erro');
      }
      if(!newMembers.length) return;
    }
    if(isCloudMode()){
      const now = new Date().toISOString();
      const rows = newMembers.map(data=>({ id: data.id||uid(), tenant_id: storageApi.tenantId, ...memberFieldsToRow(data), created_at: now }));
      for(let i=0;i<rows.length;i+=500){
        const { error } = await supabaseClient.from('members').insert(rows.slice(i,i+500));
        if(error) throw error;
      }
      const debtRows = [];
      newMembers.forEach((data,i)=>{
        const value = Number(data.debt)||0;
        if(value>0) debtRows.push({ id: uid(), tenant_id: storageApi.tenantId, member_id: rows[i].id, type:'debt', value, reason:'Saldo inicial (importação de planilha)', at: now });
      });
      for(let i=0;i<debtRows.length;i+=500){
        const { error } = await supabaseClient.from('member_debt_entries').insert(debtRows.slice(i,i+500));
        if(error) throw error;
      }
      state.members = await this.load();
    } else {
      newMembers.forEach(data=>state.members.push({ id: uid(), debt:0, tags:[], ...data }));
      await save('members');
    }
  },
  async setCode(id, code){
    return this.update(id, { code });
  },
  async removeTagEverywhere(tag){
    const affected = state.members.filter(m=>(m.tags||[]).includes(tag));
    let falhas = 0;
    if(isCloudMode()){
      // B9: confere cada gravação; só tira a etiqueta aqui de quem o servidor confirmou.
      const res = await Promise.all(affected.map(m=>{
        const newTags = (m.tags||[]).filter(x=>x!==tag);
        return supabaseClient.from('members').update({ tags:newTags, updated_at:new Date().toISOString() }).eq('id', m.id).then(r=>({ m, error:r.error }), e=>({ m, error:e }));
      }));
      res.forEach(r=>{ if(r.error) falhas++; else r.m.tags = (r.m.tags||[]).filter(x=>x!==tag); });
      if(falhas) throw new Error(falhas+' cliente(s) ficaram com a etiqueta (falha ao gravar).');
      return;
    }
    affected.forEach(m=>{ m.tags = (m.tags||[]).filter(x=>x!==tag); });
    if(!isCloudMode()) await save('members');
  },
  async saveGeo(memberId, geo){
    const member = state.members.find(x=>x.id===memberId);
    if(!member) return;
    if(isCloudMode()){
      const { error } = await supabaseClient.from('members').update({ latitude:geo.latitude, longitude:geo.longitude, geo_status:geo.geoStatus, updated_at:new Date().toISOString() }).eq('id', memberId);
      if(error) throw error;
    }
    Object.assign(member, geo);
    if(!isCloudMode()) await save('members');
  },
  async bulkSetGeoStatus(members, geoStatus){
    if(isCloudMode()){
      // B9: confere cada gravação.
      const res = await Promise.all(members.map(m=>supabaseClient.from('members').update({ geo_status:geoStatus, updated_at:new Date().toISOString() }).eq('id', m.id).then(r=>r.error, e=>e)));
      const falhas = res.filter(Boolean).length;
      if(falhas) throw new Error(falhas+' cliente(s) sem a situação de mapa atualizada (falha ao gravar).');
    }
    members.forEach(m=>{ m.geoStatus = geoStatus; });
    if(!isCloudMode()) await save('members');
  },
  async setPoints(memberId, points, pointsHistory){
    const member = state.members.find(x=>x.id===memberId);
    if(!member) return;
    if(isCloudMode()){
      const { error } = await supabaseClient.from('members').update({ points, points_history:pointsHistory, updated_at:new Date().toISOString() }).eq('id', memberId);
      if(error) throw error;
    }
    member.points = points; member.pointsHistory = pointsHistory;
    if(!isCloudMode()) await save('members');
  }
};

