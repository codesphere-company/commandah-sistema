/* ============ LOAD / SAVE ============ */
async function loadAll(){
  await carregarDados();
  if(await entrarMonitorFixo()) return; // t-monitor-fixo (08/12): TV do Monitor de Pedidos volta sozinha depois de atualizar
  renderLogin();
}
/* Auditoria 03/11 (A1): o que a RLS deixa ler depende do papel da sessão. dadosCarregadosComo guarda
   com qual "visão" os dados em memória foram lidos: 'total' (dono ou admin), 'caixa' ou 'cozinha';
   null = não deu para saber. Quem entra por PIN com outra visão recarrega antes de abrir as telas
   (attemptPinLogin): antes, um admin que entrava num aparelho aberto como caixa via Contas a Pagar
   vazia, e o primeiro "salvar" gravava a lista vazia por cima da real. */
let dadosCarregadosComo = null;
// Auditoria 11/11, item 1: chaves cuja última leitura falhou. A tela de primeiro acesso não abre com falha
// (lista vazia por erro imitaria conta nova). Atualizada a cada carregarDados().
let falhasDeLeitura = [];
// Venda sem internet (PR 2, 08/12): visão da cópia local lida por último (sem-internet.js guarda com o PIN local).
let visaoDaCopiaAtual = null;
// Revisão final, item 2: o garçom tem visão própria (lê quase o mesmo que o caixa, mas não o fiado);
// antes caía em null e todo login de garçom forçava carregarDados() completo, e caixa ↔ garçom no mesmo
// aparelho ficariam com os dados da visão errada se fossem tratados como iguais.
function visaoDoPapel(papel){ return papel==='owner'||papel==='admin' ? 'total' : papel==='caixa'||papel==='garcom'||papel==='cozinha' ? papel : null; }
async function visaoDaSessao(){
  if(!isCloudMode()) return 'total'; // sem RLS: lê tudo
  if(sessionIsOwner) return 'total';
  try{ const { data, error } = await supabaseClient.rpc('current_staff_role'); return error ? null : visaoDoPapel(data); }
  catch(e){ return null; }
}
// Lê tudo do servidor para a memória. Devolve as chaves cuja leitura falhou (vazio = tudo certo).
async function carregarDados(){
  // Venda sem internet (PR 2, 08/12): aberto sem internet, tudo vem da cópia local (core/sem-internet.js).
  if(semInternet.aberto) return carregarDadosSemInternet((semInternetAparelho()||{}).visaoCopia);
  if(aparelhoSemSessao) return carregarDadosDoAparelho(); // 18/12/2026: aberto no PIN sem sessão (core/login.js)
  const visaoP = visaoDaSessao();
  const scalarDefaults = { cashSession:null, settings:{clubName:'', pixKey:'', receiptFooter:'Obrigado pela preferência!'}, orderCounter:0 };
  /* readFailed[key] = a leitura ESTOUROU (rede/erro do servidor). Diferente de
     "voltou vazio". Chave que falhou ao ler nunca pode ser semeada por cima. */
  const readFailed = {};
  // Tudo em paralelo (10/10): antes eram ~30 leituras uma depois da outra e, com sócios, vendas e
  // pedidos atrás, o login passava de 6 s e o vigia de boot mostrava "Não foi possível carregar".
  // Abertura leve (07/12): na nuvem o histórico de estoque não vem na abertura (crescia todo dia); quem mostra o
  // histórico chama atualizarMovimentosDoServidor() antes, e a gravação já sobe só as linhas novas.
  const keys = Object.keys(STORE).filter(key=>!(key==='members'||key==='orders'||(key==='sales' && isCloudMode())||(key==='stockMovements' && isCloudMode()))); // EST-01: sales vem da tabela
  // Abertura leve (07/12): as cópias locais são por estabelecimento + visão; define o dono antes de qualquer leitura.
  // Revisão final (LGPD): a visão 'garcom' tem dois conteúdos (cadastro inteiro só quando opera o caixa); cada um
  // tem a sua cópia, senão um garçom veria o CPF guardado por outro, ou gravaria campos vazios por cima dos reais.
  const visaoDaCopia = async v=>{
    if(v!=='garcom') return v;
    const { data, error } = await supabaseClient.rpc('lgpd_le_cadastro_inteiro');
    return error ? null : (data ? 'garcom-inteiro' : 'garcom-resumo');
  };
  const donoP = isCloudMode() ? visaoP.then(visaoDaCopia).then(v=>{ visaoDaCopiaAtual = v; CopiaLocal.definirDono(storageApi.tenantId, v); }).catch(()=>CopiaLocal.definirDono(null, null)) : Promise.resolve();
  const membersP = donoP.then(()=>MembersStore.load()).catch(()=>{ readFailed.members = true; return []; });
  const ordersP = OrdersStore.load().catch(()=>{ readFailed.orders = true; return []; });
  // 05/12/2026 (assistente de implantação): plano do estabelecimento; falha = sem restrição (não aborta o login).
  const planoP = isCloudMode() ? Promise.resolve(supabaseClient.rpc('meu_plano')).then(r=>r && !r.error ? r.data : null).catch(()=>null) : Promise.resolve(null);
  // 06/12 (trava por plano): plano + adicionais; falha ou banco sem a função = null = libera tudo (core/planos.js).
  const planoInfoP = isCloudMode() ? Promise.resolve(supabaseClient.rpc('meu_plano_info')).then(r=>r && !r.error ? r.data : null).catch(()=>null) : Promise.resolve(null);
  const salesP = isCloudMode() ? SalesStore.load().catch(()=>{ readFailed.sales = true; setSalesBase([]); return []; }) : null;
  // t404: na nuvem, as chaves vêm numa leitura só; se ela falhar, lê uma por uma como antes.
  let many = null;
  if(typeof storageApi.getMany === 'function'){
    // Abertura leve (07/12): com cópia local, baixa só as chaves cuja versão mudou; erro = leitura completa como antes.
    const chavesStore = keys.map(k=>STORE[k]);
    try{
      if(isCloudMode()){ await donoP; many = await lerAppDataComCopia(chavesStore); }
      else many = await storageApi.getMany(chavesStore);
    }catch(e){ try{ many = await storageApi.getMany(chavesStore); }catch(e2){ many = null; } }
  }
  const blobsP = Promise.all(keys.map(async key=>{
    try{
      const r = many ? (many[STORE[key]] || null) : await storageApi.get(STORE[key]);
      state[key] = r ? JSON.parse(r.value) : (key in scalarDefaults ? scalarDefaults[key] : []);
    }catch(e){ readFailed[key] = true; state[key] = (key in scalarDefaults ? scalarDefaults[key] : []); }
  }));
  await blobsP;
  // Caixa por operador (13/11): com o ajuste ligado o turno vem de cash_turnos (RPC redigida), não de cantina2:cashSession.
  if(isCloudMode() && modoCaixaPorOperador()){
    try{ const lidos = await lerTurnosDoServidor(); aplicarTurnosNoEstado(lidos); CopiaLocal.gravar('cash_turnos', { lidos, baseEm:Date.now() }); } // PR 2: cópia para abrir sem internet
    catch(e){
      // Leitura que falhou NÃO é caixa fechado: com o flag true a tela (Task 4) não oferece "Abrir"; o próximo polling certo limpa.
      // Não entra em readFailed (abortaria o login por PIN): a tela do Caixa mostra o aviso via cashTurnosFalhou (caixa por operador, 13/11).
      state.cashTurnosFalhou = true; state.cashTurnos = null; state.cashSession = null;
    }
  }
  stripIntegrationTokens(state.settings);
  setCashMovementsBase(state.cashMovements);
  if(isCloudMode()){
    // Abertura leve (07/12): fica só o que este aparelho lançou e ainda não subiu; a base volta vazia
    // (atualizarMovimentosDoServidor a refaz com o histórico do servidor quando uma tela pedir).
    state.stockMovements = (state.stockMovements||[]).filter(m=>m && m.id && !movimentosBase.has(m.id));
    definirBaseDosMovimentos([]);
  } else definirBaseDosMovimentos(state.stockMovements); // 01/12: só as linhas novas sobem (pushStockMovements)
  setInsumosBase(state.insumos);
  setContasBase(state.contas); // t-esc-editar (14/12/2026): save('contas') por diferença (pushContas)
  setProdutosAtivoBase(state.products); // 08/11: mescla do "active" no save('products') (caixa-multiaparelho.js)
  // Egress (26/11): a versão do catálogo que acabou de chegar; sem ela o poll de 30 s baixava tudo de novo.
  if(many && many[STORE.products] && !readFailed.products && typeof definirVersaoDosProdutos==='function') definirVersaoDosProdutos(many[STORE.products].version);
  state.members = await membersP;
  state.orders = await ordersP;
  if(salesP) state.sales = await salesP;
  state.plano = await planoP;
  state.planoInfo = await planoInfoP;
  // Venda sem internet (PR 1, 08/12): o que ficou na fila do disco (save que falhou por rede) vale sobre o que veio do
  // servidor, com a base antiga de volta; o envio sai sozinho (FilaEnvio: online, 15 s, poll certo).
  await FilaEnvio.aplicarNoEstado();

  /* ---- SEMEADURA DE PADRÕES: quando é seguro gravar ----------------------
     storageApi.get() usa .maybeSingle(): linha filtrada pela RLS volta como
     `null`, SEM erro — exatamente igual a "essa chave ainda não existe". O
     cliente não tem como distinguir os dois casos. Se a gente semeasse mesmo
     assim, um operador sem permissão de leitura gravaria o padrão POR CIMA do
     dado real: 2 usuários fake apagando o quadro de colaboradores, 10 locais
     genéricos apagando as churrasqueiras do clube. Já aconteceria hoje; com a
     RLS por papel viraria rotina.
     Regra: só semeia quando dá pra PROVAR que a escrita é permitida —
       - fora da nuvem (Local/Compartilhado): não existe RLS, comportamento antigo;
       - na nuvem: só a sessão do DONO, que passa por todas as policies.
     Operador (caixa/cozinha) nunca semeia. Se o banco estiver mesmo vazio, quem
     faz a carga inicial é o dono no primeiro acesso — que é o fluxo real. */
  const canSeed = !isCloudMode() || sessionIsOwner;
  const seedable = (key)=> canSeed && !readFailed[key];

  // Auditoria 11/11: na nuvem ninguém nasce mais com PIN 1234. O Administrador e o Garçom App
  // semeados aqui iam para o servidor com 1234 (migratePendingStaffAsOwner) e a troca obrigatória
  // nunca abria (ela só conferia o PIN do aparelho). Agora, sem colaboradores, a tela de entrada
  // pede ao dono para criar o Administrador com PIN próprio (renderLogin → criarPrimeiroAdmin).
  // Só o modo local (sem servidor) continua semeando, e lá a troca obrigatória funciona.
  if(seedable('users') && !state.users.length && !isCloudMode()){
    state.users.push({id:uid(), name:'Administrador', username:'admin', pin:'1234', role:'admin', origem:'caixa'});
    // Revisão final, item 3: o garçom de estabelecimento novo já nasce com o perfil garcom.
    state.users.push({id:uid(), name:'Garçom App', username:'garcom', pin:'1234', role:'garcom', origem:'app'});
    await save('users');
  } else if(seedable('users') && state.users.length && !isCloudMode() && !state.users.some(u=>u.username==='garcom')){
    state.users.push({id:uid(), name:'Garçom App', username:'garcom', pin:'1234', role:'garcom', origem:'app'});
    await save('users');
  }
  const usersMissingOrigem = state.users.filter(u=>!u.origem);
  if(seedable('users') && usersMissingOrigem.length){
    usersMissingOrigem.forEach(u=>{ u.origem = u.username==='garcom' ? 'app' : 'caixa'; });
    await save('users');
  }
  // Auditoria 11/11, item 1: aqui nasciam os 10 locais do clube (Churrasqueira 1 a 5, Piscina...), 5 impressoras
  // e as estações Cozinha, Bar e Churrasqueira em TODO estabelecimento novo. Agora a conta nasce sem eles e a
  // tela "Como você atende?" (sistema/primeiro-acesso.js) cria só as mesas e estações que o dono marcar.
  if(seedable('origens') && !state.origens.length){
    state.origens.push({id:uid(), chave:'caixa', nome:'Caixa'});
    state.origens.push({id:uid(), chave:'app', nome:'App do Garçom'});
    await save('origens');
  }
  await migratePendingStaffAsOwner();
  applyBranding();
  dadosCarregadosComo = await visaoP;
  falhasDeLeitura = Object.keys(readFailed);
  // Venda sem internet (PR 2): este computador pode abrir sem internet com esta visão; quem saiu perde o PIN local.
  if(isCloudMode() && !falhasDeLeitura.length && visaoDaCopiaAtual) semInternetLembrarAparelho(storageApi.tenantId, visaoDaCopiaAtual);
  if(isCloudMode() && !readFailed.users) semInternetPodar(state.users);
  return falhasDeLeitura;
}
/* Estabelecimento recém-criado: os usuários semeados acima (Administrador /
   Garçom App) nascem sem acesso seguro, e na nuvem o login por PIN de quem não
   foi migrado é barrado de propósito (ver pinSubmit). Como só um admin logado
   migra colaboradores, ninguém entrava nunca. Aqui a sessão do DONO — a única
   que pode chamar create_operator sem ninguém logado — migra os pendentes pela
   Edge Function, o mesmo caminho de "Migrar acesso seguro". Não afrouxa nada:
   o PIN passa a ser validado no servidor e sai do cadastro local. */
