/* ============ PRIMEIRO ACESSO: IMPLANTAÇÃO EM TELA CHEIA ============ */
// Auditoria 11/11, item 1 (design em docs/superpowers/specs/2026-11-11-primeiro-acesso-design.md).
// A implantação abre para o administrador da conta nova, antes de qualquer outra tela: sem ela o
// estabelecimento nasceria no modo clube e sem estação. As regras ficam em primeiro-acesso-regras.js.

// Só abre com a leitura inteira em dia: lista vazia por falha de leitura imitaria conta nova e a tela
// gravaria por cima do que existe (mesma proteção da semeadura em core/dados.js).
/* 05/12/2026 (assistente de implantação, aprovado pelo dono): 3 blocos — o negócio (obrigatório), como recebe e
   como fala com o cliente (os dois podem ser pulados). Nada grava antes do fim das perguntas: recarregar no meio
   recomeça do início sem duplicar mesas nem estações. O plano (state.plano) decide o que aparece.
   08/12/2026 (implantação, visual A escolhido pelo dono): vira um assistente em tela cheia igual ao pedido pelo QR
   da mesa (uma pergunta por tela, "‹ Voltar" no alto, "Próximo passo" embaixo, barra de progresso). Mesas com
   número digitável e botões − e +. Depois das perguntas, a MESMA tela segue com os primeiros passos, um por vez:
   o cartão que ficava por cima do Caixa saiu. Quem sai no meio volta pelo item "Implantação" do menu, e a tela
   reabre ao entrar até a implantação terminar. */
let paPasso = 'nome', paPulou = { recebe:false, cliente:false };
let paFase = 'perguntas';      // 'perguntas' (nada gravado ainda) ou 'passos' (primeiros passos, um por vez)
let paPassoAtual = '';         // id do primeiro passo mostrado na fase 'passos' ('' = tela final)
let paAvisosPendentes = false; // avisosAoEntrar() roda quando a pessoa sai da implantação

// Perguntas na ordem; "mesas" só aparece com Mesas marcado em "Como você atende?".
function paPerguntas(){
  const mesas = document.getElementById('paMesas');
  return ['nome','atende'].concat(mesas && mesas.checked ? ['mesas'] : [], ['preparo','recebe','cliente']);
}
function paMarcado(id){ const el = document.getElementById(id); return !!(el && el.checked); }
const paOpcao = (id, titulo, texto, marcado)=>`<label class="pa-op" for="${id}"><input type="checkbox" id="${id}"${marcado?' checked':''}><span class="pa-op-texto"><b>${titulo}</b>${texto?`<small>${texto}</small>`:''}</span></label>`;

function paCamada(){
  let el = document.getElementById('primeiroAcesso');
  if(el) return el;
  el = document.createElement('div');
  el.id = 'primeiroAcesso';
  el.className = 'pa-camada';
  el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-labelledby','paTitulo');
  el.innerHTML = `<header class="pa-topo">
      <button type="button" class="pa-voltar" id="paVoltar" onclick="paVoltar()">‹ Voltar</button>
      <b class="pa-marca">Implantação</b>
      <span class="pa-chip" id="paEtapa" aria-live="polite"></span>
      <button type="button" class="pa-sair" id="paSair" onclick="sairDaImplantacao()" hidden>Sair</button>
    </header>
    <progress class="pa-prog" id="paProg" max="1" value="0" aria-hidden="true"></progress>
    <main class="pa-corpo" id="paCorpo"></main>`;
  document.body.appendChild(el);
  return el;
}

