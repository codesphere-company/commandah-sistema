/* ============ COBRAR FIADO POR PIX (link) ============ */
// Recebimentos integrados, etapa 2 (03/12/2026, t-rec2). Na Conta Corrente, com um recebimento de Pix ativo
// (Configurações › Recebimentos), quem recebe fiado gera um link de pagamento de 3 dias com o saldo do cliente
// (o valor vem do servidor). Quando o cliente paga na página pagar.html, a baixa entra no fiado sozinha (gatilho
// cobrancas_fiado_baixa) e o cliente desbloqueia. Sem Pix ativo, a Conta Corrente fica como antes.
// Decisões do dono (03/12): link vale 3 dias; "Cobrar todos" só quando alguém mandar; o link oferece só Pix.

const cobFiado = { sondaPara:null, abertas:{}, carregadoEm:0, carregando:false, atual:null };
const COB_FIADO_RELER_MS = 20000;

// Lê, uma vez por login, os recebimentos (o caixa também precisa saber se há Pix ativo) e as cobranças abertas.
// core/login.js zera cobFiado.sondaPara a cada login.
function cobFiadoAtivo(){
  if(!currentUser || !hasPerm('receber-fiado')) return false;
  if(!(typeof isCloudMode==='function' && isCloudMode() && supabaseClient)) return false;
  const quem = String(currentUser.id||currentUser.name||'');
  if(cobFiado.sondaPara!==quem){
    cobFiado.sondaPara = quem; cobFiado.carregadoEm = 0;
    recebimentosCarregar().then(()=>{ if(recebimentosAtivo('pix')) cobFiadoCarregarAbertas(true); });
    return false;
  }
  const ativo = !!recebimentosAtivo('pix');
  if(ativo) cobFiadoCarregarAbertas(false);
  return ativo;
}
function cobFiadoNaTela(){ return activeView==='contas' && typeof contasTab!=='undefined' && contasTab==='fiado'; }
async function cobFiadoCarregarAbertas(forcar){
  if(cobFiado.carregando || (!forcar && Date.now()-cobFiado.carregadoEm < COB_FIADO_RELER_MS)) return;
  cobFiado.carregando = true;
  try{
    const r = await supabaseClient.from('cobrancas').select('origem_id,situacao,expira_em,criada_em')
      .eq('origem','fiado').in('situacao',['criada','aguardando','desconhecida']).order('criada_em',{ascending:true});
    if(!r.error){
      const antes = cobFiado.abertas; cobFiado.abertas = {};
      (r.data||[]).forEach(c=>{ cobFiado.abertas[c.origem_id] = c; });
      // O link que deixou de estar aberto pode ter sido pago: relê o saldo do cliente na hora (sem esperar os 30 s).
      const sairam = Object.keys(antes).filter(id=>!cobFiado.abertas[id]);
      if(sairam.length && typeof MembersStore!=='undefined' && MembersStore.refreshOne)
        await Promise.all(sairam.slice(0, 20).map(id=>MembersStore.refreshOne(id).catch(()=>null)));
    }
  }catch(e){ /* sem rede: fica sem selo até a próxima leitura */ }
  cobFiado.carregadoEm = Date.now(); cobFiado.carregando = false;
  if(cobFiadoNaTela()) renderContas();
}
function cobFiadoAberta(memberId){
  const c = cobFiado.abertas[memberId]; if(!c) return null;
  if(c.situacao!=='desconhecida' && c.expira_em && new Date(c.expira_em).getTime() <= Date.now()) return null;
  return c;
}
// Selo ao lado da situação do cliente na lista.
function cobFiadoSelo(m){
  if(!m || !recebimentosAtivo('pix')) return '';
  const c = cobFiadoAberta(m.id); if(!c) return '';
  return c.situacao==='desconhecida'
    ? ' <span class="cobf-selo is-conferir">Conferindo</span>'
    : ` <span class="cobf-selo">Link enviado · vence ${h(recebimentosDataBR(c.expira_em))}</span>`;
}
// Botões da barra da Conta Corrente.
function cobFiadoBotoes(selected){
  if(!cobFiadoAtivo()) return '';
  const pode = selected && Number(selected.debt) > TOLERANCIA_CENTAVO;
  return `<button class="op-btn" data-cob-fiado onclick="${selected?`cobFiadoAbrir(${jsArg(selected.id)})`:''}" ${pode?'':'disabled'}><span class="b-ic" aria-hidden="true">${ICN.pix}</span> Cobrar por Pix</button><button class="op-btn" data-cob-todos onclick="cobFiadoTodos()"><span class="b-ic" aria-hidden="true">${ICN.send}</span> Cobrar todos</button>`; // 04/12: ícone como os botões ao lado
}