async function migratePendingStaffAsOwner(){
  if(!isCloudMode() || !sessionIsOwner || !supabaseClient) return;
  const pending = state.users.filter(u=>!u.migratedAuth && u.pin);
  if(!pending.length) return;
  let changed = false;
  for(const u of pending){
    try{
      const { data: fnData, error } = await supabaseClient.functions.invoke('staff-auth', { body:{ action:'create_operator', staff_id:u.id, name:u.name, role:u.role, pin:u.pin, legacy_migration:true } });
      if(!error && fnData && !fnData.error){ u.migratedAuth = true; delete u.pin; changed = true; }
    }catch(e){}
  }
  if(changed) await save('users');
}
// 08/11: 'products' na nuvem vai por pushProducts (mescla o "active" pausado em outro aparelho).
/* Histórico de estoque (01/12, pedido do dono): antes o blob cantina2:stockMovements subia inteiro a cada venda (pesado
   em Wi-Fi fraco) e o último aparelho a gravar apagava as linhas do outro. Agora sobem só as linhas que o servidor
   ainda não tem (RPC stock_movements_append, que junta sem repetir id). Quem lê o histórico (relatório Entradas e
   Saídas, Histórico de Estoque) busca a versão do servidor antes (atualizarMovimentosDoServidor). */
