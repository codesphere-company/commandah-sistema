/* ============ MINHA ASSINATURA ============ */
// 06/12/2026 (pedido do dono: mensalidade pelo Mercado Pago da plataforma). Mostra o plano, o valor, o vencimento e
// a situação; paga a mensalidade aberta por Pix (QR + copia e cola) ou liga a cobrança mensal no cartão (link do
// Mercado Pago). Função mensalidade (supabase/functions/mensalidade). Só dono e administrador (perm config-sistema).
// A faixa "mensalidade vencida" aparece ao entrar para quem é administrador, com base em state.planoInfo.
let assinaturaDados = null;
const ASSINATURA_SITUACAO = { ativa:'Em dia', atrasada:'Vencida', suspensa:'Suspensa', teste:'Em teste', teste_vencido:'Teste acabou', isento:'Sem cobrança', cancelada:'Cancelada' };
// 08/12 teste grátis (visual B): durante o teste ou com ele vencido, Minha Assinatura abre nos 3 cartões de plano.
const ASSINATURA_PLANOS = [
  { id:'balcao', nome:'Balcão', preco:149, desc:'Caixa, ficha, cozinha, produtos, estoque, relatórios' },
  { id:'salao', nome:'Salão', preco:299, desc:'+ comandas, garçom, financeiro, fiado, NFC-e', destaque:true },
  { id:'clube', nome:'Clube', preco:499, desc:'+ cobrança automática do fiado e WhatsApp' }
];
let assinaturaTrocarPlano = false;
function assinaturaData(iso){ return iso ? String(iso).slice(0,10).split('-').reverse().join('/') : '—'; }
async function assinaturaChamar(acao){
  const r = await supabaseClient.functions.invoke('mensalidade', { body:{ acao } });
  if(r.error){ let j = null; try { j = await r.error.context.json(); } catch(e){} throw new Error((j && j.error) || 'Não foi possível falar com o servidor. Tente de novo.'); }
  return r.data;
}
async function openSubscriptionView(){
  activeRibbonAction = 'Minha Assinatura'; renderRibbonToolbar();
  openModal('Minha Assinatura', '<div class="assin"><p class="assin-sub">Carregando…</p></div>');
  if(typeof planoInfoAtualizar==='function') planoInfoAtualizar(); // 08/12: pagou com o sistema aberto: destrava
  try { assinaturaDados = await assinaturaChamar('minha'); }
  catch(e){ assinaturaDados = null; const b = document.querySelector('#modalRoot .assin'); if(b) b.innerHTML = `<p>${h(e.message)}</p>`; return; }
  renderAssinatura();
}
function assinaturaPlanosHtml(d){
  const cartoes = ASSINATURA_PLANOS.map(p=>`<div class="assin-plano${p.destaque?' assin-plano-destaque':''}" data-plano="${p.id}">
      ${p.destaque?'<span class="assin-plano-tag">MAIS ESCOLHIDO</span>':''}<b class="assin-plano-nome">${h(p.nome)}</b><span class="assin-plano-preco">R$ ${p.preco}<small>/mês</small></span>
      <span class="assin-plano-desc">${h(p.desc)}</span>
      <button class="btn ${p.destaque?'btn-primary':''}" onclick="assinaturaEscolher(${jsArg(p.id)})">Escolher</button></div>`).join('');
  const fim = d.situacao==='teste' && d.testeAte ? `<p class="assin-sub">Seu teste grátis vai até ${assinaturaData(d.testeAte)}.</p>` : '';
  return `<div class="assin"><h3 class="assin-tit">Escolha seu plano</h3>${fim}<div class="assin-planos">${cartoes}</div>
    <p class="assin-sub">Depois de escolher: Pix ou cartão. Libera na hora.</p><div class="row cmd-mt12"><button class="btn" onclick="closeModal()">Fechar</button></div></div>`;
}
const assinaturaEscolher = singleFlight('assinatura-escolher', async function(plano){
  const { error } = await supabaseClient.rpc('assinatura_escolher_plano', { p_plano: plano });
  if(error){ toast('Não foi possível escolher o plano agora. Tente de novo.', 'erro'); return; }
  assinaturaTrocarPlano = false;
  try { assinaturaDados = await assinaturaChamar('minha'); } catch(e){ toast(e.message, 'erro'); return; }
  if(state.planoInfo) state.planoInfo.plano = plano;
  renderAssinatura();
});
function renderAssinatura(pix){
  const d = assinaturaDados || {}; const box = document.querySelector('#modalRoot .assin') || null;
  let html;
  // 08/12 (revisão): convidado antigo em 'teste' sem data continua como antes (sem cartões de plano).
  const emTeste = d.situacao==='teste_vencido' || (d.situacao==='teste' && !!d.testeAte);
  if(emTeste && (assinaturaTrocarPlano || !['balcao','salao','clube'].includes(d.plano))){
    html = assinaturaPlanosHtml(d);
  } else if(!d.cobranca){
    html = `<div class="assin"><p class="assin-linha"><b>${h(d.nomePlano || 'Plano')}</b> · ${h(ASSINATURA_SITUACAO[d.situacao] || 'Sem cobrança')}</p><p class="assin-sub">Este estabelecimento não tem mensalidade no sistema.</p><div class="row cmd-mt12"><button class="btn" onclick="closeModal()">Fechar</button></div></div>`;
  } else {
    const sit = ASSINATURA_SITUACAO[d.situacao] || d.situacao;
    const ab = d.aberta;
    const corpoPix = pix ? `<div class="assin-pix"><div class="assin-qr">${pix.pixQr ? `<img alt="QR do Pix" width="200" height="200" src="data:image/png;base64,${h(pix.pixQr)}">` : ''}</div>
        <label class="assin-sub" for="assinPixCopia">Pix copia e cola</label><textarea id="assinPixCopia" class="input" rows="3" readonly>${h(pix.pixCopia)}</textarea>
        <button class="btn btn-block" onclick="assinaturaCopiar()">Copiar código</button>
        <p class="assin-sub">Depois de pagar, o sistema confirma sozinho em alguns minutos.</p></div>` : '';
    html = `<div class="assin">
      <dl class="assin-dados">
        <div><dt>Plano</dt><dd>${h(d.nomePlano)}</dd></div>
        <div><dt>Mensalidade</dt><dd>${fmt((d.valorCentavos||0)/100)}</dd></div>
        <div><dt>Vencimento</dt><dd>${assinaturaData(d.venceEm)}</dd></div>
        <div><dt>Situação</dt><dd class="assin-sit assin-${h(d.situacao)}">${h(sit)}</dd></div>
        <div><dt>Forma</dt><dd>${d.cartaoAtivo ? 'Cartão (cobrança automática)' : 'Pix'}</dd></div>
      </dl>
      ${emTeste ? `<p class="assin-sub">${d.situacao==='teste_vencido' ? 'Seu teste grátis acabou. Pague para liberar na hora.' : 'Pagando agora, o plano começa hoje.'} <button type="button" class="ts-link assin-trocar" onclick="assinaturaTrocarPlano=true;renderAssinatura()">Trocar plano</button></p>` : ''}
      ${d.situacao==='suspensa' ? '<p class="assin-alerta">Os recursos do plano estão travados até o pagamento. O caixa e a ficha continuam funcionando.</p>' : ''}
      ${d.situacao==='atrasada' ? `<p class="assin-alerta">A mensalidade venceu. Sem pagamento, os recursos do plano travam ${d.toleranciaDias} dias depois do vencimento.</p>` : ''}
      ${!d.pagamentoLigado ? '<p class="assin-sub">O pagamento online ainda não foi ligado. Fale com o Commandah.</p>' : ''}
      ${corpoPix}
      <div class="row cmd-mt12">
        ${d.pagamentoLigado && !pix && !d.cartaoAtivo ? `<button class="btn btn-primary" onclick="assinaturaPix()">${ab ? 'Pagar ' + fmt(ab.valorCentavos/100) + ' com Pix' : 'Pagar com Pix'}</button>` : ''}
        ${d.pagamentoLigado && !d.cartaoAtivo ? '<button class="btn" onclick="assinaturaCartao()">Cobrar todo mês no cartão</button>' : ''}
        <button class="btn" onclick="closeModal()">Fechar</button>
      </div></div>`;
  }
  if(box) box.outerHTML = html;
}
const assinaturaPix = singleFlight('assinatura-pix', async function(){
  try { renderAssinatura(await assinaturaChamar('pix')); }
  catch(e){ toast(e.message, 'erro'); }
});
const assinaturaCartao = singleFlight('assinatura-cartao', async function(){
    try {
      const r = await assinaturaChamar('cartao');
      if(r && r.link && /^https:\/\/([a-z0-9-]+\.)*mercadopago\.com(\.br)?\//.test(r.link)) window.open(r.link, '_blank', 'noopener');
      else toast('O Mercado Pago não devolveu o link. Tente de novo.', 'erro');
    } catch(e){ toast(e.message, 'erro'); }
});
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
  el.querySelector('button').addEventListener('click', openSubscriptionView);
  root.appendChild(el); if(typeof applyTopBannerOffset==='function') applyTopBannerOffset();
}
// 08/12 teste grátis (visual B): pílula "Teste grátis: faltam N dias · Escolher plano" durante o teste (amarela a
// partir de 4 dias do fim) e faixa roxa "Seu teste grátis acabou" com ele vencido. O clube (isento) não vê nada.
function assinaturaTeste(){
  const info = state.planoInfo; const root = document.getElementById('localModeRoot');
  if(!root || !info) return;
  root.querySelectorAll('.teste-pilula,.teste-faixa').forEach(el=>el.remove());
  if(info.situacao==='teste'){
    const n = testeDiasRestantes(); if(n===null) return;
    const el = document.createElement('button');
    el.type = 'button'; el.className = 'teste-pilula' + (n<=4 ? ' teste-perto' : '');
    el.textContent = 'Teste grátis: faltam ' + n + (n===1 ? ' dia' : ' dias') + (isAdminUser() ? ' · Escolher plano' : '');
    if(isAdminUser()) el.addEventListener('click', openSubscriptionView); else el.disabled = true;
    root.appendChild(el);
  } else if(info.situacao==='teste_vencido'){
    const el = document.createElement('div');
    el.className = 'teste-faixa'; el.setAttribute('role','alert');
    el.innerHTML = '<b class="teste-faixa-tit">Seu teste grátis acabou — escolha um plano para continuar.</b><span class="teste-faixa-sub">Seus dados estão salvos</span>';
    if(isAdminUser()){ const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-sm'; b.textContent = 'Escolher plano'; b.addEventListener('click', openSubscriptionView); el.appendChild(b); }
    root.appendChild(el);
    // Só consulta: entra direto em Relatórios (a tela do caixa ofereceria "Abrir caixa", que o servidor recusa).
    if(typeof openConfigCentral==='function' && currentUser && currentUser.role!=='cozinha'){ try { openConfigCentral('relatorios'); } catch(e){} }
  }
  if(typeof applyTopBannerOffset==='function') applyTopBannerOffset();
}
