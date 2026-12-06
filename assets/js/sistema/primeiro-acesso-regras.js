/* ============ PRIMEIRO ACESSO: REGRAS ============ */
// Auditoria 11/11, item 1: estabelecimento novo nascia com os locais, estações e impressoras do clube e sem
// guia nenhum. Aqui ficam só as regras (sem DOM e sem `state` no carregamento), testadas no Node por
// scripts/test-primeiro-acesso.js. A tela e o cartão ficam em sistema/primeiro-acesso.js.

// Conta nova = nunca respondeu "Como você atende?" e não tem produto nem venda. O clube e o demo têm
// produtos, então nunca caem aqui. Quem chama confere antes se alguma leitura falhou (lista vazia por
// falha de leitura imitaria conta nova).
function precisaPrimeiroAcesso(st){
  const s = (st && st.settings) || {};
  return !s.atendimento && !((st.products||[]).length) && !((st.sales||[]).length);
}

// Estações que a tela pode criar, na ordem e com a mesma saída da semeadura antiga do clube.
const ESTACOES_DO_PRIMEIRO_ACESSO = [
  { chave:'cozinha', nome:'Cozinha', saida:'ambos' },
  { chave:'bar', nome:'Bar', saida:'imprime' },
  { chave:'churrasqueira', nome:'Churrasqueira', saida:'imprime' },
];

// Converte as escolhas da tela no que gravar. Devolve as listas COMPLETAS (atuais + o que falta), para
// abrir a tela de novo depois de um recarregamento não duplicar "Mesa 1" nem estações.
function montarAtendimento(escolhas, atuais, uidFn){
  const e = escolhas || {};
  const nome = String(e.nome||'').trim();
  if(!nome) return { error:'Informe o nome do estabelecimento.' };
  if(nome.length>60) return { error:'O nome pode ter até 60 letras.' };
  let qtdMesas = 0;
  if(e.mesas){
    const txt = String(e.qtdMesas==null?'':e.qtdMesas).trim();
    qtdMesas = /^\d+$/.test(txt) ? parseInt(txt,10) : NaN;
    if(!(qtdMesas>=1 && qtdMesas<=200)) return { error:'Informe quantas mesas (de 1 a 200).' };
  }
  const preparo = e.preparo || {};
  const preparoLimpo = { cozinha:!!preparo.cozinha, bar:!!preparo.bar, churrasqueira:!!preparo.churrasqueira };
  if(!preparoLimpo.cozinha && !preparoLimpo.bar && !preparoLimpo.churrasqueira) return { error:'Marque pelo menos um lugar onde os pedidos são preparados.' };

  const a = atuais || {};
  const locais = (a.locais||[]).slice();
  if(e.mesas){
    const existentes = new Set(locais.map(l=>String(l.nome||'').trim().toLowerCase()));
    for(let i=1;i<=qtdMesas;i++){
      const n = 'Mesa '+i;
      if(!existentes.has(n.toLowerCase())) locais.push({ id:uidFn(), nome:n });
    }
  }
  const estacoes = (a.estacoes||[]).slice();
  const chaves = new Set(estacoes.map(x=>x.chave));
  ESTACOES_DO_PRIMEIRO_ACESSO.forEach(modelo=>{
    if(preparoLimpo[modelo.chave] && !chaves.has(modelo.chave)) estacoes.push({ id:uidFn(), chave:modelo.chave, nome:modelo.nome, saida:modelo.saida });
  });

  const settings = {
    clubName: nome,
    operationMode: e.socios ? 'clube' : 'bar',
    atendimento: { socios:!!e.socios, mesas:!!e.mesas, qtdMesas: e.mesas?qtdMesas:0, balcao:!!e.balcao, preparo:preparoLimpo, em:e.em },
  };
  if(e.mesas) settings.tableCount = qtdMesas;
  return { settings, locais, estacoes };
}

// Produto novo vai para a primeira estação que existe (conta só com Bar não tem "cozinha").
function estacaoPadraoProduto(estacoes){
  return (estacoes && estacoes.length && estacoes[0].chave) ? estacoes[0].chave : 'nenhuma';
}

// Balcão com ficha marcado: o administrador entra na Ficha. Senão, Comandas (o padrão de hoje).
function telaInicialDoAdmin(settings){
  return (settings && settings.atendimento && settings.atendimento.balcao) ? 'balcao' : 'comandas';
}

/* 05/12/2026 (assistente de implantação): plano do estabelecimento (meu_plano() no banco). Conta antiga,
   isenta, em teste ou sem resposta = 'livre' (sem restrição). */
