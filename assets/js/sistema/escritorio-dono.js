/* ============ ESCRITÓRIO DE CONTABILIDADE: LADO DO DONO ============ */
// Escritório contábil, etapa 2 (30/11/2026, t-escritorio). Na tela do PIN (só com a sessão do dono, antes de qualquer PIN)
// o dono gera o código de uso único, vê os escritórios ligados e remove. As funções do banco
// (escritorio_convite_criar, escritorio_do_dono, escritorio_remover) já exigem a conta dona; aqui só a tela.
// t-esc-editar (14/12/2026): por escritório, a chave "Escritório pode editar" (escritorio_cliente_pode_editar)
// e "Ver o que o escritório mudou" (escritorio_historico, 90 dias), na mesma camada do dono.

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
  const lista = escs.length ? escs.map(e=>`<div class="esc-dono-bloco">
    <div class="esc-dono-item">
      <div><b>${h(e.nome)}</b><div class="sub" style="margin:0">Ligado desde ${h(escDonoData(e.ligado_em,true))}${(e.membros||[]).length?' · '+h(e.membros.join(', ')):''}</div></div>
      <button type="button" class="btn btn-danger btn-sm" data-esc-remover="${h(e.id)}" onclick="escDonoRemover(${jsArg(e.id)}, ${jsArg(e.nome)})">Remover</button>
    </div>
    <label class="kh-ligar esc-dono-editar"><span><b>Escritório pode editar</b><small class="sub">Contas a pagar, compras e conferência. Vendas e caixa continuam só leitura.</small></span><input type="checkbox" data-esc-editar="${h(e.id)}" ${e.pode_editar?'checked':''} onchange="escDonoEditar(${jsArg(e.id)}, this.checked, this)"></label>
    <button type="button" class="btn btn-sm esc-dono-hist-btn" data-esc-historico="${h(e.id)}" onclick="escDonoHistorico(${jsArg(e.id)}, ${jsArg(e.nome)})">Ver o que o escritório mudou (${Number(e.mudancas)||0})</button>
  </div>`).join('') : `<p class="sub">Nenhum escritório ligado.</p>`;
  const aviso = (!codigo && dados.convite) ? `<p class="sub">Há um código gerado que vence em ${h(escDonoData(dados.convite.vence_em))}. Gerar outro cancela esse.</p>` : '';
  const bloco = codigo ? `<div class="esc-dono-codigo" id="escDonoCodigo">${h(codigo)}</div>
      <p class="sub">O código vale 7 dias e uma vez só.</p>
      <p class="sub">Texto pronto para mandar: <b>Abra app.commandah.com.br/?escritorio e use o código ${h(codigo)}.</b></p>
      <button type="button" class="btn btn-block" onclick="escDonoCopiar(${jsArg(codigo)})">Copiar texto</button>` : '';
  donoCamada(`<h1>Escritório de contabilidade</h1>
    <p class="sub">O escritório vê os dados do estabelecimento e só altera se você ligar "Escritório pode editar". Gere um código e mande ao escritório.</p>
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

// t-esc-editar: liga/desliga a edição do escritório. Deu erro? A chave volta como estava.
const escDonoEditar = singleFlight('escDonoEditar', async function(id, ligado, input){
  if(input) input.disabled = true; // sem segundo toque enquanto grava (a tela e o banco não se desencontram)
  try{
    const { error } = await supabaseClient.rpc('escritorio_cliente_pode_editar', { p_escritorio: id, p_ligado: !!ligado });
    if(error) throw error;
    toast(ligado ? 'O escritório pode editar.' : 'O escritório volta a só consultar.');
  }catch(e){
    if(input) input.checked = !ligado;
    toast('Não foi possível mudar agora. Tente de novo.', 'erro');
  }finally{ if(input) input.disabled = false; }
});

// Nomes dos campos gravados pelo escritório (contas, conferência, compras) para a lista do histórico.
const ESC_DONO_CAMPOS = { descricao:'Descrição', valor:'Valor', vencimento:'Vencimento', pago:'Pago', dataPagamento:'Pago em',
  valorPago:'Valor pago', formaPagamento:'Forma de pagamento', contaOrigem:'Pago com a conta', documento:'Documento',
  observacoes:'Observação', fornecedorId:'Fornecedor', categoriaId:'Categoria', status:'Situação', note:'Observação',
  fornecedor_id:'Fornecedor', emissao:'Emissão', contabilidade_obs:'Observação do escritório' };
// t-esc-editar (tarefa 5): situação da conferência com o nome da tela (payment_checks grava confirmado/nao_recebido).
const ESC_DONO_SITUACAO = { a_conferir:'A conferir', confirmado:'Confirmado', nao_recebido:'Não recebido' };
const ESC_DONO_IGNORAR = new Set(['atualizadoEm','atualizadoPor','createdAt']);

function escDonoValor(campo, v){
  if(v === null || v === undefined || v === '') return '—';
  if(typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if(campo==='status' && ESC_DONO_SITUACAO[v]) return ESC_DONO_SITUACAO[v];
  if((campo==='emissao' || campo==='vencimento' || campo==='dataPagamento') && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return String(v).split('-').reverse().join('/');
  if((campo==='valor' || campo==='valorPago') && !isNaN(Number(v))) return fmt(v);
  if(typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

// "Campo: antes → depois" só dos campos que mudaram.
// "Campo: antes → depois" só dos campos que mudaram. Nunca volta vazio (revisão t-esc-editar).
function escDonoMudou(antes, depois){
  if(!antes) return 'Criado';
  if(!depois) return 'Excluído';
  const a = typeof antes==='object' ? antes : {}, d = typeof depois==='object' ? depois : {};
  const campos = [...new Set([...Object.keys(a), ...Object.keys(d)])].filter(k=>!ESC_DONO_IGNORAR.has(k) && JSON.stringify(a[k])!==JSON.stringify(d[k]));
  if(!campos.length) return 'Sem mudança visível';
  return campos.map(k=>`<div class="esc-hist-mudou"><b>${h(ESC_DONO_CAMPOS[k]||k)}:</b> ${h(escDonoValor(k,a[k]))} → ${h(escDonoValor(k,d[k]))}</div>`).join('');
}

// Janela no molde padrão (faixa roxa e rodapé), por cima da camada do dono (z-index em ajustes.css).
// Voltar fecha a janela e a camada do dono continua aberta embaixo.
async function escDonoHistorico(id, nome){
  let lista = null;
  try{
    const { data, error } = await supabaseClient.rpc('escritorio_historico', { p_escritorio: id });
    if(error) throw error;
    lista = Array.isArray(data) ? data : [];
  }catch(e){ toast('Não foi possível abrir o histórico agora. Tente de novo.', 'erro'); return; }
  const itens = lista.length ? lista.map(x=>{
    const quando = x.at ? escDonoData(x.at,true)+' '+new Date(x.at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}) : '';
    const mud = escDonoMudou(x.antes, x.depois);
    return `<div class="esc-hist-item">
      <div class="esc-hist-topo"><b>${h(x.descricao||'')}</b><span class="sub">${h(quando)}</span></div>
      <div class="sub">${h(x.pessoa||'')}</div>
      ${/^</.test(mud) ? mud : `<div class="esc-hist-mudou">${h(mud)}</div>`}
    </div>`;
  }).join('') : `<p class="sub">Nada mudado pelo escritório nos últimos 90 dias.</p>`;
  openModal('O que o escritório mudou', `<div class="esc-hist-janela" id="escHistJanela">
      <p class="sub">${h(nome)} · últimos 90 dias</p>
      ${itens}
    </div>
    <div class="consumer-modal-actions"><button type="button" class="consumer-back" data-esc-voltar onclick="closeModal()">Voltar</button></div>`);
  document.querySelector('#modalRoot .modal').classList.add('janela-padrao','janela-m');
}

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
