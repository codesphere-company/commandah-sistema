/* ============ COBRANÇAS (RECEBIMENTOS INTEGRADOS) ============
   03/12 (t-rec, etapa 1; desenho aprovado pelo dono em 03/12). Financeiro › Cobranças: tudo o que foi cobrado
   por Pix, link ou maquininha integrados (tabela cobrancas, lida pelo RLS), com a aba Conferir para o que precisa
   de olho humano: pago com valor diferente, pago depois de cancelada/vencida, encerrada à mão e devolvida.
   - "Conferindo" = o sistema não conseguiu saber do fornecedor (situação desconhecida); o administrador pode
     encerrar à mão (Paga ou Cancelada, motivo obrigatório) pela RPC cobranca_encerrar.
   - "Marcar como conferido" (RPC cobranca_conferido) só tira da aba Conferir: não muda valor nem situação.
   - A aba Conferir não depende do período: mostra tudo o que ainda não foi conferido e as "Conferindo"
     (revisão final I3: a cobrança sem resposta bloqueia a origem e não pode sumir atrás do filtro de 7 dias).
   O item do menu só aparece quando há ao menos um recebimento cadastrado (soComRecebimentos). */
const COB_SITUACOES = { criada:'Criada', aguardando:'Aguardando', paga:'Paga', recusada:'Recusada', cancelada:'Cancelada', expirada:'Vencida', devolvida:'Devolvida', desconhecida:'Conferindo' };
const COB_CAPACIDADES = { pix:'Pix', link_cartao:'Link', maquininha:'Maquininha' };
const COB_ORIGENS = { fiado:'Fiado', venda:'Venda', cardapio:'Cardápio' };
const COB_EVENTOS = { criar:'Criada', aviso:'Aviso do fornecedor', consulta:'Consulta ao fornecedor', mudanca:'Mudança', cancelar:'Cancelamento', devolver:'Devolução', encerrar:'Encerrada à mão', erro:'Falha de comunicação' };
const COB_ERROS = { SEM_PERMISSAO:'Só o administrador pode fazer isso.', MOTIVO_OBRIGATORIO:'Informe o motivo (ao menos 5 letras).', JA_ENCERRADA:'Esta cobrança já foi encerrada. A lista foi atualizada.' };
const cobEstado = { de:'', ate:'', situacao:'', capacidade:'', origem:'', aba:'todas', linhas:[], conferir:[], conectores:{}, motivos:{}, carregadoDe:'', carregadoAte:'', carregando:false, erro:'', pendente:'' };

function cobPadraoDePeriodo(){
  if(!cobEstado.ate) cobEstado.ate = todayStr();
  if(!cobEstado.de) cobEstado.de = localDay(new Date(Date.now()-6*86400000));
}
function cobReais(centavos){ return fmt((Number(centavos)||0)/100); }
const COB_CAMPOS = 'id,origem,origem_id,valor_centavos,capacidade,conector_id,situacao,expira_em,pago_em,valor_pago_centavos,dados_autorizacao,conferir,conferido_em,conferido_por,criada_em,criada_por';