/* ---------- Um cliente ---------- */
function cobFiadoAbrir(memberId){
  const m = (state.members||[]).find(x=>x.id===memberId); if(!m) return;
  const c = cobFiadoAberta(m.id);
  const aviso = !c ? '' : c.situacao==='desconhecida'
    ? '<p class="cobf-aviso">A cobrança anterior está sem resposta do fornecedor. O administrador confere em Financeiro › Cobranças.</p>'
    : `<p class="cobf-aviso">Já há um link aberto (vence ${h(recebimentosDataBR(c.expira_em))}). Gerar outro cancela o anterior.</p>`;
  openModal('Cobrar por Pix', `<div class="cobf" id="cobFiadoBox" aria-live="polite">
    <p class="cobf-quem"><b>${h(m.name)}</b>${m.code ? ` · cota ${h(m.code)}` : ''}</p>
    <p>Saldo no sistema: <b>${h(fmt(Number(m.debt)||0))}</b></p>
    ${aviso}
    <p class="sub">O link vale 3 dias e cobra o saldo do cliente na hora de gerar. Quando ele pagar, a baixa entra no fiado sozinha.</p>
    <p class="wa-erro" id="cobFiadoErro" role="alert"></p>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button><button type="button" class="consumer-save" id="cobFiadoGerar" onclick="cobFiadoGerar(${jsArg(m.id)})">Gerar link</button></div>
  </div>`);
}
const cobFiadoGerar = singleFlight('cob-fiado-gerar', async function(memberId){
  const b = document.getElementById('cobFiadoGerar'), err = document.getElementById('cobFiadoErro');
  if(b){ b.disabled = true; b.textContent = 'Gerando…'; }
  const r = await recebimentosChamar({ acao:'cobrar_fiado', memberId });
  const box = document.getElementById('cobFiadoBox'); if(!box) return;
  if(r.falha || !r.link){
    if(err) err.textContent = r.falha || REC_FORA_DO_AR;
    if(b){ b.disabled = false; b.textContent = 'Gerar link'; }
    return;
  }
  const m = (state.members||[]).find(x=>x.id===memberId) || { id:memberId, name:'' };
  cobFiado.atual = { memberId, link:r.link, copia:String(r.copiaECola||''), mensagem:r.mensagem, telefone:r.telefone||m.phone||'' };
  cobFiado.abertas[memberId] = { origem_id:memberId, situacao:r.cobranca.situacao, expira_em:r.cobranca.expira_em };
  if(typeof logAction==='function') logAction('Link de Pix do fiado gerado para '+m.name+' ('+fmt((Number(r.cobranca.valor_centavos)||0)/100)+')');
  box.innerHTML = `<p class="cobf-quem"><b>${h(m.name)}</b></p>
    <p class="cobf-valor">${h(fmt((Number(r.cobranca.valor_centavos)||0)/100))}</p>
    <p>Vale até ${h(recebimentosDataBR(r.cobranca.expira_em))}</p>
    <label class="sub" for="cobFiadoLink">Link de pagamento</label>
    <input id="cobFiadoLink" class="cobf-link" readonly value="${h(r.link)}" onfocus="this.select()">${r.copiaECola ? `
    <label class="sub" for="cobFiadoCopia">Pix copia e cola (Mercado Pago)</label>
    <input id="cobFiadoCopia" class="cobf-link" readonly value="${h(r.copiaECola)}" onfocus="this.select()">` : ''}
    <p class="wa-erro" id="cobFiadoErro" role="alert"></p>
    <div class="cobf-acoes"><button type="button" class="op-btn" onclick="closeModal()">Fechar</button><button type="button" class="op-btn" id="cobFiadoCopiar" onclick="cobFiadoCopiar(document.getElementById('cobFiadoLink').value)">Copiar link</button>${r.copiaECola ? `<button type="button" class="op-btn" onclick="cobFiadoCopiar(document.getElementById('cobFiadoCopia').value)">Copiar Pix</button>` : ''}<button type="button" class="op-btn primary" id="cobFiadoWa" onclick="cobFiadoMandar()">Mandar pelo WhatsApp</button></div>`;
  if(cobFiadoNaTela()) renderContas();
});
async function cobFiadoCopiar(texto){
  let ok = false;
  try{ if(navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(texto); ok = true; } }catch(e){ /* sem permissão: tenta o jeito antigo */ }
  if(!ok){
    const t = document.createElement('textarea'); t.value = texto; t.setAttribute('readonly',''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select(); try{ ok = document.execCommand('copy'); }catch(e){ ok = false; } t.remove();
  }
  toast(ok ? 'Copiado.' : 'Não deu para copiar sozinho: selecione o link e copie.');
}
// O WhatsApp do Commandah (plano Pro, conectado) manda por dentro; senão abre o wa.me com a mensagem pronta.
async function cobFiadoWhatsappDoCommandah(){
  if(!hasPerm('whatsapp') || typeof waPlano!=='function') return false;
  const p = await waPlano();
  return p.pro===true && p.conectado===true;
}
async function cobFiadoEnviarPeloCommandah(m, texto){
  const destino = typeof contaWhatsappDestino==='function' ? await contaWhatsappDestino(m) : null;
  if(!destino) return { ok:false, erro:'O cadastro do cliente não tem um telefone que dê para usar.' };
  const r = await waInvocar({ action:'enviar_texto', jid:destino.jid, texto });
  return r.ok ? { ok:true } : { ok:false, erro:r.erro || 'Não foi possível enviar pelo WhatsApp.' };
}
function cobFiadoWaMe(telefone, texto){
  const d = String(telefone||'').replace(/\D/g,''); if(!d) return false;
  window.open('https://wa.me/'+(d.length<=11 ? '55'+d : d)+'?text='+encodeURIComponent(texto), '_blank');
  return true;
}
const cobFiadoMandar = singleFlight('cob-fiado-mandar', async function(){
  const a = cobFiado.atual; if(!a) return;
  const m = (state.members||[]).find(x=>x.id===a.memberId) || { id:a.memberId, name:'', phone:a.telefone };
  const err = document.getElementById('cobFiadoErro'); if(err) err.textContent = '';
  // 07/12 (dono): a mensagem leva a comanda (itens, conta anterior, total) e o Pix do Mercado Pago desta cobrança.
  if(await cobFiadoWhatsappDoCommandah()){
    const destino = typeof contaWhatsappDestino==='function' ? await contaWhatsappDestino(m) : null;
    if(!destino){ if(err) err.textContent = 'O cadastro do cliente não tem um telefone que dê para usar.'; return; }
    const valor = Math.max(0, arredondaCentavos(Number(m.debt)||0));
    const c = await cobrancaConteudo(m, a.copia ? { brcode:a.copia, mp:true } : { link:a.link });
    const r = await waInvocar({ action:'enviar_conta', jid:destino.jid, texto:c.texto, brcode:c.brcode, qr_png:c.qr, rodape:c.rodape, valor, imagem_png:c.imagem, legenda:c.legenda, member_id:m.id });
    if(r && r.ok){ toast(r.na_fila && typeof waFilaTexto==='function' ? waFilaTexto(r.espera_s) : 'Cobrança enviada pelo WhatsApp.'); if(typeof logAction==='function') logAction('Cobrança do fiado com Pix do Mercado Pago enviada pelo WhatsApp para '+m.name); return; }
    if(err) err.textContent = (r && r.erro) || 'Não foi possível enviar pelo WhatsApp.';
    return;
  }
  const texto = cobrancaWhatsappTexto(m, false, false, '', 'texto') + '\n' + (a.copia ? a.copia + '\nOu pague pelo link: ' + a.link : a.link);
  if(!cobFiadoWaMe(a.telefone || m.phone, texto) && err) err.textContent = 'Este cliente não tem telefone cadastrado. Copie o link e mande por outro meio.';
});

/* ---------- Todos com saldo ---------- */
function cobFiadoDevedores(){
  return (state.members||[]).filter(m=>!m.archived && Number(m.debt) > TOLERANCIA_CENTAVO && !(typeof memberIsColaborador==='function' && memberIsColaborador(m)))
    .sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'pt-BR'));
}
// 06/12 (pedido do dono): "só quem deve há mais de X dias" (padrão 7) e, com o WhatsApp do Commandah conectado,
// a mensagem vai para a fila do servidor (cobranca_mensagens tipo 'lote', migration 20261230000000): sai no ritmo
// que não bloqueia o número (contato frio: 1 a cada 2 min, 15 por hora) e só das 8h às 21h. A tela não precisa
// ficar aberta. Sem WhatsApp do Commandah, mostra os links para copiar, como antes.
const COB_LOTE_POR_HORA = 15;
let cobTodosDias = 7;
function cobFiadoDiasEmAberto(m){
  const open = typeof fiadoOpenDebts==='function' ? fiadoOpenDebts(m) : [];
  if(!open.length || !open[0].at) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(open[0].at).getTime()) / 86400000));
}
function cobFiadoFiltrados(){
  const d = Math.max(0, Math.floor(Number(cobTodosDias)||0));
  return cobFiadoDevedores().filter(m => cobFiadoDiasEmAberto(m) > d || (d===0));
}
function cobFiadoTempoFila(n){
  const horas = n / COB_LOTE_POR_HORA;
  if(n <= 1) return 'na hora';
  if(horas < 1) return 'menos de 1 hora';
  return 'cerca de ' + Math.ceil(horas) + ' hora' + (Math.ceil(horas) > 1 ? 's' : '');
}
function cobFiadoTodos(){
  if(!cobFiadoDevedores().length){ toast('Nenhum cliente com saldo para cobrar.'); return; }
  openModal('Cobrar todos por Pix', `<div class="cobf" id="cobTodosBox" aria-live="polite">
    <div class="field cobf-dias"><label for="cobTodosDias">Só quem deve há mais de</label>
      <div class="row" style="align-items:center;gap:8px"><input id="cobTodosDias" type="number" min="0" max="365" step="1" inputmode="numeric" value="${h(String(cobTodosDias))}" style="max-width:96px" oninput="cobTodosDias=this.value;cobFiadoTodosLista()"><span>dias</span></div></div>
    <div id="cobTodosLista"></div>
  </div>`);
  cobFiadoTodosLista();
}
function cobFiadoTodosLista(){
  const alvo = document.getElementById('cobTodosLista'); if(!alvo) return;
  const lista = cobFiadoFiltrados();
  if(!lista.length){ alvo.innerHTML = `<p class="sub">Ninguém deve há mais de ${h(String(Math.floor(Number(cobTodosDias)||0)))} dias.</p><div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Fechar</button></div>`; return; }
  const total = lista.reduce((s,m)=>s+(Number(m.debt)||0),0), n = lista.length;
  alvo.innerHTML = `<p><b>${n} cliente${n>1?'s':''}</b> · total ${h(fmt(total))}</p>
    <ul class="cobf-lista">${lista.map(m=>`<li><span>${h(m.name)} <small class="sub">${cobFiadoDiasEmAberto(m)} dias</small></span><span class="mono">${h(fmt(Number(m.debt)||0))}</span></li>`).join('')}</ul>
    <p class="sub">Gera um link de 3 dias para cada um (cancela o link anterior, se houver). Com o WhatsApp do Commandah conectado, as mensagens entram na fila e saem no ritmo que não bloqueia o número, só das 8h às 21h: ${n} mensage${n>1?'ns':'m'} levam ${cobFiadoTempoFila(n)} (quem escreveu hoje recebe antes). Não precisa deixar esta tela aberta. Sem ele, mostra os links para copiar. Colaboradores ficam de fora.</p>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button><button type="button" class="consumer-save" id="cobTodosConfirmar" onclick="cobFiadoTodosConfirmar()">Gerar ${n} link${n>1?'s':''}</button></div>`;
}
const cobFiadoTodosConfirmar = singleFlight('cob-fiado-todos', async function(){
  const lista = cobFiadoFiltrados(), n = lista.length;
  const box = document.getElementById('cobTodosBox'); if(!box || !n) return;
  const wa = await cobFiadoWhatsappDoCommandah();
  box.innerHTML = `<p id="cobTodosProg" role="status">0 de ${n}…</p><div id="cobTodosLinks" class="cobf-links"></div>`;
  let naFila = 0, falhas = 0;
  for(let i=0; i<n; i++){
    const m = lista[i];
    const r = await recebimentosChamar({ acao:'cobrar_fiado', memberId:m.id, fila:!!wa, texto:wa ? cobrancaWhatsappTexto(m, false, false, '', 'texto') : undefined }); // 07/12: comanda + Pix do Mercado Pago
    const alvo = document.getElementById('cobTodosLinks'); if(!alvo) return; // fecharam a janela: para
    const linha = document.createElement('div'); linha.className = 'cobf-linha';
    if(r.falha || !r.link){ falhas++; linha.innerHTML = `<span>${h(m.name)}</span><span class="wa-erro">${h(r.falha || REC_FORA_DO_AR)}</span>`; }
    else{
      cobFiado.abertas[m.id] = { origem_id:m.id, situacao:r.cobranca.situacao, expira_em:r.cobranca.expira_em };
      if(r.na_fila){ naFila++; linha.innerHTML = `<span>${h(m.name)}</span><span class="sub">Na fila do WhatsApp</span>`; }
      else linha.innerHTML = `<span>${h(m.name)}${wa ? ` <small class="wa-erro">Sem telefone que dê para usar</small>` : ''}</span><input readonly value="${h(r.link)}" onfocus="this.select()"><button type="button" class="op-btn" onclick="cobFiadoCopiar(this.previousElementSibling.value)">Copiar</button>`;
    }
    alvo.appendChild(linha);
    const prog = document.getElementById('cobTodosProg'); if(prog) prog.textContent = `${i+1} de ${n}…`;
  }
  const prog = document.getElementById('cobTodosProg');
  if(prog) prog.textContent = `Pronto: ${n-falhas} de ${n} links gerados`+(naFila ? `, ${naFila} na fila do WhatsApp (${cobFiadoTempoFila(naFila)}, das 8h às 21h)` : '')+(falhas ? `, ${falhas} com erro` : '')+'.';
  if(typeof logAction==='function') logAction(`Cobrar todos por Pix (mais de ${Math.floor(Number(cobTodosDias)||0)} dias): ${n-falhas} links gerados, ${naFila} na fila do WhatsApp`);
  const b = document.getElementById('cobTodosBox');
  if(b && !b.querySelector('.cobf-acoes')) b.insertAdjacentHTML('beforeend', `<div class="cobf-acoes"><button type="button" class="op-btn primary" onclick="closeModal()">Fechar</button></div>`);
});

