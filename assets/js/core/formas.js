/* ============ FORMAS DE PAGAMENTO (modelo) ============
   09/11 (pedido do dono): uma lista única de formas, configurável. Cada forma tem um tipo
   (que define o código fiscal tPag e o grupo dos totais), onde aparece e quem confere.
   Tela, pontos de pagamento, fechamento e relatórios leem daqui. */
const FORMAS_TIPOS = {
  dinheiro:         { label:'Dinheiro',                          tPag:'01' },
  credito:          { label:'Cartão de crédito',                 tPag:'03' },
  debito:           { label:'Cartão de débito',                  tPag:'04' },
  fiado:            { label:'Fiado / crédito da loja',           tPag:'05' },
  vale_alimentacao: { label:'Vale-alimentação',                  tPag:'10' },
  vale_refeicao:    { label:'Vale-refeição',                     tPag:'11' },
  vale_presente:    { label:'Vale-presente',                     tPag:'12' },
  deposito:         { label:'Depósito bancário',                 tPag:'16' },
  pix:              { label:'Pix',                               tPag:'17' },
  // 09/11 (pedido do dono): chave ou QR fixo; o tPag 17 é só do QR gerado a cada venda.
  pix_estatico:     { label:'Pix estático',                      tPag:'20' },
  transferencia:    { label:'Transferência ou carteira digital', tPag:'18' },
  fidelidade:       { label:'Programa de fidelidade ou cashback', tPag:'19' },
  outros:           { label:'Outros',                            tPag:'99' },
};
// Formas com que todo estabelecimento começa (equivalem ao que existia antes).
const FORMAS_INICIAIS = [
  { method:'dinheiro', nome:'Dinheiro', tipo:'dinheiro', naVenda:true, noFiado:true,  confere:'operador' },
  { method:'credito',  nome:'Crédito',  tipo:'credito',  naVenda:true, noFiado:true,  confere:'admin' },
  { method:'debito',   nome:'Débito',   tipo:'debito',   naVenda:true, noFiado:true,  confere:'admin' },
  { method:'pix',      nome:'Pix',      tipo:'pix',      naVenda:true, noFiado:true,  confere:'admin' },
  { method:'vale',     nome:'Vale',     tipo:'vale_refeicao', naVenda:true, noFiado:false, confere:'admin' },
  { method:'fiado',    nome:'Fiado',    tipo:'fiado',    naVenda:true, noFiado:false, confere:'ninguem' },
];
// Iniciais + o que o administrador gravou em state.paymentMethods. Item com o method de uma
// inicial a substitui; item antigo (só nome, sem method) vira extra do tipo Outros.
function listaDeFormas(){
  const lista = FORMAS_INICIAIS.map(f=>({ ...f }));
  const gravadas = (typeof state!=='undefined' && state && Array.isArray(state.paymentMethods)) ? state.paymentMethods : [];
  gravadas.forEach(item=>{
    if(!item) return;
    if(item.method){
      const i = lista.findIndex(f=>f.method===item.method);
      if(i>=0) lista[i] = { ...lista[i], ...item };
      else lista.push({ ...item });
    } else if(item.nome){
      lista.push({ ...item, method:'outro:'+item.nome, tipo:'outros', naVenda:true, noFiado:true, confere:'ninguem' });
    }
  });
  return lista;
}
function formaPorMetodo(m){ return listaDeFormas().find(f=>f.method===m) || null; }
// t-taxa: taxa da maquininha e prazo de repasse ficam na própria forma, para o escritório contábil
// calcular a taxa por venda. Dinheiro e Fiado não passam por maquininha; "salario" não é forma (taxa 0).
function formaTemTaxa(tipo){ return tipo!=='dinheiro' && tipo!=='fiado'; }
function taxaDaForma(method){
  const f = formaPorMetodo(method);
  if(!f || !formaTemTaxa(f.tipo)) return { taxaPct:0, prazoDias:0 };
  const t = Number(f.taxaPct), p = Number(f.prazoDias);
  return { taxaPct: isFinite(t) && t>0 ? t : 0, prazoDias: isFinite(p) && p>0 ? p : 0 };
}
function valorDaTaxa(amount, taxaPct){
  const a = Number(amount), t = Number(taxaPct);
  if(!isFinite(a) || !isFinite(t)) return 0;
  return arredondaCentavos(a*t/100);
}
// t-taxa: taxa e líquido de UM pagamento, pelo snapshot gravado nele (nunca pela forma de hoje); sem taxaPct (venda antiga) = taxa 0.
function liquidoDoPagamento(p){
  const v = Math.round((Number(p&&(p.amount!=null?p.amount:p.valor))||0)*100)/100;
  const taxa = valorDaTaxa(v, p&&p.taxaPct);
  return { taxa, liquido: arredondaCentavos(v-taxa) };
}
// t-taxa: dia (aaaa-mm-dd, local) em que o dinheiro cai = dia do pagamento + prazo em dias corridos.
function dataPrevista(at, prazoDias){
  const dia = localDay(at); if(!dia) return '';
  const n = Math.max(0, Math.floor(Number(prazoDias))||0);
  const d = new Date(dia+'T12:00:00'); d.setDate(d.getDate()+n);
  return localDay(d);
}
// Aceita "1,99" ou "1.99"; vazio = 0. Fora de 0–20 ou não numérico = null (a tela avisa).
function lerTaxaDigitada(txt){
  const s = String(txt==null?'':txt).trim().replace(',','.');
  if(s==='') return 0;
  if(!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(parseFloat(s)*100)/100;
  return n>=0 && n<=20 ? n : null;
}
function formasNaVenda(){ return listaDeFormas().filter(f=>f.naVenda); }
function formasNoFiado(){ return listaDeFormas().filter(f=>f.noFiado); }
// Valor legado ('Dinheiro', 'Pix', 'Cartão') vira a chave minúscula sem acento; 'forma:x' e 'outro:Nome' ficam como estão.
function normalizarMetodo(m){
  if(typeof m!=='string') return '';
  if(m.startsWith('forma:') || m.startsWith('outro:')) return m;
  return m.trim().normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
}
function tPagDoMetodo(m){
  const f = formaPorMetodo(normalizarMetodo(m)) || formaPorMetodo(m);
  const t = f && FORMAS_TIPOS[f.tipo];
  return t ? t.tPag : null;
}
// Grupo dos totais por tipo.
function grupoDoTipo(tipo){
  return tipo==='credito'||tipo==='debito' ? 'cartao' : (tipo==='pix'||tipo==='pix_estatico') ? 'pix' : tipo==='dinheiro' ? 'dinheiro' : tipo==='fiado' ? 'fiado' : 'outros';
}
