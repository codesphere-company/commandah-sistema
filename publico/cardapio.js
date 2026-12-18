/* ============ CARDÁPIO DIGITAL — PÁGINA PÚBLICA (26/11/2026) ============
   Aberta pelo QR da mesa: /cardapio?c=<código público>&m=<id do local>. Fala só com a função "cardapio" (sem login).
   03/12/2026 (pedido do dono): passo a passo.
     1. Mesa: logo, número grande, "Você está na mesa X?" Sim / Não (Não abre a câmera para ler o QR certo).
     2. Quem é: sócio digita a cota e o código que chega no WhatsApp (dependentes: "Quem está pedindo?");
        visitante digita o nome. Sessão de sócio válida na mesma mesa pula este passo.
     3. Cardápio como o app do garçom: categorias, lista com foto à esquerda e preço embaixo da descrição; cada toque
        soma 1; produto com opções ou bebida abre a folha de baixo (opções e "Quantos copos?").
     4. Pagamento: sócio marca na cota; Pix, Débito e Crédito "em breve" (visitante: chame o garçom).
     5. Sócio com conta em aberto vê a(s) comanda(s) e não chega ao cardápio.
   O caixa lança e imprime pela mesma regra do garçom (enviarPedidoComanda, assets/js/operacao/cozinha.js). */
