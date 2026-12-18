/* ============ WHATSAPP OFICIAL: ASSISTENTE "CONECTAR COM O FACEBOOK" (t-waconectar, 15/12/2026) ============
   Visual B, escolhido pelo dono: assistente em tela cheia, trilha "Antes de começar › Entrar no Facebook › Confirmar no
   celular › Pronto", um cartão central por passo. Molde de estrutura: sistema/primeiro-acesso.js (camada fixa + um passo por vez).
   O navegador abre o Cadastro Incorporado da Meta (SDK do Facebook), recebe o `code` e os ids do número e entrega tudo à função
   "whatsapp" (ação meta_conectar, só dono/administrador). O resto (token, webhooks, contatos, histórico, modelos) é feito lá, em
   etapas repetíveis. Desenho: docs/superpowers/specs/2026-12-15-whatsapp-conectar-design.md. */
const WAC_PASSOS = ['Antes de começar', 'Entrar no Facebook', 'Confirmar no celular', 'Pronto'];
// Nome do passo que falhou, em frase de quem opera (a função devolve o id interno).
const WAC_PASSO_FALHOU = { token:'entrar com o Facebook', numero:'ler o número', webhooks:'ligar os avisos de mensagem', contatos:'trazer os contatos',
  historico:'pedir as conversas antigas', modelos:'criar as mensagens prontas', gravar:'gravar a conexão', evolution:'desligar o WhatsApp antigo', dados:'receber os dados da Meta' };
const WAC_CARTAO_URL = 'https://business.facebook.com/billing_hub/payment_settings';
const WAC_ESPERA_IDS_MS = 20000;   // com o code na mão, quanto esperar a mensagem com os ids do número
let wacPasso = 1, wacSituacao = null, wacFalha = null, wacOcupado = false;
let wacDados = { code:'', waba_id:'', phone_number_id:'' };
let wacEsperando = false, wacTimerIds = null, wacSdkPromessa = null, wacSdkPronto = false, wacAppAtual = null;

function wacCamada(){
  let el = document.getElementById('wacCamada');
  if(el) return el;
  el = document.createElement('div');
  el.id = 'wacCamada';
  el.className = 'wac-camada';
  el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-labelledby','wacTitulo');
  el.innerHTML = `<header class="wac-topo"><b class="wac-marca">Conectar o WhatsApp oficial</b><button type="button" class="wac-sair" onclick="wacSair()">Sair do assistente</button></header>
    <nav class="wac-trilha-caixa" aria-label="Passos"><ol class="wac-trilha" id="wacTrilha"></ol></nav>
    <main class="wac-corpo"><section class="wac-cartao" id="wacCartao"></section></main>`;
  document.body.appendChild(el);
  return el;
}

// Entrada: botão "Conectar WhatsApp oficial" de Configurar WhatsApp. Só administrador (a função também confere).
function abrirConectarWhatsApp(){
  if(!waPodeConectar){ toast('Só o administrador conecta o WhatsApp.'); return; }
  const app = waAppConfig || (waProCache && waProCache.meta ? waProCache.meta.meta_app : null);
  wacAppAtual = app && app.app_id && app.config_id ? app : null;
  if(!wacAppAtual){ toast('A conexão com o Facebook ainda não está liberada para este sistema.'); return; }
  if(typeof closeModal==='function') closeModal();
  wacSituacao = null; wacFalha = null; wacOcupado = false; wacEsperando = false;
  wacDados = { code:'', waba_id:'', phone_number_id:'' };
  wacCamada();
  wacMostrar(1);
  wacCarregarSdk().catch(()=>{ /* o erro aparece no passo 2, se a pessoa chegar lá */ });
}

function wacSair(){
  wacEsperando = false; clearTimeout(wacTimerIds); wacTimerIds = null;
  const el = document.getElementById('wacCamada'); if(el) el.remove();
}

function wacTrilhaHtml(passo){
  return WAC_PASSOS.map((nome, i)=>{
    const n = i+1, estado = n<passo ? 'is-feito' : n===passo ? 'is-atual' : 'is-prox';
    return `<li class="wac-etapa ${estado}"${n===passo?' aria-current="step"':''}><span class="wac-bolinha">${n<passo ? ICN.check : n}</span><span class="wac-etapa-nome">${nome}</span></li>`;
  }).join('<li class="wac-liga" aria-hidden="true"></li>');
}

const wacRodape = (voltar, texto)=>`<footer class="wac-rodape">${voltar?`<button type="button" class="wac-voltar" onclick="wacMostrar(${voltar})">‹ Voltar</button>`:'<span></span>'}${texto?`<span class="wac-ajuda-txt">${texto}</span>`:''}</footer>`;
const wacIcone = svg=>`<div class="wac-icone" aria-hidden="true">${svg}</div>`;

