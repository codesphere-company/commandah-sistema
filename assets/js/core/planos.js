/* ============ PLANOS E RECURSOS ============ */
// Trava por plano (06/12/2026, decisão do dono; plano estratégico item 2). Mesma regra de public.plano_libera
// (migration 20261228000000_planos_recursos): mude os dois juntos.
//   Balcão: caixa, ficha, cozinha, produtos, estoque, relatórios, cardápio digital, painéis.
//   Salão:  + comandas, app do garçom, financeiro, fiado simples, delivery e NFC-e.
//   Clube:  + cota/cobrança automática (Pix do fiado, Cobranças) e WhatsApp incluso.
//   Adicionais em qualquer plano: NFC-e (Balcão), WhatsApp, TEF, caixa extra.
// O item travado continua no menu, com o selo do plano; tocar abre "Disponível no plano X" com o WhatsApp
// do Commandah. Plano desconhecido (isento, teste, pro) ou sem informação: libera tudo (nunca trava o clube por
// falha de rede). NFC-e, WhatsApp e TEF também são travados no servidor.
// WhatsApp comercial do Commandah (só dígitos, com 55). Vazio = o aviso oferece o e-mail contato@.
const COMMANDAH_WHATSAPP = '5544997138363'; // 06/12: número informado pelo dono
const PLANO_NIVEL = { balcao:0, padrao:0, salao:1, clube:2 };
const PLANO_NOME = { balcao:'Balcão', salao:'Salão', clube:'Clube' };
const RECURSOS_DO_PLANO = {
  comandas:{ plano:'salao', nome:'Mesas e comandas' },
  garcom:{ plano:'salao', nome:'App do garçom' },
  financeiro:{ plano:'salao', nome:'Financeiro' },
  fiado:{ plano:'salao', nome:'Fiado' },
  delivery:{ plano:'salao', nome:'Delivery e agendados' },
  nfce:{ plano:'salao', adicional:'nfce', nome:'Nota fiscal (NFC-e)' },
  cobranca:{ plano:'clube', nome:'Cobrança automática do fiado' },
  whatsapp:{ plano:'clube', adicional:'whatsapp', nome:'WhatsApp' },
  tef:{ adicional:'tef', nome:'Maquininha integrada (TEF)' }
};
// Itens do menu (pelo nome) que dependem de um recurso.
const RECURSO_DO_ITEM = {
  'Mesas/Comandas':'comandas', 'Mesas':'comandas', 'Comandas':'comandas', 'Mobile':'garcom', 'Vendas dos Garçons':'garcom',
  'Contas a Pagar':'financeiro', 'Contas a Receber':'financeiro', 'Categoria de Contas':'financeiro', 'Contas Bancárias':'financeiro',
  'Resumo Financeiro':'financeiro', 'DRE Simplificado':'financeiro', 'Entradas e Saídas':'financeiro', 'Posição por Data':'financeiro', 'Estoque do Período':'financeiro',
  'Conta Corrente (Fiado)':'fiado', 'Conta do Cliente':'fiado',
  'Fila de Atendimento':'delivery', 'Agendados':'delivery', 'Delivery':'delivery',
  'NFC-e (nota fiscal)':'nfce', 'Cupons Fiscais':'nfce', 'Exportar para o Contador':'nfce',
  'Pix Online':'cobranca', 'Cobranças':'cobranca',
  'WhatsApp':'whatsapp', 'TEF':'tef'
};
// Nível do plano do estabelecimento; null = libera tudo.
function planoNivel(){
  const info = state && state.planoInfo;
  if(!info || !info.plano) return null;
  return Object.prototype.hasOwnProperty.call(PLANO_NIVEL, info.plano) ? PLANO_NIVEL[info.plano] : null;
}
function recursoLiberado(recurso){
  const def = RECURSOS_DO_PLANO[recurso]; if(!def) return true;
  if(planoSoConsulta()) return false; // 08/12 teste vencido (igual a plano_libera)
  const nivel = planoNivel(); if(nivel===null) return true;
  // 06/12 (mensalidade): assinatura suspensa ou cancelada trava os recursos pagos (igual a plano_libera).
  if(['suspensa','cancelada'].includes(state.planoInfo.situacao)) return false;
  if(state.planoInfo.situacao==='teste') return true; // 08/12: os 14 dias liberam tudo, mesmo com o plano já escolhido (igual a plano_libera)
  if(def.plano && nivel >= PLANO_NIVEL[def.plano]) return true;
  const adic = (state.planoInfo && Array.isArray(state.planoInfo.adicionais)) ? state.planoInfo.adicionais : [];
  return !!(def.adicional && adic.includes(def.adicional));
}
function recursoDoItem(it){ return it && (it.recurso || RECURSO_DO_ITEM[it.label]) || ''; }
// Selo curto do item travado: "Plano Salão", "Plano Clube" ou "Adicional".
function planoSuspenso(){ return !!(state.planoInfo && ['suspensa','cancelada'].includes(state.planoInfo.situacao) && planoNivel()!==null); }
function seloDoPlano(recurso){
  if(planoSuspenso()) return 'Suspenso';
  const def = RECURSOS_DO_PLANO[recurso] || {};
  return def.plano ? 'Plano ' + PLANO_NOME[def.plano] : 'Adicional';
}
function avisoDoPlano(recurso){
  const def = RECURSOS_DO_PLANO[recurso]; if(!def) return;
  if(planoSuspenso()){
    openModal(def.nome, `<p class="plano-aviso">A assinatura do Commandah está suspensa por falta de pagamento, e ${h(def.nome)} fica travado até a mensalidade ser paga.</p>
      <p class="plano-aviso-sub">O caixa e a ficha continuam funcionando. Pagando, libera na hora.</p>
      <div class="row cmd-mt12 plano-acoes"><button class="btn" onclick="closeModal()">Agora não</button><button class="btn btn-primary" onclick="openSubscriptionView()">Pagar a mensalidade</button></div>`);
    return;
  }
  const onde = def.plano ? `no plano <b>${h(PLANO_NOME[def.plano])}</b>` + (def.adicional ? ' ou como adicional' : '') : 'como adicional, em qualquer plano';
  const atual = state.planoInfo && PLANO_NOME[state.planoInfo.plano] ? ` Hoje o seu plano é o <b>${h(PLANO_NOME[state.planoInfo.plano])}</b>.` : '';
  const texto = encodeURIComponent('Olá! Quero liberar ' + def.nome + ' no Commandah.');
  const contato = COMMANDAH_WHATSAPP
    ? `<a class="btn btn-primary" href="https://wa.me/${COMMANDAH_WHATSAPP}?text=${texto}" target="_blank" rel="noopener">Falar no WhatsApp</a>`
    : `<a class="btn btn-primary" href="mailto:contato@commandah.com.br?subject=${texto}">Falar com o Commandah</a>`;
  openModal(def.nome, `<p class="plano-aviso">${h(def.nome)} está disponível ${onde}.${atual}</p>
    <p class="plano-aviso-sub">Fale com a gente para liberar. A mudança vale na hora, sem perder nada do que já está cadastrado.</p>
    <div class="row cmd-mt12 plano-acoes"><button class="btn" onclick="closeModal()">Agora não</button>${contato}</div>`);
}