(function(){
  'use strict';
  var FUNCAO = 'https://ezfoymdesmarpunmixbs.supabase.co/functions/v1/cardapio';
  var q = new URLSearchParams(location.search);
  var codigo = (q.get('c') || '').trim().toLowerCase(), mesa = (q.get('m') || '').slice(0, 80);
  var app = document.getElementById('app');
  var dados = null, busca = '', carrinho = [], obs = '', balcao = false, onde = '', levarJ = false, cotaDigitada = '', acompanhando = null;
  /* Cor da marca do estabelecimento (03/12). Calcula os tons como o sistema (74% da cor com preto no claro, 88% com
     branco no escuro) e corrige até o texto passar 4,5:1: branco sobre o botão no claro, a cor sobre o fundo no escuro. */
  function aplicarCor(cor){
    if(!/^#[0-9a-f]{6}$/i.test(cor || '')) return;
    var rgb = function(h){ return [1,3,5].map(function(i){ return parseInt(h.substr(i,2),16); }); };
    var hex = function(c){ return '#' + c.map(function(v){ return ('0' + Math.round(v).toString(16)).slice(-2); }).join(''); };
    var mix = function(a, b, p){ return a.map(function(v, i){ return v * p + b[i] * (1 - p); }); };
    var lum = function(c){ var l = c.map(function(v){ v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * l[0] + .7152 * l[1] + .0722 * l[2]; };
    var contraste = function(a, b){ var x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
    var c = rgb(cor), branco = [255,255,255], preto = [0,0,0], fundoEsc = rgb('#17201d');
    var p = .74; while(p > .1 && contraste(mix(c, preto, p), branco) < 4.5) p -= .04;
    var q = .88; while(q > .1 && contraste(mix(c, branco, q), fundoEsc) < 4.5) q -= .04;
    var r = document.documentElement;
    r.style.setProperty('--marca-claro', hex(mix(c, preto, p)));
    r.style.setProperty('--marca-claro-soft', hex(mix(c, branco, .12)));
    r.style.setProperty('--marca-escuro', hex(mix(c, branco, q)));
    r.style.setProperty('--marca-escuro-soft', hex(mix(c, fundoEsc, .22)));
    r.setAttribute('data-marca', '');
    var meta = document.querySelector('meta[name="theme-color"]'); if(meta) meta.setAttribute('content', hex(mix(c, preto, p)));
  }
  var CHAVE_CARRINHO = 'cardapio-carrinho:' + codigo, CHAVE_SESSAO = 'cardapio-sessao:' + codigo, CHAVE_QUEM = 'cardapio-quem:' + codigo;
  var EM_BREVE_VISITANTE = 'Pagamento pelo celular chega em breve. Por enquanto, chame o garçom e mostre esta tela.';
  var EM_BREVE_DIVIDA = 'Pagamento pelo celular chega em breve. Chame o garçom para acertar.';

  function guardar(chave, v, sessao){ try { (sessao ? sessionStorage : localStorage).setItem(chave, JSON.stringify(v)); } catch(e){ /* sem armazenamento: segue na memória */ } }
  function lerGuardado(chave, sessao){ try { return JSON.parse((sessao ? sessionStorage : localStorage).getItem(chave) || 'null'); } catch(e){ return null; } }
  function apagar(chave, sessao){ try { (sessao ? sessionStorage : localStorage).removeItem(chave); } catch(e){ /* nada */ } }
  function sessaoValida(){ var s = lerGuardado(CHAVE_SESSAO); return s && s.sessao && s.exp > Date.now() ? s : null; }
  function visitante(){ var v = lerGuardado(CHAVE_QUEM, true); return v && v.tipo === 'visitante' && v.nome ? v : null; }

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
  function brl(v){ return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ','); }
  function num(v){ return Number(v || 0).toFixed(2).replace('.', ','); }
  function fotoUrl(id){ return FUNCAO + '?c=' + encodeURIComponent(codigo) + '&foto=' + encodeURIComponent(id); }
  function tela(filhos){ pararCamera(); fecharFolha(); app.textContent = ''; filhos.forEach(function(f){ if(f) app.appendChild(f); }); barraCarrinho(); window.scrollTo(0, 0); }
  function contar(n){ return n === 1 ? '1 item' : n + ' itens'; }
  function podePedir(){ return !!(dados && dados.pedir); }
  function produto(id){ return dados.produtos.find(function(p){ return p.id === id; }) || null; }
  function totalCarrinho(){ return Math.round(carrinho.reduce(function(a, i){ return a + i.preco * i.qtd; }, 0) * 100) / 100; }
  function qtdCarrinho(){ return carrinho.reduce(function(a, i){ return a + i.qtd; }, 0); }
  function salvarCarrinho(){ guardar(CHAVE_CARRINHO, { itens:carrinho, obs:obs, balcao:balcao, onde:onde, levarJunto:levarJ }, true); }
  function temBebidaEComida(){
    var ps = carrinho.map(function(i){ return produto(i.produtoId); }).filter(Boolean);
    return ps.some(function(p){ return p.bebida; }) && ps.some(function(p){ return !p.bebida; });
  }
  // "Mesa 12" e "Mesa 12 · Piscina" -> "12"; "Quiosque 3" -> "3"; nome sem número fica inteiro ("Varanda").
  function numeroDaMesa(nome){ var n = nome || '', m = /^mesa\s*(\d+)/i.exec(n) || /(\d+)\s*$/.exec(n); return m ? m[1] : n; }

  function post(corpo){
    corpo.c = codigo;
    return fetch(FUNCAO, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(corpo) })
      .then(function(r){ return r.json(); })
      .catch(function(){ return { ok:false, erro:'Sem conexão agora. Confira a internet e tente de novo.' }; });
  }

  function indisponivel(texto){
    document.title = 'Cardápio indisponível';
    tela([el('div', { class:'boas' }, [el('div', { class:'logo-letra', text:'!' }), el('h1', { text:'Cardápio indisponível' }), el('p', { class:'aviso', text: texto || 'Este cardápio não está disponível agora. Peça ao garçom.' })])]);
  }
  function topo(titulo, voltar, extra){
    return el('header', { class:'topo' }, [voltar ? el('button', { class:'voltar', type:'button', onclick: voltar, 'aria-label':'Voltar' }, ['‹ Voltar']) : null, el('h2', { text: titulo }), extra || null]);
  }
  function seloMesa(){ return dados.mesa ? el('span', { class:'selo-mesa', text: dados.mesa }) : null; }
  function voltar(){ history.back(); }
  function pillCozinha(){
    var c = dados.cozinha || {};
    if(!c.texto) return null;
    return el('span', { class: 'pill' + (c.aberta ? '' : ' fechada'), text: c.texto });
  }
  function marca(){
    return dados.logo
      ? el('img', { class:'logo', src: fotoUrl('logo'), alt: dados.nome })
      : el('div', { class:'logo-letra', text: (dados.nome || 'C').trim().charAt(0).toUpperCase() });
  }

  /* ---------- Passo 1: mesa ---------- */
  function telaMesa(){
    tela([el('div', { class:'boas passo-mesa' }, [
      marca(), el('p', { class:'nome-casa', text: dados.nome }),
      el('div', { class:'mesa-bloco' }, [el('span', { class:'mesa-rotulo', text:'Mesa' }), el('span', { class:'mesa-grande', text: numeroDaMesa(dados.mesa) })]),
      el('h1', { class:'pergunta', text:'Você está na ' + (/^\d+$/.test(numeroDaMesa(dados.mesa)) ? 'mesa ' + numeroDaMesa(dados.mesa) : dados.mesa) + '?' }),
      el('div', { class:'dois' }, [
        el('button', { class:'btn sec', type:'button', id:'naoMesa', onclick:function(){ ir('camera'); } }, ['Não']),
        el('button', { class:'btn', type:'button', id:'simMesa', onclick: seguir }, ['Sim'])
      ])
    ])]);
  }
  // Depois da mesa: quem já se identificou nesta mesa vai direto; senão, passo 2.
  function seguir(){
    if(!podePedir()){ ir('categorias'); return; }
    var s = sessaoValida();
    if(s && s.mesa === mesa && s.quemOk){ ir(s.bloqueado ? 'aberto' : 'categorias'); return; }
    var v = visitante();
    if(v && v.mesa === mesa){ ir('categorias'); return; }
    ir('quem');
  }

  /* ---------- Passo 1b: câmera ---------- */
  var camera = null; // { stream, timer }
  function pararCamera(){
    if(!camera) return;
    clearTimeout(camera.timer);
    try { camera.stream.getTracks().forEach(function(t){ t.stop(); }); } catch(e){ /* já parou */ }
    camera = null;
  }
  function telaCamera(){
    var msg = el('p', { class:'aviso cam-msg', id:'camMsg', role:'status', text:'Aponte para o QR que está na sua mesa.' });
    var video = el('video', { class:'cam-video', playsinline:true, muted:true, autoplay:true });
    tela([topo('Ler o QR da mesa', voltar), el('div', { class:'cam' }, [video, el('div', { class:'mira', 'aria-hidden':'true' })]), msg]);
    var semCamera = function(){ msg.textContent = 'Use a câmera do celular para ler o QR da mesa.'; };
    if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){ semCamera(); return; }
    navigator.mediaDevices.getUserMedia({ video:{ facingMode:'environment' }, audio:false }).then(function(stream){
      if(!document.body.contains(video)){ stream.getTracks().forEach(function(t){ t.stop(); }); return; }
      camera = { stream: stream, timer: null };
      video.srcObject = stream;
      var p = video.play(); if(p && p.catch) p.catch(function(){});
      lerQuadros(video);
    }).catch(semCamera);
  }
  function lerQuadros(video){
    var detector = null, canvas = null;
    if('BarcodeDetector' in window){ try { detector = new window.BarcodeDetector({ formats:['qr_code'] }); } catch(e){ detector = null; } }
    function proximo(){ if(camera) camera.timer = setTimeout(passo, 250); }
    function passo(){
      if(!camera || !video.videoWidth){ proximo(); return; }
      if(detector){
        detector.detect(video).then(function(r){ if(r && r[0] && lerQrTexto(r[0].rawValue)) return; proximo(); }).catch(proximo);
        return;
      }
      if(!window.jsQR){ carregarJsQr(proximo); return; }
      canvas = canvas || document.createElement('canvas');
      canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      var ctx = canvas.getContext('2d'); ctx.drawImage(video, 0, 0);
      var img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      var r = window.jsQR(img.data, img.width, img.height, { inversionAttempts:'dontInvert' });
      if(r && r.data && lerQrTexto(r.data)) return;
      proximo();
    }
    passo();
  }
  var carregandoJsQr = false;
  function carregarJsQr(depois){
    if(carregandoJsQr){ setTimeout(depois, 300); return; }
    carregandoJsQr = true;
    var s = document.createElement('script'); s.src = 'publico/jsqr-1.4.0.js';
    s.onload = depois; s.onerror = function(){ var m = document.getElementById('camMsg'); if(m) m.textContent = 'Use a câmera do celular para ler o QR da mesa.'; };
    document.head.appendChild(s);
  }
  // Texto lido do QR: só vale endereço do cardápio deste estabelecimento com mesa. Abre de novo na mesa nova.
  function lerQrTexto(texto){
    var u = null; try { u = new URL(String(texto || '')); } catch(e){ u = null; }
    var c = u && (u.searchParams.get('c') || '').trim().toLowerCase(), m = u && (u.searchParams.get('m') || '').slice(0, 80);
    if(!u || !/\/cardapio(\.html)?$/.test(u.pathname) || c !== codigo || !m){
      var msg = document.getElementById('camMsg'); if(msg) msg.textContent = 'Este QR não é de uma mesa daqui.';
      return false;
    }
    pararCamera();
    setTimeout(function(){ location.replace(location.pathname + '?c=' + encodeURIComponent(codigo) + '&m=' + encodeURIComponent(m)); }, 0);
    return true;
  }
  window.__cardapio = { lerQrTexto: lerQrTexto };

  /* ---------- Passo 2: quem é ---------- */
  function telaQuemE(){
    var tipo = '', msg = el('p', { class:'erro', role:'alert' });
    var cota = el('input', { id:'cotaIn', class:'campo', inputmode:'numeric', autocomplete:'off', placeholder:'Número da cota', maxlength:'20', value: cotaDigitada });
    var nome = el('input', { id:'nomeIn', class:'campo', autocomplete:'given-name', placeholder:'Seu nome', maxlength:'60', value: (visitante() || {}).nome || '' });
    var campo = el('div', { class:'campo-bloco' });
    var prox = el('button', { class:'btn', type:'button', id:'proximo', disabled:true, onclick: avancar }, ['Próximo passo']);
    var bSim = el('button', { class:'btn sec escolha', type:'button', id:'socioSim', 'aria-pressed':'false', onclick:function(){ marcar('socio'); } }, ['Sim']);
    var bNao = el('button', { class:'btn sec escolha', type:'button', id:'socioNao', 'aria-pressed':'false', onclick:function(){ marcar('visitante'); } }, ['Não']);
    function valor(){ return (tipo === 'socio' ? cota : nome).value.trim(); }
    function atualizar(){ prox.disabled = !tipo || !valor(); }
    function marcar(t){
      tipo = t; msg.textContent = '';
      bSim.classList.toggle('sel', t === 'socio'); bSim.setAttribute('aria-pressed', String(t === 'socio'));
      bNao.classList.toggle('sel', t === 'visitante'); bNao.setAttribute('aria-pressed', String(t === 'visitante'));
      campo.textContent = '';
      campo.appendChild(el('label', { class:'rotulo', for: t === 'socio' ? 'cotaIn' : 'nomeIn', text: t === 'socio' ? 'Número da cota' : 'Seu nome' }));
      campo.appendChild(t === 'socio' ? cota : nome);
      atualizar(); (t === 'socio' ? cota : nome).focus();
    }
    cota.addEventListener('input', atualizar); nome.addEventListener('input', atualizar);
    function avancar(){
      if(prox.disabled) return;
      if(tipo === 'visitante'){
        apagar(CHAVE_SESSAO); // revisão final 03/12: quem diz que não é sócio nunca pede na cota guardada neste celular
        guardar(CHAVE_QUEM, { tipo:'visitante', nome: valor().slice(0, 60), mesa: mesa }, true);
        ir('categorias'); return;
      }
      cotaDigitada = valor(); prox.disabled = true; msg.textContent = '';
      post({ acao:'codigo', cota:cotaDigitada }).then(function(r){
        prox.disabled = false;
        if(!r.ok){ msg.textContent = r.erro || 'Não foi possível agora.'; return; }
        ir('codigo', r.para || '');
      });
    }
    tela([topo('Identificação', voltar, seloMesa()), el('div', { class:'passo' }, [
      el('h1', { class:'pergunta', text:'Você é sócio?' }),
      el('div', { class:'dois' }, [bNao, bSim]),
      campo, prox, msg
    ])]);
  }
  function telaCodigo(para){
    var msg = el('p', { class:'erro', role:'alert' });
    var cod = el('input', { id:'codigo', class:'campo codigo', inputmode:'numeric', autocomplete:'one-time-code', placeholder:'000000', maxlength:'6' });
    var ok = el('button', { class:'btn', type:'button', id:'confirmar', onclick: confirmar }, ['Próximo passo']);
    function confirmar(){
      var c = cod.value.trim(); // SEG-0412 (04/12): o código passou a ter 6 números; 4 ainda passa enquanto a função antiga estiver no ar.
      if(!/^(\d{4}|\d{6})$/.test(c)){ msg.textContent = 'Digite os números do código que chegou no WhatsApp.'; return; }
      ok.disabled = true; msg.textContent = '';
      post({ acao:'confirmar', cota:cotaDigitada, codigo:c }).then(function(r){
        ok.disabled = false;
        if(!r.ok){ msg.textContent = r.erro || 'Código incorreto.'; return; }
        var deps = r.dependentes || [];
        var s = { sessao:r.sessao, nome:r.nome, cota:cotaDigitada, dependentes:deps, bloqueado:!!r.bloqueado, mesa:mesa, quemId:'', quemOk: !deps.length, exp: Date.now() + 10 * 3600000 };
        guardar(CHAVE_SESSAO, s); apagar(CHAVE_QUEM, true); // vale a última identificação escolhida
        if(s.bloqueado) ir('aberto', null, true);
        else if(deps.length) ir('dependente', null, true);
        else ir('categorias', null, true);
      });
    }
    function reenviar(){
      msg.textContent = '';
      post({ acao:'codigo', cota:cotaDigitada }).then(function(r){ msg.textContent = r.ok ? 'Mandamos outro código.' : (r.erro || 'Não foi possível agora.'); });
    }
    tela([topo('Confirme que é você', voltar, seloMesa()), el('div', { class:'passo' }, [
      el('p', { class:'aviso', text:'Mandamos um código para o WhatsApp da cota ' + cotaDigitada + (para ? ' (final ' + para + ')' : '') + '.' }),
      el('label', { class:'rotulo', for:'codigo', text:'Código' }), cod, ok,
      el('button', { class:'link', type:'button', onclick: reenviar }, ['Mandar outro código']), msg
    ])]);
    cod.focus();
  }
  function telaDependente(){
    var s = sessaoValida(); if(!s){ ir('quem', null, true); return; }
    var escolhido = '';
    var opcoes = [{ id:'', nome:(s.nome || 'Titular') + ' (titular)' }].concat((s.dependentes || []).map(function(d){ return { id:d.id, nome:d.nome }; }));
    tela([topo('Quem está pedindo?', voltar, seloMesa()), el('div', { class:'passo' }, [
      el('h1', { class:'pergunta', text:'Olá, ' + (s.nome || '') + '. Quem está pedindo?' }),
      el('div', { class:'opcoes', role:'radiogroup', 'aria-label':'Quem está pedindo' }, opcoes.map(function(o, i){
        return el('label', null, [el('input', { type:'radio', name:'quem', checked: i === 0, onchange:function(){ escolhido = o.id; } }), ' ' + o.nome]);
      })),
      el('button', { class:'btn', type:'button', id:'proximo', onclick:function(){ s.quemId = escolhido; s.quemOk = true; guardar(CHAVE_SESSAO, s); ir('categorias', null, true); } }, ['Próximo passo'])
    ])]);
  }

  /* ---------- Passo 5: conta em aberto ---------- */
  function dataBR(v){
    var d = new Date(v); if(isNaN(d)) return '';
    try { return d.toLocaleString('pt-BR', { timeZone:'America/Sao_Paulo', day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }).replace(',', ' ·'); } catch(e){ return ''; }
  }
  function ticket(c){
    var l = function(a, b, forte){ return el('div', { class:'t-linha' + (forte ? ' forte' : '') }, [el('span', { text:a }), el('span', { text:b })]); };
    var cab = [el('div', { class:'t-centro forte', text:(dados.nome || '').toUpperCase() })];
    var id = [c.numero ? 'COMANDA ' + c.numero : (c.nome || 'FIADO').toUpperCase(), c.local ? c.local.toUpperCase() : ''].filter(Boolean).join(' · ');
    cab.push(el('div', { class:'t-centro', text:id }));
    if(dataBR(c.data)) cab.push(el('div', { class:'t-centro', text:dataBR(c.data) }));
    var corpo = (c.itens || []).map(function(i){ return l(i.qtd + ' ' + i.nome, num(i.total)); });
    var pe = [];
    if(c.itens && c.itens.length) pe.push(l('SUBTOTAL', num(c.subtotal)));
    if(c.servico > 0) pe.push(l('SERVIÇO', num(c.servico)));
    if(c.desconto > 0) pe.push(l('DESCONTO', '− ' + num(c.desconto)));
    pe.push(l('EM ABERTO', brl(c.aberto), true));
    return el('div', { class:'ticket' }, cab.concat([el('hr')], corpo, corpo.length ? [el('hr')] : [], pe));
  }
  function telaAberto(){
    var s = sessaoValida(); if(!s){ ir('quem', null, true); return; }
    var corpo = el('div', { class:'passo' }, [el('p', { class:'aviso', text:'Buscando a sua conta…' })]);
    tela([topo('Cota ' + (s.cota || ''), voltar, seloMesa()), corpo]);
    post({ acao:'em_aberto', sessao:s.sessao }).then(function(r){
      if(!document.body.contains(corpo)) return;
      if(r.sessao === 'vencida'){ apagar(CHAVE_SESSAO); ir('quem', null, true); return; }
      if(!r.ok){ corpo.textContent = ''; corpo.appendChild(el('p', { class:'erro', text: r.erro || 'Não foi possível abrir a sua conta agora.' })); return; }
      if(!r.bloqueado){ // o servidor decide (dívida paga ou liberada pelo caixa), como no envio do pedido
        s.bloqueado = false; s.quemOk = !(s.dependentes || []).length; guardar(CHAVE_SESSAO, s);
        ir(s.quemOk ? 'categorias' : 'dependente', null, true); return;
      }
      corpo.textContent = '';
      [el('div', { class:'alerta', text:'Há uma conta em aberto. Acerte para pedir de novo.' })]
        .concat(r.comandas.map(ticket))
        .concat([
          pagOpcao('Pix', true), pagOpcao('Débito', true), pagOpcao('Crédito', true),
          el('p', { class:'breve', text: EM_BREVE_DIVIDA }),
          el('button', { class:'btn', type:'button', id:'pagarDivida', disabled:true }, ['Pagar ' + brl(r.total)]),
          el('button', { class:'btn sec', type:'button', id:'jaAcertei', onclick: telaAberto }, ['Já acertei'])
        ]).forEach(function(x){ corpo.appendChild(x); });
    });
  }
  function pagOpcao(nome, emBreve, marcado){
    return el('div', { class:'pag' + (marcado ? ' on' : '') + (emBreve ? ' em' : ''), 'aria-disabled': emBreve ? 'true' : null }, [
      el('span', { class:'pag-nome', text:nome }), emBreve ? el('span', { class:'tag', text:'em breve' }) : (marcado ? el('span', { class:'tag ok', text:'✓' }) : null)
    ]);
  }

  /* ---------- Passo 3: cardápio ---------- */
  function barraCarrinho(){
    var velha = document.getElementById('barraCarrinho'); if(velha) velha.remove();
    if(!podePedir() || !carrinho.length || !history.state || ['categorias', 'cat'].indexOf(history.state.onde) < 0) return;
    document.body.appendChild(el('div', { id:'barraCarrinho', class:'barra-carrinho' }, [
      el('button', { class:'btn barra', type:'button', onclick:function(){ ir('sacola'); } }, [
        el('span', { text: contar(qtdCarrinho()) }), el('span', { text:'Ir para pagamento · ' + brl(totalCarrinho()) })
      ])
    ]));
  }
  function gruposDe(p, tamanho){ return (tamanho ? tamanho.grupos : p.grupos) || []; }
  function cobrado(precos, incluidos){ var u = precos.slice().sort(function(a, b){ return b - a; }), t = 0; for(var i = Math.max(0, incluidos); i < u.length; i++) t += u[i]; return Math.round(t * 100) / 100; }
  function extraDas(grupos, picks){ return grupos.reduce(function(a, g){ var pr = []; g.opcoes.forEach(function(o){ var n = (picks[g.id] || {})[o.id] || 0; for(var i = 0; i < n; i++) pr.push(o.preco); }); return a + cobrado(pr, g.incluidos); }, 0); }
  function chaveOpcoes(o){ return JSON.stringify(Object.keys(o || {}).sort().map(function(g){ return [g, Object.keys(o[g]).sort().map(function(k){ return [k, o[g][k]]; })]; })); }
  function tocar(p, tamanho){ if(gruposDe(p, tamanho).length || p.copos) abrirFolha(p, tamanho); else adicionar(p, tamanho, {}, '', null); }
  // Mesmo produto com as mesmas escolhas soma na linha (copos somam também).
  function adicionar(p, tamanho, picks, resumo, copos){
    var base = tamanho ? tamanho.preco : p.preco;
    var item = { produtoId:p.id, tamanhoId:tamanho ? tamanho.id : null, opcoes:picks || {}, resumo:resumo || '', nome: p.nome + (tamanho ? ' ' + tamanho.nome : ''), preco: Math.round((base + extraDas(gruposDe(p, tamanho), picks || {})) * 100) / 100, qtd:1, copos: p.copos ? (copos == null ? 1 : copos) : null };
    var igual = carrinho.find(function(i){ return i.produtoId === item.produtoId && i.tamanhoId === item.tamanhoId && chaveOpcoes(i.opcoes) === chaveOpcoes(item.opcoes); });
    if(igual){ if(igual.qtd < 20){ igual.qtd++; if(item.copos != null) igual.copos = Math.min(20, (igual.copos || 0) + item.copos); } }
    else carrinho.push(item);
    salvarCarrinho(); barraCarrinho(); atualizarQuantidades();
  }
  function qtdDoProduto(id){ return carrinho.filter(function(i){ return i.produtoId === id; }).reduce(function(a, i){ return a + i.qtd; }, 0); }
  function atualizarQuantidades(){
    Array.prototype.forEach.call(document.querySelectorAll('[data-pid]'), function(card){
      var n = qtdDoProduto(card.getAttribute('data-pid')), b = card.querySelector('.qt'), mais = card.querySelector('.mais');
      if(b){ b.textContent = String(n); b.hidden = !n; }
      if(mais) mais.hidden = !!n;
    });
  }
  function produtoCard(p){
    var fechado = p.cozinha && dados.cozinha && dados.cozinha.aberta === false;
    var pode = podePedir() && p.pedivel && !fechado;
    var info = [el('b', { class:'nome', text: p.nome })];
    if(p.descricao) info.push(el('p', { class:'desc', text: p.descricao }));
    var foto = p.foto ? el('img', { src: fotoUrl(p.id), alt:'', loading:'lazy', decoding:'async', width:'84', height:'84' }) : null;
    if(p.tamanhos && p.tamanhos.length){
      info.push(el('div', { class:'tams' }, p.tamanhos.map(function(t){
        var rot = t.nome + ' · ' + brl(t.preco);
        return pode ? el('button', { class:'tam-add', type:'button', 'aria-label':'Adicionar ' + p.nome + ' ' + t.nome, onclick:function(){ tocar(p, t); } }, ['+ ' + rot]) : el('span', { text: rot });
      })));
      if(pode) info.push(el('div', { class:'linha-preco' }, [el('span'), el('span', { class:'qt', text:'0', hidden:true })]));
    } else {
      var n = qtdDoProduto(p.id);
      info.push(el('div', { class:'linha-preco' }, [
        el('span', { class:'preco', text: brl(p.preco) + (p.unidade === 'kg' ? ' o kg' : '') }),
        pode ? el('span', { class:'qt', text:String(n), hidden: !n, 'aria-label':'na sacola' }) : null,
        pode ? el('span', { class:'mais', 'aria-hidden':'true', hidden: !!n, text:'+' }) : null
      ]));
    }
    if(podePedir() && !p.pedivel) info.push(el('p', { class:'nota', text:'Peça ao garçom' }));
    else if(podePedir() && fechado) info.push(el('p', { class:'nota', text:'Cozinha fechada agora' }));
    var filhos = [foto, el('div', { class:'info' }, info)];
    var classe = 'prod' + (p.foto ? '' : ' sem');
    if(pode && !(p.tamanhos && p.tamanhos.length)) return el('button', { class: classe + ' tocavel', type:'button', 'data-pid':p.id, 'aria-label':'Adicionar ' + p.nome, onclick:function(){ tocar(p, null); } }, filhos);
    return el('article', { class: classe, 'data-pid':p.id }, filhos);
  }
  function rodape(){ return el('p', { class:'rodape', text: podePedir() ? 'Toque no item para pôr na sacola.' : 'Para pedir, chame o garçom.' }); }
  function categorias(){
    if(podePedir() && !sessaoValida() && !visitante()){ ir('quem', null, true); return; }
    var input = el('input', { class:'busca', type:'search', enterkeyhint:'search', autocomplete:'off', placeholder:'Buscar no cardápio', 'aria-label':'Buscar no cardápio', value: busca });
    var corpo = el('div');
    function desenhar(){
      corpo.textContent = '';
      var termo = busca.trim().toLowerCase();
      if(termo){
        var achados = dados.produtos.filter(function(p){ return (p.nome + ' ' + (p.descricao || '')).toLowerCase().indexOf(termo) >= 0; });
        corpo.appendChild(achados.length ? el('div', { class:'lista' }, achados.map(produtoCard)) : el('p', { class:'vazio', text:'Nada encontrado com esse nome.' }));
        return;
      }
      corpo.appendChild(el('div', { class:'cats' }, dados.categorias.map(function(c){
        var n = dados.produtos.filter(function(p){ return p.categoria === c.nome; }).length;
        var img = c.fotoId ? el('img', { class:'foto', src: fotoUrl(c.fotoId), alt:'', loading:'lazy', decoding:'async' }) : el('div', { class:'sem-foto', text: c.nome.charAt(0).toUpperCase() });
        return el('button', { class:'cat', type:'button', onclick: function(){ ir('cat', c.nome); } }, [img, el('span', null, [c.nome, el('small', { text: contar(n) })])]);
      })));
    }
    input.addEventListener('input', function(){ busca = input.value; desenhar(); });
    desenhar();
    tela([topo(dados.nome, voltar, seloMesa()), pillCozinha() ? el('div', { class:'linha-pill' }, [pillCozinha()]) : null, input, corpo, rodape()]);
  }
  function categoria(nome){
    var lista = dados.produtos.filter(function(p){ return p.categoria === nome; });
    if(!lista.length){ ir('categorias', null, true); return; }
    tela([topo(nome, voltar, seloMesa()), el('div', { class:'lista' }, lista.map(produtoCard)), rodape()]);
  }

  // Folha de baixo: opções do produto (ou do tamanho) e quantidade de copos. Não muda a rota: fecha e a lista fica.
  function fecharFolha(){ ['folha', 'folhaFundo'].forEach(function(id){ var x = document.getElementById(id); if(x) x.remove(); }); document.body.classList.remove('com-folha'); }
  function abrirFolha(p, t){
    fecharFolha();
    var grupos = gruposDe(p, t), base = t ? t.preco : p.preco, picks = {}, copos = 1;
    var botao = el('button', { class:'btn', type:'button', id:'addEscolha' });
    var msg = el('p', { class:'erro', role:'alert' });
    function totalG(g){ var x = picks[g.id] || {}; return Object.keys(x).reduce(function(a, k){ return a + x[k]; }, 0); }
    function falta(){ for(var i = 0; i < grupos.length; i++){ var g = grupos[i]; if(g.min > 0 && totalG(g) < g.min) return g; } return null; }
    function atualizar(){
      var preco = Math.round((base + extraDas(grupos, picks)) * 100) / 100, f = falta();
      botao.textContent = f ? 'Escolha ' + (f.min === 1 ? 'uma opção' : f.min + ' opções') + ' em ' + f.nome : 'Adicionar · ' + brl(preco);
      botao.disabled = !!f;
    }
    function regra(g){ return g.max === 1 ? (g.min >= 1 ? 'Escolha 1' : 'Opcional, até 1') : (g.min > 0 ? 'Escolha ' + g.min + (g.max ? ' a ' + g.max : ' ou mais') : (g.max ? 'Opcional, até ' + g.max : 'Opcional')) + (g.incluidos ? ' · ' + g.incluidos + ' incluído' + (g.incluidos > 1 ? 's' : '') : ''); }
    var blocos = grupos.map(function(g){
      var lista = el('div', { class:'opcoes' });
      g.opcoes.forEach(function(o){
        var preco = o.preco > 0 ? ' + ' + brl(o.preco) : '';
        if(g.max === 1){
          lista.appendChild(el('label', null, [el('input', { type:'radio', name:'g-' + g.id, onchange:function(){ picks[g.id] = {}; picks[g.id][o.id] = 1; atualizar(); } }), ' ' + o.nome + preco]));
        } else {
          var qtd = el('span', { text:'0' });
          var mudar = function(d){ var x = picks[g.id] = picks[g.id] || {}; var novo = (x[o.id] || 0) + d; if(novo < 0) return; if(d > 0 && g.max && totalG(g) >= g.max){ msg.textContent = 'No máximo ' + g.max + ' em ' + g.nome + '.'; return; } msg.textContent = ''; if(novo) x[o.id] = novo; else delete x[o.id]; qtd.textContent = String(novo); atualizar(); };
          lista.appendChild(el('div', { class:'item-carrinho' }, [el('div', null, [el('b', { text:o.nome }), preco ? el('small', { text:preco.trim() }) : null]),
            el('div', { class:'qtd' }, [el('button', { type:'button', 'aria-label':'Tirar ' + o.nome, onclick:function(){ mudar(-1); } }, ['−']), qtd, el('button', { type:'button', 'aria-label':'Pôr ' + o.nome, onclick:function(){ mudar(1); } }, ['+'])])]));
        }
      });
      return el('section', { class:'grupo' }, [el('h3', { text:g.nome }), el('p', { class:'nota', text:regra(g) }), lista]);
    });
    if(p.copos){
      var n = el('span', { id:'coposN', text:'1' });
      var mudarCopos = function(d){ copos = Math.max(0, Math.min(20, copos + d)); n.textContent = String(copos); };
      blocos.push(el('section', { class:'grupo' }, [el('h3', { text:'Quantos copos?' }), el('div', { class:'qtd copos' }, [
        el('button', { type:'button', id:'coposMenos', 'aria-label':'Menos um copo', onclick:function(){ mudarCopos(-1); } }, ['−']), n,
        el('button', { type:'button', id:'coposMais', 'aria-label':'Mais um copo', onclick:function(){ mudarCopos(1); } }, ['+'])])]));
    }
    botao.addEventListener('click', function(){
      if(falta()) return;
      var resumo = grupos.map(function(g){ var x = picks[g.id] || {}; var partes = g.opcoes.filter(function(o){ return x[o.id]; }).map(function(o){ return (x[o.id] > 1 ? x[o.id] + 'x ' : '') + o.nome; }); return partes.length ? partes.join(', ') : ''; }).filter(Boolean).join(' · ');
      adicionar(p, t, picks, resumo, copos); fecharFolha();
    });
    document.body.appendChild(el('div', { id:'folhaFundo', class:'folha-fundo', onclick: fecharFolha }));
    document.body.appendChild(el('div', { id:'folha', class:'folha', role:'dialog', 'aria-modal':'true', 'aria-label': p.nome }, [
      el('div', { class:'folha-topo' }, [el('b', { text: p.nome + (t ? ' ' + t.nome : '') }), el('button', { class:'voltar', type:'button', 'aria-label':'Fechar', onclick: fecharFolha }, ['×'])])
    ].concat(blocos, [botao, msg])));
    document.body.classList.add('com-folha');
    atualizar(); botao.focus();
  }

  /* ---------- Sacola ---------- */
  function telaSacola(){
    if(!carrinho.length){ ir('categorias', null, true); return; }
    var linhas = carrinho.map(function(i, idx){
      return el('div', { class:'item-carrinho' }, [
        el('div', null, [el('b', { text: i.nome }), i.resumo ? el('small', { text: i.resumo }) : null,
          i.copos != null ? el('small', { text: i.copos + (i.copos === 1 ? ' copo' : ' copos') }) : null, el('small', { text: brl(i.preco) + ' cada' })]),
        el('div', { class:'qtd' }, [
          el('button', { type:'button', 'aria-label':'Tirar um', onclick:function(){ i.qtd--; if(i.qtd <= 0) carrinho.splice(idx, 1); salvarCarrinho(); telaSacola(); } }, ['−']),
          el('span', { text: String(i.qtd) }),
          el('button', { type:'button', 'aria-label':'Pôr mais um', onclick:function(){ if(i.qtd < 20) i.qtd++; salvarCarrinho(); telaSacola(); } }, ['+'])
        ])
      ]);
    });
    var obsEl = el('textarea', { id:'obs', rows:'2', 'aria-label':'Observação do pedido', enterkeyhint:'done', maxlength:'140', placeholder:'Observação do pedido (ex.: sem cebola)' }); obsEl.value = obs;
    obsEl.addEventListener('input', function(){ obs = obsEl.value; salvarCarrinho(); });
    var junto = null;
    if(temBebidaEComida()){
      var cx = el('input', { type:'checkbox', id:'levarJunto', checked: levarJ, onchange:function(){ levarJ = cx.checked; salvarCarrinho(); } });
      junto = el('label', { class:'check' }, [cx, ' Trazer a bebida junto com a comida']);
    } else levarJ = false;
    tela([topo('Seu pedido', voltar, seloMesa()), el('div', { class:'carrinho' }, [
      el('div', { class:'lista' }, linhas), obsEl, junto,
      el('div', { class:'linha-total' }, [el('span', { text:'Total' }), el('span', { text: brl(totalCarrinho()) })]),
      el('button', { class:'btn', type:'button', id:'irPagar', onclick:function(){ ir('pagamento'); } }, ['Ir para pagamento'])
    ])]);
  }

  /* ---------- Passo 4: pagamento ---------- */
  function telaPagamento(){
    if(!carrinho.length){ ir('categorias', null, true); return; }
    var s = sessaoValida(), v = visitante();
    if(!s && !v){ ir('quem', null, true); return; }
    var msg = el('p', { class:'erro', role:'alert' });
    var resumo = el('div', { class:'resumo' }, carrinho.map(function(i){
      return el('div', { class:'r-linha' }, [el('span', { text: i.qtd + 'x ' + i.nome + (i.resumo ? ' (' + i.resumo + ')' : '') }), el('span', { text: num(i.preco * i.qtd) })]);
    }).concat([el('div', { class:'r-linha r-total' }, [el('span', { text:'Total' }), el('span', { text: brl(totalCarrinho()) })])]));
    // 16/12 (dono): onde o cliente está é obrigatório, como no app do garçom: "Retirar no balcão" ou um dos locais.
    // Aberto pelo QR, a mesa do QR já vem escolhida; sem QR, o cliente precisa escolher.
    var locais = Array.isArray(dados.locais) ? dados.locais : [];
    if(!onde && dados.mesa && mesa) onde = mesa;
    if(onde && onde !== 'balcao' && !locais.some(function(l){ return l.id === onde; })) onde = '';
    var sel = el('select', { id:'ondeSel', required:'required', onchange:function(){ onde = this.value; salvarCarrinho(); msg.textContent = ''; } },
      [el('option', { value:'', disabled:'disabled', text:'Escolha onde você está' }), el('option', { value:'balcao', text:'Retirar no balcão' })]
        .concat(locais.map(function(l){ return el('option', { value:l.id, text:l.nome }); })));
    sel.value = onde;
    var entrega = el('div', { class:'campo-bloco' }, [el('label', { for:'ondeSel', class:'rot-onde', text:'Onde você está? *' }), sel]);
    var enviar = el('button', { class:'btn', type:'button', id:'enviarPedido', disabled: !s, onclick: mandar }, ['Enviar pedido']);
    var formas = [];
    if(s) formas.push(pagOpcao('Marcar na cota ' + (s.cota || ''), false, true));
    formas.push(pagOpcao('Pix', true), pagOpcao('Débito', true), pagOpcao('Crédito', true));
    function mandar(){
      s = sessaoValida(); // relê: a sessão pode ter vencido ou mudado em outra aba desde que a tela abriu
      if(!s){ ir('quem', null, true); return; }
      if(!onde){ msg.textContent = 'Escolha onde você está.'; sel.focus(); return; }
      enviar.disabled = true; msg.textContent = '';
      post({ acao:'pedir', sessao:s.sessao, m:mesa, onde:onde, balcao:onde === 'balcao', quem:s.quemId || null, obs:obs, levarJunto: levarJ && temBebidaEComida(),
        itens: carrinho.map(function(i){ return { produtoId:i.produtoId, tamanhoId:i.tamanhoId, opcoes:i.opcoes || {}, qtd:i.qtd, copos:i.copos }; }) }).then(function(r){
        enviar.disabled = false;
        if(r.sessao === 'vencida'){ apagar(CHAVE_SESSAO); ir('quem', null, true); return; }
        if(!r.ok){ msg.textContent = r.erro || 'Não foi possível mandar o pedido.'; return; }
        acompanhando = { id:r.pedido, sessao:s.sessao, local:r.local, total:r.total };
        carrinho = []; obs = ''; levarJ = false; salvarCarrinho();
        ir('acompanhar', null, true);
      });
    }
    tela([topo('Pagamento', voltar, seloMesa()), el('div', { class:'carrinho' }, [
      resumo,
      entrega,
      el('h3', { text:'Como vai pagar' })
    ].concat(formas, [
      s ? null : el('p', { class:'breve', text: EM_BREVE_VISITANTE }),
      enviar, msg
    ]))]);
  }

  function telaAcompanhar(){
    if(!acompanhando){ ir('categorias', null, true); return; }
    var a = acompanhando;
    var situacao = el('div', { class:'situacao', 'aria-live':'polite' }, [el('span', { class:'pill', text:'Enviando para a cozinha…' })]);
    tela([el('div', { class:'boas' }, [
      el('h1', { text:'Pedido enviado' }),
      el('p', { class:'mesa', text: a.local + ' · ' + brl(a.total) }),
      situacao,
      el('button', { class:'btn sec', type:'button', onclick:function(){ acompanhando = null; ir('categorias'); } }, ['Pedir mais'])
    ])]);
    function mostrarSit(classe, texto, extra){ situacao.textContent = ''; situacao.appendChild(el('span', { class:'pill ' + classe, text:texto })); if(extra) situacao.appendChild(el('p', { class:'aviso', text:extra })); }
    (function consultar(){
      if(acompanhando !== a || !document.body.contains(situacao)) return;
      fetch(FUNCAO + '?c=' + encodeURIComponent(codigo) + '&pedido=' + encodeURIComponent(a.id) + '&t=' + encodeURIComponent(a.sessao))
        .then(function(r){ return r.json(); })
        .then(function(r){
          if(!r.ok){ setTimeout(consultar, 4000); return; }
          if(r.status === 'na_cozinha'){ mostrarSit('', 'Pedido na cozinha' + (r.comanda ? ' · comanda #' + r.comanda : ''), 'Pode fechar esta tela. ' + (a.local === 'Retirar no balcão' ? 'Retire no balcão quando chamarem.' : 'O garçom leva na sua mesa.')); return; }
          if(r.status === 'erro'){ mostrarSit('fechada', 'Pedido não lançado', r.motivo || 'Chame o garçom.'); return; }
          if(r.status === 'expirado'){ mostrarSit('fechada', 'O caixa não recebeu o pedido', 'Chame o garçom para fazer o pedido.'); return; }
          if(r.segundos > 120) mostrarSit('fechada', 'Ainda aguardando o caixa…', 'Se demorar, chame o garçom.');
          setTimeout(consultar, 3000);
        })
        .catch(function(){ setTimeout(consultar, 5000); });
    })();
  }

  // Navegação pelo histórico: o botão voltar do celular volta um passo.
  function ir(onde, arg, trocar){
    var estado = { onde: onde, arg: arg == null ? null : arg };
    if(trocar) history.replaceState(estado, ''); else history.pushState(estado, '');
    mostrar(estado);
  }
  // Sem pedido pelo celular ligado, só olhar: vai direto ao cardápio (como antes).
  function inicio(){ if(!podePedir()) categorias(); else if(dados.mesa) telaMesa(); else seguir(); }
  function mostrar(estado){
    var o = estado && estado.onde;
    if(!o || o === 'inicio') return inicio();
    if(o === 'mesa') return telaMesa();
    if(o === 'camera') return telaCamera();
    if(o === 'quem') return telaQuemE();
    if(o === 'codigo') return telaCodigo(estado.arg);
    if(o === 'dependente') return telaDependente();
    if(o === 'aberto') return telaAberto();
    if(o === 'categorias') return categorias();
    if(o === 'cat') return categoria(estado.arg);
    if(o === 'sacola') return telaSacola();
    if(o === 'pagamento') return telaPagamento();
    if(o === 'acompanhar') return telaAcompanhar();
    inicio();
  }
  window.addEventListener('popstate', function(e){ if(dados) mostrar(e.state); });

  if(!/^[a-z0-9]{6,32}$/.test(codigo)){ indisponivel('Este QR não é de um cardápio. Peça ao garçom.'); return; }
  var guardado = lerGuardado(CHAVE_CARRINHO, true);
  if(guardado && Array.isArray(guardado.itens)){ carrinho = guardado.itens; obs = guardado.obs || ''; balcao = !!guardado.balcao; onde = typeof guardado.onde === 'string' ? guardado.onde : ''; levarJ = !!guardado.levarJunto; }
  fetch(FUNCAO + '?c=' + encodeURIComponent(codigo) + (mesa ? '&m=' + encodeURIComponent(mesa) : ''))
    .then(function(r){ return r.json(); })
    .then(function(d){
      if(!d || !d.ok){ indisponivel(d && d.motivo === 'erro' ? 'Não foi possível abrir o cardápio agora. Tente de novo em instantes.' : null); return; }
      dados = d;
      aplicarCor(d.cor);
      dados.produtos = Array.isArray(d.produtos) ? d.produtos : [];
      dados.categorias = Array.isArray(d.categorias) ? d.categorias : [];
      // Sacola guardada só vale com produtos que ainda estão no cardápio.
      carrinho = carrinho.filter(function(i){ return dados.produtos.some(function(p){ return p.id === i.produtoId && p.pedivel; }); });
      document.title = 'Cardápio · ' + (d.nome || '');
      history.replaceState({ onde:'inicio' }, '');
      inicio();
    })
    .catch(function(){ indisponivel('Sem conexão com o cardápio agora. Confira a internet e tente de novo.'); });
})();
