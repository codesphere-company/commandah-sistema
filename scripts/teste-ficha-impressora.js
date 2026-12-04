// Teste do modelo da ficha por impressora (04/12): node scripts/teste-ficha-impressora.js
// Carrega impressao/ficha.js num vm com o mínimo que ele usa e confere a montagem da ficha.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');

function carregar(ticketConfig){
  const ctx = {
    state: { settings: { ticketConfig }, impressoras: [], users: [], complementos: [], products: [] },
    currentUser: null,
    NUL_PLACEHOLDER: '\x01',
    h: s => String(s == null ? '' : s),
    jsArg: s => JSON.stringify(s),
    fmt: n => 'R$ ' + Number(n || 0).toFixed(2).replace('.', ','),
    itemQtyLabel: it => it.qty + 'x',
    kitchenItemNote: it => it.obs || '',
    kitchenItemExtras: () => [],
    customizationLines: () => [],
    obsPedidoDe: items => (items.find(i => i.obsPedido) || {}).obsPedido || '',
    opcoesJuntoDoNome: () => null,
    estacaoLabel: x => x,
    origemLabel: x => x,
    stripAccentsForPrint: s => s,
    document: { getElementById: () => null }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets/js/impressao/ficha.js'), 'utf8'), ctx);
  return ctx;
}
const itens = [{ qty: 10, name: 'Espeto', price: 8, obs: 'bem passado', obsPedido: 'levar junto' }, { qty: 1, name: 'X-Bacon', price: 28 }];
const cozinha = { nome: 'Cozinha', ip: '10.0.0.5' }, bar = { nome: 'Bar', ip: '10.0.0.6' };
let ok = 0;
function caso(nome, fn){ fn(); ok++; console.log('ok  ' + nome); }

caso('sem porImpressora, a ficha é a de hoje', () => {
  const c = carregar({});
  const hoje = c.buildTicketText('Maria', '1801', 'Mesa 7', 'cozinha', itens, 42, 48, true);
  assert.strictEqual(c.buildTicketText('Maria', '1801', 'Mesa 7', 'cozinha', itens, 42, 48, true, null, '', cozinha), hoje);
});

caso('tamanho da obs vale só na impressora personalizada', () => {
  const c = carregar({ porImpressora: { '10.0.0.5': { tamanhoObs: 'grande', tamanhoObsPedido: 'alto' } } });
  const obs = cfg => c.buildTicketLines('', '', '', 'cozinha', itens, 1, null, '', cfg).find(l => l.label === '  OBS: ');
  const ped = cfg => c.buildTicketLines('', '', '', 'cozinha', itens, 1, null, '', cfg).find(l => l.label === 'OBS DO PEDIDO: ');
  assert.strictEqual(obs(c.fichaConfigDaImpressora(cozinha)).size, 2);
  assert.strictEqual(obs(c.fichaConfigDaImpressora(bar)).size, 1);
  assert.strictEqual(obs(c.fichaConfigDaImpressora(null)).size, 1);
  assert.strictEqual(ped(c.fichaConfigDaImpressora(cozinha)).tall, true);
  assert.strictEqual(ped(c.fichaConfigDaImpressora(bar)).tall, false);
});

caso('preço na linha: detalhe, total e não mostrar', () => {
  const c = carregar({});
  const vals = precoLinha => c.buildTicketLines('', '', '', 'caixa', itens, 1, null, '', { precoLinha }).map(l => (l.label || '') + (l.value || ''));
  assert.ok(vals('detalhe').includes('10 x R$ 8,00 = R$ 80,00'));
  assert.ok(vals('total').includes('R$ 80,00'));
  assert.ok(!vals('nao').includes('R$ 80,00'));
  assert.ok(vals('nao').includes('TOTAL: R$ 108,00'));
});

caso('linha separando os produtos', () => {
  const c = carregar({});
  const L = sep => c.buildTicketLines('', '', '', 'cozinha', itens, 1, null, '', { separarProdutos: sep });
  const entre = L => { const a = L.findIndex(l => /Espeto/.test(l.value)), b = L.findIndex(l => /X-Bacon/.test(l.value)); return L.slice(a, b).some(l => l.sep); };
  assert.strictEqual(entre(L(true)), true);
  assert.strictEqual(entre(L(false)), false);
});

caso('corte da impressora personalizada', () => {
  const c = carregar({ porImpressora: { '10.0.0.5': { corte: 'bema' } } });
  const t = c.buildTicketText('', '', '', 'cozinha', itens, 1, 48, true, null, '', cozinha);
  assert.ok(c.corteDaImpressora(t, '10.0.0.5', '').endsWith('\x1Bm'));
  assert.ok(!c.corteDaImpressora(t, '10.0.0.6', '').endsWith('\x1Bm'));
});

caso('trocar o corte na aba da impressora zera as linhas antigas', () => {
  const c = carregar({ porImpressora: { '10.0.0.5': { corte: 'bema', corteLinhas: 6 } } });
  c.state.impressoras = [cozinha];
  c.fichaIrAba('10.0.0.5'); c.fichaSet('corte', 'avancar');
  assert.strictEqual(c.fichaAtual().corteLinhas, null);
});

caso('personalizar sem mexer no corte não muda o papel', () => {
  const pad = { corte: 'bema' };
  const antes = carregar(pad), depois = carregar(Object.assign({}, pad, { porImpressora: { '10.0.0.5': { corte: 'bema', tamanhoObs: 'grande' } } }));
  const t = antes.buildTicketText('', '', '', 'cozinha', [{ qty: 1, name: 'PROMO!X', price: 1 }], 1, 48, true);
  assert.strictEqual(depois.corteDaImpressora(t, '10.0.0.5', ''), antes.corteDaImpressora(t, '10.0.0.5', ''));
});

caso('ficha própria no corte do Padrão ignora o corte antigo da impressora', () => {
  const c = carregar({ corte: 'avancar', cortePorImpressora: { '10.0.0.5': { modo: 'bema', linhas: 6 } }, porImpressora: { '10.0.0.5': { corte: 'avancar' } } });
  const t = c.buildTicketText('', '', '', 'cozinha', itens, 1, 48, true);
  assert.strictEqual(c.corteDaImpressora(t, '10.0.0.5', ''), t);
});

console.log(ok + ' casos ok');