// 05/12 (dono): a cobrança do fiado que vai pelo WhatsApp (manual ou automática ao fechar no fiado) leva junto o
// link do Mercado Pago, quando há recebimento de Pix ativo. Gera o link do mesmo jeito do "Cobrar por Pix" (vale
// 3 dias, cancela o anterior; pago, a baixa entra sozinha). Sem Pix ativo ou se falhar, a mensagem sai sem o link.
// 07/12 (dono: "pix do mercado pago, para identificação automática"): devolve o link e o Pix copia e cola da cobrança
// nova ({ link, copia, erro }). Vazio quando não há Pix ativo ou falhou.
async function cobFiadoPixMp(m, texto){
  const nada = { link:'', copia:'', erro:'' };
  if(!m || !(typeof isCloudMode==='function' && isCloudMode() && supabaseClient) || typeof recebimentosAtivo!=='function') return nada;
  if(!(Number(m.debt) > TOLERANCIA_CENTAVO)) return nada;
  try{
    if(!recebimentosAtivo('pix') && typeof recebimentosCarregar==='function') await recebimentosCarregar();
    if(!recebimentosAtivo('pix')) return nada;
    const r = await recebimentosChamar({ acao:'cobrar_fiado', memberId:m.id, texto });
    if(!r || r.falha || !r.link) return { ...nada, erro:(r && r.falha) || '' };
    if(r.cobranca) cobFiado.abertas[m.id] = { origem_id:m.id, situacao:r.cobranca.situacao, expira_em:r.cobranca.expira_em };
    return { link:String(r.link), copia:String(r.copiaECola || ''), erro:'' };
  }catch(e){ return nada; }
}
async function cobFiadoLinkParaMensagem(m){ return (await cobFiadoPixMp(m)).link; }
