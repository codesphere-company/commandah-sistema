/* ============ MODELO DA FICHA (t217, 01/11) ============
   Pedido do dono: "preciso poder configurar tudo na ficha de impressão: um lugar na
   configuração onde possa colocar e tirar campos". Em Configurações › Impressoras ›
   Modelo da ficha cada campo liga/desliga, muda de ordem e pode sair grande ou em
   negrito, com a ficha desenhada ao lado (80 ou 58 mm).
   Também saem aqui os adicionais e a observação do item ("sem cebola"), que só a tela
   da cozinha mostrava.
   Compatibilidade (fotos de 01/11): a Bematech MP-4200 da cozinha imprimia com a letra
   pequena de fábrica e a App-tech Q851L (churrasqueira, bar, caixa) ignorava o GS ! da
   letra grande. Por padrão a ficha pede a fonte A (ESC M 0) e manda a letra grande pelos
   dois comandos (ESC ! e GS !).
   A ficha vira uma lista de linhas ({label, value, size, bold} ou {sep}); daí sai o
   ESC/POS (impressora de rede), o texto simples (impressora do Windows) e o HTML (prévia
   e janela "Imprimir aqui"), todos com a mesma quebra de linha.
   Configuração em state.settings.ticketConfig (campos novos convivem com os antigos:
   nomeProdutoTamanho, entregaDestaque, mostrarPrecoProducao). */
const FICHA_CAMPOS = [
  { k:'estacao',    n:'Estação (título)',     def:{ on:true, negrito:true } },
  { k:'pedido',     n:'Número do pedido',     def:{ on:true } },
  { k:'datahora',   n:'Data e horário',       def:{ on:true } },
  { k:'cota',       n:'Cota',                 def:{ on:true } },
  { k:'nome',       n:'Nome do cliente',      def:{ on:true } },
  { k:'lancadoPor', n:'Quem lançou',          def:{ on:true } },
  { k:'origem',     n:'Origem do pedido',     def:{ on:false } },
  // Dono (01/11): "pra onde vai" é a última linha antes dos produtos e um pouco maior.
  { k:'praOnde',    n:'Pra onde vai',         def:{ on:true, negrito:true, tamanho:'alto' } },
  { k:'produtos',   n:'Produtos',             def:{ on:true }, fixed:true },
  { k:'total',      n:'Total',                def:{ on:true } }
];
// alto = altura dupla e largura normal (ESC ! 0x10): cabe a mesma quantidade de letras na linha.
const FICHA_TAMANHOS = { normal:'Normal', alto:'Um pouco maior', grande:'Grande (2x)' };
const FICHA_HINT = {
  cota:'Sem sócio sai "FICHA".', nome:'Sem nome sai "Consumidor não identificado".',
  praOnde:'Sem local sai "RETIRAR NO BALCÃO". Não sai no comprovante do caixa.',
  lancadoPor:'Não sai no comprovante do caixa.', origem:'Caixa, App do Garçom...',
  total:'Só quando a ficha mostra preço.', pedido:'Logo antes de "Data e horário", os dois dividem a linha.'
};
// Sem sócio sai "Cota: FICHA"; sem nome, "Consumidor não identificado"; sem local, "Retirar no balcão" (t216).
const TICKET_ANON_NAMES = ['', 'cliente avulso', 'cliente', 'avulso', 'consumidor'];
function usuarioDaImpressao(id, nome){
  const users = (state && state.users) || [];
  const u = (id && users.find(x=>x.id===id)) || (nome && users.find(x=>x.name===nome));
  return (u && String(u.username||'').trim()) || String(nome||'').trim();
}
function ticketFields(who, cota, local, items){
  const name = String(who||'').trim();
  // 30/11: sai o usuário (login), não o nome completo. O item guarda o nome; acha o colaborador pelo id ou pelo nome.
  const it = (items||[]).find(i=>i && (i.addedBy || i.addedById));
  const lancou = it ? usuarioDaImpressao(it.addedById, it.addedBy) : usuarioDaImpressao(currentUser&&currentUser.id, currentUser&&currentUser.name);
  return {
    cota: String(cota||'').trim() || 'FICHA',
    nome: TICKET_ANON_NAMES.includes(name.toLowerCase()) ? 'Consumidor não identificado' : name,
    lancadoPor: lancou,
    praOnde: String(local||'').trim() || 'Retirar no balcão'
  };
}
// Junta o que está salvo com os campos que existem (campo novo entra na posição de fábrica).
function fichaConfig(raw){
  const c = raw || (state.settings && state.settings.ticketConfig) || {};
  const campos = [];
  (Array.isArray(c.campos) ? c.campos : []).forEach(s=>{
    const d = FICHA_CAMPOS.find(f=>f.k===(s&&s.k));
    if(d && !campos.some(x=>x.k===d.k)) campos.push({ k:d.k, on: d.fixed ? true : s.on!==false, tamanho: FICHA_TAMANHOS[s.tamanho] ? s.tamanho : (s.grande ? 'grande' : 'normal'), negrito:!!s.negrito });
  });
  FICHA_CAMPOS.forEach((d, idx)=>{
    if(campos.some(x=>x.k===d.k)) return;
    const v = { k:d.k, on: d.fixed ? true : !!d.def.on, tamanho: d.def.tamanho || 'normal', negrito:!!d.def.negrito };
    if(d.k==='praOnde' && c.entregaDestaque===false) v.negrito = false; // opção antiga
    campos.splice(Math.min(idx, campos.length), 0, v);
  });
  return {
    campos,
    nomeProdutoTamanho: ['normal','grande','extra'].includes(c.nomeProdutoTamanho) ? c.nomeProdutoTamanho : 'grande',
    mostrarPrecoProducao: !!c.mostrarPrecoProducao,
    mostrarAdicionais: c.mostrarAdicionais!==false,
    mostrarObs: c.mostrarObs!==false,
    fonteA: c.fonteA!==false,
    letraGrandeDupla: c.letraGrandeDupla!==false,
    // Teste prático 15/11 (dono): adicionais "um pouco maiores" por padrão (altura dupla, ESC ! 0x10).
    tamanhoAdicionais: FICHA_TAMANHOS[c.tamanhoAdicionais] ? c.tamanhoAdicionais : 'alto',
    // Teste prático 15/11: a Bematech da cozinha imprimia o "!" do GS !. Ligado, a letra grande vai
    // só pelo ESC ! 0x30 (e o 3x vira 2x, que é o máximo do ESC !).
    semGsExclamacao: !!c.semGsExclamacao,
    // 30/11 (dono): sobra de papel em cima em todas as impressoras e a Bematech MP-4200 sem cortar.
    // avancar = GS V B 0 (a impressora avança só até a guilhotina e corta; padrão novo);
    // padrao = 3 linhas + GS V 0 (o que era até 30/11); bema = Bematech em ESC/Bema (4 linhas + ESC m).
    corte: ['avancar','padrao','bema'].includes(c.corte) ? c.corte : 'avancar',
    // 01/12 (dono): a Bematech da cozinha (ESC/Bema) seguia sem cortar e com o texto parado antes da guilhotina.
    // Corte por impressora: { "<ip ou nome no Windows>": { modo, linhas } }; sem entrada, vale o corte geral.
    cortePorImpressora: fichaCortesValidos(c.cortePorImpressora),
    // 04/12 (dono): observação maior, preço na linha e separação entre produtos. Os padrões repetem a ficha de antes.
    tamanhoObs: FICHA_TAMANHOS[c.tamanhoObs] ? c.tamanhoObs : 'normal',
    tamanhoObsPedido: FICHA_TAMANHOS[c.tamanhoObsPedido] ? c.tamanhoObsPedido : 'normal',
    precoLinha: ['nao','total','detalhe'].includes(c.precoLinha) ? c.precoLinha : 'total',
    separarProdutos: !!c.separarProdutos,
    // 10/12 (dono, modelo C aprovado): "destaque" = mesa invertida, cliente e cota no topo e os acompanhamentos de cada
    // item numa caixa. "classico" = a lista de campos de antes. O comprovante do caixa sai sempre no clássico.
    layout: c.layout==='classico' ? 'classico' : 'destaque',
    // 10/12: impressora em ESC/Bema (Bematech da cozinha). Não é gravado: fichaConfigDaImpressora marca pelo corte dela.
    bema: !!c.bema,
    // 10/12 noite (dono): número da ficha no pedido (1/2, 2/2), ao lado da mesa. Vem de printNovoPedidoTickets.
    fracao: typeof c.fracao==='string' ? c.fracao.slice(0, 7) : '',
    corteLinhas: fichaLinhasCorte(c.corteLinhas),
    // Ficha própria de cada impressora (chave = chaveCorteImpressora). Só o Padrão guarda; sem entrada, usa o Padrão.
    porImpressora: raw ? {} : fichaPorImpressoraValidos(c.porImpressora)
  };
}
function fichaLinhasCorte(v){ const n = Math.round(Number(v)); return v!=null && v!=='' && Number.isFinite(n) && n>=0 && n<=15 ? n : null; }
function fichaPorImpressoraValidos(raw){
  const out = {};
  if(raw && typeof raw==='object') Object.keys(raw).forEach(k=>{ if(String(k).trim() && raw[k] && typeof raw[k]==='object') out[k] = raw[k]; });
  return out;
}
// 04/12: modelo da impressora de destino (ficha própria, se tiver; senão o Padrão).
function fichaConfigDaImpressora(imp){
  const padrao = fichaConfig();
  const k = imp ? chaveCorteImpressora(imp.ip, imp.osName) : '';
  const proprio = k && padrao.porImpressora[k];
  const cfg = proprio ? fichaConfig(proprio) : padrao;
  // 10/12: corte ESC/Bema = Bematech em modo de fábrica; a ficha Destaque troca o invertido da mesa por uma caixa.
  const modo = proprio ? cfg.corte : ((padrao.cortePorImpressora[k]||{}).modo || padrao.corte);
  return modo==='bema' ? Object.assign({}, cfg, { bema:true }) : cfg;
}
/* Escolha junto do nome (pedido do dono em 15/11): a escolha entra no nome grande
   ("1x AGUA COM GAS - 1 copo") e sai da lista de adicionais. Quem decide é opcoesJuntoDoNome
   (core/opcoes.js: marca "Na ficha" do grupo; no automático, grupo de escolha única), com o cadastro
   atual (state.complementos e state.products). Devolve null quando nada vai no nome. */