async function cobrancasCarregar(){
  if(!(typeof isCloudMode==='function' && isCloudMode() && supabaseClient)) return;
  const de = cobEstado.de, ate = cobEstado.ate;
  cobEstado.carregando = true; cobEstado.erro = '';
  try{
    const inicio = new Date(de+'T00:00:00').toISOString(), fim = new Date(new Date(ate+'T00:00:00').getTime()+86400000).toISOString();
    const [linhas, conferirMotivo, conferindo, conectores] = await Promise.all([
      fetchAllRows(()=>supabaseClient.from('cobrancas').select(COB_CAMPOS).gte('criada_em',inicio).lt('criada_em',fim).order('criada_em',{ascending:false})),
      fetchAllRows(()=>supabaseClient.from('cobrancas').select(COB_CAMPOS).not('conferir','is',null).is('conferido_em',null).order('criada_em',{ascending:false})),
      fetchAllRows(()=>supabaseClient.from('cobrancas').select(COB_CAMPOS).eq('situacao','desconhecida').order('criada_em',{ascending:false})),
      fetchAllRows(()=>supabaseClient.from('pagamento_conectores').select('id,apelido').order('id')),
    ]);
    const vistos = new Set(conferirMotivo.map(c=>c.id));
    const conferir = [...conferirMotivo, ...conferindo.filter(c=>!vistos.has(c.id))].sort((a,b)=>new Date(b.criada_em)-new Date(a.criada_em));
    // Motivo de quem encerrou à mão (fica no evento "encerrar").
    const encerradas = [...linhas, ...conferir].filter(c=>c.conferir==='encerrada_a_mao').map(c=>c.id);
    const motivos = {};
    if(encerradas.length){
      const ev = await fetchAllRows(()=>supabaseClient.from('cobranca_eventos').select('id,cobranca_id,detalhe').eq('tipo','encerrar').in('cobranca_id',[...new Set(encerradas)]).order('id'));
      ev.forEach(e=>{ motivos[e.cobranca_id] = (e.detalhe&&e.detalhe.motivo)||''; });
    }
    // Se o período mudou enquanto carregava, descarta: a tela pede de novo.
    if(cobEstado.de===de && cobEstado.ate===ate){
      cobEstado.linhas = linhas; cobEstado.conferir = conferir; cobEstado.motivos = motivos;
      cobEstado.conectores = {}; conectores.forEach(k=>{ cobEstado.conectores[k.id] = k.apelido; });
      cobEstado.carregadoDe = de; cobEstado.carregadoAte = ate;
    }
  }catch(e){ cobEstado.erro = 'Não foi possível carregar: '+(e.message||'erro'); }
  cobEstado.carregando = false;
}
function cobrancasRecarregar(){ cobEstado.carregadoDe = ''; cobEstado.erro = ''; renderCobrancas(); }

