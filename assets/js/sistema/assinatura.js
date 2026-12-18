/* ============ MINHA ASSINATURA ============ */
// 06/12/2026 (pedido do dono: mensalidade pelo Mercado Pago da plataforma). Função mensalidade (supabase/functions/mensalidade).
// Só dono e administrador (perm config-sistema). A faixa "mensalidade vencida" aparece ao entrar para quem é administrador.
// 11/12/2026 (dono, visual B): menu à esquerda com Resumo, Plano, Adicionais, Pagamento, Histórico, Dados para a nota e
// Cancelar. Regras do dono: cancelar vale no fim do mês pago (depois só consulta); subir de plano ou ligar adicional libera
// na hora e cobra a diferença até o vencimento (Pix); descer ou desligar vale no próximo vencimento. RPCs em
// 20270104000000_assinatura_autoatendimento.sql.
let assinaturaDados = null, assinaturaAba = 'resumo', assinaturaPixAtual = null, assinaturaHistorico = null;
const ASSINATURA_SITUACAO = { ativa:'Em dia', atrasada:'Vencida', suspensa:'Suspensa', teste:'Em teste', teste_vencido:'Teste acabou', isento:'Sem cobrança', cancelada:'Cancelada' };
// Preços de tabela (espelho de plano_preco no banco).
const ASSINATURA_PLANOS = [
  { id:'balcao', nome:'Balcão', preco:149, nivel:0, desc:'Caixa, ficha, cozinha, produtos, estoque, relatórios' },
  { id:'salao', nome:'Salão', preco:299, nivel:1, desc:'+ comandas, garçom, financeiro, fiado, NFC-e', destaque:true },
  { id:'clube', nome:'Clube', preco:499, nivel:2, desc:'+ cobrança automática do fiado e WhatsApp' }
];
const ASSINATURA_ADICIONAIS = [
  { id:'nfce', nome:'NFC-e (nota fiscal)', preco:79, desc:'Cupom fiscal no caixa', inclusoDesde:1 },
  { id:'whatsapp', nome:'WhatsApp', preco:59, desc:'Conversas e cobrança pelo WhatsApp', inclusoDesde:2 },
  { id:'tef', nome:'TEF (maquininha integrada)', preco:49, desc:'O valor vai sozinho para a maquininha' },
  { id:'caixa_extra', nome:'Caixa extra', preco:29, desc:'Mais um caixa aberto ao mesmo tempo' }
];
const ASSINATURA_ABAS = [['resumo','Resumo','layers'],['plano','Plano','star'],['adicionais','Adicionais','plus'],['pagamento','Pagamento','card'],['historico','Histórico','clock'],['nota','Dados para a nota','doc']];
const ASSINATURA_ISENTO = 'Este estabelecimento usa o Commandah sem mensalidade, com o plano liberado pela equipe do Commandah. Para mudar o plano ou os adicionais, fale com a gente.';
let assinaturaTrocarPlano = false; // compatível com o fluxo do teste (08/12)
function assinaturaData(iso){ return iso ? String(iso).slice(0,10).split('-').reverse().join('/') : '—'; }
function assinaturaPlano(id){ return ASSINATURA_PLANOS.find(p=>p.id===(id==='padrao'?'balcao':id)); }
function assinaturaPreco(plano, adic){
  const p = assinaturaPlano(plano); if(!p) return 0;
  return ASSINATURA_ADICIONAIS.reduce((s,a)=>s + ((adic||[]).includes(a.id) && !(a.inclusoDesde!=null && p.nivel>=a.inclusoDesde) ? a.preco : 0), p.preco);
}
function assinaturaNomePlano(d){ return d.plano==='teste' ? 'Teste grátis' : (d.nomePlano || 'Plano'); }
function assinaturaHoje(){ return new Date(Date.now() - 3*3600000).toISOString().slice(0,10); }
// Mesma conta do banco (assinatura_mudar): diferença mensal × dias até o vencimento ÷ dias do ciclo.
function assinaturaDiferenca(v0, v1, vence){
  if(!(v1 > v0) || !vence) return 0;
  const hoje = assinaturaHoje(), dias = Math.round((Date.parse(vence) - Date.parse(hoje))/86400000); if(dias <= 0) return 0;
  // Um mês antes, preso no fim do mês como no banco (31/03 menos 1 mês = 28/02), revisão do #627.
  const [y,mo,dd] = vence.split('-').map(Number), fimAnt = new Date(Date.UTC(y, mo-1, 0)).getUTCDate();
  const ini = Date.UTC(mo===1 ? y-1 : y, mo===1 ? 11 : mo-2, Math.min(dd, fimAnt));
  const ciclo = Math.max(1, Math.round((Date.parse(vence) - ini)/86400000));
  return Math.round((v1 - v0) * 100 * dias / ciclo) / 100;
}
// Datas só com o dia (o servidor pode mandar com hora).
function assinaturaNormalizar(d){ if(d) ['venceEm','testeAte','trocaEm','cancelarEm'].forEach(k=>{ if(d[k]) d[k] = String(d[k]).slice(0,10); }); return d; }
async function assinaturaChamar(acao){
  const r = await supabaseClient.functions.invoke('mensalidade', { body:{ acao } });
  if(r.error){ let j = null; try { j = await r.error.context.json(); } catch(e){} throw new Error((j && j.error) || 'Não foi possível falar com o servidor. Tente de novo.'); }
  return r.data;
}
async function assinaturaRpc(nome, args){
  const { data, error } = await supabaseClient.rpc(nome, args||{});
  if(error) throw new Error(String(error.message||'').replace(/^.*?:\s(?=[A-ZÁÉÍÓÚ])/, '') || 'Não foi possível salvar agora. Tente de novo.');
  return data;
}
async function openSubscriptionView(aba){
  activeRibbonAction = 'Minha Assinatura'; renderRibbonToolbar();
  if(typeof aba==='string') assinaturaAba = aba;
  openModal('Minha Assinatura', '<div class="assin assin-b"><p class="assin-sub">Carregando…</p></div>', true);
  if(typeof planoInfoAtualizar==='function') planoInfoAtualizar(); // 08/12: pagou com o sistema aberto: destrava
  try { assinaturaDados = assinaturaNormalizar(await assinaturaChamar('minha')); }
  catch(e){ assinaturaDados = null; const b = document.querySelector('#modalRoot .assin'); if(b) b.innerHTML = `<p>${h(e.message)}</p>`; return; }
  assinaturaHistorico = null; assinaturaPixAtual = null;
  const d = assinaturaDados;
  if(typeof aba!=='string' && ['teste','teste_vencido','cancelada'].includes(d.situacao) && !(d.situacao==='teste' && !d.testeAte)) assinaturaAba = 'plano';
  renderAssinatura();
}
async function assinaturaRecarregar(aba){
  try { assinaturaDados = assinaturaNormalizar(await assinaturaChamar('minha')); } catch(e){ toast(e.message, 'erro'); }
  if(aba) assinaturaAba = aba;
  assinaturaHistorico = null;
  if(typeof planoInfoAtualizar==='function') planoInfoAtualizar();
  renderAssinatura();
}
function assinaturaIr(aba){ assinaturaAba = aba; assinaturaPixAtual = null; renderAssinatura(); const c = document.querySelector('#modalRoot .assin-conteudo'); if(c) c.scrollTop = 0; }
function renderAssinatura(pix){
  if(pix) assinaturaPixAtual = pix;
  const d = assinaturaDados || {}; const box = document.querySelector('#modalRoot .assin');
  if(!box) return;
  let html;
  // 11/12 (dono): isento (clube) também vê a tela nova, só para consulta: sem Pagamento, sem Cancelar e sem trocar.
  if(!d.cobranca && !['teste','teste_vencido','cancelada','isento'].includes(d.situacao)){
    html = `<div class="assin assin-b"><p class="assin-linha"><b>${h(d.nomePlano || 'Plano')}</b> · ${h(ASSINATURA_SITUACAO[d.situacao] || 'Sem cobrança')}</p><p class="assin-sub">Este estabelecimento não tem mensalidade no sistema.</p><div class="row cmd-mt12"><button class="btn" onclick="closeModal()">Fechar</button></div></div>`;
  } else {
    const isento = d.situacao==='isento'; if(isento && ['pagamento','cancelar'].includes(assinaturaAba)) assinaturaAba = 'resumo';
    const abas = ASSINATURA_ABAS.filter(([id])=>!(isento && id==='pagamento')).map(([id,rot,ic])=>`<button type="button" class="${assinaturaAba===id?'active':''}" onclick="assinaturaIr(${jsArg(id)})"><span class="b-ic" aria-hidden="true">${ICN[ic]||ICN.gear}</span>${h(rot)}</button>`).join('');
    const podeCancelar = ['ativa','atrasada','suspensa'].includes(d.situacao);
    const nav = `<nav class="settings-nav assin-nav" aria-label="Partes da assinatura">${abas}${podeCancelar?`<button type="button" class="assin-nav-cancelar ${assinaturaAba==='cancelar'?'active':''}" onclick="assinaturaIr('cancelar')"><span class="b-ic" aria-hidden="true">${ICN.x}</span>Cancelar assinatura</button>`:''}</nav>`;
    const sit = ASSINATURA_SITUACAO[d.situacao] || d.situacao || '';
    const topo = `<p class="assin-topo"><b>${h(assinaturaNomePlano(d))}</b> · <span class="assin-sit assin-${h(d.situacao)}">${h(sit)}</span>${d.venceEm && !['teste','teste_vencido','cancelada','isento'].includes(d.situacao) ? ` · próxima cobrança <b>${assinaturaData(d.venceEm)}</b>` : ''}</p>`;
    const corpo = ({ resumo:assinaturaResumoHtml, plano:assinaturaPlanoHtml, adicionais:assinaturaAdicionaisHtml, pagamento:assinaturaPagamentoHtml, historico:assinaturaHistoricoHtml, nota:assinaturaNotaHtml, cancelar:assinaturaCancelarHtml }[assinaturaAba] || assinaturaResumoHtml)(d);
    const rodape = `<div class="assin-rodape"><span>Mensalidade atual: <b>${isento ? 'sem cobrança' : fmt((d.valorCentavos||0)/100)}</b>${d.valorCombinado?' (valor combinado)':''}</span><button class="btn" onclick="closeModal()">Fechar</button></div>`;
    html = `<div class="assin assin-b">${topo}<div class="settings-layout assin-layout">${nav}<div class="settings-content assin-conteudo">${corpo}</div></div>${rodape}</div>`;
  }
  box.outerHTML = html;
  if(assinaturaAba==='historico' && assinaturaHistorico===null) assinaturaCarregarHistorico();
}
function assinaturaAvisosHtml(d){
  const av = [];
  if(d.situacao==='suspensa') av.push('<p class="assin-alerta">Os recursos do plano estão travados até o pagamento. O caixa e a ficha continuam funcionando.</p>');
  if(d.situacao==='atrasada') av.push(`<p class="assin-alerta">A mensalidade venceu. Sem pagamento, os recursos do plano travam ${h(d.toleranciaDias)} dias depois do vencimento.</p>`);
  if(d.situacao==='cancelada') av.push('<p class="assin-alerta">A assinatura está cancelada: o sistema fica só para consulta. Escolha um plano e pague para voltar.</p>');
  if(d.situacao==='teste_vencido') av.push('<p class="assin-alerta">Seu teste grátis acabou. Escolha um plano e pague para liberar na hora.</p>');
  if(d.cancelarEm && d.situacao!=='cancelada') av.push(`<p class="assin-aviso">Cancelamento marcado: o sistema funciona até <b>${assinaturaData(d.cancelarEm)}</b>. <button type="button" class="ts-link" onclick="assinaturaIr('cancelar')">Desfazer</button></p>`);
  if(d.trocaEm){ const p = assinaturaPlano(d.planoProximo); av.push(`<p class="assin-aviso">A partir de <b>${assinaturaData(d.trocaEm)}</b>: ${p?'plano '+h(p.nome):'plano atual'}${d.valorProximoCentavos?' por '+fmt(d.valorProximoCentavos/100)+'/mês':''}.</p>`); }
  if(d.aberta && d.aberta.tipo==='diferenca') av.push(`<p class="assin-aviso">Falta pagar a diferença da troca de plano: <b>${fmt(d.aberta.valorCentavos/100)}</b>.</p>`);
  return av.join('');
}
function assinaturaPixHtml(pix){
  if(!pix) return '';
  return `<div class="assin-pix"><div class="assin-qr">${pix.pixQr ? `<img alt="QR do Pix" width="200" height="200" src="data:image/png;base64,${h(pix.pixQr)}">` : ''}</div>
    <label class="assin-sub" for="assinPixCopia">Pix copia e cola</label><textarea id="assinPixCopia" class="input" rows="3" readonly>${h(pix.pixCopia)}</textarea>
    <button class="btn btn-block" onclick="assinaturaCopiar()">Copiar código</button>
    <p class="assin-sub">Depois de pagar, o sistema confirma sozinho em alguns minutos.</p></div>`;
}
function assinaturaResumoHtml(d){
  const ab = d.aberta, pix = assinaturaPixAtual;
  const pagar = d.pagamentoLigado && !pix && (!!ab || !d.cartaoAtivo);
  if(d.situacao==='isento') return `<h2 class="assin-h">Resumo</h2>
    <dl class="assin-dados">
      <div><dt>Plano</dt><dd>${h(assinaturaNomePlano(d))}</dd></div>
      <div><dt>Mensalidade</dt><dd>Sem cobrança</dd></div>
      <div><dt>Situação</dt><dd class="assin-sit assin-isento">Liberado pelo Commandah</dd></div>
    </dl>
    <p class="assin-aviso">${ASSINATURA_ISENTO}</p>`;
  return `<h2 class="assin-h">Resumo</h2>
    <dl class="assin-dados">
      <div><dt>Plano</dt><dd>${h(assinaturaNomePlano(d))}</dd></div>
      <div><dt>Mensalidade</dt><dd>${fmt((d.valorCentavos||0)/100)}</dd></div>
      <div><dt>${d.situacao==='teste'?'Teste até':'Vencimento'}</dt><dd>${assinaturaData(d.situacao==='teste'?d.testeAte:d.venceEm)}</dd></div>
      <div><dt>Situação</dt><dd class="assin-sit assin-${h(d.situacao)}">${h(ASSINATURA_SITUACAO[d.situacao]||d.situacao)}</dd></div>
      <div><dt>Forma</dt><dd>${d.cartaoAtivo ? 'Cartão (automático)' : 'Pix'}</dd></div>
    </dl>
    ${assinaturaAvisosHtml(d)}
    ${!d.pagamentoLigado ? '<p class="assin-sub">O pagamento online ainda não foi ligado. Fale com o Commandah.</p>' : ''}
    ${assinaturaPixHtml(pix)}
    <div class="assin-acoes">
      ${pagar ? `<button class="btn btn-primary" onclick="assinaturaPix()">${ab ? 'Pagar ' + fmt(ab.valorCentavos/100) + ' com Pix' : 'Pagar com Pix'}</button>` : ''}
      <button class="btn" onclick="assinaturaIr('plano')">Trocar plano</button>
    </div>`;
}
function assinaturaPlanoHtml(d){
  const naoAssinou = ['teste','teste_vencido','cancelada'].includes(d.situacao);
  const alvo = d.planoProximo || (d.plano==='padrao'?'balcao':d.plano);
  const atual = assinaturaPlano(d.plano), adic = d.adicionaisProximos || d.adicionais || [];
  const bloqueio = !naoAssinou && (d.situacao==='isento' ? ASSINATURA_ISENTO : d.valorCombinado ? 'Seu valor é combinado com o Commandah. Para mudar o plano, fale com a gente.'
    : d.cancelarEm ? 'Desfaça o cancelamento antes de mudar o plano.' : ['suspensa','atrasada'].includes(d.situacao) ? 'Pague a mensalidade em aberto antes de mudar o plano.' : '');
  const cartoes = ASSINATURA_PLANOS.map(p=>{
    const eAtual = !naoAssinou ? atual && p.id===atual.id : p.id===d.plano && d.situacao==='teste' && !!d.testeAte;
    let acao, nota = '';
    if(naoAssinou){ acao = `<button class="btn ${p.destaque?'btn-primary':''}" onclick="assinaturaEscolher(${jsArg(p.id)})">${eAtual?'Escolhido':'Escolher'}</button>`; nota = eAtual ? 'Pague no Resumo para começar' : ''; }
    else if(eAtual){ acao = `<span class="assin-plano-atual">✓ Plano atual</span>`; nota = d.planoProximo && d.planoProximo!==p.id ? `Até ${assinaturaData(d.trocaEm)}` : ''; }
    else if(bloqueio){ acao = `<button class="btn" disabled>${p.nivel>atual.nivel?'Subir':'Descer'} para ${h(p.nome)}</button>`; }
    else if(p.nivel > atual.nivel){
      const dif = assinaturaDiferenca(assinaturaPreco(d.plano, d.adicionais), assinaturaPreco(p.id, d.adicionais), d.venceEm);
      acao = `<button class="btn btn-primary" onclick="assinaturaMudarPlano(${jsArg(p.id)})">Subir para ${h(p.nome)}</button>`;
      nota = dif > 0 ? `Libera agora · paga ${fmt(dif)} hoje` : 'Libera agora';
    } else if(p.id===d.planoProximo){ acao = `<span class="assin-plano-atual">A partir de ${assinaturaData(d.trocaEm)}</span>`; nota = `<button type="button" class="ts-link" onclick="assinaturaMudarPlano(${jsArg(atual.id)})">Manter o ${h(atual.nome)}</button>`; }
    else { acao = `<button class="btn" onclick="assinaturaMudarPlano(${jsArg(p.id)})">Descer para ${h(p.nome)}</button>`; nota = `Vale a partir de ${assinaturaData(d.venceEm)}`; }
    const tag = naoAssinou && p.destaque ? '<span class="assin-plano-tag">MAIS ESCOLHIDO</span>' : '';
    return `<div class="assin-plano${eAtual||(naoAssinou&&p.destaque)?' assin-plano-destaque':''}" data-plano="${p.id}">${tag}<b class="assin-plano-nome">${h(p.nome)}${eAtual?' · seu plano':''}</b><span class="assin-plano-preco">R$ ${p.preco}<small>/mês</small></span><span class="assin-plano-desc">${h(p.desc)}</span>${acao}<span class="assin-plano-nota">${nota}</span></div>`;
  }).join('');
  const regra = d.situacao==='isento' ? 'Planos do Commandah. O seu está marcado.' : naoAssinou ? (d.situacao==='cancelada' ? 'Escolha um plano e pague no Resumo para voltar a usar o Commandah.' : 'Escolha o plano; depois pague com Pix ou cartão. Libera na hora.')
    : 'Subir de plano libera na hora e cobra só a diferença até o vencimento. Descer vale a partir do próximo vencimento, sem devolução.';
  return `<h2 class="assin-h">${naoAssinou?'Escolha seu plano':'Plano'}</h2><p class="assin-sub">${regra}</p>${bloqueio?`<p class="assin-aviso">${h(bloqueio)}${d.valorCombinado||d.situacao==='isento'?` <a class="ts-link" href="https://wa.me/${COMMANDAH_WHATSAPP}" target="_blank" rel="noopener">Falar no WhatsApp</a>`:''}</p>`:''}<div class="assin-planos">${cartoes}</div><p class="assin-sub assin-pequeno">Adicionais que você já tem continuam: ${h(adic.map(a=>(ASSINATURA_ADICIONAIS.find(x=>x.id===a)||{}).nome||a).join(', ')||'nenhum')}.</p>`;
}
function assinaturaAdicionaisHtml(d){
  const plano = d.planoProximo || d.plano, p = assinaturaPlano(plano), atual = d.adicionaisProximos || d.adicionais || [];
  const naoAssinou = ['teste','teste_vencido','cancelada'].includes(d.situacao);
  const trava = naoAssinou ? 'Escolha um plano antes de ligar adicionais.' : d.situacao==='isento' ? ASSINATURA_ISENTO : d.valorCombinado ? 'Seu valor é combinado com o Commandah. Para mudar os adicionais, fale com a gente.'
    : d.cancelarEm ? 'Desfaça o cancelamento antes de mudar os adicionais.' : ['suspensa','atrasada'].includes(d.situacao) ? 'Pague a mensalidade em aberto antes de mudar os adicionais.' : '';
  // 11/12 (revisão do #627): o caixa extra ainda não trava nada no sistema; só aparece para quem já tem.
  const linhas = ASSINATURA_ADICIONAIS.filter(a=>a.id!=='caixa_extra' || atual.includes(a.id) || (d.adicionais||[]).includes(a.id)).map(a=>{
    const incluso = p && a.inclusoDesde!=null && p.nivel>=a.inclusoDesde, ligado = atual.includes(a.id), agora = (d.adicionais||[]).includes(a.id);
    const estado = incluso ? '<span class="assin-adic-incluso">Incluso no plano</span>'
      : `<label class="kh-ligar assin-adic-ligar"><input type="checkbox" ${ligado?'checked':''} ${trava?'disabled':''} onchange="assinaturaMudarAdicional(${jsArg(a.id)}, this.checked)"> ${ligado?'Ligado':'Desligado'}</label>`;
    const nota = !incluso && agora && !ligado ? `<span class="assin-plano-nota">Desliga em ${assinaturaData(d.trocaEm)}</span>` : '';
    return `<div class="assin-adic"><span class="assin-adic-txt"><b>${h(a.nome)}</b><span class="sub">${h(a.desc)} · R$ ${a.preco}/mês${a.id==='tef'?' por maquininha':''}</span>${nota}</span>${estado}</div>`;
  }).join('');
  return `<h2 class="assin-h">Adicionais</h2><p class="assin-sub">Ligar libera na hora e cobra só a diferença até o vencimento. Desligar vale a partir do próximo vencimento.</p>${trava?`<p class="assin-aviso">${h(trava)}</p>`:''}<div class="assin-adics">${linhas}</div>`;
}
function assinaturaPagamentoHtml(d){
  if(!d.pagamentoLigado) return `<h2 class="assin-h">Pagamento</h2><p class="assin-sub">O pagamento online ainda não foi ligado. Fale com o Commandah.</p>`;
  const cartao = d.cartaoAtivo
    ? `<p class="assin-linha"><b>Cartão (cobrança automática)</b></p><p class="assin-sub">O Mercado Pago cobra todo mês no cartão cadastrado, no valor da mensalidade.</p>
       <div class="assin-acoes"><button class="btn" onclick="assinaturaTrocarCartao()">Trocar cartão</button><button class="btn" onclick="assinaturaTirarCartao()">Voltar para Pix</button></div>`
    : `<p class="assin-linha"><b>Pix</b></p><p class="assin-sub">Todo mês a mensalidade abre 5 dias antes do vencimento e você paga com Pix no Resumo.</p>
       <div class="assin-acoes">${d.cancelarEm||d.situacao==='cancelada'?'':'<button class="btn btn-primary" onclick="assinaturaCartao()">Cobrar todo mês no cartão</button>'}</div>`;
  return `<h2 class="assin-h">Pagamento</h2>${cartao}`;
}
function assinaturaHistoricoHtml(){
  if(assinaturaHistorico===null) return `<h2 class="assin-h">Histórico</h2><p class="assin-sub">Carregando…</p>`;
  if(assinaturaHistorico.erro) return `<h2 class="assin-h">Histórico</h2><p class="assin-alerta">${h(assinaturaHistorico.erro)}</p>`;
  if(!assinaturaHistorico.length) return `<h2 class="assin-h">Histórico</h2><p class="assin-sub">Nenhum pagamento ainda.</p>`;
  const linhas = assinaturaHistorico.map(m=>`<tr><td data-l="Referente">${m.tipo==='diferenca'?h(m.descricao||'Diferença de plano'):'Mensalidade de '+assinaturaData(m.vence_em)}</td><td data-l="Pago em">${m.pago_em?assinaturaData(new Date(new Date(m.pago_em).getTime()-3*3600000).toISOString()):'<span class="assin-sit assin-atrasada">Em aberto</span>'}</td><td data-l="Forma">${m.forma_paga==='cartao'?'Cartão':m.forma_paga==='pix'?'Pix':'—'}</td><td data-l="Valor"><b>${fmt(m.valor_centavos/100)}</b></td><td class="cel-acoes">${m.situacao==='paga'?`<button class="lista-btn" onclick="assinaturaRecibo(${Number(m.id)})">Recibo</button>`:''}</td></tr>`).join('');
  return `<h2 class="assin-h">Histórico</h2><div class="op-grid cel-cartoes"><table><thead><tr><th>Referente</th><th>Pago em</th><th>Forma</th><th>Valor</th><th></th></tr></thead><tbody>${linhas}</tbody></table></div>`;
}
async function assinaturaCarregarHistorico(){
  try { assinaturaHistorico = (await assinaturaRpc('minhas_mensalidades')) || []; }
  catch(e){ assinaturaHistorico = { erro:e.message }; }
  if(assinaturaAba==='historico') renderAssinatura();
}
function assinaturaNotaHtml(d){
  const n = d.dadosNota || {};
  return `<h2 class="assin-h">Dados para a nota</h2><p class="assin-sub">Usados na nota e no recibo da mensalidade do Commandah.</p>
    <div class="assin-form"><div class="field"><label for="assinDoc">CPF ou CNPJ</label><input id="assinDoc" class="input" inputmode="numeric" maxlength="18" value="${h(n.documento||'')}"></div>
    <div class="field"><label for="assinRazao">Nome ou razão social</label><input id="assinRazao" class="input" maxlength="120" value="${h(n.razao||'')}"></div>
    <div class="field"><label for="assinEmail">E-mail para a nota</label><input id="assinEmail" class="input" type="email" maxlength="120" value="${h(n.email||'')}"></div>
    <p class="assin-erro" id="assinNotaErr" role="alert"></p>
    <div class="assin-acoes"><button class="btn btn-primary" onclick="assinaturaSalvarNota()">Salvar</button></div></div>`;
}
function assinaturaCancelarHtml(d){
  if(d.situacao==='cancelada') return `<h2 class="assin-h">Cancelar assinatura</h2><p class="assin-aviso">A assinatura está cancelada. O sistema está só para consulta, com os dados salvos. Para voltar, escolha um plano em Plano.</p>`;
  if(d.cancelarEm && d.situacao!=='cancelada') return `<h2 class="assin-h">Cancelar assinatura</h2><p class="assin-aviso">O cancelamento está marcado. O sistema funciona normalmente até <b>${assinaturaData(d.cancelarEm)}</b>; depois fica só para consulta, com os dados salvos.</p>
    <div class="assin-acoes"><button class="btn btn-primary" onclick="assinaturaDesfazerCancelamento()">Desfazer o cancelamento</button></div>`;
  const naHora = d.situacao!=='ativa' || !d.venceEm || d.venceEm <= assinaturaHoje();
  return `<h2 class="assin-h">Cancelar assinatura</h2>
    <p class="assin-sub">${naHora ? 'A mensalidade não está paga, então o cancelamento vale hoje.' : `Você continua usando tudo até <b>${assinaturaData(d.venceEm)}</b>, o fim do mês pago.`} Depois o sistema fica só para consulta: os dados ficam salvos e dá para ver e exportar em Relatórios. Não há devolução do que já foi pago.${d.cartaoAtivo?' A cobrança no cartão para hoje.':''}</p>
    <p class="assin-sub">Para voltar depois, é só escolher um plano e pagar.</p>
    <div class="field"><label for="assinMotivo">Por que está cancelando? (opcional)</label><textarea id="assinMotivo" class="input" rows="3" maxlength="300" placeholder="Ex.: fechei o estabelecimento, achei caro, faltou alguma coisa..."></textarea></div>
    <p class="assin-erro" id="assinCancErr" role="alert"></p>
    <div class="assin-acoes"><button class="btn btn-danger-solid" onclick="assinaturaCancelar()">Cancelar assinatura</button></div>`;
}
// ---- ações ----
const assinaturaEscolher = singleFlight('assinatura-escolher', async function(plano){
  const { error } = await supabaseClient.rpc('assinatura_escolher_plano', { p_plano: plano });
  if(error){ toast(/Pix gerado/.test(error.message||'') ? error.message : 'Não foi possível escolher o plano agora. Tente de novo.', 'erro'); return; }
  assinaturaTrocarPlano = false;
  if(state.planoInfo) state.planoInfo.plano = plano;
  await assinaturaRecarregar('resumo');
});
const assinaturaMudar = singleFlight('assinatura-mudar', async function(plano, adic, texto){
  if(!await confirmarAcao(texto.titulo, { message:texto.msg, confirmLabel:texto.botao, danger:false })) return;
  let r;
  try { r = await assinaturaRpc('assinatura_mudar', { p_plano:plano, p_adicionais:adic }); }
  catch(e){ toast(e.message, 'erro'); renderAssinatura(); return; }
  logAction('Assinatura: plano '+plano+(adic.length?' + '+adic.join(', '):'')+(r && r.diferenca_centavos?' (diferença '+fmt(r.diferenca_centavos/100)+')':''));
  let cartaoSemAjuste = false;
  if(assinaturaDados && assinaturaDados.cartaoAtivo){ try { await assinaturaChamar('cartao_valor'); } catch(e){ cartaoSemAjuste = true; } }
  await assinaturaRecarregar(r && r.diferenca_centavos ? 'resumo' : assinaturaAba);
  if(r && r.diferenca_centavos){ toast('Liberado. Falta pagar a diferença de '+fmt(r.diferenca_centavos/100)+'.'); if(assinaturaDados && assinaturaDados.pagamentoLigado) assinaturaPix(); }
  else toast(r && r.troca_em ? 'Mudança marcada para '+assinaturaData(r.troca_em)+'.' : 'Assinatura atualizada.');
  // Revisão do #627: o valor do cartão não ficou ajustado agora; a rotina das 07:10 tenta de novo. Avisar, não esconder.
  if(cartaoSemAjuste) toast('O valor da cobrança no cartão não foi ajustado agora. Tentamos de novo amanhã cedo; se cobrar o valor antigo, fale com a gente.', 'erro');
});
function assinaturaMudarPlano(plano){
  const d = assinaturaDados||{}, adic = d.adicionaisProximos || d.adicionais || [], p = assinaturaPlano(plano), atual = assinaturaPlano(d.plano);
  if(!p || !atual) return;
  if(p.nivel > atual.nivel){
    const dif = assinaturaDiferenca(assinaturaPreco(d.plano, d.adicionais), assinaturaPreco(plano, d.adicionais), d.venceEm);
    assinaturaMudar(plano, adic, { titulo:'Subir para o plano '+p.nome+'?', botao:'Subir agora', msg:`Libera na hora.${dif>0?' Você paga '+fmt(dif)+' hoje, a diferença até '+assinaturaData(d.venceEm)+'.':''} A partir de ${assinaturaData(d.venceEm)} a mensalidade fica ${fmt(assinaturaPreco(plano, adic))}.` });
  } else if(p.id===atual.id){
    assinaturaMudar(plano, adic, { titulo:'Manter o plano '+p.nome+'?', botao:'Manter', msg:'A troca de plano marcada é desfeita.' });
  } else {
    assinaturaMudar(plano, adic, { titulo:'Descer para o plano '+p.nome+'?', botao:'Marcar a troca', msg:`Você continua no ${atual.nome} até ${assinaturaData(d.venceEm)}. Depois a mensalidade fica ${fmt(assinaturaPreco(plano, adic))}. Não há devolução.` });
  }
}
function assinaturaMudarAdicional(id, ligar){
  const d = assinaturaDados||{}, plano = d.planoProximo || (d.plano==='padrao'?'balcao':d.plano), base = d.adicionaisProximos || d.adicionais || [];
  const adic = ligar ? [...new Set([...base, id])] : base.filter(x=>x!==id), a = ASSINATURA_ADICIONAIS.find(x=>x.id===id) || { nome:id };
  if(ligar){
    const dif = assinaturaDiferenca(assinaturaPreco(d.plano, d.adicionais), assinaturaPreco(d.plano, [...new Set([...(d.adicionais||[]), id])]), d.venceEm);
    assinaturaMudar(plano, adic, { titulo:'Ligar '+a.nome+'?', botao:'Ligar agora', msg:`Libera na hora.${dif>0?' Você paga '+fmt(dif)+' hoje, a diferença até '+assinaturaData(d.venceEm)+'.':''}` });
  } else {
    assinaturaMudar(plano, adic, { titulo:'Desligar '+a.nome+'?', botao:'Desligar', msg:`Continua ligado até ${assinaturaData(d.venceEm)}. Depois sai da mensalidade.` });
  }
}
const assinaturaPix = singleFlight('assinatura-pix', async function(){
  try { const p = await assinaturaChamar('pix'); assinaturaAba = 'resumo'; renderAssinatura(p); }
  catch(e){ toast(e.message, 'erro'); }
});
// Revisão do #627: a janela abre já no clique (aberta depois de esperar o servidor, o navegador bloqueia) e depois
// vai para o link do Mercado Pago.
function assinaturaJanela(){
  const w = window.open('', '_blank');
  if(w){ try { w.opener = null; w.document.write('<p style="font-family:system-ui,sans-serif;padding:24px">Abrindo o Mercado Pago…</p>'); } catch(e){} }
  return w;
}
const assinaturaCartao = singleFlight('assinatura-cartao', async function(janela){
  const w = janela || assinaturaJanela();
  try {
    const r = await assinaturaChamar('cartao');
    if(r && r.link && /^https:\/\/([a-z0-9-]+\.)*mercadopago\.com(\.br)?\//.test(r.link)){
      if(w && !w.closed){ w.location.href = r.link; return true; }
      if(window.open(r.link, '_blank', 'noopener')) return true;
      toast('Libere as janelas (pop-up) do navegador e toque de novo para cadastrar o cartão.', 'erro'); return false;
    }
    if(w) w.close(); toast('O Mercado Pago não devolveu o link. Tente de novo.', 'erro');
  } catch(e){ if(w) w.close(); toast(e.message, 'erro'); }
  return false;
});
const assinaturaTirarCartao = singleFlight('assinatura-tirar-cartao', async function(semPergunta){
  if(semPergunta!==true && !await confirmarAcao('Voltar para Pix?', { message:'A cobrança automática no cartão para. Todo mês você paga com Pix no Resumo.', confirmLabel:'Voltar para Pix', danger:false })) return false;
  try { await assinaturaChamar('tirar_cartao'); }
  catch(e){ toast(e.message, 'erro'); return false; }
  if(semPergunta!==true){ toast('Cartão retirado. A cobrança volta a ser por Pix.'); await assinaturaRecarregar('pagamento'); }
  return true;
});
async function assinaturaTrocarCartao(){
  if(!await confirmarAcao('Trocar o cartão?', { message:'O cartão atual sai e abre o Mercado Pago para cadastrar o novo.', confirmLabel:'Trocar', danger:false })) return;
  const w = assinaturaJanela();
  if(!await assinaturaTirarCartao(true)){ if(w) w.close(); return; }
  try { assinaturaDados = assinaturaNormalizar(await assinaturaChamar('minha')); } catch(e){}
  if(!await assinaturaCartao(w)) toast('O cartão antigo saiu. Cadastre o novo em Pagamento; até lá a mensalidade é por Pix.', 'erro');
  renderAssinatura();
}
const assinaturaSalvarNota = singleFlight('assinatura-nota', async function(){
  const err = document.getElementById('assinNotaErr'); if(err) err.textContent = '';
  try {
    const v = await assinaturaRpc('assinatura_dados_nota', { p_documento:document.getElementById('assinDoc').value, p_razao:document.getElementById('assinRazao').value, p_email:document.getElementById('assinEmail').value });
    if(assinaturaDados) assinaturaDados.dadosNota = v;
    toast('Dados para a nota salvos.'); renderAssinatura();
  } catch(e){ if(err) err.textContent = e.message; }
});
const assinaturaCancelar = singleFlight('assinatura-cancelar', async function(){
  const d = assinaturaDados||{}, err = document.getElementById('assinCancErr'), motivo = (document.getElementById('assinMotivo')||{}).value || '';
  if(err) err.textContent = '';
  if(!await confirmarAcao('Cancelar a assinatura do Commandah?', { message:'Depois da data, o sistema fica só para consulta. Os dados continuam salvos.', confirmLabel:'Cancelar assinatura', cancelLabel:'Voltar' })) return;
  // Revisão do #627: o cartão sai antes; se o Mercado Pago não confirmar, não cancela (não diz que parou de cobrar).
  if(d.cartaoAtivo && !await assinaturaTirarCartao(true)){ if(err) err.textContent = 'O Mercado Pago não confirmou a retirada do cartão. Nada foi cancelado. Tente de novo em alguns minutos.'; return; }
  let r;
  try { r = await assinaturaRpc('assinatura_cancelar', { p_motivo:motivo }); }
  catch(e){ if(err) err.textContent = e.message + (d.cartaoAtivo ? ' O cartão já foi retirado: a mensalidade volta a ser por Pix.' : ''); return; }
  logAction('Assinatura cancelada'+(r && r.na_hora ? ' (na hora)' : ' a partir de '+assinaturaData(r && r.cancelar_em)));
  await assinaturaRecarregar('cancelar');
  toast(r && r.na_hora ? 'Assinatura cancelada. O sistema fica só para consulta.' : 'Cancelamento marcado para '+assinaturaData(r && r.cancelar_em)+'.');
});
const assinaturaDesfazerCancelamento = singleFlight('assinatura-desfazer', async function(){
  try { await assinaturaRpc('assinatura_desfazer_cancelamento'); }
  catch(e){ toast(e.message, 'erro'); return; }
  logAction('Cancelamento da assinatura desfeito');
  toast('Cancelamento desfeito. A assinatura continua.');
  await assinaturaRecarregar('resumo');
});
// Recibo da mensalidade paga (não é nota fiscal).
function assinaturaRecibo(id){
  const m = (Array.isArray(assinaturaHistorico)?assinaturaHistorico:[]).find(x=>Number(x.id)===Number(id)); if(!m) return;
  const n = (assinaturaDados && assinaturaDados.dadosNota) || {}, doc = String(n.documento||'');
  const docFmt = doc.length===14 ? doc.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5') : doc.length===11 ? doc.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4') : '';
  const w = window.open('', '_blank'); if(!w){ toast('Libere as janelas (pop-up) para ver o recibo.'); return; }
  w.opener = null;
  const pago = m.pago_em ? new Date(m.pago_em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}) : '';
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Recibo ${h(String(m.id))} — Commandah</title><style>
    body{font-family:'Plus Jakarta Sans',system-ui,sans-serif;color:#111827;max-width:640px;margin:32px auto;padding:0 20px}h1{font-size:22px;margin:0 0 4px}
    .sub{color:#525B6B;font-size:13px}table{width:100%;border-collapse:collapse;margin:20px 0}td{padding:10px 0;border-bottom:1px solid #E5E7EB;font-size:14px}td:last-child{text-align:right;font-weight:700}
    .total td{font-size:18px;border-bottom:0}button{margin-top:16px;min-height:44px;padding:0 18px;border-radius:8px;border:1px solid #5B2A86;background:#5B2A86;color:#fff;font-weight:700}@media print{button{display:none}}
  </style></head><body><h1>Recibo de pagamento</h1><p class="sub">COMMANDAH TECNOLOGIA LTDA · CNPJ 56.921.134/0001-08 · Maringá/PR</p>
    <p>Recebemos de <b>${h(n.razao || (state.settings && state.settings.clubName) || 'cliente')}</b>${docFmt?' ('+h(docFmt)+')':''} o valor abaixo, referente à assinatura do sistema Commandah.</p>
    <table><tr><td>${m.tipo==='diferenca'?h(m.descricao||'Diferença de plano'):'Mensalidade com vencimento em '+assinaturaData(m.vence_em)}</td><td>${fmt(m.valor_centavos/100)}</td></tr>
    <tr><td>Forma de pagamento</td><td>${m.forma_paga==='cartao'?'Cartão':'Pix'}</td></tr><tr><td>Pago em</td><td>${h(pago)}</td></tr>
    <tr class="total"><td>Total</td><td>${fmt(m.valor_centavos/100)}</td></tr></table>
    <p class="sub">Recibo nº ${h(String(m.id))}. Este recibo não substitui a nota fiscal.</p><button onclick="print()">Imprimir</button></body></html>`);
  w.document.close();
}
async function assinaturaCopiar(){
  const t = document.getElementById('assinPixCopia'); if(!t) return;
  let ok = false;
  try { if(navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(t.value); ok = true; } } catch(e){}
  if(!ok){ t.select(); try { ok = document.execCommand('copy'); } catch(e){} }
  toast(ok ? 'Código copiado.' : 'Selecione o código e copie.');
}
// Faixa ao entrar (administrador): mensalidade vencida ou suspensa.
function assinaturaFaixa(){
  assinaturaTeste();
  const info = state.planoInfo; const root = document.getElementById('localModeRoot');
  if(!root || !info || !isAdminUser() || !['atrasada','suspensa'].includes(info.situacao)) return;
  if(root.querySelector('.assin-faixa')) return;
  const el = document.createElement('div');
  el.className = 'local-mode print-stuck assin-faixa'; el.setAttribute('role','alert');
  el.innerHTML = '<div class="local-mode-ico" aria-hidden="true">&#9888;</div><div class="local-mode-txt"><span class="local-mode-title"></span><span class="local-mode-sub"></span></div><button class="btn btn-sm" type="button">Pagar</button>';
  el.querySelector('.local-mode-title').textContent = info.situacao==='suspensa' ? 'Assinatura suspensa: os recursos do plano estão travados.' : 'A mensalidade do Commandah venceu em ' + assinaturaData(info.vence_em) + '.';
  el.querySelector('.local-mode-sub').textContent = info.situacao==='suspensa' ? 'O caixa e a ficha continuam funcionando. Pague para liberar na hora.' : 'Pague para não travar os recursos do plano.';
  el.querySelector('button').addEventListener('click', ()=>openSubscriptionView('resumo'));
  root.appendChild(el); if(typeof applyTopBannerOffset==='function') applyTopBannerOffset();
}
// 08/12 teste grátis (visual B): pílula "Teste grátis: faltam N dias · Escolher plano" durante o teste (amarela a
// partir de 4 dias do fim) e faixa roxa "Seu teste grátis acabou" com ele vencido. O clube (isento) não vê nada.
// 11/12: assinatura cancelada usa a mesma faixa ("Sua assinatura foi cancelada").
function assinaturaTeste(){
  const info = state.planoInfo; const root = document.getElementById('localModeRoot');
  if(!root || !info) return;
  root.querySelectorAll('.teste-pilula,.teste-faixa').forEach(el=>el.remove());
  if(info.situacao==='teste'){
    const n = testeDiasRestantes(); if(n===null) return;
    const el = document.createElement('button');
    el.type = 'button'; el.className = 'teste-pilula' + (n<=4 ? ' teste-perto' : '');
    el.textContent = 'Teste grátis: faltam ' + n + (n===1 ? ' dia' : ' dias') + (isAdminUser() ? ' · Escolher plano' : '');
    if(isAdminUser()) el.addEventListener('click', ()=>openSubscriptionView('plano')); else el.disabled = true;
    root.appendChild(el);
  } else if(info.situacao==='teste_vencido' || info.situacao==='cancelada'){
    const el = document.createElement('div');
    el.className = 'teste-faixa'; el.setAttribute('role','alert');
    el.innerHTML = '<b class="teste-faixa-tit"></b><span class="teste-faixa-sub">Seus dados estão salvos</span>';
    el.querySelector('.teste-faixa-tit').textContent = info.situacao==='cancelada' ? 'Sua assinatura foi cancelada — escolha um plano para voltar.' : 'Seu teste grátis acabou — escolha um plano para continuar.';
    if(isAdminUser()){ const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-sm'; b.textContent = 'Escolher plano'; b.addEventListener('click', ()=>openSubscriptionView('plano')); el.appendChild(b); }
    root.appendChild(el);
    // Só consulta: entra direto em Relatórios (a tela do caixa ofereceria "Abrir caixa", que o servidor recusa).
    if(typeof openConfigCentral==='function' && currentUser && currentUser.role!=='cozinha'){ try { openConfigCentral('relatorios'); } catch(e){} }
  }
  if(typeof applyTopBannerOffset==='function') applyTopBannerOffset();
}