let movimentosBase = new Set();
function definirBaseDosMovimentos(lista){ movimentosBase = new Set((lista||[]).map(m=>m && m.id).filter(Boolean)); }
async function pushStockMovements(){
  const novos = (state.stockMovements||[]).filter(m=>m && m.id && !movimentosBase.has(m.id));
  if(!novos.length) return;
  const { error } = await supabaseClient.rpc('stock_movements_append', { p_novos: novos });
  if(error) throw error;
  novos.forEach(m=>movimentosBase.add(m.id));
}
// Lê o histórico do servidor e junta as linhas daqui que ainda não subiram (ficam na frente: são as mais novas).
async function atualizarMovimentosDoServidor(){
  if(!isCloudMode()) return false;
  try{
    const r = await storageApi.get(STORE.stockMovements);
    const servidor = r ? JSON.parse(r.value) : [];
    if(!Array.isArray(servidor)) return false;
    const ids = new Set(servidor.map(m=>m && m.id).filter(Boolean));
    const pendentes = (state.stockMovements||[]).filter(m=>m && m.id && !ids.has(m.id) && !movimentosBase.has(m.id));
    state.stockMovements = pendentes.concat(servidor);
    movimentosBase = ids;
    return true;
  }catch(e){ return false; }
}
/* t-esc-editar (14/12/2026): contas a pagar/receber gravadas por conta, como os insumos (BD-10). Regravar a lista
   inteira desfazia a edição feita em outro aparelho ou pelo escritório de contabilidade. save('contas') manda só as
   contas que mudaram desde a última leitura/gravação (contasBase, por id) para contas_apply (migration
   20270107000000), que mescla campo a campo com trava e devolve a lista inteira. */
