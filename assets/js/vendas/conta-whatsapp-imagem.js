/* ============ COMANDA EM IMAGEM PARA O WHATSAPP (02/12, pedido do dono) ============
   Desenha a conta como uma tira de cupom (PNG), com o QR do Pix no fim, para ir como primeira mensagem da conta
   e da cobrança do fiado (vendas/conta-whatsapp.js e fiado-whatsapp.js). Tela aprovada em 02/12:
   https://claude.ai/artifact/QnaZjWymerQP466edKbDpa. Não é documento fiscal, e o papel diz isso.
   Se o aparelho não conseguir desenhar, devolve '' e a conta vai em texto, como antes. */
const CONTA_IMG_LARGURA = 640;
const CONTA_IMG_MAX = 1900000; // base64; a função whatsapp recusa acima de 2.000.000

function contaImagemQuando(d){
  return new Date(d || Date.now()).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' }).replace(',', '');
}
// dados = { titulo, infos:[[rótulo, valor]], itens:[{nome, preco, qtd, quando}], anterior, totais:[[rótulo, valor]], total }
function contaImagemDadosComanda(s){
  const m = contaWhatsappMembro(s), t = contaWhatsappTotais(s), totais = [];
  const infos = [['Cliente', (m && m.name) || s.customerName || '']];
  if(m && m.code) infos.push(['Cota', m.code]);
  infos.push(['Data', contaImagemQuando()]);
  if(t.service > TOLERANCIA_CENTAVO) totais.push([`Serviço (${serviceRatePct()}%)`, fmt(t.service)]);
  if(t.creditApplied > TOLERANCIA_CENTAVO) totais.push(['Crédito', '− ' + fmt(t.creditApplied)]);
  if(t.debt > TOLERANCIA_CENTAVO) totais.push(['Conta anterior', fmt(t.debt)]);
  if(t.partialPaid > TOLERANCIA_CENTAVO) totais.push(['Já pago', '− ' + fmt(t.partialPaid)]);
  if(totais.length) totais.unshift(['Subtotal', fmt(t.subtotal)]);
  return { titulo:s.orderNumber ? 'COMANDA Nº ' + s.orderNumber : 'COMANDA', infos, itens:contaWhatsappGrupos([s]), anterior:contaWhatsappAnterior(m, t.debt, [s.id]), totais, total:fmt(t.total) };
}
// Comandas fechadas hoje no fiado e o que sobra do saldo (conta anterior; negativo = já pago).
function contaFiadoAnterior(m){
  const debito = arredondaCentavos(Math.max(0, Number(m.debt)||0));
  const doFiado = p=>(p||[]).filter(x=>x.method==='fiado').reduce((a,x)=>a+(Number(x.amount)||0), 0);
  const hoje = (typeof todaysSalesForMember==='function' ? todaysSalesForMember(m.id) : [])
    .filter(s=>s.status==='closed' && !s.canceled && doFiado(s.payments) > TOLERANCIA_CENTAVO);
  const fiado = arredondaCentavos(hoje.reduce((a,s)=>a+doFiado(s.payments), 0)), resto = arredondaCentavos(debito - fiado);
  return { debito, hoje, fiado, resto, ant:contaWhatsappAnterior(m, resto, hoje.map(s=>s.id)) };
}
// Fiado: os itens são só das comandas fechadas hoje no fiado. As linhas somam sempre o saldo em aberto:
// consumo + serviço/ajustes + conta anterior (ou já pago).
function contaImagemDadosFiado(m){
  const { debito, hoje, fiado, resto, ant } = contaFiadoAnterior(m);
  const itens = contaWhatsappGrupos(hoje);
  const consumo = arredondaCentavos(itens.reduce((a,g)=>a+g.preco*g.qtd, 0));
  const ajuste = arredondaCentavos(fiado - consumo), totais = [];
  const linha = (rot, v)=>totais.push([rot, (v<0 ? '− ' : '') + fmt(Math.abs(v))]);
  if(itens.length){
    linha('Consumo de hoje', consumo);
    if(Math.abs(ajuste) > TOLERANCIA_CENTAVO) linha(ajuste>0 ? 'Serviço e ajustes' : 'Pago e descontos', ajuste);
    if(Math.abs(resto) > TOLERANCIA_CENTAVO) linha(resto>0 ? 'Conta anterior' : 'Já pago', resto);
  }
  const infos = [['Cliente', m.name || '']];
  if(m.code) infos.push(['Cota', m.code]);
  const ultima = hoje.map(s=>s.closedAt).filter(Boolean).sort().pop();
  infos.push([ultima ? 'Fechada em' : 'Data', contaImagemQuando(ultima)]);
  return { titulo:'CONTA EM ABERTO', infos, itens, anterior:ant, totais, total:fmt(debito) };
}
function contaImagemQrCanvas(brcode){
  if(!brcode || !window.QRCode) return null;
  const box = document.createElement('div');
  new QRCode(box, { text:brcode, width:360, height:360, colorDark:'#000000', colorLight:'#ffffff', correctLevel:QRCode.CorrectLevel.M });
  return box.querySelector('canvas');
}
// Logo do estabelecimento (02/12): sempre a do tema claro, porque o papel é branco. Só a guardada no sistema
// (data:), para o navegador deixar exportar o desenho. Sem logo ou com logo estragada, sai só o nome.
function contaImagemLogo(){
  const src = String((state.settings && state.settings.brandLogo) || '');
  if(!/^data:image\//.test(src)) return Promise.resolve(null);
  return new Promise(ok=>{
    const img = new Image(), prazo = setTimeout(()=>ok(null), 3000);
    img.onload = ()=>{ clearTimeout(prazo); ok(img.naturalWidth && img.naturalHeight ? img : null); };
    img.onerror = ()=>{ clearTimeout(prazo); ok(null); };
    img.src = src;
  });
}
// PNG em base64 (sem o prefixo data:). '' = não deu; quem chama manda o texto de sempre.
async function contaImagemPng(dados, brcode){
  try {
    const qr = contaImagemQrCanvas(brcode), logo = await contaImagemLogo();
    if(brcode && !qr) return '';
    const W = CONTA_IMG_LARGURA, M = 34, util = W - M*2;
    const cv = document.createElement('canvas'), cx = cv.getContext('2d');
    const fonte = (px, forte)=>`${forte ? '700 ' : ''}${px}px Consolas, "Roboto Mono", "Courier New", monospace`;
    const quebra = (txt, larg)=>{
      const out = []; let cur = '';
      String(txt||'').split(/\s+/).filter(Boolean).forEach(p=>{
        while(cx.measureText(p).width > larg && p.length>1){
          let n = p.length - 1; while(n>1 && cx.measureText(p.slice(0, n)).width > larg) n--;
          if(cur){ out.push(cur); cur = ''; }
          out.push(p.slice(0, n)); p = p.slice(n);
        }
        const junto = cur ? cur + ' ' + p : p;
        if(cur && cx.measureText(junto).width > larg){ out.push(cur); cur = p; } else cur = junto;
      });
      if(cur) out.push(cur);
      return out.length ? out : [''];
    };
    let y = 0, pintar = false;
    const centro = (txt, px, forte)=>{
      cx.font = fonte(px, forte);
      quebra(txt, util).forEach(l=>{ y += Math.round(px*1.35); if(pintar){ cx.textAlign = 'center'; cx.fillText(l, W/2, y); } });
    };
    const par = (a, b, px, forte)=>{
      cx.font = fonte(px, forte);
      const larg = Math.max(120, util - cx.measureText(b).width - 18);
      quebra(a, larg).forEach((l, i)=>{
        y += Math.round(px*1.4);
        if(!pintar) return;
        cx.textAlign = 'left'; cx.fillText(l, M, y);
        if(i===0){ cx.textAlign = 'right'; cx.fillText(b, W - M, y); }
      });
    };
    // Rótulo curto e valor longo (nome do cliente): quem quebra é o valor.
    const info = (a, b, px)=>{
      cx.font = fonte(px);
      quebra(b, util - cx.measureText(a).width - 18).forEach((l, i)=>{
        y += Math.round(px*1.4);
        if(!pintar) return;
        if(i===0){ cx.textAlign = 'left'; cx.fillText(a, M, y); }
        cx.textAlign = 'right'; cx.fillText(l, W - M, y);
      });
    };
    const risco = ()=>{
      y += 20;
      if(pintar){ cx.setLineDash([8, 6]); cx.strokeStyle = '#555'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(M, y); cx.lineTo(W - M, y); cx.stroke(); cx.setLineDash([]); }
      y += 4;
    };
    // Logo ao lado do nome, os dois centralizados juntos; o nome quebra no espaço que sobra.
    const cabecalho = nome=>{
      if(!logo){ centro(nome, 34, true); return; }
      const k = Math.min(200/logo.naturalWidth, 120/logo.naturalHeight), lw = Math.round(logo.naturalWidth*k), lh = Math.round(logo.naturalHeight*k);
      cx.font = fonte(34, true);
      const linhas = quebra(nome, util - lw - 20), alt = linhas.length*44, bloco = Math.max(lh, alt);
      const larg = Math.max(...linhas.map(l=>cx.measureText(l).width)), x = Math.round((W - (lw + 20 + larg))/2);
      if(pintar){
        cx.drawImage(logo, x, y + (bloco - lh)/2, lw, lh);
        cx.textAlign = 'left';
        linhas.forEach((l, i)=>cx.fillText(l, x + lw + 20, y + (bloco - alt)/2 + i*44 + 33));
      }
      y += bloco + 6;
    };
    const papel = ()=>{
      y = 24;
      cabecalho(((state.settings && state.settings.clubName) || 'Comanda').toUpperCase());
      centro(dados.titulo, 26);
      risco();
      dados.infos.filter(x=>x[1]).forEach(x=>info(x[0], String(x[1]), 25));
      const itens = lista=>lista.forEach(g=>{
        par(g.nome, fmt(g.preco*g.qtd), 25);
        cx.font = fonte(22); y += 29;
        if(pintar){
          cx.fillStyle = '#444';
          cx.textAlign = 'left'; cx.fillText(`${contaWhatsappQtd(g.qtd)} x ${fmt(g.preco)}`, M + 26, y);
          if(g.quando){ cx.textAlign = 'right'; cx.fillText(g.quando, W - M, y); }
          cx.fillStyle = '#111';
        }
      });
      const ant = dados.anterior;
      if(dados.itens.length){
        risco();
        if(ant) centro(dados.titulo==='CONTA EM ABERTO' ? 'CONSUMO DE HOJE' : 'ESTA COMANDA', 25, true);
        itens(dados.itens);
      }
      if(ant){
        risco();
        centro('CONTA ANTERIOR', 25, true);
        itens(ant.itens);
        if(Math.abs(ant.ajuste) > TOLERANCIA_CENTAVO) par(ant.ajuste>0 ? 'Serviço e ajustes' : 'Pago e descontos', (ant.ajuste<0 ? '− ' : '') + fmt(Math.abs(ant.ajuste)), 25);
        if(!dados.totais.length) par('Conta anterior', fmt(ant.valor), 25);
      }
      risco();
      dados.totais.forEach(x=>par(x[0], x[1], 25));
      y += 6;
      par('TOTAL', dados.total, 38, true);
      risco();
      if(qr){
        centro('PAGUE COM PIX', 27, true);
        y += 18; if(pintar) cx.drawImage(qr, (W - 360)/2, y, 360, 360);
        y += 366;
        centro('Leia o QR no app do banco', 23);
        centro('ou copie o código abaixo', 23);
        y += 8;
        // 07/12 (revisão do #561): a chave fixa só aparece quando o QR é dela. Com o Pix do Mercado Pago, mostrar a
        // chave fixa levava o cliente a pagar por ela, e aí a baixa não é automática.
        const chave = contaWhatsappChavePix();
        if(chave && String(brcode).includes(chave)){ centro('Chave Pix', 23); centro(chave, 28, true); }
        else centro('Pix do Mercado Pago · baixa automática', 23);
        risco();
      }
      centro('NÃO É DOCUMENTO FISCAL', 24, true);
      const rod = String((state.settings && state.settings.receiptFooter) || '').trim();
      if(rod) centro(rod, 23);
      centro('Commandah', 23);
      y += 34;
    };
    papel();                  // 1ª passada: só mede
    if(y > 12000) return '';  // comanda enorme: vai em texto
    cv.width = W; cv.height = y;
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, y); cx.fillStyle = '#111';
    pintar = true;
    papel();
    const b64 = cv.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
    return b64.length > CONTA_IMG_MAX ? '' : b64;
  } catch(e){ console.warn('[conta-imagem]', e); return ''; }
}
// Legendas curtas: os itens já estão na imagem.
const CONTA_IMG_PIX_FRASE = 'Para pagar pelo Pix, leia o QR da imagem ou copie o código da próxima mensagem.';
function contaImagemLegendaComanda(s, comPix){
  const m = contaWhatsappMembro(s), nome = contaWhatsappPrimeiroNome((m && m.name) || s.customerName);
  const linhas = [`Olá${nome ? ', ' + nome : ''}! Segue a sua comanda${s.orderNumber ? ' #' + s.orderNumber : ''}.`, `*Total: ${fmt(contaWhatsappTotais(s).total)}*`];
  if(comPix) linhas.push(CONTA_IMG_PIX_FRASE, 'Chave Pix: ' + contaWhatsappChavePix());
  return linhas.join('\n');
}
