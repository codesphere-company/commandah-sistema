/* ============ LINK DE PAGAMENTO — PÁGINA PÚBLICA (03/12/2026, t-rec2) ============
   Aberta pelo link que o estabelecimento manda: /pagar.html?c=<token>. Fala só com a função "cobranca" (ação
   publica, sem login). Mostra o nome do estabelecimento, o primeiro nome do cliente, o valor, até quando vale, o QR
   do Pix e o botão de copiar o código. Enquanto aberta, pergunta a cada 5 s (para quando a aba fica escondida);
   ao pagar, troca para "Pagamento recebido. Obrigado!". A baixa no fiado é feita no servidor. */
(function(){
  'use strict';
  var FUNCAO = 'https://ezfoymdesmarpunmixbs.supabase.co/functions/v1/cobranca';
  var INTERVALO_MS = 5000;
  var token = (new URLSearchParams(location.search).get('c') || '').trim();
  var app = document.getElementById('app');
  var timer = null, ultima = null, desenhado = '';

  function el(tag, attrs, filhos){
    var e = document.createElement(tag);
    if(attrs) Object.keys(attrs).forEach(function(k){
      var v = attrs[k]; if(v === null || v === undefined || v === false) return;
      if(k === 'class') e.className = v;
      else if(k === 'text') e.textContent = v;
      else if(k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (filhos || []).forEach(function(f){ if(f) e.appendChild(typeof f === 'string' ? document.createTextNode(f) : f); });
    return e;
  }
  function brl(c){ return 'R$ ' + (Number(c || 0) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function diaMes(iso){
    var d = iso ? new Date(iso) : null; if(!d || isNaN(d)) return '';
    try { return new Intl.DateTimeFormat('pt-BR', { timeZone:'America/Sao_Paulo', day:'2-digit', month:'2-digit' }).format(d); }
    catch(e){ return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); }
  }
  function tela(chave, filhos){
    if(chave && chave === desenhado) return; // nada mudou: não pisca nem perde o "Copiado"
    desenhado = chave || '';
    app.textContent = '';
    filhos.forEach(function(f){ if(f) app.appendChild(f); });
  }
  function aviso(titulo, texto, tipo){
    return el('section', { class:'cartao aviso ' + (tipo || '') }, [ el('h1', { text:titulo }), texto ? el('p', { class:'sub', text:texto }) : null ]);
  }
  function cabeca(d){
    return el('header', { class:'cabeca' }, [
      el('p', { class:'clube', text:d.clube || '' }),
      d.nome ? el('p', { class:'ola', text:'Olá, ' + d.nome + '.' }) : null
    ]);
  }
  function naoEncontrada(){ parar(); tela('404', [ aviso('Cobrança não encontrada.', 'Confira se o link está completo ou peça um novo ao estabelecimento.', 'is-erro') ]); }

  function copiar(texto, botao, msg){
    function feito(ok){
      msg.textContent = ok ? 'Código copiado. Cole no app do seu banco, em Pix copia e cola.' : 'Não deu para copiar sozinho: toque no código acima e copie.';
      if(ok){ botao.textContent = 'Copiado'; setTimeout(function(){ botao.textContent = 'Copiar código Pix'; }, 2500); }
    }
    try {
      if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(texto).then(function(){ feito(true); }, function(){ feito(velho(texto)); }); return; }
    } catch(e){ /* segue para o jeito antigo */ }
    feito(velho(texto));
  }
  function velho(texto){
    var t = document.createElement('textarea'); t.value = texto; t.setAttribute('readonly', ''); t.className = 'fora';
    document.body.appendChild(t); t.select(); var ok = false;
    try { ok = document.execCommand('copy'); } catch(e){ ok = false; }
    document.body.removeChild(t); return ok;
  }

  function desenhar(d){
    var sit = d.situacao;
    if(sit === 'paga'){ parar(); tela('paga', [ cabeca(d), aviso('Pagamento recebido. Obrigado!', brl(d.valorCentavos) + ' pago.', 'is-ok') ]); return; }
    if(sit === 'expirada'){ parar(); tela('expirada', [ cabeca(d), aviso('Este link venceu. Peça um novo ao ' + d.clube + '.', '', 'is-erro') ]); return; }
    if(sit === 'cancelada' || sit === 'recusada'){ parar(); tela('cancelada', [ cabeca(d), aviso('Este link não vale mais. Peça um novo ao ' + d.clube + '.', '', 'is-erro') ]); return; }
    if(sit === 'devolvida'){ parar(); tela('devolvida', [ cabeca(d), aviso('Este pagamento foi devolvido.', 'Fale com o ' + d.clube + ' se tiver dúvida.', '') ]); return; }
    if(sit === 'desconhecida' || !d.exibir || d.exibir.tipo !== 'qr' || !d.exibir.copiaECola){
      tela('confirmando', [ cabeca(d), aviso('Estamos confirmando o pagamento.', 'Esta página atualiza sozinha. Se já pagou, não pague de novo.', '') ]);
      return;
    }
    var codigo = d.exibir.copiaECola;
    var chave = 'qr:' + codigo;
    if(chave === desenhado) return;
    var qr = el('div', { id:'pagarQr', class:'qr', role:'img', 'aria-label':'QR do Pix' });
    var msg = el('p', { class:'msg', role:'status' });
    var botao = el('button', { type:'button', id:'pagarCopiar', class:'botao' }, [ 'Copiar código Pix' ]);
    botao.addEventListener('click', function(){ copiar(codigo, botao, msg); });
    tela(chave, [
      cabeca(d),
      el('section', { class:'cartao' }, [
        el('p', { class:'rotulo', text:'Valor' }),
        el('p', { class:'valor', text:brl(d.valorCentavos) }),
        d.expiraEm ? el('p', { class:'sub', text:'Vale até ' + diaMes(d.expiraEm) + '.' }) : null,
        qr,
        el('p', { class:'sub', text:'Abra o app do seu banco, escolha Pix e leia o QR. Ou copie o código e use Pix copia e cola.' }),
        el('code', { class:'codigo', text:codigo }),
        botao, msg
      ]),
      el('p', { class:'rodape', text:'Esta página atualiza sozinha quando o pagamento entra.' })
    ]);
    try {
      if(typeof QRCode === 'function') new QRCode(qr, { text:codigo, width:232, height:232, correctLevel:QRCode.CorrectLevel.M });
      else qr.appendChild(el('p', { class:'sub', text:'Não deu para mostrar o QR. Use o botão de copiar o código.' }));
    } catch(e){ qr.appendChild(el('p', { class:'sub', text:'Não deu para mostrar o QR. Use o botão de copiar o código.' })); }
  }

  function consultar(){
    if(!/^[A-Za-z0-9_-]{16,128}$/.test(token)){ naoEncontrada(); return; }
    fetch(FUNCAO, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ acao:'publica', token:token }), cache:'no-store', referrerPolicy:'no-referrer' })
      .then(function(r){ return r.json().catch(function(){ return null; }).then(function(j){ return { status:r.status, j:j }; }); })
      .then(function(r){
        if(r.status === 404){ naoEncontrada(); return; }
        if(r.status === 200 && r.j){ ultima = r.j; desenhar(r.j); return; }
        if(!ultima) tela('falha', [ aviso('Não deu para abrir agora.', 'Confira a internet. A página tenta de novo sozinha.', 'is-erro') ]);
      })
      .catch(function(){ if(!ultima) tela('falha', [ aviso('Não deu para abrir agora.', 'Confira a internet. A página tenta de novo sozinha.', 'is-erro') ]); });
  }
  function parar(){ if(timer){ clearInterval(timer); timer = null; } }
  function aberta(){ return !ultima || ['criada', 'aguardando', 'desconhecida'].indexOf(ultima.situacao) >= 0; }
  function seguir(){ parar(); if(!document.hidden && aberta()) timer = setInterval(consultar, INTERVALO_MS); }
  document.addEventListener('visibilitychange', function(){
    if(document.hidden){ parar(); return; }
    if(aberta() && desenhado !== '404'){ consultar(); seguir(); }
  });

  consultar();
  seguir();
})();