function abrirPrimeiroAcessoSeNecessario(){
  if(!currentUser || currentUser.role!=='admin') return false;
  if((typeof falhasDeLeitura!=='undefined') && falhasDeLeitura.length) return false;
  if(!precisaPrimeiroAcesso(state)) return abrirImplantacaoAoEntrar();
  if(document.getElementById('primeiroAcesso')) return true;
  const s = state.settings || {}, op = opcoesDoPlano(state.plano);
  paFase = 'perguntas'; paPasso = 'nome'; paPulou = { recebe:false, cliente:false };
  const el = paCamada();
  const forma = (id, nome, marcado)=>paOpcao(id, nome, '', marcado);
  document.getElementById('paCorpo').innerHTML = `
    <section class="pa-tela" data-pa-passo="nome">
      <span class="pa-eti">BEM-VINDO</span>
      <h1 id="paTitulo">Qual o nome do seu negócio?</h1>
      <p class="sub">Responda uma pergunta por vez para o Commandah já vir do seu jeito. Dá para mudar depois em Configurações.</p>
      <div class="pa-campo"><label for="paNomeEst">Nome do estabelecimento</label><input id="paNomeEst" maxlength="60" autocomplete="organization" value="${h(s.clubName||'')}" placeholder="Ex.: Bar do Zé"></div>
      <button type="button" class="pa-prox" id="paComecar" onclick="paAvancar()">Próximo passo</button>
    </section>
    <section class="pa-tela" data-pa-passo="atende" hidden>
      <span class="pa-eti">ATENDIMENTO</span>
      <h1>Como você atende?</h1>
      <p class="sub">Marque tudo o que você tem.</p>
      <div class="pa-lista">
        ${op.socios?paOpcao('paSocios','Sócios com cota e dependentes','Fiado do sócio, cota na comanda, churrasqueira e quadra.'):''}
        ${paOpcao('paMesas','Mesas','Cria a lista de mesas para escolher na comanda.')}
        ${paOpcao('paBalcao','Balcão com ficha','A tela Ficha vira a entrada principal do caixa.')}
      </div>
      <button type="button" class="pa-prox" onclick="paAvancar()">Próximo passo</button>
    </section>
    <section class="pa-tela" data-pa-passo="mesas" hidden>
      <span class="pa-eti">MESAS</span>
      <label class="pa-num-rot" for="paQtdMesas">Quantas mesas você tem?</label>
      <input class="pa-num" id="paQtdMesas" type="number" inputmode="numeric" min="1" max="200" value="10">
      <h1>Quantas mesas você tem?</h1>
      <p class="sub">Digite o número ou use os botões. Vai de 1 a 200.</p>
      <div class="pa-duas"><button type="button" class="pa-op-bt" id="paMenos" onclick="paMudarMesas(-1)" aria-label="Uma mesa a menos">− 1</button><button type="button" class="pa-op-bt" id="paMais" onclick="paMudarMesas(1)" aria-label="Uma mesa a mais">+ 1</button></div>
      <button type="button" class="pa-prox" onclick="paAvancar()">Próximo passo</button>
      <button type="button" class="pa-link" onclick="paSemMesas()">Não tenho mesas</button>
    </section>
    <section class="pa-tela" data-pa-passo="preparo" hidden>
      <span class="pa-eti">PREPARO</span>
      <h1>Onde os pedidos são preparados?</h1>
      <p class="sub">Cada lugar vira uma estação, com a sua ficha na impressora.</p>
      <div class="pa-lista">
        ${paOpcao('paPrepCozinha','Cozinha','')}${paOpcao('paPrepBar','Bar','')}${paOpcao('paPrepChurrasqueira','Churrasqueira','')}
      </div>
      <button type="button" class="pa-prox" onclick="paAvancar()">Próximo passo</button>
    </section>
    <section class="pa-tela" data-pa-passo="recebe" hidden>
      <span class="pa-eti">PAGAMENTO</span>
      <h1>Como você recebe?</h1>
      <p class="sub">Formas que aparecem no caixa. Dá para mudar depois em Financeiro › Recebimentos.</p>
      <div class="pa-lista pa-lista-2">
        ${forma('paFDinheiro','Dinheiro',true)}${forma('paFPix','Pix',true)}${forma('paFDebito','Débito',true)}${forma('paFCredito','Crédito',true)}${forma('paFVale','Vale-refeição',false)}${op.fiado?forma('paFFiado','Fiado',true):''}
      </div>
      <div class="pa-lista">
        ${paOpcao('paTef','Maquininha integrada (TEF)','O valor vai direto para a maquininha, sem digitar.')}
        ${paOpcao('paNfce','Emitir nota fiscal (NFC-e)', op.avisoNfceAdicional?'NFC-e é adicional no plano Balcão (R$ 79/mês).':'Cupom fiscal ao fechar a venda.')}
      </div>
      <button type="button" class="pa-prox" onclick="paAvancar()">Próximo passo</button>
      <button type="button" class="pa-link" onclick="paPular('recebe')">Pular por enquanto</button>
    </section>
    <section class="pa-tela" data-pa-passo="cliente" hidden>
      <span class="pa-eti">CLIENTE</span>
      <h1>Como você fala com o cliente?</h1>
      <p class="sub">O que você quer usar. A conexão de cada um vira um passo logo a seguir.</p>
      <div class="pa-lista">
        ${paOpcao('paWhatsapp','WhatsApp','Avisos de pedido pronto e mensagens para o cliente.')}
        ${paOpcao('paCardapio','Cardápio digital','O cliente vê o cardápio e pede pelo QR na mesa.')}
        ${op.cobrancaFiado?paOpcao('paCobranca','Cobrança automática do fiado','Lembrete do fiado pelo WhatsApp, com link de pagamento.'):''}
      </div>
      <button type="button" class="pa-prox" id="paConcluir" onclick="salvarPrimeiroAcesso()">Próximo passo</button>
      <button type="button" class="pa-link" onclick="paPular('cliente')">Pular por enquanto</button>
    </section>`;
  const nome = document.getElementById('paNomeEst');
  nome.addEventListener('keydown', e=>{ if(e.key==='Enter') paAvancar(); });
  document.getElementById('paQtdMesas').addEventListener('keydown', e=>{ if(e.key==='Enter') paAvancar(); });
  paMostrar('nome');
  setTimeout(()=>{ const n=document.getElementById('paNomeEst'); if(n) n.focus(); },0);
  return el ? true : false;
}