function fichaJuntoDoNome(it){
  const j = opcoesJuntoDoNome(it, state.complementos, state.products);
  return j ? { sufixo: j.nomes.join(' '), extras: j.extras } : null;
}
/* Na tela (histórico da comanda e garçom), a mesma escolha vai no nome: "AGUA · COM GAS". */
function itemNomeTela(it){
  const j = it && it.customization ? opcoesJuntoDoNome(it, state.complementos, state.products) : null;
  return String(it && it.name || '') + (j ? ' · ' + j.nomes.join(' · ') : '');
}
// Adicionais que não foram para o nome (linhas), como o customizationLines.
function itemExtrasTela(it){
  const j = it && it.customization ? opcoesJuntoDoNome(it, state.complementos, state.products) : null;
  return j ? j.extras : customizationLines(it);
}
// Tudo o que vai embaixo do nome na tela: adicionais e a observação. Item sem opções no formato novo
// mostra o texto antigo (item.notes) como estava.
function itemDetalhesTela(it){
  if(!it) return [];
  const c = it.customization;
  if(c && c.v===2){ const n = String(c.notes||'').trim(); return itemExtrasTela(it).concat(n ? ['Obs.: '+n] : []); }
  return it.notes ? [String(it.notes)] : [];
}
function buildTicketLines(who, cota, local, estacao, items, orderNumber, payLines, footer, cfg, precoDetalhe){
  const c = fichaConfig(cfg), f = ticketFields(who, cota, local, items), isCaixa = estacao==='caixa';
  // 06/12 (pedido do dono): a conta impressa para o cliente sempre mostra o preço de cada produto (2 x R$ 8,00 = R$ 16,00),
  // seja qual for o "Preço na linha" da ficha.
  if(precoDetalhe) c.precoLinha = 'detalhe';
  const showPrices = isCaixa || c.mostrarPrecoProducao;
  const L = [];
  // Separadores seguidos viram um só (o mais forte).
  const sep = ch=>{ const last = L[L.length-1]; if(last && last.sep){ if(ch==='='||ch==='*') last.sep = ch; return; } L.push({ sep:ch }); };
  const txt = (label, value, o, extra)=>L.push(Object.assign({ label, value:String(value==null?'':value), size:o&&o.tamanho==='grande'?2:1, tall:!!(o&&o.tamanho==='alto'), bold:!!(o&&o.negrito) }, extra||{}));
  const quando = new Date().toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).replace(',','');
  const total = (items||[]).reduce((a,i)=>a+(Number(i.price)||0)*(Number(i.qty)||0), 0);
  const prodSize = { normal:1, grande:2, extra:3 }[c.nomeProdutoTamanho] || 2;
  const on = c.campos.filter(x=>x.on);
  if(c.layout==='destaque' && !isCaixa) return fichaLinhasDestaque(c, f, estacao, items, orderNumber, quando, showPrices, total, prodSize, L, sep, txt);
  sep('=');
  for(let i=0; i<on.length; i++){
    const x = on[i];
    if(x.k==='estacao'){ txt('', isCaixa ? 'COMPROVANTE DE VENDA' : String(estacaoLabel(estacao)||estacao||'').toUpperCase(), x); sep('='); }
    else if(x.k==='pedido'){
      const p = 'Pedido'+(orderNumber ? ' #'+orderNumber : ''), next = on[i+1];
      if(next && next.k==='datahora' && (x.tamanho||'normal')==='normal' && (next.tamanho||'normal')==='normal'){ txt('', p, { negrito: x.negrito||next.negrito }, { right:quando }); i++; }
      else txt('', p, x);
    }
    else if(x.k==='datahora') txt('', quando, x);
    if((x.k==='pedido' || x.k==='datahora') && on[i+1] && ['cota','nome','lancadoPor','praOnde','origem'].includes(on[i+1].k)) sep('-'); // como no modelo aprovado (t216)
    else if(x.k==='cota') txt('Cota: ', f.cota, x);
    else if(x.k==='nome') txt('Nome: ', f.nome, x);
    else if(x.k==='lancadoPor'){ if(!isCaixa && f.lancadoPor) txt('Lançado por: ', f.lancadoPor, x); }
    else if(x.k==='praOnde'){ if(!isCaixa) txt('Pra onde: ', f.praOnde.toUpperCase(), x); }
    else if(x.k==='origem'){ const o = currentUser && currentUser.origem; if(o) txt('Origem: ', origemLabel(o), x); }
    else if(x.k==='total'){ if(showPrices) txt('TOTAL: ', fmt(total), x); }
    else if(x.k==='produtos'){
      sep('-');
      const addSize = c.tamanhoAdicionais==='grande' ? 2 : 1, addTall = c.tamanhoAdicionais==='alto';
      const obsSize = c.tamanhoObs==='grande' ? 2 : 1, obsTall = c.tamanhoObs==='alto';
      (items||[]).forEach((it, idx)=>{
        if(idx && c.separarProdutos) sep('-');
        const junto = fichaJuntoDoNome(it);
        // 15/11: " - " e não " — " (a térmica imprimia "?" no lugar do travessão).
        L.push({ label:'', value: itemQtyLabel(it)+' '+it.name+(junto ? ' '+junto.sufixo : '')+(Number(it.copos)>0 ? ' - '+it.copos+' copo'+(Number(it.copos)===1?'':'s') : ''), size:prodSize, bold:false });
        if(c.mostrarAdicionais && typeof kitchenItemExtras==='function') (junto ? junto.extras : kitchenItemExtras(it)).forEach(e=>L.push({ label:'  + ', value:e, size:addSize, tall:addTall, bold:false }));
        if(c.mostrarObs && typeof kitchenItemNote==='function'){ const n = kitchenItemNote(it); if(n) L.push({ label:'  OBS: ', value:n, size:obsSize, tall:obsTall, bold:true }); }
        if(showPrices && c.precoLinha!=='nao'){
          const q = Number(it.qty)||0, p = Number(it.price)||0;
          // 04/12: "detalhe" mostra a conta (10 x R$ 8,00 = R$ 80,00); "x" e não "×", que a térmica não tem.
          L.push({ label:'', value: c.precoLinha==='detalhe' && !it.weight ? q+' x '+fmt(p)+' = '+fmt(p*q) : fmt(p*q), size:1, bold:false });
        }
      });
      fichaFimDosProdutos(c, items, L, sep);
      sep('-');
    }
  }
  // Comprovante: formas de pagamento, troco e texto de rodapé (só o printCaixaReceipt passa).
  if(payLines && payLines.length){ sep('-'); payLines.forEach(l=>L.push({ label:'', value:l, size:1, bold:false })); }
  const rodape = String(footer||'').trim();
  if(rodape){ sep('-'); rodape.split('\n').forEach(l=>L.push({ label:'', value:l, size:1, bold:false })); }
  sep('=');
  return L;
}
// Observação do pedido, SEGURAR e LEVAR JUNTO: iguais nos dois modelos da ficha.
function fichaFimDosProdutos(c, items, L, sep){
  // 01/12: observação do pedido (garçom, Novo pedido, Adicionar produtos), uma vez por ficha.
  const obsPed = typeof obsPedidoDe==='function' ? obsPedidoDe(items) : '';
  if(obsPed){ sep('-'); L.push({ label:'OBS DO PEDIDO: ', value:obsPed, size:c.tamanhoObsPedido==='grande' ? 2 : 1, tall:c.tamanhoObsPedido==='alto', bold:true }); }
  const segurar = (items||[]).some(i=>i.levarJunto), juntoCom = [...new Set((items||[]).map(i=>i.levarJuntoCom).filter(Boolean))].join(', ');
  if(segurar){ sep('*'); ['*** SEGURAR ***','LEVAR JUNTO','COM A COMIDA'].forEach(t=>L.push({ label:'', value:t, size:2, bold:false })); sep('*'); }
  if(juntoCom){ sep('*'); L.push({ label:'', value:'LEVAR JUNTO:', size:2, bold:false }); L.push({ label:'', value:juntoCom, size:1, bold:false }); L.push({ label:'', value:'(bebida no bar)', size:1, bold:false }); sep('*'); }
}
/* 10/12 (dono, modelo C aprovado na prévia): mesa em letra grande invertida (branco no preto), nome do cliente e a cota
   numa caixa no topo; estação, número e hora numa linha; cada item com acompanhamentos, copos e observação juntos numa
   caixa embaixo dele (item sem nada disso fica sem caixa); "0 copos" não sai. Quem lançou e a data no fim.
   Os liga/desliga dos campos continuam valendo; ordem e tamanho dos campos de cima são os do modelo. */
