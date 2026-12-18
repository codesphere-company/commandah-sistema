/* ============ NOTAS DE COMPRA — NOTA ABERTA ============ */
// t-notas, tarefa 5 (27/11/2026): abrir uma nota de compra (seção 'nota' da tela de gestao/notas-compra.js).
// Mostra cabeçalho, itens e parcelas; cada item recebe uma escolha (ligar a insumo, novo insumo, revenda de um
// produto, não é estoque) e as etapas saem pelo Confirmar (Conferida + Pagamento + Estoque, só as que a pessoa
// pode e que ainda faltam) ou pelo botão de cada etapa (pagar hoje, dar entrada quando a mercadoria chegar).
// Desenho: docs/superpowers/specs/2026-11-27-notas-de-compra-design.md ("Tela", "Custo do insumo", "Quem grava").
// Quem grava o quê: estoque, insumos novos e vínculos numa transação no servidor (notas_entrada_estoque, que não
// entra duas vezes); fornecedor, contas, ficha da revenda e histórico do estoque pelos blobs de sempre (save).
// Escolha por item: { tipo:'insumo'|'novo'|'revenda'|'fora', insumoId?, nome?, unidade?, fator, produtoId?, tamanhoId? }
// (fator = unidades de estoque por unidade da nota: 1 CX = 12 UN).
let notaCompraAberta = null; // { chave, escolhas:{[n]:escolha}, categoriaId, jaPaga, pagoEm, formaPagamento, contaOrigem, venc }

