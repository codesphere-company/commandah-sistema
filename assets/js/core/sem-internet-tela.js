/* ============ VENDA SEM INTERNET: FAIXA E VENDAS GUARDADAS (passo 5, 08/12/2026) ============
   Visual A escolhido pelo dono (maquete https://claude.ai/artifact/D74TjqzHfGMU81wotH4dvA):
   - Faixa âmbar no topo de todas as telas: "Sem internet · pode continuar vendendo neste computador · N vendas
     guardadas" + Ver. Internet de volta: faixa verde "enviando N vendas guardadas… X de N", some 5 s depois de zerar.
   - Rodapé do menu: "● Sem internet" no lugar de "Conectado".
   - "Vendas guardadas" (abre pelo Ver; molde estilo C): Aguardando internet, Enviadas hoje, Precisam de conferência.
   A faixa substitui o aviso "Este aparelho parou de sincronizar" quando a causa é falta de internet. */
const siTela = { estado:'', totalNaVolta:0, someEm:0 };
function siHojeStr(){ return new Date().toLocaleDateString('sv-SE'); }
function siCaiu(){ return semInternetAgora() || !!semInternet.caiu; }
function siKey(nome){ return 'commandah:sem-internet:' + nome + ':' + semInternetTenant(); }
// Vendas que ainda não subiram (a versão da tela, se existir; senão a da fila).
function siAguardando(){
  return FilaEnvio.vendasGuardadas().map(u=>state.sales.find(s=>s && s.id===u.id) || u).filter(Boolean);
}
// ---- Enviadas hoje e recusas (localStorage do aparelho, só o dia) ----
function semInternetMarcarEnviadas(vendas){
  if(!semInternetTenant() || !Array.isArray(vendas) || !vendas.length) return;
  const hoje = siHojeStr(), k = siKey('enviadas');
  const atual = semInternetLerJson(k), itens = atual && atual.dia===hoje && Array.isArray(atual.itens) ? atual.itens : [];
  const ids = new Set(itens.map(x=>x.id)), agora = new Date().toISOString();
  vendas.forEach(v=>{ if(v && v.id && !ids.has(v.id)){ itens.unshift({ id:v.id, numero:v.orderNumber||'', quem:siQuem(v), formas:siFormas(v), total:Number(v.total)||0, quando:v.closedAt||v.openedAt||'', enviadaEm:agora }); ids.add(v.id); } });
  semInternetGravarJson(k, { dia:hoje, itens:itens.slice(0, 300) });
}
function siEnviadasHoje(){ const a = semInternetLerJson(siKey('enviadas')); return a && a.dia===siHojeStr() && Array.isArray(a.itens) ? a.itens : []; }
// pushSales: o servidor recusou uma venda que estava guardada neste computador (nunca some em silêncio).
function semInternetRecusa(id, motivo){
  if(!semInternetTenant() || !id) return;
  const l = semInternetLerJson(siKey('recusas')), lista = Array.isArray(l) ? l : [];
  const v = state.sales.find(s=>s && s.id===id) || { id };
  if(!lista.some(x=>x.id===id)) lista.push({ id, numero:v.orderNumber||'', quem:siQuem(v), total:Number(v.total)||0, motivo:String(motivo||''), em:new Date().toISOString() });
  semInternetGravarJson(siKey('recusas'), lista.slice(-100));
}
function siRecusas(){ const l = semInternetLerJson(siKey('recusas')); return Array.isArray(l) ? l : []; }
function siMotivoRecusa(m){ return m==='venda_divergente' ? 'os valores não conferem com o cadastro de produtos' : m==='sem_permissao_cancelar' ? 'quem fez não tem permissão para cancelar' : m==='fechada' ? 'a venda já estava fechada em outro aparelho' : 'o servidor não aceitou a mudança'; }
function siQuem(v){ const m = v && v.memberId && (state.members||[]).find(x=>x.id===v.memberId); return (m && m.name) || (v && (v.customerName || v.customer)) || 'Cliente avulso'; }
function siFormas(v){ return ((v && v.payments)||[]).filter(p=>!p.reversed).map(p=>paymentMethodLabel(p.method)).join(' + ') || (v && v.status==='open' ? 'Comanda aberta' : '—'); }
function siHora(iso){ const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' }) : ''; }
function siNumero(n){ return n ? (/^S-/.test(String(n)) ? 'Ficha ' + n : 'Pedido #' + n) : 'Venda'; }

// ---- Faixa ----
function renderFaixaSemInternet(){
  const root = document.getElementById('localModeRoot'); if(!root || typeof storageApi==='undefined' || !storageApi || !isCloudMode()) return;
  const caiu = siCaiu(), n = FilaEnvio.vendasGuardadas().length;
  let estado = caiu ? 'off' : (FilaEnvio.haPendencia() ? 'enviando' : '');
  if(!estado && siTela.estado){ // saiu do sem internet: verde por 5 s, mesmo se o envio foi rápido demais para ver o "enviando"
    if(!siTela.someEm) siTela.someEm = Date.now() + 5000;
    estado = Date.now() < siTela.someEm ? 'enviado' : '';
  }
  if(estado!=='enviado') siTela.someEm = 0;
  if(estado==='off') siTela.totalNaVolta = n; // na volta, o "X de N" conta a partir daqui
  if(!estado) siTela.totalNaVolta = 0;
  let el = root.querySelector('.si-faixa');
  if(!estado){ siTela.estado = ''; if(el){ el.remove(); applyTopBannerOffset(); } updateConnectionLabel(); return; }
  if(!el){
    el = document.createElement('div');
    el.className = 'si-faixa'; el.setAttribute('role', 'status');
    el.innerHTML = '<span class="si-dot" aria-hidden="true"></span><span class="si-texto"></span><button type="button" class="si-faixa-btn">Ver</button>';
    el.querySelector('.si-faixa-btn').addEventListener('click', abrirVendasGuardadas);
    root.prepend(el);
  }
  el.classList.toggle('si-ok', estado!=='off');
  const tot = Math.max(siTela.totalNaVolta, n), feitas = Math.max(0, tot - n);
  const vendas = q=>q + (q===1 ? ' venda guardada' : ' vendas guardadas');
  el.querySelector('.si-texto').innerHTML = estado==='off'
    ? '<b>Sem internet</b><span> · pode continuar vendendo neste computador · ' + h(vendas(n)) + '</span>'
    : estado==='enviando'
      ? '<b>Internet de volta</b><span> · enviando ' + h(vendas(tot)) + '… ' + feitas + ' de ' + tot + '</span>'
      : '<b>Internet de volta</b><span>' + (tot ? ' · ' + h(vendas(tot)) + (tot===1 ? ' enviada' : ' enviadas') : '') + '</span>';
  if(siTela.estado!==estado){ siTela.estado = estado; applyTopBannerOffset(); }
  if(estado==='off'){ const s = root.querySelector('.sync-fail'); if(s){ s.remove(); applyTopBannerOffset(); } } // a faixa diz a causa
  updateConnectionLabel();
}

// ---- Vendas guardadas (estilo C) ----
function siLinha(v, sub, cor, extra){
  return `<div class="ag-row"><div class="ag-info"><div class="ag-t1">${h(siNumero(v.numero!=null ? v.numero : v.orderNumber))} · ${h(v.quem || siQuem(v))}</div><div class="ag-t2">${h(sub)}</div></div><div class="ag-valor"><b>${fmt(Number(v.total)||0)}</b>${cor ? `<small class="${cor}">${h(extra||'')}</small>` : ''}</div></div>`;
}
// Estilo C: grupo vazio não aparece (como em Contas); só "Aguardando internet" mostra o vazio quando não há nada.
function siGrupo(nome, cls, qtd, total, linhas, vazio, unidade){
  if(!qtd && !vazio) return '';
  const u = unidade || ['venda','vendas'];
  return `<section class="ag-grupo"><div class="ag-gh"><h2 class="${cls}">${h(nome)}</h2><span class="ag-t2">${qtd} ${qtd===1?u[0]:u[1]}</span>${total!=null ? `<span class="ag-gtot ${cls}">${fmt(total)}</span>` : ''}</div><div class="ag-card">${linhas || `<p class="ag-vazio">${h(vazio)}</p>`}</div></section>`;
}
function vendasGuardadasHtml(){
  const aguard = siAguardando(), env = siEnviadasHoje(), rec = siRecusas(), notas = nfcePendentes();
  const notaDe = id=>notas.find(x=>x.saleId===id);
  const linhasAg = aguard.map(v=>{ const nt = notaDe(v.id); return siLinha(v, [siHora(v.closedAt||v.openedAt), siFormas(v), nt && !nt.erro ? 'nota fiscal sai quando a internet voltar' : ''].filter(Boolean).join(' · '), 'ag-aviso', 'Aguardando'); }).join('');
  const linhasEnv = env.slice(0, 50).map(v=>siLinha(v, [siHora(v.quando), v.formas, 'enviada ' + siHora(v.enviadaEm)].filter(Boolean).join(' · '), 'ag-ok', 'Enviada')).join('');
  const notasSemVenda = notas.filter(x=>!x.erro && !aguard.some(v=>v.id===x.saleId));
  const linhasNotas = notasSemVenda.map(x=>{ const v = state.sales.find(s=>s && s.id===x.saleId) || { id:x.saleId }; return siLinha(v, 'Venda enviada · nota fiscal na fila para emitir', 'ag-aviso', 'Nota pendente'); }).join('');
  const conf = rec.map(r=>`<div class="ag-row"><div class="ag-info"><div class="ag-t1">${h(siNumero(r.numero))} · ${h(r.quem)}</div><div class="ag-t2">${h('Não entrou como foi feita: ' + siMotivoRecusa(r.motivo) + '. Confira em Relatórios › Histórico de Pedidos.')}</div></div><div class="ag-valor"><b>${fmt(r.total)}</b><small class="ag-ruim">Conferir</small></div><button type="button" class="lista-btn" onclick="siConferido('venda',${jsArg(r.id)})">Já conferi</button></div>`).join('')
    + notas.filter(x=>x.erro).map(x=>{ const v = state.sales.find(s=>s && s.id===x.saleId) || { id:x.saleId }; return `<div class="ag-row"><div class="ag-info"><div class="ag-t1">${h(siNumero(v.orderNumber))} · ${h(siQuem(v))}</div><div class="ag-t2">${h('Nota fiscal não saiu: ' + x.erro + '. Emita pelo detalhe do pedido em Relatórios › Histórico de Pedidos.')}</div></div><div class="ag-valor"><b>${fmt(Number(v.total)||0)}</b><small class="ag-ruim">Nota</small></div><button type="button" class="lista-btn" onclick="siConferido('nota',${jsArg(x.saleId)})">Já conferi</button></div>`; }).join('');
  const nConf = rec.length + notas.filter(x=>x.erro).length;
  const soma = l=>l.reduce((a,v)=>a+(Number(v.total)||0), 0);
  return `<div class="si-guardadas">
    <p class="sub">${siCaiu() ? 'Sem internet agora. ' : ''}As vendas feitas sem internet ficam neste computador e sobem sozinhas quando ela voltar. Não limpe os dados do navegador antes disso.</p>
    ${siGrupo('Aguardando internet', 'ag-aviso', aguard.length + notasSemVenda.length, soma(aguard), linhasAg + linhasNotas, nConf || env.length ? '' : 'Nada esperando a internet. Se a internet cair, as vendas feitas neste computador aparecem aqui até subirem.')}
    ${siGrupo('Precisam de conferência', 'ag-ruim', nConf, null, conf, '', ['item','itens'])}
    ${siGrupo('Enviadas hoje', 'ag-ok', env.length, soma(env), linhasEnv, '')}
  </div>
  <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Voltar</button><button type="button" class="consumer-save" id="siEnviarAgora" onclick="siEnviarAgora()"${aguard.length || notasSemVenda.length ? '' : ' disabled'}>Tentar enviar agora</button></div>`;
}
function abrirVendasGuardadas(){
  openModal('Vendas guardadas', vendasGuardadasHtml(), true);
  const m = document.querySelector('#modalRoot .modal'); if(m) m.classList.add('si-modal');
}
async function siEnviarAgora(){
  const b = document.getElementById('siEnviarAgora'); if(b){ b.disabled = true; b.textContent = 'Enviando…'; }
  if(semInternet.provisorio) await semInternetReautenticar();
  await FilaEnvio.enviar();
  if(!FilaEnvio.haPendencia()) semInternetDepoisDoEnvio();
  if(document.querySelector('#modalRoot .si-modal')) abrirVendasGuardadas();
  toast(FilaEnvio.haPendencia() ? 'Ainda sem internet. As vendas continuam guardadas e sobem sozinhas quando ela voltar.' : 'Vendas guardadas enviadas.');
}
function siConferido(tipo, id){
  if(tipo==='venda') semInternetGravarJson(siKey('recusas'), siRecusas().filter(x=>x.id!==id));
  else semInternetGravarJson(nfcePendKey(), nfcePendentes().filter(x=>x.saleId!==id));
  logAction('Venda sem internet conferida (' + (tipo==='venda' ? 'venda' : 'nota fiscal') + ' ' + id + ')');
  abrirVendasGuardadas();
}
if(typeof window!=='undefined'){
  window.addEventListener('offline', renderFaixaSemInternet);
  window.addEventListener('online', renderFaixaSemInternet);
  setInterval(()=>{ if(typeof currentUser!=='undefined' && currentUser) renderFaixaSemInternet(); }, 1500);
}
