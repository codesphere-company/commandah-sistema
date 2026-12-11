/* ============ AJUDA E DIAGNÓSTICO ============ */
/* PROD-16 (auditoria 2026-10-07): manual curto da equipe. Uma folha de uma página por
   função (caixa, garçom, cozinha), o roteiro de "caiu a internet ou a impressora" e o
   treino de 30 minutos antes da troca de sistema. Cada folha imprime sozinha. */
const HELP_SHEETS = {
  caixa: { title:'Folha do Caixa', html:`
    <h3>Começo do turno</h3><ol>
      <li>Entre com o seu PIN. Não use o PIN de outra pessoa.</li>
      <li><b>Caixa › Abrir Caixa</b> (menu da esquerda): digite o troco que está na gaveta.</li>
      <li>Confira no rodapé: <b>Conexão: Conectado</b> e <b>Caixa: Aberto</b>.</li></ol>
    <h3>Comandas</h3><ol>
      <li><b>Comandas</b> (menu da esquerda). Para abrir: <b>+ Abrir comanda</b> e busque o sócio pelo nome ou pela cota.</li>
      <li>Toque na comanda para abrir. <b>Novo Pedido</b> lança os itens. Ao confirmar:
        <ul><li><b>Comida com preparo:</b> a ficha sai <b>na cozinha</b> e o pedido aparece na TV.</li>
        <li><b>Bebida, lanche pronto e o que não tem preparo:</b> a ficha sai <b>aqui no caixa</b>. Entregue ao cliente para ele retirar o produto.</li></ul></li>
      <li>Item errado: <b>Cancelar</b> na linha do item. Ficha que não saiu: <b>Reimprimir</b>.</li>
      <li><b>Bloquear Pedido</b> impede novos pedidos na comanda (ex.: o cliente pediu a conta).</li></ol>
    <h3>Receber</h3><ol>
      <li>Alguém vai embora antes e paga a parte dele: <b>Receber parcial</b>. O valor sai do total da comanda.</li>
      <li>Fechar a conta: <b>Pagamento</b>, toque na forma (atalhos: A dinheiro, P Pix, C crédito, B débito, F fiado), confira o valor e <b>Confirmar pagamento</b>. Para misturar formas, use <b>Adicionar</b> em cada uma antes de confirmar.</li>
      <li>Fiado só para sócio. Se aparecer <b>Consumo bloqueado</b>, o sócio tem pendência: receba o pagamento ou chame o gerente.</li>
      <li><b>Comprovante só se o cliente pedir:</b> marque <b>Imprimir comprovante</b> antes de concluir o pagamento. Pediu depois? <b>Relatórios › Histórico de Pedidos</b>, abra o pedido e toque <b>Imprimir comprovante</b>.</li>
      <li><b>Nota fiscal (NFC-e):</b> quando estiver ligada, o cupom fiscal sai sozinho no caixa ao concluir o pagamento. Apareceu o aviso vermelho <b>"NFC-e não emitida"</b> ou <b>"recusou"</b>? A venda está registrada: avise o gerente, que emite de novo pelo detalhe do pedido. Errou a forma de pagamento? O gerente cancela a NFC-e em <b>até 30 minutos</b>.</li>
      <li>Pagamento de fiado: <b>Financeiro › Conta Corrente (Fiado)</b>, escolha o sócio e <b>Registrar Pagamento</b>.</li></ol>
    <h3>Dinheiro na gaveta</h3><ol>
      <li>Retirada ou reforço de troco: <b>Caixa › + Novo Lançamento</b> (Saída ou Entrada do caixa), sempre com o motivo.</li></ol>
    <h3>Fim do turno</h3><ol>
      <li>Conte a gaveta <b>antes</b> de fechar.</li>
      <li><b>Caixa › Fechar Caixa</b>: digite o dinheiro contado e as outras formas que o administrador marcou para você contar, e toque <b>Conferir contagem</b>. Você não vê o valor esperado: só o administrador vê o esperado e a diferença.</li>
      <li>Confira o que digitou e toque <b>Finalizar</b>: a diferença, se houver, quem vê é o administrador. Use <b>Corrigir contagem</b> só se contou errado, nunca para "fazer bater".</li></ol>
    <div class="help-warn"><b>Nunca:</b> feche o navegador com a faixa vermelha <b>"Não foi possível salvar"</b> na tela (toque em <b>Tentar de novo</b>) · deixe o caixa logado ao sair (use <b>Bloquear ou trocar usuário</b>) · conte o seu PIN a ninguém.</div>` },
  garcom: { title:'Folha do Garçom', html:`
    <h3>Antes de começar</h3><ol>
      <li>Abra o Commandah no celular (deixe o atalho na tela inicial) e entre com o seu PIN.</li>
      <li>Use o Wi-Fi do clube se o sinal do celular estiver fraco.</li></ol>
    <h3>Lançar um pedido</h3><ol>
      <li>Na tela <b>Comandas</b>, digite o nome ou a cota do sócio, ou toque numa comanda em andamento.</li>
      <li>Escolha <b>Quem está pedindo</b> (titular ou dependente).</li>
      <li>Toque na categoria e nos produtos. Para procurar, use <b>Todos os produtos</b>.</li>
      <li>Na revisão, confira as quantidades, o local e a observação (ex.: "sem cebola").</li>
      <li>Toque <b>Enviar pedido</b>. O pedido vai direto para a cozinha, a churrasqueira ou o bar, e a ficha imprime lá. Bebida lacrada e o que não tem preparo saem <b>no bar</b>. Não precisa avisar o caixa.</li></ol>
    <h3>Situações comuns</h3><ul>
      <li>Comanda com <b>🔒</b>: o caixa travou a comanda (ex.: já pediu a conta). Fale com o caixa.</li>
      <li>Sócio com <b>consumo bloqueado</b>: não insista. Peça para ele passar no caixa.</li>
      <li>Pedido errado: peça ao caixa para cancelar o item. O garçom não cancela.</li>
      <li>Desistiu antes de enviar: <b>Descartar pedido</b>.</li></ul>
    <div class="help-warn"><b>Sem sinal:</b> se aparecer erro ao enviar, o pedido <b>não</b> foi para a cozinha. Espere o sinal voltar e confira a comanda antes de mandar de novo, para não sair dobrado.</div>` },
  cozinha: { title:'Folha da Cozinha', html:`
    <h3>A tela</h3><ol>
      <li>Entre com o PIN da cozinha. A tela entra sozinha no <b>Modo TV</b> (letra grande).</li>
      <li>Se houver mais de uma área (cozinha, churrasqueira, bar), escolha <b>qual estação é esta tela</b>.</li>
      <li><b>Em preparo</b> mostra os pedidos, do mais antigo para o mais novo. O selo <b>há X min</b> é o tempo de espera.</li></ol>
    <h3>Marcar pronto</h3><ol>
      <li>Pedido inteiro pronto: toque <b>Pronto</b> no cartão.</li>
      <li>Pedido com vários itens: marque só os itens que ficaram prontos e toque <b>Pronto</b>. O pedido sai da tela quando todos estiverem prontos.</li>
      <li>A aba <b>Prontos</b> mostra os últimos pedidos marcados como prontos, para conferir.</li></ol>
    <h3>Atenção</h3><ul>
      <li>Item <b>riscado com "Cancelado"</b>: o cliente desistiu. Não prepare.</li>
      <li>Leia a <b>Obs.</b> embaixo do item (ex.: "sem cebola", "bem passado").</li>
      <li>A ficha não imprimiu? O pedido continua na tela. Avise o caixa para <b>Reimprimir</b>.</li>
      <li>A tela travou ou sumiu: recarregue a página. Se pedir o PIN, entre de novo.</li></ul>` },
  falhas: { title:'Caiu a internet ou a impressora', html:`
    <h3>Caiu a internet</h3><ol>
      <li>O rodapé mostra a <b>Conexão</b>. Sem internet o sistema <b>não grava</b>: não feche contas nesse momento.</li>
      <li>Anote em papel: comanda, itens, valor e forma de pagamento. Lance tudo quando a internet voltar.</li>
      <li>Apareceu a faixa vermelha <b>"Não foi possível salvar"</b>? Não feche a página. Quando a internet voltar, toque em <b>Tentar de novo</b>.</li>
      <li>Recarregou sem internet e apareceu <b>"O sistema não conseguiu carregar"</b>? Não precisa fazer nada: ele tenta de novo sozinho e entra quando a internet voltar.</li>
      <li><b>Sem internet a NFC-e não sai</b> (é assim também no Saipos). Quando a internet voltar, o gerente emite as notas que faltaram pelo detalhe de cada pedido.</li>
      <li>Celular do garçom sem sinal: use o Wi-Fi do clube ou leve o pedido ao caixa, que lança em <b>Novo Pedido</b>.</li></ol>
    <h3>Parou a impressora</h3><ol>
      <li>Confira papel, tampa fechada e se está ligada. O computador da impressão precisa estar ligado e com internet.</li>
      <li>Enquanto isso, a cozinha vê os pedidos no <b>Monitor de Cozinha</b>.</li>
      <li>Depois de arrumar: na comanda, <b>Reimprimir</b> nos itens que não saíram.</li></ol>
    <h3>Nada resolveu</h3><ol>
      <li>Chame o gerente. Ele vê os erros em <b>Configurações › Erros do Sistema</b>.</li>
      <li>Apareceu <b>"Há uma versão nova"</b>? Toque em <b>Recarregar agora</b> quando não estiver no meio de um pagamento.</li></ol>` },
  treino: { title:'Treino da equipe (30 minutos)', html:`
    <p class="sub">Faça antes de um turno, com o caixa ainda fechado. Use uma comanda chamada <b>TESTE</b> e cancele no final. Na abertura do caixa de treino, escreva "treino" na observação.</p>
    <table><tbody>
      <tr><td>0–5 min</td><td>Cada pessoa entra com o próprio PIN e troca a senha em <b>Alterar Minha Senha</b>. Entregue a folha de cada função.</td></tr>
      <tr><td>5–15 min</td><td><b>Caixa:</b> abre o caixa, abre a comanda TESTE, lança um Novo Pedido, cancela um item e reimprime uma ficha.<br><b>Garçons:</b> lançam pedidos pelo celular na comanda TESTE.<br><b>Cozinha:</b> marca um item pronto, depois o pedido inteiro.</td></tr>
      <tr><td>15–20 min</td><td><b>Caixa:</b> Receber parcial e depois Pagamento com duas formas (ex.: Pix + dinheiro), marcando <b>Imprimir comprovante</b>. Lance uma bebida no caixa e veja a ficha de retirada sair ali; lance um lanche e veja a ficha sair na cozinha. Com a NFC-e em teste, confira o cupom fiscal.</td></tr>
      <tr><td>20–25 min</td><td><b>Simule falhas:</b> desligue o Wi-Fi de um celular e tente enviar um pedido; desligue a impressora e veja o pedido no Monitor de Cozinha. Siga a folha "Caiu a internet ou a impressora".</td></tr>
      <tr><td>25–30 min</td><td><b>Fechamento:</b> conte a gaveta, faça o fechamento às cegas e veja a diferença. Cancele a comanda TESTE. Tire as dúvidas.</td></tr>
    </tbody></table>` }
};
let helpSection = 'central';
function setHelpSection(key){ helpSection = key; renderAjuda(); }
function printHelpSheet(key){
  const sheet = HELP_SHEETS[key]; if(!sheet) return;
  const w = window.open('', '_blank');
  if(!w){ toast('O navegador bloqueou a janela de impressão. Libere as janelas deste site e tente de novo.'); return; }
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${h(sheet.title)} — Commandah</title><style>
    @page{size:A4;margin:14mm}body{font-family:Inter,Arial,sans-serif;color:#111;font-size:12.5px;line-height:1.4;margin:0}
    h1{font-size:20px;margin:0 0 2px}h3{font-size:14px;margin:12px 0 4px;color:#0b5e45}.top{display:flex;justify-content:space-between;border-bottom:2px solid #0b5e45;padding-bottom:6px;margin-bottom:6px}
    ol,ul{margin:0;padding-left:20px}li{margin:2px 0}.help-warn{border:1.5px solid #b42318;border-radius:6px;padding:8px 10px;margin-top:12px}.help-warn b{color:#b42318}
    table{width:100%;border-collapse:collapse}td{border-bottom:1px solid #ccc;padding:6px 4px;vertical-align:top}td:first-child{white-space:nowrap;font-weight:700;width:80px}.sub{color:#444}
  </style></head><body><div class="top"><h1>${h(sheet.title)}</h1><span>Commandah${state.settings.clubName?' · '+h(state.settings.clubName):''}</span></div>${sheet.html}</body></html>`);
  w.document.close();
  setTimeout(()=>{ try{ w.focus(); w.print(); }catch(e){} }, 300);
}
function renderAjuda(){
  const el = document.getElementById('view-ajuda');
  const navBtn = (key,label) => `<button class="${helpSection===key?'active':''}" onclick="setHelpSection(${jsArg(key)})">${label}</button>`;
  const sheet = HELP_SHEETS[helpSection];
  if(sheet){
    el.innerHTML = `<div class="workspace-gray"><section class="op-window" style="max-width:1180px;margin-left:auto"><header class="op-titlebar">Ajuda</header><div class="ajuda-grade"><nav class="settings-nav">${navBtn('central','Central de Ajuda')}${botaoPrimeirosPassosAjuda()}<div class="help-nav-group">Manual da equipe</div>${navBtn('caixa','Folha do Caixa')}${navBtn('garcom','Folha do Garçom')}${navBtn('cozinha','Folha da Cozinha')}${navBtn('falhas','Caiu a internet ou a impressora')}${navBtn('treino','Treino da equipe (30 min)')}</nav><main class="ajuda-main"><article class="help-sheet"><div class="help-sheet-head"><h2>${h(sheet.title)}</h2><button class="op-btn" onclick="printHelpSheet(${jsArg(helpSection)})"><span class="b-ic" aria-hidden="true">${ICN.printer}</span> Imprimir esta folha</button></div>${sheet.html}</article></main></div><footer class="op-footer"><span>Manual da equipe</span><span>Imprima e deixe perto do posto de trabalho</span></footer></section></div>`;
    return;
  }
  el.innerHTML = `<div class="workspace-gray"><section class="op-window" style="max-width:1180px;margin-left:auto"><header class="op-titlebar">Ajuda</header><div class="ajuda-grade"><nav class="settings-nav">${navBtn('central','Central de Ajuda')}${botaoPrimeirosPassosAjuda()}<div class="help-nav-group">Manual da equipe</div>${navBtn('caixa','Folha do Caixa')}${navBtn('garcom','Folha do Garçom')}${navBtn('cozinha','Folha da Cozinha')}${navBtn('falhas','Caiu a internet ou a impressora')}${navBtn('treino','Treino da equipe (30 min)')}<div class="help-nav-group">Suporte</div><button onclick="toast('O atendimento remoto exige uma ferramenta autorizada pelo estabelecimento.')">Atendimento Remoto</button><button onclick="switchView('diagnostico')">Diagnóstico</button><button onclick="switchView('backup')">Backup dos Dados</button></nav><main class="ajuda-main"><h2>Como podemos ajudar?</h2><div class="panel" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin:0 0 18px"><span><b>Central de Ajuda completa</b><br><span class="sub">Passo a passo de todas as telas do Commandah, com busca.</span></span><a class="op-btn primary" href="ajuda/" target="_blank" rel="noopener">Abrir a Central de Ajuda</a></div><div class="op-search" style="max-width:520px"><input id="helpSearch" placeholder="Pesquisar na ajuda..."></div><div id="helpTopics" style="display:flex;flex-direction:column;gap:14px;margin-top:22px"><div class="panel"><b>Caixa e pedidos</b><p class="sub">Abra o caixa em Caixa (menu da esquerda). Comandas, Ficha e pedidos usam a numeração configurada.</p></div><div class="panel"><b>Clientes e fiado</b><p class="sub">Um cliente com saldo devedor não pode realizar novo fiado até registrar a quitação.</p></div><div class="panel"><b>Produtos e estoque</b><p class="sub">A baixa dos insumos ocorre quando os itens são enviados à cozinha conforme a ficha técnica. Uma vez por semana, faça a contagem em Insumos › Contagem: o sistema lança a falta e a sobra e mostra a % de perda.</p></div><div class="panel"><b>Acesso e segurança</b><p class="sub">Um administrador pode alterar perfis em Colaboradores. Cada usuário troca o próprio PIN em Alterar Minha Senha.</p></div><div class="panel"><b>Proteção dos dados</b><p class="sub">Exporte backups regulares em Configurações › Backup e guarde os arquivos em local seguro.</p></div></div></main></div><footer class="op-footer"><span>Ajuda local do sistema</span><span>Suporte externo não configurado</span></footer></section></div>`;
  document.getElementById('helpSearch').oninput=e=>{const q=e.target.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');document.querySelectorAll('#helpTopics .panel').forEach(p=>p.style.display=p.textContent.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(q)?'':'none');};
}
function openRemoteSupport(){const c=state.settings.remoteSupport||{},sessions=state.settings.remoteSupportSessions||[];openModal('Atendimento Remoto',`<div class="consumer-form-frame"><div class="app-status"><b>Acesso de suporte</b><span class="tag ${c.enabled?'tag-green':'tag-gray'}">${c.enabled?'Autorizado':'Bloqueado'}</span></div><p>O sistema não instala nem inicia ferramentas remotas. Registre abaixo a autorização concedida a uma ferramenta aprovada pelo estabelecimento.</p><div class="field"><label>Ferramenta autorizada</label><input id="remoteTool" value="${h(c.tool||'')}"></div><div class="field"><label>Código temporário / protocolo</label><input id="remoteCode"></div><label><input id="remoteConsent" type="checkbox"> Confirmo a autorização para esta sessão</label></div><div class="finance-grid" style="height:190px;margin:0 13px"><table><thead><tr><th>Data</th><th>Ferramenta</th><th>Protocolo</th><th>Operador</th><th>Status</th></tr></thead><tbody>${sessions.map(s=>`<tr><td>${reportDateTime(s.at)}</td><td>${h(s.tool)}</td><td>${h(s.code)}</td><td>${h(s.user)}</td><td>${h(s.status)}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">Nenhuma sessão registrada.</td></tr>'}</tbody></table></div><div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="consumer-delete" onclick="revokeRemoteSupport()">Revogar</button><button class="consumer-save" onclick="authorizeRemoteSupport()"><span class="b-ic" aria-hidden="true">${ICN.check}</span> Autorizar sessão</button></div>`);document.querySelector('#modalRoot .modal').classList.add('app-config-modal');}
function authorizeRemoteSupport(){const tool=document.getElementById('remoteTool').value.trim(),code=document.getElementById('remoteCode').value.trim(),consent=document.getElementById('remoteConsent').checked;if(!tool||!code||!consent){toast('Informe ferramenta, protocolo e confirme a autorização.');return;}state.settings.remoteSupport={tool,enabled:true,authorizedAt:new Date().toISOString(),authorizedBy:currentUser.name};state.settings.remoteSupportSessions=state.settings.remoteSupportSessions||[];state.settings.remoteSupportSessions.unshift({id:uid(),at:new Date().toISOString(),tool,code,user:currentUser.name,status:'Autorizada'});save('settings');logAction('Sessão de suporte remoto autorizada: '+tool);closeModal();toast('Autorização registrada. Abra a ferramenta externa separadamente.');}
function revokeRemoteSupport(){state.settings.remoteSupport={...(state.settings.remoteSupport||{}),enabled:false,revokedAt:new Date().toISOString()};const current=(state.settings.remoteSupportSessions||[])[0];if(current&&current.status==='Autorizada')current.status='Revogada';save('settings');logAction('Autorização de suporte remoto revogada');closeModal();toast('Autorização revogada.');}
if(typeof document.addEventListener==='function')document.addEventListener('click',event=>{const button=event.target.closest&&event.target.closest('#view-ajuda button');if(!button||!button.textContent.includes('Atendimento Remoto'))return;event.preventDefault();event.stopImmediatePropagation();openRemoteSupport();},true);
// 11/12/2026 (dono): "ele acha coisa, porém não dá informações de como corrigi-los". Visual B escolhido:
// placar no topo, um cartão por problema com os registros, como corrigir e botão que leva ao lugar; o que está certo numa linha só.
let diagUltimo = null;
const DIAG_MAX_ITENS = 8;
function renderDiagnostico(){
  const el = document.getElementById('view-diagnostico'); if(!el) return;
  const d = diagUltimo;
  const quando = d ? 'Conferido hoje às '+new Date(d.at).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}) : 'Ainda não conferido neste aparelho';
  const corpo = d ? diagCorpoHtml(d) : '<div class="diag-vazio"><b>Clique em Checar para conferir.</b><span class="sub">O Diagnóstico procura cadastros com defeito e diz como corrigir cada um.</span></div>';
  el.innerHTML = `<div class="workspace-gray"><section class="op-window diag-janela"><header class="op-titlebar">Diagnóstico de Serviços</header>`
    + `<div class="op-toolbar"><span class="diag-quando">${h(quando)}</span><div class="op-toolbar-spacer"></div><button class="op-btn" onclick="showResourceMonitor()">Monitor de Recursos</button><button class="op-btn primary" onclick="runDiagnostics()">▷ &nbsp; ${d?'Checar de novo':'Checar'}</button></div>`
    + `<div class="diag-corpo">${corpo}</div>`
    + `<footer class="op-footer"><span>Impressora, WhatsApp, Pix, SMS, Bina e Balança não são testados aqui</span><span>Testes feitos neste aparelho</span></footer></section></div>`;
}
function diagCorpoHtml(d){
  const placar = `<div class="diag-placar"><div class="diag-num diag-num-corrigir"><b>${d.corrigir.length}</b><span>para corrigir</span></div><div class="diag-num diag-num-recomendado"><b>${d.recomendado.length}</b><span>recomendado</span></div><div class="diag-num diag-num-certo"><b>${d.certos.length}</b><span>tudo certo</span></div></div>`;
  const cartoes = [...d.corrigir, ...d.recomendado].map(diagCartaoHtml).join('');
  const nomes = d.certos.map(c=>c.nome + (c.nota ? ' ('+c.nota+')' : '')).join(' · ');
  const detalhes = d.certos.map(c=>`<li><b>${h(c.nome)}</b> <span class="sub">${h(c.msg)}</span></li>`).join('')
    + d.naoTestados.map(c=>`<li><b>${h(c.nome)}</b> <span class="sub">${h(c.msg)}</span></li>`).join('');
  const certos = `<details class="diag-certos"><summary><span class="diag-certos-tit">✓ Tudo certo:</span><span class="diag-certos-nomes">${h(nomes||'nenhuma verificação')}</span><span class="diag-certos-ver">Ver detalhes</span></summary><ul>${detalhes}</ul></details>`;
  const vazio = !cartoes ? '<div class="diag-ok-geral"><b>Nada para corrigir.</b> <span class="sub">Todos os cadastros conferidos estão certos.</span></div>' : '';
  return placar + vazio + (cartoes ? `<div class="diag-cartoes">${cartoes}</div>` : '') + certos;
}
function diagCartaoHtml(c){
  const mostrar = c.itens.slice(0, DIAG_MAX_ITENS), resto = c.itens.length - mostrar.length;
  const itens = mostrar.map(i=>`<div class="diag-item"><span class="diag-item-txt"><b>${h(i.nome)}</b>${i.det?`<span class="sub">${h(i.det)}</span>`:''}</span>${i.acao?`<button class="op-btn ${i.acao.principal?'primary':''}" onclick="${i.acao.js}">${h(i.acao.rotulo)}</button>`:''}</div>`).join('');
  const mais = resto > 0 ? `<div class="diag-mais sub">e mais ${resto}</div>` : '';
  const rodape = c.acao ? `<div class="diag-cartao-acao"><button class="op-btn primary" onclick="${c.acao.js}">${h(c.acao.rotulo)}</button></div>` : '';
  return `<article class="diag-cartao diag-${c.tipo}"><div class="diag-cartao-topo"><b>${h(c.titulo)}</b><span class="diag-conta">${h(c.conta)}</span></div><p class="diag-como">${h(c.como)}</p>${itens}${mais}${rodape}</article>`;
}
function diagDataBR(v){ const d = v ? new Date(v) : null; return d && !isNaN(d) ? d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})+' às '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}) : ''; }
function diagVendaNome(s){ return 'Venda '+(s.orderNumber!=null?'nº '+s.orderNumber:(s.seq!=null?'nº '+s.seq:String(s.id).slice(0,8)))+(s.customerName?' · '+s.customerName:''); }
function diagnosticoAchados(armazenamentoOk, armazenamentoErro){
  const corrigir = [], recomendado = [], certos = [], plural = (n,um,varios)=>n+' '+(n===1?um:varios);
  if(armazenamentoOk) certos.push({ nome:'Armazenamento', msg:'Grava e lê os dados normalmente' });
  else corrigir.push({ tipo:'corrigir', titulo:'Armazenamento', conta:'falhou', como:'Este aparelho não conseguiu gravar e ler os dados. Recarregue a página; se continuar, chame o suporte.', itens:[{ nome:'Erro', det:armazenamentoErro||'Leitura divergente' }] });
  certos.push({ nome:'Aplicação', msg:'Sistema carregado' });
  // Identificadores repetidos
  const vistos = new Map(), repetidos = [];
  Object.keys(STORE).filter(k=>Array.isArray(state[k])).forEach(k=>state[k].forEach(x=>{ if(!x||x.id==null) return; const ch = k+':'+x.id; if(vistos.has(ch)){ if(vistos.get(ch)===1) repetidos.push({ nome:(x.name||x.customerName||'Registro')+' ('+k+')', det:'Código '+x.id }); vistos.set(ch, 2); } else vistos.set(ch, 1); }));
  if(repetidos.length) corrigir.push({ tipo:'corrigir', titulo:'Códigos repetidos', conta:plural(repetidos.length,'registro','registros'), como:'Dois registros com o mesmo código. Não apague nada: chame o suporte para juntar os dois.', itens:repetidos });
  else certos.push({ nome:'Identificadores', msg:'Nenhum código repetido' });
  // Fichas técnicas com insumo apagado
  const insumoIds = new Set(state.insumos.map(x=>x.id)), fichas = [];
  state.products.forEach(p=>{ const ruins = (p.recipe||[]).filter(r=>r.insumoId && !insumoIds.has(r.insumoId)); if(ruins.length) fichas.push({ nome:p.name||'Produto sem nome', det:plural(ruins.length,'insumo apagado','insumos apagados')+' na ficha', acao:{ rotulo:'Abrir produto', principal:true, js:`diagAbrirFicha(${jsArg(p.id)})` } }); });
  if(fichas.length) corrigir.push({ tipo:'corrigir', titulo:'Fichas técnicas', conta:plural(fichas.length,'produto','produtos'), como:'Usam um insumo que foi apagado. Abra o produto, vá em Ficha Técnica e troque ou tire o insumo.', itens:fichas });
  else certos.push({ nome:'Fichas técnicas', msg:'Todos os insumos das fichas existem' });
  // Estoque negativo ou inválido
  const estoque = state.insumos.filter(i=>!Number.isFinite(Number(i.stock))||Number(i.stock)<0).map(i=>({ nome:i.name||'Insumo sem nome', det:Number.isFinite(Number(i.stock)) ? 'Saldo '+Number(i.stock).toLocaleString('pt-BR')+' '+(i.unit||'') : 'Saldo inválido', acao:{ rotulo:'Acertar estoque', principal:true, js:`diagAcertarEstoque(${jsArg(i.id)})` } }));
  if(estoque.length) corrigir.push({ tipo:'corrigir', titulo:'Estoque negativo', conta:plural(estoque.length,'insumo','insumos'), como:'Saiu mais do que entrou. Conte o que tem na prateleira e lance o número contado como acerto de inventário.', itens:estoque });
  else certos.push({ nome:'Estoque', msg:'Nenhum saldo negativo' });
  // Pedido da cozinha ainda aberto cuja venda foi apagada (entregue/cancelado é histórico)
  const vendaIds = new Set(state.sales.map(s=>s.id));
  const soltos = state.orders.filter(o=>o.saleId && !vendaIds.has(o.saleId) && !['entregue','cancelado'].includes(o.status)).map(o=>({ nome:o.who ? 'Pedido de '+o.who : 'Pedido da cozinha', det:[diagDataBR(o.createdAt), o.local, plural((o.items||[]).length,'item','itens')].filter(Boolean).join(' · '), acao:{ rotulo:'Limpar', principal:false, js:`diagLimparPedido(${jsArg(o.id)})` } }));
  if(soltos.length) corrigir.push({ tipo:'corrigir', titulo:'Pedido da cozinha solto', conta:plural(soltos.length,'pedido','pedidos'), como:'A venda deste pedido foi apagada e ele ficou parado na cozinha. Pode limpar (pede o PIN de um administrador).', itens:soltos });
  else certos.push({ nome:'Pedidos da cozinha', msg:'Todos os pedidos abertos têm venda' });
  // Itens vendidos sem nome ou preço / produtos que saíram do cadastro
  const productIds = new Set(state.products.map(x=>x.id)), quebrados = [];
  let historicos = 0; const prodHist = new Set();
  state.sales.forEach(s=>(s.items||[]).forEach(i=>{ if(!i.productId||productIds.has(i.productId)) return; if(String(i.name||'').trim() && Number.isFinite(Number(i.price))){ historicos++; prodHist.add(i.productId); } else quebrados.push({ nome:diagVendaNome(s), det:'Item sem nome ou sem preço' }); }));
  if(quebrados.length) corrigir.push({ tipo:'corrigir', titulo:'Itens vendidos sem nome ou preço', conta:plural(quebrados.length,'item','itens'), como:'O produto saiu do cadastro e o item ficou sem nome ou preço. Chame o suporte: a venda precisa ser conferida.', itens:quebrados });
  else certos.push({ nome:'Itens vendidos', msg: historicos ? historicos+' item(ns) de '+prodHist.size+' produto(s) que saíram do cadastro. O histórico guarda nome e preço; nada a fazer.' : 'Todos os itens vendidos têm produto', nota: historicos ? historicos+' de produtos excluídos, nada a fazer' : '' });
  // Venda com cliente apagado
  const memberIds = new Set(state.members.map(x=>x.id));
  const semCliente = state.sales.filter(s=>s.memberId && !memberIds.has(s.memberId)).map(s=>({ nome:diagVendaNome(s), det:diagDataBR(s.closedAt||s.openedAt) }));
  if(semCliente.length) recomendado.push({ tipo:'recomendado', titulo:'Vendas de cliente apagado', conta:plural(semCliente.length,'venda','vendas'), como:'O cliente destas vendas foi apagado. A venda continua valendo; se alguma ainda deve fiado, cadastre o cliente de novo e avise o suporte.', itens:semCliente });
  else certos.push({ nome:'Clientes em pedidos', msg:'Todos os clientes das vendas existem' });
  // Backup
  const ultimo = state.settings.lastBackupAt ? new Date(state.settings.lastBackupAt) : null, dias = ultimo ? Math.floor((Date.now()-ultimo.getTime())/86400000) : Infinity;
  if(dias <= 7) certos.push({ nome:'Backup', msg:'Feito nos últimos 7 dias' });
  else recomendado.push({ tipo:'recomendado', titulo:'Backup', conta:'recomendado', como: ultimo ? 'O último backup foi há '+dias+' dia(s). O ideal é pelo menos 1 por semana.' : 'Nenhum backup feito neste aparelho. O ideal é pelo menos 1 por semana.', itens:[{ nome: ultimo ? 'Último: '+diagDataBR(ultimo) : 'Nunca feito' }], acao:{ rotulo:'Fazer backup agora', js:'diagFazerBackup()' } });
  certos.push({ nome:'Rede', msg: navigator.onLine ? 'O navegador informa conexão' : 'O navegador está sem internet' });
  const naoTestados = [['Impressão',null],['WhatsApp',state.settings.whatsappBot],['Pix Online',state.settings.pixOnline],['SMS',state.settings.sms],['Bina',state.settings.bina],['Balança',state.settings.scale]]
    .map(([nome,c])=>({ nome, msg: nome==='Impressão' ? 'Não testada aqui: use a impressão de teste em Impressoras' : (c&&c.enabled ? 'Configurado (conexão não testada aqui)' : 'Não configurado ou pausado') }));
  return { at:new Date().toISOString(), corrigir, recomendado, certos, naoTestados };
}
async function runDiagnostics(){
  let ok = true, erro = '';
  try{ const probe = JSON.stringify({t:Date.now()}); await storageApi.set('cantina2:diagcheck', probe); const read = await storageApi.get('cantina2:diagcheck'); if(!read||read.value!==probe) throw new Error('Leitura de conferência divergente'); }
  catch(e){ ok = false; erro = e.message||'Erro'; }
  diagUltimo = diagnosticoAchados(ok, erro);
  state.settings.lastDiagnostic = { at:diagUltimo.at, corrigir:diagUltimo.corrigir.map(c=>c.titulo), recomendado:diagUltimo.recomendado.map(c=>c.titulo) };
  save('settings'); logAction('Diagnóstico local executado');
  renderDiagnostico();
}
function diagAbrirFicha(id){ openProductModal(id); if(typeof setProductModalTab==='function') setProductModalTab('ficha'); }
function diagAcertarEstoque(id){ openInsumoStockModal(id); }
async function diagFazerBackup(){ await exportBackup(); if(diagUltimo) runDiagnostics(); }
function diagLimparPedido(id){
  const o = state.orders.find(x=>x.id===id); if(!o) return;
  openModal('Limpar pedido da cozinha', `<div class="consumer-form-frame"><p class="sub">A venda deste pedido foi apagada. Limpar tira o pedido da cozinha (fica como cancelado no histórico).</p>${adminPinCampos('diagPedido')}</div><div class="consumer-modal-actions"><button class="consumer-back" onclick="closeModal()">Voltar</button><button class="consumer-save" id="diagPedidoBtn" onclick="diagLimparPedidoConfirma(${jsArg(id)})">Limpar pedido</button></div>`);
}
async function diagLimparPedidoConfirma(id){
  const btn = document.getElementById('diagPedidoBtn'); if(btn) btn.disabled = true;
  try{
    const autorizou = await adminPinConfere('diagPedido'); if(!autorizou) return;
    await OrdersStore.advance(id, 'cancelado');
    logAction('Pedido solto da cozinha limpo pelo Diagnóstico ('+id+'), autorizado por '+autorizou);
    closeModal(); toast('Pedido limpo.'); runDiagnostics();
  }catch(e){ toast('Não foi possível limpar o pedido agora. Tente de novo.'); }
  finally{ if(btn) btn.disabled = false; }
}
function showResourceMonitor(){const openSales=state.sales.filter(s=>s.status==='open').length,pending=state.orders.filter(o=>!['entregue','cancelado'].includes(o.status)).length,queue=state.eventQueue.filter(e=>e.status==='pendente'||e.status==='falha').length,estimatedBytes=new Blob([JSON.stringify(Object.fromEntries(Object.keys(STORE).map(k=>[k,state[k]])))]).size;openModal('Monitor de Recursos',`<div class="grid3"><div class="stat"><div class="lbl">Produtos</div><div class="val">${state.products.length}</div></div><div class="stat"><div class="lbl">Clientes</div><div class="val">${state.members.length}</div></div><div class="stat"><div class="lbl">Vendas</div><div class="val">${state.sales.length}</div></div><div class="stat"><div class="lbl">Pedidos abertos</div><div class="val">${openSales}</div></div><div class="stat"><div class="lbl">Na cozinha</div><div class="val">${pending}</div></div><div class="stat"><div class="lbl">Fila de eventos</div><div class="val">${queue}</div></div></div><div class="panel" style="margin-top:14px"><p>Modo de dados: <b>${h(storageApi.mode)}</b></p><p>Registros de auditoria: <b>${state.logs.length}</b></p><p>Tamanho estimado dos dados: <b>${(estimatedBytes/1024).toLocaleString('pt-BR',{maximumFractionDigits:1})} KB</b></p><p>Último diagnóstico: <b>${state.settings.lastDiagnostic?reportDateTime(state.settings.lastDiagnostic.at):'Ainda não executado'}</b></p></div><div class="consumer-modal-actions"><button onclick="closeModal()">Voltar</button><button class="consumer-save" onclick="closeModal();runDiagnostics()">▷ Executar diagnóstico</button></div>`);}

