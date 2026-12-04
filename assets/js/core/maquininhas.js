/* ============ MAQUININHAS (modelo) ============
   30/11 (t-maq, pedido do dono): cadastro de maquininhas de cartão de qualquer marca, cada uma com
   taxa e prazo por tipo (débito, crédito à vista, parcelado 2x–12x, Pix, vale). No recebimento o
   caixa escolhe em qual maquininha passou; a taxa e o prazo daquela combinação ficam gravados no
   pagamento (retrato), e mudar ou desativar a maquininha depois não reescreve o passado.
   Sem nenhuma maquininha ativa para o tipo, vale a taxa da forma (taxaDaForma), como antes.
   Formato de cada item de state.maquininhas:
   { id, nome, cnpjCredenciadora|null, ativa,
     debito|credito|pix|vale: {taxaPct,prazoDias}|null,
     parcelado: { prazoDias, taxas:{ "2":pct, ..., "12":pct } }|null } */

// Bloco da maquininha usado por cada tipo de forma. Pix estático, dinheiro, fiado e os demais: null.
function blocoDoTipo(tipo){
  if(tipo==='debito') return 'debito';
  if(tipo==='credito') return 'credito';
  if(tipo==='pix') return 'pix';
  if(tipo==='vale_alimentacao' || tipo==='vale_refeicao') return 'vale';
  return null;
}
function blocoDoMetodo(method){
  const f = formaPorMetodo(normalizarMetodo(method)) || formaPorMetodo(method);
  return f ? blocoDoTipo(f.tipo) : null;
}
function taxasDoParcelado(maq){
  const out = {};
  const t = maq && maq.parcelado && maq.parcelado.taxas;
  if(!t || typeof t!=='object') return out;
  for(let n=2; n<=12; n++){
    const v = Number(t[String(n)]);
    if(t[String(n)]!=null && t[String(n)]!=='' && isFinite(v) && v>=0) out[n] = v;
  }
  return out;
}
// t-rec3 (03/12, pedido do dono): o estabelecimento escolhe se parcela. Desligado = crédito só à vista em todo lugar.
function permiteParcelar(){ return !(typeof state!=='undefined' && state && state.settings && state.settings.permiteParcelar===false); }
// t-rec3: "Cobrar na maquininha pelo caixa" (Configurações › Integrações › Recebimentos). Entra desligada.
function maquininhaNoCaixa(){ return !!(typeof state!=='undefined' && state && state.settings && state.settings.maquininhaNoCaixa===true); }
// t-rec3: quem paga os juros do parcelado, escolhido no cadastro da maquininha. Ausente = a casa (estabelecimento).
function jurosDoParcelado(maq){ return maq && maq.parcelado && maq.parcelado.juros==='administradora' ? 'administradora' : 'estabelecimento'; }
function maquininhaFazBloco(maq, bloco){
  if(!maq || !bloco) return false;
  if(bloco==='credito') return !!maq.credito || (permiteParcelar() && Object.keys(taxasDoParcelado(maq)).length>0);
  return !!maq[bloco];
}
function maquininhasDoMetodo(method){
  const bloco = blocoDoMetodo(method);
  if(!bloco) return [];
  const lista = (typeof state!=='undefined' && state && Array.isArray(state.maquininhas)) ? state.maquininhas : [];
  return lista.filter(m=>m && m.ativa!==false && maquininhaFazBloco(m, bloco));
}
function precisaMaquininha(method){ return !!maquininhaPadraoAqui(method); }
// Lista mostrada no pagamento. 04/12 (dono, fiado no caixa sem ir para a maquininha): aparece para todos;
// obrigatória e já marcada só para quem está ligado (precisaMaquininha). Para os demais é opcional: tocar na
// maquininha manda o valor para ela (TEF); sem tocar, segue digitado na maquininha.
function maquininhasAqui(method){ return maquininhasDoMetodo(method); }
// 04/12 (pedido do dono): "deixar as 2 Stones ligadas direto com os caixas, para não precisar selecionar".
// Maquininha do colaborador (cadastro do colaborador) ou a marcada com o caixa deste aparelho (caixaId) já vem escolhida.
// 04/12 (regra do dono): "a maquininha é obrigatória apenas para os usuários vinculados a ela na configuração".
// Sem ligação (nem no colaborador nem no caixa deste aparelho): null e a escolha da maquininha nem aparece.
function maquininhaPadraoAqui(method){
  const lista = maquininhasDoMetodo(method);
  // 04/12 (pedido do dono): colaborador ligado a uma maquininha (garçom com a Stone dele) vem antes do caixa.
  const doUsuario = typeof currentUser!=='undefined' && currentUser && currentUser.maquininhaId ? lista.find(m=>m.id===currentUser.maquininhaId) : null;
  if(doUsuario) return doUsuario;
  const cx = typeof caixaDoAparelho==='function' ? caixaDoAparelho() : null;
  if(!cx) return null;
  const doCaixa = lista.filter(m=>m.caixaId===cx);
  return doCaixa.length===1 ? doCaixa[0] : null;
}
// 1 = à vista (se o crédito à vista estiver preenchido), mais os números do parcelado com taxa.
function opcoesDeParcelas(maq){
  const out = [];
  if(maq && maq.credito) out.push(1);
  if(!permiteParcelar()) return out;
  Object.keys(taxasDoParcelado(maq)).map(Number).sort((a,b)=>a-b).forEach(n=>out.push(n));
  return out;
}
function numeroOuZero(v){ const n = Number(v); return isFinite(n) && n>0 ? n : 0; }
// Retrato gravado no pagamento. null = a combinação não existe (maquininha some, desativada, não faz o tipo ou a parcela).
// 04/12 (pedido do dono): taxa por bandeira, como na tabela da Stone. Fica em maq.bandeiras[CHAVE] =
// { debito, credito, parcelado:{ '2':x, ... } } (só %; o prazo é o da forma). Vale quando a maquininha integrada (TEF)
// devolve a bandeira; sem bandeira ou sem taxa para ela, segue a taxa geral da forma.
const BANDEIRAS = [['VISA','Visa'],['MASTERCARD','Mastercard'],['ELO','Elo'],['AMEX','Amex'],['HIPERCARD','Hipercard'],['HIPER','Hiper'],['CABAL','Cabal'],['DINERS','Diners']];
function bandeiraChave(txt){
  const t = String(txt||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/[^A-Z]/g,'');
  if(!t) return '';
  if(t.startsWith('MASTER') || t==='MAESTRO') return 'MASTERCARD';
  if(t.startsWith('AMERICAN') || t.startsWith('AMEX')) return 'AMEX';
  if(t.startsWith('HIPERCARD')) return 'HIPERCARD';
  if(t.startsWith('HIPER')) return 'HIPER';
  if(t.startsWith('VISA') || t==='ELECTRON') return 'VISA';
  if(t.startsWith('ELO')) return 'ELO';
  if(t.startsWith('DINERS')) return 'DINERS';
  if(t.startsWith('CABAL')) return 'CABAL';
  return t;
}
function taxaDaBandeira(maq, bandeira, bloco, n){
  const b = maq && maq.bandeiras && maq.bandeiras[bandeiraChave(bandeira)];
  if(!b) return null;
  const v = bloco==='credito' && n>1 ? (b.parcelado||{})[String(n)] : b[bloco];
  return Number.isFinite(Number(v)) && v!==null && v!=='' ? Number(v) : null;
}
function retratoMaquininha(method, maquininhaId, parcelas, bandeira){
  const bloco = blocoDoMetodo(method);
  if(!bloco || !maquininhaId) return null;
  const maq = maquininhasDoMetodo(method).find(m=>m.id===maquininhaId);
  if(!maq) return null;
  let n = bloco==='credito' ? Math.floor(Number(parcelas))||1 : 1;
  let taxaPct, prazoDias;
  if(bloco==='credito' && n>1){
    if(!permiteParcelar()) return null;
    const taxas = taxasDoParcelado(maq);
    if(!(n in taxas)) return null;
    // t-rec3: com juros para o cliente (administradora), a casa recebe como crédito à vista: taxa e prazo do à vista.
    if(jurosDoParcelado(maq)==='administradora' && maq.credito){ taxaPct = maq.credito.taxaPct; prazoDias = maq.credito.prazoDias; }
    else { taxaPct = taxas[n]; prazoDias = maq.parcelado.prazoDias; }
  } else {
    const b = maq[bloco];
    if(!b) return null;
    n = 1; taxaPct = b.taxaPct; prazoDias = b.prazoDias;
  }
  if(bandeira){ // 04/12: taxa da bandeira (com juros para o cliente o parcelado é recebido como crédito à vista)
    const adm = bloco==='credito' && n>1 && jurosDoParcelado(maq)==='administradora';
    const tb = taxaDaBandeira(maq, bandeira, bloco, adm ? 1 : n);
    if(tb!==null) taxaPct = tb;
  }
  return { maquininhaId: maq.id, maquininhaNome: String(maq.nome||''), parcelas: n, taxaPct: numeroOuZero(taxaPct), prazoDias: Math.floor(numeroOuZero(prazoDias)),
    ...(bloco==='credito' ? { juros: n>1 ? jurosDoParcelado(maq) : 'estabelecimento' } : {}) };
}
function rotuloMaquininha(p){
  const nome = p && p.maquininhaNome ? String(p.maquininhaNome) : '';
  if(!nome) return '—';
  const n = Math.floor(Number(p.parcelas))||1;
  return n>1 ? nome+' · '+n+'x' : nome;
}