const NCN_TIPOS = [['insumo','Ligar a insumo'],['novo','Novo insumo'],['revenda','Revenda de produto'],['produto','Produto novo no cardápio'],['fora','Não é estoque']];
// t-semnota (27/11): "Produto novo no cardápio" cria o produto de revenda (com ficha 1:1 num insumo novo) na
// entrada no estoque. Só quem edita o catálogo (administrador) vê a opção.
function ncnTiposVisiveis(){ return NCN_TIPOS.filter(([k])=>k!=='produto' || podeEditarCatalogo()); }
const NCN_ETAPA_NOME = { conferida:'Conferida', pagamento:'Pagamento', estoque:'Estoque' };
const ncnR6 = x => Math.round((Number(x)||0)*1e6)/1e6;
const ncnR2 = x => Math.round((Number(x)||0)*100)/100;
const ncnQtd = x => (Number(x)||0).toLocaleString('pt-BR', { maximumFractionDigits:3 });
function ncnNum(v){ const x = parseFloat(String(v==null?'':v).replace(',','.')); return isFinite(x) ? x : 0; }
function ncnNota(chave){ return (notasCompraDados && notasCompraDados.notas.find(n=>n.chave===chave)) || null; }
function ncnItens(n){ return n && n.dados && Array.isArray(n.dados.itens) ? n.dados.itens : []; }
// Só nota completa e dentro da data de início tem etapas; "fora", resumo e cancelada abrem para consulta.
function ncnAcionavel(n){ return !!n && n.situacao==='completa' && !n.fora; }
function ncnDia(iso){
  const s = String(iso||'');
  if(/^\d{4}-\d{2}-\d{2}/.test(s) && s.length<=10) return s;
  const d = new Date(s); if(isNaN(d)) return todayStr();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
// Dia da emissão: o do XML (fuso do emitente), senão o da coluna.
function ncnEmissaoDia(n){ const s = String((n.dados && n.dados.emissao) || ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0,10) : ncnDia(n.emissao); }
// t-semnota: compra sem nota guarda o id do fornecedor (pode não ter CNPJ/CPF); nota com XML acha pelo CNPJ.
function ncnFornecedor(n){
  const porId = n.fornecedor_id ? (state.fornecedores||[]).find(f=>f.id===n.fornecedor_id) : null;
  if(porId) return porId;
  const cnpj = ncSoDigitos(n.emitente_cnpj); return cnpj ? (state.fornecedores||[]).find(f=>ncSoDigitos(f.documento)===cnpj) || null : null;
}
function ncnTamanhos(p){
  const g = p && typeof gradeOf==='function' ? gradeOf(p, state.complementos) : null;
  return g ? (g.sizes||[]).filter(s=>p.sizes && p.sizes[s.id]) : [];
}

// Escolha lembrada pelo vínculo (fornecedor + código). Insumo ou produto apagado: escolher de novo.
function ncnEscolhaLembrada(n, it){
  const v = ((notasCompraDados && notasCompraDados.vinculosDet) || {})[ncChaveForn(n)+'|'+it.codigo];
  if(!v) return null;
  const fator = Number(v.fator)>0 ? Number(v.fator) : 1;
  if(v.tipo==='fora') return { tipo:'fora', fator:1 };
  if(v.tipo==='insumo' && (state.insumos||[]).some(i=>i.id===v.insumo_id)) return { tipo:'insumo', insumoId:v.insumo_id, fator };
  if(v.tipo==='revenda' && (state.products||[]).some(p=>p.id===v.produto_id)) return { tipo:'revenda', produtoId:v.produto_id, tamanhoId:v.tamanho_id||'', insumoId:v.insumo_id||'', fator };
  return null;
}
// Ruling da tarefa 5: categoria lembrada = a da conta a pagar mais recente desse fornecedor; senão a de
// notas_entrada_config.categorias[cnpj]; senão vazia (escolher antes do Pagamento). Esta tela não grava a config.
// 03/12 (pedido do dono): forma e conta do pagamento lembradas da conta a pagar mais recente desse fornecedor
// (ex.: o distribuidor que sempre vai no boleto do Itaú). A conta só volta se ainda estiver no cadastro.
function ncnPagamentoLembrado(n){
  const f = ncnFornecedor(n), vazio = { forma:'', conta:'' };
  if(!f) return vazio;
  const ult = (state.contas||[]).filter(c=>c.tipo==='pagar' && c.fornecedorId===f.id && (c.formaPagamento || c.contaOrigem))
    .sort((a,b)=>String(a.createdAt||a.lancamento||'').localeCompare(String(b.createdAt||b.lancamento||''))).pop();
  if(!ult) return vazio;
  const conta = String(ult.contaOrigem||'').trim();
  return { forma:String(ult.formaPagamento||''), conta: contaPagaContas().includes(conta) ? conta : '' };
}
function ncnCategoriaLembrada(n){
  const cats = state.contaCategorias||[], existe = id => cats.some(c=>c.id===id), f = ncnFornecedor(n);
  if(f){
    const ult = (state.contas||[]).filter(c=>c.tipo==='pagar' && c.fornecedorId===f.id && existe(c.categoriaId))
      .sort((a,b)=>String(a.createdAt||a.lancamento||'').localeCompare(String(b.createdAt||b.lancamento||''))).pop();
    if(ult) return ult.categoriaId;
  }
  const c = (((notasCompraDados && notasCompraDados.config) || {}).categorias || {})[n.emitente_cnpj];
  if(existe(c)) return c;
  // t-semnota (DRE): sem lembrança, a categoria do grupo "Compra de mercadorias", se houver uma só.
  const merc = cats.filter(x=>typeof contaGrupoDre==='function' && contaGrupoDre(x)===DRE_GRUPO_MERCADORIA);
  return merc.length===1 ? merc[0].id : '';
}
function ncnPreparar(chave){
  const n = ncnNota(chave); if(!n) return null;
  const escolhas = {};
  ncnItens(n).forEach(it=>{ const e = ncnEscolhaLembrada(n, it); if(e) escolhas[it.n] = e; });
  const lemb = ncnPagamentoLembrado(n);
  notaCompraAberta = { chave, escolhas, categoriaId:ncnCategoriaLembrada(n), jaPaga:null /* 05/12: escolha obrigatória (Já paguei / Pagar depois) */, pagoEm:todayStr(), formaPagamento:lemb.forma, contaOrigem:lemb.conta, venc:ncnEmissaoDia(n) };
  return n;
}
// Revisão final (achado 2): a lista não traz `dados` de toda nota; a que abre sem eles (estoque já feito, fora,
// cancelada...) busca só a dela, uma vez.
async function ncnLerDados(chave){
  const n = ncnNota(chave); if(!n || n.dadosLidos) return true;
  try {
    const { data, error } = await supabaseClient.from('notas_entrada').select('chave,dados').eq('chave', chave).limit(1);
    if(error) return false;
    const m = ncnNota(chave) || n;
    m.dados = data && data[0] ? data[0].dados : null; m.dadosLidos = true;
    return true;
  } catch(e){ return false; }
}
// t-semnota: a foto do recibo (compra sem nota) não vem na lista; vem só ao abrir, uma vez.
async function ncnLerRecibo(chave){
  const n = ncnNota(chave); if(!n || !ncSemNota(n) || n.reciboLido) return true;
  try {
    const { data, error } = await supabaseClient.from('notas_entrada').select('chave,recibo').eq('chave', chave).limit(1);
    if(error) return false;
    n.recibo = data && data[0] ? data[0].recibo : null; n.reciboLido = true;
    return true;
  } catch(e){ return false; }
}
// t-danfe (17/12/2026): "Ver nota" abre a folha DANFE montada do XML salvo; o XML só é lido no clique
// (a lista não carrega o XML). Compra sem nota não tem o botão.
const ncnVerNota = singleFlight('ncnVerNota', async function(chave){
  const n = ncnNota(chave);
  let r;
  try{ r = await supabaseClient.from('notas_entrada').select('xml').eq('chave', chave).limit(1); }catch(e){ r = { error:e }; }
  if(r.error){ toast(NC_FORA_DO_AR, 'error'); return; }
  const xml = r.data && r.data[0] ? r.data[0].xml : null;
  if(!xml){ toast('Esta nota não tem o XML salvo.', 'error'); return; }
  const em = (n && n.dados && n.dados.emitente) || {};
  danfeAbrir(xml, { titulo:'NF-e ' + ((n && n.numero) || '') + ' · ' + (em.fantasia || (n && n.emitente_nome) || em.nome || 'Fornecedor'), nomeArquivo:'NFe' + chave });
});
async function abrirNotaCompra(chave){
  if(!ncnNota(chave)){ toast('Nota não encontrada. Atualize a lista.'); return; }
  if(!await ncnLerDados(chave) || !await ncnLerRecibo(chave)){ toast(NC_FORA_DO_AR, 'error'); return; }
  if(!ncnPreparar(chave)){ toast('Nota não encontrada. Atualize a lista.'); return; }
  notasCompraSecao = 'nota';
  notasCompraDesenhar();
  const el = document.getElementById('view-notascompra'); if(el) el.scrollTop = 0;
}

// Revenda: o insumo é o da ficha 1:1 do produto (ou do tamanho); senão o lembrado; senão um novo com o nome do produto.
function ncnRevendaInsumo(e){
  const p = (state.products||[]).find(x=>x.id===e.produtoId); if(!p) return null;
  const tam = e.tamanhoId ? ncnTamanhos(p).find(s=>s.id===e.tamanhoId) : null;
  const alvo = tam ? p.sizes[tam.id] : p, rec = (alvo && alvo.recipe) || [];
  const existe = id => !!id && (state.insumos||[]).some(i=>i.id===id);
  if(rec.length===1 && Number(rec[0].qty)===1 && existe(rec[0].insumoId)) return { insumoId:rec[0].insumoId, alvo, muda:false, p };
  const id = existe(e.insumoId) ? e.insumoId : (e.novoId || (e.novoId = uid())); // novoId fica na escolha: nova tentativa usa o mesmo
  return { insumoId:id, alvo, muda:true, cria:!existe(id), outraFicha:rec.length>0, p, nome:p.name+(tam?' '+tam.nome:'') };
}
function ncnCompleta(e){
  if(!e) return false;
  if(e.tipo==='fora') return true;
  if(!(Number(e.fator)>0)) return false;
  if(e.tipo==='insumo') return (state.insumos||[]).some(i=>i.id===e.insumoId);
  if(e.tipo==='novo') return !!String(e.nome||'').trim() && UNIT_OPTIONS.includes(e.unidade);
  if(e.tipo==='revenda'){ const p = (state.products||[]).find(x=>x.id===e.produtoId); if(!p) return false; const t = ncnTamanhos(p); return !t.length || t.some(s=>s.id===e.tamanhoId); }
  if(e.tipo==='produto') return podeEditarCatalogo() && !!String(e.nome||'').trim() && Number(e.preco)>0;
  return false;
}
// Nome e unidade do insumo que a escolha alimenta (para a linha "→ +60 un, custo R$ 3,20/un").
function ncnDestino(e){
  if(!ncnCompleta(e) || e.tipo==='fora') return null;
  if(e.tipo==='novo') return { nome:String(e.nome).trim(), unit:e.unidade };
  if(e.tipo==='produto') return { nome:String(e.nome).trim(), unit:'un' };
  const id = e.tipo==='insumo' ? e.insumoId : (ncnRevendaInsumo(e)||{}).insumoId;
  const ins = (state.insumos||[]).find(i=>i.id===id);
  if(ins) return { nome:ins.name, unit:ins.unit||'un' };
  const r = ncnRevendaInsumo(e); return { nome:r ? r.nome : '', unit:'un' };
}

function ncnTipo(nItem, tipo){
  const A = notaCompraAberta; if(!A || !NCN_TIPOS.some(([k])=>k===tipo)) return;
  const n = ncnNota(A.chave), it = ncnItens(n).find(x=>x.n===nItem); if(!it) return;
  const ant = A.escolhas[nItem] || {};
  A.escolhas[nItem] = { tipo, fator:tipo==='fora' ? 1 : (Number(ant.fator)>0 ? ant.fator : 1),
    nome:ant.nome || (tipo==='produto' ? ncnNomeBonito(it.nome) : String(it.nome||'').trim()), unidade:ant.unidade || 'un', insumoId:tipo==='insumo' ? ant.insumoId||'' : '', produtoId:ant.produtoId||'', tamanhoId:ant.tamanhoId||'',
    preco:ant.preco||'', categoria:ant.categoria||'', estacao:ant.estacao||'nenhuma' };
  (A.abertos = A.abertos || {})[nItem] = true; // segue aberto enquanto escolhe (não fecha ao completar)
  notasCompraDesenhar();
}
function ncnCampo(nItem, campo, valor){
  const A = notaCompraAberta, e = A && A.escolhas[nItem]; if(!e) return;
  if(campo==='fator') e.fator = ncnNum(valor);
  else if(campo==='produtoId'){ e.produtoId = String(valor||''); e.tamanhoId = ''; e.insumoId = ''; e.novoId = ''; }
  else if(campo==='preco') e.preco = ncnNum(valor);
  else if(['insumoId','nome','unidade','tamanhoId','categoria','estacao'].includes(campo)) e[campo] = String(valor||'');
  (A.abertos = A.abertos || {})[nItem] = true;
  notasCompraDesenhar();
}
// t-semnota: nome do produto novo a partir do nome da nota ("REFRIG COCA-COLA LT 350ML" → "Refrig Coca-Cola Lt 350ml").
function ncnNomeBonito(nome){
  return String(nome||'').trim().toLowerCase().replace(/(^|[\s\-\/(])(\p{L})/gu, (m,a,b)=>a+b.toUpperCase()).slice(0,80);
}
// t-semnota: dados fiscais do produto novo pelo item da nota. Revenda com ST (CST 10/30/60/70, CSOSN 201-203/500
// ou valor de ST) sai em 5405 / CSOSN 500 com o CEST da nota; sem ST, 5102 / CSOSN 102. Origem 1 (importação
// direta do fornecedor) vira 2 para quem revende (estrangeira comprada no Brasil); 6 vira 7. Fica "conferir"
// até o escritório confirmar. Sem NCM (compra sem nota) não preenche: o produto aparece "Sem código" em Produtos.
function ncnFiscalProdutoNovo(n, it){
  const ncm = ncSoDigitos(it.ncm);
  if(ncm.length!==8) return null;
  const st = !!it.st, orig = ({'1':'2','6':'7'})[String(it.origem||'')] || (/^[0-8]$/.test(String(it.origem||'')) ? String(it.origem) : '0');
  return { ncm, cest: st ? ncSoDigitos(it.cest) : '', cfop: st ? '5405' : '5102', csosn: st ? '500' : '102', origem: orig, status:'conferir',
    nota: `Criado pela ${ncDocumento(n)} (ICMS ${it.icms||'não informado'} do fornecedor${st?', com substituição tributária':''}). Conferir com o escritório.` };
}
function ncnSet(campo, valor){
  const A = notaCompraAberta; if(!A) return;
  if(campo==='jaPaga'){ A.jaPaga = valor===true || valor==='sim'; notasCompraDesenhar(); return; }
  if(['categoriaId','pagoEm','formaPagamento','contaOrigem','venc'].includes(campo)) A[campo] = String(valor||'');
}

// ---------- Desenho ----------
// 04/12 (pedido do dono): na revenda, "preciso poder escrever o produto todo e ele filtrar". Campo de busca em cima
// da lista: cada palavra digitada (sem acento, em qualquer ordem) filtra os nomes; a lista abre mostrando o que
// sobrou. Um resultado só já fica marcado; Enter ou tocar no nome escolhe. Vale também para o insumo.
const ncnListas = {};
// 07/12 (pedido do dono): o texto da busca fica guardado na nota aberta, então redesenhar a tela (ao mudar a
// quantidade, o tamanho...) mantém a busca e a lista filtrada. Achou um nome só: já escolhe, sem perder o foco.
function ncnBuscaAchados(lista, texto){
  const q = semAcento(texto||'').trim().split(/\s+/).filter(Boolean);
  return { q, achados: q.length ? lista.filter(([,t])=>{ const n = semAcento(t); return q.every(p=>n.includes(p)); }) : lista };
}
function ncnBuscaVazio(d, q, achados){ return q.length ? (achados.length ? achados.length+' encontrado'+(achados.length===1?'':'s') : 'Nenhum com esse nome') : d.vazio; }
function ncnBuscaHtml(N, campo, sid, rotulo, lista, sel, vazio){
  ncnListas[sid] = { lista, vazio, N, campo };
  const texto = ((notaCompraAberta && notaCompraAberta.buscas) || {})[sid] || '';
  const { q, achados } = ncnBuscaAchados(lista, texto);
  const mostra = sel && !achados.some(([v])=>v===sel) ? lista.filter(([v])=>v===sel).concat(achados) : achados;
  const tam = q.length && mostra.length>1 ? ` size="${Math.min(8, mostra.length+1)}"` : '';
  return `<div class="field ncn-busca"><label for="${sid}-q">${rotulo}</label><input id="${sid}-q" type="search" autocomplete="off" placeholder="Digite o nome para filtrar" value="${h(texto)}" oninput="ncnFiltrarLista('${sid}',this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();ncnEscolherDaBusca('${sid}',${N},'${campo}');}else if(event.key==='ArrowDown'){event.preventDefault();const s=document.getElementById('${sid}');if(s){s.focus();if(s.selectedIndex<1&&s.options.length>1)s.selectedIndex=1;}}">
    <select id="${sid}" aria-label="${rotulo}"${tam} onchange="ncnCampo(${N},'${campo}',this.value)">${ncnOpcoes(mostra, sel, ncnBuscaVazio({vazio}, q, mostra))}</select></div>`;
}
function ncnFiltrarLista(sid, texto){
  const s = document.getElementById(sid), d = ncnListas[sid]; if(!s || !d) return;
  if(notaCompraAberta) (notaCompraAberta.buscas = notaCompraAberta.buscas || {})[sid] = String(texto||'');
  const { q, achados } = ncnBuscaAchados(d.lista, texto), atual = s.value;
  if(achados.length===1 && achados[0][0]!==atual && d.N!=null){
    ncnCampo(d.N, d.campo, achados[0][0]); // grava a escolha e redesenha; volta o cursor para o fim da busca
    const inp = document.getElementById(sid+'-q');
    if(inp){ inp.focus(); const f = inp.value.length; try{ inp.setSelectionRange(f, f); }catch(e){} }
    return;
  }
  s.innerHTML = ncnOpcoes(achados, achados.length===1 ? achados[0][0] : atual, ncnBuscaVazio(d, q, achados));
  s.size = q.length && achados.length>1 ? Math.min(8, achados.length+1) : 0;
}
function ncnEscolherDaBusca(sid, N, campo){
  const s = document.getElementById(sid); if(!s) return;
  const v = s.value || (s.options.length===2 ? s.options[1].value : '');
  if(v) ncnCampo(N, campo, v); else toast('Escolha um nome da lista.');
}
function ncnOpcoes(lista, sel, vazio){ return `<option value="">${h(vazio)}</option>`+lista.map(([v,t])=>`<option value="${h(v)}" ${v===sel?'selected':''}>${h(t)}</option>`).join(''); }
function ncnItemHtml(n, it, podeEscolher){
  const A = notaCompraAberta, e = A.escolhas[it.n], ok = ncnCompleta(e), N = Number(it.n);
  const lembrada = !!((notasCompraDados.vinculosDet||{})[ncChaveForn(n)+'|'+it.codigo]);
  // 07/12 (visual B): item já ligado fica fechado (só o resultado); "Trocar" abre as opções. Item novo abre sozinho.
  const tag = ok ? (lembrada ? '' : '<span class="nc-tag">escolhido</span>') : '<span class="nc-tag nc-tag-novo">novo</span>';
  const aberto = !ok || !!(A.abertos && A.abertos[N]);
  let corpo = '';
  if(podeEscolher){
    const radios = ncnTiposVisiveis().map(([k,t])=>`<label class="ncn-op"><input type="radio" name="ncn-tipo-${N}" value="${k}" ${e&&e.tipo===k?'checked':''} onchange="ncnTipo(${N},this.value)"> ${t}</label>`).join('');
    let det = '';
    if(e && e.tipo!=='fora'){
      const un = h(it.unidade||'un');
      const fator = `<div class="field ncn-fator"><label for="ncnFator-${N}">1 ${un} =</label><input id="ncnFator-${N}" inputmode="decimal" value="${h(String(e.fator||''))}" onchange="ncnCampo(${N},'fator',this.value)"></div>`;
      if(e.tipo==='insumo'){
        const ins = (state.insumos||[]).slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR')).map(i=>[i.id, i.name+' ('+(i.unit||'un')+')']);
        det = `${ncnBuscaHtml(N, 'insumoId', 'ncnIns-'+N, 'Insumo', ins, e.insumoId, 'Escolha o insumo')}${fator}`;
      } else if(e.tipo==='novo'){
        det = `<div class="field"><label for="ncnNome-${N}">Nome do insumo</label><input id="ncnNome-${N}" maxlength="80" value="${h(e.nome||'')}" onchange="ncnCampo(${N},'nome',this.value)"></div>
          <div class="field ncn-un"><label for="ncnUn-${N}">Unidade</label><select id="ncnUn-${N}" onchange="ncnCampo(${N},'unidade',this.value)">${UNIT_OPTIONS.map(u=>`<option ${u===e.unidade?'selected':''}>${u}</option>`).join('')}</select></div>${fator}`;
      } else if(e.tipo==='produto'){
        const cats = (state.categorias||[]).map(c=>[c.nome, c.nome]);
        const ests = (state.estacoes||[]).map(x=>[x.chave, x.nome]).concat([['nenhuma','Não exige preparo']]);
        const fis = ncnFiscalProdutoNovo(n, it);
        det = `<div class="field"><label for="ncnPNome-${N}">Nome no cardápio</label><input id="ncnPNome-${N}" maxlength="80" value="${h(e.nome||'')}" onchange="ncnCampo(${N},'nome',this.value)"></div>
          <div class="field ncn-un"><label for="ncnPPreco-${N}">Preço de venda</label><input id="ncnPPreco-${N}" inputmode="decimal" value="${e.preco?h(String(e.preco).replace('.',',')):''}" placeholder="0,00" onchange="ncnCampo(${N},'preco',this.value)"></div>
          <div class="field"><label for="ncnPCat-${N}">Categoria</label><select id="ncnPCat-${N}" onchange="ncnCampo(${N},'categoria',this.value)">${ncnOpcoes(cats, e.categoria, 'Sem categoria')}</select></div>
          <div class="field"><label for="ncnPEst-${N}">Preparo</label><select id="ncnPEst-${N}" onchange="ncnCampo(${N},'estacao',this.value)">${ests.map(([v,t])=>`<option value="${h(v)}" ${v===e.estacao?'selected':''}>${h(t)}</option>`).join('')}</select></div>${fator}
          <p class="sub ncn-fiscal">${fis ? `NFC-e: NCM ${h(fiscalFmtNcm(fis.ncm))}${fis.cest?' · CEST '+h(fiscalFmtCest(fis.cest)):''} · CFOP ${fis.cfop} · CSOSN ${fis.csosn}, marcado "conferir" até o escritório confirmar.` : 'Sem dados fiscais na compra: preencha NCM, CFOP e CSOSN em Produtos antes de vender com NFC-e.'}</p>`;
      } else {
        const prods = (state.products||[]).filter(p=>!(typeof productKind==='function' && productKind(p)==='combo')).slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR')).map(p=>[p.id, p.name]);
        const p = (state.products||[]).find(x=>x.id===e.produtoId), tams = ncnTamanhos(p);
        det = `${ncnBuscaHtml(N, 'produtoId', 'ncnProd-'+N, 'Produto', prods, e.produtoId, 'Escolha o produto')}
          ${tams.length ? `<div class="field ncn-un"><label for="ncnTam-${N}">Tamanho</label><select id="ncnTam-${N}" onchange="ncnCampo(${N},'tamanhoId',this.value)">${ncnOpcoes(tams.map(s=>[s.id, s.nome]), e.tamanhoId, 'Qual?')}</select></div>` : ''}${fator}`;
      }
    }
    corpo = `<div class="ncn-editar" id="ncnEditar-${N}"${aberto?'':' hidden'}><div class="ncn-ops" role="radiogroup" aria-label="O que fazer com ${h(it.nome)}">${radios}</div>${det?`<div class="ncn-det">${det}</div>`:''}</div>`;
  }
  const d = ncnDestino(e);
  let res = '';
  if(e && e.tipo==='fora' && ok) res = '<span>Não é estoque (só conta a pagar).</span>';
  else if(d){
    const q = ncnR6(Number(it.qtd)*Number(e.fator)), u = h(d.unit);
    res = `<span>→ ${h(d.nome)}${e.tipo==='revenda'?' (revenda)':e.tipo==='produto'?' (produto novo, '+fmt(e.preco)+')':''} · 1 ${h(it.unidade||'')} = ${ncnQtd(e.fator)} ${u}</span><span class="ncn-res-num"><b>+${ncnQtd(q)} ${u}</b>${q>0?` · ${fmt((Number(it.custoTotal)||0)/q)}/${u}`:''}</span>`;
  }
  const trocar = podeEscolher && ok ? `<button type="button" class="lista-btn ncn-trocar" aria-expanded="${aberto}" aria-controls="ncnEditar-${N}" onclick="ncnTrocar(${N})">${aberto?'Fechar':'Trocar'}</button>` : '';
  return `<div class="ncn-item ${ok?'':'ncn-sem'}" data-item="${N}"><div class="ncn-item-cab"><b>${h(it.nome||'Item '+N)}</b>${tag}<span class="ncn-item-qtd">${ncnQtd(it.qtd)} ${h(it.unidade||'')} · ${fmt(it.custoTotal)}</span>${trocar}</div>
    ${res?`<div class="ncn-res">${res}</div>`:''}${corpo}</div>`;
}
function ncnTrocar(nItem){
  const A = notaCompraAberta; if(!A) return;
  A.abertos = A.abertos || {}; A.abertos[nItem] = !A.abertos[nItem];
  notasCompraDesenhar();
}
function ncnPagamentoHtml(n){
  const A = notaCompraAberta, dups = (n.dados && Array.isArray(n.dados.duplicatas)) ? n.dados.duplicatas : [];
  const parcelas = dups.length
    ? `<ul class="ncn-parcelas">${dups.map((d,i)=>`<li><span class="mono">${i+1}/${dups.length}</span> ${h(ncData(d.vencimento+'T12:00:00'))} <b class="mono">${fmt(d.valor)}</b></li>`).join('')}</ul>`
    : `<div class="field ncn-venc"><label for="ncnVenc">Vencimento (a nota não tem parcelas)</label><input id="ncnVenc" type="date" value="${h(A.venc)}" onchange="ncnSet('venc',this.value)"></div>`;
  if(n.pagamento_em) return `<section class="ncn-pagamento"><h3>Pagamento</h3>${parcelas}<p class="sub">Contas a pagar lançadas em ${h(ncData(n.pagamento_em))}.</p>${ncnPagoComHtml(n)}</section>`;
  const cats = (state.contaCategorias||[]).map(c=>[c.id, c.nome||c.name||'']);
  return `<section class="ncn-pagamento"><h3>Pagamento</h3>${parcelas}<div class="ncn-pag-campos">
    <div class="field ncn-japaga"><span class="ncn-japaga-tit" id="ncnJaPagaTit">Esta compra já foi paga?</span><div class="ncn-japaga-bts" role="group" aria-labelledby="ncnJaPagaTit">
      <button type="button" id="ncnJaPagaSim" class="op-btn${A.jaPaga===true?' primary':''}" aria-pressed="${A.jaPaga===true}" onclick="ncnSet('jaPaga','sim')">Já paguei</button>
      <button type="button" id="ncnJaPagaNao" class="op-btn${A.jaPaga===false?' primary':''}" aria-pressed="${A.jaPaga===false}" onclick="ncnSet('jaPaga','nao')">Pagar depois</button></div></div>
    ${A.jaPaga===true?`<div class="field"><label for="ncnPagoEm">Pago em</label><input id="ncnPagoEm" type="date" value="${h(A.pagoEm)}" onchange="ncnSet('pagoEm',this.value)"></div>`:''}
    <div class="field"><label for="ncnCat">Categoria da conta</label><select id="ncnCat" onchange="ncnSet('categoriaId',this.value)">${ncnOpcoes(cats, A.categoriaId, cats.length?'Escolha':'Nenhuma cadastrada')}</select></div>${cats.length||!podeEditarCatalogo()?'':`<button type="button" class="op-btn" id="ncnCatNova" onclick="openCrudModal('contaCategorias')">Cadastrar categoria</button>`}
    <div class="ncn-dupla"><div class="field"><label for="ncnForma">Forma</label><select id="ncnForma" onchange="ncnSet('formaPagamento',this.value)">${contaPagaFormasHtml(A.formaPagamento)}</select></div>
    <div class="field"><label for="ncnOrigem">${A.jaPaga?'Pago com a conta':'Pagar com a conta'}</label><select id="ncnOrigem" onchange="ncnSet('contaOrigem',this.value)">${contaPagaContasHtml(A.contaOrigem)}</select></div></div></div>${contaPagaSemContasHtml()}</section>`;
}
// 02/12: compra sem nota já lançada mostra como foi paga (o que está na conta a pagar dela).
function ncnPagoComHtml(n){
  const t = [...new Set((state.contas||[]).filter(c=>c.notaChave===n.chave).map(contaPagaTexto).filter(Boolean))];
  return t.length ? `<p class="sub ncn-pago-com">Pago com: ${h(t.join('; '))}.</p>` : '';
}
function notaCompraHtml(){
  const A = notaCompraAberta, n = A && ncnNota(A.chave);
  const voltar = `<button type="button" class="cc-voltar" onclick="notasCompraAbrir('')">${ICN.chevLeft}Notas de compra</button>`;
  if(!n) return `<div class="hub-trilha">${voltar}<h2>Nota</h2></div><div class="hub-corpo"><p class="hub-vazio">Nota não encontrada.</p></div>`;
  const em = (n.dados && n.dados.emitente) || {}, forn = em.fantasia || n.emitente_nome || em.nome || 'Fornecedor';
  const itens = ncnItens(n), et = notasCompraEtapas(n), acao = ncnAcionavel(n), J = jsArg(n.chave);
  const podeIns = hasPerm('insumos'), podeContas = hasPerm('contas');
  const aviso = n.fora ? 'Nota tratada fora (emitida antes da data de início): só consulta.'
    : n.situacao==='cancelada' ? 'Nota cancelada pelo fornecedor: só consulta.'+(n.estoque_em?' Se a mercadoria não veio, desfaça a entrada no estoque.':'')
    : n.situacao==='resumo' ? 'Aguardando o XML: a nota ainda não tem itens. Só consulta.' : '';
  const pills = NC_ETAPAS.map(([k,r])=>{ const v = et[k]; return `<span class="ncn-etapa nc-${v}">${v==='feito'?'✓':v==='nao_se_aplica'?'—':'○'} ${r}</span>`; }).join('');
  const faltam = { conferida:!n.conferida_em && (podeIns||podeContas), pagamento:!n.pagamento_em && podeContas, estoque:!n.estoque_em && podeIns };
  const sem = podeIns && !n.estoque_em ? itens.filter(it=>!ncnCompleta(A.escolhas[it.n])).length : 0;
  const bt = (id, txt, f, cls) => `<button type="button" class="${cls||'op-btn'}" id="${id}" onclick="${f}">${txt}</button>`;
  // 07/12 (visual B): coluna ao lado com total, pagamento, o que o Confirmar vai fazer e os botões.
  const SO = { conferida:'Só marcar como conferida', pagamento:'Só lançar o pagamento', estoque:'Só dar entrada no estoque' };
  const temAcoes = acao && Object.values(faltam).some(Boolean);
  const nEst = itens.filter(it=>{ const e = A.escolhas[it.n]; return ncnCompleta(e) && e.tipo!=='fora'; }).length;
  const dups = (n.dados && Array.isArray(n.dados.duplicatas)) ? n.dados.duplicatas.length : 0;
  const resumo = !temAcoes ? '' : [
    faltam.estoque && !sem && nEst ? `Entrada no estoque de ${nEst} ${nEst===1?'item':'itens'}` : '',
    faltam.pagamento ? (A.jaPaga===true ? `Pagamento de ${n.valor==null?'—':fmt(n.valor)} lançado como pago` : `Conta a pagar de ${n.valor==null?'—':fmt(n.valor)}${dups>1?' em '+dups+' parcelas':''}`) : '',
    faltam.conferida ? 'Nota marcada como conferida' : ''].filter(Boolean);
  const acoes = temAcoes ? `${resumo.length?`<ul class="ncn-resumo"><li class="ncn-resumo-tit">Ao confirmar:</li>${resumo.map(t=>`<li>✓ ${h(t)}</li>`).join('')}</ul>`:''}<div class="ncn-acoes">${bt('ncnConfirmar','Confirmar nota',`notaCompraConfirmar(${J})`,'btn btn-primary hub-acao')}
      ${Object.keys(faltam).filter(k=>faltam[k]).map(k=>bt('ncnEtapa-'+k, SO[k], `notaCompraEtapa(${J},${jsArg(k)})`)).join('')}
      ${sem?`<p class="sub ncn-falta">Escolha o que fazer com ${sem} ${sem===1?'item novo':'itens novos'} para dar entrada no estoque.</p>`:''}</div>` : '';
  // t-esc-editar (14/12/2026, tarefa 5): a observação gravada pelo escritório no painel dele (sem "Escritório conferiu")
  // aparece aqui; o campo do "Escritório conferiu" já vem com ela, para não apagá-la ao marcar.
  const obsEsc = n.contabilidade_obs && !n.contabilidade_em ? `<p class="sub ncn-esc-obs" data-ncn-esc-obs><b>Observação do escritório:</b> ${h(n.contabilidade_obs)}</p>` : '';
  const escritorio = !podeContas || !acao && !n.contabilidade_em ? (podeContas ? obsEsc : '') : n.contabilidade_em
    ? `<p class="sub ncn-escritorio">Escritório conferiu em ${h(ncData(n.contabilidade_em))}${n.contabilidade_obs?': '+h(n.contabilidade_obs):''}.</p>`
    : `${obsEsc}<details class="ncn-esc-box"><summary>Escritório de contabilidade</summary><div class="ncn-escritorio"><div class="field"><label for="ncnObs">Observação do escritório</label><input id="ncnObs" maxlength="500" autocomplete="off" value="${h(n.contabilidade_obs||'')}"></div>${bt('ncnEscritorio','Escritório conferiu',`notaCompraEscritorio(${J},document.getElementById('ncnObs').value)`)}</div></details>`;
  const desfazer = n.estoque_em && podeIns ? `<div class="ncn-desfazer">${bt('ncnDesfazer','Desfazer entrada no estoque',`notaCompraDesfazer(${J})`,'btn btn-danger')}</div>` : '';
  // t-semnota: compra sem nota mostra a foto do recibo e, antes de qualquer etapa, Corrigir e Excluir.
  const nenhumaEtapa = !n.conferida_em && !n.pagamento_em && !n.estoque_em && !n.contabilidade_em;
  const semNota = ncSemNota(n) ? `<section class="ncn-semnota"><h3>Recibo</h3>${n.recibo ? `<button type="button" class="ncn-recibo-bt" aria-label="Aumentar ou diminuir a foto do recibo" onclick="this.classList.toggle('grande')"><img class="ncn-recibo" src="${h(n.recibo)}" alt="Foto do recibo da compra"></button>` : '<p class="sub">Sem foto do recibo.</p>'}
      ${nenhumaEtapa && (podeIns||podeContas) ? `<div class="ncn-acoes">${bt('ncnCorrigir','Corrigir compra',`abrirCompraSemNota(${J})`)}${bt('ncnExcluir','Excluir compra',`compraSemNotaExcluir(${J})`,'btn btn-danger')}</div>` : (ncSemNota(n) && !nenhumaEtapa ? '<p class="sub">Para corrigir depois do Confirmar, desfaça a entrada no estoque e exclua as contas desta compra.</p>' : '')}</section>` : '';
  return `<div class="hub-trilha">${voltar}<h2>${h(ncDocumento(n))}</h2></div>
    <div class="hub-corpo ncn" data-nota="${h(n.chave)}">
      <div class="ncn-cab"><div><b class="ncn-forn">${h(forn)}</b><span class="sub">${n.emitente_cnpj?'CNPJ '+h(n.emitente_cnpj)+' · ':''}Emissão ${h(ncData(n.emissao))} · Valor <b class="mono">${n.valor==null?'—':fmt(n.valor)}</b></span></div><div class="ncn-etapas">${pills}${ncSemNota(n)?'':`<button type="button" class="btn btn-sm" data-ver-nota onclick="ncnVerNota(${J})">${ICN.receipt} Ver nota</button>`}</div></div>
      ${aviso?`<p class="ncn-aviso">${h(aviso)}</p>`:''}${n.fora && isAdminUser() ? `<div class="ncn-acoes">${bt('ncnTratarSistema','Tratar no sistema',`notaCompraTratarNoSistema(${J})`)}<p class="sub">Traz só esta nota para conferir, dar entrada no estoque e lançar as contas. As outras continuam tratadas fora.</p></div>` : ''}${n.aviso?`<p class="ncn-aviso">${h(n.aviso)}</p>`:''}
      ${(()=>{
        const ligados = itens.filter(it=>ncnCompleta(A.escolhas[it.n])).length;
        const lista = `<section><div class="ncn-sec-cab"><h3>Itens da nota (${itens.length})</h3>${itens.length?`<span class="ncn-ligados${ligados===itens.length?'':' ncn-faltam'}">${ligados===itens.length?`${ligados} de ${itens.length} já ligados ✓`:`${itens.length-ligados} sem escolha`}</span>`:''}</div><div class="ncn-itens">${itens.map(it=>ncnItemHtml(n, it, acao && podeIns && !n.estoque_em)).join('') || '<p class="hub-vazio">Sem itens.</p>'}</div></section>`;
        const lado = `${acao && podeContas ? ncnPagamentoHtml(n) : ''}${acoes}${escritorio}${desfazer}`;
        return `<div class="ncn-grade"><div class="ncn-col">${lista}${semNota}</div>${lado.trim()?`<aside class="ncn-lado" aria-label="Pagamento e confirmação"><div class="ncn-total"><span>Total da nota</span><b class="mono">${n.valor==null?'—':fmt(n.valor)}</b></div>${lado}</aside>`:''}</div>`;
      })()}</div>`;
}

// ---------- Etapas ----------
async function ncnRpc(nome, args){
  try { const { data, error } = await supabaseClient.rpc(nome, args); return error ? { error } : { data }; }
  catch(e){ return { error:{ message:String(e && e.message || e) } }; }
}
async function ncnMarcar(chave, etapa, dados){
  const r = await ncnRpc('notas_entrada_marcar', { p_chave:chave, p_etapa:etapa, p_dados:dados||{} });
  const m = r.error ? String(r.error.message||'') : '';
  if(r.error) return { erro: /sem permissao/i.test(m) ? 'Seu perfil não pode marcar '+etapa+' nesta nota.' : /para consulta/i.test(m) ? 'Esta nota é só para consulta.' : 'Não foi possível marcar '+etapa+' agora. Confira a conexão e tente de novo.' };
  return { ok:!(r.data && r.data.ja) };
}
async function ncnConferida(n){
  if(n.conferida_em || !(hasPerm('contas') || hasPerm('insumos'))) return {};
  return ncnMarcar(n.chave, 'conferida');
}
async function ncnPagamento(n){
  if(n.pagamento_em || !hasPerm('contas')) return {};
  const A = notaCompraAberta, d = n.dados || {}, em = d.emitente || {}, cnpj = ncSoDigitos(n.emitente_cnpj);
  if(!A.categoriaId || !(state.contaCategorias||[]).some(c=>c.id===A.categoriaId)) return { erro:'Escolha a categoria da conta para lançar o pagamento.' };
  // 05/12 (dono): a caixinha "Já paga em" começava desmarcada; escolhiam forma e conta e a compra entrava em aberto.
  if(A.jaPaga!==true && A.jaPaga!==false) return { erro:'Diga se a compra já foi paga (Já paguei) ou se vai pagar depois.' };
  if(A.jaPaga && !/^\d{4}-\d{2}-\d{2}$/.test(A.pagoEm)) return { erro:'Informe a data em que a nota foi paga.' };
  const dups = Array.isArray(d.duplicatas) && d.duplicatas.length ? d.duplicatas : [{ numero:'1', vencimento:A.venc, valor:Number(n.valor)||Number(d.valor)||0 }];
  if(dups.some(x=>!/^\d{4}-\d{2}-\d{2}$/.test(String(x.vencimento||'')) || !(Number(x.valor)>0))) return { erro:'Confira o vencimento e o valor da conta a pagar.' };
  // Revisão final (achado 5): dois aparelhos na mesma nota. O outro pode ter lançado as contas há pouco (o blob
  // de contas deste aparelho ainda não tem); relê só o pagamento_em desta nota antes de criar qualquer conta.
  try {
    const { data, error } = await supabaseClient.from('notas_entrada').select('pagamento_em').eq('chave', n.chave).limit(1);
    if(error) return { erro:'Não foi possível conferir o pagamento desta nota agora. Confira a conexão e tente de novo.' };
    if(data && data[0] && data[0].pagamento_em) return { erro:'O pagamento desta nota já foi lançado em outro aparelho.' };
  } catch(e){ return { erro:'Não foi possível conferir o pagamento desta nota agora. Confira a conexão e tente de novo.' }; }
  let forn = ncnFornecedor(n);
  if(!forn){
    // t-semnota: compra sem nota lançada por quem não grava fornecedores já tem o id (vínculos lembram por ele).
    forn = { id:n.fornecedor_id || uid(), nome:em.fantasia || em.nome || n.emitente_nome || ('CNPJ '+cnpj), razaoSocial:em.nome || n.emitente_nome || '', documento:cnpj, telefone:em.fone || '', email:'', contato:'' };
    state.fornecedores.push(forn);
    if(!await save('fornecedores')){ state.fornecedores = state.fornecedores.filter(f=>f!==forn); return { erro:'Não foi possível gravar o fornecedor. Confira a conexão e tente de novo.' }; }
  }
  // Uma conta por duplicata, no formato de savePayableAccount, com notaChave+notaDup: não lança duas vezes.
  const criadas = [], agora = new Date().toISOString();
  dups.forEach((x, i)=>{
    const dup = String(x.numero || i+1), valor = ncnR2(x.valor);
    if((state.contas||[]).some(c=>c.notaChave===n.chave && String(c.notaDup)===dup)) return;
    criadas.push({ id:uid(), tipo:'pagar', descricao:`${ncDocumento(n)}${dups.length>1?` parcela ${i+1}/${dups.length}`:''} — ${forn.nome}`, valor, vencimento:x.vencimento,
      categoriaId:A.categoriaId, fornecedorId:forn.id, lancamento:todayStr(), pago:A.jaPaga===true, dataPagamento:A.jaPaga ? A.pagoEm : '', desconto:0, juros:0,
      valorPago:A.jaPaga ? valor : 0, formaPagamento:A.formaPagamento, contaOrigem:A.contaOrigem.trim() /* 03/12: em toda nota, paga ou prevista */, frequencia:'Mensal', repetitionIndex:1, repetitionCount:1, createdAt:agora, notaChave:n.chave, notaDup:dup });
  });
  if(criadas.length){
    state.contas.push(...criadas);
    if(!await save('contas')){ state.contas = state.contas.filter(c=>!criadas.includes(c)); return { erro:'Não foi possível gravar as contas a pagar. Confira a conexão e tente de novo.' }; }
  }
  const r = await ncnMarcar(n.chave, 'pagamento', { contas:state.contas.filter(c=>c.notaChave===n.chave).map(c=>c.id) });
  return r.erro ? r : { ok:true };
}
function ncnMsgEstoque(error){
  const m = String(error && error.message || '');
  if(/sem permissao/i.test(m)) return 'Seu perfil não pode dar entrada no estoque. Peça a um administrador ou ao caixa.';
  if(/cancelada/i.test(m)) return 'Nota cancelada: não dá para dar entrada no estoque.';
  if(/resumo/i.test(m)) return 'Esta nota ainda não tem o XML (só o resumo): espere o XML para dar entrada no estoque.';
  if(/insumo inexistente/i.test(m)) return 'Um insumo escolhido foi apagado. Escolha de novo e dê entrada no estoque.';
  return 'Não foi possível dar entrada no estoque agora. Confira a conexão e toque em Confirmar de novo.';
}
// Lista de insumos que o servidor devolveu, mantendo o que este aparelho mudou e ainda não gravou (como pushInsumos).
function ncnTrocarInsumos(server, antes){
  if(!Array.isArray(server)) return;
  setInsumosBase(server);
  state.insumos = applyInsumosDiffLocal(server, insumosDiff(cashMovementsMap(antes), state.insumos||[]));
}
function ncnMovimentos(n, deltas, tipo, operacao){
  const at = new Date().toISOString(), quem = currentUser ? currentUser.name : '—';
  Object.entries(deltas).forEach(([id, q])=>{
    const ins = (state.insumos||[]).find(i=>i.id===id); if(!ins) return;
    const after = Number(ins.stock)||0, before = ncnR6(tipo==='entrada' ? after-q : after+q);
    state.stockMovements.unshift({ id:uid(), insumoId:id, type:tipo, name:ins.name, unit:ins.unit, operation:operacao, reference:n.chave, before, qty:q, after, user:quem, at });
  });
}
async function ncnEstoque(n){
  if(n.estoque_em || !hasPerm('insumos')) return {};
  const A = notaCompraAberta, itens = ncnItens(n);
  const sem = itens.filter(it=>!ncnCompleta(A.escolhas[it.n])).length;
  if(sem) return { erro:`Escolha o que fazer com ${sem} ${sem===1?'item novo':'itens novos'}.` };
  const novos = {}, deltas = {}, custos = {}, vinculos = [], fichas = [], produtosNovos = [];
  if(itens.some(it=>A.escolhas[it.n].tipo==='produto') && !podeEditarCatalogo()) return { erro:'Só o administrador cria produto novo no cardápio pela nota.' };
  for(const it of itens){
    const e = A.escolhas[it.n];
    if(e.tipo==='fora'){ vinculos.push({ codigo:it.codigo, tipo:'fora', fator:1 }); continue; }
    let id;
    if(e.tipo==='insumo') id = e.insumoId;
    else if(e.tipo==='novo'){ id = e.novoId || (e.novoId = uid()); novos[id] = { id, name:String(e.nome).trim(), unit:e.unidade }; }
    else if(e.tipo==='produto'){
      // t-semnota: produto novo de revenda = insumo novo (mesmo nome, em unidades) + produto com ficha 1:1.
      // Os ids ficam na escolha: nova tentativa depois de erro usa os mesmos (não cria dois).
      id = e.novoId || (e.novoId = uid());
      const pid = e.produtoNovoId || (e.produtoNovoId = uid());
      if(!(state.insumos||[]).some(i=>i.id===id)) novos[id] = { id, name:String(e.nome).trim(), unit:'un' };
      produtosNovos.push({ e, it, id, pid });
      vinculos.push({ codigo:it.codigo, tipo:'revenda', insumo_id:id, produto_id:pid, tamanho_id:null, fator:Number(e.fator) });
      const q = ncnR6(Number(it.qtd)*Number(e.fator));
      if(q>0){ deltas[id] = ncnR6((deltas[id]||0)+q); custos[id] = (custos[id]||0)+(Number(it.custoTotal)||0); }
      continue;
    }
    else {
      const r = ncnRevendaInsumo(e); id = r.insumoId; e.insumoId = id;
      if(r.cria) novos[id] = { id, name:r.nome, unit:'un' };
      if(r.muda) fichas.push(r);
    }
    vinculos.push({ codigo:it.codigo, tipo:e.tipo==='revenda' ? 'revenda' : 'insumo', insumo_id:id, produto_id:e.tipo==='revenda' ? e.produtoId : null, tamanho_id:e.tipo==='revenda' && e.tamanhoId || null, fator:Number(e.fator) });
    const q = ncnR6(Number(it.qtd)*Number(e.fator));
    if(q>0){ deltas[id] = ncnR6((deltas[id]||0)+q); custos[id] = (custos[id]||0)+(Number(it.custoTotal)||0); }
  }
  // Revenda sem ficha 1:1: a ficha do produto (ou do tamanho) passa a ser 1 unidade do insumo. Só o administrador
  // grava o catálogo; trocar uma ficha que já existia pede confirmação.
  if(fichas.length){
    if(!podeEditarCatalogo()) return { erro:'A ficha de '+fichas.map(r=>r.p.name).join(', ')+' precisa ser ligada ao insumo: peça ao administrador para dar entrada desta nota.' };
    const outras = fichas.filter(r=>r.outraFicha);
    if(outras.length && !await confirmarAcao('Isso vai substituir a ficha técnica de '+outras.map(r=>r.nome).join(', ')+' por 1 unidade do insumo. Continuar?', { confirmLabel:'Substituir' }))
      return { erro:'Entrada no estoque não feita: a ficha técnica ficou como estava.' };
  }
  // Custo por unidade de estoque = custo do item ÷ (qtd × fator) (spec, "Custo do insumo"). Insumo novo vai com
  // estoque 0 e a quantidade só no delta (o servidor cria com 0 e aplica o delta: o desfazer volta certo).
  const custo = id => deltas[id] ? ncnR6(custos[id]/deltas[id]) : 0;
  const upserts = Object.keys({ ...novos, ...deltas }).map(id=>novos[id] ? { ...novos[id], stock:0, minStock:0, costPerUnit:custo(id) } : { id, costPerUnit:custo(id) });
  const antes = JSON.parse(JSON.stringify(state.insumos||[]));
  const r = await ncnRpc('notas_entrada_estoque', { p_chave:n.chave, p_upserts:upserts, p_deltas:deltas, p_vinculos:vinculos });
  if(r.error) return { erro:ncnMsgEstoque(r.error) };
  if(r.data && r.data.ja) return {};
  ncnTrocarInsumos(r.data && r.data.insumos, antes);
  ncnMovimentos(n, deltas, 'entrada', ncDocumento(n));
  save('stockMovements');
  // Depois da entrada, a escolha "novo" vira "ligar a insumo" (desfazer e confirmar de novo não cria outro).
  itens.forEach(it=>{ const e = A.escolhas[it.n]; if(e && e.tipo==='novo' && novos[e.novoId]) A.escolhas[it.n] = { tipo:'insumo', insumoId:e.novoId, fator:e.fator }; });
  // t-semnota: cria os produtos novos (um save('products') só). Produto que já existe (nova tentativa) não duplica.
  let insumosDeProdutoNovo = false;
  if(produtosNovos.length){
    produtosNovos.forEach(({ e, it, id, pid })=>{
      if(!(state.products||[]).some(p=>p.id===pid)){
        const fiscal = ncnFiscalProdutoNovo(n, it), estacao = e.estacao || 'nenhuma';
        state.products.push({ id:pid, code:'', image:'', kind:'produto', name:String(e.nome).trim(), category:e.categoria||'', price:ncnR2(e.preco),
          measure:'un', minStock:0, sortOrder:state.products.length, active:true, recipe:[{ insumoId:id, qty:1 }], manualCost:0,
          description:'', pdvCode:nextPdvCode(), noServiceFee:false, estacao, askCopos:'auto', kitchenItem:estacao==='cozinha',
          channels:{ pdv:true, mobile:true, qr:false, online:false }, observationIds:[], questionIds:[], complementIds:[], sizeIds:[],
          comboProductIds:[], gradeId:null, sizes:{}, groups:[], ...(fiscal ? { fiscal } : {}) });
      }
      if(novos[id] && typeof marcarInsumoDoProdutoNovo==='function' && marcarInsumoDoProdutoNovo(id, pid)) insumosDeProdutoNovo = true; // t-estoque
      A.escolhas[it.n] = { tipo:'revenda', produtoId:pid, tamanhoId:'', insumoId:id, fator:e.fator };
    });
    if(!await save('products')) return { ok:true, erro:'Estoque lançado, mas o produto novo não foi gravado no cardápio. Confira a conexão e cadastre em Produtos.' };
    if(insumosDeProdutoNovo) save('insumos'); // t-estoque: o insumo do produto novo vende mesmo sem estoque e entra na contagem
    logAction('Nota de compra: '+produtosNovos.length+' produto(s) novo(s) no cardápio ('+produtosNovos.map(x=>String(x.e.nome).trim()).join(', ')+')');
  }
  if(fichas.length){
    fichas.forEach(f=>{ f.alvo.recipe = [{ insumoId:f.insumoId, qty:1 }]; });
    if(!await save('products')) return { ok:true, erro:'Estoque lançado, mas a ficha do produto não foi gravada. Confira a conexão e ajuste a ficha em Produtos.' };
  }
  return { ok:true };
}

async function ncnRodar(chave, etapas){
  let n = ncnNota(chave);
  if(!ncnAcionavel(n)){ toast('Esta nota é só para consulta.'); return; }
  if(!notaCompraAberta || notaCompraAberta.chave!==chave) n = ncnPreparar(chave);
  // 05/12: sem "Já paguei"/"Pagar depois", nada é lançado (nem conferência nem estoque), para não ficar meio feito.
  if(etapas.includes('pagamento') && n && !n.pagamento_em && hasPerm('contas') && notaCompraAberta.jaPaga!==true && notaCompraAberta.jaPaga!==false){
    toast('Diga se a compra já foi paga (Já paguei) ou se vai pagar depois.', 'error');
    const b = document.getElementById('ncnJaPagaSim'); if(b) b.focus();
    return;
  }
  const caixa = document.querySelector('#view-notascompra .ncn'); if(caixa) caixa.setAttribute('data-ocupado', '');
  const feitas = [], erros = [];
  try {
    for(const et of etapas){
      const r = et==='conferida' ? await ncnConferida(n) : et==='pagamento' ? await ncnPagamento(n) : et==='estoque' ? await ncnEstoque(n) : {};
      if(r.ok) feitas.push(NCN_ETAPA_NOME[et]);
      if(r.erro) erros.push(r.erro);
    }
  } finally { if(caixa) caixa.removeAttribute('data-ocupado'); }
  if(feitas.length) logAction(`Nota de compra ${n.numero||''} (${n.emitente_nome||n.emitente_cnpj||''}): ${feitas.join(', ')}`);
  await notasCompraRecarregar();
  const ok = feitas.length ? 'Feito: '+feitas.join(', ')+'.' : '';
  if(erros.length) toast([ok, ...erros].filter(Boolean).join(' '), 'error');
  else toast(ok || 'Nada a fazer: as etapas que você pode fazer já estavam feitas.');
}
// Mesmo nome no singleFlight (chave = nota): Confirmar, etapa, escritório e desfazer não correm juntos na mesma nota.
const notaCompraConfirmar = singleFlight('notaCompra', chave => ncnRodar(chave, ['conferida','pagamento','estoque']));
const notaCompraEtapa = singleFlight('notaCompra', (chave, etapa) => NCN_ETAPA_NOME[etapa] ? ncnRodar(chave, [etapa]) : undefined);
const notaCompraEscritorio = singleFlight('notaCompra', async function(chave, obs){
  if(!hasPerm('contas')){ toast('Só quem cuida das contas marca a conferência do escritório.'); return; }
  const r = await ncnMarcar(chave, 'contabilidade', { obs:String(obs||'').trim().slice(0,500) });
  if(r.erro){ toast(r.erro, 'error'); return; }
  logAction('Nota de compra: escritório conferiu ('+chave.slice(-8)+')');
  await notasCompraRecarregar();
  toast('Conferência do escritório registrada.');
});
// 03/12 (pedido do dono): nota emitida antes da data de início ("tratada fora") volta para o sistema, só ela.
// O banco guarda a marca (tratar_no_sistema): mudar a data ou a busca completar o XML não a devolvem para "fora".
const notaCompraTratarNoSistema = singleFlight('notaCompra', async function(chave){
  const n = ncnNota(chave);
  if(!n || !n.fora){ toast('Esta nota já está no sistema.'); return; }
  if(!isAdminUser()){ toast('Só o administrador traz uma nota tratada fora para o sistema.'); return; }
  if(!await confirmarAcao('Tratar esta nota no sistema?', { message:'Ela passa a ficar pendente: conferir, dar entrada no estoque e lançar as contas. Se a mercadoria já foi usada, não dê entrada no estoque.', confirmLabel:'Tratar no sistema' })) return;
  const r = await ncnRpc('notas_entrada_tratar_no_sistema', { p_chave:chave, p_por:(currentUser && currentUser.name) || '' });
  if(r.error){ toast(/sem permissao/i.test(r.error.message||'') ? 'Só o administrador traz uma nota tratada fora para o sistema.' : 'Não foi possível agora. Confira a conexão e tente de novo.', 'error'); return; }
  logAction('Nota de compra trazida para o sistema ('+chave.slice(-8)+')');
  await notasCompraRecarregar();
  if(notaCompraAberta && notaCompraAberta.chave===chave) await abrirNotaCompra(chave);
  toast('Nota no sistema: agora ela está pendente.');
});
const notaCompraDesfazer = singleFlight('notaCompra', async function(chave){
  const n = ncnNota(chave);
  if(!n || !n.estoque_em){ toast('Esta nota não tem entrada no estoque.'); return; }
  if(!hasPerm('insumos')){ toast('Seu perfil não pode mexer no estoque.'); return; }
  if(!await confirmarAcao('Desfazer a entrada desta nota no estoque?', { message:'As quantidades que entraram saem do estoque. As contas a pagar continuam.', confirmLabel:'Desfazer', danger:true })) return;
  const antes = JSON.parse(JSON.stringify(state.insumos||[]));
  const r = await ncnRpc('notas_entrada_desfazer_estoque', { p_chave:chave });
  if(r.error){ toast(/sem permissao/i.test(r.error.message||'') ? 'Seu perfil não pode desfazer a entrada. Peça a um administrador ou ao caixa.' : 'Não foi possível desfazer agora. Confira a conexão e tente de novo.', 'error'); return; }
  if(!(r.data && r.data.ja)){
    ncnTrocarInsumos(r.data && r.data.insumos, antes);
    const deltas = {}; Object.entries(n.estoque_deltas||{}).forEach(([id,q])=>{ if(Number(q)>0) deltas[id] = Number(q); });
    ncnMovimentos(n, deltas, 'saida', 'Desfeita a '+(ncSemNota(n) ? ncDocumento(n).replace(/^C/,'c') : ncDocumento(n)));
    save('stockMovements');
    logAction('Nota de compra '+(n.numero||'')+': entrada no estoque desfeita');
  }
  await notasCompraRecarregar();
  toast('Entrada no estoque desfeita.');
});
