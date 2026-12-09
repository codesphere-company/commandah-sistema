/* ============ ESCRITÓRIO DE CONTABILIDADE: LADO DO DONO ============ */
// Escritório contábil, etapa 2 (30/11/2026, t-escritorio). Na tela do PIN (só com a sessão do dono, antes de qualquer PIN)
// o dono gera o código de uso único, vê os escritórios ligados e remove. As funções do banco
// (escritorio_convite_criar, escritorio_do_dono, escritorio_remover) já exigem a conta dona; aqui só a tela.

function escritorioDonoLinkHtml(){
  if(!sessionIsOwner || !isCloudMode()) return '';
  return `<p class="login-privacy"><button type="button" class="link-btn" id="donoEscritorio" onclick="abrirEscritorioDoDono()">Escritório de contabilidade</button></p>`;
}

function escDonoData(iso, comAno){
  const d = new Date(iso); if(isNaN(d)) return '';
  const p = n=>String(n).padStart(2,'0');
  return p(d.getDate())+'/'+p(d.getMonth()+1)+(comAno?'/'+d.getFullYear():'');
}

async function abrirEscritorioDoDono(){
  let dados = null;
  try{
    const { data, error } = await supabaseClient.rpc('escritorio_do_dono');
    if(error) throw error;
    dados = data || {};
  }catch(e){ toast('Não foi possível abrir agora. Confira a internet e tente de novo.', 'erro'); return; }
  escDonoDesenhar(dados, null);
}

function escDonoDesenhar(dados, codigo){
  const escs = dados.escritorios || [];
  const lista = escs.length ? escs.map(e=>`<div class="esc-dono-item">
      <div><b>${h(e.nome)}</b><div class="sub" style="margin:0">Ligado desde ${h(escDonoData(e.ligado_em,true))}${(e.membros||[]).length?' · '+h(e.membros.join(', ')):''}</div></div>
      <button type="button" class="btn btn-danger btn-sm" data-esc-remover="${h(e.id)}" onclick="escDonoRemover(${jsArg(e.id)}, ${jsArg(e.nome)})">Remover</button>
    </div>`).join('') : `<p class="sub">Nenhum escritório ligado.</p>`;
  const aviso = (!codigo && dados.convite) ? `<p class="sub">Há um código gerado que vence em ${h(escDonoData(dados.convite.vence_em))}. Gerar outro cancela esse.</p>` : '';
  const bloco = codigo ? `<div class="esc-dono-codigo" id="escDonoCodigo">${h(codigo)}</div>
      <p class="sub">O código vale 7 dias e uma vez só.</p>
      <p class="sub">Texto pronto para mandar: <b>Abra app.commandah.com.br/?escritorio e use o código ${h(codigo)}.</b></p>
      <button type="button" class="btn btn-block" onclick="escDonoCopiar(${jsArg(codigo)})">Copiar texto</button>` : '';
  donoCamada(`<h1>Escritório de contabilidade</h1>
    <p class="sub">O escritório só lê os dados do estabelecimento, nunca altera. Gere um código e mande ao escritório.</p>
    <h2 class="esc-titulo">Escritórios ligados</h2>
    ${lista}
    <h2 class="esc-titulo">Código para o escritório</h2>
    ${aviso}${bloco}
    <button type="button" class="btn btn-primary btn-block" id="escDonoGerar" style="margin-top:8px" onclick="escDonoGerar()">Gerar código para o escritório</button>
    <button type="button" class="btn btn-block" style="margin-top:8px" onclick="donoFecharCamada()">Fechar</button>`);
}

const escDonoGerar = singleFlight('escDonoGerar', async function(){
  try{
    const { data: cod, error } = await supabaseClient.rpc('escritorio_convite_criar');
    if(error || !cod) throw error || new Error('sem código');
    const { data } = await supabaseClient.rpc('escritorio_do_dono');
    escDonoDesenhar(data || {}, String(cod));
  }catch(e){ toast('Não foi possível gerar o código agora. Tente de novo.', 'erro'); }
});

const escDonoRemover = singleFlight('escDonoRemover', async function(id, nome){
  // A camada do dono fica acima da janela de confirmação comum; confirmarAcao aparece por cima (z-index próprio).
  if(!await confirmarAcao('Remover o acesso de '+nome+'? O escritório deixa de ver este estabelecimento.')) return;
  try{
    const { error } = await supabaseClient.rpc('escritorio_remover', { p_escritorio: id });
    if(error) throw error;
    toast('Escritório removido.');
    const { data } = await supabaseClient.rpc('escritorio_do_dono');
    escDonoDesenhar(data || {}, null);
  }catch(e){ toast('Não foi possível remover agora. Tente de novo.', 'erro'); }
});

async function escDonoCopiar(codigo){
  const t = 'Abra app.commandah.com.br/?escritorio e use o código '+codigo+'.';
  let ok = false;
  try{ if(navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(t); ok = true; } }catch(e){}
  if(!ok){
    // Sem a API de área de transferência (http, navegador antigo): seleciona num campo e usa o comando antigo.
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly',''); ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta); ta.select();
    try{ ok = !!document.execCommand('copy'); }catch(e){}
    ta.remove();
  }
  if(ok) toast('Texto copiado.'); else toast('Não foi possível copiar. Selecione o texto e copie.', 'erro');
}
