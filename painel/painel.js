/* ============ PAINEL DA EQUIPE: MOTOR ============ */
/* 05/12/2026 (pedido do dono): tudo sobre os clientes num lugar só, fora do sistema dos estabelecimentos.
   Tem entrada própria (conta da equipe, contato@commandah.com.br), com sessão separada da do sistema. Quem decide o acesso é o banco: as RPCs conferem equipe_commandah e a
   verificação em duas etapas (aal2). Desde 07/12/2026 (plano dos R$ 7 mil, passo 3) a ficha muda plano, adicionais,
   situação, vencimento e valor combinado (painel_salvar_assinatura, com histórico). */
(function(){
  'use strict';
  const SUPABASE_URL = 'https://ezfoymdesmarpunmixbs.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_m56iV0j3aIHlj_jth44jyw_CIw7CmyG';
  const TURNSTILE_SITE_KEY = '0x4AAAAAAFTbsXihCdq8uC0z'; // o mesmo do sistema: o Supabase Auth exige captcha em entrar e recuperar senha
  const PLANOS = {
    balcao:{ nome:'Balcão', preco:'R$ 149/mês', desc:'Lanchonete, 1 caixa, sem NFC-e' },
    salao:{ nome:'Salão', preco:'R$ 299/mês', desc:'Garçom, cozinha, estoque, financeiro, NFC-e' },
    clube:{ nome:'Clube', preco:'R$ 499/mês', desc:'Salão + fiado com cotas, dependentes e cobrança' },
  };
  // Mesma tabela de public.assinatura_valor (migration 20261229000000): Balcão 149, Salão 299, Clube 499;
  // NFC-e 79 (inclusa no Salão e no Clube), WhatsApp 59 (incluso no Clube), TEF 49, caixa extra 29.
  const PRECO_PLANO = { balcao:14900, padrao:14900, salao:29900, clube:49900 };
  const ADICIONAIS = {
    nfce:{ nome:'NFC-e', preco:7900, inclusoEm:['salao','clube'] },
    whatsapp:{ nome:'WhatsApp', preco:5900, inclusoEm:['clube'] },
    tef:{ nome:'TEF (maquininha)', preco:4900, inclusoEm:[] },
    caixa_extra:{ nome:'Caixa extra', preco:2900, inclusoEm:[] },
  };
  const SITUACOES = [['ativa','Ativa'],['teste','Teste'],['teste_vencido','Teste acabou'],['isento','Isento'],['atrasada','Atrasada'],['suspensa','Suspensa'],['cancelada','Cancelada']];
  function valorTabela(plano, adic){
    if(PRECO_PLANO[plano]==null) return null;
    return PRECO_PLANO[plano] + (adic||[]).reduce((t,k)=>{ const a = ADICIONAIS[k]; return t + (a && !a.inclusoEm.includes(plano==='padrao'?'balcao':plano) ? a.preco : 0); }, 0);
  }
  const reais = c => c==null ? '—' : (c/100).toLocaleString('pt-BR', { style:'currency', currency:'BRL' });
  const planoCompleto = c => nomePlano(c.plano) + ((c.adicionais||[]).length ? ' + ' + c.adicionais.map(k=>(ADICIONAIS[k]||{nome:k}).nome).join(', ') : '');
  const el = document.getElementById('conteudo');
  const abas = document.getElementById('abas');
  let sb = null, clientes = [], convites = [], ordem = { campo:'entrada', sobe:false }, aba = 'clientes';

  const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Data sem hora (vence_em) vira meio-dia local: new Date('2026-12-10') é meia-noite UTC e mostraria o dia anterior no Brasil.
  const data = v => v ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v+'T12:00' : v).toLocaleDateString('pt-BR') : '—';
  const dataHora = v => v ? new Date(v).toLocaleString('pt-BR', { dateStyle:'short', timeStyle:'short' }) : '—';
  const nomePlano = p => (PLANOS[p] && PLANOS[p].nome) || (p==='isento' ? 'Isento' : p==='teste' ? 'Teste' : p || '—');
  const SELO_SITUACAO = { ativa:'ok', isento:'roxo', teste:'aviso', teste_vencido:'erro', atrasada:'aviso', suspensa:'erro', cancelada:'erro' };
  const seloSituacao = s => `<span class="selo ${SELO_SITUACAO[s]||''}">${esc(s==='teste_vencido' ? 'Teste acabou' : s||'sem assinatura')}</span>`;

  function aviso(titulo, texto, link){
    abas.hidden = true;
    el.innerHTML = `<div class="cartao aviso-centro"><h1>${esc(titulo)}</h1><p class="sub">${esc(texto)}</p>${link?`<a class="bt bt-pri bt-link" href="${esc(link.href)}">${esc(link.rotulo)}</a>`:''}</div>`;
  }

  // Implantação: quantos passos o cliente marcou/concluiu. A conferência automática (produtos, vendas...)
  // só existe dentro do sistema do cliente; aqui conta o que ficou gravado.
  function implantacaoTexto(c){
    const pp = c.primeiros_passos || {};
    if(pp.concluidoEm) return { txt:'Concluída', cls:'ok' };
    if(!c.atendimento) return c.plano==='isento'||c.plano==='teste'||!c.plano ? { txt:'Conta anterior', cls:'' } : { txt:'Não começou', cls:'erro' };
    const feitos = Object.values(pp.feitos||{}).filter(Boolean).length;
    return { txt:'Em andamento'+(feitos?` (${feitos} ${feitos===1?'passo feito':'passos feitos'})`:''), cls:'aviso' };
  }

  async function carregarClientes(){
    const { data:d, error } = await sb.rpc('painel_clientes');
    if(error) throw error;
    clientes = d || [];
  }
  async function carregarConvites(){
    const { data:d, error } = await sb.rpc('convites_recentes');
    if(error) throw error;
    convites = d || [];
  }

  const COLUNAS = [
    ['nome','Estabelecimento'], ['plano','Plano'], ['situacao','Situação'], ['vence_em','Vence'], ['entrada','Entrada'],
    ['ultimo_uso','Último uso'], ['vendas_30d','Vendas 30 dias'], ['implantacao','Implantação'],
  ];
  function valorOrdem(c, campo){
    if(campo==='implantacao') return implantacaoTexto(c).txt;
    const v = c[campo];
    if(campo==='vendas_30d') return Number(v)||0;
    return v==null ? '' : String(v).toLowerCase();
  }
  function telaClientes(){
    const lista = clientes.slice().sort((a,b)=>{
      const x = valorOrdem(a, ordem.campo), y = valorOrdem(b, ordem.campo);
      return (x<y?-1:x>y?1:0) * (ordem.sobe?1:-1);
    });
    const ativos = clientes.filter(c=>c.situacao==='ativa').length;
    const teste = clientes.filter(c=>c.situacao==='teste').length;
    const implantando = clientes.filter(c=>{ const k = implantacaoTexto(c).cls; return k==='aviso'||k==='erro'; }).length;
    el.innerHTML = `<h1>Clientes</h1><p class="sub">Todos os estabelecimentos. Clique numa linha para ver a ficha.</p>
      <div class="resumo">
        <div class="cartao"><b>${clientes.length}</b><small>estabelecimentos</small></div>
        <div class="cartao"><b>${ativos}</b><small>assinatura ativa</small></div>
        <div class="cartao"><b>${teste}</b><small>em teste</small></div>
        <div class="cartao"><b>${implantando}</b><small>implantação pendente</small></div>
      </div>
      <div class="cartao tabela-rolagem"><table>
        <thead><tr>${COLUNAS.map(([k,r])=>`<th${k==='vendas_30d'?' class="num"':''} aria-sort="${ordem.campo===k?(ordem.sobe?'ascending':'descending'):'none'}"><button type="button" data-ordem="${k}">${esc(r)}${ordem.campo===k?(ordem.sobe?' ▲':' ▼'):''}</button></th>`).join('')}</tr></thead>
        <tbody>${lista.map(c=>{ const im = implantacaoTexto(c); return `<tr data-tenant="${esc(c.tenant_id)}" tabindex="0">
          <td><b>${esc(c.nome)}</b>${c.responsavel?`<br><small class="vazio">${esc(c.responsavel)}</small>`:''}</td>
          <td>${esc(planoCompleto(c))}</td><td>${seloSituacao(c.situacao)}</td><td>${data(c.vence_em)}</td><td>${data(c.entrada)}</td>
          <td>${dataHora(c.ultimo_uso)}</td><td class="num">${Number(c.vendas_30d)||0}</td><td><span class="selo ${im.cls}">${esc(im.txt)}</span></td></tr>`; }).join('')
          || `<tr><td colspan="8" class="vazio">Nenhum estabelecimento.</td></tr>`}</tbody>
      </table></div>`;
  }

  function telaFicha(tenant){
    const c = clientes.find(x=>x.tenant_id===tenant); if(!c) return telaClientes();
    const im = implantacaoTexto(c), imp = c.implantacao || {}, at = c.atendimento || {};
    const rec = imp.recebe, cli = imp.cliente;
    const sim = v => v ? 'Sim' : 'Não';
    const seus = convites.filter(v=>v.tenant_id===tenant);
    el.innerHTML = `<button type="button" class="voltar" data-voltar>‹ Voltar para Clientes</button>
      <h1>${esc(c.nome)}</h1><p class="sub">${esc(c.tenant_id)} · entrou em ${data(c.entrada)}</p>
      <div class="grade2">
        <div>
          ${cartaoTeste(c)}
          ${cartaoAssinatura(c)}
          <div class="cartao"><h2 class="tit-cartao">Contato</h2>
            <form id="formContato">
              <div class="campo"><label for="ctResp">Responsável</label><input id="ctResp" maxlength="120" value="${esc(c.responsavel||'')}"></div>
              <div class="campo"><label for="ctTel">Telefone</label><input id="ctTel" maxlength="40" inputmode="tel" value="${esc(c.telefone||'')}"></div>
              <div class="campo"><label for="ctObs">Observações</label><textarea id="ctObs" maxlength="2000">${esc(c.obs||'')}</textarea></div>
              <button type="submit" class="bt bt-pri" id="ctSalvar">Salvar contato</button><p class="msg" id="ctMsg" role="status"></p>
            </form></div>
        </div>
        <div>
          <div class="cartao"><h2 class="tit-cartao">Uso</h2>
            <p>Último uso: <b>${dataHora(c.ultimo_uso)}</b><br>Vendas nos últimos 30 dias: <b>${Number(c.vendas_30d)||0}</b></p>
            <p><a class="bt" href="../?escritorio&cliente=${esc(encodeURIComponent(c.tenant_id))}" target="_blank" rel="noopener">Ver como o escritório</a></p></div>
          <div class="cartao"><h2 class="tit-cartao">Implantação <span class="selo ${im.cls}">${esc(im.txt)}</span></h2>
            ${c.atendimento ? `<ul class="passos">
              <li>Atendimento: ${[at.socios&&'sócios', at.mesas&&(at.qtdMesas+' mesas'), at.balcao&&'balcão com ficha'].filter(Boolean).map(esc).join(', ')||'—'}</li>
              <li>Formas de pagamento: ${rec ? (Array.isArray(rec.formas) ? esc(rec.formas.join(', ')) : '—') : 'pulou'}</li>
              <li>Maquininha TEF: ${rec ? sim(rec.tef) : 'pulou'} · Nota fiscal: ${rec ? sim(rec.nfce) : 'pulou'}</li>
              <li>WhatsApp: ${cli ? sim(cli.whatsapp) : 'pulou'} · Cardápio digital: ${cli ? sim(cli.cardapio) : 'pulou'}${cli && cli.cobrancaFiado ? ' · Cobrança do fiado: Sim' : ''}</li>
              <li>Passos marcados como feitos: ${esc(Object.keys((c.primeiros_passos||{}).feitos||{}).join(', ')||'nenhum')}</li>
            </ul>` : '<p class="vazio">Ainda não respondeu o primeiro acesso.</p>'}</div>
          <div class="cartao"><h2 class="tit-cartao">Mudanças na assinatura</h2><div id="asHist"><p class="vazio">Carregando…</p></div></div>
          <div class="cartao"><h2 class="tit-cartao">Convites usados</h2>
            ${seus.length ? `<ul class="passos">${seus.map(v=>`<li>•••• ${esc(v.final)} · ${esc(nomePlano(v.plano))} · usado em ${dataHora(v.usado_em)}</li>`).join('')}</ul>` : '<p class="vazio">Nenhum (conta criada antes dos convites).</p>'}</div>
        </div>
      </div>`;
    document.getElementById('formContato').addEventListener('submit', async ev=>{
      ev.preventDefault();
      const bt = document.getElementById('ctSalvar'), msg = document.getElementById('ctMsg');
      bt.disabled = true; msg.textContent = 'Salvando…';
      const val = id => document.getElementById(id).value;
      const { error } = await sb.rpc('painel_salvar_contato', { p_tenant:tenant, p_responsavel:val('ctResp'), p_telefone:val('ctTel'), p_obs:val('ctObs') });
      bt.disabled = false;
      if(error){ msg.textContent = 'Não foi possível salvar: '+error.message; return; }
      Object.assign(c, { responsavel:val('ctResp').trim()||null, telefone:val('ctTel').trim()||null, obs:val('ctObs').trim()||null });
      msg.textContent = 'Contato salvo.';
    });
    ligarAssinatura(c);
    ligarTeste(c);
    carregarHistorico(tenant);
  }

  /* ---- Assinatura na ficha (07/12/2026): plano, adicionais, situação, vencimento, valor combinado e tolerância.
     O banco confere tudo de novo (painel_salvar_assinatura); aqui só monta o formulário e mostra o valor. */
  /* ---- Teste grátis (08/12/2026): "Teste até DD/MM" e Estender teste (painel_estender_teste). Com data de hoje
     em diante, um teste acabado volta a 'teste'. Só aparece para quem está ou esteve em teste. */
  function cartaoTeste(c){
    if(!['teste','teste_vencido'].includes(c.situacao) && !c.teste_ate) return '';
    return `<div class="cartao"><h2 class="tit-cartao">Teste grátis ${seloSituacao(c.situacao)}</h2>
      <form id="formTeste">
        <p>Teste até <b>${c.teste_ate ? data(c.teste_ate).slice(0,5) : '—'}</b></p>
        <div class="linha2"><div class="campo"><label for="asTesteAte">Nova data do fim do teste</label><input id="asTesteAte" type="date" value="${esc(c.teste_ate||'')}"></div>
        <div class="campo campo-bt"><button type="submit" class="bt bt-pri" id="asTesteBt">Estender teste</button></div></div>
        <p class="msg" id="asTesteMsg" role="status"></p>
      </form></div>`;
  }
  function ligarTeste(c){
    const f = document.getElementById('formTeste'); if(!f) return;
    let salvando = false;
    f.addEventListener('submit', async ev=>{
      ev.preventDefault(); if(salvando) return;
      const d = document.getElementById('asTesteAte').value, msg = document.getElementById('asTesteMsg');
      if(!d){ msg.textContent = 'Escolha a data.'; return; }
      salvando = true; msg.textContent = 'Salvando…';
      const { error } = await sb.rpc('painel_estender_teste', { p_tenant:c.tenant_id, p_teste_ate:d });
      salvando = false;
      if(error){ msg.textContent = 'Não foi possível estender: ' + error.message; return; }
      try{ await carregarClientes(); }catch(e){}
      telaFicha(c.tenant_id);
      const m2 = document.getElementById('asTesteMsg');
      if(m2) m2.textContent = 'Teste estendido até ' + data(d).slice(0,5) + '. O estabelecimento vê a mudança ao recarregar o sistema.';
    });
  }

  function cartaoAssinatura(c){
    const plano = PRECO_PLANO[c.plano]!=null && c.plano!=='padrao' ? c.plano : (c.plano||'salao');
    const antigo = !PLANOS[plano];
    const ab = c.aberta;
    const opcoes = Object.entries(PLANOS).map(([k,p])=>`<label class="plano plano-curto"><input type="radio" name="asPlano" value="${k}"${k===plano?' checked':''}><b>${esc(p.nome)}</b><span class="preco">${esc(reais(PRECO_PLANO[k]))}</span></label>`).join('')
      + (antigo ? `<label class="plano plano-curto"><input type="radio" name="asPlano" value="${esc(plano)}" checked><b>${esc(nomePlano(plano))}</b><small>${plano==='teste' ? 'teste grátis: libera tudo' : 'plano antigo: libera tudo'}</small></label>` : '');
    return `<div class="cartao"><h2 class="tit-cartao">Assinatura ${seloSituacao(c.situacao)}</h2>
      <form id="formAssinatura">
        <fieldset class="grupo"><legend>Plano</legend><div class="planos planos-3">${opcoes}</div></fieldset>
        <fieldset class="grupo"><legend>Adicionais</legend><div class="marcas">${Object.entries(ADICIONAIS).map(([k,a])=>
          `<label class="marca"><input type="checkbox" name="asAdic" value="${k}"${(c.adicionais||[]).includes(k)?' checked':''}> ${esc(a.nome)} <small data-adic-preco="${k}"></small></label>`).join('')}</div></fieldset>
        <div class="linha2">
          <div class="campo"><label for="asSituacao">Situação</label><select id="asSituacao">${SITUACOES.map(([k,r])=>`<option value="${k}"${k===c.situacao?' selected':''}>${esc(r)}</option>`).join('')}</select></div>
          <div class="campo"><label for="asVence">Vencimento</label><input id="asVence" type="date" value="${esc(c.vence_em||'')}"></div>
        </div>
        <div class="linha2">
          <div class="campo"><label for="asValor">Valor combinado (R$)</label><input id="asValor" inputmode="decimal" placeholder="Vazio = tabela" value="${c.valor_centavos!=null ? esc((c.valor_centavos/100).toFixed(2).replace('.',',')) : ''}"></div>
          <div class="campo"><label for="asTol">Dias até suspender</label><input id="asTol" type="number" min="0" max="60" value="${esc(c.tolerancia_dias!=null ? c.tolerancia_dias : 7)}"></div>
        </div>
        <div class="campo"><label for="asObs">Observação da assinatura</label><input id="asObs" maxlength="500" placeholder="Ex.: fundador, preço travado até 12/2027" value="${esc(c.assinatura_obs||'')}"></div>
        <p class="valor-mensal">Mensalidade: <b id="asValorMensal">—</b> <small id="asValorOrigem"></small></p>
        ${ab ? (ab.pix_ate
          ? `<p class="vazio aberta">Mensalidade aberta: ${esc(reais(ab.valor_centavos))}, vence ${data(ab.vence_em)}. O cliente já gerou um Pix que vale até ${dataHora(ab.pix_ate)}: o valor dela só pode mudar depois disso (o Pix antigo ainda pode ser pago).</p>`
          : `<label class="marca aberta"><input type="checkbox" id="asAberta"> Atualizar também a mensalidade já aberta (${esc(reais(ab.valor_centavos))}, vence ${data(ab.vence_em)})${ab.tem_pix ? ' — o Pix vencido sai' : ''}</label>`) : ''}
        <p class="msg aviso-msg" id="asAviso" role="status"></p>
        <button type="submit" class="bt bt-pri" id="asSalvar">Salvar assinatura</button>
        <div id="asConfirma" hidden class="confirma"><p id="asResumo"></p><button type="button" class="bt bt-pri" id="asSim">Confirmar</button> <button type="button" class="bt" id="asNao">Voltar</button></div>
        <p class="msg" id="asMsg" role="status"></p>
      </form></div>`;
  }

  function lerAssinatura(){
    const v = id => document.getElementById(id).value;
    const valorTxt = v('asValor').trim().replace(/\./g,'').replace(',', '.');
    const ab = document.getElementById('asAberta');
    return {
      plano: (document.querySelector('input[name="asPlano"]:checked')||{}).value,
      adicionais: [...document.querySelectorAll('input[name="asAdic"]:checked')].map(x=>x.value),
      situacao: v('asSituacao'), vence: v('asVence') || null,
      valor: valorTxt==='' ? null : Math.round(Number(valorTxt)*100),
      tol: v('asTol')==='' ? 7 : Number(v('asTol')), obs: v('asObs'), aberta: !!(ab && ab.checked),
    };
  }

  function ligarAssinatura(c){
    const f = document.getElementById('formAssinatura'); if(!f) return;
    const atualizar = ()=>{
      const a = lerAssinatura();
      Object.keys(ADICIONAIS).forEach(k=>{
        const inc = ADICIONAIS[k].inclusoEm.includes(a.plano==='padrao'?'balcao':a.plano);
        document.querySelector(`[data-adic-preco="${k}"]`).textContent = inc ? '(incluso no plano)' : '+ ' + reais(ADICIONAIS[k].preco);
      });
      const tab = valorTabela(a.plano, a.adicionais);
      const combinado = a.valor!=null && Number.isFinite(a.valor);
      document.getElementById('asValorMensal').textContent = combinado ? reais(a.valor) : tab==null ? 'sem cobrança' : reais(tab);
      document.getElementById('asValorOrigem').textContent = combinado ? `(combinado; tabela seria ${reais(tab)})` : tab==null ? '(plano antigo)' : '(tabela)';
      const avisos = [];
      if(['ativa','atrasada','suspensa'].includes(a.situacao) && tab!=null && !a.vence) avisos.push('Informe o vencimento: sem ele a mensalidade não é cobrada.');
      if(['isento','cancelada'].includes(a.situacao) && c.aberta) avisos.push('A mensalidade aberta será cancelada.');
      if(a.situacao==='suspensa') avisos.push('Suspensa trava os recursos pagos; caixa e ficha seguem.');
      document.getElementById('asAviso').textContent = avisos.join(' ');
      document.getElementById('asConfirma').hidden = true; document.getElementById('asSalvar').hidden = false;
    };
    f.addEventListener('input', atualizar); f.addEventListener('change', atualizar); atualizar();
    const msg = document.getElementById('asMsg');
    f.addEventListener('submit', ev=>{
      ev.preventDefault();
      const a = lerAssinatura();
      if(a.valor!=null && !(a.valor>=100)){ msg.textContent = 'Valor combinado inválido. Use, por exemplo, 239,00 ou deixe vazio.'; return; }
      const muda = [];
      if(a.plano!==c.plano) muda.push(`plano ${nomePlano(c.plano)} → ${nomePlano(a.plano)}`);
      const ad0 = (c.adicionais||[]).slice().sort().join(','), ad1 = a.adicionais.slice().sort().join(',');
      if(ad0!==ad1) muda.push('adicionais: ' + (a.adicionais.map(k=>ADICIONAIS[k].nome).join(', ')||'nenhum'));
      if(a.situacao!==c.situacao) muda.push(`situação ${c.situacao||'—'} → ${a.situacao}`);
      if((a.vence||'')!==(c.vence_em||'')) muda.push('vencimento ' + (a.vence ? data(a.vence) : 'sem data'));
      if(a.valor!==(c.valor_centavos==null?null:c.valor_centavos)) muda.push('valor ' + (a.valor==null ? 'pela tabela' : reais(a.valor)));
      if(a.tol!==(c.tolerancia_dias!=null ? c.tolerancia_dias : 7)) muda.push(`suspende após ${a.tol} dias`);
      if((a.obs||'').trim()!==(c.assinatura_obs||'')) muda.push('observação: ' + ((a.obs||'').trim()||'apagada'));
      if(a.aberta) muda.push('atualiza a mensalidade aberta');
      document.getElementById('asResumo').textContent = muda.length ? `Confirmar para ${c.nome}: ${muda.join('; ')}.` : 'Nada mudou. Salvar assim mesmo?';
      document.getElementById('asSalvar').hidden = true; document.getElementById('asConfirma').hidden = false; msg.textContent = '';
    });
    document.getElementById('asNao').addEventListener('click', ()=>{ document.getElementById('asConfirma').hidden = true; document.getElementById('asSalvar').hidden = false; });
    let salvando = false;
    document.getElementById('asSim').addEventListener('click', async ()=>{
      if(salvando) return; salvando = true;
      const bt = document.getElementById('asSim'); bt.disabled = true; msg.textContent = 'Salvando…';
      const a = lerAssinatura();
      const { data:r, error } = await sb.rpc('painel_salvar_assinatura', { p_tenant:c.tenant_id, p_plano:a.plano, p_situacao:a.situacao,
        p_adicionais:a.adicionais, p_vence_em:a.vence, p_valor_centavos:a.valor, p_tolerancia_dias:a.tol, p_obs:a.obs, p_atualizar_aberta:a.aberta });
      salvando = false; bt.disabled = false;
      if(error){ msg.textContent = 'Não foi possível salvar: ' + error.message; return; }
      try{ await carregarClientes(); }catch(e){}
      telaFicha(c.tenant_id);
      const m2 = document.getElementById('asMsg');
      if(m2) m2.textContent = 'Assinatura salva. Mensalidade: ' + reais(r && r.valor_mensal) + '.'
        + (r && r.abertas_atualizadas ? ' A mensalidade aberta foi atualizada.' : '') + (r && r.abertas_canceladas ? ' A mensalidade aberta foi cancelada.' : '')
        + (r && r.reabertas ? ' A mensalidade desse vencimento foi reaberta.' : '')
        + (r && r.abertas_com_pix ? ' A mensalidade aberta tem um Pix ainda válido e não mudou: repita depois que ele vencer.' : '')
        + ' O estabelecimento vê a mudança ao recarregar o sistema.';
    });
  }

  function descreverMudanca(h){
    const a = h.antes || {}, d = h.depois || {}, partes = [];
    if(!h.antes){
      partes.push('assinatura criada: ' + nomePlano(d.plano) + ((d.adicionais||[]).length ? ' + ' + d.adicionais.map(k=>(ADICIONAIS[k]||{nome:k}).nome).join(', ') : ''));
      partes.push('situação ' + d.situacao);
      if(d.vence_em) partes.push('vencimento ' + data(d.vence_em));
      if(d.valor_centavos!=null) partes.push('valor ' + reais(d.valor_centavos));
      if(d.obs) partes.push('observação: ' + d.obs);
    } else {
      if(a.plano!==d.plano) partes.push(`plano ${nomePlano(a.plano)} → ${nomePlano(d.plano)}`);
      if(JSON.stringify(a.adicionais||[])!==JSON.stringify(d.adicionais||[])) partes.push('adicionais: ' + ((d.adicionais||[]).map(k=>(ADICIONAIS[k]||{nome:k}).nome).join(', ')||'nenhum'));
      if(a.situacao!==d.situacao) partes.push(`situação ${a.situacao} → ${d.situacao}`);
      if(a.vence_em!==d.vence_em) partes.push('vencimento ' + (d.vence_em ? data(d.vence_em) : 'sem data'));
      if(a.valor_centavos!==d.valor_centavos) partes.push('valor ' + (d.valor_centavos==null ? 'pela tabela' : reais(d.valor_centavos)));
      if(a.tolerancia_dias!==d.tolerancia_dias) partes.push('suspende após ' + d.tolerancia_dias + ' dias');
      if((a.obs||'')!==(d.obs||'')) partes.push('observação: ' + (d.obs||'apagada'));
    }
    if(d.mensalidade_atualizada) partes.push('mensalidade aberta atualizada');
    if(d.mensalidade_cancelada) partes.push('mensalidade aberta cancelada');
    if(d.mensalidade_reaberta) partes.push('mensalidade reaberta');
    return partes.join('; ') || 'sem mudança';
  }
  async function carregarHistorico(tenant){
    const box = document.getElementById('asHist'); if(!box) return;
    const { data:d, error } = await sb.rpc('painel_historico_assinatura', { p_tenant:tenant });
    const alvo = document.getElementById('asHist'); if(!alvo) return;
    if(error){ alvo.innerHTML = `<p class="vazio">Não foi possível carregar (${esc(error.message)}).</p>`; return; }
    alvo.innerHTML = (d && d.length) ? `<ul class="passos">${d.map(h=>`<li><small class="vazio">${dataHora(h.em)}${h.por_email?' · '+esc(h.por_email):''}</small><br>${esc(descreverMudanca(h))}</li>`).join('')}</ul>`
      : '<p class="vazio">Nenhuma mudança pelo painel ainda.</p>';
  }

  function situacaoConvite(v){
    if(v.cancelado_em) return ['cancelado','erro'];
    if(v.usado_em) return ['usado','ok'];
    if(new Date(v.vence_em) < new Date()) return ['vencido','aviso'];
    return ['aberto','roxo'];
  }
  function mensagemConvite(codigo, plano){
    return `Olá! Seu acesso ao Commandah (plano ${nomePlano(plano)}) está pronto.\n1. Abra https://app.commandah.com.br\n2. Preencha e-mail, senha, o código e o nome do estabelecimento e toque em "Criar novo estabelecimento"\n3. Código de convite: ${codigo}\nO código vale 30 dias.`;
  }
  function telaConvites(novo){
    el.innerHTML = `<h1>Convites</h1><p class="sub">Gere o código para o cliente criar o estabelecimento. Vale 30 dias e só pode ser usado uma vez.</p>
      <div class="cartao">
        <form id="formConvite">
          <div class="planos" role="radiogroup" aria-label="Plano">${Object.entries(PLANOS).map(([k,p],i)=>`<label class="plano"><input type="radio" name="plano" value="${k}"${i===1?' checked':''}><b>${esc(p.nome)}</b><span class="preco">${esc(p.preco)}</span><small>${esc(p.desc)}</small></label>`).join('')}</div>
          <div class="campo campo-curto"><label for="cvObs">Nome do cliente</label><input id="cvObs" maxlength="120" placeholder="Ex.: Bar do Zé (João)"></div>
          <button type="submit" class="bt bt-pri" id="cvGerar">Gerar convite</button><p class="msg" id="cvMsg" role="status"></p>
        </form>
        ${novo ? `<hr class="divisor"><p class="sem-margem">Código do convite (aparece só agora):</p>
          <div class="codigo">${esc(novo.codigo)}</div>
          <button type="button" class="bt bt-pri" id="cvCopiar">Copiar mensagem</button> <span class="msg" id="cvCopiado" role="status"></span>` : ''}
      </div>
      <div class="cartao tabela-rolagem"><h2 class="tit-cartao">Convites recentes</h2><table>
        <thead><tr><th>Código</th><th>Plano</th><th>Cliente</th><th>Criado</th><th>Vence</th><th>Situação</th><th>Estabelecimento</th></tr></thead>
        <tbody>${convites.map(v=>{ const [s,cls] = situacaoConvite(v); const t = clientes.find(c=>c.tenant_id===v.tenant_id);
          return `<tr><td>•••• ${esc(v.final)}</td><td>${esc(nomePlano(v.plano))}</td><td>${esc(v.obs||'—')}</td><td>${data(v.criado_em)}</td><td>${data(v.vence_em)}</td><td><span class="selo ${cls}">${s}</span></td><td>${esc(t ? t.nome : (v.tenant_id||'—'))}</td></tr>`; }).join('')
          || '<tr><td colspan="7" class="vazio">Nenhum convite ainda.</td></tr>'}</tbody></table></div>`;
    let gerando = false;
    document.getElementById('formConvite').addEventListener('submit', async ev=>{
      ev.preventDefault();
      if(gerando) return; gerando = true;
      const bt = document.getElementById('cvGerar'), msg = document.getElementById('cvMsg');
      const plano = (document.querySelector('input[name="plano"]:checked')||{}).value;
      bt.disabled = true; msg.textContent = 'Gerando…';
      const { data:codigo, error } = await sb.rpc('convite_gerar', { p_plano:plano, p_obs:document.getElementById('cvObs').value });
      gerando = false; bt.disabled = false;
      if(error){ msg.textContent = 'Não foi possível gerar: '+error.message; return; }
      try{ await carregarConvites(); }catch(e){}
      telaConvites({ codigo, plano });
    });
    const cp = document.getElementById('cvCopiar');
    if(cp) cp.addEventListener('click', async ()=>{
      const txt = mensagemConvite(novo.codigo, novo.plano), ok = document.getElementById('cvCopiado');
      try{ await navigator.clipboard.writeText(txt); ok.textContent = 'Mensagem copiada. Cole no WhatsApp do cliente.'; }
      catch(e){ ok.textContent = 'Não deu para copiar sozinho. Código: '+novo.codigo; }
    });
  }

  function render(){
    abas.querySelectorAll('button').forEach(b=>{ if(b.dataset.aba===aba) b.setAttribute('aria-current','page'); else b.removeAttribute('aria-current'); });
    if(aba==='convites') telaConvites(); else telaClientes();
  }

  el.addEventListener('click', ev=>{
    const o = ev.target.closest('[data-ordem]');
    if(o){ const k = o.dataset.ordem; ordem = { campo:k, sobe: ordem.campo===k ? !ordem.sobe : true }; telaClientes(); return; }
    if(ev.target.closest('[data-voltar]')){ telaClientes(); return; }
    const tr = ev.target.closest('tr[data-tenant]');
    if(tr){ telaFicha(tr.dataset.tenant); window.scrollTo(0,0); }
  });
  el.addEventListener('keydown', ev=>{
    const tr = ev.target.closest && ev.target.closest('tr[data-tenant]');
    if(tr && (ev.key==='Enter' || ev.key===' ')){ ev.preventDefault(); telaFicha(tr.dataset.tenant); }
  });
  abas.addEventListener('click', ev=>{ const b = ev.target.closest('[data-aba]'); if(b){ aba = b.dataset.aba; render(); el.focus({preventScroll:true}); } });

  /* ---- Entrada própria do painel (05/12/2026, pedido do dono: a equipe usa contato@commandah.com.br, não a
     conta do clube). Sessão separada da do sistema (storageKey própria): entrar aqui não troca quem está logado
     no sistema neste navegador. Fluxo: convite/recuperação → definir senha; e-mail e senha; verificação em duas
     etapas (ativar na primeira vez, código nas outras). O banco só libera os dados com aal2. */
  function telaForm(titulo, texto, campos, botao, aoEnviar, extra){
    abas.hidden = true;
    el.innerHTML = `<div class="cartao aviso-centro entrada"><h1>${esc(titulo)}</h1><p class="sub">${texto}</p>${extra||''}
      <form id="formEntrada">${campos}<button type="submit" class="bt bt-pri bt-largo" id="btEntrada">${esc(botao)}</button><p class="msg erro-msg" id="msgEntrada" role="alert"></p></form></div>`;
    const f = document.getElementById('formEntrada'), bt = document.getElementById('btEntrada'), msg = document.getElementById('msgEntrada');
    let indo = false;
    f.addEventListener('submit', async ev=>{
      ev.preventDefault(); if(indo) return; indo = true; bt.disabled = true; msg.textContent = '';
      try{ await aoEnviar(msg); } catch(e){ msg.textContent = e && e.message ? e.message : 'Não deu certo. Tente de novo.'; }
      indo = false; bt.disabled = false;
    });
    const primeiro = f.querySelector('input'); if(primeiro) primeiro.focus();
  }
  const campo = (id, rotulo, tipo, extra)=>`<div class="campo"><label for="${id}">${esc(rotulo)}</label><input id="${id}" type="${tipo}" ${extra||''}></div>`;
  const val = id => document.getElementById(id).value;
  // Captcha (Cloudflare Turnstile): o token vale uma vez; depois de usar, o widget é reiniciado.
  let tsId = null, tsToken = null;
  function captchaHtml(){ return '<div id="tsBox" class="ts-box"></div>'; }
  function montarCaptcha(tentativas){
    tsToken = null; tsId = null;
    if(!window.turnstile){ if((tentativas||0) < 40) setTimeout(()=>montarCaptcha((tentativas||0)+1), 250); return; }
    const box = document.getElementById('tsBox'); if(!box) return;
    tsId = window.turnstile.render(box, { sitekey:TURNSTILE_SITE_KEY, callback:t=>{ tsToken = t; }, 'expired-callback':()=>{ tsToken = null; }, 'error-callback':()=>{ tsToken = null; } });
  }
  function reiniciarCaptcha(){ tsToken = null; try{ if(window.turnstile && tsId!=null) window.turnstile.reset(tsId); }catch(e){} }
  function tokenCaptcha(msg){ if(tsToken) return tsToken; msg.textContent = 'Aguarde a verificação de segurança (o quadro acima) e tente de novo.'; return null; }

  function telaEntrar(){
    telaForm('Entrar no painel', 'Use a conta da equipe Commandah.',
      campo('enEmail','E-mail','email','autocomplete="username" required')+campo('enSenha','Senha','password','autocomplete="current-password" required')+captchaHtml(),
      'Entrar', async msg=>{
        const captchaToken = tokenCaptcha(msg); if(!captchaToken) return;
        const { error } = await sb.auth.signInWithPassword({ email:val('enEmail').trim(), password:val('enSenha'), options:{ captchaToken } });
        reiniciarCaptcha();
        if(error){ msg.textContent = /captcha/i.test(error.message||'') ? 'A verificação de segurança falhou. Aguarde o quadro e tente de novo.' : 'E-mail ou senha incorretos.'; return; }
        seguir();
      });    montarCaptcha();
    const f = document.getElementById('formEntrada');
    f.insertAdjacentHTML('afterend', '<p class="sub link-centro"><button type="button" class="link" id="btLink">Primeiro acesso ou esqueci a senha</button></p>');
    document.getElementById('btLink').addEventListener('click', telaReceberLink);
  }
  function telaReceberLink(){
    telaForm('Receber link para definir a senha', 'Enviamos um link para o e-mail da conta. Abra no mesmo aparelho e defina a senha.',
      campo('rlEmail','E-mail','email','autocomplete="username" required')+captchaHtml(),
      'Enviar link', async msg=>{
        const captchaToken = tokenCaptcha(msg); if(!captchaToken) return;
        const { error } = await sb.auth.resetPasswordForEmail(val('rlEmail').trim(), { redirectTo: location.origin + location.pathname, captchaToken });
        reiniciarCaptcha();
        if(error){ msg.textContent = /rate|limit/i.test(error.message||'') ? 'Muitos pedidos seguidos. Espere alguns minutos e tente de novo.' : 'Não foi possível enviar agora: '+(error.message||'erro'); return; }
        msg.classList.remove('erro-msg');
        msg.textContent = 'Se o e-mail for de uma conta, o link chega em instantes. Confira também o spam.';
      });    montarCaptcha();
  }
  function telaDefinirSenha(){
    telaForm('Defina sua senha', 'Escolha a senha da conta da equipe (pelo menos 10 caracteres).',
      campo('dsSenha','Nova senha','password','autocomplete="new-password" minlength="10" required')+campo('dsSenha2','Repita a senha','password','autocomplete="new-password" minlength="10" required'),
      'Salvar senha', async msg=>{
        if(val('dsSenha').length < 10){ msg.textContent = 'A senha precisa de pelo menos 10 caracteres.'; return; }
        if(val('dsSenha')!==val('dsSenha2')){ msg.textContent = 'As duas senhas não são iguais.'; return; }
        const { error } = await sb.auth.updateUser({ password:val('dsSenha') });
        if(error){ msg.textContent = 'Não foi possível salvar: '+error.message; return; }
        seguir();
      });
  }
  function telaCodigo(fatorId){
    telaForm('Código de verificação', 'Digite o código de 6 números do aplicativo autenticador.',
      campo('cdCodigo','Código','text','inputmode="numeric" autocomplete="one-time-code" maxlength="6" required'),
      'Confirmar', async msg=>{
        const { error } = await sb.auth.mfa.challengeAndVerify({ factorId:fatorId, code:val('cdCodigo').trim() });
        if(error){ msg.textContent = 'Código incorreto. Confira o aplicativo e tente de novo.'; return; }
        seguir();
      });
  }
  async function telaAtivarVerificacao(){
    const { data:lista } = await sb.auth.mfa.listFactors();
    for(const f of ((lista && lista.all)||[]).filter(f=>f.status!=='verified')){ try{ await sb.auth.mfa.unenroll({ factorId:f.id }); }catch(e){} }
    const { data, error } = await sb.auth.mfa.enroll({ factorType:'totp', friendlyName:'Painel '+new Date().toISOString().slice(0,10) });
    if(error) return aviso('Não foi possível ativar a verificação', error.message);
    telaForm('Ative a verificação em duas etapas', 'Obrigatória para o painel. 1. Instale um aplicativo autenticador (Google Authenticator ou parecido). 2. Adicione uma conta lendo o QR abaixo. 3. Digite o código de 6 números.',
      campo('avCodigo','Código do aplicativo','text','inputmode="numeric" autocomplete="one-time-code" maxlength="6" required'),
      'Ativar', async msg=>{
        const { error:e2 } = await sb.auth.mfa.challengeAndVerify({ factorId:data.id, code:val('avCodigo').trim() });
        if(e2){ msg.textContent = 'Código incorreto. Confira o aplicativo e tente de novo.'; return; }
        seguir();
      },
      `<div id="avQr" class="qr"></div><p class="sub">Sem câmera? Digite esta chave no aplicativo: <code>${esc(data.totp.secret)}</code></p>`);
    const qr = document.getElementById('avQr');
    if(window.QRCode) new window.QRCode(qr, { text:data.totp.uri, width:180, height:180, colorDark:'#24123A', colorLight:'#ffffff' });
    else qr.textContent = 'O QR não carregou; use a chave abaixo.';
  }
  async function sair(){ try{ await sb.auth.signOut({ scope:'local' }); }catch(e){} location.replace(location.pathname); }

  async function seguir(){
    const { data:s } = await sb.auth.getSession();
    if(!s || !s.session){ document.getElementById('btSair').hidden = true; return telaEntrar(); }
    document.getElementById('btSair').hidden = false;
    const { data:n } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if(n && n.currentLevel!=='aal2'){
      if(n.nextLevel==='aal2'){
        const { data:lista } = await sb.auth.mfa.listFactors();
        const f = ((lista && lista.totp)||[]).find(x=>x.status==='verified');
        if(f) return telaCodigo(f.id);
      }
      return telaAtivarVerificacao();
    }
    const { data:eq, error } = await sb.rpc('sou_equipe');
    if(error || eq!==true) return aviso('Sem acesso', 'Este painel é só da equipe Commandah. Esta conta não faz parte da equipe.');
    try{ await Promise.all([carregarClientes(), carregarConvites()]); }
    catch(e){ return aviso('Não foi possível carregar os clientes', 'Tente de novo em instantes. ('+(e.message||'erro')+')'); }
    abas.hidden = false;
    render();
  }

  async function iniciar(){
    if(!window.supabase || typeof window.supabase.createClient!=='function') return aviso('Não foi possível carregar', 'Confira a internet e recarregue a página.');
    const tipo = new URLSearchParams(location.hash.slice(1)).get('type'); // antes do supabase-js limpar o endereço
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth:{ storageKey:'commandah-painel-auth', detectSessionInUrl:true, persistSession:true } });
    document.getElementById('btSair').addEventListener('click', sair);
    const { data:s } = await sb.auth.getSession();
    if(s && s.session && (tipo==='invite' || tipo==='recovery')){ history.replaceState(null, '', location.pathname); return telaDefinirSenha(); }
    seguir();
  }
  iniciar();
})();
