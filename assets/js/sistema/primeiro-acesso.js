/* ============ PRIMEIRO ACESSO: TELA E CARTÃO ============ */
// Auditoria 11/11, item 1 (design em docs/superpowers/specs/2026-11-11-primeiro-acesso-design.md).
// A tela "Como você atende?" abre uma vez só, para o administrador da conta nova, antes de qualquer outra:
// sem ela o estabelecimento nasceria no modo clube e sem estação. As regras ficam em primeiro-acesso-regras.js.

// Só abre com a leitura inteira em dia: lista vazia por falha de leitura imitaria conta nova e a tela
// gravaria por cima do que existe (mesma proteção da semeadura em core/dados.js).
/* 05/12/2026 (assistente de implantação, aprovado pelo dono): a tela virou 3 passos — 1. O negócio (a tela de
   antes, obrigatória), 2. Como recebe e 3. Como fala com o cliente (os dois podem ser pulados). Nada grava antes de
   "Concluir": recarregar no meio recomeça do passo 1 sem duplicar mesas nem estações. O plano (state.plano, do
   convite) decide o que aparece: sócios, fiado e cobrança automática só no Clube; no Balcão a nota é adicional. */
let paPasso = 1, paPulou = { recebe:false, cliente:false };
function abrirPrimeiroAcessoSeNecessario(){
  if(!currentUser || currentUser.role!=='admin') return false;
  if((typeof falhasDeLeitura!=='undefined') && falhasDeLeitura.length) return false;
  if(!precisaPrimeiroAcesso(state)) return false;
  if(document.getElementById('primeiroAcesso')) return true;
  const s = state.settings || {}, op = opcoesDoPlano(state.plano);
  paPasso = 1; paPulou = { recebe:false, cliente:false };
  const caixa = (id, titulo, texto, extra, marcado)=>`<label class="pa-opcao" for="${id}"><input type="checkbox" id="${id}"${marcado?' checked':''}><span class="pa-opcao-texto"><b>${titulo}</b><small>${texto}</small>${extra||''}</span></label>`;
  const forma = (id, nome, marcado)=>`<label for="${id}"><input type="checkbox" id="${id}"${marcado?' checked':''}> ${nome}</label>`;
  const el = document.createElement('div');
  el.id = 'primeiroAcesso';
  el.className = 'pa-camada';
  el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-labelledby','paTitulo');
  el.innerHTML = `<div class="pa-caixa">
    <p class="pa-etapa" id="paEtapa" aria-live="polite">Passo 1 de 3</p>
    <section data-pa-passo="1">
      <h1 id="paTitulo">Como você atende?</h1>
      <p class="sub">Responda uma vez para o Commandah já vir do seu jeito. Dá para mudar depois em Configurações.</p>
      <div class="field"><label for="paNomeEst">Nome do estabelecimento</label><input id="paNomeEst" maxlength="60" autocomplete="organization" value="${h(s.clubName||'')}" placeholder="Ex.: Bar do Zé"></div>
      <p class="pa-grupo">Marque tudo o que você tem.</p>
      ${op.socios?caixa('paSocios','Sócios com cota e dependentes','Fiado do sócio, cota na comanda, locais como churrasqueira e quadra.'):''}
      ${caixa('paMesas','Mesas','Cria a lista de mesas para escolher na comanda.', `<span class="pa-qtd"><label for="paQtdMesas">Quantas mesas?</label><input id="paQtdMesas" type="number" inputmode="numeric" min="1" max="200" disabled></span>`)}
      ${caixa('paBalcao','Balcão com ficha','A tela Ficha vira a entrada principal do caixa.')}
      <p class="pa-grupo">Onde os pedidos são preparados?</p>
      <div class="pa-preparo">
        <label for="paPrepCozinha"><input type="checkbox" id="paPrepCozinha"> Cozinha</label>
        <label for="paPrepBar"><input type="checkbox" id="paPrepBar"> Bar</label>
        <label for="paPrepChurrasqueira"><input type="checkbox" id="paPrepChurrasqueira"> Churrasqueira</label>
      </div>
      <button type="button" class="btn btn-primary btn-block" id="paComecar" onclick="paIrPara(2)">Continuar</button>
    </section>
    <section data-pa-passo="2" hidden>
      <h1>Como você recebe?</h1>
      <p class="sub">Formas de pagamento que aparecem no caixa. Dá para mudar depois em Financeiro › Recebimentos.</p>
      <div class="pa-preparo pa-formas">
        ${forma('paFDinheiro','Dinheiro',true)}${forma('paFPix','Pix',true)}${forma('paFDebito','Débito',true)}${forma('paFCredito','Crédito',true)}${forma('paFVale','Vale-refeição',false)}${op.fiado?forma('paFFiado','Fiado',true):''}
      </div>
      ${caixa('paTef','Maquininha integrada (TEF)','O valor vai direto para a maquininha, sem digitar. Usamos a ConnectTEF.')}
      ${caixa('paNfce','Emitir nota fiscal (NFC-e)', op.avisoNfceAdicional?'NFC-e é adicional no plano Balcão (R$ 79/mês).':'Cupom fiscal ao fechar a venda.')}
      <div class="pa-botoes"><button type="button" class="btn" onclick="paIrPara(1)">Voltar</button><button type="button" class="btn" onclick="paPular('recebe')">Pular</button><button type="button" class="btn btn-primary" onclick="paIrPara(3)">Continuar</button></div>
    </section>
    <section data-pa-passo="3" hidden>
      <h1>Como você fala com o cliente?</h1>
      <p class="sub">O que você quer usar. A conexão de cada um vira um passo na lista "Primeiros passos".</p>
      ${caixa('paWhatsapp','WhatsApp','Avisos de pedido pronto e mensagens para o cliente.')}
      ${caixa('paCardapio','Cardápio digital','O cliente vê o cardápio e pede pelo QR na mesa.')}
      ${op.cobrancaFiado?caixa('paCobranca','Cobrança automática do fiado','Lembrete do fiado pelo WhatsApp, com link de pagamento.'):''}
      <div class="pa-botoes"><button type="button" class="btn" onclick="paIrPara(2)">Voltar</button><button type="button" class="btn" onclick="paPular('cliente')">Pular</button><button type="button" class="btn btn-primary" id="paConcluir" onclick="salvarPrimeiroAcesso()">Concluir</button></div>
    </section>
  </div>`;
  document.body.appendChild(el);
  const mesas = document.getElementById('paMesas'), qtd = document.getElementById('paQtdMesas');
  mesas.onchange = ()=>{ qtd.disabled = !mesas.checked; if(mesas.checked) qtd.focus(); };
  setTimeout(()=>{ const n=document.getElementById('paNomeEst'); if(n) n.focus(); },0);
  return true;
}
const paMarcado = (id)=>!!(document.getElementById(id)||{}).checked;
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
// Troca de passo; ao avançar confere o passo atual (bloco 1 pelas regras de sempre, bloco 2 pelas formas).
function paIrPara(n){
  if(n>paPasso){
    if(paPasso===1){ const r = montarAtendimento(paEscolhasDoNegocio(), { locais:state.locais||[], estacoes:state.estacoes||[] }, uid); if(r.error){ toast(r.error,'erro'); return; } }
    if(paPasso===2){ paPulou.recebe = false; const r = montarImplantacao({ ...paRespostas(), pulouCliente:true }, state.plano); if(r.error){ toast(r.error,'erro'); return; } }
  }
  paPasso = n;
  document.querySelectorAll('#primeiroAcesso [data-pa-passo]').forEach(sec=>{ sec.hidden = sec.dataset.paPasso!==String(n); });
  const et = document.getElementById('paEtapa'); if(et) et.textContent = 'Passo '+n+' de 3';
  const sec = document.querySelector(`#primeiroAcesso [data-pa-passo="${n}"] h1`); if(sec){ sec.setAttribute('tabindex','-1'); sec.focus(); }
}
function paPular(bloco){
  paPulou[bloco] = true;
  if(bloco==='recebe'){ paPasso = 3; document.querySelectorAll('#primeiroAcesso [data-pa-passo]').forEach(sec=>{ sec.hidden = sec.dataset.paPasso!=='3'; }); const et = document.getElementById('paEtapa'); if(et) et.textContent = 'Passo 3 de 3'; return; }
  salvarPrimeiroAcesso();
}
// Desliga no caixa as formas desmarcadas no passo 2 (override em state.paymentMethods, como a tela de Formas faz).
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
  if(r.error){ toast(r.error, 'erro'); paIrPara(1); return; }
  const imp = montarImplantacao(paRespostas(), state.plano);
  if(imp.error){ toast(imp.error, 'erro'); paIrPara(2); return; }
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
  const camada = document.getElementById('primeiroAcesso'); if(camada) camada.remove();
  logAction('Primeiro acesso: atendimento configurado ('+(r.settings.operationMode==='clube'?'clube':'bar')+', plano '+planoEfetivo(state.plano)+')');
  if(typeof applyBranding==='function') applyBranding();
  buildNav();
  switchView(telaInicialDoAdmin(state.settings));
  // Conta nova: o histórico de mudanças do sistema não é novidade para quem acabou de chegar.
  if(typeof marcarNovidadesVistas==='function') marcarNovidadesVistas(novidadesDoUsuario().map(n=>n.id));
  avisosAoEntrar(); // troca de PIN óbvio continua valendo (revisão final)
});

