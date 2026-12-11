/* ============ CENTRAL DE AJUDA: MOTOR ============ */
/* 05/12/2026 (dono): central de ajuda pública no modelo das centrais de ajuda de PDV (assuntos numerados,
   busca, artigos populares, artigo com introdução, passo a passo, dicas e "Ficou com dúvida?").
   Endereços: ./ (início), ?c=<assunto>, ?a=<artigo>, ?q=<busca>. Conteúdo em artigos.js (AJUDA_ASSUNTOS e
   AJUDA_ARTIGOS). Todo o conteúdo é nosso (texto fixo, sem dado de usuário), mas a busca escapa o termo. */
(function(){
  'use strict';
  const ASSUNTOS = window.AJUDA_ASSUNTOS || [];
  const ARTIGOS = window.AJUDA_ARTIGOS || [];
  const CONTATO = 'contato@commandah.com.br';
  const el = document.getElementById('conteudo');
  const porId = new Map(ARTIGOS.map(a=>[a.id,a]));
  const assuntoPorId = new Map(ASSUNTOS.map((s,i)=>[s.id,{...s,num:String(i+1).padStart(2,'0')}]));

  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
  const tirarTags = s => String(s||'').replace(/<[^>]+>/g,' ');
  const lista = v => v==null ? [] : [].concat(v); // 10/12: campo escrito como texto (não lista) derrubava a Central inteira
  const textoDo = a => [a.titulo, a.intro, a.onde, lista(a.passos).join(' '), lista(a.dicas).join(' '), lista(a.atencao).join(' '),
    (a.secoes||[]).map(s=>s.h+' '+(s.p||'')+' '+(s.lista||[]).join(' ')).join(' '), (a.tags||[]).join(' ')].join(' ');
  const indice = ARTIGOS.map(a=>({a, titulo:norm(a.titulo), texto:norm(tirarTags(textoDo(a)))}));
  const nomeAssunto = id => { const s = assuntoPorId.get(id); return s ? s.num+' - '+s.nome : ''; };
  const link = (q, rotulo, extra) => `<a href="?${q}" data-nav="${esc(q)}"${extra||''}>${rotulo}</a>`;
  const caminho = s => String(s).replace(/\[\[(.+?)\]\]/g, '<em class="caminho">$1</em>'); // [[Financeiro › Conta Corrente]]

  function lateral(atualId){
    const pops = ARTIGOS.filter(a=>a.popular && a.id!==atualId).slice(0,6);
    return `<aside class="lateral">
      <div class="cartao"><h4>Artigos populares</h4><ul class="lista">${pops.map(a=>`<li>${link('a='+a.id, esc(a.titulo))}</li>`).join('')}</ul></div>
      <div class="contato"><h4>Entre em contato</h4><p>Não achou o que procurava? Escreva para a equipe do Commandah.</p>
        <a class="bt" href="mailto:${CONTATO}">Escrever</a></div>
    </aside>`;
  }

  function telaInicio(){
    document.title = 'Central de Ajuda — Commandah';
    const pops = ARTIGOS.filter(a=>a.popular).slice(0,8);
    el.innerHTML = `
      <section class="hero"><h1>Como podemos ajudar?</h1><p>Passo a passo de todas as telas do Commandah, do caixa à nota fiscal.</p></section>
      <h2 class="secao">Escolha um assunto</h2>
      <div class="assuntos">${ASSUNTOS.map(s=>{ const n = ARTIGOS.filter(a=>a.cat===s.id).length; const x = assuntoPorId.get(s.id);
        return `<a class="assunto" href="?c=${s.id}" data-nav="c=${s.id}"><span class="num">${x.num}</span><span><b>${esc(s.nome)}</b><small>${esc(s.desc)} · ${n} ${n===1?'artigo':'artigos'}</small></span></a>`; }).join('')}</div>
      <div class="cartao"><h2 class="secao" style="margin-top:0">Artigos populares</h2>
        <ul class="lista populares">${pops.map(a=>`<li>${link('a='+a.id, esc(a.titulo))}</li>`).join('')}</ul></div>
      <div class="contato contato-grande"><div><h3>Não encontrou o que procurava?</h3><p style="margin:0">Fale com a equipe do Commandah.</p></div>
        <a class="bt" href="mailto:${CONTATO}">Continuar</a></div>`;
  }

  function telaAssunto(id){
    const s = assuntoPorId.get(id); if(!s) return telaInicio();
    document.title = s.nome+' — Central de Ajuda Commandah';
    const lista = ARTIGOS.filter(a=>a.cat===id);
    el.innerHTML = `<nav class="trilha" aria-label="Você está em">${link('', 'Início', ' data-inicio')}<span aria-hidden="true">›</span><span>${esc(s.num+' - '+s.nome)}</span></nav>
      <div class="cols"><div class="cartao"><h1 style="margin:0 0 4px;color:var(--roxo-escuro)">${esc(s.num+' - '+s.nome)}</h1><p class="vazio" style="margin:0 0 12px">${esc(s.desc)}</p>
        <ul class="lista">${lista.map(a=>`<li>${link('a='+a.id, esc(a.titulo)+(a.intro?`<small>${esc(tirarTags(a.intro)).slice(0,140)}${tirarTags(a.intro).length>140?'…':''}</small>`:''))}</li>`).join('')}</ul></div>
      ${lateral()}</div>`;
  }

  function corpoArtigo(a){
    let h = '';
    if(a.perfis && a.perfis.length) h += `<div class="perfis" aria-label="Quem usa">${a.perfis.map(p=>`<span class="perfil">${esc(p)}</span>`).join('')}</div>`;
    h += `<h2>Introdução</h2><p>${caminho(a.intro)}</p>`;
    if(a.onde) h += `<div class="onde"><b>Onde fica:</b><span>${caminho(a.onde)}</span></div>`;
    if(a.passos && a.passos.length) h += `<hr><h2>Passo a passo</h2><ol>${[].concat(a.passos).map(p=>`<li>${caminho(p)}</li>`).join('')}</ol>`;
    (a.secoes||[]).forEach(s=>{
      h += `<h3>${esc(s.h)}</h3>`;
      if(s.p) h += `<p>${caminho(s.p)}</p>`;
      if(s.lista) h += `<${s.numerada?'ol':'ul'}>${s.lista.map(i=>`<li>${caminho(i)}</li>`).join('')}</${s.numerada?'ol':'ul'}>`;
    });
    if(a.dicas && a.dicas.length) h += `<div class="dica"><span class="dica-tit">💡 Dica</span>${[].concat(a.dicas).map(d=>`<p>${caminho(d)}</p>`).join('')}</div>`;
    if(a.atencao && a.atencao.length) h += `<div class="atencao"><span class="dica-tit">⚠️ Atenção</span>${[].concat(a.atencao).map(d=>`<p>${caminho(d)}</p>`).join('')}</div>`;
    return h;
  }

  function telaArtigo(id){
    const a = porId.get(id); if(!a) return telaInicio();
    document.title = a.titulo+' — Central de Ajuda Commandah';
    const rel = ARTIGOS.filter(x=>x.cat===a.cat && x.id!==a.id).slice(0,6);
    const extras = (a.ver||[]).map(i=>porId.get(i)).filter(Boolean);
    const relacionados = [...extras, ...rel.filter(r=>!extras.includes(r))].slice(0,6);
    el.innerHTML = `<nav class="trilha" aria-label="Você está em">${link('', 'Início', ' data-inicio')}<span aria-hidden="true">›</span>${link('c='+a.cat, esc(nomeAssunto(a.cat)))}<span aria-hidden="true">›</span><span>${esc(a.titulo)}</span></nav>
      <div class="cols"><article class="cartao artigo"><h1>${esc(a.titulo)}</h1><p class="meta">Atualizado em ${esc(a.atualizado||'05/12/2026')}</p>
        ${corpoArtigo(a)}
        <hr><h3>Ficou com dúvida?</h3><p>Fale com o administrador do seu estabelecimento ou escreva para a equipe do Commandah em <a href="mailto:${CONTATO}">${CONTATO}</a>.</p>
        <div class="ajudou" id="ajudou"><h3>Este artigo ajudou?</h3><div class="bts"><button type="button" class="bt" data-ajudou="sim">Sim</button><button type="button" class="bt" data-ajudou="nao">Não</button></div></div>
        ${relacionados.length?`<hr><h3>Artigos relacionados</h3><ul class="lista">${relacionados.map(r=>`<li>${link('a='+r.id, esc(r.titulo))}</li>`).join('')}</ul>`:''}
      </article>${lateral(a.id)}</div>`;
  }

  function telaBusca(q){
    const termos = norm(q).split(/\s+/).filter(t=>t.length>1);
    document.title = 'Busca: '+q+' — Central de Ajuda Commandah';
    const achados = termos.length ? indice.map(x=>{
      let pts = 0;
      for(const t of termos){ if(x.titulo.includes(t)) pts += 5; else if(x.texto.includes(t)) pts += 1; else return null; }
      return {a:x.a, pts};
    }).filter(Boolean).sort((p,q2)=>q2.pts-p.pts) : [];
    el.innerHTML = `<nav class="trilha" aria-label="Você está em">${link('', 'Início', ' data-inicio')}<span aria-hidden="true">›</span><span>Busca</span></nav>
      <div class="cols"><div class="cartao"><h1 style="margin:0 0 12px;font-size:24px;color:var(--roxo-escuro)">${achados.length} ${achados.length===1?'resultado':'resultados'} para “${esc(q)}”</h1>
        ${achados.length?`<ul class="lista">${achados.map(r=>`<li>${link('a='+r.a.id, esc(r.a.titulo)+`<small>${esc(nomeAssunto(r.a.cat))}</small>`)}</li>`).join('')}</ul>`
          :`<p class="vazio">Nada encontrado. Tente outra palavra (por exemplo: caixa, fiado, maquininha, estoque) ou escolha um assunto na página inicial.</p>`}
      </div>${lateral()}</div>`;
  }

  function render(){
    const p = new URLSearchParams(location.search);
    const busca = document.getElementById('campoBusca');
    if(p.get('a')) telaArtigo(p.get('a'));
    else if(p.get('c')) telaAssunto(p.get('c'));
    else if(p.get('q')){ telaBusca(p.get('q')); if(busca) busca.value = p.get('q'); }
    else telaInicio();
  }
  function ir(q){
    history.pushState(null, '', q ? '?'+q : location.pathname);
    render(); window.scrollTo(0,0); el.focus({preventScroll:true});
  }

  document.addEventListener('click', ev=>{
    const a = ev.target.closest('a[data-nav]');
    if(a && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && ev.button===0){
      ev.preventDefault(); ir(a.dataset.nav==='inicio' ? '' : a.dataset.nav); return;
    }
    const b = ev.target.closest('[data-ajudou]');
    if(b){
      const box = document.getElementById('ajudou');
      if(box) box.innerHTML = b.dataset.ajudou==='sim'
        ? '<h3>Obrigado!</h3><p>Que bom que ajudou.</p>'
        : `<h3>Obrigado por avisar.</h3><p>Conte o que faltou para <a href="mailto:${CONTATO}">${CONTATO}</a> e melhoramos o artigo.</p>`;
    }
  });
  document.getElementById('formBusca').addEventListener('submit', ev=>{
    ev.preventDefault();
    const q = document.getElementById('campoBusca').value.trim();
    ir(q ? 'q='+encodeURIComponent(q) : '');
  });
  window.addEventListener('popstate', render);
  const ano = document.getElementById('ano'); if(ano) ano.textContent = new Date().getFullYear();
  render();
})();
