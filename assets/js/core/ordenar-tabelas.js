/* ============ ORDENAR TABELAS PELA COLUNA ============ */
/* 05/12/2026 (pedido do dono): "em todo tipo de relatório ou cadastro, clicar na coluna e organizar crescente ou
   decrescente". Vale para toda <table> das telas e janelas: 1º clique crescente, 2º decrescente, 3º volta à ordem
   original. Entende valor (R$ 1.234,56), número, porcentagem, data (dd/mm/aaaa [hh:mm] ou dd/mm) e texto (sem
   acento, números em ordem natural). Linhas de total/rodapé (tfoot, ou com quantidade diferente de células)
   ficam no fim.
   Fica de fora: cabeçalho que já tem a sua própria ordenação (onclick, ex.: Produtos e Clientes), tabela com
   data-sem-ordenar e tabela sem cabeçalho.
   A tela redesenha sozinha (atualização periódica, filtro): a ordem escolhida é reaplicada na tabela nova com o
   mesmo cabeçalho na mesma tela, enquanto o sistema estiver aberto. */
const ordTabEstado = new Map(); // chave da tabela -> { col, dir }
let ordTabAgendado = false;

function ordTabTexto(td){ return td ? String(td.innerText || td.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
function ordTabValor(t){
  if(!t || t==='—' || t==='-') return { tipo:0 };
  let m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[^\d]+(\d{1,2}):(\d{2}))?/);
  if(m) return { tipo:1, v:Date.UTC(+m[3], +m[2]-1, +m[1], +(m[4]||0), +(m[5]||0)) };
  m = t.match(/^(\d{2})\/(\d{2})(?:[^\d\/]+(\d{1,2}):(\d{2}))?$/);
  if(m) return { tipo:1, v:Date.UTC(2000, +m[2]-1, +m[1], +(m[3]||0), +(m[4]||0)) };
  m = t.match(/^([−-])?\s*(?:R\$\s*)?([−-])?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?\s*(%|un|kg|x)?$/i);
  if(m){ const n = Number(m[3].replace(/\./g,'') + '.' + (m[4]||'0')); return { tipo:1, v:(m[1]||m[2]) ? -n : n }; }
  return { tipo:2, v:t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'') };
}
function ordTabComparar(a, b){
  if(a.tipo===0 || b.tipo===0) return (a.tipo===0) - (b.tipo===0); // vazio sempre no fim
  if(a.tipo===1 && b.tipo===1) return a.v - b.v;
  if(a.tipo!==b.tipo) return a.tipo - b.tipo; // números antes de texto
  return a.v.localeCompare(b.v, 'pt-BR', { numeric:true });
}
function ordTabCabecalho(table){
  const tr = table.tHead && table.tHead.rows.length ? table.tHead.rows[table.tHead.rows.length-1] : null;
  if(tr) return tr;
  const primeira = table.rows[0];
  return primeira && primeira.cells.length && [...primeira.cells].every(c=>c.tagName==='TH') ? primeira : null;
}
function ordTabChave(table, tr){
  const view = table.closest('.view, .modal');
  const onde = view ? (view.id || (view.querySelector('.modal-title, h2, h3') || {}).textContent || 'modal') : 'pagina';
  return onde + '|' + [...tr.cells].map(c=>ordTabTexto(c)).join('|');
}
function ordTabPodeOrdenar(table, th){
  if(!table || table.hasAttribute('data-sem-ordenar') || table.closest('[data-sem-ordenar]')) return false;
  if(!th || th.hasAttribute('onclick') || th.colSpan > 1 || th.closest('.th-ordena[onclick]')) return false;
  return !!table.closest('.view, .modal');
}
function ordTabCorpo(table, tr){
  const corpo = table.tBodies[0];
  if(corpo) return corpo;
  return tr.parentElement; // tabela sem tbody: o cabeçalho e as linhas dividem o mesmo pai
}
function ordTabAplicar(table, col, dir){
  const cab = ordTabCabecalho(table); if(!cab) return;
  const corpo = ordTabCorpo(table, cab); if(!corpo) return;
  const n = cab.cells.length;
  const linhas = [...corpo.rows].filter(r=>r!==cab);
  linhas.forEach((r, i)=>{ if(r.dataset.ordOrig===undefined) r.dataset.ordOrig = String(i); });
  const normais = linhas.filter(r=>r.cells.length===n && !r.classList.contains('total') && !r.hasAttribute('data-fixa'));
  const fixas = linhas.filter(r=>!normais.includes(r));
  const vals = new Map(normais.map(r=>[r, ordTabValor(ordTabTexto(r.cells[col]))]));
  normais.sort((a, b)=>{
    if(!dir) return Number(a.dataset.ordOrig) - Number(b.dataset.ordOrig);
    const c = ordTabComparar(vals.get(a), vals.get(b));
    const vazio = vals.get(a).tipo===0 || vals.get(b).tipo===0;
    return (c ? (vazio ? c : c*dir) : 0) || Number(a.dataset.ordOrig) - Number(b.dataset.ordOrig);
  });
  const frag = document.createDocumentFragment();
  (dir ? [...normais, ...fixas] : linhas.slice().sort((a,b)=>Number(a.dataset.ordOrig)-Number(b.dataset.ordOrig))).forEach(r=>frag.appendChild(r));
  corpo.appendChild(frag);
  [...cab.cells].forEach((c, i)=>{
    if(c.hasAttribute('onclick')) return;
    const ativa = dir && i===col;
    c.classList.add('th-ordena'); c.classList.toggle('ativa', !!ativa);
    c.setAttribute('aria-sort', ativa ? (dir===1 ? 'ascending' : 'descending') : 'none');
    let seta = c.querySelector(':scope > .seta-auto');
    if(!seta){ seta = document.createElement('span'); seta.className = 'seta seta-auto'; seta.setAttribute('aria-hidden','true'); c.appendChild(seta); }
    seta.textContent = ativa ? (dir===1 ? '▲' : '▼') : '';
  });
  table.dataset.ordenada = col + ':' + dir;
}
document.addEventListener('click', ev=>{
  const th = ev.target.closest && ev.target.closest('th');
  if(!th || ev.target.closest('input, button, select, a, label')) return;
  const table = th.closest('table'); if(!ordTabPodeOrdenar(table, th)) return;
  const cab = ordTabCabecalho(table); if(!cab || th.parentElement!==cab) return;
  const chave = ordTabChave(table, cab), atual = ordTabEstado.get(chave), col = th.cellIndex;
  const dir = !atual || atual.col!==col ? 1 : atual.dir===1 ? -1 : 0;
  if(dir) ordTabEstado.set(chave, { col, dir }); else ordTabEstado.delete(chave);
  ordTabAplicar(table, col, dir);
});
// Teclado: Enter ou espaço no cabeçalho (ele ganha tabindex quando fica ordenável).
document.addEventListener('keydown', ev=>{
  if(ev.key!=='Enter' && ev.key!==' ') return;
  const th = ev.target && ev.target.tagName==='TH' ? ev.target : null; if(!th || th.hasAttribute('onclick')) return;
  ev.preventDefault(); th.click();
});
// Tabela redesenhada: marca os cabeçalhos como ordenáveis e reaplica a ordem escolhida.
function ordTabVarrer(){
  ordTabAgendado = false;
  document.querySelectorAll('.view.active table, .modal table').forEach(table=>{
    const cab = ordTabCabecalho(table); if(!cab) return;
    const algum = [...cab.cells].find(c=>ordTabPodeOrdenar(table, c)); if(!algum) return;
    [...cab.cells].forEach(c=>{ if(ordTabPodeOrdenar(table, c) && !c.classList.contains('th-ordena')){ c.classList.add('th-ordena'); c.tabIndex = 0; c.title = c.title || 'Clique para ordenar'; } });
    const est = ordTabEstado.get(ordTabChave(table, cab));
    if(est && table.dataset.ordenada !== est.col + ':' + est.dir) ordTabAplicar(table, est.col, est.dir);
  });
}
if(typeof MutationObserver==='function' && document.body){
  new MutationObserver(()=>{ if(!ordTabAgendado){ ordTabAgendado = true; requestAnimationFrame(ordTabVarrer); } })
    .observe(document.body, { childList:true, subtree:true });
}
