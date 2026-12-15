/* ============ IMPRESSÃO: FICHA NA MAQUININHA (Smart POS) ============ */
// t-ctef-imprimir (10/12/2026, pedido do dono para a Festa do Branco): colaborador ligado a uma maquininha com código
// ativado (Recebimentos) e com "Imprimir as fichas na maquininha" marcado tem as fichas do pedido impressas nela, em
// vez das impressoras das estações. A ConnectTEF só aceita IMAGEM (texto derruba o app da maquininha: "Bitmap null",
// teste no clube 10/12): a ficha (mesmo modelo das impressoras, buildTicketLines) é desenhada num PNG de 384 px
// (papel de 58 mm) e vai pela função "cobranca" (acao "imprimir"). Falhou? A ficha sai na impressora de sempre.

const FICHA_MAQ_LARGURA = 384, FICHA_MAQ_COLUNAS = 32;
let _fichaMaqTerminais = null; // { em, lista }: lido no máximo a cada 5 min

function fichasNaMaquininhaLigado(){
  return !!(typeof currentUser!=='undefined' && currentUser && currentUser.fichasNaMaquininha===true && currentUser.maquininhaId);
}
async function fichaMaqTerminal(maquininhaId){
  if(!maquininhaId || !(typeof isCloudMode==='function' && isCloudMode() && typeof supabaseClient!=='undefined' && supabaseClient)) return null;
  if(!_fichaMaqTerminais || Date.now()-_fichaMaqTerminais.em > 5*60*1000){
    try{
      const { data, error } = await supabaseClient.from('pagamento_terminais').select('id,maquininha_id,codigo');
      _fichaMaqTerminais = { em:Date.now(), lista: error ? [] : (data||[]) };
    }catch(e){ _fichaMaqTerminais = { em:Date.now(), lista:[] }; }
  }
  return _fichaMaqTerminais.lista.find(t=>t.maquininha_id===maquininhaId && t.codigo) || null;
}

// Linhas da ficha (buildTicketLines) → PNG em base64. Mesma quebra das impressoras (fichaRows), em 32 colunas;
// letra grande = 16 colunas; "tall" = dobro da altura; "inv" = branco no fundo preto.
function fichaLinhasParaPng(L){
  const W = FICHA_MAQ_LARGURA, COL = FICHA_MAQ_COLUNAS, FONTE = 'Consolas, "DejaVu Sans Mono", "Roboto Mono", "Courier New", monospace';
  const blocos = [];
  L.forEach(l=>{
    if(l.sep){ blocos.push({ sep:l.sep }); return; }
    const size = Math.max(1, Math.min(2, Number(l.size)||1));
    const cols = Math.floor(COL/size), px = Math.floor(W/cols/0.6);
    fichaRows(Object.assign({}, l, { size:1 }), cols).forEach(r=>blocos.push({ texto: l.center ? r.trim() : r, centro:!!l.center, px, alto: l.tall ? 2 : 1, inv:!!l.inv, negrito: l.bold!==false }));
  });
  const altoDe = b => b.sep ? 18 : Math.round(b.px*1.25*b.alto);
  const H = blocos.reduce((s,b)=>s+altoDe(b), 0) + 24;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  let y = 8;
  blocos.forEach(b=>{
    const a = altoDe(b);
    if(b.sep){ x.fillStyle = '#000'; if(b.sep==='=') { x.fillRect(0, y+6, W, 2); x.fillRect(0, y+10, W, 2); } else x.fillRect(0, y+8, W, 2); y += a; return; }
    if(b.inv){ x.fillStyle = '#000'; x.fillRect(0, y, W, a); }
    x.fillStyle = b.inv ? '#fff' : '#000';
    x.font = (b.negrito ? 'bold ' : '') + b.px + 'px ' + FONTE; x.textBaseline = 'top'; x.textAlign = b.centro ? 'center' : 'left';
    x.save(); x.translate(0, y + Math.round(b.px*0.12*b.alto)); x.scale(1, b.alto);
    x.fillText(b.texto, b.centro ? W/2 : 4, 0, W-8); x.restore();
    y += a;
  });
  return c.toDataURL('image/png');
}

// Manda as fichas do pedido para a maquininha do colaborador. Devolve os trabalhos que NÃO foram (para a impressora).
async function imprimirFichasNaMaquininha(who, cota, local, jobs, orderNumber){
  const term = await fichaMaqTerminal(currentUser.maquininhaId);
  if(!term){ toast('A maquininha deste colaborador não está ativada para imprimir. A ficha saiu na impressora.'); return jobs; }
  const sobra = [];
  for(const job of jobs){
    let r = null;
    try{
      const mesmas = jobs.filter(j=>j.estacao===job.estacao), fracao = mesmas.length>1 ? (mesmas.indexOf(job)+1)+'/'+mesmas.length : ''; // 10/12 noite: 1/2, 2/2
      const L = buildTicketLines(who, cota, local, job.estacao, job.items, orderNumber, null, '', fracao ? Object.assign({}, fichaConfig(), { fracao }) : undefined);
      r = await recebimentosChamar({ acao:'imprimir', terminalId:term.id, imagem:fichaLinhasParaPng(L) });
    }catch(e){ r = null; }
    if(!(r && r.ok)) sobra.push(job);
  }
  if(sobra.length) toast('A maquininha não recebeu '+(sobra.length===jobs.length?'as fichas':sobra.length+' ficha(s)')+'. Saiu na impressora.');
  else toast(jobs.length===1 ? 'Ficha enviada para a maquininha.' : jobs.length+' fichas enviadas para a maquininha.');
  return sobra;
}