// Barra, contador e "‹ Voltar" de acordo com a tela atual. O total junta as perguntas e os primeiros passos.
function paAtualizarTopo(){
  const et = document.getElementById('paEtapa'), prog = document.getElementById('paProg');
  const voltar = document.getElementById('paVoltar'), sair = document.getElementById('paSair');
  let n, total;
  if(paFase==='perguntas'){
    const lista = paPerguntas();
    n = lista.indexOf(paPasso)+1; total = lista.length + paPassosPrevistos().length;
    if(voltar) voltar.hidden = paPasso==='nome';
    if(sair) sair.hidden = true;
  } else {
    const passos = paPassosAgora(), perguntas = paPerguntasFeitas();
    const i = passos.findIndex(p=>p.id===paPassoAtual);
    total = perguntas + passos.length; n = i<0 ? total : perguntas + i + 1;
    if(voltar) voltar.hidden = i<=0 && paPassoAtual!=='';
    if(sair) sair.hidden = false;
  }
  if(et) et.textContent = 'Passo '+n+' de '+total;
  if(prog){ prog.max = total; prog.value = n; }
}

function paMostrar(passo){
  paPasso = passo;
  document.querySelectorAll('#primeiroAcesso [data-pa-passo]').forEach(sec=>{ sec.hidden = sec.dataset.paPasso!==passo; });
  paAtualizarTopo();
  const t = document.querySelector(`#primeiroAcesso [data-pa-passo="${passo}"] h1`); if(t){ t.setAttribute('tabindex','-1'); t.focus(); }
}

