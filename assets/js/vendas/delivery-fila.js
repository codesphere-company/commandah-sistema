/* ============ DELIVERY: FILA DOS APPS ============
   Delivery fase 1, etapa 1 (15/12/2026): pedidos do iFood, 99Food, Keeta e Rappi numa fila só, no visual A
   (estilo C) escolhido pelo dono. Design: docs/superpowers/specs/2026-12-15-delivery-fase1-design.md.
   Maquete: https://claude.ai/artifact/6zVNAW94REMWPxqcf7AYDG. Nesta etapa ainda não há conector: sem plataforma
   ligada, a tela mostra os pedidos de demonstração (dlvDemo). As regras abaixo são puras (teste t244). */
const DLV_GRUPOS = [
  { id:'novo',    nome:'Aguardando aceite' },
  { id:'cancel',  nome:'Cliente pediu cancelamento' },
  { id:'preparo', nome:'Em preparo' },
  { id:'pronto',  nome:'Pronto' },
  { id:'saiu',    nome:'Saiu para entrega' }
];
const DLV_PLATAFORMAS = { ifood:'iFood', '99food':'99Food', keeta:'Keeta', rappi:'Rappi' };

// Em qual grupo da fila o pedido aparece. O pedido de cancelamento do cliente vence a etapa: é o que precisa de resposta.
function dlvGrupoDe(p){
  const st = p && p.status;
  if(p && p.cancel_pedido_ate && (st==='aceito' || st==='preparo' || st==='pronto')) return 'cancel';
  if(st==='novo') return 'novo';
  if(st==='aceito' || st==='preparo') return 'preparo';
  if(st==='pronto') return 'pronto';
  if(st==='saiu') return 'saiu';
  return null; // concluido, recusado, cancelado
}

// Grupos com pedido, na ordem de DLV_GRUPOS, com o total somado em centavos (sem erro de vírgula).
function dlvAgrupar(pedidos){
  return DLV_GRUPOS.map(g => {
    const lista = (pedidos || []).filter(p => dlvGrupoDe(p) === g.id);
    const cent = lista.reduce((s, p) => s + Math.round((Number(p.total) || 0) * 100), 0);
    return { id:g.id, nome:g.nome, pedidos:lista, total:cent / 100 };
  }).filter(g => g.pedidos.length);
}

// Contagem até o prazo (aceite ou resposta ao cancelamento). Nunca negativa: passou do prazo = '0:00' e vencido.
function dlvRelogio(ateIso, agoraMs){
  const resta = Math.max(0, Math.floor((Date.parse(ateIso) - agoraMs) / 1000));
  return { texto: Math.floor(resta / 60) + ':' + String(resta % 60).padStart(2, '0'), vencido: resta === 0 };
}

// Os 7 pedidos da maquete, no formato de delivery_pedidos. Os prazos e horários são relativos a "agora".
function dlvDemo(agoraMs){
  const em = s => new Date(agoraMs + s * 1000).toISOString();
  const it = (qtd, nome, preco, semVinculo) => ({ qtd, nome, preco, product_id: semVinculo ? null : 'demo' });
  return [
    { id:'demo-4821', plataforma:'ifood', codigo_curto:'4821', status:'novo', cliente:{nome:'Mariana S.'}, itens:[it(2,'Marmita grande frango',24.9), it(1,'Coca-Cola 2 L',12)], total:61.8, pagamento:{tipo:'app'}, entrega_por:'plataforma', prazo_aceite:em(134), criado_em:em(-166) },
    { id:'demo-7310', plataforma:'99food', codigo_curto:'7310', status:'novo', cliente:{nome:'João P.'}, itens:[it(1,'Marmita média bife acebolado',24.5), it(1,'Suco de laranja',8)], total:32.5, pagamento:{tipo:'entrega', forma:'Cartão'}, entrega_por:'loja', prazo_aceite:em(171), criado_em:em(-129) },
    { id:'demo-4810', plataforma:'ifood', codigo_curto:'4810', status:'preparo', cancel_pedido_ate:em(450), cliente:{nome:'Paulo V.'}, itens:[it(1,'Marmita grande costela',34.9)], total:34.9, pagamento:{tipo:'app'}, entrega_por:'plataforma', criado_em:em(-600) },
    { id:'demo-4819', plataforma:'ifood', codigo_curto:'4819', status:'preparo', cliente:{nome:'Carla M.'}, itens:[it(3,'Marmita fit',22.9,true), it(1,'Água sem gás',6)], total:74.7, pagamento:{tipo:'app'}, entrega_por:'plataforma', aceito_em:em(-480), criado_em:em(-540) },
    { id:'demo-5502', plataforma:'keeta', codigo_curto:'5502', status:'preparo', cliente:{nome:'Rafael T.'}, itens:[it(1,'Feijoada individual',39.9)], total:39.9, pagamento:{tipo:'app'}, entrega_por:'plataforma', aceito_em:em(-180), criado_em:em(-240) },
    { id:'demo-4815', plataforma:'ifood', codigo_curto:'4815', status:'pronto', cliente:{nome:'Bruno L.'}, itens:[it(1,'Marmita grande costela',34.9), it(1,'Guaraná lata',6.5)], total:41.4, pagamento:{tipo:'app'}, entrega_por:'plataforma', aceito_em:em(-1200), pronto_em:em(-120), criado_em:em(-1260) },
    { id:'demo-7302', plataforma:'99food', codigo_curto:'7302', status:'saiu', cliente:{nome:'Luciana R.'}, itens:[it(2,'Marmita média frango',26)], total:52, pagamento:{tipo:'entrega', forma:'Pix'}, entrega_por:'loja', aceito_em:em(-2400), saiu_em:em(-900), criado_em:em(-2460) }
  ];
}
