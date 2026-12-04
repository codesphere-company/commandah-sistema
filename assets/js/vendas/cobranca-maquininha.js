/* ============ VENDAS: COBRANÇA NA MAQUININHA (t-rec3) ============ */
// Recebimentos etapa 3 (03/12/2026, pedido do dono): no caixa, a forma de maquininha com código ativado manda o
// valor, a forma e as parcelas para a maquininha (função "cobranca") e a parte só entra quando ela aprova.
// Só vale com "Cobrar na maquininha pelo caixa" ligado (maquininhaNoCaixa, Recebimentos). A tela de pagamento
// (vendas/pagamento.js) mostra a espera; aqui fica só a conversa com a função.

let _cobMaqTerminais = null; // lido uma vez por abertura da tela de pagamento
function cobMaqLimparCache(){ _cobMaqTerminais = null; }

// A maquininha cadastrada tem código ativado num recebimento? Sem a opção ligada ou sem nuvem: null (fluxo de hoje).
async function terminalDaMaquininha(maquininhaId){
  if(!maquininhaId || !maquininhaNoCaixa()) return null;
  if(!(typeof isCloudMode==='function' && isCloudMode() && typeof supabaseClient!=='undefined' && supabaseClient)) return null;
  if(!_cobMaqTerminais){
    try{
      const { data, error } = await supabaseClient.from('pagamento_terminais').select('id,maquininha_id,codigo');
      _cobMaqTerminais = error ? [] : (data||[]);
    }catch(e){ _cobMaqTerminais = []; }
  }
  return _cobMaqTerminais.find(t=>t.maquininha_id===maquininhaId) || null;
}

// Forma da maquininha no formato da função: débito, crédito, Pix ou voucher (vale).
function formaConnect(method){
  const b = blocoDoMetodo(method);
  if(b==='vale') return 'voucher';
  return ['debito','credito','pix'].includes(b) ? b : null;
}
// Forma que voltou da maquininha → forma de pagamento do sistema (a primeira ligada daquele tipo).
function metodoDaFormaConnect(forma, metodos){
  const bloco = forma==='voucher' ? 'vale' : forma;
  const m = (metodos||[]).find(x=>x && x.method && blocoDoMetodo(x.method)===bloco);
  return m ? m.method : null;
}

const COB_MAQ_FINAIS = ['paga','recusada','cancelada','expirada','devolvida','desconhecida'];
const COB_MAQ_INTERVALO = 2000;
const COB_MAQ_LIMITE = 16*60*1000; // a função expira em 15 min sem resposta; a tela desiste logo depois

// Cria a cobrança e pergunta a situação a cada 2 s até uma situação final.
// Devolve { promessa, cancelar }. promessa → { situacao, cobranca?, motivo? }; situacao 'falha' = não criou.
function cobrarNaMaquininha(o){
  let parar = false, id = null;
  const espera = ms => new Promise(r=>setTimeout(r, ms));
  const promessa = (async ()=>{
    const r = await recebimentosChamar({ acao:'cobrar', origem:'venda', origemId:o.origemId, valorCentavos:o.valorCentavos,
      capacidade:'maquininha', terminalId:o.terminalId, chave:o.chave, forma:o.forma||undefined, parcelas:o.parcelas||1,
      ...(o.parcelamento ? { parcelamento:o.parcelamento } : {}) });
    if(!r || r.falha || !r.cobranca) return { situacao:'falha', motivo:(r && r.falha) || 'Não deu para falar com a maquininha.' };
    let c = r.cobranca; id = c.id;
    if(o.aoMudar) o.aoMudar(c);
    const ate = Date.now()+COB_MAQ_LIMITE;
    while(!COB_MAQ_FINAIS.includes(c.situacao) && Date.now()<ate){
      await espera(COB_MAQ_INTERVALO);
      const q = await recebimentosChamar({ acao:'consultar', id });
      if(q && q.cobranca){ c = q.cobranca; if(o.aoMudar) o.aoMudar(c); }
      if(parar && !COB_MAQ_FINAIS.includes(c.situacao)){
        // Cancelar pedido: a função tenta tirar da fila; a ConnectTEF não deixa, então segue esperando a maquininha.
        const k = await recebimentosChamar({ acao:'cancelar', id });
        if(k && k.cobranca) c = k.cobranca;
        parar = false;
        if(!COB_MAQ_FINAIS.includes(c.situacao) && o.aoNaoCancelou) o.aoNaoCancelou();
      }
    }
    if(!COB_MAQ_FINAIS.includes(c.situacao)) return { situacao:'sem_resposta', cobranca:c, motivo:'A maquininha não respondeu.' };
    const d = c.dados_autorizacao || {};
    return { situacao:c.situacao, cobranca:c, motivo:d.mensagem || '' };
  })();
  return { promessa, cancelar(){ parar = true; } };
}
