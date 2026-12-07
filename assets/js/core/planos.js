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
  'Mesas/Comandas':'comandas', 'Mobile':'garcom', 'Vendas dos Garçons':'garcom',
  'Contas a Pagar':'financeiro', 'Contas a Receber':'financeiro', 'Categoria de Contas':'financeiro', 'Contas Bancárias':'financeiro',
  'Resumo Financeiro':'financeiro', 'DRE Simplificado':'financeiro', 'Entradas e Saídas':'financeiro', 'Posição por Data':'financeiro',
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
  const nivel = planoNivel(); if(nivel===null) return true;
  // 06/12 (mensalidade): assinatura suspensa ou cancelada trava os recursos pagos (igual a plano_libera).
  if(['suspensa','cancelada'].includes(state.planoInfo.situacao)) return false;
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