function planoEfetivo(plano){ return (plano==='balcao'||plano==='salao'||plano==='clube') ? plano : 'livre'; }
// O que cada plano mostra no assistente. Fiado com cota e cobrança automática são do plano Clube.
function opcoesDoPlano(plano){
  const p = planoEfetivo(plano), clube = p==='clube'||p==='livre';
  return { socios:clube, fiado:clube, cobrancaFiado:clube, avisoNfceAdicional:p==='balcao' };
}
const FORMAS_DO_ASSISTENTE = ['dinheiro','credito','debito','pix','vale','fiado'];
// Blocos 2 ("Como recebe") e 3 ("Como fala com o cliente"). Bloco pulado não muda nada.
function montarImplantacao(resp, plano){
  const r = resp || {}, op = opcoesDoPlano(plano), f = r.formas || {};
  let recebe = null, cliente = null, formasDesligadas = [];
  if(!r.pulouRecebe){
    const marcadas = FORMAS_DO_ASSISTENTE.filter(m=>!!f[m] && (m!=='fiado' || op.fiado));
    if(!marcadas.length) return { error:'Marque pelo menos uma forma de pagamento.' };
    // Mesma regra da tela de Formas (FORMAS_AVISO_ULTIMA): só Fiado não basta para vender.
    if(!marcadas.some(m=>m!=='fiado')) return { error:'Marque pelo menos uma forma de pagamento além do Fiado.' };
    formasDesligadas = FORMAS_DO_ASSISTENTE.filter(m=>!marcadas.includes(m));
    recebe = { formas:marcadas, tef:!!r.tef, nfce:!!r.nfce };
  }
  if(!r.pulouCliente) cliente = { whatsapp:!!r.whatsapp, cardapio:!!r.cardapio, cobrancaFiado: op.cobrancaFiado && !!r.cobrancaFiado };
  return { implantacao:{ recebe, cliente, em:r.em }, formasDesligadas };
}

// Os passos do cartão, na ordem aprovada pelo dono. `feito` vem da conferência automática ou da
// marcação manual ("Já fiz") em settings.primeirosPassos.feitos.
function passosPrimeirosPassos(st, extras){
  const s = (st && st.settings) || {};
  const manual = (s.primeirosPassos && s.primeirosPassos.feitos) || {};
  const x = extras || {};
  const preenchido = (v)=> String(v||'').trim()!=='';
  const auto = {
    dados: preenchido(s.clubName) && preenchido(s.address) && preenchido(s.city),
    colaboradores: (st.users||[]).filter(u=>u.active!==false).length>1,
    produtos: (st.products||[]).length>0,
    nfce: x.emissorConfigurado===true,
    impressoras: (st.impressoras||[]).length>0,
    venda: (st.sales||[]).some(v=>v.status==='closed' && !v.canceled),
    tef: x.tefConfigurado===true,
    whatsapp: x.whatsappConectado===true,
    socios: (st.members||[]).length>0,
  };
  const P = {
    dados:{ id:'dados', titulo:'Dados do estabelecimento', detalhe:'nome, logo, endereço' },
    colaboradores:{ id:'colaboradores', titulo:'Colaboradores', detalhe:'caixa, garçom, cozinha, com PIN' },
    produtos:{ id:'produtos', titulo:'Produtos', detalhe:'cadastre ou importe a planilha' },
    nfce:{ id:'nfce', titulo:'Nota fiscal', detalhe:'token da Brasil NFe e série' },
    impressoras:{ id:'impressoras', titulo:'Impressoras', detalhe:'instalar o agente e parear' },
    tef:{ id:'tef', titulo:'Maquininha TEF', detalhe:'cadastrar a maquininha integrada' },
    whatsapp:{ id:'whatsapp', titulo:'Conectar o WhatsApp', detalhe:'ler o QR com o celular da casa' },
    cardapio:{ id:'cardapio', titulo:'Cardápio digital', detalhe:'imprimir o QR das mesas' },
    socios:{ id:'socios', titulo:'Sócios e cotas', detalhe:'cadastrar ou importar a planilha' },
    venda:{ id:'venda', titulo:'Primeira venda de teste', detalhe:'abra uma comanda, lance e feche' },
  };
  // 05/12/2026: conta que passou pelo assistente vê só os passos do plano e das respostas;
  // conta que passou pela tela antiga continua com os seis de sempre.
  const imp = s.implantacao;
  let ids;
  if(!imp) ids = ['dados','colaboradores','produtos','nfce','impressoras','venda'];
  else {
    const rec = imp.recebe || {}, cli = imp.cliente || {}, op = opcoesDoPlano(st.plano);
    ids = ['dados','colaboradores','produtos','impressoras'];
    if(rec.tef) ids.push('tef');
    if(rec.nfce) ids.push('nfce');
    if(cli.whatsapp) ids.push('whatsapp');
    if(cli.cardapio) ids.push('cardapio');
    if(op.socios && s.atendimento && s.atendimento.socios) ids.push('socios');
    ids.push('venda');
  }
  return ids.map(id=>({ ...P[id], feito: !!(auto[id] || manual[id]) }));
}