function renderCobrancas(el){
  el = el || document.getElementById('view-cobrancas'); if(!el) return;
  if(!hasPerm('conferir-pagamentos') || !isAdminUser()){ el.innerHTML = '<p class="empty">Só o administrador vê as cobranças.</p>'; return; }
  cobPadraoDePeriodo();
  const nuvem = typeof isCloudMode==='function' && isCloudMode() && supabaseClient;
  if(nuvem && !cobEstado.carregando && !cobEstado.erro && (cobEstado.carregadoDe!==cobEstado.de || cobEstado.carregadoAte!==cobEstado.ate)){
    cobEstado.carregando = true;
    cobrancasCarregar().then(()=>{ if(activeView==='cobrancas') renderCobrancas(document.getElementById('view-cobrancas')); });
  }
  cobrancasDesenhar(el, nuvem);
}
function cobMotivo(c){
  if(c.conferir==='valor_diferente') return 'Pago com valor diferente ('+cobReais(c.valor_pago_centavos)+' de '+cobReais(c.valor_centavos)+')';
  if(c.conferir==='pago_apos_encerrar') return 'Pago depois de cancelada ou vencida';
  if(c.conferir==='encerrada_a_mao') return 'Encerrada à mão: '+(cobEstado.motivos[c.id]||'sem motivo registrado');
  if(c.conferir==='devolvida') return 'Devolvida';
  if(c.conferir==='pago_por_fora') return 'Pago também por fora: o cliente pagou duas vezes (devolva ou deixe de crédito)'; // t-rec2, revisão final C1
  if(c.conferir==='paga_sem_venda') return 'Paga na maquininha e sem venda no sistema: devolva na maquininha ou lance a venda'; // t-rec3
  if(c.conferir==='sem_cliente') return 'Pago, mas o cliente não foi encontrado: lance à mão'; // t-rec2, revisão final I6
  if(c.situacao==='desconhecida') return 'Sem resposta do fornecedor: confira na maquininha ou no extrato e encerre à mão';
  return '';
}
// Só bandeira, parcelas e NSU (o servidor já guarda só o que é seguro; nada de número de cartão).
function cobAutorizacao(c){
  const a = c.dados_autorizacao || {}, partes = [];
  if(a.bandeira) partes.push(String(a.bandeira));
  if(a.parcelas) partes.push((Math.floor(Number(a.parcelas))||1)+'x');
  if(a.nsu) partes.push('NSU '+String(a.nsu));
  return partes.join(' · ');
}
function cobLinhasFiltradas(){
  if(cobEstado.aba==='conferir') return cobEstado.conferir;
  return cobEstado.linhas.filter(c=>(!cobEstado.situacao || c.situacao===cobEstado.situacao) && (!cobEstado.capacidade || c.capacidade===cobEstado.capacidade) && (!cobEstado.origem || c.origem===cobEstado.origem));
}
function cobQuem(id){
  if(!id) return '';
  if(id==='dono') return 'Dono';
  const u = (state.users||[]).find(x=>x.id===id);
  return u ? (u.name||id) : id;
}
function cobrancasDesenhar(el, nuvem){
  const linhas = cobLinhasFiltradas(), conferir = cobEstado.aba==='conferir';
  const totais = {}; if(!conferir) linhas.forEach(c=>{ const t = totais[c.situacao] = totais[c.situacao]||{ valor:0, n:0 }; t.valor += c.valor_centavos; t.n++; });
  const totaisHtml = Object.keys(totais).map(s=>`<div class="conf-total"><span>${h(COB_SITUACOES[s]||s)}</span><b>${cobReais(totais[s].valor)}</b><small>${totais[s].n} cobrança${totais[s].n===1?'':'s'}</small></div>`).join('');
  const op = (mapa, atual)=>`<option value="">Todas</option>`+Object.keys(mapa).map(k=>`<option value="${h(k)}" ${atual===k?'selected':''}>${h(mapa[k])}</option>`).join('');
  const linhasHtml = linhas.map(c=>{
    const d = new Date(c.criada_em);
    const acao = c.situacao==='desconhecida' ? `<button type="button" class="op-btn" data-cob-encerrar onclick="event.stopPropagation();cobrancasEncerrar(${jsArg(c.id)})">Encerrar à mão</button>`
      : (conferir ? `<button type="button" class="op-btn" data-cob-conferido onclick="event.stopPropagation();cobrancasConferido(${jsArg(c.id)})">Marcar como conferido</button>` : '');
    return `<tr data-id="${h(c.id)}" data-cap="${h(c.capacidade||'')}" tabindex="0" onclick="cobrancasEventos(${jsArg(c.id)})" onkeydown="if(event.key==='Enter')cobrancasEventos(${jsArg(c.id)})">
      <td>${h(localDay(c.criada_em).split('-').reverse().join('/'))}</td><td>${h(d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}))}</td>
      <td class="mono">${cobReais(c.valor_centavos)}</td><td>${h(COB_CAPACIDADES[c.capacidade]||'—')}</td><td>${h(cobEstado.conectores[c.conector_id]||'—')}</td>
      <td>${h(COB_ORIGENS[c.origem]||c.origem)}</td><td><span class="cob-sit is-${h(c.situacao)}">${h(COB_SITUACOES[c.situacao]||c.situacao)}</span></td>
      <td>${conferir ? h(cobMotivo(c)) : h(cobAutorizacao(c))}</td><td>${h(cobQuem(c.criada_por))}</td><td>${acao}</td></tr>`;
  }).join('');
  const nConf = cobEstado.conferir.length;
  el.innerHTML = `<section class="finance-page conf-page cob-page">
    <div class="cob-abas" role="tablist">
      <button type="button" role="tab" id="cobAbaTodas" class="cob-aba ${conferir?'':'is-ativa'}" aria-selected="${!conferir}" onclick="cobrancasAba('todas')">Todas</button>
      <button type="button" role="tab" id="cobAbaConferir" class="cob-aba ${conferir?'is-ativa':''}" aria-selected="${conferir}" onclick="cobrancasAba('conferir')">Conferir${nConf?` <span class="cob-conta">${nConf}</span>`:''}</button>
    </div>
    ${conferir ? '' : `<div class="op-toolbar cob-barra"><div class="op-toolbar-spacer"></div><button type="button" class="op-btn" onclick="cobrancasRecarregar()"><span class="b-ic" aria-hidden="true">${ICN.refresh}</span> Atualizar</button><button type="button" class="op-btn" onclick="cobrancasExportar()"><span class="b-ic" aria-hidden="true">${ICN.download}</span> Exportar planilha</button></div>`}
    <div class="${conferir?'cob-sem-filtros':'generic-report-layout cob-layout'}">
    ${conferir ? '' : `<aside class="rel-filtros cob-filtros"><b>Opções de Pesquisa</b><hr><p><b>Período</b></p>
      <div class="grid2 rel-gap7"><button type="button" class="op-btn" onclick="cobrancasPeriodo('hoje')">Hoje</button><button type="button" class="op-btn" onclick="cobrancasPeriodo('ontem')">Ontem</button><button type="button" class="op-btn" onclick="cobrancasPeriodo('7')">Últimos 7 dias</button><button type="button" class="op-btn" onclick="cobrancasPeriodo('30')">Últimos 30 dias</button><button type="button" class="op-btn" onclick="cobrancasPeriodo('mes')">Mês Atual</button></div>
      <div class="field"><label for="cobDe">De</label><input type="date" id="cobDe" value="${h(cobEstado.de)}" onchange="cobrancasFiltro('de',this.value)"></div>
      <div class="field"><label for="cobAte">Até</label><input type="date" id="cobAte" value="${h(cobEstado.ate)}" onchange="cobrancasFiltro('ate',this.value)"></div>
      <div class="field"><label for="cobSituacao">Situação</label><select id="cobSituacao" onchange="cobrancasFiltro('situacao',this.value)">${op(COB_SITUACOES, cobEstado.situacao)}</select></div>
      <div class="field"><label for="cobCapacidade">Forma</label><select id="cobCapacidade" onchange="cobrancasFiltro('capacidade',this.value)">${op(COB_CAPACIDADES, cobEstado.capacidade)}</select></div>
      <div class="field"><label for="cobOrigem">Origem</label><select id="cobOrigem" onchange="cobrancasFiltro('origem',this.value)">${op(COB_ORIGENS, cobEstado.origem)}</select></div></aside>`}
    <main class="cob-principal">
    ${conferir ? '<p class="sub cob-ajuda">O que precisa de conferência, de qualquer data. Marcar como conferido só tira daqui: não muda valor nem situação.</p>' : ''}
    ${cobEstado.erro?`<p class="conf-aviso">${h(cobEstado.erro)} <button type="button" class="op-btn" onclick="cobrancasRecarregar()">Tentar de novo</button></p>`:''}
    ${nuvem?'':'<p class="conf-aviso">As cobranças só aparecem com o sistema conectado à nuvem.</p>'}
    ${conferir?'':`<div class="conf-totais">${totaisHtml || `<span class="sub">${cobEstado.carregando?'Carregando…':'Nenhuma cobrança no período.'}</span>`}</div>`}
    <div class="finance-grid conf-grid"><table><thead><tr><th>Data</th><th>Hora</th><th>Valor</th><th>Forma</th><th>Recebimento</th><th>Origem</th><th>Situação</th><th>${conferir?'Motivo':'Autorização'}</th><th>Quem criou</th><th></th></tr></thead>
      <tbody>${linhasHtml || `<tr><td colspan="10" class="sub">${conferir?'Nada para conferir.':(cobEstado.carregando?'Carregando…':'Nenhuma cobrança.')}</td></tr>`}</tbody></table></div>
    </main></div>
    <footer class="op-footer"><span>Cobranças: ${linhas.length}</span><span>Toque numa linha para ver o histórico.</span></footer>
  </section>`;
}
// 04/12 (pedido do dono, desenho docs/superpowers/specs/2026-12-04-telas-novas-padrao-design.md): filtros na coluna
// Opções de Pesquisa, como os relatórios, com os mesmos atalhos de período.
function cobrancasPeriodo(tipo){
  const hoje = new Date(), de = new Date(hoje), ate = new Date(hoje);
  if(tipo==='ontem'){ de.setDate(hoje.getDate()-1); ate.setDate(hoje.getDate()-1); }
  else if(tipo==='7') de.setDate(hoje.getDate()-6);
  else if(tipo==='30') de.setDate(hoje.getDate()-29);
  else if(tipo==='mes') de.setDate(1);
  cobEstado.de = localDay(de); cobEstado.ate = localDay(ate); cobEstado.erro = '';
  renderCobrancas();
}
function cobrancasAba(aba){ cobEstado.aba = aba==='conferir' ? 'conferir' : 'todas'; renderCobrancas(); }
function cobrancasFiltro(campo, valor){
  cobEstado[campo] = valor; cobEstado.erro = '';
  if((campo==='de' || campo==='ate') && cobEstado.de && cobEstado.ate && cobEstado.de>cobEstado.ate){
    toast('A data inicial não pode ser depois da final.');
    if(campo==='de') cobEstado.de = cobEstado.ate; else cobEstado.ate = cobEstado.de;
  }
  cobPadraoDePeriodo();
  renderCobrancas();
}
function cobErro(error){
  const m = String((error && error.message) || '');
  const k = Object.keys(COB_ERROS).find(x=>m.includes(x));
  return k ? COB_ERROS[k] : 'Não foi possível gravar: '+(m||'sem conexão')+'.';
}