function wacMostrar(passo){
  wacPasso = passo;
  const cartao = document.getElementById('wacCartao'), trilha = document.getElementById('wacTrilha');
  if(!cartao || !trilha) return;
  trilha.innerHTML = wacTrilhaHtml(passo);
  if(passo===1){
    cartao.innerHTML = `${wacIcone(ICN.phone)}<h1 id="wacTitulo" tabindex="-1">Antes de começar, confira três coisas</h1>
      <ul class="wac-lista">
        <li><span class="wac-lista-ic" aria-hidden="true">${ICN.check}</span><span>O <b>WhatsApp Business</b> do celular da casa, na versão 2.24.17 ou mais nova. No WhatsApp comum não funciona.</span></li>
        <li><span class="wac-lista-ic" aria-hidden="true">${ICN.check}</span><span>O <b>celular na mão</b>, com internet, para confirmar a ligação.</span></li>
        <li><span class="wac-lista-ic" aria-hidden="true">${ICN.check}</span><span>O <b>Facebook de quem administra a casa</b>, com e-mail e senha.</span></li>
      </ul>
      <p class="wac-aviso" role="note">Ao conectar, o WhatsApp deste sistema que usa o QR é desligado.</p>
      <button type="button" class="wac-botao" id="wacComecar" onclick="wacMostrar(2)">Começar</button>
      <footer class="wac-rodape"><span></span><a class="wac-link" href="ajuda/?a=whatsapp-conectar-facebook" target="_blank" rel="noopener">Meu número está no WhatsApp comum</a></footer>`;
  } else if(passo===2){
    cartao.innerHTML = `${wacIcone(ICN.user)}<h1 id="wacTitulo" tabindex="-1">Entre com o Facebook de quem administra a casa</h1>
      <p class="wac-texto">Vai abrir uma janela da Meta. Nela você escolhe a empresa (ou cria uma, só com o nome) e o número do WhatsApp Business da casa. O Commandah não vê a sua senha.</p>
      <p class="wac-erro" id="wacErro2" role="alert" hidden></p>
      <button type="button" class="wac-botao" id="wacAbrir" onclick="wacAbrirMeta()">Abrir a janela da Meta</button>
      ${wacRodape(1, 'A janela não abriu? Libere janelas deste site no navegador.')}`;
  } else if(passo===3){
    wacDesenharPasso3();
  } else {
    wacDesenharPasso4();
  }
  const t = document.getElementById('wacTitulo'); if(t) t.focus();
}

// ---------- SDK do Facebook (Cadastro Incorporado) ----------
// Carrega uma vez. FB.login precisa rodar dentro do toque do botão (senão o navegador bloqueia a janela): por isso o SDK
// é pedido já ao abrir o assistente e o clique usa o que já está pronto.
function wacCarregarSdk(){
  if(wacSdkPromessa) return wacSdkPromessa;
  const app = wacAppAtual || waAppConfig || {};
  wacSdkPromessa = new Promise((resolve, reject)=>{
    const iniciar = ()=>{
      try { window.FB.init({ appId:app.app_id, version:'v23.0', xfbml:false }); wacSdkPronto = true; resolve(); }
      catch(e){ reject(e); }
    };
    if(window.FB){ iniciar(); return; }
    window.fbAsyncInit = iniciar;
    const s = document.createElement('script');
    s.async = true; s.defer = true; s.crossOrigin = 'anonymous';
    s.src = 'https://connect.facebook.net/pt_BR/sdk.js';
    s.onerror = ()=>reject(new Error('sdk'));
    document.head.appendChild(s);
  }).catch(e=>{ wacSdkPromessa = null; wacSdkPronto = false; throw e; });
  return wacSdkPromessa;
}

function wacErroPasso2(txt){
  const p = document.getElementById('wacErro2'); if(!p) return;
  p.textContent = txt || ''; p.hidden = !txt;
}

async function wacAbrirMeta(){
  if(wacOcupado) return;
  wacErroPasso2('');
  if(wacSdkPronto){ wacLogin(); return; }
  try { await wacCarregarSdk(); }
  catch(e){ wacErroPasso2('Não deu para carregar o Facebook. Confira a internet e se algum bloqueador de conteúdo está ligado, e tente de novo.'); return; }
  wacLogin();
}

function wacLogin(){
  wacDados = { code:'', waba_id:'', phone_number_id:'' };
  wacFalha = null; wacEsperando = true;
  const app = wacAppAtual || {};
  wacMostrar(3);
  window.FB.login(resp=>wacAoVoltarDaMeta(resp), {
    config_id: app.config_id, response_type:'code', override_default_response_type:true,
    extras:{ setup:{}, featureType:'whatsapp_business_app_onboarding', sessionInfoVersion:'3' },
  });
}