function paEscolhasDoNegocio(){
  return {
    nome: document.getElementById('paNomeEst').value,
    socios: paMarcado('paSocios'), mesas: paMarcado('paMesas'), qtdMesas: document.getElementById('paQtdMesas').value, balcao: paMarcado('paBalcao'),
    preparo: { cozinha: paMarcado('paPrepCozinha'), bar: paMarcado('paPrepBar'), churrasqueira: paMarcado('paPrepChurrasqueira') },
    em: new Date().toISOString(),
  };
}
function paRespostas(){
  return {
    formas:{ dinheiro:paMarcado('paFDinheiro'), pix:paMarcado('paFPix'), debito:paMarcado('paFDebito'), credito:paMarcado('paFCredito'), vale:paMarcado('paFVale'), fiado:paMarcado('paFFiado') },
    tef:paMarcado('paTef'), nfce:paMarcado('paNfce'), whatsapp:paMarcado('paWhatsapp'), cardapio:paMarcado('paCardapio'), cobrancaFiado:paMarcado('paCobranca'),
    pulouRecebe:paPulou.recebe, pulouCliente:paPulou.cliente, em:new Date().toISOString(),
  };
}

// Confere só a pergunta da tela (as regras de montarAtendimento/montarImplantacao, com as outras respostas
// trocadas por um valor válido para o erro de uma tela não aparecer na outra).
function paErroDaTela(passo){
  const e = paEscolhasDoNegocio(), atuais = { locais:[], estacoes:[] }, umLugar = { cozinha:true, bar:false, churrasqueira:false };
  if(passo==='nome') return montarAtendimento({ ...e, mesas:false, preparo:umLugar }, atuais, uid).error;
  if(passo==='mesas') return montarAtendimento({ ...e, preparo:umLugar }, atuais, uid).error;
  if(passo==='preparo') return montarAtendimento(e, atuais, uid).error;
  if(passo==='recebe') return montarImplantacao({ ...paRespostas(), pulouRecebe:false, pulouCliente:true }, state.plano).error;
  return '';
}
function paAvancar(){
  const erro = paErroDaTela(paPasso);
  if(erro){ toast(erro,'erro'); return; }
  if(paPasso==='recebe') paPulou.recebe = false;
  const lista = paPerguntas(), i = lista.indexOf(paPasso);
  if(i>-1 && i<lista.length-1) paMostrar(lista[i+1]);
}
function paVoltar(){
  if(paFase==='passos') return paPassoAnterior();
  const lista = paPerguntas(), i = lista.indexOf(paPasso);
  if(i>0) paMostrar(lista[i-1]);
}
// Mantido para quem ainda chama por número (1 = nome, 2 = recebe, 3 = cliente).
function paIrPara(n){ paMostrar(n===2 ? 'recebe' : n===3 ? 'cliente' : 'nome'); }
function paMudarMesas(d){
  const el = document.getElementById('paQtdMesas'); if(!el) return;
  const atual = parseInt(el.value,10);
  el.value = String(Math.min(200, Math.max(1, (isNaN(atual) ? 0 : atual) + d)));
}
function paSemMesas(){
  const m = document.getElementById('paMesas'); if(m) m.checked = false;
  paMostrar('preparo');
}
function paPular(bloco){
  paPulou[bloco] = true;
  if(bloco==='recebe'){ paMostrar('cliente'); return; }
  salvarPrimeiroAcesso();
}
// Desliga no caixa as formas desmarcadas (override em state.paymentMethods, como a tela de Formas faz).
function paDesligarFormas(methods){
  if(!methods.length) return false;
  const lista = (state.paymentMethods||[]).slice();
  methods.forEach(m=>{
    const i = lista.findIndex(x=>x && x.method===m);
    if(i>-1) lista[i] = { ...lista[i], naVenda:false };
    else { const base = (FORMAS_INICIAIS||[]).find(x=>x.method===m); if(base) lista.push({ ...base, naVenda:false }); }
  });
  state.paymentMethods = lista;
  return true;
}