function fichaLinhasDestaque(c, f, estacao, items, orderNumber, quando, showPrices, total, prodSize, L, sep, txt){
  const ligado = k=>{ const x = c.campos.find(y=>y.k===k); return !x || x.on; };
  // 10/12 noite (dono, fotos das 3 fichas): a estação sobe para o topo, antes da mesa; mesa, nome e cota maiores e com
  // uma linha em branco entre eles. Estação e número em linhas próprias (sem alinhar à direita: na Bematech a linha
  // alta passava do papel e cortava a hora). Bematech em ESC/Bema não tem o invertido (GS B): lá a mesa vai numa caixa.
  // 10/12 noite (dono, foto da Bematech): papel demais na cozinha. Na Bematech (ESC/Bema) sai sem a estação e sem as
  // linhas em branco; o número da ficha no pedido (1/2, 2/2) vai ao lado da mesa, em letra grande e negrito.
  const vazio = ()=>{ if(!c.bema) L.push({ label:'', value:'', size:1, bold:false }); };
  sep('=');
  // 10/12 noite (dono): estação menor no topo; número do pedido e hora saem lá embaixo, junto de quem lançou.
  if(ligado('estacao') && !c.bema){ L.push({ label:'', value:String(estacaoLabel(estacao)||estacao||'').toUpperCase(), size:1, tall:true, bold:true, center:true }); sep('='); }
  const mesa = [ligado('praOnde') ? f.praOnde.toUpperCase() : '', c.fracao].filter(Boolean).join(' - ');
  if(mesa){ vazio(); L.push(c.bema ? { box:[mesa], size:2, bold:true, center:true } : { label:'', value:mesa, size:2, bold:true, center:true, inv:true }); }
  // 10/12 noite (dono): cliente e cota na mesma linha, sem a caixa em volta da cota. Letra alta (2x na altura) para
  // caber numa linha só com nome comprido.
  const quem = [ligado('nome') ? f.nome.toUpperCase() : '', ligado('cota') ? (/^\d/.test(f.cota) ? 'COTA '+f.cota : f.cota) : ''].filter(Boolean).join(' - ');
  if(quem){ vazio(); L.push({ label:'', value:quem, size:1, tall:true, bold:true, center:true }); }
  vazio();
  sep('-');
  const addSize = c.tamanhoAdicionais==='grande' ? 2 : 1, addTall = c.tamanhoAdicionais==='alto';
  (items||[]).forEach((it, idx)=>{
    if(idx && c.separarProdutos) sep('-');
    const junto = fichaJuntoDoNome(it);
    L.push({ label:'', value: itemQtyLabel(it)+' '+it.name+(junto ? ' '+junto.sufixo : ''), size:prodSize, bold:true });
    const caixa = [];
    if(c.mostrarAdicionais && typeof kitchenItemExtras==='function') (junto ? junto.extras : kitchenItemExtras(it)).forEach(e=>caixa.push(String(e)));
    if(Number(it.copos)>0) caixa.push(it.copos+' COPO'+(Number(it.copos)===1?'':'S'));
    if(c.mostrarObs && typeof kitchenItemNote==='function'){ const n = kitchenItemNote(it); if(n) caixa.push('OBS: '+n); }
    if(caixa.length) L.push({ box:caixa, indent:3, size:addSize, tall:addTall, bold:true });
    if(showPrices && c.precoLinha!=='nao'){
      const q = Number(it.qty)||0, p = Number(it.price)||0;
      L.push({ label:'', value: c.precoLinha==='detalhe' && !it.weight ? q+' x '+fmt(p)+' = '+fmt(p*q) : fmt(p*q), size:1, bold:false });
    }
  });
  // 10/12 noite (foto da Bematech): a observação do pedido saía pequena; na ficha Destaque ela sai no mínimo em 2x.
  fichaFimDosProdutos(Object.assign({}, c, { tamanhoObsPedido:'grande' }), items, L, sep);
  sep('-');
  const rod = [ligado('lancadoPor') && f.lancadoPor ? f.lancadoPor : '', ligado('pedido') && orderNumber ? 'PEDIDO #'+orderNumber : '', ligado('datahora') ? quando : ''].filter(Boolean).join(' - ');
  L.push({ label:'', value:rod, size:1, bold:false });
  if(ligado('origem')){ const o = currentUser && currentUser.origem; if(o) L.push({ label:'Origem: ', value:origemLabel(o), size:1, bold:false }); }
  if(ligado('total') && showPrices) txt('TOTAL: ', fmt(total), c.campos.find(y=>y.k==='total'));
  if(!c.bema) sep('='); // 10/12 noite (dono): na Bematech a ficha acaba no rodapé (menos papel até o corte)
  return L;
}
// Caixa de texto (10/12): "+----+" em cima e embaixo e "| texto |" no meio, no tamanho da letra da linha.
// center = caixa só do tamanho do texto, no meio do papel; indent = recuo à esquerda (embaixo do nome do item).
function fichaCaixaRows(l, max){
  const ind = l.center ? 0 : Math.min(l.indent||0, Math.max(0, max-8));
  let larg = max - ind;
  if(l.center) larg = Math.min(max, Math.max(...l.box.map(t=>String(t).length))+4);
  const linhas = [].concat(...l.box.map(t=>fichaWrap(String(t), Math.max(4, larg-4)).map(r=>r.trim())));
  const pad = ' '.repeat(l.center ? Math.max(0, Math.floor((max-larg)/2)) : ind), borda = pad+'+'+'-'.repeat(larg-2)+'+';
  return [borda].concat(linhas.map(r=>pad+'| '+r+' '.repeat(Math.max(0, larg-4-r.length))+' |'), [borda]);
}
// Quebra uma linha em pedaços que cabem no papel (letra grande ocupa 2 ou 3 colunas).
function fichaRows(l, W){
  const max = Math.max(4, Math.floor(W/(l.size||1)));
  if(l.box) return fichaCaixaRows(l, max);
  // 10/12: centralizada (e invertida: um espaço de cada lado do texto, pintado junto).
  if(l.center){ const m = l.inv ? max-2 : max; return fichaWrap((l.label||'')+(l.value||''), m).map(r=>{ r = r.trim(); return ' '.repeat(Math.max(0, Math.floor((m-r.length)/2)))+r; }); }
  const full = (l.label||'') + (l.value||'');
  if(l.right!=null){
    if(full.length + 1 + l.right.length <= max) return [full + ' '.repeat(max-full.length-l.right.length) + l.right];
    return fichaWrap(full, max).concat(fichaWrap(l.right, max));
  }
  return fichaWrap(full, max);
}
function fichaWrap(t, max){
  const rows = []; let cur = '';
  String(t).split('\n').forEach(part=>{
    const lead = (part.match(/^\s*/)||[''])[0]; // mantém o recuo do "  + adicional"
    cur = lead;
    part.trim().split(/\s+/).filter(Boolean).forEach(w=>{
      while(w.length > max){ if(cur.trim()){ rows.push(cur); cur = ''; } rows.push(w.slice(0, max)); w = w.slice(max); }
      if(!w) return;
      if(!cur.trim()) cur = cur + w;
      else if((cur+' '+w).length <= max) cur += ' '+w;
      else { rows.push(cur); cur = w; }
    });
    if(cur.trim()) rows.push(cur);
    cur = '';
  });
  return rows.length ? rows : [''];
}
function ticketLinesToPlain(L, W){
  return L.map(l=>l.sep ? l.sep.repeat(W) : fichaRows(Object.assign({}, l, { size:1 }), W).join('\n')).join('\n') + '\n\n\n';
}
// Fim do papel (30/11): avanço + corte conforme Configurações › Impressoras › Modelo da ficha › Corte do papel.
// O 0x01 (NUL_PLACEHOLDER) vira 0x00 no agente. ESC m não tem parâmetro: vale em ESC/Bema e na maioria das ESC/POS.
const FICHA_CORTE_LINHAS = { avancar:1, padrao:3, bema:6 };
function fichaCortesValidos(raw){
  const out = {};
  if(raw && typeof raw==='object') Object.keys(raw).forEach(k=>{ const v = raw[k] || {};
    if(!k || !['avancar','padrao','bema'].includes(v.modo)) return;
    const n = Math.round(Number(v.linhas)); out[k] = { modo:v.modo, linhas: Number.isFinite(n) && n>=0 && n<=15 ? n : FICHA_CORTE_LINHAS[v.modo] };
  });
  return out;
}
function fichaFimDoPapel(cfg, modo, linhas){
  const c = fichaConfig(cfg), m = modo || c.corte, n = Number.isFinite(linhas) ? linhas : (modo ? FICHA_CORTE_LINHAS[m] : null);
  const feed = q => '\n'.repeat(Math.max(0, q));
  if(m==='bema') return feed(n==null ? 4 : n) + '\x1Bm';
  if(m==='padrao') return feed(n==null ? 3 : n) + '\x1D\x56' + NUL_PLACEHOLDER;
  return feed(n==null ? 1 : n) + '\x1D\x56\x42' + NUL_PLACEHOLDER;
}
// Troca o fim do papel (avanço + corte) pelo da impressora, quando ela tem corte próprio. Só mexe em texto ESC/POS
// que termina com o corte geral (ficha, comprovante, cupom da NFC-e e teste).
function chaveCorteImpressora(ip, osName){ return String(ip||'').trim() || String(osName||'').trim(); }
function corteDaImpressora(texto, ip, osName){
  const t = String(texto||''), c = fichaConfig(), k = chaveCorteImpressora(ip, osName);
  // 04/12: impressora com ficha própria usa o corte dela; as outras, o corte por impressora de antes.
  const proprio = k && c.porImpressora[k] ? fichaConfig(c.porImpressora[k]) : null;
  // Revisão 04/12: ficha própria com o mesmo corte do Padrão e sem linhas próprias corta igual antes (o papel não muda só por personalizar).
  const igualAoPadrao = proprio && proprio.corte===c.corte && proprio.corteLinhas==null;
  const o = igualAoPadrao ? null : proprio ? { modo:proprio.corte, linhas: proprio.corteLinhas!=null ? proprio.corteLinhas : FICHA_CORTE_LINHAS[proprio.corte] } : c.cortePorImpressora[k];
  if(!o || !t.startsWith('\x1B@')) return t;
  const geral = fichaFimDoPapel(c);
  if(!t.endsWith(geral)) return t;
  let corpo = t.slice(0, -geral.length);
  // 01/12: a Bematech em ESC/Bema imprime o "!" do GS ! (letra grande); para ela só vai o ESC ! (que ela entende).
  if(o.modo==='bema') corpo = corpo.replace(/![\s\S]/g, '').replace(/\x1DB[\s\S]/g, '').replace(/^\x1B@\x1BM[\s\S]/, '\x1B@'); // 10/12: e o GS B (invertido), que o ESC/Bema não tem, e o ESC M (fonte A), que a Bematech imprimia como um M solto no topo
  return corpo + fichaFimDoPapel(c, o.modo, o.linhas);
}
function ticketLinesToEscPos(L, W, cfg){
  const c = fichaConfig(cfg), Z = NUL_PLACEHOLDER, semGs = c.semGsExclamacao;
  // ESC ! '0' (0x30) = altura e largura dobradas; GS ! 0x11 (2x) ou 0x22 (3x). GS ! vem depois:
  // na impressora que entende os dois, vale o último. Com semGsExclamacao (15/11) só vai o ESC !.
  const sizeOn = s => s<2 ? '' : semGs ? '\x1B!0' : (c.letraGrandeDupla ? '\x1B!0' : '') + '\x1D!' + (s===3 ? '\x22' : '\x11');
  const sizeOff = s => s<2 ? '' : semGs ? '\x1B!'+Z : (c.letraGrandeDupla ? '\x1B!'+Z : '') + '\x1D!'+Z;
  // Negrito e fonte A com parâmetro em byte, não em texto (15/11): a Bematech MP-4200 da cozinha
  // imprimia o '1'/'0' de ESC E '1'/'0' ("1COZINHA0"). Ligar usa 0x03 (o ESC/POS só olha o bit 0)
  // porque o 0x01 é o NUL_PLACEHOLDER: o agente o troca por 0x00 e o "ligar" viraria "desligar".
  // Desligar e a fonte A usam o 0x00 de verdade (Z, trocado pelo agente).
  // No modo ESC/Bema (o de fábrica da Bematech) o ESC E não tem parâmetro e o desligar é ESC F,
  // que não usamos (quebraria as impressoras ESC/POS). Por isso a orientação é pôr a MP-4200 em
  // ESC/POS: lá estes comandos valem; em ESC/Bema o byte do parâmetro só deixa de sair impresso.
  const boldOn = '\x1BE\x03', boldOff = '\x1BE'+Z;
  let out = '\x1B@' + (c.fonteA ? '\x1BM'+Z : '');
  L.forEach(l0=>{
    if(l0.sep){ out += l0.sep.repeat(W) + '\n'; return; }
    const l = semGs && l0.size>2 ? Object.assign({}, l0, { size:2 }) : l0; // sem GS !, 3x não existe
    const tallOn = l.tall && l.size<2 ? '\x1B!\x10' : '', tallOff = tallOn ? '\x1B!'+Z : ''; // ESC ! 0x10: só altura dupla
    // 10/12: invertida = GS B (branco no preto) só no texto, com um espaço de cada lado; o recuo do centro fica fora.
    const rows = l.inv ? fichaRows(l, W).map(r=>{ const p = r.match(/^ */)[0]; return p+'\x1DB\x03 '+r.slice(p.length)+' \x1DB'+Z; }) : fichaRows(l, W);
    out += sizeOn(l.size) + tallOn + (l.bold ? boldOn : '') + rows.join('\n') + (l.bold ? boldOff : '') + tallOff + sizeOff(l.size) + '\n';
  });
  // Sem driver no meio: texto sem acento (o code page da térmica é incerto) e corte no fim.
  // 04/12: o fim do papel é sempre o do Padrão; corteDaImpressora troca pelo da impressora (ficha própria ou corte dela).
  return stripAccentsForPrint(out) + fichaFimDoPapel();
}
// HTML com estilo próprio (serve na prévia e na janela "Imprimir aqui", que não tem o CSS do app).
function ticketLinesToHtml(L, W){
  const rows = L.map(l=>{
    if(l.sep) return `<div style="white-space:pre;overflow:hidden">${h(l.sep.repeat(W))}</div>`;
    const st = 'white-space:pre;line-height:1.15;'+(l.size>1 ? 'font-size:'+(l.size*100)+'%;' : '')+(l.bold ? 'font-weight:700;' : '');
    if(l.tall && l.size<2) return fichaRows(l, W).map(r=>`<div style="${st}height:2.3em"><span style="display:inline-block;white-space:pre;transform:scaleY(2);transform-origin:0 0">${h(r)||'&nbsp;'}</span></div>`).join('');
    if(l.inv) return fichaRows(l, W).map(r=>{ const p = r.match(/^ */)[0]; return `<div style="${st}">${h(p)}<span style="background:#000;color:#fff">${h(' '+r.slice(p.length)+' ')}</span></div>`; }).join('');
    return fichaRows(l, W).map(r=>`<div style="${st}">${h(r)||'&nbsp;'}</div>`).join('');
  }).join('');
  return `<div style="font-family:Consolas,'Courier New',monospace;font-size:12px;width:${W}ch;max-width:100%;color:#111">${rows}</div>`;
}
// imp (04/12, opcional): a impressora de destino, para usar a ficha própria dela.
function buildTicketText(who, cota, local, estacao, items, orderNumber, columns, escPos, payLines, footer, imp, precoDetalhe, fracao){
  const W = columns || 48;
  let cfg = imp ? fichaConfigDaImpressora(imp) : undefined;
  if(fracao) cfg = Object.assign({}, cfg || fichaConfig(), { fracao }); // 10/12 noite: 1/2, 2/2 ao lado da mesa
  const L = buildTicketLines(who, cota, local, estacao, items, orderNumber, payLines, footer, cfg, precoDetalhe);
  return escPos ? ticketLinesToEscPos(L, W, cfg) : ticketLinesToPlain(L, W);
}

