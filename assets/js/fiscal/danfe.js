/* ============ DANFE (VER NOTA) ============ */
// t-danfe (17/12/2026, pedido do dono): ver a nota de compra inteira no formato do DANFE e baixar em PDF.
// Caminho A (escolha do dono): a folha é montada aqui a partir do XML já salvo (notas_entrada.xml), sem serviço novo
// e sem guardar arquivo; vale também para as notas antigas. Visual B das maquetes (folha A4 na tela).
// O PDF sai pela impressão do navegador ("Salvar como PDF"): o CSS de impressão mostra só a folha.

// Primeiro elemento com o nome (ignora o namespace da NF-e), dentro de `de`.
function danfeTag(de, nome){ return de ? de.getElementsByTagNameNS('*', nome)[0] || null : null; }
function danfeTxt(de, nome){ const e = danfeTag(de, nome); return e ? String(e.textContent || '').trim() : ''; }
function danfeNum(de, nome){ const v = Number(danfeTxt(de, nome)); return Number.isFinite(v) ? v : 0; }
function danfeEndereco(e){
  if(!e) return '';
  const rua = [danfeTxt(e, 'xLgr'), danfeTxt(e, 'nro')].filter(Boolean).join(', ');
  return [rua, danfeTxt(e, 'xBairro'), [danfeTxt(e, 'xMun'), danfeTxt(e, 'UF')].filter(Boolean).join('-')].filter(Boolean).join(' · ');
}

// XML da NF-e (55) ou NFC-e (65) → objeto da folha; null se não der para ler.
function danfeLer(xml){
  if(!xml || typeof xml !== 'string') return null;
  let doc;
  try{ doc = new DOMParser().parseFromString(xml, 'application/xml'); }catch(e){ return null; }
  if(!doc || doc.getElementsByTagName('parsererror').length) return null;
  const inf = danfeTag(doc, 'infNFe');
  if(!inf) return null;
  const ide = danfeTag(inf, 'ide'), emit = danfeTag(inf, 'emit'), dest = danfeTag(inf, 'dest');
  const icmsTot = danfeTag(danfeTag(inf, 'total'), 'ICMSTot'), prot = danfeTag(doc, 'infProt');
  const doc14 = e => danfeTxt(e, 'CNPJ') || danfeTxt(e, 'CPF');
  const itens = [...inf.getElementsByTagNameNS('*', 'det')].map(d => {
    const p = danfeTag(d, 'prod'), imp = danfeTag(d, 'imposto'), icms = danfeTag(imp, 'ICMS');
    const grupo = icms && icms.firstElementChild;
    const cst = grupo ? (danfeTxt(grupo, 'CST') || danfeTxt(grupo, 'CSOSN')) : '';
    return { codigo:danfeTxt(p, 'cProd'), nome:danfeTxt(p, 'xProd'), ncm:danfeTxt(p, 'NCM'), cst:(grupo ? danfeTxt(grupo, 'orig') : '') + cst,
      cfop:danfeTxt(p, 'CFOP'), un:danfeTxt(p, 'uCom'), qtd:danfeNum(p, 'qCom'), unit:danfeNum(p, 'vUnCom'), total:danfeNum(p, 'vProd'),
      icms:grupo ? danfeNum(grupo, 'vICMS') : 0 };
  });
  const dups = [...inf.getElementsByTagNameNS('*', 'dup')].map(d => ({ numero:danfeTxt(d, 'nDup'), vencimento:danfeTxt(d, 'dVenc'), valor:danfeNum(d, 'vDup') }));
  const chave = String(inf.getAttribute('Id') || '').replace(/^NFe/, '') || danfeTxt(prot, 'chNFe');
  return {
    chave, modelo:Number(danfeTxt(ide, 'mod')) || 0, numero:danfeTxt(ide, 'nNF'), serie:danfeTxt(ide, 'serie'),
    emissao:danfeTxt(ide, 'dhEmi') || danfeTxt(ide, 'dEmi'), natureza:danfeTxt(ide, 'natOp'), tipo:danfeTxt(ide, 'tpNF'),
    protocolo:danfeTxt(prot, 'nProt'), protocoloEm:danfeTxt(prot, 'dhRecbto'),
    emit:{ nome:danfeTxt(emit, 'xNome'), fantasia:danfeTxt(emit, 'xFant'), cnpj:doc14(emit), ie:danfeTxt(emit, 'IE'),
      fone:danfeTxt(danfeTag(emit, 'enderEmit'), 'fone'), endereco:danfeEndereco(danfeTag(emit, 'enderEmit')) },
    dest:dest ? { nome:danfeTxt(dest, 'xNome'), doc:doc14(dest), ie:danfeTxt(dest, 'IE'), endereco:danfeEndereco(danfeTag(dest, 'enderDest')) } : null,
    dups,
    tot:{ bc:danfeNum(icmsTot, 'vBC'), icms:danfeNum(icmsTot, 'vICMS'), bcst:danfeNum(icmsTot, 'vBCST'), st:danfeNum(icmsTot, 'vST'),
      ipi:danfeNum(icmsTot, 'vIPI'), frete:danfeNum(icmsTot, 'vFrete'), seguro:danfeNum(icmsTot, 'vSeg'), desconto:danfeNum(icmsTot, 'vDesc'),
      outros:danfeNum(icmsTot, 'vOutro'), produtos:danfeNum(icmsTot, 'vProd'), nota:danfeNum(icmsTot, 'vNF') },
    itens, info:danfeTxt(danfeTag(inf, 'infAdic'), 'infCpl')
  };
}

