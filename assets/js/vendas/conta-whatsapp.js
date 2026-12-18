/* ============ MANDAR CONTA PELO WHATSAPP (25/11, WhatsApp etapa 3) ============
   Da comanda aberta (e do painel do cliente na tela WhatsApp), o caixa manda a conta pelo número da lanchonete:
   a comanda em imagem com o QR do Pix (02/12, conta-whatsapp-imagem.js; sem imagem, o texto com os itens e o QR à
   parte), o Pix copia e cola sozinho e o pedido do comprovante (tela aprovada
   em https://claude.ai/artifact/HnigvmnkXEXP9Wf5DEAta2#artboard-FecharComanda). A comanda continua aberta, com o
   selo "Conta enviada · aguardando Pix" (sale.contaEnviada); o caixa confere o comprovante e dá baixa como hoje.
   Nunca para colaborador (o fiado dele é descontado do salário). Plano Pro e permissão whatsapp. */
const CONTA_WA_RODAPE = 'Depois de pagar, mande o comprovante aqui. Obrigado!';
let contaWaAtual = null;   // { saleId, jid, tel, comPix }
let contaWaEnviando = false;

function contaWhatsappMembro(s){ return s && s.memberId ? (state.members||[]).find(m=>m.id===s.memberId) : null; }
// Botão aparece para quem tem a permissão, em comanda aberta de cliente que não é colaborador.
function contaWhatsappPode(s){
  const m = contaWhatsappMembro(s);
  return !!s && s.status==='open' && !s.canceled && hasPerm('whatsapp') && !!m && !memberIsColaborador(m);
}
// Telefone do cadastro -> jid do WhatsApp (55 + DDD + número). Formato que não dá para entender = null.
function waJidDoTelefone(tel){
  let d = String(tel||'').replace(/\D/g, '').replace(/^0+/, '');
  if(d.length===10 || d.length===11) d = '55' + d;
  return /^55\d{10,11}$/.test(d) ? d + '@s.whatsapp.net' : null;
}
// Primeiro a conversa já ligada ao cliente (cobre o jid @lid); senão o telefone do cadastro.
async function contaWhatsappDestino(m){
  try {
    // t-wameta: no motor Meta lê também a última entrada (janela de 24 h) para mostrar o custo antes de mandar.
    const meta = typeof waMotorMeta==='function' && waMotorMeta();
    const r = await supabaseClient.from('whatsapp_conversas').select(meta ? 'jid,telefone,ultima_em,ultima_entrada_em' : 'jid,telefone,ultima_em').eq('member_id', m.id).order('ultima_em', { ascending:false, nullsFirst:false }).limit(1);
    if(!r.error && r.data && r.data[0]) return { jid:r.data[0].jid, tel:r.data[0].telefone || m.phone || '', entrada:meta ? (r.data[0].ultima_entrada_em || null) : undefined };
  } catch(e){ /* sem conversa: segue para o telefone */ }
  const jid = waJidDoTelefone(m.phone);
  return jid ? { jid, tel:m.phone, entrada:null } : null; // sem conversa: no motor Meta a janela está fechada
}
function contaWhatsappQtd(q){ const n = Number(q)||0; return Number.isInteger(n) ? String(n) : n.toFixed(3).replace('.', ','); }
function contaWhatsappQuando(d){ const x = d ? new Date(d) : null; return x && !isNaN(x) ? x.toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }).replace(',', '') : ''; }
// Itens iguais (mesmo nome e preço, lançados no mesmo minuto) numa linha só, do mais antigo ao mais novo, com a data e
// a hora do lançamento (02/12, pedido do dono). Recebe as comandas. Usado no texto e na imagem.
function contaWhatsappGrupos(vendas){
  const grupos = new Map();
  (vendas||[]).flatMap(s=>(s.items||[]).filter(i=>!i.canceled).map(i=>({ i, at:i.addedAt || s.openedAt || s.closedAt || '' })))
    .sort((a,b)=>String(a.at).localeCompare(String(b.at))).forEach(({ i, at })=>{
      const nome = typeof itemNomeTela==='function' ? itemNomeTela(i) : (i.name||'Item'), quando = contaWhatsappQuando(at);
      const k = nome + '|' + Number(i.price) + '|' + String(at).slice(0, 4) + quando;
      const g = grupos.get(k) || { nome, preco:Number(i.price)||0, qtd:0, quando };
      g.qtd += Number(i.qty)||0; grupos.set(k, g);
    });
  return [...grupos.values()];
}
function contaWhatsappLinhasDe(grupos){ return grupos.map(g=>`${contaWhatsappQtd(g.qtd)}× ${g.nome} — ${fmt(g.preco*g.qtd)}${g.quando ? ' (' + g.quando + ')' : ''}`); }
function contaWhatsappLinhas(s){ return contaWhatsappLinhasDe(contaWhatsappGrupos([s])); }
// 02/12 (pedido do dono): o que está dentro da "Conta anterior". Fiados em aberto (o pagamento quita primeiro os mais
// antigos) fora as comandas de 'fora', com os produtos de cada comanda; lançamento sem comanda vira uma linha só.
// O ajuste (serviço, desconto, parte já paga) fecha sempre com o valor. null = sem conta anterior.
function contaWhatsappAnterior(m, valor, fora){
  valor = arredondaCentavos(Number(valor)||0);
  if(!m || !(valor > TOLERANCIA_CENTAVO)) return null;
  const pular = new Set(fora||[]), vendas = [], soltos = [];
  fiadoOpenDebts(m).forEach(d=>{
    if(d.saleId && pular.has(d.saleId)) return;
    const s = d.saleId ? (state.sales||[]).find(x=>x.id===d.saleId) : null;
    if(s && !s.canceled && (s.items||[]).some(i=>!i.canceled)){ pular.add(s.id); vendas.push(s); }
    else soltos.push({ nome:'Fiado lançado', preco:arredondaCentavos(d.remaining), qtd:1, quando:contaWhatsappQuando(d.at) });
  });
  const itens = soltos.concat(contaWhatsappGrupos(vendas));
  if(!itens.length) return null;
  const consumo = arredondaCentavos(itens.reduce((a,x)=>a+x.preco*x.qtd, 0));
  return { itens, consumo, ajuste:arredondaCentavos(valor - consumo), valor };
}
// Linhas da conta anterior no texto. O texto inteiro não passa de 4096 letras (limite da função whatsapp).
function contaWhatsappAnteriorLinhas(ant, max){
  if(!ant) return [];
  const linhas = contaWhatsappCortar(contaWhatsappLinhasDe(ant.itens), max);
  if(Math.abs(ant.ajuste) > TOLERANCIA_CENTAVO) linhas.push(`${ant.ajuste>0 ? 'Serviço e ajustes' : 'Pago e descontos'} — ${ant.ajuste<0 ? '− ' : ''}${fmt(Math.abs(ant.ajuste))}`);
  return linhas;
}
function contaWhatsappCortar(linhas, max){
  const out = []; let tam = 0;
  for(const l of linhas){ if(tam + l.length > max){ out.push('… e mais ' + (linhas.length - out.length) + ' itens'); break; } out.push(l); tam += l.length + 1; }
  return out;
}
function contaWhatsappPrimeiroNome(n){
  const p = String(n||'').trim().split(/\s+/)[0] || '';
  return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '';
}
function contaWhatsappTotais(s){ return gcComandaTotals(s); }
function contaWhatsappTexto(s, comPix){
  const m = contaWhatsappMembro(s), t = contaWhatsappTotais(s);
  const nome = contaWhatsappPrimeiroNome((m && m.name) || s.customerName);
  const linhas = [`Olá${nome ? ', ' + nome : ''}! Segue a conta da comanda${s.orderNumber ? ' #' + s.orderNumber : ''}:`, ...contaWhatsappCortar(contaWhatsappLinhas(s), 1500)];
  if(t.service > TOLERANCIA_CENTAVO) linhas.push(`Serviço (${serviceRatePct()}%) — ${fmt(t.service)}`);
  if(t.creditApplied > TOLERANCIA_CENTAVO) linhas.push(`Crédito — − ${fmt(t.creditApplied)}`);
  if(t.debt > TOLERANCIA_CENTAVO) linhas.push(`Conta anterior em aberto — ${fmt(t.debt)}`, ...contaWhatsappAnteriorLinhas(contaWhatsappAnterior(m, t.debt, [s.id]), 1500).map(l=>'  ' + l));
  if(t.partialPaid > TOLERANCIA_CENTAVO) linhas.push(`Já pago — − ${fmt(t.partialPaid)}`);
  linhas.push(`*Total: ${fmt(t.total)}*`);
  if(comPix) linhas.push('Para pagar pelo Pix, copie o código da próxima mensagem ou leia o QR.', 'Chave Pix: ' + contaWhatsappChavePix());
  return linhas.join('\n');
}
// Pix configurado? Devolve o motivo em português quando falta algo.
function contaWhatsappPixFalta(valor){
  const st = state.settings || {};
  if(!String(st.pixKey||'').trim() || !String(st.pixNome||'').trim() || !String(st.pixCidade||'').trim())
    return 'Para mandar o Pix, preencha a chave, o nome e a cidade em Configurações › Sistema › Ajustes do Cupom.';
  if(!(valor > TOLERANCIA_CENTAVO)) return 'Sem valor a pagar nesta comanda.';
  return '';
}
// 02/12: a chave vai escrita, além do QR (a mesma de Ajustes do Cupom, no formato usado no QR).
function contaWhatsappChavePix(){ return pixNormalizarChave((state.settings||{}).pixKey); }
function contaWhatsappBrCode(valor){
  const st = state.settings || {};
  return pixBrCode({ chave:st.pixKey, nome:st.pixNome, cidade:st.pixCidade, valor });
}
// QR do Pix em PNG (sem o prefixo data:), pela biblioteca QRCode que o app já carrega.
function contaWhatsappQrPng(brcode){
  if(!window.QRCode) return '';
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-9999px;top:0';
  document.body.appendChild(box);
  try {
    new QRCode(box, { text:brcode, width:320, height:320, colorDark:'#000000', colorLight:'#ffffff', correctLevel:QRCode.CorrectLevel.M });
    const c = box.querySelector('canvas');
    return c ? c.toDataURL('image/png').replace(/^data:image\/png;base64,/, '') : '';
  } catch(e){ return ''; }
  finally { box.remove(); }
}