async function cobrancasEventos(id){
  const c = cobEstado.linhas.find(x=>x.id===id) || cobEstado.conferir.find(x=>x.id===id); if(!c) return;
  openModal('Histórico da cobrança', '<p class="sub">Carregando…</p>');
  let ev = [];
  try{
    const { data, error } = await supabaseClient.from('cobranca_eventos').select('id,tipo,situacao,detalhe,em').eq('cobranca_id',id).order('em').order('id');
    if(error) throw error; ev = data||[];
  }catch(e){ openModal('Histórico da cobrança', `<p class="conf-aviso">Não foi possível ler o histórico: ${h((e&&e.message)||'erro')}</p>`); return; }
  const linhas = ev.map(e=>{
    const d = e.detalhe || {};
    const tipo = d.conferido ? 'Conferido' : (COB_EVENTOS[e.tipo]||e.tipo);
    const obs = d.motivo || d.nota || '';
    return `<tr><td>${h(dataHoraBR(e.em))}</td><td>${h(tipo)}</td><td>${h(COB_SITUACOES[e.situacao]||e.situacao||'')}</td><td>${h(obs)}</td></tr>`;
  }).join('');
  openModal('Histórico da cobrança', `<p class="sub">${cobReais(c.valor_centavos)} · ${h(COB_CAPACIDADES[c.capacidade]||'')} · ${h(COB_ORIGENS[c.origem]||c.origem)} · <b>${h(COB_SITUACOES[c.situacao]||c.situacao)}</b></p>
    <div class="finance-grid"><table><thead><tr><th>Quando</th><th>O quê</th><th>Situação</th><th>Observação</th></tr></thead><tbody>${linhas || '<tr><td colspan="4" class="sub">Sem eventos.</td></tr>'}</tbody></table></div>`);
}

