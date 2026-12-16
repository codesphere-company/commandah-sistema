/* ============ CONFIG ============ */
// Dinheiro e datas (codigo-limpo, passo C): os mesmos cálculos que antes estavam escritos à mão
// em cada arquivo. TOLERANCIA_CENTAVO: abaixo disso o valor é sobra de arredondamento, não dinheiro.
const TOLERANCIA_CENTAVO = 0.009;
function arredondaCentavos(v){ return Math.round(v*100)/100; }
function dataHoraBR(d){ return new Date(d).toLocaleString('pt-BR'); }
const STORE = {
  users:'cantina2:users', insumos:'cantina2:insumos', products:'cantina2:products',
  members:'cantina2:members', sales:'cantina2:sales', orders:'cantina2:orders',
  requests:'cantina2:requests', scheduled:'cantina2:scheduled', cashSession:'cantina2:cashSession', cashHistory:'cantina2:cashHistory', cashMovements:'cantina2:cashMovements',
  categorias:'cantina2:categorias', complementos:'cantina2:complementos', observacoes:'cantina2:observacoes',
  perguntas:'cantina2:perguntas',
  fornecedores:'cantina2:fornecedores', paymentMethods:'cantina2:paymentMethods', maquininhas:'cantina2:maquininhas', cardBrands:'cantina2:cardBrands', contaCategorias:'cantina2:contaCategorias', contasBancarias:'cantina2:contasBancarias' /* 03/12: de onde sai o pagamento (Itaú, Sicoob, Cofre) */,
  contas:'cantina2:contas', settings:'cantina2:settings', logs:'cantina2:logs', coupons:'cantina2:coupons', orderCounter:'cantina2:orderCounter',
  stockMovements:'cantina2:stockMovements', eventQueue:'cantina2:eventQueue', locais:'cantina2:locais', quemLevou:'cantina2:quemLevou', impressoras:'cantina2:impressoras', estacoes:'cantina2:estacoes', origens:'cantina2:origens'
};
const ICN = {
  // UX-10: ícones de traço novos (pagamento e itens do menu que repetiam desenho)
  // 25/11 (central de configurações): escudo para Privacidade (LGPD), que repetia a chave de Alterar Minha Senha,
  // lupa da busca e seta das linhas da central.
  shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v5.5c0 4.3 2.9 7.9 7 9.5 4.1-1.6 7-5.2 7-9.5V6z"/><path d="m9.5 12 1.8 1.8 3.4-3.6"/></svg>',
  search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
  chevRight:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  chevLeft:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 6-6 6 6 6"/></svg>',
  alert:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/></svg>',
  cash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5h.01M17.5 14.5h.01"/></svg>',
  pix:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l9 9-9 9-9-9z"/><path d="M8.5 12h7"/></svg>',
  meal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v6a2 2 0 0 0 4 0V3M8 11v10"/><path d="M17 21V3c-2 1-3 3.5-3 7h3"/></svg>',
  dots:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/></svg>',
  station:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h16v4a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z"/><path d="M2 10h2M20 10h2M9 6.5c0-1.2 1.2-1.2 1.2-2.5M13.8 6.5c0-1.2 1.2-1.2 1.2-2.5"/></svg>',
  route:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7"/></svg>',
  handoff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 11h5m-2-2 2 2-2 2"/></svg>',
  history:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4"/><path d="M12 8v4l3 2"/></svg>',
  listCheck:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/></svg>',
  cashbox:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="10" width="18" height="10" rx="2"/><path d="M7 10V6h10v4"/><path d="M10 15h4"/></svg>',
  medal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="15" r="5"/><path d="M8.5 11.5 6 3h4l2 5 2-5h4l-2.5 8.5"/></svg>',
  fileIn:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 11v6m-3-3 3 3 3-3"/></svg>',
  percent:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/></svg>',
  folder:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  pie:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v9h9"/><path d="M21 12a9 9 0 1 1-9-9"/></svg>',
  layers:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 8l10 5 10-5z"/><path d="M2 13l10 5 10-5"/></svg>',
  menuBook:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1-2-2z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>',
  sliders:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
  star:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3l-5.5 2.9 1-6.2L3 9.6l6.2-.9z"/></svg>',
  inbox:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 13h5l1 3h6l1-3h5"/><path d="M5 5h14l2 8v6H3v-6z"/></svg>',
  map:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
  bot:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9 16h6"/></svg>',
  globe:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  plug:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0z"/><path d="M12 16v5"/></svg>',
  stamp:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6l-1 7h4a2 2 0 0 1 2 2v3H4v-3a2 2 0 0 1 2-2h4z"/><path d="M5 20h14"/></svg>',
  lock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  table:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 9h6M9 13h6M9 17h3"/></svg>',
  cart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l1 6a7 7 0 0 1-14 0z"/><path d="M12 13v6M9 21h6"/></svg>',
  calendar:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/></svg>',
  phone:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/></svg>',
  users:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8.5" cy="8" r="3"/><path d="M2.5 20c.6-3.4 2.9-5.3 6-5.3s5.4 1.9 6 5.3"/><circle cx="17" cy="8" r="2.5"/><path d="M15.7 14.5c1.9.3 3.5 1.9 4 4.8"/></svg>',
  chat:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H8l-4 4z"/></svg>',
  chef:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10l8-6 8 6v10"/><path d="M9 20v-6h6v6"/></svg>',
  queue:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 6h14M5 12h14M5 18h9"/></svg>',
  delivery:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="11" height="9" rx="1.5"/><path d="M13.5 10.5H17l3.5 3v2.5H13.5z"/><circle cx="6.5" cy="18" r="1.7"/><circle cx="17" cy="18" r="1.7"/></svg>',
  clock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  user:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.4"/><path d="M4.5 20c.9-4.3 3.6-6.6 7.5-6.6s6.6 2.3 7.5 6.6"/></svg>',
  send:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l16-7-6.5 16-2.7-6.8L4 12z"/></svg>',
  save:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v6h7V4M8 20v-6h8v6"/></svg>',
  menu:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  printer:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 8V3h10v5"/><rect x="4" y="8" width="16" height="8" rx="1.5"/><path d="M7 14h10v7H7z"/></svg>',
  plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
  burger:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 10h17M3.5 14h17"/><path d="M4.5 10a7.5 5 0 0 1 15 0"/><path d="M4 14.3c.5 3 3.6 5.2 8 5.2s7.5-2.2 8-5.2"/></svg>',
  tag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11.5 3.5H5a1.5 1.5 0 0 0-1.5 1.5v6.5L13 21l8-8L11.5 3.5z"/><circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none"/></svg>',
  doc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h7M9 16h7"/></svg>',
  resize:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15v5h5M20 9V4h-5M20 4L13 11M4 20l7-7"/></svg>',
  question:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.2 9.5a2.8 2.8 0 1 1 4 2.5c-1 .6-1.2 1-1.2 2"/><circle cx="12" cy="16.7" r=".2" fill="currentColor"/></svg>',
  box:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5L12 3l8.5 4.5L12 12z"/><path d="M3.5 7.5V16l8.5 4.5V12M20.5 7.5V16L12 20.5"/></svg>',
  editlist:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h11M4 12h7M4 18h7"/><path d="M16 17l5-5-3-3-5 5v3z"/></svg>',
  heart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7.5-4.6-9.5-9A5 5 0 0 1 12 6.5 5 5 0 0 1 21.5 11c-2 4.4-9.5 9-9.5 9z"/></svg>',
  ticket:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1.5a1.7 1.7 0 0 0 0 3V15a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1.5a1.7 1.7 0 0 0 0-3z"/><path d="M9 7v10" stroke-dasharray="2 2.4"/></svg>',
  megaphone:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10v4h3l6 4V6L6 10z"/><path d="M14 9a3.2 3.2 0 0 1 0 6M18 6a7 7 0 0 1 0 12"/></svg>',
  card:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 9.5h18M6 14h5"/></svg>',
  truck:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="11" height="9" rx="1.5"/><path d="M13.5 10.5H17l3.5 3v2.5H13.5z"/><circle cx="6.5" cy="18" r="1.7"/><circle cx="17" cy="18" r="1.7"/></svg>',
  arrowUpBox:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 16V8M8.5 11.5L12 8l3.5 3.5"/></svg>',
  arrowDownBox:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 8v8M8.5 12.5L12 16l3.5-3.5"/></svg>',
  idcard:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="8.5" cy="12" r="2.3"/><path d="M5.5 16.3c.5-1.7 1.6-2.6 3-2.6s2.5.9 3 2.6"/><path d="M14.5 9.5h4M14.5 13h4M14.5 16h2.5"/></svg>',
  link:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 15l6-6"/><path d="M11 6.5l1-1a4 4 0 0 1 5.5 5.5l-1.5 1.5"/><path d="M13 17.5l-1 1a4 4 0 0 1-5.5-5.5l1.5-1.5"/></svg>',
  trophy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4h8v6a4 4 0 0 1-8 0z"/><path d="M8 5H5a3 3 0 0 0 3 5M16 5h3a3 3 0 0 1-3 5"/><path d="M12 14v3M9 21h6M10 17h4v4h-4z"/></svg>',
  chart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  receipt:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-2.5-1.5L13 21l-2.5-1.5L8 21l-2-1.5z"/><path d="M9 8h6M9 12h6"/></svg>',
  swap:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>',
  gear:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M4.2 6.2l1.4 1.4M18.4 16.4l1.4 1.4M3 12h2M19 12h2M4.2 17.8l1.4-1.4M18.4 7.6l1.4-1.4"/></svg>',
  hash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3L7 21M17 3l-2 18M4 8.5h17M3 15.5h17"/></svg>',
  briefcase:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7.5" width="18" height="12" rx="2"/><path d="M8.5 7.5V5.5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/></svg>',
  key:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4.2"/><path d="M11 12l9-9M17 6l2.5 2.5M14 9l2 2"/></svg>',
  scroll:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h11v14a2.5 2.5 0 0 1-2.5 2.5H8.5A2.5 2.5 0 0 1 6 18z"/><path d="M17 4a2.5 2.5 0 0 1 2.5 2.5V9H17M9 9h5M9 13h5"/></svg>',
  headset:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13a8 8 0 0 1 16 0"/><rect x="3" y="13" width="4" height="6" rx="1.5"/><rect x="17" y="13" width="4" height="6" rx="1.5"/><path d="M20 19v1a3 3 0 0 1-3 3h-3"/></svg>',
  pulse:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12h4l2-6 4 12 2-9 1.5 3h5.5"/></svg>',
  monitor:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8 20h8M12 16.5V20"/></svg>',
  mapPin:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="9" r="2.3"/></svg>',
  trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7M18.5 7l-.8 12a2 2 0 0 1-2 1.9H8.3a2 2 0 0 1-2-1.9L5.5 7"/><path d="M10 11v6M14 11v6"/></svg>',
  scale:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M7 21h10"/><path d="M4 7h6M14 7h6"/><path d="M4 7l-2.5 5.5a3 3 0 0 0 5 0z"/><path d="M20 7l-2.5 5.5a3 3 0 0 0 5 0z"/></svg>',
  grid:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.3"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.3"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.3"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.3"/></svg>',
  // 25/11 (padrão, lote 1): ícones que a interface desenhava com símbolos de texto (× − ✎ ↻ ✓). Mesmo traço 1,8.
  x:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  minus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/></svg>',
  pencil:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>',
  refresh:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20v-4h-4"/></svg>',
  check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  download:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>',
  copy:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  chevronDown:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  // 01/12 (marca nova): comanda digital no lugar do "C com ponto", que era a mesma construção da logo do Consumer.
  // ring = fundo do símbolo (uva), dot = selo de confirmado (lima); mesma assinatura de antes.
  brandmark:(ring='var(--c-mark)',dot='var(--c-mark-lima)',size=16)=>`<svg width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="${ring}"/><path d="M15 10h18v26l-3-2-3 2-3-2-3 2-3-2-3 2z" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M19.5 17h9M19.5 22.5h9M19.5 28h4" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><circle cx="33" cy="33" r="7" fill="${dot}"/><path d="M29.8 33.2l2.2 2.2 4-4.4" fill="none" stroke="var(--c-mark-tinta)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};
// PROD-02 (decisão do dono, auditoria 07/10): módulos que só gravam configuração e não fazem
// nada ficam fora do menu, para ninguém achar que nota fiscal, Pix ou SMS estão funcionando.
// O código continua; para voltar um módulo, tire o nome daqui.
const HIDDEN_MODULES = new Set(['Emissão Fiscal']); // a NFC-e de verdade fica em Financeiro › Fiscal › NFC-e
// Decisão do dono (31/10): em vez de esconder, esses módulos aparecem no menu com o selo
// "Em construção" e, no clique, só avisam (não abrem a tela que finge funcionar). A Fidelidade
// voltou normal: funciona (cupons.js). Para liberar um módulo quando ficar pronto, tire o nome daqui.
const MODULOS_EM_CONSTRUCAO = new Set(['Connect','SMS','Disparador Inteligente','Pix Online','Bina','Mapas','Balança','Meu Delivery']);
// 12/11 (decisão do dono): em vez de "Em construção", os recursos aparecem como do plano Pro, com "em breve"
// porque ainda não funcionam (quem pagar não pode achar que já usa). Minha Assinatura é a cobrança, não um recurso Pro.
function seloEmBreve(label){ return label==='Minha Assinatura' ? 'Em breve' : 'Pro · em breve'; }
function avisoEmConstrucao(label){ toast(label==='Minha Assinatura' ? label+' chega em breve.' : label+' faz parte do plano Pro e chega em breve.'); }
const RIBBON_TABS = [
  { id:'principal', label:'Principal', groups:[
      // 08/12/2026 (implantação em tela cheia): primeiro item do menu até a implantação terminar.
      { label:'Implantação', items:[ {label:'Implantação', icon:ICN.check, perm:'config-sistema', soAdmin:true, soImplantacao:true, action:'abrirImplantacao'} ] },
      { label:'Caixa', items:[ {label:'Abrir/Fechar', icon:ICN.lock, view:'caixa'}, {label:'Cofre', icon:ICN.lock, view:'cofre', soAdmin:true, soModoCaixa:true /* cofre (16/11): só com o caixa por operador ligado */, foraDoMenu:true /* caixa-lista (27/11): entra pelo fim da lista do Caixa */} ] },
          // 08/12 (pedido do dono): "Ajustes do Caixa" saiu do menu lateral; fica só em Configurações › Configurações do Sistema › Caixa.
      { label:'Pedidos', items:[
          // 16/12 (dono): "quero que a mesa seja separada da comanda igual à ficha": Mesas tem tela própria (vendas/mesas.js),
          // com a mesma permissão das comandas; a lista de Comandas não mostra as comandas de mesa.
          {label:'Mesas', icon:ICN.table, view:'mesas', perm:'comandas'},
          {label:'Comandas', icon:ICN.receipt, view:'comandas'},
          {label:'Caixa/PDV', icon:ICN.cart, view:'balcao'},
          {label:'Monitor de Cozinha', icon:ICN.chef, view:'cozinha'}
          // 08/12 (pedido do dono): "Produtos em falta" saiu do menu lateral e mora em Produtos (e no Monitor de Cozinha).
      ]},
      { label:'Clientes', items:[ {label:'Clientes', icon:ICN.users, view:'associados'} ] },
      // 25/11 (WhatsApp etapa 2): conversas do número da lanchonete (operacao/whatsapp.js). Some para quem não tem a permissão.
      { label:'Atendimento', items:[ {label:'WhatsApp', icon:ICN.bot, view:'whatsapp', perm:'whatsapp', escondeSemPerm:true} ] }
  ]},
  // 30/11 noite (dono: "o menu dos produtos difere dos demais"): Produtos também abre a central, como Relatórios,
  // Financeiro e Configurações. desc: uma linha do que cada item faz.
  { id:'produtos', label:'Produtos', central:true, busca:'Buscar em produtos', vazio:'Nada em produtos', groups:[
      { label:'Produtos', items:[ {label:'Produtos', desc:'Cadastro dos produtos, preços, tamanhos e código de barras.', icon:ICN.burger, view:'produtos'},
          {label:'Alterar em Lote', desc:'Mudar preço e dados de vários produtos de uma vez.', icon:ICN.editlist, perm:'produtos', action:'openBulkPriceModal'} /* 05/12: muda preço, não estoque */,
          // 08/11: caixa e cozinha pausam o produto que acabou sem abrir o cadastro. 08/12 (dono): mora aqui, para todos os estabelecimentos.
          {label:'Produtos em falta', desc:'Pausar o produto que acabou e voltar a vender quando chegar.', icon:ICN.box, perm:'pausar-produto', action:'abrirProdutosEmFalta'} ] },
      { label:'Organização de Produtos', items:[
          {label:'Grupos de opções', desc:'Perguntas da venda: sabor, ponto da carne, adicionais.', icon:ICN.plus, perm:'complementos', action:'openOptionGroupsView'}, {label:'Observações', desc:'Observações rápidas que o garçom marca no item.', icon:ICN.doc, view:'observacoes'},
          {label:'Categorias', desc:'Categorias que organizam o cardápio.', icon:ICN.tag, view:'categorias'}, {label:'Grades de tamanho', desc:'Tamanhos usados pelos produtos (lata, 600 ml, 2 L...).', icon:ICN.resize, perm:'complementos', action:'openGradesView'}
      ]},
      // 05/12 (reorganização do menu): estoque e compras num grupo só. Notas de compra fica só aqui (saiu do Financeiro).
      { label:'Estoque e Compras', items:[ {label:'Estoque dos produtos', desc:'Quanto tem de cada produto e de cada tamanho; contagem por categoria.', icon:ICN.layers, perm:'insumos', view:'contagem'} /* t-estoque (30/11) */,
          {label:'Insumos', desc:'Ingredientes e porções usados nas fichas técnicas.', icon:ICN.box, view:'insumos'},
          /* 07/12 (lote 4, visual A): saiu 'Alterar com NFe', que abria a mesma tela de Notas de compra (Importar XML fica lá). */
          // t-notas (27/11): Notas de compra. 05/12: só aqui; aparece para quem tem insumos OU contas (perms).
          {label:'Notas de compra', desc:'Notas dos fornecedores e compras sem nota: conferir, lançar a conta e o estoque.', icon:ICN.receipt, view:'notascompra', perm:'insumos', permOu:'contas', escondeSemPerm:true},
          {label:'Fornecedores', desc:'Cadastro de quem vende para a casa.', icon:ICN.truck, view:'fornecedores'} ] }
  ]},
  // 27/11 (pedido do dono: "marketing e financeiro precisa acompanhar o menu dos relatorios no design"): Marketing e
  // Financeiro também abrem a central (sistema/central-config.js), com grupos, descrição e busca, em vez da faixa.
  { id:'marketing', label:'Marketing', central:true, busca:'Buscar no marketing', vazio:'Nada no marketing', groups:[
      { label:'Benefícios', items:[ {label:'Promoções e cupons', desc:'Promoções, fidelidade (pontos dos clientes) e cupons de desconto, em abas.', icon:ICN.percent, perm:'cupons', action:"openMarketingView", actionArg:'promocoes'} ] }, /* 07/12 (lote 4, visual A): eram 3 itens para a mesma tela */
      { label:'Divulgação', items:[ {label:'SMS', desc:'Mensagens de texto para os clientes, na hora ou agendadas.', icon:ICN.chat, perm:'cupons', action:'openSmsWindow'} ] },
      { label:'Relacionamento', items:[ {label:'Disparador Inteligente', desc:'Campanhas automáticas para os clientes.', icon:ICN.megaphone, perm:'cupons', action:'toggleMarketingRibbonMenu', actionArg:'disparador'} ] }
  ]},
  // 05/12 (dono aprovou a reorganização): tudo de receber junto em Recebimentos (formas, maquininhas, TEF, Pix,
  // cobranças e conferência, antes em 3 lugares) e um grupo Fiscal (NFC-e, cupons e contador, antes em Configurações e Relatórios).
  { id:'financeiro', label:'Financeiro', central:true, busca:'Buscar no financeiro', vazio:'Nada no financeiro', groups:[
      { label:'Recebimentos', items:[ {label:'Formas de Pagamento', desc:'Dinheiro, cartões, Pix e as outras formas aceitas.', icon:ICN.card, view:'pagamentos'}, {label:'Pix Online', desc:'Receber Pix com QR na hora da venda.', icon:ICN.pix, perm:'config-sistema', action:'openPixOnlineConfig'}, {label:'Cobranças', desc:'Pix, link e maquininha integrados, e o que precisa conferir.', icon:ICN.listCheck, perm:'conferir-pagamentos', soAdmin:true, view:'cobrancas', escondeSemPerm:true, soComRecebimentos:true /* t-rec (03/12): só com recebimento cadastrado */}, {label:'Conferência de pagamentos', desc:'Vendas em que o servidor achou diferença no pagamento.', icon:ICN.listCheck, perm:'conferir-pagamentos', soAdmin:true, view:'conferencia'} ] },
      { label:'Contas a Pagar / Receber', items:[ {label:'Contas a Pagar', desc:'Boletos e despesas, com vencimento e baixa.', icon:ICN.arrowUpBox, perm:'contas', action:'openFinancialView', actionArg:'pagar'}, {label:'Contas a Receber', desc:'Valores que a casa tem para receber.', icon:ICN.arrowDownBox, perm:'contas', action:'openFinancialView', actionArg:'receber'} ] },
      { label:'Organização de Contas', items:[ {label:'Categoria de Contas', desc:'Grupos das contas a pagar e a receber.', icon:ICN.folder, view:'contascategorias'}, {label:'Contas Bancárias', desc:'Itaú, Sicoob, Cofre: de onde sai o pagamento das contas e notas.', icon:ICN.card, perm:'contascategorias', view:'contasbancarias'} /* 03/12 */ ] },
      { label:'Fiado', items:[ {label:'Conta Corrente (Fiado)', desc:'O que cada cliente deve e o que já pagou.', icon:ICN.idcard, perm:'receber-fiado', action:'openFinancialView', actionArg:'fiado'} ] },
      { label:'Fiscal', items:[ {label:'NFC-e (nota fiscal)', icon:ICN.receipt, perm:'config-sistema', action:'openNfceSettings', desc:'Emissor, série e ambiente da nota fiscal.'}, {label:'Cupons Fiscais', desc:'Notas fiscais emitidas e o pacote com os XMLs para o contador.', icon:ICN.doc, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Cupons Fiscais'}, {label:'Exportar para o Contador', desc:'Planilha do período com vendas, fiado e caixa.', icon:ICN.receipt, perm:'relatorios-gerencia', action:'openAccountantExport'} ] }
  ]},
  // 25/11 (padrão, lote 3): a área abre a central (sistema/central-config.js), como Configurações; a faixa de 20
  // atalhos caía no modo compacto (4 linhas, 175 px). desc: uma linha do que cada relatório mostra.
  { id:'relatorios', label:'Relatórios', central:true, busca:'Buscar relatório', vazio:'Nenhum relatório', groups:[
      { label:'Vendas', items:[ {label:'Relatório de Vendas', desc:'Vendas e itens por período, forma de pagamento e cliente.', icon:ICN.listCheck, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Relatório de Vendas'}, {label:'Vendas dos Garçons', desc:'Quanto cada pessoa lançou, item por item, no período.', icon:ICN.medal, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Vendas dos Garçons'}, {label:'Mais Vendidos', desc:'Produtos que mais saíram no período, por categoria.', icon:ICN.trophy, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Mais Vendidos'}, {label:'Histórico de Pedidos', desc:'Todos os pedidos, com colunas à escolha; reimprime o comprovante.', icon:ICN.history, perm:'relatorios', action:'openReportView', actionArg:'Histórico de Pedidos'}, {label:'Vendas com divergência', desc:'Vendas em que o banco achou preço ou item diferente do cadastro.', icon:ICN.listCheck, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Vendas com divergência'}, {label:'Histórico de Itens Vendidos', desc:'Cada item vendido, com filtro por produto, cliente e categoria.', icon:ICN.listCheck, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Histórico de Itens Vendidos'}, {label:'Ranking de Atendimentos', desc:'Pedidos e valor atendidos por pessoa, do maior para o menor.', icon:ICN.medal, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Ranking de Atendimentos'}, {label:'Meu Negócio', desc:'Visão geral do faturamento e das vendas.', icon:ICN.chart, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Meu Negócio'}, {label:'Resumo do Dia', desc:'Vendas, formas de pagamento e cancelamentos de um dia.', icon:ICN.calendar, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Resumo do Dia'} ] },
      { label:'Caixa', items:[ {label:'Relatório dos Caixas', desc:'Cada caixa e o geral de todos: vendas, fiado recebido, sangrias e pagamentos, com cada transação.', icon:ICN.cashbox, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Relatório dos Caixas'}, {label:'Histórico do Caixa', desc:'Aberturas e fechamentos do caixa, com os valores de cada um.', icon:ICN.cashbox, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Histórico do Caixa'} ] },
      { label:'Auditoria', items:[ {label:'Movimentações por Usuário', desc:'O que cada pessoa fez no sistema, com data e hora.', icon:ICN.history, perm:'logs', action:'openReportView', actionArg:'Movimentações por Usuário'}, {label:'Logs', icon:ICN.scroll, perm:'logs', action:'openLogsView', actionArg:'Logs', desc:'Quem fez o quê, e quando.'} /* 05/12: saiu de Configurações */ ] },
      { label:'Fiado', items:[ {label:'Conta do Cliente', desc:'Quem deve no fiado, quanto e desde quando.', icon:ICN.idcard, perm:'receber-fiado' /* 02/12 (dono): o caixa também vê */, action:'openReportView', actionArg:'Conta do Cliente'} ] },
      { label:'Financeiro', items:[ {label:'Recebimentos (Pedidos e Fiado)', desc:'O que entrou de fato: pedidos pagos e fiado recebido.', icon:ICN.cash, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Recebimentos (Pedidos e Fiado)'}, {label:'Resumo Financeiro', desc:'O recebido no período, mês a mês ou no ano.', icon:ICN.pie, perm:'relatorios-gerencia', action:'openReportView', actionArg:'Resumo Financeiro'}, {label:'DRE Simplificado', desc:'Receita, custo dos produtos, despesas e resultado, mês a mês.', icon:ICN.receipt, perm:'relatorios-gerencia', action:'openReportView', actionArg:'DRE Simplificado'} ] },
      { label:'Estoque', items:[ {label:'Entradas e Saídas', desc:'Movimentações de estoque por período, operação e insumo.', icon:ICN.swap, perm:'relatorios', action:'openReportView', actionArg:'Entradas e Saídas'}, {label:'Estoque do Período', desc:'Saldo no começo e no fim, entradas e saídas de cada item; saldo de hoje ou de um dia passado. Exporta Excel.', icon:ICN.layers, perm:'relatorios', action:'openReportView', actionArg:'Estoque do Período'} ] }
  ]},
  // 26/11 (maquete aprovada pelo dono, "igual ao app do garçom"): Apps também abre a central (sistema/central-config.js);
  // a faixa tinha 11 botões em duas linhas e a área já abria a Fila de Atendimento sem você escolher. desc: uma linha.
  // 05/12 (reorganização do menu): Delivery (antes em Principal), Meu Delivery (Relatórios), Mapas e Bina juntos em
  // Apps › Delivery; TEF foi para Financeiro › Recebimentos; Emissão Fiscal (escondida) saiu, a nota fica em Financeiro › Fiscal.
  // 06/12 (dono): "o delivery precisa existir apenas 1 e é integração com os parceiros como iFood, 99 entre outros":
  // sai o Meu Delivery; Mapas e Bina vão para Ferramentas.
  { id:'apps', label:'Apps', central:true, busca:'Buscar app', vazio:'Nenhum app', groups:[
      { label:'Atendimento online', items:[ {label:'Fila de Atendimento', desc:'Pedidos que chegam pelo Cardápio Digital e pelo Totem.', icon:ICN.queue, view:'fila-atendimento'}, {label:'Agendados', desc:'Pedidos marcados para retirar em outro horário.', icon:ICN.calendar, view:'agendamentos'}, {label:'Cardápio Digital', desc:'Cardápio por QR para o cliente ver e pedir.', icon:ICN.menuBook, view:'cardapio'} ] },
      { label:'Delivery', items:[ {label:'Delivery', desc:'Pedidos do iFood, 99Food e outros parceiros, direto na cozinha e no caixa.', icon:ICN.delivery, view:'delivery'} ] },
      { label:'Pagamentos', items:[ {label:'TEF', desc:'Maquininhas, taxas e a integração (ConnectTEF, Pix e link).', icon:ICN.plug, perm:'pagamentos', view:'recebimentos'} ] }, /* 15/12 (dono): TEF volta para Apps (saiu de Financeiro › Recebimentos); 11/12 Maquininhas entrou na tela TEF */
      { label:'Telas e monitores', items:[ {label:'Painel de Senhas', desc:'Tela que chama a senha do pedido pronto.', icon:ICN.grid, view:'painel-senhas'}, {label:'Monitor de Pedidos', desc:'TV com a fila, o preparo e os pedidos prontos, com animação.', icon:ICN.monitor, perm:'painel-senhas', view:'monitor-pedidos'} ] },
      { label:'Ferramentas', items:[ {label:'Mobile', desc:'QR para abrir o app do garçom no celular.', icon:ICN.phone, view:'mobile-qr'}, {label:'Balança', desc:'Ler o peso direto da balança.', icon:ICN.scale, perm:'config-sistema', action:'openScaleConfig'}, {label:'Connect', desc:'Integração com outros sistemas.', icon:ICN.link, perm:'modulos', action:'openAppModuleConfig', actionArg:'Connect'}, {label:'Mapas', desc:'Rota e distância das entregas.', icon:ICN.map, perm:'config-sistema', action:'toggleAppRibbonMenu', actionArg:'maps'}, {label:'Bina', desc:'Mostrar quem está ligando.', icon:ICN.user, perm:'config-sistema', action:'toggleAppRibbonMenu', actionArg:'bina'} ] }
  ]},
  // 25/11 (dono aprovou a proposta B: "menu superior das configurações pequeno e desconexo"): a área abre a
  // central de configurações (sistema/central-config.js) em vez da faixa. Os 20 itens foram reagrupados em
  // 5 grupos; nomes e permissões ficaram iguais. `desc` aparece na central e entra na busca.
  { id:'config', label:'Configurações', central:true, busca:'Buscar configuração', vazio:'Nenhuma configuração', groups:[
      { label:'Estabelecimento', items:[
          {label:'Configurações do Sistema', icon:ICN.gear, perm:'config-sistema', action:'openSystemSettings', desc:'Dados da casa, cupom, caixa por operador, parcelamento e versão.'},
          {label:'Numeração de Pedidos', icon:ICN.hash, perm:'config-sistema', action:'openNumberingSettings', desc:'Número inicial e sequência dos pedidos.'}
          /* 05/12: NFC-e foi para Financeiro › Fiscal; WhatsApp se configura pelo botão na própria tela do WhatsApp */
      ]},
      { label:'Equipe e acesso', items:[
          {label:'Colaboradores', icon:ICN.briefcase, view:'usuarios', desc:'Quem usa o sistema, PIN e permissões.'},
          {label:'Alterar Minha Senha', icon:ICN.key, perm:'senha-propria', action:'openChangePinModal', desc:'Trocar o seu próprio PIN.'},
          {label:'Privacidade (LGPD)', icon:ICN.shield, perm:'config-sistema', action:'openPrivacySettings', desc:'Dados pessoais de clientes e sócios.'}
      ]},
      { label:'Áreas e impressão', items:[
          {label:'Locais/Áreas', icon:ICN.mapPin, view:'locais', desc:'Churrasqueiras, mesas e áreas onde se entrega.'},
          {label:'Quem Levou', icon:ICN.handoff, view:'quemlevou', desc:'Pessoas que levam os pedidos até o cliente.'},
          {label:'Estações', icon:ICN.station, view:'estacoes', desc:'Bar, cozinha e outros pontos de preparo.'},
          {label:'Horário da Cozinha', icon:ICN.clock, perm:'config-sistema', action:'abrirHorarioCozinha', desc:'Quando a cozinha aceita pedido.'} /* 05/12: atalho para a aba das Configurações do Sistema */,
          {label:'Origens de Pedido', icon:ICN.route, view:'origens', desc:'De onde vem cada pedido.'},
          {label:'Impressoras', icon:ICN.printer, view:'impressoras', desc:'Impressoras do caixa, da cozinha e do bar.'}
      ]},
      { label:'Dados e registros', items:[
          {label:'Backup', icon:ICN.save, view:'backup', desc:'Cópia de segurança dos dados.'},
          // 11/12 (dono): Fila de Eventos saiu do menu — nada no sistema enchia a fila (só cadastro à mão).
          {label:'Erros do Sistema', icon:ICN.alert, perm:'logs', action:'openLogsView', actionArg:'Erros do Sistema', desc:'Erros registrados nos aparelhos.'}
      ]},
      { label:'Plano e ajuda', items:[
          {label:'Minha Assinatura', icon:ICN.star, perm:'config-sistema', action:'openSubscriptionView', desc:'Plano do Commandah.'},
          {label:'Ajuda e Suporte', icon:ICN.headset, view:'ajuda', desc:'Tirar dúvidas e falar com o suporte.'},
          {label:'Novidades', icon:ICN.megaphone, perm:'ajuda', action:'abrirNovidades', desc:'O que mudou nas últimas versões.'},
          {label:'Diagnóstico de Serviços', icon:ICN.pulse, view:'diagnostico', desc:'Conferir se os serviços estão funcionando.'}
      ]}
  ]}
];
const SIMPLE_RIBBON_COZINHA = [
  { id:'cozinha_tab', label:'Cozinha', groups:[ { label:'Preparo', items:[ {label:'Monitor de Cozinha', icon:ICN.chef, view:'cozinha'}, {label:'Produtos em falta', icon:ICN.box, perm:'pausar-produto', action:'abrirProdutosEmFalta'} ] } ] }
];
// t-monitor-fixo (08/12): menu do colaborador "Só Monitor de Pedidos".
const SIMPLE_RIBBON_MONITOR = [
  { id:'monitor_tab', label:'Monitor', groups:[ { label:'TV', items:[ {label:'Monitor de Pedidos', icon:ICN.monitor, perm:'painel-senhas', view:'monitor-pedidos'} ] } ] }
];
/* ROLE_PERMS — tokens de permissão de TELA (client-side).
   ATENÇÃO: isto NÃO é a barreira de segurança. A barreira é a RLS por papel no
   Postgres (ver supabase/migrations/*_rls_por_papel.sql). Este array existe pra
   não mostrar botão que o banco vai recusar — os dois precisam andar juntos.
   Quem escreve `cantina2:settings` exige 'config-sistema'; quem lê o log de
   auditoria exige 'logs'; ambos são exclusivos de admin, igual à migration.
   'senha-propria': token de autoatendimento (trocar o próprio PIN). Todo papel
   tem, porque não depende de escrita administrativa — pra usuário migrado o
   modal só informa que a troca é feita pelo servidor. */
// 06/11 (pedido do dono, conferência às cegas): 'relatorios-gerencia' separa os relatórios com valores de
// venda e de caixa (Resumo do Dia, Histórico do Caixa, Meu Negócio, financeiros, mais vendidos...) do
// 'relatorios' operacional (Histórico de Pedidos para reimprimir comprovante, estoque). Só o admin tem
// por padrão; o dono pode liberar ao caixa em Colaboradores › Permissões.
const ROLE_PERMS = {
  admin: ['caixa','balcao','comandas','delivery','fila-atendimento','agendamentos','cardapio','associados','produtos','insumos','usuarios','relatorios','cozinha',
    'categorias','complementos','observacoes','perguntas','fornecedores','pagamentos','contascategorias','contas','locais','quemlevou','impressoras','estacoes','origens',
    'config-sistema','backup','logs','painel-senhas','ajuda','diagnostico','totem','cupons','modulos','mobile-qr','senha-propria','cancelar-comanda','receber-fiado','relatorios-gerencia','pausar-produto','conferir-pagamentos','cofre' /* cofre (16/11): só admin e dono */,'whatsapp' /* 25/11: Configurações › WhatsApp */],
  caixa: ['caixa','balcao','comandas','delivery','fila-atendimento','agendamentos','cardapio','associados','locais','quemlevou','impressoras','estacoes','origens','relatorios','painel-senhas','totem','ajuda','mobile-qr','senha-propria','cancelar-comanda','receber-fiado','pausar-produto','whatsapp'],
  // 08/11 (pedido do dono): Garçom só atende comandas pelo app (sem caixa, fiado, cancelamento ou relatórios).
  garcom: ['comandas','senha-propria','mobile-qr'],
  // 08/11 (pedido do dono): 'pausar-produto' = tela "Produtos em falta" (RPC product_set_active). Garçom não tem.
  cozinha: ['cozinha','senha-propria','pausar-produto']
};
// Tokens que surgiram depois de a matriz de perfis já poder estar salva: matriz salva antes da versão
// indicada recebe o padrão do papel ('receber-fiado', OP-08, versão 2; 'pausar-produto', 08/11, versão 3).
// Matriz salva a partir da versão respeita o que o dono desmarcou.
// 'whatsapp' (25/11, versão 4): admin e caixa veem a situação do WhatsApp; conectar é do admin (conferido na função).
const ROLE_PERMS_NOVAS = [['receber-fiado',2],['pausar-produto',3],['whatsapp',4]];
const ROLE_PERMS_VERSAO = 4;
function rolePermissions(role){const custom=state&&state.settings&&state.settings.rolePermissions&&state.settings.rolePermissions[role];if(!Array.isArray(custom))return ROLE_PERMS[role]||[];
  // 'receber-fiado' (OP-08) e 'pausar-produto' (08/11) surgiram depois: matriz salva antes deles recebe o padrão do papel.
  const versao=Number(state.settings.rolePermissionsVersion)||1;
  const faltam=ROLE_PERMS_NOVAS.filter(([t,v])=>versao<v&&(ROLE_PERMS[role]||[]).includes(t)&&!custom.includes(t)).map(([t])=>t);
  return faltam.length?custom.concat(faltam):custom;}
/* Guarda de permissão pra botão que vive DENTRO de uma tela permitida (não é
   item de ribbon). Usada nos fluxos que gravam cantina2:settings, que passou a
   ser escrita exclusiva de admin/dono na RLS — sem isto o caixa clicaria em
   Salvar e tomaria erro de permissão do banco, com banner de falha ao salvar. */
// Conferência às cegas (06/11): quem vê o dinheiro esperado, os totais e as vendas do caixa.
function podeVerTotaisDoCaixa(){ return !!currentUser && (currentUser.role==='admin' || (typeof sessionIsOwner!=='undefined' && sessionIsOwner)); }
// 07/11 (pedido do dono): permissões por colaborador. O operador de caixa pode ter uma lista própria
// (user.permissions); sem ela, vale a do perfil (Colaboradores › Perfis e permissões). O administrador
// tem tudo sempre. Como a matriz do perfil, é permissão de TELA: o banco continua decidindo pelo perfil.
function userHasOwnPermissions(user){ return !!user && user.role==='caixa' && Array.isArray(user.permissions); }
// t-monitor-fixo: tela em que a TV fica presa e entra sozinha ('cozinha' ou 'monitor-pedidos'), ou '' (pede o PIN).
// 09/12 (dono: "é no monitor de preparos"): sem escolha salva vale o Monitor de Cozinha.
function telaFixaDe(user){
  if(!user || user.role!=='cozinha' || user.soMonitor!==true) return '';
  return user.telaFixa==='monitor-pedidos' ? 'monitor-pedidos' : 'cozinha';
}
function userPermissions(user){
  if(!user) return [];
  // t-monitor-fixo (08/12, pedido do dono): colaborador "Só Monitor de Pedidos" (perfil Cozinha) não vê mais nada.
  // 09/12: na TV do Monitor de Cozinha vale o perfil Cozinha de sempre.
  if(telaFixaDe(user)==='monitor-pedidos') return ['painel-senhas'];
  const base = userHasOwnPermissions(user) ? user.permissions : rolePermissions(user.role);
  // Caixa por operador (13/11): garçom marcado como "Pode operar caixa" soma o que o perfil Caixa libera.
  // Só com o ajuste ligado: desligado = comportamento de hoje.
  if(user.role==='garcom' && user.operaCaixa===true && typeof modoCaixaPorOperador==='function' && modoCaixaPorOperador()) return [...new Set([...base, ...rolePermissions('caixa')])];
  return base;
}
function hasPerm(token){ return !!currentUser && userPermissions(currentUser).includes(token); }
// Auditoria 03/11 (M5): cadastros (locais, estações, origens, quem levou e os outros) só o administrador
// grava, como na RLS. Os outros perfis abrem essas telas só para consulta (decisão do dono, 03/11).
function podeEditarCatalogo(){ return hasPerm('config-sistema'); }
const AVISO_SO_CONSULTA = 'Só consulta: quem cadastra e altera é o administrador.';
function requirePerm(token){
  if(hasPerm(token)) return true;
  toast('Sem permissão para o seu perfil. Fale com um administrador.');
  return false;
}
// 30/11 noite (dono): 'porção' para insumo contado em porções prontas (ex.: carne moída do talharim).
const UNIT_OPTIONS = ['g','kg','ml','l','un','porção'];

let state = { users:[], insumos:[], products:[], members:[], sales:[], orders:[], requests:[], scheduled:[], cashSession:null, cashHistory:[], cashMovements:[],
  categorias:[], complementos:[], observacoes:[], perguntas:[], fornecedores:[], paymentMethods:[], maquininhas:[], cardBrands:[], contaCategorias:[], contasBancarias:[], contas:[], settings:{}, logs:[], coupons:[], orderCounter:0, stockMovements:[], eventQueue:[], locais:[], quemLevou:[], impressoras:[], estacoes:[], origens:[] };
let currentUser = null;
let currentSaleDraft = null;
let cardapioDraft = null;
let tempPayments = [];
let pinBuffer = '';
let pinTargetUser = null;
let activeModuleReference = '';
let marketingSub = 'cupons';
let insumoOptionsOpen = false;
let userOptionsOpen = false;
let selectedCouponId = null;
let selectedPromotionId = null;

function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
function fmt(n){ return 'R$ ' + (Number(n)||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}); }
// OP-14 (decisão do Fabricio, 2026-10-10): qualquer fiado bloqueia. Sócio com dívida não abre
// comanda nem compra até pagar; vale para o titular e os dependentes. Só o administrador libera
// (members.debt_release = {amount, at, by}); a liberação vale enquanto a dívida não passar do valor
// liberado, então um fiado novo bloqueia de novo. credit_limit continua sem uso (decisão de 03/10).
// Conta do colaborador (D2, 08/11, pedido do dono): cliente do tipo "Colaborador" (members.kind).
// Só a grafia exata 'colaborador' conta; o resto é sócio.
function memberIsColaborador(member){ return !!member && member.kind==='colaborador'; }
// Desconto do colaborador em % (Configurações, só o admin altera). Padrão 20; fora de 0–100 é cortado.
function descontoColaborador(){
  const raw=state.settings&&state.settings.staffDiscountPct;
  const v=raw===''||raw==null?NaN:Number(raw);
  return Number.isFinite(v)?Math.min(100,Math.max(0,v)):20;
}
function memberBlockedByDebt(member){
  // A dívida do colaborador não bloqueia o consumo (D2, 08/11, pedido do dono): ela é descontada do
  // salário pelo administrador. O sócio com dívida continua bloqueado.
  if(memberIsColaborador(member)) return false;
  const debt=Number(member&&member.debt)||0;
  if(debt<=TOLERANCIA_CENTAVO) return false;
  const rel=member.debtRelease;
  if(!rel || debt>(Number(rel.amount)||0)+TOLERANCIA_CENTAVO) return true;
  // 26/11 (dono: "o fiado ontem não bloqueou a conta"): a liberação ficava valendo para sempre. Liberada com
  // R$ 15 em 18/10, a cliente pagou tudo, fez um fiado de R$ 8 (menor que 15) e não bloqueou. Agora qualquer
  // fiado lançado depois da liberação bloqueia de novo, como diz a regra do OP-14.
  const liberadaEm=Date.parse(rel.at||'')||0;
  return (member.debtHistory||[]).some(e=>e && e.type==='debt' && !e.reversed && (Date.parse(e.at||'')||0)>liberadaEm);
}
// OP-14 (pedido do dono, 10/10): ao abrir comanda para sócio bloqueado, aviso com Cancelar ou
// Pagar; pagando a dívida toda, a comanda abre e segue para o pedido. Liberar sem pagar exige a
// senha de um administrador (staff-auth release_debt), mesmo com o caixa logado.
let blockedContinue = null, afterFiadoPaid = null;
async function ensureMemberCanOpen(member, onContinue){
  if(!member) return true;
  try{ member = await MembersStore.refreshOne(member.id) || member; }catch(e){ /* sem rede: decide pelo que o aparelho tem */ }
  if(!memberBlockedByDebt(member)) return true;
  blockIfMemberInDebt(member, onContinue);
  return false;
}
function blockIfMemberInDebt(member, onContinue){
  if(!memberBlockedByDebt(member)) return false;
  blockedContinue = onContinue ? { memberId: member.id, fn: onContinue } : null;
  const canReceive = hasPerm('contas')||hasPerm('receber-fiado');
  openModal('Sócio bloqueado', `
    <p class="sub">${h(member.name)} tem <b style="color:var(--c-danger)">${fmt(member.debt)}</b> de fiado em aberto e não pode consumir até pagar.</p>
    ${canReceive?'':'<p class="sub">Peça ao caixa para receber o pagamento.</p>'}
    <div class="row" style="margin-top:14px">
      <button class="btn" onclick="blockedContinue=null;closeModal()">Cancelar</button>
      ${canReceive?`<button class="btn btn-primary" onclick="payDebtAndContinue(${jsArg(member.id)})">💰 &nbsp; Pagar ${fmt(member.debt)}</button>`:''}
    </div>
    <p style="margin:12px 0 0;text-align:right"><button type="button" class="link-btn" onclick="releaseMemberDebtBlock(${jsArg(member.id)})">Liberar com senha (administrador ou colaborador autorizado)</button></p>
  `);
  return true;
}
function payDebtAndContinue(memberId){
  const m = state.members.find(x=>x.id===memberId); if(!m) return;
  afterFiadoPaid = { memberId, fn: blockedContinue && blockedContinue.memberId===memberId ? blockedContinue.fn : null, at: Date.now() };
  window.selectedFiadoMemberId = memberId;
  openFiadoEntry('payment');
  const v = document.getElementById('fiadoValue'); if(v){ v.value = (arredondaCentavos(Number(m.debt)||0)).toFixed(2); v.select(); }
}
async function runAfterFiadoPaid(m, type){
  const c = afterFiadoPaid;
  if(type!=='payment' || !c || c.memberId!==m.id || Date.now()-c.at>15*60000) return;
  afterFiadoPaid = null;
  try{ m = await MembersStore.refreshOne(m.id) || m; }catch(e){}
  if(memberBlockedByDebt(m)){ toast('Pagamento registrado. Ainda falta '+fmt(m.debt)+' para liberar o sócio.'); return; }
  if(c.fn){ blockedContinue = null; c.fn(); }
}
// Pede o PIN de um colaborador. onSubmit(staffId, pin) devolve uma mensagem de erro ou nada.
function askStaffPin(opts){
  const staff = (opts.staff||[]).filter(Boolean);
  if(!staff.length){ toast(opts.emptyMessage||'Nenhum colaborador habilitado.'); return; }
  const def = staff.find(u=>u.id===(opts.defaultId))||staff[0];
  openModal(opts.title, `
    ${opts.message?`<p class="sub">${opts.message}</p>`:''}
    ${opts.extraHtml||''}
    <div class="field"><label>${h(opts.whoLabel||'Quem autoriza')}</label><select id="staffPinWho" ${opts.lockWho?'disabled':''}>${staff.map(u=>`<option value="${h(u.id)}" ${u.id===def.id?'selected':''}>${h(u.name)}</option>`).join('')}</select></div>
    <div class="field"><label>Senha (PIN)</label><input id="staffPinValue" type="password" inputmode="numeric" autocomplete="off" maxlength="64"></div>
    <p id="staffPinError" class="sub" style="color:var(--c-danger);min-height:1.2em;margin:4px 0 0"></p>
    <div class="row" style="margin-top:10px">
      <button class="btn" id="staffPinCancel">Voltar</button>
      <button class="btn btn-primary" id="staffPinOk">${h(opts.confirmLabel||'Confirmar')}</button>
    </div>`);
  const input = document.getElementById('staffPinValue'), err = document.getElementById('staffPinError'), ok = document.getElementById('staffPinOk');
  document.getElementById('staffPinCancel').onclick = ()=>{ if(opts.onCancel) opts.onCancel(); else closeModal(); };
  const submit = async ()=>{
    const pin = input.value; if(!pin){ input.focus(); return; }
    ok.disabled = true; err.textContent = '';
    let msg;
    try{ msg = await opts.onSubmit(document.getElementById('staffPinWho').value, pin); }
    catch(e){ msg = 'Não foi possível conferir a senha agora. Tente de novo.'; }
    ok.disabled = false;
    if(msg){ err.textContent = msg; input.value = ''; input.focus(); }
  };
  ok.onclick = submit;
  input.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); submit(); } });
  setTimeout(()=>{ const first=opts.focusId&&document.getElementById(opts.focusId); (first||input).focus(); }, 50);
}
async function staffAuthCall(body){
  const { data, error } = await supabaseClient.functions.invoke('staff-auth', { body });
  if(error || !data || data.error){
    let msg = data && data.error;
    if(!msg && error && error.context && typeof error.context.json==='function'){ try{ const b = await error.context.json(); msg = b && b.error; }catch(e){} }
    return { error: msg || 'Não foi possível conferir a senha agora.' };
  }
  return { data };
}
// 16/12 (pedido do dono): quem está usando pode liberar sócio bloqueado (administrador, dono ou colaborador marcado).
function podeLiberarSocio(){ return !!currentUser && (currentUser.role==='admin' || (typeof sessionIsOwner!=='undefined' && sessionIsOwner) || currentUser.liberaSocio===true); }
function releaseMemberDebtBlock(memberId, reopenSaleId, aoLiberar){ // aoLiberar: app do garçom (16/12) redesenha a própria tela
  const member = state.members.find(x=>x.id===memberId); if(!member) return;
  // 16/12 (pedido do dono): além do administrador, libera quem está marcado com "Pode liberar sócio bloqueado"
  // (o servidor confere a marcação em tenant_staff). Quem está usando e pode liberar vem escolhido.
  const admins = (state.users||[]).filter(u=>u.active!==false && (u.role==='admin' || u.liberaSocio===true));
  askStaffPin({
    title: 'Liberar '+member.name,
    message: 'A pendência de '+fmt(member.debt)+' continua em aberto. O sócio volta a consumir; um fiado novo bloqueia de novo.',
    whoLabel: 'Quem libera', staff: admins, defaultId: currentUser && admins.some(u=>u.id===currentUser.id) ? currentUser.id : null,
    emptyMessage: 'Não há quem possa liberar cadastrado.', confirmLabel: 'Liberar consumo',
    onCancel: ()=>{ if(aoLiberar){ closeModal(); return; } if(blockedContinue && blockedContinue.memberId===memberId) blockIfMemberInDebt(member, blockedContinue.fn); else if(reopenSaleId) openNovoPedidoModal(reopenSaleId); else closeModal(); },
    onSubmit: async (staffId, pin)=>{
      const admin = admins.find(u=>u.id===staffId); if(!admin) return 'Escolha quem libera.';
      if(isCloudMode()){
        const r = await staffAuthCall({ action:'release_debt', staff_id: staffId, pin, member_id: member.id });
        if(r.error) return r.error;
        member.debtRelease = r.data.release;
      } else {
        if(String(admin.pin||'')!==String(pin)) return 'PIN incorreto.';
        member.debtRelease = { amount: arredondaCentavos(Number(member.debt)||0), at: new Date().toISOString(), by: admin.name };
        await save('members');
        logAction('Sócio liberado com pendência de '+fmt(member.debtRelease.amount)+' por '+admin.name+': '+member.name);
      }
      toast(member.name+' liberado para consumir.');
      if(aoLiberar){ closeModal(); aoLiberar(); return; }
      const c = blockedContinue && blockedContinue.memberId===memberId ? blockedContinue.fn : null;
      blockedContinue = null;
      closeModal(); renderAll();
      if(c) c(); else if(reopenSaleId) openNovoPedidoModal(reopenSaleId);
    }
  });
}
function memberAvailableCredit(member){ return member ? Math.max(0, -(Number(member.debt)||0)) : 0; }
function memberDebtLabel(member){ const d=Number(member.debt)||0; if(d>TOLERANCIA_CENTAVO) return ' (deve '+fmt(d)+')'; if(d<-TOLERANCIA_CENTAVO) return ' (crédito '+fmt(-d)+')'; return ''; }
function todaysSalesForMember(memberId){
  const today = todayStr();
  return state.sales.filter(s=>s.memberId===memberId && localDay(s.closedAt||s.openedAt)===today);
}
function whatsAppCollectionMessage(member){
  const clubName = state.settings.clubName || 'o clube';
  const lines = [];
  todaysSalesForMember(member.id).forEach(s=>{
    (s.items||[]).filter(i=>!i.canceled).forEach(i=>{ lines.push('• '+itemQtyLabel(i)+' '+i.name+' — '+fmt(i.price*i.qty)); });
  });
  const itemsText = lines.length ? ('\n\nConsumo de hoje:\n'+lines.join('\n')) : '';
  const pixKey = (state.settings.pixKey||'').trim();
  const pixText = pixKey ? ('\n\nChave Pix para pagamento: '+pixKey) : '';
  return `Olá, ${member.name}! Aqui é ${clubName}. Notamos uma pendência de ${fmt(member.debt)} em sua conta.${itemsText}${pixText}\n\nPoderia regularizar quando possível? Assim que o pagamento for feito, o consumo é liberado normalmente. Obrigado!`;
}
function openWhatsAppCollection(memberId){
  const m = state.members.find(x=>x.id===memberId); if(!m){ toast('Cliente não encontrado.'); return; }
  // 25/11 (pedido do dono): com o WhatsApp do Commandah (plano Pro), a cobrança vai por dentro do sistema
  // (vendas/conta-whatsapp.js), com Pix copia e cola e QR. Sem o Pro, colaborador ou sem permissão: o link de sempre.
  if(typeof cobrancaWhatsappPode==='function' && cobrancaWhatsappPode(m)){ abrirMandarCobranca(m.id, ()=>openWhatsAppCollectionLink(m.id)); return; }
  openWhatsAppCollectionLink(memberId);
}
function openWhatsAppCollectionLink(memberId){
  const m = state.members.find(x=>x.id===memberId); if(!m){ toast('Cliente não encontrado.'); return; }
  if(!m.phone){ toast('Este cliente não tem telefone cadastrado.'); return; }
  const phone = String(m.phone).replace(/\D/g,'');
  const phoneWithCountry = phone.length<=11 ? '55'+phone : phone;
  const text = encodeURIComponent(whatsAppCollectionMessage(m));
  window.open('https://wa.me/'+phoneWithCountry+'?text='+text, '_blank');
  logAction('Cobrança via WhatsApp enviada (abertura de conversa) para '+m.name);
}
function promptWhatsAppCollection(member){
  setTimeout(()=>{
    openModal('Pedido fechado com pendência', `
      <p class="sub">${h(member.name)} ficou com saldo devedor de <b style="color:var(--red)">${fmt(member.debt)}</b>.</p>
      <div class="row" style="margin-top:14px">
        <button class="btn" onclick="closeModal()">Agora não</button>
        <button class="btn btn-primary" onclick="closeModal();openWhatsAppCollection(${jsArg(member.id)})">📱 &nbsp; Enviar cobrança via WhatsApp</button>
      </div>
    `);
  }, 400);
}
// Dia no fuso do aparelho. toISOString() dá o dia em UTC, que no Brasil vira
// "amanhã" às 21h (OP-03, auditoria 07/10). Aceita Date, ISO com hora ou
// data pura 'AAAA-MM-DD' (que volta igual).
function localDay(value){
  if(!value) return '';
  if(typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = value instanceof Date ? value : new Date(value);
  if(isNaN(d)) return String(value).slice(0,10);
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function todayStr(){ return localDay(new Date()); }
/* Formas de pagamento (codigo-limpo, PR A): o nome que aparece na tela e o grupo usado nos
   totais (dinheiro, cartão, pix, fiado, outros) ficam só aqui. Forma nova = uma linha na tabela.
   Fora da tabela: "outro:Nome" mostra o Nome; o resto aparece como veio e soma em "outros". */
const FORMAS_PAGAMENTO = {
  dinheiro: { label:'Dinheiro',      grupo:'dinheiro' },
  credito:  { label:'Crédito',       grupo:'cartao' },
  debito:   { label:'Débito',        grupo:'cartao' },
  cartao:   { label:'Cartão',        grupo:'cartao' },
  pix:      { label:'Pix',           grupo:'pix' },
  vale:     { label:'Vale Refeição', grupo:'outros' },
  fiado:    { label:'Fiado',         grupo:'fiado' },
  outro:    { label:'Outros',        grupo:'outros' },
};
function formaPagamento(m){ return Object.prototype.hasOwnProperty.call(FORMAS_PAGAMENTO, m) ? FORMAS_PAGAMENTO[m] : null; }
function methodLabel(m){ const fc = typeof formaPorMetodo==='function' ? formaPorMetodo(m) : null; if(fc) return fc.nome; const f = formaPagamento(m); return f ? f.label : typeof m==='string' && m.startsWith('outro:') ? m.slice(6) : m; }
// Igual a methodLabel, mas sem forma informada mostra "Outro" (caixa e movimentos).
function paymentMethodLabel(m){ return m ? methodLabel(m) : 'Outro'; }
function methodBucket(m){ const fc = typeof formaPorMetodo==='function' ? formaPorMetodo(m) : null; if(fc) return grupoDoTipo(fc.tipo); const f = formaPagamento(m); return f ? f.grupo : 'outros'; }
function totaisPorFormaVazio(){ return { dinheiro:0, cartao:0, pix:0, fiado:0, outros:0 }; }
// Soma os pagamentos das vendas por grupo. pularParcial: o fechamento do caixa não conta de
// novo os parciais (OP-13), que já entraram no caixa como movimento.
function somaPorForma(vendas, opcoes){
  const pularParcial = !!(opcoes && opcoes.pularParcial), total = totaisPorFormaVazio();
  (vendas||[]).forEach(v=>(v.payments||[]).forEach(p=>{ if(pularParcial && p.partial) return; total[methodBucket(p.method)] += Number(p.amount)||0; }));
  return total;
}
/* 09/11 (pedido do dono): totais por forma de pagamento (uma chave por `method`), para o fechamento
   do caixa ter uma linha por forma. Usa a chave direto (normalizada), sem consultar a lista por
   pagamento; o rótulo é resolvido uma vez por linha em linhasPorForma. */
function somaPorMetodo(vendas, opcoes){
  const pularParcial = !!(opcoes && opcoes.pularParcial), total = {};
  (vendas||[]).forEach(v=>(v.payments||[]).forEach(p=>{
    if(pularParcial && p.partial) return;
    const k = normalizarMetodo(p.method) || 'outros';
    total[k] = (total[k]||0) + (Number(p.amount)||0);
  }));
  return total;
}
// Recebimento de fiado por forma, exceto dinheiro (esse já soma na linha Dinheiro por cashIn):
// entra suprimento e sai sangria dos movimentos origin 'fiado'. Fica fora do total vendido.
function recebimentosFiadoPorMetodo(movs){
  const total = {};
  (movs||[]).forEach(m=>{
    if(!m || (m.origin!=='fiado' && m.origin!=='fiado-estorno')) return;
    const k = normalizarMetodo(m.method) || 'dinheiro';
    if(k==='dinheiro') return;
    total[k] = (total[k]||0) + (m.type==='sangria' ? -1 : m.type==='suprimento' ? 1 : 0)*(Number(m.amount)||0);
  });
  return total;
}
// Linhas do fechamento na ordem da lista de formas, legados (fora da lista) no fim. Uma linha por
// forma ligada em "Na hora de pagar" ou desligada que teve movimento; o fiado recebido por forma
// diferente de dinheiro vira "<forma> fiado", logo depois da linha da própria forma.
function linhasPorForma(porMetodo, fiadoPorMetodo){
  const por = porMetodo||{}, fia = fiadoPorMetodo||{}, tem = (o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const r2 = n => Math.round((Number(n)||0)*100)/100;
  const lista = listaDeFormas(), chaves = lista.map(f=>f.method);
  [por, fia].forEach(o=>Object.keys(o).forEach(k=>{ if(!chaves.includes(k)) chaves.push(k); }));
  const linhas = [];
  chaves.forEach(k=>{
    const f = lista.find(x=>x.method===k) || null;
    const nome = f ? f.nome : methodLabel(k);
    if(f ? (f.naVenda || tem(por,k)) : tem(por,k)) linhas.push({ method:k, label:nome, valor:r2(por[k]), confere:f?f.confere:'', tipo:f?f.tipo:'', fiado:false });
    if(tem(fia,k) && k!=='dinheiro') linhas.push({ method:k, label:nome+' fiado', valor:r2(fia[k]), confere:'ninguem', fiado:true });
  });
  return linhas;
}
function timeFmt(d){ return new Date(d).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}); }
function h(value){ return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
/* SEG-02 (auditoria 2026-10-07): valor que vai DENTRO de um onclick="..." montado em
   template string. Vira um literal de string JS (JSON) escapado para atributo HTML:
   um id ou nome com aspas, parênteses ou tags chega à função como texto e nunca
   como código. Antes era '${id}' cru: um caixa com conhecimento técnico podia gravar um
   id que fechava a aspa e rodava código quando o admin abrisse a tela. Uso:
   onclick="openComanda(${jsArg(s.id)})" (sem aspas em volta). */
function jsArg(v){ return h(JSON.stringify(v==null ? '' : String(v))); }
function validPin(value, len){ return new RegExp('^\\d{'+(len===6?6:4)+'}$').test(String(value)); }
// Auditoria 11/11: mesma regra da staff-auth (pinFraco): 1234, 0000, 123456, 4321... não valem.
function pinFraco(p){ p=String(p||''); if(!/^\d+$/.test(p)) return false; if(/^(\d)\1+$/.test(p)) return true; return '01234567890'.includes(p) || '09876543210'.includes(p); }
// Tamanho do PIN de cada colaborador. Quem já tinha PIN de 4 continua com 4 até redefinir.
function pinLengthFor(u){ return Number(u&&u.pinLength)===6 ? 6 : 4; }
const saveQueues = {};

const SUPABASE_URL = 'https://ezfoymdesmarpunmixbs.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_m56iV0j3aIHlj_jth44jyw_CIw7CmyG';
const TENANT_KEY = 'commandah:tenant_id';
const TURNSTILE_SITE_KEY = '0x4AAAAAAFTbsXihCdq8uC0z'; // widget "Commandah" (10/10), hostname codesphere-company.github.io
let tsCaptchaToken = null, tsCaptchaFailed = false;
let pinTrocaObrigatoria = null; // 11/11: PIN atual (óbvio) do login, só até a troca obrigatória
let tsTurnstileWidgetId = null;
function getTenantId(){ try{ return localStorage.getItem(TENANT_KEY)||''; }catch(e){ return ''; } }
function setTenantId(id){ try{ localStorage.setItem(TENANT_KEY, id); }catch(e){} }
function waitForSupabaseSdk(timeoutMs){
  return new Promise(resolve=>{
    const start=Date.now();
    (function check(){
      if(window.supabase && typeof window.supabase.createClient==='function') return resolve(true);
      if(Date.now()-start > timeoutMs) return resolve(false);
      setTimeout(check, 100);
    })();
  });
}
let supabaseClient = null;
const APP_DATA_NULL = '__commandahNull';
function buildSupabaseStorageApi(client, tenantId){
  return {
    mode:'Nuvem (Supabase)', client, tenantId,
    async get(key){
      const { data, error } = await client.from('app_data').select('value').eq('tenant_id', tenantId).eq('key', key).maybeSingle();
      if(error) throw error;
      if(!data) return null;
      if(data.value && data.value[APP_DATA_NULL] === true) return { value: 'null' };
      return { value: JSON.stringify(data.value) };
    },
    // t404: todas as chaves numa requisição só (no login eram ~30 idas e voltas). Chave que não
    // veio (não existe ou a RLS escondeu) fica de fora, igual ao get() que devolve null.
    // Egress (26/11): traz também a versão da linha. Com ela o catálogo não é baixado de novo na primeira volta
    // do poll de 30 s (atualizarCatalogoSeMudou), o que custava 1,2 MB a mais em cada abertura do sistema.
    async getMany(keys){
      let { data, error } = await client.from('app_data').select('key, value, version').eq('tenant_id', tenantId).in('key', keys);
      if(error && /version/i.test(String(error.message||''))) ({ data, error } = await client.from('app_data').select('key, value').eq('tenant_id', tenantId).in('key', keys)); // banco sem a coluna
      if(error) throw error;
      const out = {};
      (data||[]).forEach(row=>{ out[row.key] = (row.value && row.value[APP_DATA_NULL] === true) ? { value: 'null', version: row.version } : { value: JSON.stringify(row.value), version: row.version }; });
      return out;
    },
    // Abertura leve (07/12): só a versão de cada chave (poucos bytes), para saber o que mudou desde a cópia local.
    async getVersions(keys){
      const { data, error } = await client.from('app_data').select('key, version').eq('tenant_id', tenantId).in('key', keys);
      if(error) throw error;
      const out = {};
      (data||[]).forEach(row=>{ out[row.key] = row.version; });
      return out;
    },
    async set(key, value){
      // app_data.value é NOT NULL e o PostgREST transforma JSON null em NULL do SQL.
      // Sem o marcador, fechar o caixa (cashSession = null) era recusado pelo banco:
      // a tela mostrava o caixa fechado, mas no servidor ele continuava aberto.
      const parsed = JSON.parse(value);
      const stored = parsed === null ? { [APP_DATA_NULL]: true } : parsed;
      const { error } = await client.from('app_data').upsert({ tenant_id: tenantId, key, value: stored, updated_at: new Date().toISOString() }, { onConflict:'tenant_id,key' });
      if(error) throw error;
    }
  };
}
/* Sessão atual é a do DONO do estabelecimento?
   Vale ouro pra decidir o que o cliente pode fazer sem consultar o servidor:
   o dono passa por todas as policies de RLS; o operador (staff) não. */
let sessionIsOwner = false;

/* Resolve o tenant da sessão atual, aceitando as DUAS formas de sessão:
   - dono: linha em tenant_owners (o cliente lê direto, tem policy pra isso);
   - operador: sessão criada pela Edge Function staff-auth. tenant_staff tem RLS
     ligada e ZERO policies de propósito (guarda pin_hash), então o navegador NÃO
     consegue consultá-la. Quem resolve é current_tenant_id(), SECURITY DEFINER,
     já exposta como RPC pra anon/authenticated no baseline.
   Antes daqui só existia o caminho do dono: uma sessão de operador não resolvia
   tenant nenhum no boot e caía na tela de e-mail/senha do dono — resultado, o
   aparelho vivia logado como DONO e a RLS por papel não valeria nada.
   Retorna null só quando as duas consultas RESPONDERAM e não acharam tenant.
   Se alguma falhou (rede/servidor), retorna {networkError:true}: "não consegui
   perguntar" não pode virar "essa conta não tem estabelecimento" — mesma
   armadilha que a Fase 2 corrigiu em storageApi.get(). */
async function resolveTenantSession(userId){
  let failed = false;
  try{
    const { data, error } = await supabaseClient.from('tenant_owners').select('tenant_id').eq('user_id', userId).maybeSingle();
    if(error) failed = true;
    else if(data && data.tenant_id) return { tenantId: data.tenant_id, isOwner: true };
  }catch(e){ failed = true; }
  try{
    const { data: staffTenant, error } = await supabaseClient.rpc('current_tenant_id');
    if(error) failed = true;
    else if(staffTenant) return { tenantId: staffTenant, isOwner: false };
  }catch(e){ failed = true; }
  return failed ? { networkError: true } : null;
}
async function createStorageAdapter(){
  if(window.storage && typeof window.storage.get==='function' && typeof window.storage.set==='function'){
    return { mode:'Compartilhado', get:(key)=>window.storage.get(key,true), set:(key,value)=>window.storage.set(key,value,true) };
  }
  try{
    const check='cantina2:localcheck'; localStorage.setItem(check,'1'); localStorage.removeItem(check);
    return {
      mode:'Local',
      async get(key){ const value=localStorage.getItem(key); return value===null?null:{value}; },
      async set(key,value){ localStorage.setItem(key,value); }
    };
  }catch(e){
    return { mode:'Indisponível', async get(){ throw e; }, async set(){ throw e; } };
  }
}
let storageApi = null;

/* settings é lido por todo operador, então não pode guardar segredo. Os tokens
   de WhatsApp/SMS/canais digitais/backup nunca foram usados (não há integração
   real) e saíram dos formulários; aqui tira da memória o que ainda vier do
   banco, pra um save('settings') qualquer não gravar de volta. */
function stripIntegrationTokens(settings){
  if(!settings || typeof settings!=='object') return;
  // PROD-02/SEG-07: Connect, Emissão Fiscal e TEF não têm integração; o que foi digitado nesses
  // formulários (inclusive campos de senha) ficava em settings, legível por todo operador.
  delete settings.appModules;
  ['whatsappBot','sms'].forEach(k=>{ if(settings[k] && typeof settings[k]==='object') delete settings[k].token; });
  ['digitalChannels','cloudBackup'].forEach(k=>{
    const group = settings[k];
    if(group && typeof group==='object') Object.values(group).forEach(v=>{ if(v && typeof v==='object') delete v.token; });
  });
}