// 07/12 (visual B das janelas de cobrança): faixa roxa clara com o cliente à esquerda e o valor grande à direita.
// Usada em Mandar conta/cobrança pelo WhatsApp, Cobrar por Pix e Cobrar todos (cobranca-fiado.js).
function cobFaixa(nome, sub, valorTxt){
  return `<div class="cob-faixa"><div class="cob-faixa-quem"><b>${h(nome)}</b>${sub ? `<span>${h(sub)}</span>` : ''}</div><div class="cob-faixa-valor">${h(valorTxt)}</div></div>`;
}
// 07/12 (dono: "não ficou igual à tela que você me mostrou"): título na faixa roxa e rodapé de ponta a ponta, como na maquete B.
function cobModal(){ const md = document.querySelector('#modalRoot .modal'); if(md) md.classList.add('cob-modal'); }
// Janela comum (25/11): a conta da comanda (abrirMandarConta) e a cobrança do fiado (abrirMandarCobranca) usam a
// mesma janela e o mesmo envio (enviar_conta). envio = { tipo, m, valorFn, textoFn(comPix), dadosFn, legendaFn(comPix), nota, botao, podeEnviar, aoEnviar(jid, valor), semPro }.
async function contaWaAbrirJanela(titulo, envio){
  if(typeof toggleComandaOrderOptions==='function') toggleComandaOrderOptions(false);
  openModal(titulo, `<div id="contaWaBox" class="conta-wa" aria-live="polite"><p class="sub">Procurando o WhatsApp do cliente…</p></div>`);
  cobModal();
  const m = envio.m;
  const plano = typeof waPlano==='function' ? await waPlano() : { pro:false };
  const box = document.getElementById('contaWaBox'); if(!box) return false;
  if(plano.pro===false){
    if(envio.semPro){ closeModal(); envio.semPro(); return false; }
    box.innerHTML = `<p><b>Mandar pelo WhatsApp do Commandah faz parte do plano Pro.</b></p><p class="sub">Para ligar, fale com a equipe do Commandah.</p><div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Fechar</button></div>`;
    return false;
  }
  const destino = await contaWhatsappDestino(m);
  if(!document.getElementById('contaWaBox')) return false;
  if(!destino){
    box.innerHTML = `<p class="wa-erro" role="alert">O cadastro de ${h(m.name)} não tem um telefone que dê para usar.</p><p class="sub">Coloque o celular com DDD no cadastro do cliente, ou ligue uma conversa a ele na tela WhatsApp.</p><div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Fechar</button></div>`;
    return false;
  }
  // 07/12 (dono): na cobrança do fiado, com Pix do Mercado Pago ativo, o Pix que vai é o dele (baixa automática);
  // a chave fixa de Ajustes do Cupom só entra quando não há Mercado Pago.
  const mp = !!envio.linkMp && typeof recebimentosAtivo==='function' && !!recebimentosAtivo('pix');
  const valor = envio.valorFn(), falta = mp ? (valor > TOLERANCIA_CENTAVO ? '' : 'Sem valor a pagar.') : contaWhatsappPixFalta(valor);
  contaWaAtual = { ...envio, jid:destino.jid, tel:destino.tel, comPix:!falta, mp };
  const para = destino.jid.endsWith('@lid') ? 'a conversa do cliente no WhatsApp' : waFormatarNumero(destino.tel || destino.jid.split('@')[0]);
  // t-wameta (revisão final I7): no motor Meta, janela fechada, a conta só sai como mensagem pronta com o Pix copia e cola (ou o
  // link do Mercado Pago, que vira a cobrança por link). Sem nenhum dos dois o botão fica desligado, com a frase do motivo.
  const janelaMeta = typeof waMotorMeta==='function' && waMotorMeta() && typeof waJanela==='function' ? waJanela({ ultima_entrada_em:destino.entrada || null }) : null;
  const semPixMeta = !!(janelaMeta && !janelaMeta.aberta && falta && !mp);
  contaWaAtual.semPixMeta = semPixMeta;
  // 07/12 (dono escolheu o visual B): faixa com cliente e valor no alto, Pix numa caixa de marcar, prévia e rodapé padrão.
  box.innerHTML = `${cobFaixa(m.name, (m.code ? 'cota ' + m.code + ' · ' : '') + 'para ' + para, fmt(valor))}
    <label class="conta-wa-pix"><input type="checkbox" id="contaWaPix" ${falta ? 'disabled' : 'checked'} onchange="if(contaWaAtual){contaWaAtual.comPix=this.checked;contaWaPrevia()}"> <span>Mandar junto o Pix${mp ? ' do Mercado Pago <span class="cob-st is-ok">baixa automática</span>' : ' (copia e cola e QR)'}</span></label>
    ${falta ? `<p class="sub conta-wa-falta">${h(falta)}</p>` : ''}
    ${semPixMeta ? `<p class="wa-erro" role="alert">Janela de 24 h fechada: sem o Pix copia e cola a conta não sai pela API oficial. Configure a chave Pix ou espere o cliente escrever.</p>` : ''}
    <div class="conta-wa-previa" id="contaWaPrevia"></div>
    ${typeof waPagoNota==='function' ? waPagoNota(destino.jid, destino.entrada) : ''}
    ${mp ? '' : `<p class="sub">${h(envio.nota)}</p>`}
    <p class="wa-erro" id="contaWaErro" role="alert"></p>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" onclick="closeModal()">Cancelar</button><button type="button" class="consumer-save" id="contaWaEnviar" onclick="mandarConta()"${semPixMeta ? ' disabled' : ''}>${h(envio.botao)}</button></div>`;
  contaWaPrevia();
  return true;
}
async function abrirMandarConta(saleId){
  const s = (state.sales||[]).find(x=>x.id===saleId);
  if(!contaWhatsappPode(s)){ toast('Esta comanda não pode receber a conta pelo WhatsApp.', 'erro'); return; }
  const venda = ()=>(state.sales||[]).find(x=>x.id===saleId);
  await contaWaAbrirJanela('Mandar conta pelo WhatsApp', {
    tipo:'conta', modelo:'conta_comanda', m:contaWhatsappMembro(s), botao:'Mandar conta pelo WhatsApp', // t-wameta: modelo se a janela fechou
    nota:'A comanda fica aberta como "Conta enviada · aguardando Pix". Quando o comprovante chegar, confira e dê baixa como sempre.',
    valorFn:()=>{ const v = venda(); return v ? contaWhatsappTotais(v).total : 0; },
    textoFn:comPix=>{ const v = venda(); return v ? contaWhatsappTexto(v, comPix) : ''; },
    dadosFn:()=>{ const v = venda(); return v ? contaImagemDadosComanda(v) : null; },
    legendaFn:comPix=>{ const v = venda(); return v ? contaImagemLegendaComanda(v, comPix) : ''; },
    podeEnviar:()=>{ const v = venda(); return v && v.status==='open' ? '' : 'Esta comanda não está mais aberta.'; },
    aoEnviar:(jid, valor)=>{
      const v = venda(); if(!v) return;
      v.contaEnviada = { em:new Date().toISOString(), por:(currentUser && currentUser.name) || '', valor, jid };
      save('sales');
      logAction('Conta mandada pelo WhatsApp — comanda #' + (v.orderNumber||'') + ' (' + fmt(valor) + ')');
      toast('Conta enviada pelo WhatsApp.');
    }
  });
}
// 25/11 (pedido do dono): o fiado também manda pelo WhatsApp do Commandah, sem abrir o WhatsApp Web.
// Texto com a hora do fechamento, o consumo de hoje e o total em aberto (a pendência inteira vai no Pix,
// decisão do desenho de 25/11).
// semItens (02/12): legenda da imagem, que já traz os itens.
// mp (07/12): true = Pix do Mercado Pago no QR/copia e cola (baixa automática; sem chave fixa nem link);
// 'texto' = mensagem só de texto (Cobrar por Pix pelo wa.me e Cobrar todos pela fila): o copia e cola vem logo abaixo.
function cobrancaWhatsappTexto(m, comPix, semItens, linkMp, mp){
  const max = mp==='texto' ? 300 : 1500; // a fila do Cobrar todos leva até 1000 letras com o copia e cola
  const clube = (state.settings && state.settings.clubName) || 'a lanchonete';
  const nome = contaWhatsappPrimeiroNome(m.name);
  const hoje = typeof todaysSalesForMember==='function' ? todaysSalesForMember(m.id) : [];
  const fechada = hoje.filter(s=>s.status==='closed' && s.closedAt).sort((a,b)=>String(b.closedAt).localeCompare(String(a.closedAt)))[0];
  const quando = fechada ? new Date(fechada.closedAt).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }).replace(',', ' às') : '';
  const linhas = [`Olá${nome ? ', ' + nome : ''}! Aqui é ${clube}.`];
  linhas.push(quando ? `Sua comanda foi fechada no fiado em ${quando}.` : 'Você tem uma conta em aberto conosco.');
  if(!semItens){
    const itens = contaWhatsappLinhasDe(contaWhatsappGrupos(hoje.filter(s=>!s.canceled)));
    if(itens.length) linhas.push('Consumo de hoje:', ...contaWhatsappCortar(itens, max));
    const ant = contaWhatsappAnteriorLinhas(contaFiadoAnterior(m).ant, max);
    if(ant.length) linhas.push('Conta anterior:', ...ant);
  }
  linhas.push(`*Total em aberto: ${fmt(Math.max(0, Number(m.debt)||0))}*`);
  if(mp==='texto'){ linhas.push('Pix copia e cola do Mercado Pago (a baixa é automática):'); return linhas.join('\n'); }
  if(mp){ linhas.push(semItens ? 'Para pagar pelo Pix do Mercado Pago, leia o QR da imagem ou copie o código da próxima mensagem. A baixa é automática.' : 'Para pagar pelo Pix do Mercado Pago, copie o código da próxima mensagem ou leia o QR. A baixa é automática.', 'Assim que o pagamento for feito, o consumo é liberado normalmente.'); return linhas.join('\n'); }
  if(linkMp) linhas.push('Pague pelo Mercado Pago (Pix), a baixa é automática:', linkMp); // 05/12 (dono)
  if(comPix) linhas.push(semItens ? CONTA_IMG_PIX_FRASE : 'Para pagar pelo Pix, copie o código da próxima mensagem ou leia o QR.', 'Chave Pix: ' + contaWhatsappChavePix());
  else if(String((state.settings||{}).pixKey||'').trim()) linhas.push('Chave Pix para pagamento: ' + String(state.settings.pixKey).trim());
  linhas.push('Assim que o pagamento for feito, o consumo é liberado normalmente.');
  return linhas.join('\n');
}
// 07/12: texto, legenda e imagem da cobrança com o Pix já escolhido (px = { brcode, qr, mp, link }).
async function cobrancaConteudo(m, px){
  const brcode = px.brcode || '', mp = !!(px.mp && brcode), link = mp ? '' : (px.link || '');
  let legenda = cobrancaWhatsappTexto(m, !!brcode, true, link, mp);
  const texto = cobrancaWhatsappTexto(m, !!brcode, false, link, mp);
  const imagem = await contaImagemPng(contaImagemDadosFiado(m), brcode);
  if(!imagem) legenda = '';
  return { texto, legenda, imagem, brcode, qr:brcode ? (px.qr || contaWhatsappQrPng(brcode)) : '', rodape:CONTA_WA_RODAPE };
}
// Pix da cobrança do fiado: o do Mercado Pago quando ativo (baixa automática); senão a chave fixa de Ajustes do Cupom.
async function cobrancaPixDoFiado(m, valor){
  const px = typeof cobFiadoPixMp==='function' ? await cobFiadoPixMp(m) : { copia:'', link:'' };
  if(px.copia){ try { return { brcode:px.copia, qr:contaWhatsappQrPng(px.copia), mp:true, link:'' }; } catch(e){ /* sem QR: segue com a chave fixa */ } }
  let brcode = '', qr = '';
  if(!contaWhatsappPixFalta(valor)){ try { brcode = contaWhatsappBrCode(valor); qr = contaWhatsappQrPng(brcode); } catch(e){ brcode = ''; qr = ''; } }
  return { brcode, qr, mp:false, link:px.link || '' };
}
function cobrancaWhatsappPode(m){ return !!m && hasPerm('whatsapp') && !memberIsColaborador(m) && Number(m.debt) > TOLERANCIA_CENTAVO; }
async function abrirMandarCobranca(memberId, semPro){
  const m0 = (state.members||[]).find(x=>x.id===memberId); if(!m0) return;
  const membro = ()=>(state.members||[]).find(x=>x.id===memberId) || m0;
  await contaWaAbrirJanela('Mandar cobrança pelo WhatsApp', {
    tipo:'cobranca', modelo:'cobranca_fiado', m:m0, botao:'Mandar cobrança pelo WhatsApp', semPro, // t-wameta: modelo se a janela fechou
    nota:'Quando o comprovante chegar, confira e dê baixa no fiado como sempre. O pagamento libera o consumo.',
    valorFn:()=>Math.max(0, Number(membro().debt)||0),
    linkMp:true, // 05/12: mandarConta gera o link do Mercado Pago na hora de enviar
    textoFn:(comPix, link, mp)=>cobrancaWhatsappTexto(membro(), comPix, false, link, mp),
    dadosFn:()=>contaImagemDadosFiado(membro()),
    legendaFn:(comPix, link, mp)=>cobrancaWhatsappTexto(membro(), comPix, true, link, mp),
    podeEnviar:()=>Number(membro().debt) > TOLERANCIA_CENTAVO ? '' : 'Este cliente não tem mais conta em aberto.',
    aoEnviar:(jid, valor)=>{ logAction('Cobrança do fiado mandada pelo WhatsApp do Commandah para ' + membro().name + ' (' + fmt(valor) + ')'); toast('Cobrança enviada pelo WhatsApp.'); }
  });
}
async function contaWaPrevia(){
  const el = document.getElementById('contaWaPrevia'); if(!el || !contaWaAtual) return;
  const atual = contaWaAtual, comPix = atual.comPix;
  let brcode = '';
  if(atual.comPix && !atual.mp){ try { brcode = contaWhatsappBrCode(atual.valorFn()); } catch(e){ /* o erro aparece ao mandar */ } }
  const dados = atual.dadosFn(), img = dados ? await contaImagemPng(dados, brcode) : '';
  if(contaWaAtual !== atual || !el.isConnected || atual.comPix !== comPix) return; // a janela fechou ou o Pix foi desmarcado no meio
  // *texto* é negrito no WhatsApp: a prévia mostra como o cliente vê.
  const linkPrevia = atual.linkMp && typeof recebimentosAtivo==='function' && recebimentosAtivo('pix') ? '[link do Mercado Pago, gerado ao mandar]' : ''; // 05/12
  const corpo = atual.mp && atual.comPix ? (img ? atual.legendaFn(true, '', true) : atual.textoFn(true, '', true)) + '\n\n[Pix copia e cola do Mercado Pago, gerado ao mandar]' + (img ? '' : '\n[QR do Pix]') : img ? atual.legendaFn(!!brcode, linkPrevia) + (brcode ? '\n\n' + brcode : '') : atual.textoFn(atual.comPix, linkPrevia) + (atual.comPix ? '\n\n[Pix copia e cola]\n[QR do Pix]' : '');
  const txt = corpo + '\n\n' + CONTA_WA_RODAPE;
  el.innerHTML = (img ? `<img class="conta-wa-img" alt="${h('Comanda que o cliente recebe: ' + dados.titulo + ', total ' + dados.total)}" src="data:image/png;base64,${img}">` : '') + h(txt).replace(/\*([^*\n]+)\*/g, '<b>$1</b>');
}
async function mandarConta(){
  if(contaWaEnviando || !contaWaAtual) return;
  const atual = contaWaAtual;
  const btn = document.getElementById('contaWaEnviar'), err = document.getElementById('contaWaErro');
  const motivo = atual.podeEnviar ? atual.podeEnviar() : '';
  if(motivo){ if(err) err.textContent = motivo; return; }
  if(atual.semPixMeta) return; // revisão final I7: botão desligado (janela fechada sem Pix nem link)
  const valor = atual.valorFn();
  let brcode = '', qr = '';
  if(atual.comPix && !atual.mp){
    try { brcode = contaWhatsappBrCode(valor); } catch(e){ if(err) err.textContent = e.message; return; }
    qr = contaWhatsappQrPng(brcode);
  }
  contaWaEnviando = true;
  if(btn){ btn.disabled = true; btn.textContent = 'Mandando…'; }
  if(err) err.textContent = '';
  let r;
  try {
    // Textos e dados tirados junto com o valor, antes de esperar a imagem.
    const membroAtual = atual.m && ((state.members||[]).find(x=>x.id===atual.m.id) || atual.m);
    let link = '', mp = false;
    if(atual.linkMp && typeof cobFiadoPixMp==='function'){
      // 07/12: com Pix do Mercado Pago, o QR e o copia e cola são dele (cada cobrança tem o seu; pago, a baixa é sozinha).
      const px = await cobFiadoPixMp(membroAtual);
      if(atual.comPix && px.copia){ brcode = px.copia; qr = contaWhatsappQrPng(brcode); mp = true; }
      else if(atual.mp && atual.comPix){ if(err) err.textContent = px.erro || 'O Mercado Pago não gerou o Pix agora. Tente de novo em instantes.'; if(btn){ btn.disabled = false; btn.textContent = atual.botao; } return; }
      else link = px.link || '';
    }
    const texto = atual.textoFn(!!brcode, link, mp), legenda = atual.legendaFn(!!brcode, link, mp), dados = atual.dadosFn();
    const imagem = dados ? await contaImagemPng(dados, brcode) : '';
    r = await waInvocar({ action:'enviar_conta', jid:atual.jid, texto, brcode, qr_png:qr, rodape:CONTA_WA_RODAPE, valor, imagem_png:imagem, legenda:imagem ? legenda : '', member_id:atual.m ? atual.m.id : undefined,
      // revisão final I7: o link do Mercado Pago vai junto; sem Pix copia e cola a função manda a cobrança por link.
      ...(typeof waModeloCorpo==='function' ? waModeloCorpo(atual.modelo, { nome:waNomeModelo(membroAtual), ...(link ? { link } : {}) }) : {}) });
  } finally { contaWaEnviando = false; }
  if(!r || !r.ok){
    if(btn){ btn.disabled = false; btn.textContent = atual.botao; }
    const parte = r && r.enviadas ? ` Parte já foi (${r.enviadas} ${r.enviadas>1?'mensagens':'mensagem'}): confira na tela WhatsApp antes de mandar de novo.` : '';
    if(err) err.textContent = ((r && r.erro) || 'Não foi possível falar com o WhatsApp agora.') + parte;
    return;
  }
  // Revisão final: a conversa criada pelo envio fica ligada ao cliente (a ligação automática não liga quando
  // dois cadastros têm o mesmo telefone), para o painel e o filtro "Conta enviada" acharem.
  const jidEnviado = r.jid || atual.jid; // 03/12: a função devolve o jid registrado no WhatsApp (celular sem o 9)
  if(atual.m) supabaseClient.rpc('whatsapp_vincular_cliente', { p_jid:jidEnviado, p_member_id:atual.m.id }).then(()=>{}, ()=>{});
  atual.aoEnviar(jidEnviado, valor);
  if(r.na_fila) toast(waFilaTexto(r.espera_s)); // reforço 06/12: passou do ritmo, sai sozinha na vez
  contaWaAtual = null;
  closeModal();
  renderAll();
}
function contaEnviadaSelo(s){
  if(!s || !s.contaEnviada) return '';
  const c = s.contaEnviada;
  const quando = c.em ? new Date(c.em).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) : '';
  // Revisão final: a comanda mudou depois do envio (item novo, parcial): o Pix que o cliente tem é de outro valor.
  let atual = null; try { atual = contaWhatsappTotais(s).total; } catch(e){ /* sem total: mostra o selo normal */ }
  if(atual!==null && Number(c.valor) > 0 && Math.abs(atual - Number(c.valor)) > TOLERANCIA_CENTAVO)
    return `<span class="tag tag-red conta-enviada-tag" title="${h('Mandada com ' + fmt(c.valor) + '; agora a comanda está em ' + fmt(atual) + '. Mande a conta de novo.')}">Conta enviada · valor mudou</span>`;
  return `<span class="tag tag-amber conta-enviada-tag" title="${h('Mandada' + (quando ? ' em ' + quando : '') + (c.por ? ' por ' + c.por : '') + (c.valor ? ' · ' + fmt(c.valor) : ''))}">Conta enviada · aguardando Pix</span>`;
}