function cobrancasEncerrar(id){
  if(!requirePerm('conferir-pagamentos') || !isAdminUser()){ toast('Só o administrador encerra cobranças.'); return; }
  const c = cobEstado.linhas.find(x=>x.id===id) || cobEstado.conferir.find(x=>x.id===id); if(!c) return;
  cobEstado.pendente = id;
  openModal('Encerrar à mão', `<p class="sub">${cobReais(c.valor_centavos)} · ${h(COB_CAPACIDADES[c.capacidade]||'')}. Confira na maquininha ou no extrato antes de escolher.</p>
    <fieldset class="cob-escolha"><legend>Como ficou</legend>
      <label><input type="radio" name="cobEncSit" value="paga"> Paga</label>
      <label><input type="radio" name="cobEncSit" value="cancelada" checked> Cancelada</label>
    </fieldset>
    <div class="field"><label for="cobMotivo">Motivo (obrigatório)</label><textarea id="cobMotivo" rows="3" maxlength="300" placeholder="Ex.: conferi na maquininha, não passou"></textarea></div>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">〈 Voltar</button><button type="button" class="consumer-save" id="cobEncerrarOk" onclick="cobrancasEncerrarConfirmar()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Encerrar</button></div>`);
  setTimeout(()=>{ const m = document.getElementById('cobMotivo'); if(m) m.focus(); }, 50);
}
const cobrancasEncerrarConfirmar = singleFlight('cobrancas-encerrar', async function(){
  const motivo = ((document.getElementById('cobMotivo')||{}).value||'').trim();
  const sel = document.querySelector('input[name="cobEncSit"]:checked');
  if(motivo.length<5){ toast(COB_ERROS.MOTIVO_OBRIGATORIO); return; }
  if(!sel) return;
  const { error } = await supabaseClient.rpc('cobranca_encerrar', { p_id:cobEstado.pendente, p_situacao:sel.value, p_motivo:motivo });
  if(error){ toast(cobErro(error), 'error'); if(/JA_ENCERRADA/.test(error.message||'')){ closeModal(); cobrancasRecarregar(); } return; }
  closeModal(); toast(sel.value==='paga' ? 'Cobrança encerrada como paga.' : 'Cobrança cancelada.');
  await cobrancasCarregar(); renderCobrancas();
});
function cobrancasConferido(id){
  if(!requirePerm('conferir-pagamentos') || !isAdminUser()){ toast('Só o administrador confere cobranças.'); return; }
  const c = cobEstado.conferir.find(x=>x.id===id); if(!c) return;
  cobEstado.pendente = id;
  openModal('Marcar como conferido', `<p class="sub">${h(cobMotivo(c))}</p>
    <div class="field"><label for="cobNota">Observação (opcional)</label><textarea id="cobNota" rows="3" maxlength="300"></textarea></div>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">〈 Voltar</button><button type="button" class="consumer-save" id="cobConferidoOk" onclick="cobrancasConferidoConfirmar()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Marcar como conferido</button></div>`);
}
const cobrancasConferidoConfirmar = singleFlight('cobrancas-conferido', async function(){
  const nota = ((document.getElementById('cobNota')||{}).value||'').trim();
  const { error } = await supabaseClient.rpc('cobranca_conferido', { p_id:cobEstado.pendente, p_nota:nota||null });
  if(error){ toast(cobErro(error), 'error'); return; }
  closeModal(); toast('Conferido.');
  await cobrancasCarregar(); renderCobrancas();
});

