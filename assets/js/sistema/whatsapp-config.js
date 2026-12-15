/* ============ WHATSAPP: CONFIGURAÇÃO (25/11, etapa 1) ============
   Configurações › WhatsApp: conectar o número separado da lanchonete lendo o QR (Evolution API, plano Pro).
   Tudo passa pela Edge Function "whatsapp" (a chave da Evolution nunca vem para o navegador). O caixa vê a
   situação; conectar e desconectar é do administrador (a função confere). Desenho:
   docs/superpowers/specs/2026-11-25-whatsapp-design.md. */
let waPollTimer = null;
// Revisão final (25/11): logo depois de ler o QR a conexão pode aparecer fechada por alguns segundos (reinício);
// a tela continua conferindo mais alguns ciclos antes de parar.
let waPollExtra = 0;
// t-waconectar: ids públicos do app (situacao.meta_app); sem eles o botão Conectar WhatsApp oficial não aparece.
let waAppConfig = null, waPodeConectar = false;   // waPodeConectar: o servidor disse pode_conectar (dono ou administrador)
const WA_FORA_DO_AR = 'Não foi possível falar com o WhatsApp agora. Tente de novo em alguns segundos.';

async function waChamar(action){
  try {
    const r = await supabaseClient.functions.invoke('whatsapp', { body:{ action } });
    if(r.error){
      let corpo = null; try { corpo = await r.error.context.json(); } catch(e){ /* sem corpo */ }
      return { ok:false, erro:(corpo && corpo.erro) || WA_FORA_DO_AR };
    }
    return r.data || { ok:false, erro:WA_FORA_DO_AR };
  } catch(e){ return { ok:false, erro:WA_FORA_DO_AR }; }
}
// "5544999990000" -> "(44) 9 9999-0000"; outro formato volta como veio.
function waFormatarNumero(n){
  const d = String(n||'').replace(/\D/g,'').replace(/^55(?=\d{10,11}$)/,'');
  if(d.length===11) return `(${d.slice(0,2)}) ${d[2]} ${d.slice(3,7)}-${d.slice(7)}`;
  if(d.length===10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  return d || '';
}
function waPararPoll(){ if(waPollTimer){ clearTimeout(waPollTimer); waPollTimer=null; } }

function openWhatsAppSettings(){
  if(!requirePerm('whatsapp')) return;
  waPararPoll(); waPollExtra = 0;
  openModal('WhatsApp', `<div id="waBox" class="wa-config" aria-live="polite"><p class="sub wa-carregando">Conferindo o WhatsApp…</p></div>`);
  waAtualizar();
}

async function waAtualizar(){
  const s = await waChamar('situacao');
  if(!document.getElementById('waBox')) return;
  waDesenhar(s);
}

function waDesenhar(s, erro){
  const box = document.getElementById('waBox'); if(!box) return;
  waPararPoll();
  waAppConfig = s && s.meta_app && s.meta_app.app_id && s.meta_app.config_id ? s.meta_app : null;
  waPodeConectar = !!(s && s.pode_conectar === true);
  if(!s || !s.ok){ box.innerHTML = `<p class="wa-erro" role="alert">${h((s&&s.erro)||WA_FORA_DO_AR)}</p><button class="op-btn" type="button" onclick="waAtualizar()">Tentar de novo</button>`; return; }
  if(s.plano_pro===false){
    box.innerHTML = `<h3 style="margin:0 0 8px;font-size:17px">WhatsApp no Commandah faz parte do plano Pro</h3>
      <ul class="sub" style="margin:0 0 12px;padding-left:20px;line-height:1.5"><li>Conversas do WhatsApp da lanchonete dentro do sistema, com aviso quando chega mensagem.</li><li>Mandar a conta da comanda com Pix copia e cola e QR.</li><li>No fiado, a conta vai sozinha na hora que a comanda fecha.</li></ul>
      <p class="sub">Para ligar, fale com a equipe do Commandah.</p>`;
    return;
  }
  if(s.motor==='meta'){ waDesenharMeta(s, erro); return; }
  const chip = s.situacao==='conectado'
    ? `<span class="tag tag-green">Conectado${s.numero?' · '+h(waFormatarNumero(s.numero)):''}</span>`
    : s.situacao==='aguardando_qr' ? `<span class="tag tag-amber">Aguardando leitura do QR</span>` : `<span class="tag tag-gray">Desconectado</span>`;
  const aviso = (erro||s.aviso) ? `<p class="wa-erro" role="alert">${h(erro||s.aviso)}</p>` : '';
  let corpo = '';
  if(s.situacao==='aguardando_qr' && s.qr){
    corpo = `<div class="wa-qr-linha" style="display:flex;gap:18px;align-items:flex-start;flex-wrap:wrap;margin:12px 0">
      <img class="wa-qr" src="${h(s.qr)}" alt="QR para conectar o WhatsApp" width="200" height="200" style="border:1px solid var(--c-border);border-radius:8px;background:#fff">
      <ol class="sub" style="margin:0;padding-left:20px;line-height:1.6;flex:1;min-width:200px"><li>Pegue o celular do <b>número só da lanchonete</b>.</li><li>No WhatsApp, toque em <b>Aparelhos conectados</b> › <b>Conectar um aparelho</b>.</li><li>Aponte a câmera para este QR.</li></ol></div>`;
  }
  const separado = s.situacao!=='conectado' ? `<p class="wa-aviso" style="background:var(--c-warning-soft);color:var(--c-warning);border-radius:10px;padding:10px 12px;line-height:1.45"><b>Use um número separado.</b> Esta conexão não é a oficial do WhatsApp, e o WhatsApp pode bloquear o número. Não conecte o número que os clientes já usam.</p>` : '';
  const botoes = !s.pode_conectar ? `<p class="sub">Só o administrador conecta ou desconecta o número.</p>`
    : s.situacao==='conectado' ? `<button class="op-btn" type="button" id="waDesconectar" onclick="waDesconectar()">Desconectar</button>`
    : `<button class="op-btn primary" type="button" id="waConectar" onclick="waConectar()">${s.situacao==='aguardando_qr'?'Gerar QR de novo':'Conectar número'}</button>`;
  box.innerHTML = `<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px"><b style="flex:1">Número da lanchonete</b>${chip}</div>${aviso}${corpo}${separado}<div class="wa-botoes">${botoes}${waBotaoConectarOficial(s)}</div>${waFiadoAutoHtml(s)}
    <p class="sub" style="margin-top:14px">Conexão feita com a Evolution API.</p>`;
  // Enquanto espera a leitura, confere a cada 3 s (para ao fechar a janela ou ao conectar).
  if(s.situacao==='aguardando_qr') waPollExtra = 4;
  else if(s.situacao==='conectado') waPollExtra = 0;
  if(s.situacao==='aguardando_qr' || (waPollExtra>0 && waPollExtra--)) waPollTimer = setTimeout(()=>{ if(document.getElementById('waBox')) waAtualizar(); }, 3000);
}

// Etapa 4 (26/11): fiado automático. Desligado por padrão; liga o administrador (quem conecta o número).
function waFiadoAutoHtml(s){
  const ligado = !!(state.settings && state.settings.waFiadoAuto);
  const txt = 'No fiado, mandar sozinho: a conta vai pelo WhatsApp quando a comanda fecha no fiado, e o aviso de consumo liberado quando o pagamento zera a conta.';
  if(!s.pode_conectar) return `<p class="sub wa-fiado-auto">Fiado automático: <b>${ligado ? 'ligado' : 'desligado'}</b>.</p>`;
  return `<label class="wa-fiado-auto"><input type="checkbox" id="waFiadoAuto" ${ligado ? 'checked' : ''} onchange="waSalvarFiadoAuto(this.checked)"> <span>${txt} <small class="sub">Se não der para mandar, o fiado fecha do mesmo jeito e a mensagem fica em WhatsApp › Não enviadas.</small></span></label>`;
}
function waSalvarFiadoAuto(ligado){
  if(!requirePerm('whatsapp')) return;
  state.settings.waFiadoAuto = !!ligado;
  save('settings');
  logAction('WhatsApp: fiado automático ' + (ligado ? 'ligado' : 'desligado'));
  toast(ligado ? 'Fiado automático ligado.' : 'Fiado automático desligado.');
}

// t-waconectar: botão do assistente "Conectar com o Facebook". Só administrador, só com os ids do app e só fora do jeito "conectar"
// (ou quando ele caiu: a faixa manda "conectar de novo aqui").
function waBotaoConectarOficial(s){
  if(!s.pode_conectar || !waAppConfig) return '';
  if(s.motor==='meta' && s.meta_jeito==='conectar' && !s.meta_desconectado_em) return '';
  return `<button class="op-btn primary" type="button" id="waConectarOficial" onclick="abrirConectarWhatsApp()">Conectar WhatsApp oficial</button>`;
}

async function waConectar(){
  const b = document.getElementById('waConectar'); if(b){ b.disabled=true; b.textContent='Conectando…'; }
  const r = await waChamar('conectar');
  if(!document.getElementById('waBox')) return;
  if(!r.ok){ const s = await waChamar('situacao'); waDesenhar(s.ok?s:{ ok:true, plano_pro:true, pode_conectar:true, situacao:'desconectado' }, r.erro); return; }
  logAction('WhatsApp: QR gerado para conectar o número');
  waDesenhar({ ok:true, plano_pro:true, pode_conectar:true, situacao:r.situacao, qr:r.qr, numero:null });
}

async function waDesconectar(){
  const ok = await askConfirm({ title:'Desconectar o WhatsApp?', message:'O Commandah para de receber e de mandar mensagens por este número até conectar de novo.', confirmLabel:'Desconectar', cancelLabel:'Voltar' });
  if(!ok) return;
  const r = await waChamar('desconectar');
  if(!document.getElementById('waBox')) return;
  if(!r.ok){ const s = await waChamar('situacao'); waDesenhar(s, r.erro); return; }
  logAction('WhatsApp: número desconectado');
  waAtualizar();
}

/* ---------- t-wameta (09/12/2026, tarefa 8): motor Meta (API oficial) ----------
   Sem QR e sem Conectar: o número entra pela virada (scripts/whatsapp-meta-virar.md). Mostra o número, a qualidade, o limite diário,
   a situação das 10 mensagens prontas e o limite do mês (administrador edita e destrava; caixa só vê a situação). */
const WA_QUALIDADE = { GREEN:['Alta','tag-green'], YELLOW:['Média','tag-amber'], RED:['Baixa','tag-red'] };
const WA_SIT_MODELO = { aprovado:['Aprovado','tag-green'], em_analise:['Em análise','tag-amber'], recusado:['Recusado','tag-red'], nao_criado:['Não criado','tag-gray'], outro:['Outra situação','tag-gray'] };
function waLimiteDiarioTxt(v){
  const t = String(v||'').toUpperCase(), m = /^TIER_(\d+)(K?)$/.exec(t);
  if(m) return waFmtNum(Number(m[1]) * (m[2] ? 1000 : 1)) + ' contatos por dia';
  if(t==='TIER_UNLIMITED') return 'Sem limite';
  return t ? h(String(v)) : 'Ainda não informado';
}
function waFmtNum(n){ return Number(n).toLocaleString('pt-BR'); }
function waDesenharMeta(s, erro){
  const box = document.getElementById('waBox'); if(!box) return;
  const q = WA_QUALIDADE[String(s.qualidade||'').toUpperCase()] || ['Sem avaliação','tag-gray'];
  const aviso = erro ? `<p class="wa-erro" role="alert">${h(erro)}</p>` : '';
  const linhas = (s.modelos||[]).map(m=>{ const t = WA_SIT_MODELO[m.situacao] || WA_SIT_MODELO.outro; return `<div class="wa-modelo-lin"><span>${h(WA_MODELO_NOME[m.nome] || m.nome)}</span><span class="tag ${t[1]}">${t[0]}</span></div>`; }).join('');
  const pendentes = (s.modelos||[]).filter(m=>m.situacao!=='aprovado').length;
  const c = s.custo || {};
  let limite;
  if(s.pode_conectar && c.gasto!==undefined){
    waCusto = c; // o destravar (whatsapp.js) lê o gasto e o limite daqui
    const lim = c.limite==null ? null : Number(c.limite), gasto = Number(c.gasto)||0;
    limite = `<div class="wa-limite-cfg"><div class="wa-limite-linha"><span>Gasto com a Meta neste mês</span><b>${h(fmt(gasto))}${lim!=null ? ' de ' + h(fmt(lim)) : ' · sem limite'}</b></div>
      ${c.travado ? `<div class="wa-custo-trava"><span><b>Limite do mês atingido</b> · só respostas grátis</span><button type="button" class="op-btn primary" onclick="waDestravar(true)">Destravar</button></div>`
        : `<p class="sub">${c.destravado ? 'Liberado até o fim do mês pelo administrador.' : 'Perto do limite o dono recebe aviso; no limite só saem respostas grátis.'} Campo vazio = sem limite.</p>`}
      <div class="wa-destravar-limite"><input id="waNovoLimite" type="text" inputmode="decimal" value="${lim!=null ? h(String(lim).replace('.', ',')) : ''}" aria-label="Limite do mês em reais" placeholder="Sem limite"><button type="button" class="op-btn" id="waSalvarLimite" onclick="waDestravarVolta=true;waAumentarLimite()">Salvar limite</button></div>
      <p class="wa-erro" id="waDestravarErro" role="alert"></p></div>`;
  } else if(s.pode_conectar && s.custo === null){
    // Revisão final D2: o servidor não conseguiu ler o gasto (custo null): avisa em vez de esconder o limite.
    limite = `<div class="wa-limite-cfg"><p class="wa-erro" role="alert">Não deu para ler o gasto do mês agora. Abra esta tela de novo em instantes.</p></div>`;
  } else {
    limite = `<div class="wa-limite-cfg">${c.travado ? `<p class="wa-erro" role="alert">Limite do mês atingido: só saem respostas grátis até o administrador liberar.</p>` : `<p class="sub">O limite do mês é definido pelo administrador.</p>`}</div>`;
  }
  box.innerHTML = `<div class="wa-meta-cfg"><div style="display:flex;align-items:center;gap:10px;margin-bottom:8px"><b style="flex:1">API oficial do WhatsApp</b>${s.meta_desconectado_em ? `<span class="tag tag-red">Desconectado · API oficial</span>` : `<span class="tag tag-green">Conectado · API oficial</span>`}</div>${aviso}
    <dl class="wa-meta-dados"><div><dt>Número</dt><dd>${s.numero ? h(waFormatarNumero(s.numero)) : '—'}</dd></div><div><dt>Nome exibido</dt><dd>${s.nome ? h(s.nome) : '—'}</dd></div>
      <div><dt>Qualidade</dt><dd><span class="tag ${q[1]}">${q[0]}</span></dd></div><div><dt>Limite diário da Meta</dt><dd>${waLimiteDiarioTxt(s.limite_diario)}</dd></div></dl>
    <h4 class="wa-meta-sub">Mensagens prontas</h4>${linhas || '<p class="sub">Nenhuma mensagem pronta encontrada.</p>'}
    ${waBotaoConectarOficial(s) ? `<div class="wa-meta-conectar">${waBotaoConectarOficial(s)}</div>` : ''}
    ${pendentes ? `<p class="sub">${pendentes} ${pendentes===1 ? 'mensagem pronta ainda não está aprovada' : 'mensagens prontas ainda não estão aprovadas'}: essas não saem com a janela de 24 h fechada.</p>` : ''}
    <h4 class="wa-meta-sub">Limite do mês</h4>${limite}</div>${waFiadoAutoHtml(s)}
    <p class="sub" style="margin-top:14px">Conexão feita com a API oficial da Meta. Não precisa ler QR.</p>`;
}