function wacOrigemFacebook(origin){
  try { const host = new URL(origin).hostname; return host==='facebook.com' || host.endsWith('.facebook.com'); } catch(e){ return false; }
}

// Mensagem da janela da Meta com os ids do número. Só vale a que vem de um endereço facebook.com.
window.addEventListener('message', ev=>{
  if(!wacEsperando || !wacOrigemFacebook(ev.origin)) return;
  let d = ev.data;
  if(typeof d==='string'){ try { d = JSON.parse(d); } catch(e){ return; } }
  if(!d || d.type!=='WA_EMBEDDED_SIGNUP' || !/^FINISH/.test(String(d.event||''))) return;
  const x = d.data || {};
  // Coexistência (Meta): o evento traz só o waba_id; o phone_number_id, se vier, segue junto (a função acha o número pela conta).
  const waba = String(x.waba_id||'').trim(), phone = String(x.phone_number_id||'').trim();
  if(!waba) return;
  wacDados.waba_id = waba; wacDados.phone_number_id = phone;
  wacTentarConectar();
});

function wacAoVoltarDaMeta(resp){
  if(!wacEsperando) return;
  const code = resp && resp.authResponse && resp.authResponse.code;
  if(!code){
    // Janela fechada sem concluir: volta ao passo 2, sem erro.
    wacEsperando = false; clearTimeout(wacTimerIds); wacTimerIds = null;
    wacMostrar(2);
    return;
  }
  wacDados.code = String(code);
  wacTentarConectar();
  if(wacEsperando && !wacOcupado && !wacDados.waba_id){
    clearTimeout(wacTimerIds);
    wacTimerIds = setTimeout(()=>{
      if(!wacEsperando || wacOcupado || wacDados.waba_id) return;
      wacEsperando = false; wacFalha = { passo:'dados', erro:'A Meta não mandou o número escolhido.' }; wacMostrar(3);
    }, WAC_ESPERA_IDS_MS);
  }
}

function wacTentarConectar(){
  if(!wacEsperando || wacOcupado) return;
  if(!wacDados.code || !wacDados.waba_id) return;
  clearTimeout(wacTimerIds); wacTimerIds = null;
  wacEsperando = false;
  wacConectarAgora();
}

// ---------- Passo 3: espera e falha ----------
function wacDesenharPasso3(){
  const cartao = document.getElementById('wacCartao'); if(!cartao) return;
  if(wacFalha){
    const nome = WAC_PASSO_FALHOU[wacFalha.passo] || wacFalha.passo || 'conectar';
    cartao.innerHTML = `${wacIcone(ICN.alert)}<h1 id="wacTitulo" tabindex="-1">Confirme no WhatsApp Business do celular</h1>
      <div class="wac-falha" role="alert"><b>Não deu certo em: ${h(nome)}</b>${wacFalha.erro?`<span>${h(wacFalha.erro)}</span>`:''}</div>
      <button type="button" class="wac-botao" id="wacTentar" onclick="wacTentarDeNovo()">Tentar de novo</button>
      ${wacRodape(2, 'Se continuar, fale com a equipe do Commandah.')}`;
    return;
  }
  cartao.innerHTML = `${wacIcone(ICN.phone)}<h1 id="wacTitulo" tabindex="-1">Confirme no WhatsApp Business do celular</h1>
    <p class="wac-texto">Pegue o celular da casa. Quando o WhatsApp Business pedir, toque em confirmar. Deixe esta tela aberta: ela segue sozinha.</p>
    <p class="wac-espera" role="status" aria-live="polite"><span class="wac-roda" aria-hidden="true"></span><span id="wacEspera">${wacOcupado ? 'Conectando o número…' : 'Esperando a confirmação…'}</span></p>
    ${wacRodape(wacOcupado ? 0 : 2, 'A janela da Meta fechou sem querer? Volte e abra de novo.')}`;
}

function wacTentarDeNovo(){
  if(wacOcupado) return;
  // O code vale uma vez: se a falha foi no token (ou faltaram os dados), precisa de um code novo (passo 2).
  if(!wacFalha || wacFalha.passo==='token' || wacFalha.passo==='dados' || !wacDados.code){ wacFalha = null; wacMostrar(2); return; }
  wacFalha = null;
  wacConectarAgora();
}