// Planilha do que está na tela (aba e filtros).
function cobrancasPlanilha(){
  const rows = [['Data','Hora','Valor','Valor pago','Forma','Recebimento','Origem','Situação','Autorização','Conferir','Quem criou']];
  cobLinhasFiltradas().forEach(c=>{
    const d = new Date(c.criada_em);
    rows.push([localDay(c.criada_em).split('-').reverse().join('/'), d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}), c.valor_centavos/100, c.valor_pago_centavos!=null ? c.valor_pago_centavos/100 : '',
      COB_CAPACIDADES[c.capacidade]||'', cobEstado.conectores[c.conector_id]||'', COB_ORIGENS[c.origem]||c.origem, COB_SITUACOES[c.situacao]||c.situacao, cobAutorizacao(c), cobMotivo(c), cobQuem(c.criada_por)]);
  });
  return rows;
}
async function cobrancasExportar(){
  try{
    const planilha = cobrancasPlanilha();
    const XL = await loadXlsx(), wb = XL.utils.book_new(), ws = XL.utils.aoa_to_sheet(planilha);
    ws['!cols'] = [12,8,12,12,12,20,12,12,26,40,18].map(wch=>({wch}));
    XL.utils.book_append_sheet(wb, ws, 'Cobranças');
    XL.writeFile(wb, 'cobrancas-'+cobEstado.de+'-a-'+cobEstado.ate+'.xlsx');
  }catch(e){ toast('Não foi possível gerar a planilha: '+(e.message||'erro'), 'error'); }
}