const salvarPrimeiroAcesso = singleFlight('primeiro-acesso', async function(){
  const r = montarAtendimento(paEscolhasDoNegocio(), { locais: state.locais||[], estacoes: state.estacoes||[] }, uid);
  if(r.error){ toast(r.error, 'erro'); paMostrar(paErroDaTela('nome') ? 'nome' : paErroDaTela('mesas') ? 'mesas' : 'preparo'); return; }
  const imp = montarImplantacao(paRespostas(), state.plano);
  if(imp.error){ toast(imp.error, 'erro'); paMostrar('recebe'); return; }
  const antes = { settings: state.settings, locais: state.locais, estacoes: state.estacoes, paymentMethods: state.paymentMethods };
  state.settings = { ...(state.settings||{}), ...r.settings, implantacao: imp.implantacao };
  state.locais = r.locais; state.estacoes = r.estacoes;
  const mudouFormas = paDesligarFormas(imp.formasDesligadas);
  // Locais, estações e formas antes das configurações: settings.atendimento é o que diz "já respondeu".
  const ok = (await save('locais')) && (await save('estacoes')) && (!mudouFormas || await save('paymentMethods')) && (await save('settings'));
  if(!ok){
    Object.assign(state, antes);
    toast('Não foi possível salvar agora. Confira a internet e tente de novo.', 'erro');
    return;
  }
  paPerguntasRespondidas = paPerguntas().length;
  logAction('Primeiro acesso: atendimento configurado ('+(r.settings.operationMode==='clube'?'clube':'bar')+', plano '+planoEfetivo(state.plano)+')');
  if(typeof applyBranding==='function') applyBranding();
  buildNav();
  switchView(telaInicialDoAdmin(state.settings));
  // Conta nova: o histórico de mudanças do sistema não é novidade para quem acabou de chegar.
  if(typeof marcarNovidadesVistas==='function') marcarNovidadesVistas(novidadesDoUsuario().map(n=>n.id));
  paAvisosPendentes = true; // troca de PIN óbvio continua valendo: roda ao sair da implantação
  abrirImplantacao();
});

/* ---- Primeiros passos, um por vez, na mesma tela cheia ---- */
// 08/12/2026: antes era um cartão no topo de Comandas, Ficha e Caixa. Agora é a fase 'passos' da implantação.
let paPerguntasRespondidas = 0;
let emissorConferido = null; // null = ainda não perguntou nesta sessão; depois, true/false
let emissorPerguntando = false;
const PASSOS_MARCAVEIS = ['nfce','impressoras','tef','whatsapp','cardapio'];
const PASSOS_EXPLICA = {
  dados:'Endereço, cidade e logo aparecem no cupom, na nota e no cardápio.',
  colaboradores:'Cada pessoa entra com o próprio PIN: caixa, garçom e cozinha.',
  produtos:'Cadastre um por um ou importe a planilha com todos de uma vez.',
  nfce:'Coloque o token da Brasil NFe e a série para emitir o cupom fiscal.',
  impressoras:'Instale o agente de impressão no computador e pareie as impressoras.',
  tef:'Cadastre a maquininha integrada para o valor ir direto, sem digitar.',
  whatsapp:'Leia o QR com o celular da casa para mandar avisos aos clientes.',
  cardapio:'Imprima o QR de cada mesa para o cliente ver o cardápio e pedir.',
  socios:'Cadastre os sócios ou importe a planilha, com cota e dependentes.',
  venda:'Abra uma comanda, lance um produto e feche para ver tudo funcionando.',
};
function implantacaoPendente(){
  const s = (state && state.settings) || {};
  return !!(currentUser && currentUser.role==='admin' && s.atendimento && !(s.primeirosPassos && s.primeirosPassos.concluidoEm));
}
function conferirEmissorUmaVez(){
  if(emissorConferido!==null || emissorPerguntando) return;
  if(!isCloudMode() || typeof nfceCall!=='function'){ emissorConferido = false; return; }
  emissorPerguntando = true;
  nfceCall('emissor').then(r=>{ emissorConferido = !!(r && r.emissor && r.emissor.configurado); })
    .catch(()=>{ emissorConferido = false; })
    .finally(()=>{ emissorPerguntando = false; if(paFase==='passos' && document.getElementById('primeiroAcesso')) paMostrarPasso(paPassoAtual); });
}
function paPassosAgora(){ return passosPrimeirosPassos(state, { emissorConfigurado:emissorConferido===true }); }
// Depois de recarregar, conta pelas respostas gravadas (a pergunta das mesas só existe com Mesas marcado).
function paPerguntasFeitas(){ const a = (state.settings||{}).atendimento; return paPerguntasRespondidas || (a && a.mesas ? 6 : 5); }
// Durante as perguntas, os passos que as respostas de agora vão gerar (só para o contador).
function paPassosPrevistos(){
  const e = paEscolhasDoNegocio(), r = paRespostas();
  const st = { ...state, settings:{ ...(state.settings||{}), atendimento:{ socios:!!e.socios },
    implantacao:{ recebe:{ tef:r.tef, nfce:r.nfce }, cliente:{ whatsapp:r.whatsapp, cardapio:r.cardapio } } } };
  return passosPrimeirosPassos(st, {});
}