// ---------- Teste grátis (08/12/2026, visual B) ----------
// 'teste_vencido' = só consulta: o menu deixa só Relatórios (ver e exportar) e Minha Assinatura; o resto fica no
// menu com o selo "Escolha um plano". O servidor recusa gravar (gatilho trava_teste_vencido).
// 11/12 (dono): assinatura cancelada também fica só consulta (dados salvos), até escolher um plano e pagar.
function planoSoConsulta(){ return !!(state && state.planoInfo && ['teste_vencido','cancelada'].includes(state.planoInfo.situacao)); }
// Dias que faltam (Brasília). null = não está em teste com data.
function testeDiasRestantes(){
  const i = state && state.planoInfo;
  if(!i || i.situacao!=='teste' || !i.teste_ate) return null;
  const hoje = new Date(Date.now() - 3*3600000).toISOString().slice(0,10);
  return Math.max(0, Math.round((Date.parse(String(i.teste_ate).slice(0,10)) - Date.parse(hoje)) / 86400000));
}
let itensConsultaCache = null;
function itemLiberadoNaConsulta(it){
  if(!it) return false;
  if(it.label==='Minha Assinatura' || it.label==='Ajuda') return true;
  if(!itensConsultaCache){
    const rel = (typeof RIBBON_TABS!=='undefined' ? RIBBON_TABS : []).find(t=>t.id==='relatorios');
    itensConsultaCache = new Set(rel ? (rel.groups||[]).flatMap(g=>(g.items||[]).map(x=>x.label)) : []);
  }
  return itensConsultaCache.has(it.label);
}
// 08/12 (revisão): relê o plano sem recarregar (a cada 5 min no ciclo de 30 s, ao abrir Minha Assinatura e quando
// o servidor recusa gravar). Pagou: destrava; o teste venceu com o sistema aberto: faixa e menu só consulta.
async function planoInfoAtualizar(){
  if(typeof isCloudMode!=='function' || !isCloudMode() || !supabaseClient) return false;
  let novo = null;
  try { const r = await supabaseClient.rpc('meu_plano_info'); if(r && !r.error) novo = r.data; } catch(e){}
  if(!novo) return false;
  const a = state.planoInfo || {};
  const mudou = ['plano','situacao','teste_ate','vence_em','cancelar_em','troca_em','plano_proximo'].some(k=>String(a[k]||'')!==String(novo[k]||'')) || JSON.stringify(a.adicionais||[])!==JSON.stringify(novo.adicionais||[]);
  if(!mudou) return false;
  state.planoInfo = novo; itensConsultaCache = null;
  try { renderRibbonTabs(); renderRibbonToolbar(); } catch(e){}
  if(typeof assinaturaFaixa==='function') assinaturaFaixa(); // chama assinaturaTeste (pílula/faixa do teste)
  return true;
}
// Erro do servidor ao gravar: TESTE_VENCIDO vira o aviso do teste (em vez da faixa genérica de falha ao salvar).
function planoErroDeGravacao(e){
  const msg = String((e && (e.message || e.details)) || e || '');
  const cancelada = /ASSINATURA_CANCELADA/.test(msg);
  if(!cancelada && !/TESTE_VENCIDO/.test(msg)) return false;
  planoInfoAtualizar().finally(()=>{ if(state.planoInfo) state.planoInfo.situacao = cancelada ? 'cancelada' : 'teste_vencido'; avisoTesteAcabou(); });
  return true;
}
function avisoTesteAcabou(){
  const cancelada = !!(state.planoInfo && state.planoInfo.situacao==='cancelada');
  openModal(cancelada ? 'Sua assinatura foi cancelada' : 'Seu teste grátis acabou', `<p class="plano-aviso">${cancelada ? 'Escolha um plano para voltar a usar o Commandah.' : 'Escolha um plano para continuar usando o Commandah.'} Seus dados estão salvos.</p>
    <p class="plano-aviso-sub">Enquanto isso, dá para ver e exportar tudo em Relatórios.</p>
    <div class="row cmd-mt12 plano-acoes"><button class="btn" onclick="closeModal()">Agora não</button>${isAdminUser() ? '<button class="btn btn-primary" onclick="openSubscriptionView()">Escolher plano</button>' : ''}</div>`);
}