const danfeVal = n => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits:2, maximumFractionDigits:2 });
const danfeQtd = n => (Number(n) || 0).toLocaleString('pt-BR', { maximumFractionDigits:4 });
function danfeData(s){ const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? ' ' + m[4] + ':' + m[5] : ''}` : '—'; }
function danfeDoc(d){
  const s = String(d || '').replace(/\D/g, '');
  if(s.length === 14) return s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if(s.length === 11) return s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return s || '—';
}
const danfeChave = c => String(c || '').replace(/(\d{4})(?=\d)/g, '$1 ');
const danfeCx = (rotulo, valor, cls) => `<div class="danfe-cx${cls ? ' ' + cls : ''}"><div class="danfe-r">${h(rotulo)}</div><div class="danfe-v">${valor === '' || valor == null ? '—' : h(valor)}</div></div>`;

// Só a folha (escapa tudo que vem do XML).
function danfeHtml(n){
  if(!n) return '';
  const e = n.emit, d = n.dest, t = n.tot;
  const dups = n.dups.length
    ? n.dups.map(x => danfeCx('Duplicata ' + (x.numero || ''), `venc. ${danfeData(x.vencimento)} · R$ ${danfeVal(x.valor)}`)).join('')
    : danfeCx('Fatura', 'Sem duplicatas na nota');
  const itens = n.itens.map(i => `<tr><td>${h(i.codigo)}</td><td>${h(i.nome)}</td><td>${h(i.ncm)}</td><td>${h(i.cst)}</td><td>${h(i.cfop)}</td><td>${h(i.un)}</td><td class="n">${h(danfeQtd(i.qtd))}</td><td class="n">${h(danfeVal(i.unit))}</td><td class="n">${h(danfeVal(i.total))}</td></tr>`).join('');
  return `<article class="danfe-folha" aria-label="Nota fiscal ${h(n.numero)}">
    <div class="danfe-g danfe-g-topo">
      <div class="danfe-cx"><div class="danfe-emit">${h(e.nome || '—')}</div><div class="danfe-v">${h(e.endereco || '')}${e.fone ? '<br>Fone ' + h(e.fone) : ''}</div></div>
      <div class="danfe-cx danfe-centro"><div class="danfe-tit">DANFE</div><div class="danfe-r">Documento auxiliar da ${n.modelo === 65 ? 'NFC-e' : 'NF-e'}</div><div class="danfe-v">${n.tipo === '0' ? '0 - Entrada' : '1 - Saída'}<br>Nº ${h(n.numero || '—')} · Série ${h(n.serie || '—')}</div></div>
      <div class="danfe-cx"><div class="danfe-r">Chave de acesso</div><div class="danfe-chave">${h(danfeChave(n.chave) || '—')}</div><div class="danfe-r danfe-esp">Protocolo de autorização</div><div class="danfe-v">${n.protocolo ? h(n.protocolo) + (n.protocoloEm ? ' · ' + h(danfeData(n.protocoloEm)) : '') : '—'}</div></div>
    </div>
    <div class="danfe-g danfe-g3">${danfeCx('Natureza da operação', n.natureza)}${danfeCx('Inscrição estadual', e.ie)}${danfeCx('CNPJ', danfeDoc(e.cnpj))}</div>
    <h3 class="danfe-sec">DESTINATÁRIO</h3>
    <div class="danfe-g danfe-g3">${danfeCx('Nome / razão social', d ? d.nome : '')}${danfeCx('CNPJ / CPF', d ? danfeDoc(d.doc) : '')}${danfeCx('Emissão', danfeData(n.emissao))}</div>
    <h3 class="danfe-sec">FATURA / DUPLICATAS</h3>
    <div class="danfe-g danfe-g2">${dups}</div>
    <h3 class="danfe-sec">CÁLCULO DO IMPOSTO</h3>
    <div class="danfe-g danfe-g6">${danfeCx('Base ICMS', danfeVal(t.bc))}${danfeCx('Valor ICMS', danfeVal(t.icms))}${danfeCx('Base ICMS ST', danfeVal(t.bcst))}${danfeCx('ICMS ST', danfeVal(t.st))}${danfeCx('IPI', danfeVal(t.ipi))}${danfeCx('Produtos', danfeVal(t.produtos))}${danfeCx('Frete', danfeVal(t.frete))}${danfeCx('Seguro', danfeVal(t.seguro))}${danfeCx('Desconto', danfeVal(t.desconto))}${danfeCx('Outras despesas', danfeVal(t.outros))}${danfeCx('Total da nota', danfeVal(t.nota), 'danfe-total')}</div>
    <h3 class="danfe-sec">DADOS DOS PRODUTOS</h3>
    <div class="danfe-tab"><table><thead><tr><th>Código</th><th>Descrição</th><th>NCM</th><th>CST</th><th>CFOP</th><th>Un</th><th class="n">Qtd</th><th class="n">Unit.</th><th class="n">Total</th></tr></thead><tbody>${itens || '<tr><td colspan="9">Sem itens.</td></tr>'}</tbody></table></div>
    ${danfeCx('Informações complementares', n.info)}
  </article>`;
}

function danfeBaixarXml(xml, nome){
  const url = URL.createObjectURL(new Blob([String(xml || '')], { type:'application/xml' }));
  const a = document.createElement('a');
  a.href = url; a.download = String(nome || 'nota') + '.xml';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// O navegador sugere o nome do PDF pelo título da página: troca durante a impressão e devolve depois.
// Revisão final: no celular window.print() não bloqueia; a classe e o título só saem no afterprint
// (com um prazo de segurança, se o navegador não mandar o evento).
function danfeImprimir(titulo){
  const antes = document.title;
  let feito = false;
  const fim = () => { if(feito) return; feito = true; document.title = antes; document.body.classList.remove('danfe-imprimindo'); };
  document.title = titulo || antes;
  document.body.classList.add('danfe-imprimindo');
  window.addEventListener('afterprint', fim, { once:true });
  setTimeout(fim, 60000);
  try{ window.print(); }catch(e){ fim(); }
}
let danfeFocoAntes = null;
function danfeFechar(){
  const c = document.getElementById('danfeCamada'); if(c) c.remove();
  document.removeEventListener('keydown', danfeTecla, true);
  const volta = danfeFocoAntes; danfeFocoAntes = null;
  if(c && volta && volta.isConnected && typeof volta.focus === 'function') volta.focus();
}
// Esc fecha sem chegar nas janelas de trás; Tab fica preso entre os botões da camada (aria-modal).
function danfeTecla(ev){
  const c = document.getElementById('danfeCamada'); if(!c) return;
  if(ev.key === 'Escape'){ ev.preventDefault(); ev.stopImmediatePropagation(); danfeFechar(); return; }
  if(ev.key !== 'Tab') return;
  const bts = [...c.querySelectorAll('button')]; if(!bts.length) return;
  const i = bts.indexOf(document.activeElement);
  if(ev.shiftKey && i <= 0){ ev.preventDefault(); bts[bts.length - 1].focus(); }
  else if(!ev.shiftKey && (i === -1 || i === bts.length - 1)){ ev.preventDefault(); bts[0].focus(); }
}

// Abre a folha em tela cheia. XML que não dá para ler: avisa e deixa só o Baixar XML.
function danfeAbrir(xml, opcoes){
  const o = opcoes || {}, n = danfeLer(xml);
  danfeFechar();
  danfeFocoAntes = document.activeElement;
  if(!n && typeof toast === 'function') toast('Não deu para ler esta nota.', 'error');
  const titulo = o.titulo || (n ? `NF-e ${n.numero} · ${n.emit.fantasia || n.emit.nome}` : 'Nota fiscal');
  const nomeArq = o.nomeArquivo || (n && n.chave ? 'NFe' + n.chave : 'nota');
  const nomePdf = n ? ('NFe-' + n.numero + '-' + (n.emit.fantasia || n.emit.nome || '')).replace(/[\\/:*?"<>|]+/g, ' ').trim() : 'NFe';
  const c = document.createElement('div');
  c.id = 'danfeCamada'; c.className = 'danfe-camada';
  c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-label', titulo);
  c.innerHTML = `<div class="danfe-barra">
      <div class="danfe-barra-esq"><button type="button" class="danfe-voltar" data-danfe="voltar">‹ Voltar</button><span class="danfe-barra-tit">${h(titulo)}</span></div>
      <div class="danfe-barra-dir"><button type="button" class="danfe-bt" data-danfe="xml">Baixar XML</button>${n ? '<button type="button" class="danfe-bt danfe-bt-pdf" data-danfe="pdf">Baixar PDF</button>' : ''}</div>
    </div>
    <div class="danfe-area">${n ? danfeHtml(n) : '<p class="danfe-ruim">Não deu para ler esta nota. Baixe o XML para abrir em outro programa.</p>'}</div>`;
  c.querySelector('[data-danfe="voltar"]').onclick = danfeFechar;
  c.querySelector('[data-danfe="xml"]').onclick = () => danfeBaixarXml(xml, nomeArq);
  const pdf = c.querySelector('[data-danfe="pdf"]'); if(pdf) pdf.onclick = () => danfeImprimir(nomePdf);
  document.body.appendChild(c);
  document.addEventListener('keydown', danfeTecla, true);
  c.querySelector('[data-danfe="voltar"]').focus();
}