// Abre a implantação no primeiro passo que falta (menu "Implantação", Ajuda e o fim das perguntas).
function abrirImplantacao(){
  if(!implantacaoPendente()){ toast('A implantação já foi concluída.'); return false; }
  paFase = 'passos';
  conferirEmissorUmaVez();
  paCamada();
  const proximo = paPassosAgora().find(p=>!p.feito);
  paMostrarPasso(proximo ? proximo.id : '');
  return true;
}
// Ao entrar: conta com a implantação pela metade abre nela, não no Caixa (pedido do dono, 08/12).
// Quem escondeu o cartão antigo neste aparelho não é jogado na implantação ao entrar (continua no menu).
function abrirImplantacaoAoEntrar(){
  if(!implantacaoPendente()) return false;
  try{ if(localStorage.getItem('commandah:passos-escondidos:'+((typeof getTenantId==='function'&&getTenantId())||'local'))==='1') return false; }catch(e){}
  paAvisosPendentes = true;
  return abrirImplantacao();
}

function paMostrarPasso(id){
  paPassoAtual = id;
  const passos = paPassosAgora(), corpo = document.getElementById('paCorpo'); if(!corpo) return;
  const p = passos.find(x=>x.id===id);
  if(!p){
    const faltam = passos.filter(x=>!x.feito);
    corpo.innerHTML = `<section class="pa-tela" data-pa-passo="fim">
      <span class="pa-simb" aria-hidden="true">${ICN.check}</span>
      <h1 id="paTitulo">${faltam.length ? 'Quase pronto para vender' : 'Tudo pronto para vender'}</h1>
      <p class="sub">${faltam.length ? 'Ainda faltam '+faltam.length+(faltam.length===1?' passo. Toque nele para fazer agora ou termine e faça depois em Configurações.':' passos. Toque num deles para fazer agora ou termine e faça depois em Configurações.') : 'Todos os passos foram feitos. Bom trabalho!'}</p>
      ${faltam.length?`<div class="pa-lista">${faltam.map(x=>`<button type="button" class="pa-op pa-op-passo" data-pp-passo="${h(x.id)}" onclick="paMostrarPasso(${jsArg(x.id)})"><span class="pa-op-texto"><b>${h(x.titulo)}</b><small>${h(x.detalhe)}</small></span><span class="pa-falta">Falta</span></button>`).join('')}</div>`:''}
      <button type="button" class="pa-prox" id="paTerminar" onclick="concluirImplantacao()">Começar a vender</button>
    </section>`;
  } else {
    const marcavel = PASSOS_MARCAVEIS.includes(p.id);
    corpo.innerHTML = `<section class="pa-tela" data-pa-passo="${h(p.id)}" data-pp-passo="${h(p.id)}">
      <span class="pa-eti">PRIMEIROS PASSOS</span>
      ${p.feito?'<span class="pa-feito">Feito</span>':''}
      <h1 id="paTitulo">${h(p.titulo)}</h1>
      <p class="sub">${h(PASSOS_EXPLICA[p.id]||p.detalhe)}</p>
      ${p.feito
        ? `<button type="button" class="pa-prox" onclick="paProximoPasso()">Próximo passo</button>`
        : `<button type="button" class="pa-prox" data-pp-abrir="${h(p.id)}" onclick="paFazerAgora(${jsArg(p.id)})">Fazer agora</button>
           ${marcavel?`<button type="button" class="pa-op-bt pa-largo" data-pp-feito="${h(p.id)}" onclick="marcarPassoFeito(${jsArg(p.id)})">Já fiz</button>`:''}
           <button type="button" class="pa-link" data-pp-depois="${h(p.id)}" onclick="paProximoPasso()">Fazer depois</button>`}
    </section>`;
  }
  paAtualizarTopo();
  const t = corpo.querySelector('h1'); if(t){ t.setAttribute('tabindex','-1'); t.focus(); }
}
function paProximoPasso(){
  const passos = paPassosAgora(), i = passos.findIndex(p=>p.id===paPassoAtual);
  const depois = passos.slice(i+1).find(p=>!p.feito);
  paMostrarPasso(depois ? depois.id : '');
}
function paPassoAnterior(){
  const passos = paPassosAgora();
  if(paPassoAtual===''){ if(passos.length) paMostrarPasso(passos[passos.length-1].id); return; }
  const i = passos.findIndex(p=>p.id===paPassoAtual);
  if(i>0) paMostrarPasso(passos[i-1].id);
}
function paFazerAgora(id){
  sairDaImplantacao(true);
  abrirPassoPrimeirosPassos(id);
}
// Sai da tela cheia (o item "Implantação" do menu traz de volta).
function sairDaImplantacao(semTrocarTela){
  const camada = document.getElementById('primeiroAcesso'); if(camada) camada.remove();
  if(!semTrocarTela) switchView(telaInicialDoAdmin(state.settings));
  if(typeof renderRibbonTabs==='function') renderRibbonTabs();
  if(paAvisosPendentes){ paAvisosPendentes = false; avisosAoEntrar(); }
}
const concluirImplantacao = singleFlight('concluir-implantacao', async function(){
  const s = state.settings || {};
  const faltam = paPassosAgora().filter(p=>!p.feito).map(p=>p.id);
  state.settings = { ...s, primeirosPassos:{ ...(s.primeirosPassos||{}), concluidoEm:new Date().toISOString(), faltavam:faltam } };
  if(!await save('settings')){ state.settings = s; toast('Não foi possível salvar agora. Confira a internet e tente de novo.', 'erro'); return; }
  logAction('Implantação concluída'+(faltam.length?' (faltavam: '+faltam.join(', ')+')':''));
  sairDaImplantacao();
});
function abrirPassoPrimeirosPassos(id){
  if(id==='dados') return openSystemSettings();
  if(id==='colaboradores') return openRibbonView('usuarios','Colaboradores');
  if(id==='produtos') return openRibbonView('produtos','Produtos');
  if(id==='nfce') return openNfceSettings();
  if(id==='impressoras') return openRibbonView('impressoras','Impressoras');
  if(id==='tef') return openRibbonView('recebimentos','TEF');
  if(id==='whatsapp') return openRibbonView('whatsapp','WhatsApp');
  if(id==='cardapio') return openRibbonView('cardapio','Cardápio Digital');
  if(id==='socios') return openRibbonView('associados','Clientes');
  if(id==='venda') return switchView(telaInicialDoAdmin(state.settings));
}
// singleFlight: dois toques em "Já fiz" não pulam o passo seguinte.
const marcarPassoFeito = singleFlight('marcar-passo', async function(id){
  const s = state.settings || {};
  const pp = s.primeirosPassos || {};
  state.settings = { ...s, primeirosPassos: { ...pp, feitos: { ...(pp.feitos||{}), [id]:true } } };
  if(!await save('settings')){ state.settings = s; toast('Não foi possível salvar agora. Confira a internet e tente de novo.', 'erro'); return; }
  paProximoPasso();
});
// Botão da Ajuda: volta para a implantação enquanto ela não termina.
function reabrirPrimeirosPassos(){ abrirImplantacao(); }
function botaoPrimeirosPassosAjuda(){
  if(!implantacaoPendente()) return '';
  return `<button type="button" id="ajudaPrimeirosPassos" onclick="reabrirPrimeirosPassos()">Implantação</button>`;
}