async function wacInvocar(body){
  try {
    const r = await supabaseClient.functions.invoke('whatsapp', { body });
    if(r.error){
      let corpo = null; try { corpo = await r.error.context.json(); } catch(e){ /* sem corpo */ }
      return { ok:false, erro:(corpo && corpo.erro) || WA_FORA_DO_AR };
    }
    return r.data || { ok:false, erro:WA_FORA_DO_AR };
  } catch(e){ return { ok:false, erro:WA_FORA_DO_AR }; }
}

const wacConectarAgora = singleFlight('wacConectar', async ()=>{
  if(!document.getElementById('wacCamada')) return;
  wacOcupado = true; wacFalha = null;
  wacMostrar(3);
  const corpo = { action:'meta_conectar', code:wacDados.code, waba_id:wacDados.waba_id };
  if(wacDados.phone_number_id) corpo.phone_number_id = wacDados.phone_number_id;
  const r = await wacInvocar(corpo);
  wacOcupado = false;
  if(!document.getElementById('wacCamada')) return;
  if(r && r.ok && r.situacao){
    wacSituacao = r.situacao;
    waProCache = { uid:null, pro:null, conectado:null, meta:null };   // a próxima abertura do WhatsApp lê a situação nova
    if(typeof logAction==='function') logAction('WhatsApp: conectado pelo Facebook (API oficial)');
    wacMostrar(4);
    return;
  }
  // passo_falhou "token": o code já foi gasto, volta ao passo 2 por "Tentar de novo". Sem passo (erro de rede/permissão): repete igual.
  wacFalha = { passo:(r && r.passo_falhou) || 'gravar', erro:(r && r.erro) || WA_FORA_DO_AR };
  wacMostrar(3);
});

// ---------- Passo 4: Pronto ----------
function wacLinhaConversas(s){
  if(s.historico==='recusado') return 'Conversas antigas não compartilhadas';
  if(typeof s.historico==='number'){
    const n = Math.max(0, Math.min(100, Math.round(s.historico)));
    return `<span class="wac-barra-linha"><progress class="wac-barra" max="100" value="${n}" aria-label="Conversas chegando"></progress><b>${n}%</b></span>`;
  }
  if(s.historico==='falhou') return 'Não deu para pedir agora';
  return 'Pedidas ao celular: chegam aos poucos';
}
function wacLinhaModelos(m){
  m = m || {};
  const partes = [];
  if(m.aprovados) partes.push(`${m.aprovados} aprovada${m.aprovados===1?'':'s'}`);
  if(m.em_analise) partes.push(`${m.em_analise} em análise`);
  if(m.recusados) partes.push(`${m.recusados} recusada${m.recusados===1?'':'s'}`);
  return partes.length ? partes.join(' · ') : 'Ainda não enviadas';
}
function wacDesenharPasso4(){
  const cartao = document.getElementById('wacCartao'); if(!cartao) return;
  const s = wacSituacao || {};
  const contatos = { ok:'Chegaram ao Commandah', pedido:'Pedidos ao celular: chegam em instantes', falhou:'Não deu para trazer agora' }[s.contatos] || 'Pedidos ao celular';
  const linha = (rot, val)=>`<div class="wac-linha"><dt>${rot}</dt><dd>${val}</dd></div>`;
  const semCartao = s.cartao_ok!==true;
  cartao.innerHTML = `${wacIcone(ICN.check)}<h1 id="wacTitulo" tabindex="-1">Pronto! O WhatsApp oficial está conectado</h1>
    <dl class="wac-dados">
      ${linha('Número', s.numero ? h(waFormatarNumero(s.numero) || s.numero) : '—')}
      ${s.nome ? linha('Nome exibido', h(s.nome)) : ''}
      ${linha('Celular junto', s.celular_junto ? 'Sim, o WhatsApp Business do celular continua funcionando' : 'Não')}
      ${linha('Contatos', contatos)}
      ${linha('Conversas', wacLinhaConversas(s))}
      ${linha('Mensagens prontas', h(wacLinhaModelos(s.modelos)))}
      ${linha('Cartão na Meta', semCartao ? 'Ainda não cadastrado' : 'Cadastrado')}
    </dl>
    ${semCartao ? `<div class="wac-cartao-aviso" role="note"><b>Cadastre o cartão na Meta para mandar mensagens prontas</b><span>Sem o cartão, só saem respostas dentro das 24 horas depois que o cliente escreve.</span><a class="wac-link" href="${WAC_CARTAO_URL}" target="_blank" rel="noopener">Abrir o pagamento da Meta</a></div>` : ''}
    <button type="button" class="wac-botao" id="wacIr" onclick="wacIrParaWhatsapp()">Ir para o WhatsApp</button>`;
}

function wacIrParaWhatsapp(){
  wacSair();
  if(typeof openRibbonView==='function') openRibbonView('whatsapp', 'WhatsApp');
}