/* ---- Cartão "Primeiros passos" (só administrador de conta que passou pela tela acima) ---- */
// Fica no topo das telas de operação (Comandas, Ficha, Caixa), não nas de gestão, para não atrapalhar
// quem já está configurando. Some quando os seis passos estiverem feitos ou se for escondido neste aparelho.
const TELAS_DO_CARTAO = new Set(['comandas','balcao','caixa']);
let emissorConferido = null; // null = ainda não perguntou nesta sessão; depois, true/false
let emissorPerguntando = false;
function chavePassosEscondidos(){ return 'commandah:passos-escondidos:'+((typeof getTenantId==='function'&&getTenantId())||'local'); }
function passosEscondidos(){ try{ return localStorage.getItem(chavePassosEscondidos())==='1'; }catch(e){ return false; } }
function conferirEmissorUmaVez(){
  if(emissorConferido!==null || emissorPerguntando) return;
  if(!isCloudMode() || typeof nfceCall!=='function'){ emissorConferido = false; return; }
  emissorPerguntando = true;
  nfceCall('emissor').then(r=>{ emissorConferido = !!(r && r.emissor && r.emissor.configurado); })
    .catch(()=>{ emissorConferido = false; })
    .finally(()=>{ emissorPerguntando = false; renderPrimeirosPassos(); });
}
function renderPrimeirosPassos(){
  const box = document.getElementById('primeirosPassosBox'); if(!box) return;
  const s = (state && state.settings) || {};
  const mostra = currentUser && currentUser.role==='admin' && s.atendimento && !(s.primeirosPassos && s.primeirosPassos.concluidoEm)
    && TELAS_DO_CARTAO.has(activeView) && !passosEscondidos();
  if(!mostra){ box.innerHTML = ''; return; }
  conferirEmissorUmaVez();
  const passos = passosPrimeirosPassos(state, { emissorConfigurado:emissorConferido===true });
  const feitos = passos.filter(p=>p.feito).length;
  if(feitos===passos.length){
    state.settings.primeirosPassos = { ...(s.primeirosPassos||{}), concluidoEm:new Date().toISOString() };
    save('settings'); logAction('Primeiros passos concluídos');
    box.innerHTML = ''; return;
  }
  const proximo = passos.find(p=>!p.feito);
  box.innerHTML = `<section class="pp-cartao" aria-labelledby="ppTitulo">
    <div class="pp-topo"><div><h2 id="ppTitulo">Deixe o Commandah pronto para vender</h2><p id="ppContador">${feitos} de ${passos.length} feitos</p></div>
      <button type="button" class="btn btn-sm" id="ppEsconder" onclick="esconderPrimeirosPassos()">Esconder por enquanto</button></div>
    <ol class="pp-lista">${passos.map(p=>`<li class="pp-passo${p.feito?' feito':''}${p===proximo?' proximo':''}" data-pp-passo="${h(p.id)}">
      <span class="pp-marca" aria-hidden="true">${p.feito?ICN.check:''}</span>
      <span class="pp-texto"><b>${h(p.titulo)}</b><small>${h(p.detalhe)}</small></span>
      ${p.feito?'<span class="pp-ok">Feito</span>':`<span class="pp-acoes">${['nfce','impressoras','tef','whatsapp','cardapio'].includes(p.id)?`<button type="button" class="btn btn-sm" data-pp-feito="${h(p.id)}" onclick="marcarPassoFeito(${jsArg(p.id)})">Já fiz</button>`:''}<button type="button" class="btn btn-sm ${p===proximo?'btn-primary':''}" data-pp-abrir="${h(p.id)}" onclick="abrirPassoPrimeirosPassos(${jsArg(p.id)})">Abrir</button></span>`}
    </li>`).join('')}</ol></section>`;
}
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
async function marcarPassoFeito(id){
  const s = state.settings || {};
  const pp = s.primeirosPassos || {};
  state.settings = { ...s, primeirosPassos: { ...pp, feitos: { ...(pp.feitos||{}), [id]:true } } };
  if(!await save('settings')){ toast('Não foi possível salvar agora. Confira a internet e tente de novo.', 'erro'); return; }
  renderPrimeirosPassos();
}
function esconderPrimeirosPassos(){ try{ localStorage.setItem(chavePassosEscondidos(),'1'); }catch(e){} renderPrimeirosPassos(); toast('Você reabre os primeiros passos em Ajuda.'); }
function reabrirPrimeirosPassos(){
  try{ localStorage.removeItem(chavePassosEscondidos()); }catch(e){}
  if(state.settings && state.settings.primeirosPassos && state.settings.primeirosPassos.concluidoEm){ toast('Os primeiros passos já foram concluídos.'); return; }
  switchView(telaInicialDoAdmin(state.settings));
}
function botaoPrimeirosPassosAjuda(){
  const s = (state && state.settings) || {};
  if(!currentUser || currentUser.role!=='admin' || !s.atendimento) return '';
  return `<button type="button" id="ajudaPrimeirosPassos" onclick="reabrirPrimeirosPassos()">Primeiros passos</button>`;
}