/* ---------- Tela: Configurações › Impressoras › Modelo da ficha ---------- */
// 04/12 (dono): uma aba Padrão e uma por impressora. fichaDraft é o Padrão (com porImpressora e
// cortePorImpressora); fichaAba é '' (Padrão) ou a chave da impressora (chaveCorteImpressora).
let fichaDraft = null, fichaDirty = false, fichaPreviewPaper = 80, fichaPreviewSample = 'anon', fichaAba = '';
function fichaSample(kind){
  const nomeUser = (currentUser && currentUser.name) || 'João';
  const items = [
    { qty:1, name:'X-Bacon', price:28, addedBy:nomeUser, customization:{ complements:[{ name:'Bacon extra' }], notes:'sem cebola' }, obsPedido:'levar junto com a bebida' },
    { qty:10, name:'Espeto de alcatra', price:8, addedBy:nomeUser }
  ];
  if(kind==='socio') return ['Maria Silva', '1801', 'Mesa 7', 'cozinha', items, 41, null, ''];
  if(kind==='caixa') return ['', '', '', 'caixa', items, 43, ['Pix: '+fmt(108)], state.settings.receiptFooter||''];
  return ['', '', '', 'cozinha', items, 42, null, ''];
}
// Modelo de uma impressora no rascunho: normalizado, sem as partes que só o Padrão guarda.
function fichaModeloLimpo(raw){ const m = JSON.parse(JSON.stringify(fichaConfig(raw||{}))); delete m.porImpressora; delete m.cortePorImpressora; return m; }
function fichaRascunho(){
  if(!fichaDraft){
    fichaDraft = JSON.parse(JSON.stringify(fichaConfig()));
    Object.keys(fichaDraft.porImpressora).forEach(k=>{ fichaDraft.porImpressora[k] = fichaModeloLimpo(fichaDraft.porImpressora[k]); });
  }
  return fichaDraft;
}
// Impressoras com chave (IP ou nome no Windows), sem repetir a chave.
function fichaImpressoras(){
  const vistos = new Set();
  return (state.impressoras||[]).map(p=>({ k:chaveCorteImpressora(p.ip, p.osName), nome:p.nome||p.osName||p.ip, imp:p })).filter(x=>x.k && !vistos.has(x.k) && vistos.add(x.k));
}
// O modelo que a aba aberta edita (o Padrão ou a ficha própria da impressora); null = impressora no Padrão.
function fichaAtual(){ const d = fichaRascunho(); return fichaAba ? (d.porImpressora[fichaAba] || null) : d; }
function renderTicketConfigHtml(){
  // Só quem grava settings vê o bloco (o banco recusaria o "Salvar").
  if(!hasPerm('config-sistema')) return '';
  return `<div id="fichaConfigBox" class="ps-block">${fichaConfigInner()}</div>`;
}
function fichaEditorHtml(d, impressora){
  const n = d.campos.length, tam = v=>Object.entries(FICHA_TAMANHOS).map(([k,t])=>`<option value="${k}" ${v===k?'selected':''}>${t}</option>`).join('');
  const rows = d.campos.map((x, i)=>{
    const def = FICHA_CAMPOS.find(f=>f.k===x.k), hint = FICHA_HINT[x.k];
    const move = `<span class="fc-move"><button type="button" class="btn btn-sm" ${i===0?'disabled':''} onclick="fichaMove(${i},-1)" aria-label="Subir ${h(def.n)}">↑</button><button type="button" class="btn btn-sm" ${i===n-1?'disabled':''} onclick="fichaMove(${i},1)" aria-label="Descer ${h(def.n)}">↓</button></span>`;
    if(x.k==='produtos') return `<div class="fc-row fc-prod">
      <div class="fc-main"><b>Produtos</b> <span class="sub">(sempre sai)</span></div>
      <div class="fc-opts">
        <label>Modelo <select onchange="fichaSet('layout',this.value)"><option value="destaque" ${d.layout!=='classico'?'selected':''}>Destaque (mesa, cliente e cota no topo; acompanhamentos em caixa)</option><option value="classico" ${d.layout==='classico'?'selected':''}>Clássico (lista de campos)</option></select></label>
        <label>Tamanho <select onchange="fichaSet('nomeProdutoTamanho',this.value)"><option value="normal" ${d.nomeProdutoTamanho==='normal'?'selected':''}>Normal</option><option value="grande" ${d.nomeProdutoTamanho==='grande'?'selected':''}>Grande (2x)</option><option value="extra" ${d.nomeProdutoTamanho==='extra'?'selected':''}>Extra grande (3x)</option></select></label>
        <label><input type="checkbox" ${d.mostrarAdicionais?'checked':''} onchange="fichaSet('mostrarAdicionais',this.checked)"> Adicionais</label>
        <label>Tamanho dos adicionais <select data-k="tamanhoAdicionais" ${d.mostrarAdicionais?'':'disabled'} onchange="fichaSet('tamanhoAdicionais',this.value)">${tam(d.tamanhoAdicionais)}</select></label>
        <label><input type="checkbox" ${d.mostrarObs?'checked':''} onchange="fichaSet('mostrarObs',this.checked)"> Observação do item</label>
        <label>Tamanho da observação do item <select ${d.mostrarObs?'':'disabled'} onchange="fichaSet('tamanhoObs',this.value)">${tam(d.tamanhoObs)}</select></label>
        <label>Tamanho da observação do pedido <select onchange="fichaSet('tamanhoObsPedido',this.value)">${tam(d.tamanhoObsPedido)}</select></label>
        <label><input type="checkbox" ${d.mostrarPrecoProducao?'checked':''} onchange="fichaSet('mostrarPrecoProducao',this.checked)"> Preço nas estações</label>
        <label>Preço na linha <select onchange="fichaSet('precoLinha',this.value)"><option value="nao" ${d.precoLinha==='nao'?'selected':''}>Não mostrar</option><option value="total" ${d.precoLinha==='total'?'selected':''}>Total da linha</option><option value="detalhe" ${d.precoLinha==='detalhe'?'selected':''}>Detalhado (10 x 8,00 = 80,00)</option></select></label>
        <label><input type="checkbox" ${d.separarProdutos?'checked':''} onchange="fichaSet('separarProdutos',this.checked)"> Linha separando os produtos</label>
      </div>${move}</div>`;
    return `<div class="fc-row${x.on?'':' off'}">
      <div class="fc-main"><label><input type="checkbox" ${x.on?'checked':''} onchange="fichaCampo(${i},'on',this.checked)"> <b>${h(def.n)}</b></label>${hint?`<span class="sub fc-hint">${h(hint)}</span>`:''}</div>
      <div class="fc-opts"><label>Tamanho <select ${x.on?'':'disabled'} onchange="fichaCampo(${i},'tamanho',this.value)">${tam(x.tamanho)}</select></label>
      <label><input type="checkbox" ${x.negrito?'checked':''} ${x.on?'':'disabled'} onchange="fichaCampo(${i},'negrito',this.checked)"> Negrito</label></div>${move}</div>`;
  }).join('');
  const linhas = impressora && d.corte!=='avancar' ? `<label class="fc-corte-linhas">Linhas antes do corte <input type="number" min="0" max="15" value="${h(String(d.corteLinhas!=null?d.corteLinhas:FICHA_CORTE_LINHAS[d.corte]))}" onchange="fichaSet('corteLinhas',fichaLinhasCorte(this.value))"></label>` : '';
  return `${rows}
        <div class="fc-compat"><b>Compatibilidade ${impressora ? 'desta impressora' : 'das impressoras'}</b>
          <label><input type="checkbox" ${d.fonteA?'checked':''} onchange="fichaSet('fonteA',this.checked)"> Usar sempre a letra padrão (fonte A), para todas as impressoras saírem com a mesma letra</label>
          <label><input type="checkbox" ${d.letraGrandeDupla?'checked':''} onchange="fichaSet('letraGrandeDupla',this.checked)"> Letra grande compatível com mais impressoras (manda os dois comandos de tamanho)</label>
          <label><input type="checkbox" ${d.semGsExclamacao?'checked':''} onchange="fichaSet('semGsExclamacao',this.checked)"> Impressora não entende o comando GS ! (sai um ! na ficha)</label>
          <label>Corte do papel <select onchange="fichaSet('corte',this.value)"><option value="avancar" ${d.corte==='avancar'?'selected':''}>Avançar só até a guilhotina e cortar (menos sobra)</option><option value="padrao" ${d.corte==='padrao'?'selected':''}>3 linhas em branco e cortar (como era antes)</option><option value="bema" ${d.corte==='bema'?'selected':''}>Bematech em modo ESC/Bema (não corta com os outros)</option></select></label>
          ${linhas}
        </div>`;
}
function fichaConfigInner(){
  const d0 = fichaRascunho(), imps = fichaImpressoras();
  if(fichaAba && !imps.some(x=>x.k===fichaAba)) fichaAba = '';
  const aba = imps.find(x=>x.k===fichaAba), d = fichaAtual();
  const abas = `<div class="fc-abas" role="tablist" aria-label="Ficha de cada impressora">
      <button type="button" role="tab" class="fc-aba ${fichaAba?'':'is-ativa'}" aria-selected="${!fichaAba}" onclick="fichaIrAba('')">Padrão<small>vale para todas</small></button>
      ${imps.map(x=>`<button type="button" role="tab" class="fc-aba ${fichaAba===x.k?'is-ativa':''}" aria-selected="${fichaAba===x.k}" onclick="fichaIrAba(${jsArg(x.k)})">${h(x.nome)}<small>${d0.porImpressora[x.k]?'ficha própria':'usa o Padrão'}</small></button>`).join('')}
    </div>`;
  const W = aba ? paperColumns(aba.imp) : (fichaPreviewPaper===58 ? 32 : 48);
  const preview = ticketLinesToHtml(buildTicketLines(...fichaSample(fichaPreviewSample), d || d0), W);
  const head = `<div class="ps-head"><h3>Modelo da ficha</h3>
      <div class="ps-actions">${fichaDirty?'<span class="tag tag-amber">Alterações não salvas</span>':''}
      ${fichaAba ? '' : '<button type="button" class="btn btn-sm" onclick="fichaReset()">Voltar ao de fábrica</button>'}
      <button type="button" class="btn btn-sm btn-primary" ${fichaDirty?'':'disabled'} onclick="saveTicketConfig()">Salvar modelo</button></div></div>
    <p class="sub" style="margin:0 0 10px">Escolha o que sai na ficha das estações e no comprovante do caixa, e em que ordem. Cada impressora usa o Padrão ou a ficha própria dela. Tamanho e negrito valem nas impressoras de rede (IP). Na impressora ligada no Windows a ficha sai em texto simples, na mesma ordem.</p>`;
  let esquerda;
  if(aba && !d){
    const o = (d0.cortePorImpressora||{})[aba.k] || {}, m = o.modo || '';
    esquerda = `<div class="fc-usa-padrao"><p><b>${h(aba.nome)}</b> usa a ficha Padrão.</p>
        <button type="button" class="btn btn-primary" onclick="fichaPersonalizar()">Personalizar esta impressora</button>
        <div class="fc-corte-imp"><span>Corte desta impressora</span><select aria-label="${h('Corte — '+aba.nome)}" onchange="fichaSetCorteImp(${jsArg(aba.k)},'modo',this.value)"><option value="" ${m?'':'selected'}>Igual ao Padrão</option><option value="avancar" ${m==='avancar'?'selected':''}>Avançar até a guilhotina</option><option value="padrao" ${m==='padrao'?'selected':''}>Linhas em branco e cortar</option><option value="bema" ${m==='bema'?'selected':''}>Bematech (ESC/Bema)</option></select>${m && m!=='avancar' ? `<label class="fc-corte-linhas">Linhas antes do corte <input type="number" min="0" max="15" value="${h(String(o.linhas!=null?o.linhas:FICHA_CORTE_LINHAS[m]))}" onchange="fichaSetCorteImp(${jsArg(aba.k)},'linhas',this.value)"></label>` : ''}</div>
      </div>`;
  } else {
    const outras = aba ? imps.filter(x=>x.k!==aba.k && d0.porImpressora[x.k]) : [];
    const barra = aba ? `<div class="fc-imp-barra ps-actions">
        <label>Copiar de <select onchange="fichaCopiarDe(this.value);this.value=''"><option value="">Escolha…</option><option value="__padrao">Padrão</option>${outras.map(x=>`<option value="${h(x.k)}">${h(x.nome)}</option>`).join('')}</select></label>
        <button type="button" class="btn btn-sm" onclick="fichaVoltarPadrao()">Voltar a usar o Padrão</button></div>` : '';
    esquerda = barra + fichaEditorHtml(d, !!aba);
  }
  return `${head}${abas}
    <div class="fc-grid">
      <div class="fc-list">${esquerda}</div>
      <div class="fc-preview">
        <div class="ps-actions" style="margin-bottom:8px">
          <label>Exemplo <select onchange="fichaPreviewSample=this.value;renderFichaConfig()"><option value="anon" ${fichaPreviewSample==='anon'?'selected':''}>Ficha sem identificação</option><option value="socio" ${fichaPreviewSample==='socio'?'selected':''}>Ficha com sócio</option><option value="caixa" ${fichaPreviewSample==='caixa'?'selected':''}>Comprovante do caixa</option></select></label>
          ${aba ? `<span class="sub">Papel ${W===32?'58':'80'} mm (cadastro da impressora)</span>` : `<label>Papel <select onchange="fichaPreviewPaper=Number(this.value);renderFichaConfig()"><option value="80" ${W===48?'selected':''}>80 mm</option><option value="58" ${W===32?'selected':''}>58 mm</option></select></label>`}
        </div>
        <div class="fc-paper">${preview}</div>
        <p class="sub" style="margin:6px 0 0">Prévia aproximada. Na impressora de rede os acentos saem sem acento.</p>
      </div>
    </div>`;
}
function renderFichaConfig(){ const box = document.getElementById('fichaConfigBox'); if(box) box.innerHTML = fichaConfigInner(); }
function fichaIrAba(k){ fichaAba = k || ''; renderFichaConfig(); }
// Personalizar: copia o Padrão; o corte que a impressora já tinha (corte por impressora) vem junto.
function fichaPersonalizar(){
  const d = fichaRascunho(); if(!fichaAba) return;
  const m = fichaModeloLimpo(d), o = (d.cortePorImpressora||{})[fichaAba];
  if(o){ m.corte = o.modo; m.corteLinhas = o.linhas; }
  d.porImpressora[fichaAba] = m; fichaDirty = true; renderFichaConfig();
}
function fichaCopiarDe(origem){
  const d = fichaRascunho(); if(!fichaAba || !origem) return;
  const src = origem==='__padrao' ? d : d.porImpressora[origem]; if(!src) return;
  d.porImpressora[fichaAba] = fichaModeloLimpo(src); fichaDirty = true; renderFichaConfig();
}
async function fichaVoltarPadrao(){
  const aba = fichaImpressoras().find(x=>x.k===fichaAba); if(!aba) return;
  const ok = await askConfirm({ title:'Voltar a usar o Padrão?', message:'A ficha própria da '+aba.nome+' é apagada quando você salvar, e ela volta a imprimir com a ficha Padrão.', confirmLabel:'Voltar ao Padrão', cancelLabel:'Manter' });
  if(!ok) return;
  const d = fichaRascunho(); delete d.porImpressora[aba.k]; fichaDirty = true; renderFichaConfig();
}
function fichaCampo(i, prop, val){ const d = fichaAtual(), x = d && d.campos[i]; if(!x) return; x[prop] = val; fichaDirty = true; renderFichaConfig(); }
function fichaSetCorteImp(k, campo, val){
  const d = fichaRascunho();
  const cortes = d.cortePorImpressora = Object.assign({}, d.cortePorImpressora||{});
  if(campo==='modo'){ if(!val) delete cortes[k]; else cortes[k] = { modo:val, linhas:FICHA_CORTE_LINHAS[val] }; }
  else if(cortes[k]){ const n = Math.round(Number(val)); cortes[k] = { ...cortes[k], linhas: Number.isFinite(n) ? Math.min(15, Math.max(0, n)) : FICHA_CORTE_LINHAS[cortes[k].modo] }; }
  fichaDirty = true; renderFichaConfig();
}
function fichaSet(prop, val){
  const d = fichaAtual(); if(!d) return; d[prop] = val;
  if(prop==='corte') d.corteLinhas = null; // revisão 04/12: as linhas do corte antigo não ficam escondidas no corte novo
  fichaDirty = true; renderFichaConfig();
}
function fichaMove(i, dir){
  const d = fichaAtual(), a = d && d.campos, j = i+dir; if(!a || j<0 || j>=a.length) return;
  [a[i], a[j]] = [a[j], a[i]]; fichaDirty = true; renderFichaConfig();
}
// Valores de fábrica só no Padrão; as fichas próprias e o corte de cada impressora ficam.
function fichaReset(){
  const d = fichaRascunho(), fab = JSON.parse(JSON.stringify(fichaConfig({})));
  fichaDraft = Object.assign(fab, { porImpressora:d.porImpressora, cortePorImpressora:d.cortePorImpressora });
  fichaDirty = true; renderFichaConfig();
}
async function saveTicketConfig(){
  if(!requirePerm('config-sistema') || !fichaDraft) return;
  const d = fichaDraft;
  // entregaDestaque segue gravado para quem ainda lê o formato antigo.
  const praOnde = d.campos.find(x=>x.k==='praOnde');
  state.settings.ticketConfig = Object.assign({}, state.settings.ticketConfig||{}, JSON.parse(JSON.stringify(d)), { entregaDestaque: !!(praOnde && praOnde.negrito) });
  await save('settings');
  fichaDirty = false; fichaDraft = null; renderFichaConfig();
  logAction('Impressão: modelo da ficha alterado');
  toast('Modelo da ficha salvo. As próximas fichas já saem assim.');
}