let contasBase = new Map();
function setContasBase(list){ contasBase = cashMovementsMap(list); }
// Mesma regra do servidor: editada recebe os campos mudados, apagada sai, nova (com tipo) entra no fim.
function aplicarContasLocal(list, d){
  const up = new Map(d.upserts.map(c=>[c.id,c])), del = new Set(d.deletes);
  const out = (list||[]).filter(c=>!(c && del.has(c.id))).map(c=>c && up.has(c.id) ? { ...c, ...up.get(c.id) } : c);
  const have = new Set(out.map(c=>c && c.id));
  return out.concat(d.upserts.filter(c=>!have.has(c.id) && 'tipo' in c));
}
const CONTAS_LOTE = 500;
async function pushContas(){
  const snapshot = JSON.parse(JSON.stringify(state.contas||[]));
  const d = diffPorId(contasBase, snapshot);
  if(!d.upserts.length && !d.deletes.length) return;
  // Em lotes de até 500 (limite de contas_apply): a restauração de um backup muito diferente passa de 500 contas
  // (t-esc-editar 14/12/2026, revisão final). Cada lote que deu certo já vira a base; se um falhar, o resto fica
  // pendente e sobe na próxima gravação.
  let server = null;
  for(let i=0; i<Math.max(d.upserts.length, d.deletes.length); i+=CONTAS_LOTE){
    const { data, error } = await supabaseClient.rpc('contas_apply', { p_upserts:d.upserts.slice(i, i+CONTAS_LOTE), p_delete_ids:d.deletes.slice(i, i+CONTAS_LOTE) });
    if(error) throw error;
    server = Array.isArray(data) ? data : [];
    setContasBase(server);
  }
  // O que mudou neste aparelho enquanto a gravação ia e voltava continua pendente.
  const later = diffPorId(cashMovementsMap(snapshot), state.contas||[]);
  state.contas = aplicarContasLocal(server, later);
}
// Relê o bloco do servidor (Financeiro › Contas), mantendo por cima o que este aparelho mudou e ainda não gravou.
// Devolve true se a lista mudou. Leitura vazia (RLS) ou com gravação no meio não troca nada.
async function contasReler(){
  if(!isCloudMode() || !storageApi) return false;
  try{
    const fila = saveQueues.contas;
    await (fila||Promise.resolve()).catch(()=>{});
    const r = await storageApi.get(STORE.contas);
    if(!r || saveQueues.contas!==fila) return false;
    const servidor = JSON.parse(r.value);
    if(!Array.isArray(servidor)) return false;
    const pend = diffPorId(contasBase, state.contas||[]), antes = JSON.stringify(state.contas||[]);
    setContasBase(servidor);
    state.contas = aplicarContasLocal(servidor, pend);
    return JSON.stringify(state.contas)!==antes;
  }catch(e){ return false; }
}
async function save(key){
  if(!STORE[key]){ toast('Erro interno: conjunto de dados desconhecido.'); return false; }
  // Venda sem internet (revisão final, 08/12): entrada provisória (PIN local) = a sessão que ficou no navegador pode ser
  // de OUTRO operador. Nada sobe com ela: vai para a fila do disco e sobe depois que o login for refeito (FilaEnvio.enviar).
  if(semInternet.provisorio && isCloudMode()){
    if(FilaEnvio.vale(key)){ semInternet.caiu = true; await FilaEnvio.guardar(key); renderFaixaSemInternet(); FilaEnvio.enviar(); return false; }
    saveFailBanner(key); return false;
  }
  const payload = JSON.stringify(state[key]);
  const previous = saveQueues[key] || Promise.resolve(true);
  const operation = previous.catch(()=>false).then(()=> key==='cashMovements' && isCloudMode() ? pushCashMovements() : key==='insumos' && isCloudMode() ? pushInsumos() : key==='sales' && isCloudMode() ? pushSales() : key==='products' && isCloudMode() ? pushProducts() : key==='stockMovements' && isCloudMode() ? pushStockMovements() : key==='contas' && isCloudMode() ? pushContas() : storageApi.set(STORE[key], payload));
  saveQueues[key] = operation;
  // Venda sem internet (PR 1, 08/12): deu certo = a chave sai da fila do disco; falhou por rede = a diferença vai para ela.
  try{ await operation; clearSaveFailBanner(key); FilaEnvio.apagar(key); semInternet.caiu = false; return true; }
  catch(e){
    // Passo 5: sem internet, o que vai para a fila não ganha o aviso "pode não ter sido registrada": a faixa no topo diz.
    if(falhaDeRede(e)){ semInternet.caiu = true; FilaEnvio.guardar(key).then(renderFaixaSemInternet); if(FilaEnvio.vale(key)) return false; }
    if(typeof planoErroDeGravacao==='function' && planoErroDeGravacao(e)) return false; saveFailBanner(key); return false; } // 08/12: TESTE_VENCIDO abre o aviso do teste
}

