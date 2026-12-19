/* ============ NOVIDADES ============ */
// 08/11 (pedido do dono): ao entrar com o PIN, uma janela mostra o que mudou no sistema desde a última vez,
// com o que foi incluído e onde aconteceu; o × fecha. Cada pessoa vê só o que tem a ver com o perfil dela
// (item com `perms`: aparece se ela tiver ao menos uma dessas permissões; sem `perms`, aparece para todos).
// Depois de mostrada, a novidade não volta para aquela pessoa naquele aparelho. Ajuda › Novidades reabre tudo.
// A cada publicação, acrescentar uma entrada NO TOPO da lista (id único, data dd/mm/aaaa).
const NOVIDADES = [
  { id:'2026-12-19-senha-olho-enter', data:'19/12/2026', itens:[
    { titulo:'Ver a senha e entrar com Enter', texto:'Na entrada com e-mail e senha, o olho dentro do campo Senha mostra o que você digitou. No computador, depois de digitar a senha, tecle Enter para entrar, sem precisar clicar.',
      onde:'Entrada do sistema (app.commandah.com.br)' }
  ]},
  { id:'2026-12-18-cota-vendida', data:'18/12/2026', itens:[
    { titulo:'Cota vendida e cota repetida', texto:'Ao salvar um cliente com uma cota que já é de outro, o sistema avisa. Se a cota foi vendida, toque em "Cota vendida: arquivar": o sócio antigo vai para Arquivados (com o histórico guardado) e o novo começa sem consumo. O Salvar também não cria mais o cliente duas vezes com toque duplo.',
      onde:'Clientes › Novo cliente' },
    { titulo:'Lista de clientes sempre atualizada', texto:'Cliente criado, editado, arquivado ou excluído em outro aparelho aparece em até 30 segundos, sem precisar recarregar.',
      onde:'Clientes' }
  ]},
  { id:'2026-12-18-reabrir-no-pin', data:'18/12/2026', itens:[
    { titulo:'Aparelho abre direto no PIN', texto:'Depois que alguém toca em Sair, o computador ou celular já configurado abre de novo na tela do PIN, sem pedir o e-mail, a senha nem o código do autenticador do dono. O e-mail do dono só é pedido para configurar um aparelho novo ou depois de "Sair deste aparelho".',
      onde:'Tela do PIN' }
  ]},
  { id:'2026-12-18-autenticador-outro-celular', data:'18/12/2026', itens:[
    { titulo:'Autenticador em mais de um celular', texto:'A verificação em duas etapas do dono agora mostra a lista dos celulares ligados. Em "+ Adicionar outro celular" você digita o código de um celular que já usa e lê o QR com o novo: os dois passam a valer. Cada celular tem "Tirar".',
      onde:'Tela do PIN › Verificação em duas etapas ligada · Gerenciar' }
  ]},
  { id:'2026-12-18-sair-do-pin', data:'18/12/2026', itens:[
    { titulo:'Sair da tela do PIN', texto:'A tela do PIN agora tem "Sair deste aparelho e entrar com o e-mail do dono", embaixo da lista. Serve para o dono entrar com e-mail e senha no aparelho, por exemplo para ligar ou trocar o aplicativo autenticador. As vendas continuam salvas.',
      onde:'Tela do PIN' }
  ]},
  { id:'2026-12-18-menu-sempre-pequeno', data:'18/12/2026', itens:[
    { titulo:'Menu recolhido fica sempre pequeno', texto:'Com o menu da esquerda recolhido, ele não abre mais ao passar o mouse: fica sempre pequeno, só com os ícones. Para ver os nomes inteiros, toque no alfinete "Deixar aberto", no pé do menu; "Recolher menu" volta ao pequeno.',
      onde:'Menu da esquerda' }
  ]},
  { id:'2026-12-17-colaboradores-ficha', data:'17/12/2026', perms:['usuarios'], itens:[
    { titulo:'Colaboradores com ficha completa', texto:'A tela de Colaboradores agora tem a lista à esquerda, com filtros por perfil, e a ficha de quem você tocar à direita: em que impressora imprime, qual maquininha usa, de onde saem os pedidos, PIN, último acesso e o que pode fazer. Editar, Desativar e Excluir ficam na ficha.',
      onde:'Configurações › Colaboradores' }
  ]},
  { id:'2026-12-17-tv-acabou-de-sair', data:'17/12/2026', itens:[
    { titulo:'Na TV, o pedido que acabou de sair fica em destaque', texto:'No Monitor de Pedidos, o último pedido pronto sobe para o topo da coluna Pronto, num cartão verde grande escrito "Acabou de sair", até sair o próximo. Vale em todos os visuais da TV.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos' }
  ]},
  { id:'2026-12-17-login-cadastro-atual', data:'17/12/2026', itens:[
    { titulo:'Maquininha ligada ao colaborador vale na hora', texto:'Ligou ou trocou a maquininha de um garçom ou caixa em Colaboradores? Na próxima cobrança ela já vem marcada, sem precisar sair e entrar nem fechar o aplicativo.',
      onde:'Entrada com PIN', perms:['usuarios'] }
  ]},
  { id:'2026-12-17-ver-nota-pdf', data:'17/12/2026', itens:[
    { titulo:'Ver a nota de compra inteira e baixar em PDF', texto:'Na nota de compra, o botão Ver nota abre a nota no formato do DANFE (fornecedor, itens, impostos e duplicatas), com Baixar PDF e Baixar XML. O escritório de contabilidade tem o mesmo botão na aba Compras.',
      onde:'Produtos › Estoque e Compras › Notas de compra', perms:['insumos','contas'] }
  ]},
  { id:'2026-12-16-menu-recolhido', data:'16/12/2026', itens:[
    { titulo:'Menu da esquerda novo, recolhido e com ícones novos', texto:'O menu ganhou a cor da marca e ícones novos. Ele fica recolhido, com o ícone e o nome curto de cada tela, e abre por cima ao passar o mouse. Prefere o menu sempre aberto? Toque no alfinete "Deixar aberto", no pé do menu.',
      onde:'Menu da esquerda' }
  ]},
  { id:'2026-12-16-cardapio-impressora-estacao', data:'16/12/2026', itens:[
    { titulo:'Cardápio digital: local obrigatório e ficha na impressora da estação', texto:'O pedido feito pelo cardápio digital imprime na impressora da estação (churrasqueira, bar, cozinha), como no app do garçom, mesmo quando quem pega o pedido é o computador de um caixa. E o cliente agora escolhe, obrigatoriamente, onde está (mesa, quiosque ou retirar no balcão).',
      onde:'Cardápio digital', perms:['caixa'] }
  ]},
  { id:'2026-12-16-monitor-prontos-max', data:'16/12/2026', itens:[
    { titulo:'Monitor de Pedidos: limite de nomes no Pronto', texto:'Com muitos pedidos prontos, os nomes passavam por cima dos Últimos que saíram. Agora o Pronto mostra no máximo 4 nomes (dá para mudar em Configurar) e os mais antigos passam para os Últimos que saíram, que mostram no máximo 4.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos › Configurar', perms:['config-sistema'] }
  ]},
  { id:'2026-12-16-garcom-recebe-fiado', data:'16/12/2026', itens:[
    { titulo:'Garçom autorizado recebe o fiado e desbloqueia a cota', texto:'No cadastro do garçom há a opção Pode receber fiado para desbloquear. No app, o titular bloqueado por fiado mostra Pagar para desbloquear: o garçom marcado cobra na maquininha, o fiado é baixado e a cota volta a pedir. Ninguém começa marcado.',
      onde:'Configurações › Colaboradores', perms:['usuarios'] }
  ]},
  { id:'2026-12-16-monitor-publicidade', data:'16/12/2026', itens:[
    { titulo:'Venda espaços de publicidade no Monitor de Pedidos', texto:'Novo em Configurar: Publicidade paga. São 5 espaços para anunciantes de fora (rodapé, coluna lateral, intervalo, chamado patrocinado e patrocinador do monitor), com cotas, tempo e preço por mês, e o cadastro de cada anunciante com logo, frase, QR e período do contrato. Sem anunciante no ar, a TV continua igual.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos › Configurar', perms:['config-sistema'] }
  ]},
  { id:'2026-12-16-monitor-anuncio-ali', data:'16/12/2026', itens:[
    { titulo:'Edite os anúncios da TV no próprio Configurar do Monitor', texto:'Em Anúncios na TV, Editar e Novo anúncio abrem o editor ali mesmo, embaixo do anúncio, sem ir para Marketing. Os Últimos que saíram ficam só o tempo que você escolher e depois somem. A tela cheia automática agora vale só para a TV do cliente.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos › Configurar', perms:['config-sistema'] }
  ]},
  { id:'2026-12-16-monitor-quatro-mais', data:'16/12/2026', itens:[
    { titulo:'Mais 4 visuais no Monitor de Pedidos e nome que atravessa a tela', texto:'Chegaram Brasa, Quadro de giz, Fliperama e Letreiro de cinema. Quando o pedido fica pronto, o nome sai de Preparando, atravessa a tela e pousa no Pronto. Na TV do cliente, o Monitor volta para a tela cheia sozinho, e a prévia do Configurar muda ao tocar em cada visual.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos › Configurar', perms:['config-sistema'] }
  ]},
  { id:'2026-12-16-monitor-configurar', data:'16/12/2026', itens:[
    { titulo:'Configurar do Monitor de Pedidos numa página só', texto:'Escolha o visual tocando na miniatura e veja a TV mudar na hora. Agora dá para trocar a animação de quando o pedido fica pronto, mostrar os últimos que saíram embaixo do Pronto e ligar ou desligar os anúncios da TV na mesma tela.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos › Configurar', perms:['config-sistema'] }
  ]},
  { id:'2026-12-16-monitor-visuais', data:'16/12/2026', itens:[
    { titulo:'Quatro visuais novos no Monitor de Pedidos', texto:'Escolha entre Lanchonete, Placar, Neon e Piscina do clube, além dos visuais de antes. Cada TV pode ter o seu. Preparando fica à esquerda, os prontos à direita, e a faixa de baixo passa os seus recados. O vídeo de propaganda continua.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos › Configurar', perms:['config-sistema'] }
  ]},
  { id:'2026-12-16-arrumar-salao', data:'16/12/2026', itens:[
    { titulo:'Arrume o salão arrastando as mesas', texto:'Em Mesas, o administrador toca em “Arrumar salão” e arrasta cada mesa para o lugar de verdade. Dá para escolher formato (quadrada, redonda ou comprida), cadeiras e área (Salão, Varanda, Piscina). O caixa e o garçom veem a planta, com uma aba por área.',
      onde:'Pedidos › Mesas › Arrumar salão' }
  ]},
  { id:'2026-12-16-mesa-dois-aparelhos', data:'16/12/2026', itens:[
    { titulo:'Mesa aberta em dois aparelhos vira uma só', texto:'Vale também para mesa com nome, como Mesa VIP. Se o caixa e o garçom abrirem a mesma mesa ao mesmo tempo, o primeiro pedido vai para a comanda aberta primeiro e a outra, vazia, sai. O garçom também só abre mesa com o caixa aberto.',
      onde:'Pedidos › Mesas', perms:['comandas'] }
  ]},
  { id:'2026-12-16-mapa-mesas', data:'16/12/2026', itens:[
    { titulo:'Mapa de mesas', texto:'As mesas cadastradas em Locais/Áreas aparecem desenhadas, com as cadeiras: branca é livre, roxa é ocupada (com o valor) e amarela é quando a conta já foi impressa ou enviada. Toque na livre para abrir a mesa (no clube, busca o sócio e a comanda dele fica na mesa); na ocupada, para ver os itens, lançar, imprimir ou fechar a conta. Mesas agora tem tela própria no menu, separada de Comandas (como a Ficha). No app do garçom, o card Mesa mostra o mesmo desenho.',
      onde:'Pedidos › Mesas' }
  ]},
  { id:'2026-12-16-tv-coluna-direita', data:'16/12/2026', itens:[
    { titulo:'Prontos numa coluna ao lado do vídeo', texto:'Durante o vídeo de propaganda, os prontos agora ficam numa coluna à direita, sem cobrir o vídeo: em cima, “Pode retirar” com o último pronto; embaixo, os outros. No fim do vídeo, a coluna cresce e o Monitor volta.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos', perms:['config-sistema','cupons'] }
  ]},
  { id:'2026-12-16-estoque-periodo', data:'16/12/2026', itens:[
    { titulo:'Relatório Estoque do Período', texto:'Novo relatório de estoque: saldo no começo, entradas, saídas e saldo no fim de cada produto e insumo, com valor em R$. Serve para o saldo de hoje ou de um dia passado. Filtra por período, produto, tipo, categoria e zerados, e exporta para Excel.',
      onde:'Relatórios › Estoque do Período', perms:['relatorios'] }
  ]},
  { id:'2026-12-16-tv-leve', data:'16/12/2026', itens:[
    { titulo:'Monitor de Pedidos mais leve na Smart TV', texto:'O vídeo de propaganda agora fica guardado na TV e toca sem pesar a memória (antes a TV podia travar ou recarregar). A Smart TV é reconhecida sozinha e usa o modo TV: fundo parado e confete mais leve, com a mesma festa do pronto. Dá para escolher em Configurar › Este aparelho.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos', perms:['config-sistema'] }
  ]},
  { id:'2026-12-16-garcom-cards-primeiro', data:'16/12/2026', itens:[
    { titulo:'App do garçom começa pelos cards', texto:'Ao abrir o app aparecem só Ficha, Mesa e Comanda. Ficha vai direto para os produtos; Mesa mostra só as mesas; Comanda mostra só as comandas. O ‹ no topo volta para os cards.',
      onde:'App do garçom' }
  ]},
  { id:'2026-12-15-tef-apps', data:'15/12/2026', itens:[
    { titulo:'TEF agora fica em Apps', texto:'A tela TEF (maquininhas, taxas e integração) saiu de Financeiro › Recebimentos e agora fica em Apps › TEF.',
      onde:'Apps › TEF', perms:['pagamentos'] }
  ]},
  { id:'2026-12-15-tv-video-fichas', data:'15/12/2026', itens:[
    { titulo:'Vídeo de propaganda na TV', texto:'Cadastre um anúncio do tipo Vídeo: ele toca em tela cheia no Monitor de Pedidos, no intervalo que você escolher (ex.: a cada 10 min).',
      onde:'Marketing › Promoções e cupons › Na TV', perms:['cupons'] },
    { titulo:'Monitor de Pedidos com número grande', texto:'Novo visual da TV do cliente: o último pronto ocupa a tela e embaixo aparece quem está preparando. Escolha em Configurar › Visual da TV.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos', perms:['config-sistema'] },
    { titulo:'Cards Ficha, Mesa e Cota no app do garçom', texto:'O app do garçom abre com os cards Ficha, Mesa e Cota. O administrador escolhe quais aparecem, por exemplo só Ficha num evento à vista. A ficha leva o número no papel e na TV.',
      onde:'Configurações › Configurações do Sistema › App do garçom' }
  ]},
  { id:'2026-12-15-delivery-venda', data:'15/12/2026', itens:[
    { titulo:'Pedido do iFood vira venda sozinho', texto:'O pedido aceito do iFood vai direto para a cozinha, sai na impressora e vira uma venda de delivery. Quando o pedido termina, toque em Receber na fila (pago no app: forma Pago no iFood). Se o app cancelar, a venda é cancelada e o estoque volta.',
      onde:'Apps › Delivery', perms:['delivery'] }
  ]},
  { id:'2026-12-15-delivery-ifood-teste', data:'15/12/2026', itens:[
    { titulo:'Fila do Delivery ligada ao iFood (em teste)', texto:'Os botões da fila agora falam com o iFood: aceitar, recusar com o motivo, marcar pronto e saiu para entrega. Os pedidos novos aparecem sozinhos em até 30 segundos. O aceite automático só acontece com o Commandah aberto em algum aparelho da loja.',
      onde:'Apps › Delivery', perms:['delivery'] }
  ]},
  { id:'2026-12-15-delivery-fila', data:'15/12/2026', itens:[
    { titulo:'Nova tela do Delivery', texto:'O Delivery virou a fila dos pedidos do iFood, da 99Food e da Keeta: separados por etapa, com a contagem para aceitar, o aplicativo na cor dele e o botão do próximo passo. A conexão com os aplicativos está chegando; por enquanto a tela mostra pedidos de exemplo.',
      onde:'Apps › Delivery', perms:['delivery'] }
  ]},
  { id:'2026-12-15-whatsapp-conectar', data:'15/12/2026', itens:[
    { titulo:'Conectar o WhatsApp oficial com o Facebook', texto:'Agora dá para ligar o número do WhatsApp Business da casa à API oficial da Meta por um assistente de 4 passos, sem QR: você entra com o Facebook, confirma no celular e o número fica pronto, com o celular funcionando junto. A tela WhatsApp avisa quando o número desconecta e quando o celular passa 10 dias sem abrir o WhatsApp Business.',
      onde:'Clientes › WhatsApp › Configurar WhatsApp › Conectar WhatsApp oficial', perms:['whatsapp'] }
  ]},
  { id:'2026-12-09-whatsapp-oficial', data:'09/12/2026', itens:[
    { titulo:'WhatsApp oficial: janela de 24 h, mensagens prontas e custo', texto:'No WhatsApp oficial (API da Meta), cada conversa mostra quanto tempo falta da janela de 24 h (verde, laranja ou cinza). Com a janela fechada, a caixa de texto dá lugar a Escolher modelo, e cada botão de Enviar para o cliente mostra o custo antes. O dono e o administrador veem o gasto do mês com a Meta, destravam o limite e leem os avisos de recebimento. Mensagem que a Meta não entrega mostra o motivo.', onde:'Clientes › WhatsApp', perms:['whatsapp'] },
    { titulo:'Configurar WhatsApp mostra a API oficial', texto:'Para quem usa o WhatsApp oficial da Meta, Configurar WhatsApp agora mostra o número, a qualidade, o limite diário, a situação das mensagens prontas (Aprovado, Em análise ou Recusado) e o limite do mês, que o administrador muda e destrava ali mesmo.', onde:'Clientes › WhatsApp › Configurar WhatsApp', perms:['whatsapp'] }
  ]},
  { id:'2026-12-14-escritorio-editar', data:'14/12/2026', itens:[
    { titulo:'Escritório com filtros e edição liberada por você', texto:'O painel do escritório ganhou filtro por período, forma de pagamento e caixa, e o Dia a dia mostra o que entrou e o que saiu por forma. Se você ligar Escritório pode editar, o escritório ajusta contas a pagar, compras e conferência; vendas e caixa seguem só leitura. Um botão mostra tudo o que ele mudou nos últimos 90 dias.',
      onde:'Tela do PIN › Escritório de contabilidade', perms:['config-sistema'] }
  ]},
  { id:'2026-12-14-esqueci-senha', data:'14/12/2026', itens:[
    { titulo:'Esqueci a senha', texto:'A tela de entrada ganhou o botão Esqueci a senha, embaixo do campo Senha. Chega um código de 6 números no e-mail; é só digitar o código e a senha nova. Vale também para o escritório de contabilidade e para a página do dono.',
      onde:'Tela de entrada › Esqueci a senha', perms:['config-sistema'] }
  ]},
  { id:'2026-12-13-anuncios-tv', data:'13/12/2026', itens:[
    { titulo:'Anúncios na TV pelo próprio sistema', texto:'Agora você cadastra os anúncios do Monitor de Pedidos e da TV da cozinha: um produto do cardápio (foto, nome e preço, com preço de promoção se quiser) ou uma arte pronta. Cada anúncio tem dias e horário, e a prévia mostra como fica na TV.',
      onde:'Marketing › Promoções e cupons › Na TV', perms:['cupons'] }
  ]},
  { id:'2026-12-11-monitor-promo-prontos', data:'11/12/2026', itens:[
    { titulo:'Propaganda do Monitor de Pedidos entra mais vezes', texto:'Agora a propaganda volta assim que não tem pedido esperando ou em preparo, igual ao Monitor de Cozinha. O nome que fica pronto ainda aparece com a animação antes de a propaganda voltar.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos', perms:['painel-senhas'] }
  ]},
  { id:'2026-12-11-garcom-por-garcom', data:'11/12/2026', itens:[
    { titulo:'Comanda separada por garçom no app', texto:'Em Já lançado, os itens da comanda aparecem agrupados por quem lançou. Toque no garçom para ver os itens dele; o Repetir continua em cada item.',
      onde:'App do garçom › Comanda › Já lançado' }
  ]},
  { id:'2026-12-11-monitor-promo-aberta', data:'11/12/2026', itens:[
    { titulo:'Monitor de Pedidos com promoções na cozinha aberta', texto:'Com a cozinha aberta e nenhum nome na TV, o Monitor de Pedidos passa as promoções com a faixa “Cozinha aberta”, igual ao Monitor de Cozinha.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos', perms:['painel-senhas'] }
  ]},
  { id:'2026-12-11-tv-acesa', data:'11/12/2026', itens:[
    { titulo:'TV do Monitor sempre acesa', texto:'O Monitor de Pedidos passa um vídeo invisível e sem som para a TV não entrar em descanso.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos', perms:['painel-senhas'] }
  ]},
  { id:'2026-12-11-monitor-leve', data:'11/12/2026', itens:[
    { titulo:'Monitor de Pedidos mais leve na TV', texto:'A animação do pedido pronto continua a mesma, mas ficou mais leve para o navegador da TV não travar. O Monitor também pede para a tela da TV ficar acesa. Para aparelho muito fraco, há a opção Leve em Configurar.',
      onde:'Apps › Telas e monitores › Monitor de Pedidos', perms:['painel-senhas'] }
  ]},
  { id:'2026-12-11-pagamento-por-hora', data:'11/12/2026', itens:[
    { titulo:'Pagamento de funcionário por hora', texto:'No pagamento de funcionário e na diária, digite a entrada e a saída: o sistema conta as horas (mesmo virando a noite) e o valor a pagar pelo valor da hora, que fica lembrado para cada pessoa. O valor ainda pode ser ajustado à mão.',
      onde:'Caixa › Novo lançamento', perms:['caixa'] }
  ]},
  { id:'2026-12-11-novidades-por-dia', data:'11/12/2026', itens:[
    { titulo:'Novidades separadas por dia', texto:'A janela do sino ficou mais curta: separa por dia (Hoje, Ontem), mostra só o título e o lugar de cada novidade e abre o texto ao tocar. O botão Ir para leva direto à tela. Aparecem os últimos 7 dias; Ver mais antigas mostra o resto.', onde:'Sino embaixo da logo' }
  ]},
  { id:'2026-12-11-tef-maquininhas', data:'11/12/2026', itens:[
    { titulo:'Maquininhas e TEF numa tela só', texto:'As maquininhas saíram do menu e agora ficam na tela TEF. Numa página só: a lista das maquininhas com as taxas, se recebem pela TEF e o Em uso para desligar sem apagar; embaixo, quem recebe (ConnectTEF, Pix) e os ajustes. Para ligar ou trocar o código da TEF de uma maquininha, toque em Editar.', onde:'Financeiro › Recebimentos › TEF', perms:['pagamentos'] }
  ]},
  { id:'2026-12-11-areas-b', data:'11/12/2026', itens:[
    { titulo:'Locais mostram quanto são usados e podem ser desligados', texto:'Em Locais e Áreas aparece quantos pedidos cada local teve em 30 dias, com filtro por Mesas, Espaços e Quiosques. Desligue o local que não usa: ele some da lista do garçom sem apagar. Adicionar vários cria Mesa 1 até Mesa 80 de uma vez. Quem Levou também tem Em uso, e nas Estações a saída (Imprimir, Tela ou Os dois) se escolhe na própria linha.', onde:'Configurações › Áreas e impressão', perms:['config-sistema'] }
  ]},
  { id:'2026-12-11-horario-um-lugar', data:'11/12/2026', itens:[
    { titulo:'Horário da Cozinha num lugar só', texto:'O Horário da Cozinha saiu das abas de Configurações do Sistema. Ele fica em Configurações › Áreas e impressão, junto de Estações e Impressoras.', onde:'Configurações › Áreas e impressão › Horário da Cozinha', perms:['config-sistema'] }
  ]},
  { id:'2026-12-11-impressoras-nova', data:'11/12/2026', itens:[
    { titulo:'Impressoras mostram se está tudo imprimindo', texto:'A tela de Impressoras mostra no alto se está tudo imprimindo. Se alguma área parou, aparece o motivo e o que fazer. Embaixo, O que imprime onde mostra cada área, a impressora, o computador e a última ficha, com Testar e Trocar. Computadores, fila, modelo da ficha e avançado ficam em botões.', onde:'Configurações › Impressoras', perms:['config-sistema'] }
  ]},
  { id:'2026-12-11-backup-novo', data:'11/12/2026', itens:[
    { titulo:'Backup mostra se seus dados estão protegidos', texto:'A tela de Backup mostra no alto quando foi o último backup automático. Baixar uma cópia e as fotos ficam em dois botões. Recuperar dados agora é feito pelo suporte, a partir do backup automático, para nenhuma venda de hoje se perder.', onde:'Configurações › Backup', perms:['config-sistema'] }
  ]},
  { id:'2026-12-11-erros-sistema', data:'11/12/2026', itens:[
    { titulo:'Erros do Sistema mais fácil de entender', texto:'O placar mostra quantos erros de verdade, quantos avisos e quantos aparelhos tiveram problema. Cada tipo vira um cartão com a explicação, quantas vezes aconteceu e o botão que resolve. Mandar para o suporte abre o WhatsApp com o resumo.', onde:'Configurações › Erros do Sistema', perms:['logs'] }
  ]},
  { id:'2026-12-11-sem-fila-eventos', data:'11/12/2026', itens:[
    { titulo:'Fila de Eventos saiu do menu', texto:'A Fila de Eventos não era usada pelo sistema e saiu de Configurações. Erros do Sistema continua no mesmo lugar.', onde:'Configurações › Dados e registros', perms:['logs'] }
  ]},
  { id:'2026-12-11-ajuda-nova', data:'11/12/2026', itens:[
    { titulo:'Ajuda nova: busca, Central de Ajuda e WhatsApp', texto:'A tela de Ajuda ficou mais simples. Escreva a dúvida na busca, abra todos os tópicos da Central de Ajuda ou fale com o suporte pelo WhatsApp. As folhas do Caixa, do Garçom e da Cozinha continuam lá para imprimir.', onde:'Ajuda' }
  ]},
  { id:'2026-12-11-assinatura-isento', data:'11/12/2026', itens:[
    { titulo:'Minha Assinatura também para quem não paga mensalidade', texto:'Quem usa o Commandah sem mensalidade agora vê a mesma tela nova da Minha Assinatura, só para consulta: plano, adicionais inclusos, histórico e dados para a nota. Para mudar o plano, fale com o Commandah.', onde:'Configurações › Minha Assinatura', perms:['config-sistema'] }
  ]},
  { id:'2026-12-11-minha-assinatura', data:'11/12/2026', itens:[
    { titulo:'Minha Assinatura: trocar de plano, adicionais e cancelar', texto:'Minha Assinatura ganhou um menu à esquerda. Em Plano, subir libera na hora e cobra só a diferença até o vencimento; descer vale no próximo vencimento. Em Adicionais, liga e desliga NFC-e, WhatsApp e TEF. Também tem o histórico de pagamentos com recibo, trocar ou tirar o cartão, os dados para a nota e o cancelamento, que vale no fim do mês pago.', onde:'Configurações › Minha Assinatura', perms:['config-sistema'] }
  ]},
  { id:'2026-12-11-diagnostico', data:'11/12/2026', itens:[
    { titulo:'Diagnóstico mostra o que está errado e como corrigir', texto:'Em Diagnóstico de Serviços, o placar em cima mostra quantos itens há para corrigir, quantos recomendados e quantos certos. Cada problema vira um cartão com os registros errados, como corrigir e um botão que leva direto ao lugar: abrir a ficha técnica do produto, acertar o estoque, limpar pedido solto da cozinha (com PIN de administrador) ou fazer o backup.', onde:'Configurações › Diagnóstico de Serviços', perms:['diagnostico'] }
  ]},
  { id:'2026-12-11-ficha-compacta', data:'11/12/2026', itens:[
    { titulo:'TV da cozinha faz propaganda quando não há pedido', texto:'No Modo TV, com a cozinha aberta e nenhum pedido na tela, a TV passa as imagens das promoções com a faixa “Cozinha aberta · Peça pelo garçom ou no caixa”. Chegou pedido, as imagens saem na hora. Sem imagens cadastradas, a logo aparece numa placa clara.', onde:'Monitor de Cozinha › Modo TV', perms:['cozinha'] },
    { titulo:'Ficha mostra 1/2, 2/2 ao lado da mesa', texto:'Quando o pedido tem mais de uma ficha na mesma estação, cada uma mostra ao lado da mesa a posição dela: 1/2, 2/2 e assim por diante. Na impressora Bematech da cozinha a ficha ficou mais curta: sem o nome da estação, sem linhas em branco e com menos papel no fim.', onde:'Fichas das estações' },
    { titulo:'Cobrança para conferir avisa no sino', texto:'Cobrança paga na maquininha sem venda, com valor diferente ou paga duas vezes aparece no sino, com o botão Abrir Cobranças. O aviso pelo WhatsApp do clube deixa de ser usado.', onde:'Sino embaixo da logo e Financeiro › Cobranças', perms:['conferir-pagamentos'] },
  ]},
  { id:'2026-12-11-ficha-maquininha', data:'11/12/2026', itens:[
    { titulo:'Fichas impressas na maquininha do garçom', texto:'Para eventos: o garçom cobra na maquininha e, depois de aprovado, as fichas saem nela mesma, uma para cada produto. Ligue em Cadastros › Colaboradores › Imprimir as fichas na maquininha.', perms:['config-sistema'] },
  ]},
  { id:'2026-12-11-ficha-tv', data:'11/12/2026', itens:[
    { titulo:'Ficha nova: mesa, cliente e cota em destaque', texto:'A ficha das estações agora traz a mesa em letra grande no topo, o nome do cliente e a cota numa caixa. Os acompanhamentos, os copos e a observação de cada item vêm juntos numa caixa embaixo dele, e o “0 copos” saiu. O jeito antigo continua em Modelo da ficha › Produtos › Modelo › Clássico.', onde:'Configurações › Impressoras › Modelo da ficha', perms:['config-sistema'] },
    { titulo:'Garçom escolhe: fichas tudo junto ou uma por item', texto:'No app do garçom, ao revisar o pedido, escolha como as fichas saem: tudo junto numa ficha ou uma ficha por item. A escolha fica guardada no celular. Na cozinha, cada item continua saindo numa ficha.', onde:'App do garçom › Revisar' },
    { titulo:'Monitor da cozinha numera pedidos da mesma mesa', texto:'Quando há mais de um pedido da mesma comanda ou da mesma mesa na tela, cada cartão mostra 1/2, 2/2 e assim por diante antes do nome, na ordem em que chegaram.', onde:'Pedidos › Monitor de Cozinha' },
    { titulo:'TV com promoções quando a cozinha fecha', texto:'Com a cozinha fechada, a TV passa as promoções do clube, uma a cada 5 segundos, com a faixa “Cozinha fechada” embaixo. Depois da última, o aviso ocupa a tela toda por 15 segundos. O logo agora aparece inteiro, numa placa clara.', onde:'Monitor de Pedidos e Monitor de Cozinha no Modo TV' }
  ]},
  { id:'2026-12-10-kds-cores', data:'10/12/2026', itens:[
    { titulo:'Monitor da cozinha com cartões coloridos pelo tempo', texto:'Cada pedido ganha a cor do tempo de espera: azul é novo (até 5 min), verde a partir de 5 min, laranja a partir de 10 e vermelho a partir de 20. Na TV, o fundo fica azul-escuro para ler de longe.', onde:'Pedidos › Monitor de Cozinha', perms:['cozinha'] }
  ]},
  { id:'2026-12-10-sino', data:'10/12/2026', itens:[
    { titulo:'Novidades no sino, embaixo da logo', texto:'As novidades não abrem mais sozinhas ao entrar. O sino embaixo da logo mostra quantas você ainda não viu; toque nele para ler. Ao lado fica o seu nome: toque para bloquear ou trocar de usuário.', onde:'Menu lateral, embaixo da logo' }
  ]},
  { id:'2026-12-10-pin-comanda-local', data:'10/12/2026', itens:[
    { titulo:'Cancelar comanda com item na cozinha pede PIN de administrador', texto:'Cancelar a comanda inteira, quando algum item já foi para a cozinha, agora pede o PIN de um administrador, como o cancelar item. Sem nada enviado, cancela como antes.', onde:'Comandas › Mais Opções › Cancelar comanda', perms:['comandas'] },
    { titulo:'Mesa / Local com busca em todo lugar', texto:'O campo Mesa / Local da comanda e o local do Delivery agora vêm em branco: digite o começo do nome ou o número da mesa e toque no local na lista.', onde:'Comandas e Delivery', perms:['comandas'] }
  ]},
  { id:'2026-12-10-pin-cozinha-local', data:'10/12/2026', itens:[
    { titulo:'Tirar item que já foi para a cozinha pede PIN de administrador', texto:'Cancelar ou diminuir a quantidade de um item já enviado para a cozinha agora pede o PIN de um administrador, na própria janela. Item ainda pendente sai como antes. O nome de quem autorizou fica no histórico.', onde:'Comandas › comanda aberta', perms:['comandas'] },
    { titulo:'Ficha: local de entrega em branco, com busca', texto:'Na Ficha, o local de entrega vem em branco. Digite o começo do nome ou o número da mesa e toque no local na lista. Sem escolher, continua retirar no balcão.', onde:'Ficha', perms:['balcao'] }
  ]},
  { id:'2026-12-11-wa-comprovante', data:'11/12/2026', itens:[
    { titulo:'Comprovante pelo WhatsApp: dar baixa e desbloquear', texto:'Quando um cliente com fiado manda foto ou PDF pela conversa, aparece uma faixa verde no topo com o botão Dar baixa e desbloquear. Confira o Pix no app do banco antes: o botão abre o pagamento do fiado já com o valor e o Pix, e pagando tudo o cliente fica liberado.', onde:'Clientes › WhatsApp', perms:['contas','receber-fiado'] }
  ]},
  { id:'2026-12-10-pagina-dono', data:'10/12/2026', itens:[
    { titulo:'Página do dono: o estabelecimento no celular', texto:'Em app.commandah.com.br/dono o dono vê, de longe e sem PIN, quanto vendeu hoje até agora, comandas abertas, cancelamentos, descontos, estornos, caixa, formas de pagamento, mais vendidos, venda por garçom e os últimos 7 dias. Entra com a conta dona. Pode liberar gerentes, só para olhar, com um código; o gerente entra com o aplicativo autenticador.', onde:'app.commandah.com.br/dono', perms:['config-sistema'] }
  ]},
  { id:'2026-12-09-endereco-app', data:'09/12/2026', itens:[
    { titulo:'O sistema mudou para app.commandah.com.br', texto:'O endereço do sistema agora é app.commandah.com.br. Cada aparelho muda sozinho e leva o que já estava configurado (caixa deste computador, TV, impressora e quem entrou por último). Troque o atalho dos favoritos e da tela inicial do celular.', onde:'Todos os aparelhos' }
  ]},
  { id:'2026-12-09-colaborador-a', data:'09/12/2026', itens:[
    { titulo:'Cadastro do colaborador numa página só', texto:'Novo e Editar colaborador agora mostram tudo numa página, em 4 partes: Quem é, Como entra, No trabalho e Ligar e desligar. O nome, o perfil e a situação aparecem no alto, e o Salvar fica sempre no rodapé.', onde:'Configurações › Colaboradores', perms:['usuarios'] }
  ]},
  { id:'2026-12-09-qr-local', data:'09/12/2026', itens:[
    { titulo:'Conta pelo WhatsApp volta a sair em imagem', texto:'Com a internet fraca, a conta da comanda e a cobrança do fiado às vezes saíam só em texto, sem a imagem e sem o QR do Pix. O QR agora é gerado pelo próprio sistema, sem depender de outro site.', onde:'Clientes › WhatsApp', perms:['whatsapp'] }
  ]},
  { id:'2026-12-09-tv-cozinha', data:'09/12/2026', itens:[
    { titulo:'TV da cozinha entra sozinha no Monitor de Cozinha', texto:'No cadastro do colaborador do perfil Cozinha, a opção TV que entra sozinha agora escolhe a tela: Monitor de Cozinha (preparos) ou Monitor de Pedidos (TV do cliente). Depois do primeiro PIN, a TV volta sozinha para essa tela a cada atualização.', onde:'Configurações › Colaboradores', perms:['usuarios'] }
  ]},
  { id:'2026-12-08-parcial-tef-garcom', data:'08/12/2026', itens:[
    { titulo:'Receber parcial vai para a maquininha', texto:'No Receber parcial, débito, crédito e Pix agora pedem a maquininha (a do colaborador ou a do caixa já vem marcada). Com a maquininha integrada, o valor vai direto para ela e o parcial só entra na comanda depois de aprovado.', onde:'Comandas › Receber parcial', perms:['caixa','comandas'] },
    { titulo:'Garçom não vê produto fora da Comanda Mobile', texto:'O celular do garçom mostrava todos os produtos, mesmo os com Comanda Mobile desmarcado no cadastro (como os pacotes vendidos só no caixa). Agora esses produtos não aparecem para ele.', onde:'App do garçom', perms:['produtos','comandas'] }
  ]},
  { id:'2026-12-08-robo-codigo', data:'08/12/2026', itens:[
    { titulo:'Verificação "não sou robô" explica quando falha', texto:'Na tela de entrada, se a verificação não passar no aparelho, aparece o código do erro, o que fazer e o botão Tentar de novo.', onde:'Tela de entrada', perms:['config-sistema'] }
  ]},
  { id:'2026-12-08-whatsapp-enviar', data:'08/12/2026', itens:[
    { titulo:'WhatsApp: mandar tudo para o cliente com um toque', texto:'Na conversa de um cliente, o painel da direita agora se chama Enviar para o cliente: conta da comanda, cobrança do fiado, última nota fiscal, extrato do mês, cardápio, Pix de outro valor e foto ou PDF. Cada um abre uma prévia antes de mandar.', onde:'Clientes › WhatsApp', perms:['whatsapp'] }
  ]},
  { id:'2026-12-08-monitor-fixo', data:'08/12/2026', itens:[
    { titulo:'TV do Monitor de Pedidos não pede mais o PIN a cada atualização', texto:'No cadastro do colaborador do perfil Cozinha há a opção Só Monitor de Pedidos, entra sozinho. Ligada, esse colaborador só vê o Monitor e, depois do primeiro PIN na TV, ela volta sozinha para o Monitor sempre que o sistema atualiza.', onde:'Configurações › Colaboradores', perms:['usuarios'] }
  ]},
  { id:'2026-12-08-ficha-tecnica', data:'08/12/2026', itens:[
    { titulo:'Ficha técnica guarda o insumo trocado', texto:'Em produto com Controlar estoque ligado, trocar o insumo ou a quantidade na ficha técnica e salvar voltava para o insumo de antes. Agora a ficha nova fica e o controle por quantidade é desligado, com aviso. Na ficha, o insumo criado pelo controle de estoque aparece marcado “estoque do produto”: ele fica em Estoque dos produtos, não em Insumos.', onde:'Produtos › Cadastro do produto › Ficha Técnica', perms:['produtos'] }
  ]},
  { id:'2026-12-08-sem-internet', data:'08/12/2026', itens:[
    { titulo:'O caixa continua vendendo sem internet', texto:'Se a internet cair, o computador do caixa segue vendendo: Ficha, Comandas, Caixa e impressão deste computador. Uma faixa amarela avisa no alto e as vendas ficam guardadas nele; quando a internet volta, sobem sozinhas e a faixa fica verde. A ficha sai com o número normal, a nota fiscal é emitida quando a internet voltar e entra com o PIN quem já entrou neste computador nos últimos 3 dias (o administrador só entra com internet). Toque em Ver na faixa para abrir as Vendas guardadas.', onde:'Faixa no alto da tela › Ver', perms:['caixa','config-sistema'] }
  ]},
  { id:'2026-12-08-implantacao', data:'08/12/2026', itens:[
    { titulo:'Implantação em tela cheia, uma pergunta por vez', texto:'Estabelecimento novo agora configura tudo numa tela só, como o pedido pelo QR da mesa: uma pergunta por tela, Voltar no alto e Próximo passo embaixo. O número de mesas pode ser digitado. Os primeiros passos seguem na mesma tela, e não mais por cima do Caixa. Para voltar, use Implantação no menu.', onde:'Implantação (estabelecimento novo)', perms:['config-sistema'] },
  ]},
  { id:'2026-12-08-entrada-limpa', data:'08/12/2026', itens:[
    { titulo:'Tela de entrada mais limpa', texto:'A tela onde o dono entra com e-mail e senha ficou mais curta: o nome aparece só no logo, o título é Entrar e o Começar teste grátis fica logo abaixo, separado por uma linha.', onde:'Tela de entrada', perms:['config-sistema'] }
  ]},
  { id:'2026-12-08-menu-lateral', data:'08/12/2026', itens:[
    { titulo:'Menu da esquerda mais curto', texto:'Produtos em falta saiu do menu da esquerda e agora fica em Produtos (continua também no Monitor de Cozinha). Os ajustes do caixa ficam só em Configurações, na seção Caixa das Configurações do Sistema.', onde:'Produtos › Produtos em falta' }
  ]},
  { id:'2026-12-08-notas-fila', data:'08/12/2026', itens:[
    { titulo:'Notas de compra em fila pelo que falta fazer', texto:'As notas pendentes agora ficam em grupos: Conferir, Contabilidade, Pagar e Dar entrada no estoque, cada um com quantas notas e o total. Cada nota tem um botão para a próxima etapa. As abas ganharam Concluídas e Tratadas fora, e a situação da busca automática fica no fim da barra de botões.', onde:'Produtos › Estoque e Compras › Notas de compra', perms:['contas','insumos'] }
  ]},
  { id:'2026-12-08-clientes', data:'08/12/2026', itens:[
    { titulo:'Clientes em grupos pela última visita', texto:'A lista de clientes mostra quem veio nos últimos 7 dias, nos últimos 30, quem sumiu há mais de 30 dias e quem nunca comprou, com quanto cada um gastou no mês. No grupo dos sumidos, Chamar todos no WhatsApp deixa a mensagem pronta. No alto: clientes ativos, quem veio no mês, sumidos e aniversariantes.', onde:'Clientes' }
  ]},
  { id:'2026-12-08-conta-corrente', data:'08/12/2026', itens:[
    { titulo:'Conta Corrente em grupos pelo atraso', texto:'O fiado agora aparece em grupos: Mais de 60 dias, 31 a 60 dias e Até 30 dias, cada um com o total. Cada cliente mostra há quantos dias deve e tem Cobrar e Receber na própria linha. Tocar no cliente abre a janela com o saldo, o histórico, o estorno e Lançar fiado.', onde:'Financeiro › Conta Corrente (Fiado)', perms:['contas','receber-fiado'] }
  ]},
  { id:'2026-12-08-contas-receber', data:'08/12/2026', itens:[
    { titulo:'Contas a Receber mostra quando o dinheiro cai', texto:'A tabela de 14 colunas virou uma agenda: as vendas entram sozinhas, juntas por forma e maquininha, nos grupos Cai hoje, Próximos 7 dias, Mais adiante e Já caiu, cada um com o total líquido. No alto, o resumo do que cai e das taxas do mês. Conferir mostra os pedidos de cada crédito; receita lançada à mão tem o botão Recebi.', onde:'Financeiro › Contas a Receber', perms:['contas'] }
  ]},
  { id:'2026-12-08-teste-gratis', data:'08/12/2026', itens:[
    { titulo:'Teste grátis de 14 dias', texto:'Quem ainda não é cliente agora cria o estabelecimento sozinho, em Começar teste grátis, e usa tudo por 14 dias. Uma pílula no alto mostra quantos dias faltam; em Minha Assinatura dá para escolher o plano e pagar. Quando o teste acaba, os dados ficam salvos e dá para consultar os relatórios até pagar. Quem já é cliente não vê nada diferente.', onde:'Tela de entrada e Configurações › Minha Assinatura', perms:['config-sistema'] }
  ]},
  { id:'2026-12-08-nota-busca', data:'08/12/2026', itens:[
    { titulo:'Busca do produto na nota não some mais', texto:'Ao lançar uma nota de compra, o que você digitou para achar o produto continua lá quando você muda a quantidade. E quando a busca acha um nome só, ele já fica escolhido.', onde:'Produtos › Estoque e Compras › Notas de compra', perms:['insumos','contas'] }
  ]},
  { id:'2026-12-08-nota-compra-b', data:'08/12/2026', itens:[
    { titulo:'Nota de compra mais fácil de lançar', texto:'Ao abrir uma nota de compra, os itens ficam à esquerda em cartões curtos: o que já está ligado mostra só o que entra no estoque e o custo, e o botão Trocar abre as opções. À direita ficam o total, o pagamento, o resumo do que o Confirmar vai fazer e o botão Confirmar nota. O campo do escritório fica recolhido no fim do quadro.', onde:'Produtos › Estoque e Compras › Notas de compra', perms:['insumos','contas'] }
  ]},
  { id:'2026-12-07-menu-limpo', data:'07/12/2026', itens:[
    { titulo:'Menu sem itens repetidos', texto:'Promoções, Fidelidade e Cupons viraram um item só, Promoções e cupons, com as três abas dentro. Alterar com NFe saiu do menu: o XML da nota entra pelo Importar XML de Notas de compra. Ajustes do Caixa abre a nova seção Caixa das Configurações do Sistema. As janelas de senha, NFC-e, privacidade, assinatura e novidades ganharam o mesmo visual das outras.', onde:'Menu', perms:['cupons','insumos','config-sistema','senha-propria'] }
  ]},
  { id:'2026-12-07-celular-cartoes', data:'07/12/2026', itens:[
    { titulo:'Telas que apertavam no celular, arrumadas', texto:'No celular, Agendados, Fila de Eventos, Erros do Sistema e Diagnóstico de Serviços mostram cada item como um cartão, sem precisar arrastar a tela para o lado. Agendados mostra os pedidos por dia. Backup e Ajuda ficam em blocos, um embaixo do outro. No computador nada mudou.', onde:'No celular' }
  ]},
  { id:'2026-12-07-abertura-leve', data:'07/12/2026', itens:[
    { titulo:'Sistema abre ainda mais rápido', texto:'Além das vendas, cada aparelho agora guarda os produtos, as configurações, os clientes e o fiado, e ao abrir busca só o que mudou. Em Wi-Fi fraco a diferença aparece mais. O histórico de estoque é buscado quando você abre a tela dele. Trocar/reconfigurar este aparelho apaga a cópia.', onde:'Ao abrir o sistema' }
  ]},
  { id:'2026-12-07-listas-padrao', data:'07/12/2026', itens:[
    { titulo:'Listas de cadastro do mesmo jeito', texto:'Estações, Origens de Pedido, Colaboradores, Locais/Áreas, Quem Levou e Contas Bancárias agora têm a mesma arrumação: busca, Opções e Novo no alto, Editar e Excluir em cada linha e o total embaixo. No celular, cada linha vira um cartão. Numeração de Pedidos virou um formulário simples, com Voltar e Salvar embaixo.', onde:'Configurações', perms:['estacoes','origens','usuarios','locais','quemlevou','config-sistema','contascategorias'] }
  ]},
  { id:'2026-12-07-janelas-cobranca', data:'07/12/2026', itens:[
    { titulo:'Janelas de cobrança mais claras', texto:'Cobrar por Pix, Mandar cobrança pelo WhatsApp e Cobrar todos mostram o cliente e o valor grandes no alto. O Copiar fica dentro de cada campo. No Cobrar todos, os números (clientes, a receber e tempo na fila) ficam no topo, os dias viram botões e cada devedor mostra a situação na frente do nome: Na fila, Link pronto, Sem telefone ou Erro.', onde:'Financeiro › Conta Corrente', perms:['contas','receber-fiado','whatsapp'] }
  ]},
  { id:'2026-12-07-relatorios-molde', data:'07/12/2026', itens:[
    { titulo:'Relatórios todos do mesmo jeito', texto:'Os relatórios agora têm a mesma arrumação: filtros na coluna da esquerda, com os atalhos Hoje, Ontem, 7 dias, 30 dias, Mês e Mês anterior (tocar já pesquisa), os números do período no topo e a tabela embaixo. O botão Filtros esconde a coluna; no celular a tabela vira lista.', onde:'Relatórios', perms:['relatorios','relatorios-gerencia','logs'] }
  ]},
  { id:'2026-12-07-cobranca-pix-mp', data:'07/12/2026', itens:[
    { titulo:'Cobrança do fiado com o Pix do Mercado Pago', texto:'A cobrança do fiado pelo WhatsApp leva a comanda (consumo, conta anterior e total) e o Pix do Mercado Pago, com QR e copia e cola. Cada cobrança tem o seu código: quando o cliente paga, a baixa entra no fiado sozinha. A chave Pix fixa só vai quando não há Mercado Pago.', onde:'Financeiro › Conta Corrente › Cobrar por Pix / Mandar cobrança', perms:['contas','whatsapp'] }
  ]},
  { id:'2026-12-06-pix-automatico', data:'06/12/2026', itens:[
    { titulo:'Cobrar por Pix aparece sozinho', texto:'Com o Mercado Pago cadastrado, o Cobrar por Pix e o Cobrar todos já aparecem na Conta Corrente, sem precisar escolher nada em Qual atende cada uso. Com mais de um fornecedor de Pix, a escolha continua lá.', onde:'Financeiro › Conta Corrente', perms:['receber-fiado'] }
    ,{ titulo:'Um Delivery só', texto:'Em Apps fica um Delivery só: os pedidos do iFood, 99Food e outros parceiros (em breve). Meu Delivery saiu; Mapas e Bina foram para Ferramentas.', onde:'Apps › Delivery' }
  ]},
  { id:'2026-12-06-cobrar-atrasados', data:'06/12/2026', itens:[
    { titulo:'Cobrar todos: só quem deve há mais de 7 dias', texto:'Em Financeiro › Conta Corrente, o Cobrar todos agora escolhe só quem deve há mais de X dias (vem 7). Com o WhatsApp do Commandah conectado, as mensagens entram numa fila e saem sozinhas das 8h às 21h, no ritmo que não bloqueia o número. Não precisa deixar a tela aberta.', onde:'Financeiro › Conta Corrente › Cobrar todos', perms:['receber-fiado'] }
  ]},
  { id:'2026-12-06-assinatura', data:'06/12/2026', itens:[
    { titulo:'Minha Assinatura', texto:'Veja o plano, o valor e o vencimento da mensalidade do Commandah e pague por Pix ou deixe cobrando todo mês no cartão.', onde:'Configurações › Minha Assinatura', perms:['config-sistema'] },
  ]},
  { id:'2026-12-06-planos', data:'06/12/2026', itens:[
    { titulo:'Selo do plano no menu', texto:'O que não faz parte do plano do estabelecimento continua no menu com o selo Plano Salão, Plano Clube ou Adicional. Tocar mostra como liberar. Nada é apagado.', onde:'Menu · Ajuda › O que cada plano libera', perms:['config-sistema'] },
  ]},
  { id:'2026-12-06-imprimir-conta', data:'06/12/2026', itens:[
    { titulo:'Conta impressa com o preço de cada produto', texto:'Quando o cliente pede a conta, o Imprimir da comanda sai com cada produto, a quantidade, o preço de cada um (2 x R$ 8,00 = R$ 16,00) e o total. No app do garçom, a comanda ganhou o botão Imprimir conta.', onde:'Comanda › Imprimir · App do garçom › Comanda' },
  ]},
  { id:'2026-12-06-whatsapp-ritmo', data:'06/12/2026', itens:[
    { titulo:'WhatsApp com ritmo para não bloquear o número', texto:'Conta e cobrança para quem não escreveu nas últimas 24 horas saem no máximo 1 a cada 2 minutos e 15 por hora. O que passar disso entra na fila e sai sozinho, com a hora avisada na tela. Para quem escreveu, nada muda.', onde:'Mandar conta pelo WhatsApp', perms:['whatsapp'] },
    { titulo:'Aviso quando o WhatsApp desconecta', texto:'Se o número sair sem ninguém pedir (pelo celular ou por bloqueio), aparece uma faixa no topo até reconectar, com o atalho para ler o QR de novo ou usar o chip reserva.', onde:'Topo do sistema', perms:['whatsapp'] },
  ]},
  { id:'2026-12-05-assistente-implantacao', data:'05/12/2026', itens:[
    { titulo:'Assistente de implantação para estabelecimentos novos', texto:'Quem cria um estabelecimento novo responde 3 passos (como atende, como recebe e como fala com o cliente) e recebe uma lista de primeiros passos feita para o plano contratado e para as respostas. Estabelecimentos que já usam o sistema não veem nada novo.', onde:'Primeiro acesso de um estabelecimento novo' },
  ]},
  { id:'2026-12-05-abertura-rapida', data:'05/12/2026', itens:[
    { titulo:'Sistema abre mais rápido', texto:'Cada aparelho guarda uma cópia das vendas e, ao abrir, busca só o que mudou desde a última vez, em vez de baixar o histórico inteiro. Se algo não bater com o servidor, baixa tudo de novo sozinho. Trocar de estabelecimento apaga a cópia.', onde:'Abertura do sistema' },
  ]},
  { id:'2026-12-05-cor-roxa', data:'05/12/2026', itens:[
    { titulo:'Sistema com as cores do Commandah', texto:'Botões, destaques e a moldura passaram do verde para o roxo da marca, no sistema e no cardápio digital. O estabelecimento continua trocando o logotipo e o nome; a escolha de cor saiu das Configurações.', onde:'Todas as telas' },
  ]},
  { id:'2026-12-05-menu-reorganizado', data:'05/12/2026', itens:[
    { titulo:'Menu reorganizado: cada assunto num lugar só', texto:'Financeiro › Recebimentos junta Formas de Pagamento, Maquininhas, TEF, Pix Online, Cobranças e Conferência. Financeiro › Fiscal junta NFC-e, Cupons Fiscais e Exportar para o Contador. Apps › Delivery junta Delivery, Meu Delivery, Mapas e Bina. Notas de compra e Fornecedores ficam em Produtos › Estoque e Compras. Nenhuma função mudou, só o caminho.', onde:'Menu' },
    { titulo:'Atalhos novos', texto:'Caixa › Ajustes do Caixa (administrador) e Configurações › Horário da Cozinha. O WhatsApp se configura pelo botão Configurar WhatsApp dentro da própria tela; Logs foi para Relatórios › Auditoria.', onde:'Caixa, Configurações, WhatsApp' },
  ]},
  { id:'2026-12-05-garcom-repetir', data:'05/12/2026', itens:[
    { titulo:'Repetir item no app do garçom', texto:'Na comanda aberta no celular, cada item lançado tem o botão Repetir: monta o mesmo pedido (tamanho, opções e pessoa) e vai para a confirmação, onde dá para mudar a quantidade antes de enviar.', onde:'App do garçom › Comanda' },
  ]},
  { id:'2026-12-05-funcionarios-ordenar', data:'05/12/2026', itens:[
    { titulo:'Link do Mercado Pago na cobrança do fiado', texto:'A cobrança do fiado pelo WhatsApp (pelo botão ou sozinha ao fechar no fiado) agora leva o link do Mercado Pago junto da comanda e do Pix. Pago pelo link, a baixa entra sozinha.', onde:'WhatsApp › cobrança do fiado' },
    { titulo:'Funcionário paga como qualquer cliente', texto:'Na comanda do funcionário dá para receber em dinheiro, Pix, cartão ou qualquer forma ligada, no caixa ou no app do garçom. "Conta do colaborador" continua mandando para a conta dele (descontada do salário).', onde:'Comanda › Pagamento' },
    { titulo:'Aba Funcionários nas comandas', texto:'As comandas de clientes do tipo Funcionário ficam numa aba separada da lista de comandas. No cadastro do cliente, o tipo "Colaborador" passou a se chamar "Funcionário".', onde:'Pedidos › Mesas/Comandas' },
    { titulo:'Uma comanda aberta por pessoa', texto:'Antes de abrir uma comanda (caixa, app do garçom ou cardápio), o sistema confere no servidor se a pessoa já tem uma aberta em outro aparelho e abre a dela.', onde:'Comandas e app do garçom' },
    { titulo:'Ordenar qualquer tabela pela coluna', texto:'Em relatórios e cadastros, clique no título da coluna: 1º clique crescente, 2º decrescente, 3º volta à ordem original.', onde:'Relatórios e cadastros' },
  ]},
  { id:'2026-12-05-compra-ja-paga', data:'05/12/2026', itens:[
    { titulo:'Nota de compra: "Já paguei" ou "Pagar depois"', texto:'No Pagamento da nota ou da compra sem nota, escolha "Já paguei" (com a data) ou "Pagar depois". Sem escolher, a compra não é lançada. Antes, escolher só a forma e a conta deixava a conta em aberto em Contas a Pagar.', onde:'Financeiro › Notas de compra › Pagamento' },
  ]},
  { id:'2026-12-05-central-ajuda', data:'05/12/2026', itens:[
    { titulo:'Central de Ajuda', texto:'Passo a passo de todas as telas do Commandah, com busca e assuntos numerados, em commandah.com.br/ajuda. Abre também pelo botão "Abrir a Central de Ajuda" na tela Ajuda.', onde:'Ajuda › Central de Ajuda' },
  ]},
  { id:'2026-12-05-estoque-ao-vivo', data:'05/12/2026', itens:[
    { titulo:'Produto que volta ao estoque aparece sem sair da Ficha', texto:'Quando o estoque de um produto é lançado em outro aparelho, ele volta a aparecer na Ficha e no Novo pedido da comanda em até 10 segundos, sem precisar sair e lançar o pedido de novo. Os produtos já escolhidos continuam no pedido.', onde:'Ficha e Novo pedido' },
  ]},
  { id:'2026-12-05-cozinha-item', data:'05/12/2026', itens:[
    { titulo:'Fichas da cozinha item por item', texto:'Na impressora da cozinha cada item sai numa ficha própria, uma por unidade (2 porções = 2 fichas). As outras estações (bar, churrasqueira) continuam como antes.', onde:'Impressão das fichas' },
  ]},
  { id:'2026-12-05-fiado-credito', data:'05/12/2026', itens:[
    { titulo:'Adicionar e remover crédito na Conta Corrente', texto:'Na Conta Corrente (fiado) há dois botões novos. "Adicionar crédito": o cliente deixa um valor adiantado, com a forma de pagamento (entra no caixa), e ele abate sozinho nas próximas compras. "Remover crédito" (administrador): tira o crédito lançado, até o valor que o cliente tem, sem mexer no caixa.', onde:'Financeiro › Conta Corrente (fiado)' },
  ]},
  { id:'2026-12-05-garcom-fiado', data:'05/12/2026', itens:[
    { titulo:'Pagar o fiado e pedir mais pelo app do garçom', texto:'No app do garçom, ao pagar o fiado do cliente bloqueado, "Sim, adicionar produtos" abre os produtos no próprio app (antes voltava para as comandas). No Cobrar aparecem os produtos e o fiado em aberto, e tudo passa de uma vez na maquininha: o pedido vai para a cozinha e o fiado é baixado.', onde:'App do garçom › cliente bloqueado › Pagar' },
  ]},
  { id:'2026-12-05-ficha-nome', data:'05/12/2026', itens:[
    { titulo:'Nome do cliente avulso na Ficha', texto:'O nome digitado na Ficha agora fica gravado no pedido e sai no Monitor de Cozinha, na ficha impressa e na TV do Monitor de Pedidos. Antes ele ia como observação e aparecia "Cliente avulso".', onde:'Ficha (balcão)' },
  ]},
  { id:'2026-12-05-dividir-tef', data:'05/12/2026', itens:[
    { titulo:'Pagar a parte e pedir mais na mesma passada', texto:'No Dividir por produto, antes de receber a parte o sistema pergunta se a pessoa vai pedir mais alguma coisa. "Sim" abre o Novo pedido da comanda; confirmado, a divisão volta com o que ela consumiu e o pedido novo marcados, e tudo passa de uma vez na maquininha.', onde:'Comanda › Fechar › Mais opções › Dividir por produto' },
    { titulo:'Pagar o fiado e levar mais alguma coisa', texto:'Ao receber o fiado (pelo Pagar do cliente bloqueado ou pela Conta do Cliente), o sistema pergunta se o cliente vai levar mais alguma coisa. "Sim" abre a Ficha com o cliente: os produtos e o fiado passam juntos, de uma vez, na maquininha.', onde:'Pagamento do fiado' },
    { titulo:'Dividir a conta pela maquininha integrada', texto:'No "Dividir por produto", cada pessoa paga só o que consumiu e a parte dela vai direto para a maquininha (débito, crédito ou Pix). A parte só entra na comanda depois de aprovada.', onde:'Comanda › Fechar › Mais opções › Dividir por produto' },
  ]},
  { id:'2026-12-05-mercado-pago', data:'05/12/2026', itens:[
    { titulo:'Fiado por Pix com o Mercado Pago', texto:'Em Configurações › Recebimentos dá para ligar o Mercado Pago (Access Token de produção da conta do estabelecimento). Depois, "Cobrar por Pix" na Conta do Cliente manda pelo WhatsApp o link com o Pix do saldo; quando o cliente paga, a baixa entra no fiado sozinha.', onde:'Configurações › Recebimentos e Conta do Cliente', perms:['contas'] },
  ]},
  { id:'2026-12-05-fiado-maquininha-todos', data:'05/12/2026', itens:[
    { titulo:'Fiado e venda vão para a maquininha também sem vínculo', texto:'No pagamento (inclusive a baixa do fiado pela cota), as maquininhas aparecem para todos. Quem está ligado a uma maquininha já a tem marcada; os demais tocam na maquininha para mandar o valor direto para ela, ou seguem sem escolher. Em Conta do Cliente, o sistema pergunta para qual maquininha mandar.', onde:'Pagamento e Conta do Cliente' },
  ]},
  { id:'2026-12-05-pin-ao-publicar', data:'05/12/2026', itens:[
    { titulo:'Fiado pago direto na maquininha', texto:'No pagamento do fiado em cartão ou Pix, o valor vai direto para a maquininha ligada ao colaborador ou ao caixa. O pagamento só entra na conta do cliente depois de aprovado; bandeira e NSU ficam no extrato.', onde:'Financeiro › Conta do Cliente › Registrar pagamento' },
    { titulo:'Trocar a forma de pagamento errada', texto:'Em Recebimentos (Pedidos e Fiado), o administrador pode trocar a forma de um pedido ou de um pagamento de fiado lançado errado. Não troca o que foi pago na maquininha integrada, pagamento parcial nem pedido com nota fiscal autorizada.', onde:'Relatórios › Recebimentos (Pedidos e Fiado)', perms:['contas'] },
    { titulo:'Maquininha só para quem está ligado a ela', texto:'A escolha da maquininha só aparece (e é obrigatória) para o colaborador com maquininha no cadastro ou no computador do caixa ligado a uma maquininha. Para os demais, o pagamento em cartão segue sem escolher.', onde:'Pagamento e app do garçom', perms:['caixa','comandas'] },
    { titulo:'Versão nova pede o PIN de novo', texto:'Quando sai uma atualização, todos os aparelhos reiniciam sozinhos e voltam para a tela do PIN. Quem estiver lançando um pedido, com janela aberta ou esperando a maquininha termina antes: o aparelho reinicia logo depois.', onde:'Todos os aparelhos' }
  ]},
  { id:'2026-12-05-taxa-bandeira', data:'05/12/2026', itens:[
    { titulo:'Taxa por bandeira', texto:'No cadastro da maquininha, abra "Taxas por bandeira" e copie a tabela da Stone (débito, crédito e 2x a 12x de cada bandeira). Na venda passada pela maquininha integrada (TEF), vale a taxa da bandeira do cartão. Em branco, vale a taxa geral.', onde:'Financeiro › Organização de Contas › Maquininhas', perms:['config-sistema'] },
    { titulo:'Copiar as taxas de outra maquininha', texto:'No cadastro da maquininha, "Copiar as taxas de" puxa a tabela inteira de outra (ex.: as 2 Stones). Confira e salve.', onde:'Financeiro › Organização de Contas › Maquininhas', perms:['config-sistema'] },
    { titulo:'Mudar a quantidade de item já enviado', texto:'Na comanda, o item já enviado ganhou o botão Quantidade (lápis). Aumentar manda a diferença para a cozinha; diminuir tira só a parte que sai, devolve o estoque e corrige o Monitor.', onde:'Comanda › item enviado', perms:['comandas'] },
    { titulo:'Segunda via na Stone', texto:'Na cobrança automática pela maquininha (TEF), depois de aprovado a Stone pergunta se imprime a segunda via.', onde:'Pagamento na maquininha integrada', perms:['caixa','comandas'] },
    { titulo:'Escolher a impressora da comanda', texto:'Na janela "Onde imprimir a comanda?" cada impressora aparece com a bolinha de marcar e a escolhida fica destacada.', onde:'Comanda › Imprimir', perms:['comandas'] },
    { titulo:'Maquininha não é mais obrigatória', texto:'Quem não tem maquininha ligada (no colaborador ou no caixa) não precisa escolher uma para fechar no cartão: a venda usa a taxa geral da forma.', onde:'Pagamento e app do garçom', perms:['caixa','comandas'] }
  ]},
  { id:'2026-12-05-telas-estilo-agenda', data:'05/12/2026', itens:[
    { titulo:'Maquininha do garçom', texto:'No cadastro do colaborador, escolha em "Maquininha deste colaborador" a que fica com ele. No pagamento dele ela já vem marcada.', onde:'Configurações › Equipe e acesso › Colaboradores', perms:['usuarios'] },
    { titulo:'Maquininha fixa no caixa', texto:'No cadastro da maquininha, escolha em "Fica no caixa" o caixa onde ela fica. No computador desse caixa ela já vem marcada no pagamento; dá para trocar na hora.', onde:'Financeiro › Organização de Contas › Maquininhas', perms:['config-sistema'] },
    { titulo:'Fornecedor no "Compra sem nota" sem duplicar', texto:'Pesquise o fornecedor pelo nome ou CPF/CNPJ. Se não aparecer, toque em Cadastrar ali mesmo. A leitura do recibo não cria mais fornecedor repetido.', onde:'Financeiro › Notas de compra › Compra sem nota', perms:['contas','insumos'] },
    { titulo:'Menu Opções e janela do produto', texto:'O menu Opções dos produtos fecha ao clicar fora. A janela do produto não fecha mais ao clicar fora dela: feche pelo X ou por Cancelar.', onde:'Cadastros › Produtos', perms:['produtos'] },
    { titulo:'Contas a Pagar com filtros e cara nova',
      texto:'As contas agora aparecem em grupos: Vencidas, Vence hoje, Próximos 7 dias e Mais adiante, cada grupo com o total. As abas Em aberto, Pagas e Tudo, a pesquisa e a categoria filtram de verdade. O botão Pagar de cada conta já abre com "pago" marcado.',
      onde:'Contas a Pagar', perms:['contas'] },
    { titulo:'Relatório dos Caixas mais fácil de ler e com pesquisa',
      texto:'Um grupo por dia e uma linha por turno, com o vendido e se o caixa bateu, sobrou ou faltou. Ver abre as transações do turno. A pesquisa procura cliente, cota, para quem foi o pagamento, forma ou valor e já mostra os turnos que têm.',
      onde:'Relatórios › Caixa › Relatório dos Caixas', perms:['relatorios-gerencia'] },
    { titulo:'Notas de compra com filtros',
      texto:'No topo, quantas notas faltam conferir, lançar na contabilidade, pagar e dar entrada no estoque; tocar num deles filtra. Abas de situação, período da emissão e pesquisa por fornecedor, número, CNPJ ou valor. Cada nota mostra as 4 etapas e o botão da próxima.',
      onde:'Notas de compra', perms:['contas','insumos'] },
    { titulo:'Escrever o nome do produto para achar na lista',
      texto:'Ao ligar um item da nota a um produto de revenda (ou a um insumo), digite o nome, inteiro ou em pedaços, e a lista mostra só os que batem. Enter ou tocar no nome escolhe.',
      onde:'Notas de compra › abrir a nota › itens', perms:['contas','insumos'] },
    { titulo:'Trocar o nome da maquininha no TEF',
      texto:'Cada maquininha da lista do TEF ganhou o botão Renomear. O nome novo vale também em Maquininhas.',
      onde:'Configurações › Módulos › TEF', perms:['config-sistema'] },
    { titulo:'"+ Abrir comanda" sempre à vista no celular',
      texto:'No app do garçom o botão ficava escondido embaixo da tela até rolar até o fim. Agora fica sempre no rodapé.',
      onde:'App do garçom', perms:['comandas'] }
  ]},
  { id:'2026-12-05-garcom-maquininha', data:'05/12/2026', itens:[
    { titulo:'Garçom cobra na maquininha integrada',
      texto:'No app do garçom, ao escolher crédito, débito ou Pix e marcar uma maquininha ativada no TEF, o valor vai sozinho para a maquininha. A venda só fecha depois de aprovada. Maquininha sem TEF continua como antes.',
      onde:'App do garçom › Cobrar', perms:['comandas'] }
  ]},
  { id:'2026-12-05-ficha-por-impressora', data:'05/12/2026', itens:[
    { titulo:'Ficha diferente para cada impressora',
      texto:'Em Modelo da ficha agora há uma aba para cada impressora. Ela usa o Padrão até você tocar em Personalizar esta impressora; aí a cozinha, a churrasqueira, o bar e o caixa podem sair cada um do seu jeito. Dá para copiar de outra impressora ou voltar ao Padrão.',
      onde:'Configurações › Impressoras › Modelo da ficha', perms:['config-sistema'] },
    { titulo:'Observação maior e preço total na linha',
      texto:'Escolha o tamanho da observação do item e da observação do pedido (normal, um pouco maior ou 2x). O preço na linha pode sair como total ou detalhado (10 x 8,00 = 80,00), e dá para pôr uma linha entre os produtos.',
      onde:'Configurações › Impressoras › Modelo da ficha', perms:['config-sistema'] },
  ] },
  { id:'2026-12-05-ux-pagamento', data:'05/12/2026', itens:[
    { titulo:'Pagamento mais limpo',
      texto:'Na janela de Pagamento, CPF na nota, cupom, desconto, rachar e dividir por produto ficaram em "Mais opções". O campo Associado aparece sozinho quando você escolhe Fiado (na comanda de sócio ele continua à vista).',
      onde:'Comandas e Ficha › Pagamento', perms:['caixa','comandas'] },
    { titulo:'Cardápio Digital: desligar pede confirmação',
      texto:'O botão "Desligar o cardápio" foi para o fim da fila, em vermelho, e agora pergunta antes de tirar o cardápio das mesas.',
      onde:'Apps › Cardápio Digital', perms:['config-sistema'] },
  ] },
  { id:'2026-12-05-seguranca-cardapio', data:'05/12/2026', itens:[
    { titulo:'Cardápio pelo celular: código de 6 números',
      texto:'O código que o sócio recebe no WhatsApp para pedir pelo cardápio agora tem 6 números (eram 4), e o sistema limita quantos códigos podem ser pedidos de um mesmo lugar. Fica mais difícil alguém pedir na cota de outra pessoa.',
      onde:'Cardápio digital (QR da mesa)' },
  ] },
  { id:'2026-12-04-tef-padrao', data:'04/12/2026', itens:[
    { titulo:'TEF com menu ao lado, como as Configurações',
      texto:'Apps › TEF agora tem um menu à esquerda: Maquininhas, Fornecedores, Qual atende cada uso, No caixa e Avisos. Em Maquininhas, cada maquininha aparece numa linha com a situação (Ativada ou Não ativada) e o botão "Ativar pela maquininha" na própria linha, além de Trocar e Desativar. O cadastro do fornecedor (ConnectTEF) não tem mais os códigos das maquininhas.',
      onde:'Apps › TEF', perms:['config-sistema'] },
  ] },
  { id:'2026-12-04-tef-em-apps', data:'04/12/2026', itens:[
    { titulo:'Recebimentos agora ficam em Apps › TEF',
      texto:'A tela onde se cadastra a ConnectTEF, o Pix do banco e o link de cartão, e onde se ativa cada maquininha, saiu de Configurações e agora abre em Apps › TEF.',
      onde:'Apps › TEF', perms:['config-sistema'] },
  ] },
  { id:'2026-12-04-maquininhas-grade', data:'04/12/2026', itens:[
    { titulo:'Maquininhas em grade, como os outros cadastros',
      texto:'Financeiro › Maquininhas virou uma grade com pesquisa, Editar, Desativar e Nova maquininha, uma coluna por forma (taxa e dias) e a coluna TEF, que mostra se a maquininha está ativada. Na janela de editar, cada forma é uma linha (faz, taxa e dias), as taxas do parcelado ficam embaixo e tudo cabe numa tela, com "Maquininha ativa" no fim.',
      onde:'Financeiro › Maquininhas', perms:['pagamentos'] },
  ] },
  { id:'2026-12-04-relatorio-caixas-padrao', data:'04/12/2026', itens:[
    { titulo:'Relatório dos Caixas igual aos outros relatórios',
      texto:'As Opções de Pesquisa ficam à esquerda (Hoje, Ontem, Últimos 7 e 30 dias, Mês Atual, De, Até e Caixa) e o geral de todos os caixas à direita, com os turnos e as transações embaixo. Atualizar, Exportar CSV (uma linha por transação) e Imprimir ficam no alto.',
      onde:'Relatórios › Caixa › Relatório dos Caixas', perms:['relatorios'] },
  ] },
  { id:'2026-12-04-cobrancas-padrao', data:'04/12/2026', itens:[
    { titulo:'Cobranças com Opções de Pesquisa à esquerda',
      texto:'Em Cobranças, os filtros (período com atalhos Hoje, Ontem, 7 e 30 dias e Mês Atual, Situação, Forma e Origem) ficam na coluna à esquerda, como nos relatórios. Atualizar e Exportar planilha ficam no alto. Na Conta Corrente, "Cobrar por Pix" e "Cobrar todos" ganharam ícone.',
      onde:'Financeiro › Cobranças e Conta Corrente (Fiado)', perms:['conferir-pagamentos'] },
  ] },
  { id:'2026-12-04-voltar-navegador', data:'04/12/2026', itens:[
    { titulo:'Voltar do navegador não sai mais do sistema',
      texto:'O botão voltar do navegador e o gesto de voltar do celular agora fazem o mesmo que o voltar do sistema: fecham a janela aberta, voltam para a parte anterior da tela ou para a tela anterior. Não saem mais do Commandah.',
      onde:'Todas as telas' },
  ] },
  { id:'2026-12-04-botao-excluir', data:'04/12/2026', itens:[
    { titulo:'Botão Excluir nos cadastros',
      texto:'Produtos, Observações, Categorias, Perguntas, Insumos, Clientes, Fornecedores, Categoria de Contas e Contas a Pagar ganharam o botão Excluir na barra, ao lado do Editar. Marque a linha e toque em Excluir. As travas continuam: categoria com produto, insumo em ficha técnica e cliente com saldo ou comanda aberta não são excluídos.',
      onde:'Cadastros e Financeiro', perms:['produtos','contas','pagamentos'] },
  ] },
  { id:'2026-12-04-cardapio-celular', data:'04/12/2026', itens:[
    { titulo:'Cardápio digital mais fácil de tocar no celular',
      texto:'Os botões Voltar, fechar, menos e mais do cardápio digital ficaram do tamanho de um dedo. A busca e a observação do pedido não dão mais zoom sozinhas no iPhone, e a pergunta da mesa fica no meio da tela, sem rolar à toa.',
      onde:'Cardápio digital (QR da mesa)' },
  ] },
  { id:'2026-12-04-totem-tela-estreita', data:'04/12/2026', itens:[
    { titulo:'Totem em tela pequena',
      texto:'Em tablet pequeno ou celular, o título e os botões Tela cheia e Cancelar do totem passam para a linha de baixo, em vez de o Cancelar ficar cortado. O totem também deixa de sugerir nomes digitados por clientes anteriores.',
      onde:'Totem de autoatendimento' },
  ] },
  { id:'2026-12-04-cobrar-na-maquininha', data:'04/12/2026', itens:[
    { titulo:'O caixa manda o valor para a maquininha',
      texto:'Com a opção ligada, ao escolher a forma (débito, crédito, Pix ou vale), a maquininha e as parcelas e tocar em Adicionar ou Confirmar, o valor vai sozinho para a maquininha ativada. A tela mostra "Aguardando na maquininha" e a parte só entra quando ela aprovar, com bandeira e NSU. Recusou: aparece o motivo. Se a maquininha não responder, dá para lançar sem integração, como antes.',
      onde:'Apps › TEF › No caixa', perms:['config-sistema'] },
    { titulo:'Permite parcelar e juros do parcelado',
      texto:'Em Configurações do sistema, "Permite parcelar" escolhe se o crédito pode ser parcelado; desligado, o crédito é só à vista. No cadastro de cada maquininha, "Juros do parcelado" diz se a casa paga (sem juros para o cliente) ou se o cliente paga (com juros): nesse caso a taxa usada é a do crédito à vista.',
      onde:'Configurações do sistema e Financeiro › Maquininhas', perms:['config-sistema','pagamentos'] },
  ] },
  { id:'2026-12-04-relatorio-caixas', data:'04/12/2026', itens:[
    { titulo:'Relatório dos Caixas',
      texto:'Em Relatórios › Caixa › Relatório dos Caixas, o administrador vê o geral de todos os caixas (vendas, fiado recebido, sangrias, pagamentos, contado e diferença) e, em cada turno, cada transação: venda com cliente e forma, sangria, pagamento com para quem e recebimento de fiado. O operador vê em Caixa › Fechamentos anteriores só os turnos que ele mesmo fechou, com as transações; o caixa de outra pessoa não aparece.',
      onde:'Relatórios › Caixa e Caixa › Fechamentos anteriores' },
  ] },
  { id:'2026-12-04-notas-todas', data:'04/12/2026', itens:[
    { titulo:'Notas de compra abrem em Todas',
      texto:'A aba Todas veio para a frente de Pendentes e já vem marcada sempre que você abre Notas de compra.',
      onde:'Financeiro › Notas de compra' },
  ] },
  { id:'2026-12-03-cardapio-cor-da-marca', data:'03/12/2026', itens:[
    { titulo:'Cardápio digital com a cor do estabelecimento',
      texto:'O cardápio digital passa a usar a cor de destaque escolhida em Configurações › cores, no claro e no escuro. Cor clara demais é escurecida para o texto continuar legível. Sem cor escolhida, fica o verde de sempre.',
      onde:'Cardápio digital' },
  ] },
  { id:'2026-12-03-admin-pergunta-imprimir', data:'03/12/2026', itens:[
    { titulo:'Administrador escolhe se imprime',
      texto:'Com um administrador logado, ao lançar um pedido aparece "Imprimir as fichas?": Imprimir ou Não imprimir. O pedido entra na comanda e na tela da cozinha do mesmo jeito. Caixa e garçom seguem imprimindo direto.',
      onde:'Novo pedido, Ficha, adição rápida e pagamento' },
  ] },
  { id:'2026-12-03-cozinha-desfazer', data:'03/12/2026', itens:[
    { titulo:'Cozinha: Desfazer a última ação',
      texto:'Depois de tocar em Pronto ou Iniciar preparo, aparece embaixo a barra "Desfazer" por 2 minutos. Tocou errado? Desfazer devolve o pedido para onde estava. E o Retornar do detalhe do pedido agora traz o cartão de volta para Em preparo.',
      onde:'Monitor da cozinha' },
  ] },
  { id:'2026-12-03-monitor-calmo', data:'03/12/2026', itens:[
    { titulo:'Monitor de Pedidos: animação calma',
      texto:'Em Configurar, "Animação do pedido pronto" ganhou a opção Calma: o nome aparece e some devagar, sem clarão, raios, tremor nem confete, e o fundo fica parado. Aparelho configurado para reduzir movimento usa a calma sozinho.',
      onde:'Monitor de Pedidos › Configurar' },
  ] },
  { id:'2026-12-03-garcom-busca', data:'03/12/2026', itens:[
    { titulo:'Garçom: busca sem fechar o teclado e "Costuma pedir"',
      texto:'Na lista de produtos, cada letra digitada fechava o teclado (principalmente depois de ir à revisão e voltar). Agora dá para digitar direto. E o que o cliente já pediu aparece primeiro na busca e em "Costuma pedir", logo abaixo da busca; um toque soma no pedido.',
      onde:'App do garçom › Novo pedido' },
  ] },
  { id:'2026-12-03-ativar-maquininha', data:'03/12/2026', itens:[
    { titulo:'Ativar a maquininha pelo QR Code',
      texto:'No recebimento da ConnectTEF, cada maquininha tem o botão "Ativar pela maquininha". Ele mostra um QR Code: na maquininha, abra o app Connect TEF, toque em Vincular PDV e leia o QR. O código da maquininha entra sozinho.',
      onde:'Configurações › Integrações › Recebimentos', perms:['config-sistema'] },
  ] },
  { id:'2026-12-03-whatsapp-sem-o-nove', data:'03/12/2026', itens:[
    { titulo:'WhatsApp chega para quem nunca conversou com a casa',
      texto:'O código do cardápio digital e os avisos do fiado (consumo liberado, conta) não chegavam para quem nunca tinha mandado mensagem para a casa: o WhatsApp registra muitos celulares sem o 9. Agora o sistema descobre o número certo antes de enviar. Celular sem WhatsApp mostra o aviso para conferir o cadastro.',
      onde:'Cardápio digital, fiado e Mandar conta' },
  ] },
  { id:'2026-12-03-fiado-por-pix', data:'03/12/2026', itens:[
    { titulo:'Cobrar o fiado por link de Pix',
      texto:'Com um recebimento de Pix ativo, a Conta Corrente ganha "Cobrar por Pix": gera um link de 3 dias com o saldo do cliente, para mandar pelo WhatsApp. Quando o cliente paga, a baixa entra no fiado sozinha e ele desbloqueia. Sem Pix ativo, tudo fica como antes.',
      onde:'Financeiro › Conta Corrente', perms:['receber-fiado'] },
  ] },
  { id:'2026-12-04-recebimentos', data:'04/12/2026', itens:[
    { titulo:'Recebimentos integrados (preparação)',
      texto:'Nova tela para cadastrar o fornecedor de recebimento (maquininha integrada, Pix, link de pagamento) e a tela Cobranças para acompanhar e conferir. Os fornecedores entram aos poucos: o primeiro será a ConnectTEF, para as maquininhas L400 da Rede e P2 da Stone.',
      onde:'Configurações › Integrações › Recebimentos', perms:['config-sistema'] },
  ] },
  { id:'2026-12-03-conta-e-forma-na-nota', data:'03/12/2026', itens:[
    { titulo:'De qual conta sai o pagamento',
      texto:'Cadastre as contas da casa (Itaú, Sicoob, Cofre…) em Financeiro › Contas Bancárias. Ao lançar uma nota de compra, escolha a forma de pagamento (Pix, boleto, cartão, dinheiro…) e a conta, mesmo que ainda não tenha pago. Na próxima nota do mesmo fornecedor elas já vêm escolhidas.',
      onde:'Financeiro › Contas Bancárias; Notas de compra; Contas a Pagar', perms:['contas'] },
  ] },
  { id:'2026-12-03-fichas-no-novo-pedido', data:'03/12/2026', itens:[
    { titulo:'Fichas: tudo junto ou uma por item, sempre à vista no Novo pedido',
      texto:'Na etapa Entrega do Novo pedido da comanda, a linha "Fichas" mostra Tudo junto ou Uma por item. Uma por item separa cada item e cada unidade (2 cervejas + 1 batata = 3 fichas). A escolha fica guardada neste aparelho. Caixa e administrador.',
      onde:'Comandas › Novo pedido' },
  ] },
  { id:'2026-12-03-escala-visual', data:'03/12/2026', itens:[
    { titulo:'Letras e cantos no mesmo padrão em todas as telas',
      texto:'Textos que estavam com 15 px passaram para 16 px (tabelas para 14 px), e os cantos arredondados seguem os mesmos três tamanhos em todo o sistema. Selos e barras de progresso ficaram bem redondos.',
      onde:'Sistema inteiro' },
  ] },
  { id:'2026-12-03-acessibilidade-lote1', data:'03/12/2026', itens:[
    { titulo:'Botões mais fáceis de tocar',
      texto:'Na tela de entrada, o campo do nome e a lista de pessoas ficaram um pouco mais altos, e no iPhone a tela não dá mais zoom ao tocar no campo. Os atalhos de período em Contas (Hoje, Ontem…) ficaram mais fáceis de acertar.',
      onde:'Tela de entrada e Contas' },
  ] },
  { id:'2026-12-03-pagamento-sem-forma', data:'03/12/2026', itens:[
    { titulo:'Forma de pagamento sempre escolhida na hora',
      texto:'Ao fechar a comanda (e na Ficha e no delivery), nenhuma forma vem marcada: escolha Dinheiro, Crédito, Débito, Pix ou outra antes de confirmar. Sem escolher, o pagamento não é lançado. Com mais de uma forma, escolha a forma de cada parte.',
      onde:'Comandas › Pagamento', perms:['caixa'] },
  ] },
  { id:'2026-12-03-rolagem-ate-o-fim', data:'03/12/2026', itens:[
    { titulo:'Lista de produtos até o fim no celular',
      texto:'No app do garçom e no cardápio digital, os últimos produtos da lista ficavam escondidos atrás da barra de baixo. Agora a lista rola até o último produto.',
      onde:'App do garçom e cardápio digital' },
  ] },
  { id:'2026-12-03-nota-tratar-no-sistema', data:'03/12/2026', itens:[
    { titulo:'Trazer uma nota "tratada fora" para o sistema',
      texto:'Nota emitida antes da data de início fica só para consulta. Agora o administrador abre a nota e clica em "Tratar no sistema": só ela passa a ficar pendente para conferir, dar entrada no estoque e lançar as contas. As outras continuam tratadas fora.',
      onde:'Estoque › Notas de compra › abrir a nota', perms:['config-sistema'] },
  ] },
  { id:'2026-12-03-notas-pela-chave', data:'03/12/2026', itens:[
    { titulo:'Lançar nota de compra pela chave',
      texto:'Nota que não chegou sozinha: em Notas de compra, "Lançar pela chave" e digite ou bipe os 44 números do papel da nota. O sistema busca a nota completa, com os itens, e ela entra na lista para conferir.',
      onde:'Estoque › Notas de compra', perms:['insumos'] },
  ] },
  { id:'2026-12-03-nfce-emprestados', data:'03/12/2026', itens:[
    { titulo:'Itens emprestados ficam fora da nota fiscal',
      texto:'Produto com CFOP 5908 (caixa térmica, Marinex emprestado) não entra na NFC-e: a nota sai com os outros itens da comanda. A lista de CSOSN do cadastro ganhou o 101.',
      onde:'Produtos › Editar › aba Fiscal', perms:['produtos'] },
  ] },
  { id:'2026-12-03-notas-entrada-busca', data:'03/12/2026', itens:[
    { titulo:'Notas de compra chegam sozinhas',
      texto:'Em Notas de compra voltaram o botão "Buscar agora" e a chave "Busca automática": com ela ligada, as notas emitidas contra o CNPJ do estabelecimento chegam sozinhas a cada 2 horas, sem precisar importar o XML.',
      onde:'Notas de compra', perms:['contas'] },
  ] },
  { id:'2026-12-03-cardapio-passo', data:'03/12/2026', itens:[
    { titulo:'Cardápio do QR em passo a passo',
      texto:'Ao ler o QR, o cliente confirma a mesa, diz se é sócio (cota e código no WhatsApp) ou visitante (nome), escolhe na lista com fotos (bebida pergunta quantos copos) e vai ao pagamento. Sócio marca na cota; Pix e cartão pelo celular chegam em breve. Sócio com conta em aberto vê a comanda e não pede.',
      onde:'Cardápio do QR', perms:['caixa'] },
    { titulo:'Pedido do cardápio sai igual ao do garçom',
      texto:'O pedido feito pelo celular do cliente vai para a cozinha e para as impressoras pela mesma regra do app do garçom: ficha por estação, quantidade de copos, observação do pedido e "levar junto".',
      onde:'Cardápio do QR', perms:['caixa'] },
  ] },
  { id:'2026-12-03-escritorio-notas-situacao', data:'03/12/2026', itens:[
    { titulo:'Escritório de contabilidade: notas separadas por situação',
      texto:'A aba "Notas fiscais" agora separa Autorizadas, Canceladas e Rejeitadas, com a quantidade de cada uma. Abre nas autorizadas (as notas válidas, transmitidas e aceitas pela SEFAZ), com a chave de acesso e o protocolo. As rejeitadas mostram o motivo. O botão "Baixar XML (.zip)" continua igual.',
      onde:'commandah.com.br/?escritorio › Notas fiscais' },
  ] },
  { id:'2026-12-03-cupom-lista', data:'03/12/2026', itens:[
    { titulo:'Produtos do cupom alinhados',
      texto:'Na edição do cupom, a lista de categorias e produtos com desconto ficou alinhada: caixinha à esquerda, nome ao lado e categoria à direita.',
      onde:'Marketing › Promoções e cupons', perms:['cupons'] },
  ] },
  { id:'2026-12-02-monitor-fecha', data:'02/12/2026', itens:[
    { titulo:'Monitor de Pedidos fecha junto com a cozinha',
      texto:'Fora do Horário da Cozinha e sem pedido em preparo, a TV mostra só o logo e quando a cozinha abre de novo.',
      onde:'Monitor de Pedidos' },
  ] },
  { id:'2026-12-02-imprimir-comanda-fiado', data:'02/12/2026', itens:[
    { titulo:'Imprimir a comanda do fiado',
      texto:'Na Conta Corrente (Fiado), cada fiado tem o botão Imprimir comanda, também dentro de Ver comanda. Sai com os itens, o total e a forma de pagamento.',
      onde:'Financeiro › Conta Corrente (Fiado)', perms:['contas','receber-fiado'] },
  ] },
  { id:'2026-12-02-troco-na-tela', data:'02/12/2026', itens:[
    { titulo:'Troco na tela do pagamento',
      texto:'Digite o valor que o cliente entregou em "Valor desta forma" e o troco aparece na hora. Ao confirmar, uma janela mostra o troco até alguém tocar em OK.',
      onde:'Pagamento', perms:['caixa','balcao','comandas','delivery'] },
  ] },
  { id:'2026-12-02-login-cadastro', data:'02/12/2026', itens:[
    { titulo:'Colaborador apagado e criado de novo',
      texto:'O aparelho que ainda tinha o cadastro antigo agora atualiza a lista e pede para escolher o nome de novo.',
      onde:'Tela do PIN' },
    { titulo:'Aviso certo quando o login não alcança o servidor',
      texto:'Se o PIN não pôde ser conferido, a tela diz isso em vez de "PIN incorreto", e o motivo fica em Erros do Sistema.',
      onde:'Tela do PIN' },
  ] },
  { id:'2026-12-02-dividir-conta', data:'02/12/2026', itens:[
    { titulo:'Dividir a conta por produto',
      texto:'No Pagamento da comanda, toque em Dividir por produto e marque só o que a pessoa consumiu. A parte dela é recebida na hora e a comanda cobra só o que falta.',
      onde:'Comandas › Pagamento', perms:['comandas'] },
    { titulo:'Monitor de Pedidos só com a cozinha',
      texto:'A TV do cliente mostra só os pedidos da estação Cozinha.',
      onde:'Monitor de Pedidos' },
  ] },
  { id:'2026-12-02-trocar-tipo', data:'02/12/2026', itens:[
    { titulo:'Trocar entre Produto e Produto por Tamanho',
      texto:'Selecione o produto e toque em Trocar tipo. O preço, a ficha, o código de barras e o estoque vão junto.',
      onde:'Produtos', perms:['produtos'] },
  ] },
  { id:'2026-12-02-sem-impressao', data:'02/12/2026', itens:[
    { titulo:'Colaborador que só lança, sem imprimir',
      texto:'Desmarque Imprimir fichas e comprovantes no cadastro do colaborador: os pedidos dele não imprimem em lugar nenhum e continuam indo para a tela da cozinha.',
      onde:'Configurações › Colaboradores', perms:['usuarios'] },
  ] },
  { id:'2026-12-02-tamanho-removido', data:'02/12/2026', itens:[
    { titulo:'Produto que deixa de ter tamanhos',
      texto:'Cancelar um item lançado antes da mudança continua devolvendo o estoque, e o relatório de insumos continua contando as vendas antigas.',
      onde:'Produtos', perms:['cardapio'] },
  ] },
  { id:'2026-12-02-fiado-credito', data:'02/12/2026', itens:[
    { titulo:'Fiado: pagamento a mais vira crédito',
      texto:'Ao registrar um pagamento maior que a dívida, o sistema pede confirmação e deixa o excedente de crédito na cota.',
      onde:'Financeiro › Conta Corrente (Fiado) › Registrar Pagamento', perms:['contas','receber-fiado'] },
    { titulo:'Garçom que opera o caixa dá baixa no fiado',
      texto:'O banco recusava a baixa e a tela dizia para conferir a internet. Agora grava, e quando houver recusa a tela diz o motivo.',
      onde:'Financeiro › Conta Corrente (Fiado)', perms:['receber-fiado'] },
  ] },
  { id:'2026-12-02-local-busca-2', data:'02/12/2026', itens:[
    { titulo:'Correção na busca do local de entrega',
      texto:'Digitar mesa 1 ou só o número já escolhe a mesa; não precisa procurar na lista. Se houver mais de um local, a lista mostra só eles.',
      onde:'Comandas › Novo Pedido › Entrega', perms:['comandas'] },
  ] },
  { id:'2026-12-02-ver-comanda', data:'02/12/2026', itens:[
    { titulo:'Ver comanda na Conta Corrente (Fiado)',
      texto:'Cada fiado tem o botão Ver comanda, que abre a comanda como ela é, só para consulta.',
      onde:'Financeiro › Conta Corrente (Fiado)', perms:['contas','receber-fiado'] },
  ] },
  { id:'2026-12-02-local-busca', data:'02/12/2026', itens:[
    { titulo:'Procurar o local de entrega digitando',
      texto:'Na comanda, digite parte do nome do local e toque nele na lista. Vale também no aplicativo do garçom.',
      onde:'Comandas › Novo Pedido › Entrega', perms:['comandas'] },
    { titulo:'Consumo na Conta Corrente (Fiado)',
      texto:'Cada fiado mostra os itens da comanda, na lista e no extrato do período. O caixa também abre o relatório Conta do Cliente.',
      onde:'Financeiro › Conta Corrente (Fiado)', perms:['contas','receber-fiado'] },
  ] },
  { id:'2026-12-02-novo-pedido-etapas', data:'02/12/2026', itens:[
    { titulo:'Novo Pedido em duas etapas',
      texto:'Primeiro os itens, com a lista na altura toda da janela; depois quem está pedindo, o local e a observação. Cada item ocupa uma linha. Para alterar um item, toque no lápis.',
      onde:'Comandas › Novo Pedido', perms:['comandas'] },
    { titulo:'Buscar por nome ou cota no Histórico de Pedidos',
      texto:'Digite o nome ou a cota na busca do alto da tela. Ela procura dentro do período escolhido.',
      onde:'Relatórios › Histórico de Pedidos', perms:['relatorios','relatorios-gerencia'] },
    { titulo:'Colaborador novo: o motivo aparece quando o PIN é recusado',
      texto:'Se o servidor recusar o PIN, a janela fica aberta e diz o motivo. Antes o cadastro era salvo sem acesso. Também dá para desligar os avisos do WhatsApp de um colaborador.',
      onde:'Configurações › Colaboradores › Acesso e Permissões', perms:['usuarios'] },
    { titulo:'Separar sabores de produto sem tamanho',
      texto:'O botão Separar sabores agora serve também para produto sem tamanho. Escolha qual pergunta é o sabor; cada sabor vira um produto, e o valor a mais do sabor entra no preço.',
      onde:'Produtos › Separar sabores', perms:['produtos'] },
    { titulo:'Fiado de comanda reaberta',
      texto:'Ao reabrir uma comanda do fiado e fechar de novo, o valor corrigido entra na Conta Corrente. Antes ficava só o lançamento estornado.',
      onde:'Financeiro › Conta Corrente (Fiado)', perms:['contas','receber-fiado'] },
  ] },
  { id:'2026-12-02-monitor-pedidos', data:'02/12/2026', itens:[
    { titulo:'Monitor de Pedidos para a TV do cliente',
      texto:'Três colunas com o nome (Na fila, Em preparo e Pronto) e os últimos chamados embaixo. Quando a cozinha toca em Iniciar preparo ou em Pronto, o nome se move com animação. Dá para trocar o fundo, inclusive por uma foto.',
      onde:'Apps › Ferramentas › Monitor de Pedidos', perms:['painel-senhas'] },
  ] },
  { id:'2026-12-02-conta-chave-pix', data:'02/12/2026', itens:[
    { titulo:'Chave Pix escrita na conta do WhatsApp',
      texto:'Além do QR e do copia e cola, a conta da comanda aberta e a do fiado mostram a chave Pix de Ajustes do Cupom.',
      onde:'Comanda e Fiado › Mandar pelo WhatsApp', perms:['whatsapp'] },
  ] },
  { id:'2026-12-02-clientes-rolagem', data:'02/12/2026', itens:[
    { titulo:'Clientes não volta mais ao início da lista',
      texto:'Ao salvar um cliente ou quando a tela se atualiza sozinha, a lista fica no ponto em que você estava.',
      onde:'Clientes', perms:['associados'] },
  ] },
  { id:'2026-12-02-conta-data-hora', data:'02/12/2026', itens:[
    { titulo:'Conta no WhatsApp com data, hora e conta anterior',
      texto:'A conta da comanda aberta e a do fiado mostram a data e a hora de cada produto. A conta anterior mostra os produtos que estão em aberto.',
      onde:'Comanda e Fiado › Mandar pelo WhatsApp', perms:['whatsapp'] },
  ] },
  { id:'2026-12-02-insumos-sem-produto', data:'02/12/2026', itens:[
    { titulo:'Insumos sem os produtos',
      texto:'A tela Insumos e a contagem dela mostram só os insumos. O estoque dos produtos continua em Produtos › Estoque dos produtos.',
      onde:'Insumos', perms:['insumos'] },
    { titulo:'Como a conta foi paga',
      texto:'Na compra sem nota já paga e na conta a pagar, informe a forma de pagamento e a conta usada. As contas já usadas aparecem como sugestão.',
      onde:'Notas de compra e Contas a pagar', perms:['contas'] },
  ] },
  { id:'2026-12-02-comanda-imagem', data:'02/12/2026', itens:[
    { titulo:'Comanda em imagem no WhatsApp',
      texto:'A conta e a cobrança do fiado agora vão como uma comanda em imagem, com os itens, o total e o QR do Pix. Em seguida vai o código Pix sozinho, para o cliente copiar e colar. Para sair o Pix, preencha a chave, o nome e a cidade em Configurações › Sistema › Ajustes do Cupom.',
      onde:'Comanda › Mandar conta pelo WhatsApp; cobrança do fiado', perms:['whatsapp'] },
  ] },
  { id:'2026-12-02-marca-nova', data:'02/12/2026', itens:[
    { titulo:'Logo nova do Commandah',
      texto:'O símbolo do Commandah agora é uma comanda com o selo de confirmado, em roxo e verde-limão. Aparece no login, na aba do navegador e no ícone do celular. As cores do seu estabelecimento continuam as mesmas.',
      onde:'Login, aba do navegador e ícone do app' },
  ] },
  { id:'2026-12-02-categorias-conta', data:'02/12/2026', itens:[
    { titulo:'Categorias de conta',
      texto:'Quando não há categoria cadastrada, a tela agora mostra a lista vazia e o botão Criar categorias sugeridas, que grava de verdade. Na nota de compra, o botão Cadastrar categoria aparece no Pagamento.',
      onde:'Financeiro › Categoria de Contas; Notas de compra', perms:['contas'] },
  ] },
  { id:'2026-12-02-varios-caixas', data:'02/12/2026', itens:[
    { titulo:'Uma pessoa, vários caixas',
      texto:'Em Configurações › Caixa por operador há a opção Uma pessoa pode abrir vários caixas. Ligada, quem opera abre o Caixa 1, o Caixa 2... ao mesmo tempo; cada caixa segue com a sua contagem e o seu fechamento.',
      onde:'Configurações › Caixa por operador', perms:['config-sistema'] },
  ] },
  { id:'2026-12-01-nomes-inteiros', data:'01/12/2026', itens:[
    { titulo:'Nomes inteiros nos cards',
      texto:'O nome do produto e da categoria agora aparece inteiro nos cards (Ficha, Novo pedido, app do garçom e blocos de categoria): o card cresce em vez de cortar o texto.',
      onde:'Ficha; Novo pedido; App do garçom' },
  ] },
  { id:'2026-12-01-tamanho-em-falta', data:'01/12/2026', itens:[
    { titulo:'Tamanho em falta',
      texto:'No produto com tamanhos, cada tamanho tem a caixinha Ativo / Em falta. Desmarque e salve: o tamanho some da venda (caixa, garçom, cardápio) até marcar de novo.',
      onde:'Produtos › Editar › Tamanhos', perms:['produtos'] },
  ] },
  { id:'2026-12-01-ficha-local', data:'01/12/2026', itens:[
    { titulo:'Ficha: local de entrega',
      texto:'Abaixo do nome para chamar, a Ficha ganhou o local de entrega (opcional). Escolhido, ele sai na ficha impressa (Pra onde) e no Monitor; sem escolher, continua retirar no balcão.',
      onde:'Ficha', perms:['caixa'] },
  ] },
  { id:'2026-12-01-fiado-busca-cota', data:'01/12/2026', itens:[
    { titulo:'Conta corrente: buscar pela cota',
      texto:'A lista do fiado ganhou a coluna Cota, e a pesquisa aceita o número da cota (só números = cota exata) ou o nome.',
      onde:'Financeiro › Conta corrente', perms:['associados','receber-fiado'] },
  ] },
  { id:'2026-12-01-obs-pedido', data:'01/12/2026', itens:[
    { titulo:'Observação do pedido sai na ficha',
      texto:'A observação digitada no pedido ("sem cebola", "ponto da carne") agora sai impressa na ficha, aparece no Monitor da cozinha e fica no histórico da comanda. No app do garçom ela não vai mais para a anotação da comanda.',
      onde:'App do garçom › Confirmar pedido', perms:['comandas'] },
    { titulo:'Campo Observação do pedido no computador',
      texto:'O Novo pedido e o Adicionar produtos da comanda ganharam o campo "Observação do pedido", com o mesmo efeito do app do garçom.',
      onde:'Comanda › Novo pedido; Comanda › Adicionar produtos', perms:['caixa','comandas'] },
    { titulo:'Monitor da cozinha igual à ficha',
      texto:'O ponto da carne e as outras escolhas que a ficha imprime junto do nome agora aparecem do mesmo jeito no Monitor: "1x CHAPA DE SUINO 1kg AO PONTO".',
      onde:'Monitor da cozinha (TV)' },
  ] },
  { id:'2026-12-01-fiado-saldo-zerado', data:'01/12/2026', itens:[
    { titulo:'Conta corrente: saldo zerado escondido ao abrir',
      texto:'A lista do fiado abre mostrando só quem tem saldo. Para ver também quem está zerado, marque "Saldo Zerado" nos filtros.',
      onde:'Financeiro › Conta corrente', perms:['associados','receber-fiado'] },
  ] },
  { id:'2026-12-01-garcom-revisar', data:'01/12/2026', itens:[
    { titulo:'App do garçom: Revisar depois da busca',
      texto:'Produto escolhido pela busca agora libera o botão "Revisar" na hora (antes só funcionava escolhendo pela categoria).',
      onde:'App do garçom › Novo pedido' },
  ] },
  { id:'2026-12-01-kds-botoes', data:'01/12/2026', itens:[
    { titulo:'Monitor da cozinha: Iniciar preparo e Pronto lado a lado',
      texto:'Cada pedido mostra os dois botões do mesmo tamanho no pé do cartão. Depois de iniciado, o primeiro vira "Em preparo". "Pronto" fecha o pedido inteiro: não é mais preciso marcar item por item.',
      onde:'Monitor de preparo' },
  ] },
  { id:'2026-12-01-avisos-janelas', data:'01/12/2026', itens:[
    { titulo:'Aviso de versão nova',
      texto:'Quando sai uma atualização, aparece a janela "Versão nova do Commandah" com Atualizar agora ou Depois. O sistema confere a cada 2 minutos e quando você volta para a tela.',
      onde:'Todas as telas' },
    { titulo:'Qual caixa é este computador: agora em janela',
      texto:'Na tela de caixas, o computador que ainda não é um caixa mostra a janela para escolher (uma vez) e o botão "Este computador é…" no topo, em vez do quadro no fim da tela.',
      onde:'Caixa (administrador)' },
    { titulo:'Fichas: tudo junto ou uma por item, em janela',
      texto:'Ao enviar um pedido com itens de mais de uma unidade, o caixa e o administrador escolhem numa janela: "Uma ficha por item" ou "Tudo junto numa ficha".',
      onde:'Novo pedido, comanda e Ficha' },
  ] },
  { id:'2026-12-01-editar-item', data:'01/12/2026', itens:[
    { titulo:'Editar o item antes de enviar',
      texto:'No Novo pedido e na adição rápida da comanda, cada item do carrinho tem "Editar": abre as opções já marcadas (tamanho, sabores, adicionais, observação) para trocar antes de enviar para a cozinha.',
      onde:'Novo pedido e comanda aberta' },
  ] },
  { id:'2026-12-01-cpf-na-nota', data:'01/12/2026', itens:[
    { titulo:'CPF ou CNPJ na nota fiscal',
      texto:'Na tela de pagamento há o campo "CPF ou CNPJ na nota (opcional)": o número vai na NFC-e da venda. Também dá para preencher no quadro da NFC-e da comanda antes de emitir. O sistema confere se o número é válido.',
      onde:'Pagamento e quadro da NFC-e na comanda' },
  ] },
  { id:'2026-12-01-cupom-produtos', data:'01/12/2026', itens:[
    { titulo:'Cupom só em alguns produtos',
      texto:'No cupom (Marketing › Promoções e cupons › aba Cupons › Editar) marque as categorias ou os produtos com desconto. Busque (ex.: "guri") e use "Marcar todos da busca". O desconto sai só desses itens da conta; sem nenhum marcado, vale para a conta toda.',
      onde:'Marketing › Promoções e cupons', perms:['cupons'] },
  ] },
  { id:'2026-12-01-desconto-manual', data:'01/12/2026', itens:[
    { titulo:'Desconto em R$ ou % na hora de cobrar',
      texto:'Na tela de pagamento há o campo "Desconto": digite o valor, escolha R$ ou % e toque em Aplicar. O administrador aplica direto; outro perfil precisa do PIN de um administrador. O desconto aparece na venda com quem autorizou.',
      onde:'Pagamento (Ficha, comanda, delivery)' },
  ] },
  { id:'2026-12-01-busca-sem-acento', data:'01/12/2026', itens:[
    { titulo:'Busca sem acento',
      texto:'As buscas não diferenciam mais acento nem cedilha: "acai" acha "Açaí", "pacoca" acha "Paçoca", "joao" acha "João".',
      onde:'Todas as buscas (produtos, clientes, Ficha, Novo pedido, garçom, relatórios...)' },
  ] },
  { id:'2026-12-01-corte-por-impressora', data:'01/12/2026', itens:[
    { titulo:'Corte do papel por impressora',
      texto:'Em Modelo da ficha, cada impressora pode ter o seu corte: a Bematech da cozinha usa "Bematech (ESC/Bema)" e as outras seguem o geral. Se o texto sai baixo ou corre risco de ser cortado, aumente as "linhas antes do corte" daquela impressora.',
      onde:'Configurações › Impressoras › Modelo da ficha', perms:['config-sistema'] },
  ] },
  { id:'2026-12-01-escritorio-xml', data:'01/12/2026', itens:[
    { titulo:'Escritório de contabilidade: XML das notas',
      texto:'Na página do escritório, a aba "Notas fiscais" lista as NFC-e do mês e tem o botão "Baixar XML (.zip)" com as datas De e Até: sai uma planilha e os XML das notas autorizadas e canceladas do período.',
      onde:'commandah.com.br/?escritorio › Notas fiscais' },
  ] },
  { id:'2026-12-01-esgotar-sem-estoque', data:'01/12/2026', itens:[
    { titulo:'Estoque zero tira o produto da venda',
      texto:'Nova chave "Tirar da venda quando o estoque chegar a zero" em Estoque dos produtos (administrador). Ligada, o produto ou o tamanho com estoque controlado sai da venda ao chegar a zero e volta sozinho quando o estoque é contado ou entra por nota. Conte o estoque antes de ligar.',
      onde:'Produtos › Estoque dos produtos', perms:['insumos'] },
  ] },
  { id:'2026-12-01-ficha-por-unidade', data:'01/12/2026', itens:[
    { titulo:'Fichas: tudo junto ou uma por item',
      texto:'Ao lado do botão de enviar (Novo pedido, adição rápida na comanda e Ficha), o caixa e o administrador escolhem "Tudo junto" (uma ficha com os 10 itens) ou "Uma por item" (10 cervejas saem em 10 fichas). A escolha fica guardada no aparelho.',
      onde:'Novo pedido, comanda aberta e Ficha' },
  ] },
  { id:'2026-12-01-impressora-do-caixa', data:'01/12/2026', itens:[
    { titulo:'Cada caixa imprime na sua impressora',
      texto:'Quem entra num computador marcado como um caixa (Configurações › Caixa por operador › "Este computador é o…") imprime na impressora daquele caixa, qualquer que seja o perfil. Em cada caixa dá para escolher a "Impressora deste caixa"; em "Automática", vale a impressora com o nome do caixa.',
      onde:'Configurações › Configurações do Sistema › Caixa por operador', perms:['config-sistema'] },
  ] },
  { id:'2026-11-30-sessao-unica', data:'30/11/2026', itens:[
    { titulo:'Uma conta, um aparelho',
      texto:'Se a mesma conta de colaborador entrar em outro aparelho, o aparelho anterior volta para a tela do PIN em até 30 segundos, com o aviso. A conta da Cozinha fica de fora, porque pode abrir o monitor em mais de uma tela.',
      onde:'Entrada com PIN' },
  ] },
  { id:'2026-11-30-separar-sabores', data:'30/11/2026', itens:[
    { titulo:'Separar sabores em produtos',
      texto:'Produto com tamanhos e pergunta de sabor (ex.: FANTA) tem o botão "Separar sabores" na lista de Produtos: cria um produto por sabor (FANTA LARANJA, FANTA UVA...) só com os tamanhos marcados, copia preço e cadastro e apaga o original. Depois ligue o estoque e o código de barras em cada tamanho.',
      onde:'Produtos › selecionar o produto › Separar sabores', perms:['produtos'] },
  ] },
  { id:'2026-11-30-estoque-tamanho', data:'30/11/2026', itens:[
    { titulo:'Estoque por tamanho',
      texto:'Produto com tamanhos (refrigerante lata, 600 ml, 2 L...) agora controla o estoque de cada tamanho. No cadastro, aba Tamanhos, escolha o tamanho e ligue "Controlar estoque deste tamanho". Para sabores, cadastre um produto por sabor (Fanta Laranja, Fanta Uva), cada um com os tamanhos dentro.',
      onde:'Produtos › cadastro › aba Tamanhos', perms:['insumos','produtos'] },
    { titulo:'Estoque dos produtos no mesmo modelo da Ficha',
      texto:'A tela abre nas categorias, como o Novo pedido. Toque na categoria para contar. Produto com tamanhos tem uma linha por tamanho. A busca não escreve mais de trás para frente.',
      onde:'Produtos › Estoque dos produtos', perms:['insumos'] },
    { titulo:'Código de barras no produto e em cada tamanho',
      texto:'Novo campo "Código de barras" no cadastro do produto e em cada tamanho. Aceita o que o leitor mandar. No caixa, bipar o código de um tamanho já lança o produto naquele tamanho.',
      onde:'Produtos › cadastro', perms:['produtos'] },
    { titulo:'Insumo em porções',
      texto:'Insumo pode ter a unidade "porção" (ex.: porções prontas de carne moída) e, se quiser, as gramas de cada porção.',
      onde:'Produtos › Insumos', perms:['insumos'] },
    { titulo:'Menu de Produtos igual aos outros',
      texto:'A área Produtos abre a central, com os itens em grupos e busca, como Relatórios e Configurações.',
      onde:'Menu Produtos' },
  ] },
  { id:'2026-11-30-pedidos-noite', data:'30/11/2026', itens:[
    { titulo:'Bipar produto no caixa',
      texto:'Com o leitor de código de barras no computador do caixa, é só bipar: o produto entra na Ficha, no Novo pedido ou na comanda aberta. O sistema procura o código no "Código do sistema" do produto (ou no Código PDV). Se não achar, avisa o código lido.',
      onde:'Ficha, Novo pedido e comanda aberta (caixa)' },
    { titulo:'Monitor da cozinha: Iniciar preparo, depois Pronto',
      texto:'Pedido novo aparece com o botão "Iniciar preparo". Depois de iniciado, o botão vira "Pronto".',
      onde:'Monitor de preparo' },
    { titulo:'Ficha mostra o usuário de quem lançou',
      texto:'Em "Lançado por", a ficha agora imprime o usuário (login) do colaborador, e não o nome completo.',
      onde:'Fichas impressas' },
    { titulo:'Ler recibo também em PDF',
      texto:'Na Compra sem nota, o botão "Ler recibo" aceita PDF além de foto.',
      onde:'Financeiro › Notas de compra › Compra sem nota', perms:['contas','insumos'] },
    { titulo:'Excluir cliente',
      texto:'O administrador tem o botão "Excluir" no cadastro do cliente e na lista de arquivados. Sem histórico, o cadastro é apagado. Com vendas, fiado ou pontos, o sistema oferece anonimizar, para não quebrar os relatórios. Saldo ou comanda aberta impedem.',
      onde:'Clientes › cadastro e Clientes arquivados', perms:['config-sistema'] },
    { titulo:'Corte do papel na impressora',
      texto:'Novo ajuste "Corte do papel": a impressora avança só até a guilhotina e corta, com menos sobra. Para a Bematech em modo ESC/Bema (que não cortava), escolha a opção da Bematech. Dá para voltar ao jeito antigo.',
      onde:'Configurações › Impressoras › Modelo da ficha', perms:['config-sistema'] },
  ] },
  { id:'2026-11-30-estoque-produto', data:'30/11/2026', itens:[
    { titulo:'Estoque por produto',
      texto:'Agora dá para colocar quanto tem de cada produto. Em Produtos › Estoque dos produtos, marque as categorias de revenda (sorvete, bebidas, doces...) e digite o que contou na prateleira: o número digitado vira o estoque. Cada venda baixa 1 e as entradas pelas Notas de compra somam. Se acabar, vende mesmo assim: o estoque fica negativo, em vermelho, para recontar. Também dá para ligar produto por produto na aba Estoque do cadastro.',
      onde:'Produtos › Estoque dos produtos e aba Estoque do produto', perms:['insumos','produtos'] },
  ] },
  { id:'2026-11-30-maquininhas', data:'30/11/2026', itens:[
    { titulo:'Maquininhas: cadastro com taxa e prazo de cada uma',
      texto:'Em Financeiro › Maquininhas você cadastra cada maquininha de cartão (qualquer marca), com a taxa e o prazo do contrato para débito, crédito à vista, parcelado de 2x a 12x, Pix e vale. Desativar tira a maquininha do caixa e mantém o histórico. Na Conferência aparecem a coluna e o filtro "Maquininha", com o total do que está filtrado para bater com o extrato de cada uma.',
      onde:'Financeiro › Maquininhas e Financeiro › Conferência', perms:['pagamentos','conferir-pagamentos'] },
    { titulo:'Ao receber em cartão, escolha a maquininha',
      texto:'Com maquininha cadastrada, ao receber em cartão, Pix da maquininha ou vale, o caixa e o garçom tocam em qual maquininha passaram e, no crédito, em quantas vezes (já vem "À vista"). Se só uma maquininha faz aquele tipo, ela já vem marcada. A taxa daquela maquininha fica gravada na venda.',
      onde:'Pagamento no caixa e Fechar conta no app do garçom' },
  ] },
  { id:'2026-11-30-escritorio-contabilidade', data:'30/11/2026', itens:[
    { titulo:'Escritório de contabilidade: acesso só de leitura',
      texto:'Na tela do PIN, só com a conta dona, o botão "Escritório de contabilidade" gera um código de uso único (vale 7 dias) para você mandar ao escritório. Com ele o escritório abre commandah.com.br/?escritorio, cria a conta e passa a ver o dia a dia, compras, contas, saídas do caixa, vendas, funcionários e a Conferência do estabelecimento. Ele só lê, nunca altera. No mesmo botão você vê os escritórios ligados e pode remover o acesso a qualquer hora.',
      onde:'Tela do PIN › Escritório de contabilidade (conta dona)' },
  ] },
  { id:'2026-11-29-ler-recibo', data:'29/11/2026', itens:[
    { titulo:'Ler recibo: a foto preenche a compra sem nota',
      texto:'Em "Compra sem nota" há o botão "Ler recibo": tire a foto do recibo ou do cupom e o sistema preenche fornecedor, data, itens, quantidades e valores. Se o cupom tiver QR Code, ele é lido também. Confira tudo antes de salvar: a leitura pode errar e nada é gravado antes de você tocar em Salvar. Há um limite de leituras por dia.',
      onde:'Produtos › Estoque e Financeiro › Notas de compra › Compra sem nota', perms:['contas','insumos'] },
  ] },
  { id:'2026-11-29-taxa-maquininha', data:'29/11/2026', itens:[
    { titulo:'Taxa da maquininha em cada forma de pagamento',
      texto:'Em Formas de Pagamento, cada forma de cartão e Pix da maquininha ganha taxa (%) e prazo para o dinheiro cair. Cada venda guarda a taxa da hora, então mudar a taxa depois não mexe no passado. A Conferência mostra taxa, líquido e dia previsto, e o DRE ganha a linha "(-) Taxas de cartão".',
      onde:'Financeiro › Formas de Pagamento, Relatórios › DRE e Conferência', perms:['pagamentos','relatorios-gerencia','conferir-pagamentos'] },
  ] },
  { id:'2026-11-29-notas-compra-clube', data:'29/11/2026', itens:[
    { titulo:'Notas de compra liberadas: lance cada compra na hora',
      texto:'A tela Notas de compra está ligada. Use "Compra sem nota" para o que chega sem nota fiscal (fornecedor, valor, forma de pagamento e foto do recibo) e "Importar XML" para as notas de mercadoria. A compra vira conta em Contas a Pagar e entra no estoque. A busca automática das notas fica para a virada.',
      onde:'Produtos › Estoque e Financeiro › Contas a Pagar', perms:['contas','insumos'] },
  ] },
  { id:'2026-11-28-marketing-financeiro', data:'28/11/2026', itens:[
    { titulo:'Marketing e Financeiro com o menu dos Relatórios',
      texto:'Marketing e Financeiro agora abrem uma página com os itens em grupos, uma descrição curta de cada um e uma busca, igual a Relatórios e Configurações. Dentro de um item, a barra de cima mostra "‹ Marketing" ou "‹ Financeiro" e os outros itens do mesmo grupo.',
      onde:'Marketing e Financeiro', perms:['cupons','contas','receber-fiado','conferir-pagamentos'] },
  ] },
  { id:'2026-11-28-caixa-lista', data:'28/11/2026', itens:[
    { titulo:'Todos os caixas numa tela',
      texto:'Com o caixa por operador ligado, o administrador e o dono entram em Caixa e veem todos os caixas de uma vez: quem está em cada um, desde que horas e se algum está travado. Tocar no caixa deste computador abre a tela de sempre, com "‹ Todos os caixas" para voltar. Os outros caixas aparecem só para consulta. O Cofre saiu do menu da esquerda e agora é o último item dessa lista.',
      onde:'Caixa', perms:['cofre'] },
  ] },
  { id:'2026-11-28-compra-sem-nota', data:'28/11/2026', itens:[
    { titulo:'Compra sem nota',
      texto:'Para fornecedor que não emite nota (feira, produtor, padaria do bairro), use o botão "Compra sem nota" em Notas de compra: escolha o fornecedor, a data, os itens com quantidade e valor e, se quiser, tire a foto do recibo. A compra entra na lista com a etiqueta "Sem nota" e segue como uma nota: escolha o destino de cada item e toque em Confirmar para lançar a conta a pagar e a entrada no estoque. Na próxima compra do mesmo fornecedor, os itens já vêm ligados e dá para repetir a lista da última vez.',
      onde:'Financeiro ou Produtos › Notas de compra', perms:['contas','insumos'] },
    { titulo:'Produto novo no cardápio pela nota',
      texto:'Ao abrir uma nota de compra, o administrador pode marcar um item como "Produto novo no cardápio": informe o nome e o preço de venda e, no Confirmar, o produto é criado já com a ficha técnica ligada ao estoque. NCM, CEST, CFOP e CSOSN vêm da nota e ficam marcados "conferir" até o escritório confirmar.',
      onde:'Notas de compra › abrir a nota', perms:['config-sistema'] },
    { titulo:'DRE sem contar a mercadoria duas vezes',
      texto:'Em Financeiro › Categoria de Contas há o Grupo DRE "Compra de mercadorias (estoque)". Contas pagas de uma categoria desse grupo saem das despesas do DRE, porque o custo do que foi vendido já entra no Custo dos Produtos. Elas aparecem numa linha à parte. Marque esse grupo na categoria das compras de mercadoria.',
      onde:'Relatórios › DRE Simplificado', perms:['contas','relatorios-gerencia'] },
  ]},
  { id:'2026-11-27-cardapio-aviso-na-hora', data:'27/11/2026', itens:[
    { titulo:'Pedido do cardápio chega ao caixa na hora',
      texto:'O caixa agora é avisado no momento em que o cliente envia o pedido pelo celular, mesmo com a tela do sistema minimizada ou em outra aba. Antes ele conferia a fila de tempos em tempos e, com a aba escondida, o pedido podia demorar até um minuto. Basta ter um caixa logado, como já era.',
      onde:'Cardápio do QR', perms:['caixa'] },
  ]},
  { id:'2026-11-27-notas-de-compra', data:'27/11/2026', itens:[
    { titulo:'Notas de compra: conferir, pagar e dar entrada no estoque',
      texto:'Nova tela com as notas fiscais de compra dos fornecedores. Para cada nota o sistema mostra quatro etapas: conferida, contabilidade, pagamento e estoque. Ao abrir a nota, você escolhe o que cada item é (insumo, produto ou algo que não vai para o estoque) e confirma: a entrada no estoque e o contas a pagar saem juntos, e dá para desfazer. Há também o arquivo do mês para mandar ao escritório. Quando chega nota nova, aparece um número ao lado do menu e um aviso na tela; se o fornecedor cancelar uma nota que já tinha entrada ou pagamento, o sistema avisa. Por enquanto as notas entram importando o arquivo XML; a busca automática será ligada na virada.',
      onde:'Financeiro ou Produtos › Notas de compra', perms:['contas','insumos'] },
  ]},
  { id:'2026-11-27-cardapio-opcoes', data:'27/11/2026', itens:[
    { titulo:'Cardápio do QR pergunta as opções',
      texto:'No cardápio do celular, produto com opções (como a água com gás ou sem gás, ou os adicionais do lanche) abre a escolha antes de ir para o pedido, respeitando o mínimo, o máximo e os inclusos de cada grupo. As escolhas saem na comanda e na ficha da cozinha como no app do garçom. Só produto vendido por quilo continua "peça ao garçom".',
      onde:'Cardápio do QR', perms:['caixa'] },
  ]},
  { id:'2026-11-27-cardapio-pedido-cota', data:'27/11/2026', itens:[
    { titulo:'Sócio pede pelo cardápio e marca na cota',
      texto:'No cardápio do QR, o sócio monta o pedido, escolhe levar na mesa ou retirar no balcão e toca em "Marcar na minha cota". Ele confirma com um código que chega no WhatsApp, e o pedido entra na comanda dele e vai para a cozinha, lançado sozinho pelo computador Caixa do app. Quem está bloqueado por fiado não consegue pedir. Os pedidos do dia aparecem em Apps › Cardápio Digital.',
      onde:'Cardápio do QR e Apps › Cardápio Digital', perms:['caixa'] },
  ]},
  { id:'2026-11-26-cardapio-digital', data:'26/11/2026', itens:[
    { titulo:'Cardápio digital no QR da mesa',
      texto:'Em Apps › Cardápio Digital, ligue o cardápio e imprima o QR de cada mesa. O cliente aponta a câmera e vê os produtos com foto, preço e tamanhos no celular, sem instalar nada. Nesta primeira etapa ele só olha: para pedir, chama o garçom. Produto pausado some do cardápio.',
      onde:'Apps › Cardápio Digital', perms:['config-sistema'] },
  ]},
  { id:'2026-11-26-troca-sem-contagem', data:'26/11/2026', itens:[
    { titulo:'Passar o caixa sem contar',
      texto:'Em Configurações › Caixa por operador, o administrador pode desligar "Contar o dinheiro na passagem de caixa". Desligado, na troca de pessoa (por exemplo, na janta) ninguém conta: quem sai escolhe Passar o caixa e quem entra só toca em Abrir caixa, continuando com o dinheiro da gaveta. O fechamento do fim da noite continua contado.',
      onde:'Caixa e Configurações › Caixa por operador', perms:['caixa'] },
  ]},
  { id:'2026-11-26-logo-reduzido', data:'26/11/2026', itens:[
    { titulo:'Logotipo de qualquer tamanho',
      texto:'Em Configurações › Sistema, o logotipo pode ser escolhido em qualquer tamanho: o sistema reduz a imagem sozinho, mantendo o fundo transparente. Assim os aparelhos abrem o sistema mais rápido e gastam menos internet.',
      onde:'Configurações › Sistema', perms:['config-sistema'] },
  ]},
  { id:'2026-11-27-whatsapp-fiado-automatico', data:'27/11/2026', itens:[
    { titulo:'Fiado pelo WhatsApp, sozinho',
      texto:'Em Configurações › WhatsApp, o administrador pode ligar "No fiado, mandar sozinho". Ligado, a conta vai pelo WhatsApp do Commandah na hora que a comanda fecha no fiado, com o Pix e o QR, e quando o pagamento zera a conta vai o aviso de consumo liberado. Se não der para mandar (sem celular no cadastro, WhatsApp desconectado), o fiado fecha do mesmo jeito e a mensagem fica em WhatsApp › Não enviadas, com Reenviar e Descartar. Vem desligado.',
      onde:'Configurações › WhatsApp e tela WhatsApp', perms:['whatsapp'] },
  ]},
  { id:'2026-11-26-liberacao-fiado', data:'26/11/2026', itens:[
    { titulo:'Fiado novo bloqueia o cliente liberado',
      texto:'Quando o administrador libera um cliente com pendência, a liberação vale só para a dívida daquele momento. Um fiado lançado depois bloqueia de novo, mesmo que o valor seja menor que o liberado. Antes, uma liberação antiga continuava valendo depois que o cliente pagava.',
      onde:'Comandas, Ficha e Pagamento', perms:['caixa'] },
  ]},
  { id:'2026-11-26-caixa-padrao-garcom', data:'26/11/2026', itens:[
    { titulo:'Caixa organizado como o app do garçom',
      texto:'Com o caixa fechado, a tela mostra um cartão com o campo grande para contar a gaveta e o botão Abrir caixa. Com o caixa aberto, a situação fica no topo (o administrador vê o dinheiro esperado na gaveta) e embaixo vêm as escolhas: Fechar / passar o caixa, Novo lançamento, Movimentação, Resumo por forma e Fechamentos anteriores. Toque para entrar; "‹ Caixa" volta. Nenhuma regra de abertura, contagem ou fechamento mudou.',
      onde:'Caixa', perms:['caixa'] },
  ]},
  { id:'2026-11-26-categorias-blocos', data:'26/11/2026', itens:[
    { titulo:'Ficha e Novo pedido começam pelas categorias, como no app do garçom',
      texto:'A Ficha e o Novo pedido da comanda abrem com as categorias em blocos grandes, cada um com quantos itens tem. Toque na categoria para ver os produtos dela; "‹ Categorias" volta. "Todos os produtos" fica no fim. Na comanda que já tem pedidos, o primeiro bloco é "Já pedidos". A busca continua procurando em todos os produtos, mesmo dentro de uma categoria. Depois de cobrar, a Ficha volta às categorias.',
      onde:'Ficha e Comanda › Novo pedido' },
  ]},
  { id:'2026-11-26-apps-central', data:'26/11/2026', itens:[
    { titulo:'Apps organizados como Configurações',
      texto:'A área Apps abre uma lista com os apps em três grupos (Outros atendimentos, Ferramentas e Módulos), uma linha explicando cada um e uma busca. Antes eram onze botões numa faixa e a área já abria a Fila de Atendimento. Dentro de um app, "‹ Apps" volta para a lista.',
      onde:'Menu lateral › Apps' },
  ]},
  { id:'2026-11-26-cofre-padrao-garcom', data:'26/11/2026', itens:[
    { titulo:'Cofre organizado como o app do garçom',
      texto:'A tela do Cofre abre com o saldo no topo e seis escolhas: A recolher (com a quantidade esperando), Contar cofre, Abastecer caixa, Recolher de caixa fechado, Outra saída e Extrato. Toque numa delas para entrar; "‹ Cofre" volta. Antes as ações ficavam empilhadas numa coluna estreita e algumas só apareciam rolando a tela. Para abastecer ou recolher, o caixa agora é um botão grande (Caixa 1, Caixa 2).',
      onde:'Cofre', perms:['cofre'] },
  ]},
  { id:'2026-11-26-fiado-whatsapp-interno', data:'26/11/2026', itens:[
    { titulo:'Cobrança do fiado pelo WhatsApp do Commandah (plano Pro)',
      texto:'Ao fechar uma comanda no fiado, "Enviar cobrança via WhatsApp" agora manda pelo número da lanchonete, de dentro do Commandah, sem abrir o WhatsApp Web: a hora do fechamento, o consumo de hoje, o total em aberto, o Pix copia e cola e o QR. Colaborador e plano básico continuam abrindo o WhatsApp como antes.',
      onde:'Fechar comanda no fiado', perms:['whatsapp'] },
  ]},
  { id:'2026-11-26-whatsapp-conta-pix', data:'26/11/2026', itens:[
    { titulo:'Mandar a conta da comanda pelo WhatsApp, com Pix copia e cola e QR (plano Pro)',
      texto:'Na comanda aberta de um cliente, "Mandar conta pelo WhatsApp" manda pelo número da lanchonete o texto com os itens e o total, o Pix copia e cola com o valor, o QR do Pix e o pedido do comprovante. A comanda fica com o selo "Conta enviada · aguardando Pix" até você conferir o comprovante e dar baixa como sempre. Na tela WhatsApp, o painel do cliente tem "Mandar conta com Pix" e a lista ganhou o filtro "Conta enviada". Para o Pix ir junto, preencha a chave, o nome e a cidade em Configurações › Sistema › Ajustes do Cupom. Colaborador não recebe conta.',
      onde:'Comanda › Mandar conta pelo WhatsApp', perms:['whatsapp'] },
  ]},
  { id:'2026-11-25-admin-escolhe-caixa', data:'25/11/2026', itens:[
    { titulo:'Administrador abre o caixa de qualquer computador',
      texto:'Com o caixa por operador ligado, num computador que ainda não é um caixa o administrador escolhe ali mesmo, na tela do Caixa, qual caixa ele é (Caixa 1, Caixa 2...) e já abre ou fecha. Antes era preciso ir em Configurações. Quem não é administrador continua vendo o aviso para chamar um administrador.',
      onde:'Caixa', perms:['caixa'] },
  ]},
  { id:'2026-11-26-whatsapp-conversas', data:'26/11/2026', itens:[
    { titulo:'Conversas do WhatsApp dentro do Commandah (plano Pro)',
      texto:'No menu lateral, WhatsApp mostra as conversas do número da lanchonete. Quando um cliente escreve, aparece um aviso com som em qualquer tela e um número no menu; Responder abre a conversa. Dá para responder em texto (Enter envia), usar as respostas prontas de chave Pix e horário da cozinha, ver foto e baixar PDF recebidos e ligar a conversa ao cadastro do cliente para ver a cota e a conta. Áudio continua só no celular.',
      onde:'Menu lateral › WhatsApp', perms:['whatsapp'] },
  ]},
  { id:'2026-11-25-padrao-caixa', data:'25/11/2026', itens:[
    { titulo:'Caixa mais fácil de ler',
      texto:'O título do caixa mostra o selo "Aberto". Os valores da movimentação não quebram mais em duas linhas, e o Resumo traz cada valor alinhado à direita do nome. O botão Fechar Caixa ficou maior e, em telas menores, fica sempre à vista embaixo. Nenhum valor ou passo do caixa mudou.',
      onde:'Caixa', perms:['caixa'] },
  ]},
  { id:'2026-11-25-padrao-venda', data:'25/11/2026', itens:[
    { titulo:'Botões de quantidade maiores na Ficha, nas comandas e no app do garçom',
      texto:'Os botões de menos e mais da quantidade ficaram maiores (44 pixels), mais fáceis de acertar no tablet e no celular, e com ícones desenhados no lugar dos símbolos. As categorias da Ficha também cresceram um pouco. Nenhum passo da venda mudou.',
      onde:'Ficha, Comandas e app do garçom' },
  ]},
  { id:'2026-11-25-padrao-janelas', data:'25/11/2026', itens:[
    { titulo:'Salvar sempre à vista nas janelas de cadastro',
      texto:'Nas janelas de cadastro (produto, cliente, colaborador e as outras), o título e os botões Voltar e Salvar ficam fixos enquanto você rola o formulário. Antes, em telas mais baixas, o Salvar ficava escondido lá embaixo. A janela do colaborador também ficou do tamanho certo para os campos que tem.',
      onde:'Janelas de cadastro' },
  ]},
  { id:'2026-11-25-padrao-letras', data:'25/11/2026', itens:[
    { titulo:'Tamanhos de letra padronizados',
      texto:'As letras do sistema passaram a seguir uma escala única. Os textos menores das listas e etiquetas ficaram um pouco maiores e mais fáceis de ler.',
      onde:'Todo o sistema' },
  ]},
  { id:'2026-11-25-padrao-selecao', data:'25/11/2026', itens:[
    { titulo:'Botões do item marcado só aparecem quando você marca',
      texto:'Em Produtos, os botões Duplicar, Estoque, Editar e Excluir, e em Clientes, Editar e Arquivar, deixaram de ficar apagados o tempo todo: eles aparecem juntos, num grupo verde-claro, quando você toca numa linha da lista. Em Produtos, Atualizar Lista passou para dentro de Opções.',
      onde:'Produtos e Clientes', perms:['produtos','associados'] },
  ]},
  { id:'2026-11-25-padrao-impressoras', data:'25/11/2026', itens:[
    { titulo:'Tela de Impressoras mais limpa',
      texto:'A tela de Impressoras ficou com seções separadas por linhas, sem caixas umas dentro das outras, e com botões maiores para tocar. Em Formas de Pagamento, o botão Nova forma passou para a direita, como o Novo das outras telas.',
      onde:'Configurações › Impressoras e Financeiro › Formas de Pagamento', perms:['impressoras','pagamentos'] },
  ]},
  { id:'2026-11-25-padrao-cabecalho', data:'25/11/2026', itens:[
    { titulo:'Título e botões das telas num bloco só',
      texto:'Nos cadastros, o título da tela e a barra com a busca e os botões passaram a formar um bloco só, com a busca alinhada ao título. Nos relatórios, o nome do relatório não aparece mais duas vezes.',
      onde:'Cadastros e relatórios' },
  ]},
  { id:'2026-11-25-padrao-icones-sistema', data:'25/11/2026', itens:[
    { titulo:'Ícones desenhados em Configurações e nos Módulos',
      texto:'O menu de Configurações do Sistema (Geral, Ajustes do Cupom, Horário da Cozinha, Sobre), as páginas dos Módulos e os menus de Apps e Marketing trocaram os símbolos e emojis por ícones desenhados, iguais aos do resto do sistema.',
      onde:'Configurações, Apps e Marketing', perms:['config-sistema','modulos','cupons'] },
  ]},
  { id:'2026-11-25-padrao-icones-gestao', data:'25/11/2026', itens:[
    { titulo:'Ícones desenhados também nos relatórios e no financeiro',
      texto:'Imprimir, Exportar, Pesquisar, Voltar, Dia anterior e os botões de Contas, Fiado, Cupons e Logs também passaram a usar ícones desenhados no lugar dos símbolos de texto.',
      onde:'Relatórios e Financeiro', perms:['relatorios','relatorios-gerencia','contas','receber-fiado','cupons','logs'] },
  ]},
  { id:'2026-11-25-padrao-icones', data:'25/11/2026', itens:[
    { titulo:'Ícones desenhados nos botões',
      texto:'Os botões dos cadastros (Novo, Editar, Excluir, Imprimir, Duplicar, Exportar, Opções...) trocaram os símbolos de texto por ícones desenhados, iguais aos do menu lateral. Nada mudou no que cada botão faz.',
      onde:'Cadastros' },
  ]},
  { id:'2026-11-25-central-relatorios', data:'25/11/2026', itens:[
    { titulo:'Relatórios em uma página só, com busca',
      texto:'Ao tocar em Relatórios no menu lateral, abre uma página com os 20 relatórios em grupos (Vendas, Caixa, Auditoria, Financeiro, Estoque), cada um com uma linha dizendo o que mostra, igual à página de Configurações. Dentro de um relatório, a barra de cima tem o botão Voltar e os outros relatórios do mesmo grupo. A faixa de 4 linhas de botões pequenos saiu. Em Financeiro, os atalhos voltaram a aparecer grandes, com o nome do grupo.',
      onde:'Relatórios e Financeiro', perms:['relatorios','relatorios-gerencia','logs'] },
  ]},
  { id:'2026-11-25-padrao-lote-2', data:'25/11/2026', itens:[
    { titulo:'Botões e campos mais fáceis de tocar',
      texto:'Nos cadastros, nos relatórios e nas janelas, a busca, os campos, as abas e os botões Editar e Excluir das listas passaram a ter pelo menos 44 pixels de altura, o tamanho mínimo confortável para o dedo no tablet.',
      onde:'Cadastros, relatórios e janelas' },
  ]},
  { id:'2026-11-25-padrao-lote-1', data:'25/11/2026', itens:[
    { titulo:'Lupa e botão de fechar mais nítidos',
      texto:'A lupa das buscas e o × de fechar telas e janelas passaram a ser desenhados como os outros ícones do sistema. O × ficou com uma área maior para tocar no tablet. Nada mudou no funcionamento.',
      onde:'Buscas, telas e janelas' },
  ]},
  { id:'2026-11-25-central-configuracoes', data:'25/11/2026', itens:[
    { titulo:'Configurações em uma página só, com busca',
      texto:'Ao tocar em Configurações no menu lateral, abre uma página com todas as configurações em 5 grupos (Estabelecimento, Equipe e acesso, Áreas e impressão, Dados e registros, Plano e ajuda), cada uma com uma linha explicando o que faz. Use a busca para achar pelo nome. Dentro de uma configuração, a barra de cima tem o botão Voltar e as outras do mesmo grupo. A faixa de botões pequenos saiu.',
      onde:'Configurações' },
  ]},
  { id:'2026-11-25-whatsapp-conectar', data:'25/11/2026', itens:[
    { titulo:'WhatsApp da lanchonete no Commandah (plano Pro)',
      texto:'Em Configurações › WhatsApp, o administrador conecta o número separado da lanchonete lendo um QR com o celular, como no WhatsApp Web. A tela mostra se está conectado e com qual número. Use um número só da lanchonete, não o que os clientes já usam. As conversas, o aviso de mensagem nova e o envio da conta chegam nas próximas etapas.',
      onde:'Configurações › WhatsApp', perms:['whatsapp'] },
  ]},
  { id:'2026-11-24-clientes-cota-ordenar', data:'24/11/2026', itens:[
    { titulo:'Clientes: cota no topo e lista que ordena pela coluna',
      texto:'No cadastro do cliente, a Cota passou a ser o primeiro campo, acima do Nome (antes ficava em Dados Secundários). Na lista de Clientes, clique no título de qualquer coluna para ordenar: o primeiro clique ordena de A a Z (ou do menor para o maior), o segundo inverte e o terceiro volta à ordem normal. A cota ordena como número (2, 18, 180). A pesquisa filtra enquanto você digita, sem precisar do botão Buscar.',
      onde:'Cadastros › Clientes', perms:['associados'] },
  ]},
  { id:'2026-11-21-nfce-codigo-agrupar', data:'21/11/2026', itens:[
    { titulo:'NFC-e com o código curto do produto e itens iguais juntos',
      texto:'Na nota fiscal, o código do produto passou a ser o Código PDV do cadastro (por exemplo, 123), e não mais um código interno comprido. E o mesmo produto lançado várias vezes, pelo mesmo preço, sai numa linha só com a quantidade somada (8 x 3,00 em vez de 8 linhas). Produto sem Código PDV ganha o próximo número livre ao salvar.',
      onde:'NFC-e e Produtos › Editar', perms:['produtos','caixa'] },
  ] },
  { id:'2026-11-21-falta-parcial', data:'21/11/2026', itens:[
    { titulo:'"Falta" da comanda com parcial considera o crédito e o serviço',
      texto:'Na faixa do pagamento parcial e na comanda impressa, o "Falta" contava só os itens menos o parcial. Com crédito do sócio ou taxa de serviço, mostrava um valor diferente do total da comanda. Agora é a mesma conta do total, e a comanda impressa mostra o crédito e o serviço.',
      onde:'Comandas › Receber parcial e Imprimir', perms:['caixa','comandas'] },
    { titulo:'Formas de Pagamento sem o salário na participação',
      texto:'Em Recebimentos, aba Formas de Pagamento, o descontado do salário entrava na porcentagem de participação, mas não no total recebido. Agora a porcentagem é só do dinheiro que entrou, e o salário aparece como "não entra no caixa".',
      onde:'Relatórios › Recebimentos', perms:['relatorios-gerencia'] },
  ] },
  { id:'2026-11-20-credito-servico-parcial', data:'20/11/2026', itens:[
    { titulo:'Comanda de sócio com crédito e serviço fecha certo depois do parcial',
      texto:'Quando o sócio tinha crédito e a comanda tinha taxa de serviço, pagar em parcial o valor mostrado deixava alguns reais de serviço sobrando. Agora o parcial que cobre a conta zera a comanda, e o crédito usado nunca passa do saldo do sócio.',
      onde:'Comandas › Pagamento e app do garçom', perms:['caixa','comandas'] },
  ] },
  { id:'2026-11-20-relatorios-recebido', data:'20/11/2026', itens:[
    { titulo:'Recebido sem o fiado em aberto',
      texto:'O Resumo Financeiro e Recebimentos agora mostram só o dinheiro que entrou: o que foi pago na hora, mais o fiado pago, inclusive conta antiga. O que ficou no fiado entra quando o cliente pagar. O descontado do salário aparece à parte.',
      onde:'Relatórios › Resumo Financeiro e Recebimentos', perms:['relatorios-gerencia'] },
    { titulo:'Filtros de Recebimentos e do Resumo Financeiro funcionando',
      texto:'Em Recebimentos, Todos, Fiado, Pedidos, Avulsos, o período e a busca por cliente ou colaborador agora filtram de verdade, com o total no fim. No Resumo Financeiro dá para escolher o mês, o ano e ver por mês.',
      onde:'Relatórios › Recebimentos e Resumo Financeiro', perms:['relatorios-gerencia'] },
    { titulo:'Ranking pelo garçom que atendeu',
      texto:'O Ranking de Atendimentos conta cada pedido para quem lançou os itens, não para quem fechou no caixa. Quando dois atendem a mesma mesa, o valor é dividido pela parte de cada um.',
      onde:'Relatórios › Ranking de Atendimentos', perms:['relatorios-gerencia'] },
    { titulo:'Histórico de Pedidos pela data de fechamento',
      texto:'O Histórico de Pedidos agora abre pela data de fechamento: um pedido aberto ontem e fechado hoje aparece em hoje. Dá para trocar para a data de abertura em Pesquisar.',
      onde:'Relatórios › Histórico de Pedidos', perms:['relatorios-gerencia'] },
  ] },
  { id:'2026-11-18-permissoes-rolagem', data:'18/11/2026', itens:[
    { titulo:'Permissões do colaborador sem barra dupla',
      texto:'A lista de permissões próprias do colaborador agora aparece inteira. Só a janela rola, sem uma segunda barra de rolagem dentro dela.',
      onde:'Cadastros › Colaboradores › Acesso', perms:['usuarios'] },
  ] },
  { id:'2026-11-16-cofre', data:'16/11/2026', itens:[
    { titulo:'Troco por caixa',
      texto:'Em Configurações › Geral › Caixa por operador, cada caixa tem o campo "Troco (R$)": o dinheiro que fica na gaveta de uma noite para a outra. O que passar do troco vai para o cofre.',
      onde:'Configurações › Geral › Caixa por operador', perms:['cofre'] },
    { titulo:'Fim da noite separa o dinheiro do cofre',
      texto:'Ao tocar em "Fechar / passar o caixa", escolha "Passar o caixa" (troca de operador, o dinheiro continua na gaveta) ou "Fechar no fim da noite". No fim da noite o sistema avisa: "Deixe R$ X de troco na gaveta e separe R$ Y para o cofre."',
      onde:'Caixa › Fechar / passar o caixa', perms:['cofre'] },
    { titulo:'Sangria vai para o cofre',
      texto:'A sangria tirada do caixa entra na lista "A recolher" do cofre. Quando o dinheiro chegar lá, o administrador confirma e conta o valor; se não bater, a diferença fica registrada no extrato.',
      onde:'Caixa › Novo Lançamento e Caixa › Cofre', perms:['cofre'] },
    { titulo:'Pagamento de funcionário e outro pagamento',
      texto:'Novo Lançamento ganhou "Pagamento de funcionário" (com o nome de quem recebeu), que o operador também pode lançar. "Outro pagamento" só o administrador lança.',
      onde:'Caixa › Novo Lançamento', perms:['cofre'] },
    { titulo:'Nova tela Cofre',
      texto:'Mostra o saldo do cofre, o que falta recolher e o extrato. Dá para contar o cofre, abastecer um caixa com troco, registrar outra saída (com motivo) e recolher o dinheiro de um caixa que já fechou. Só aparece para o administrador e quando o caixa por operador está ligado.',
      onde:'Caixa › Cofre', perms:['cofre'] },
  ] },
  { id:'2026-11-16-seguranca', data:'16/11/2026', itens:[
    { titulo:'Planilhas mais seguras',
      texto:'O leitor e gerador de planilhas do Excel foi atualizado para uma versão mais nova e segura. Importar e exportar produtos e clientes e gerar planilhas dos relatórios continua do mesmo jeito.',
      onde:'Cadastros e Relatórios', perms:['produtos','associados','relatorios','relatorios-gerencia'] },
  ] },
  { id:'2026-11-15-ficha-local', data:'15/11/2026', itens:[
    { titulo:'Local de entrega obrigatório',
      texto:'Todo pedido agora pede o local de entrega antes de enviar. Se o cliente vai buscar, escolha "Retirar no balcão". O ajuste fica em Configurações › Geral › Pedidos.',
      onde:'Comandas e App do Garçom', perms:['comandas'] },
    { titulo:'Ficha mais fácil de ler',
      texto:'Os adicionais saem um pouco maiores na ficha (dá para mudar em Modelo da ficha). A escolha do sabor ou tipo pode sair junto do nome do produto: "1x AGUA COM GAS". A ficha não imprime mais "?" no lugar do traço, e há uma opção para a impressora que imprime um "!" solto.',
      onde:'Configurações › Impressoras › Modelo da ficha', perms:['impressoras'] },
    { titulo:'Sabor junto do nome',
      texto:'Em grupo de opções em que se escolhe só 1 (sabor da água, ponto da carne), a escolha sai sozinha junto do nome na ficha ("1x AGUA COM GAS") e na tela ("AGUA · COM GAS"). Grupos de várias escolhas continuam embaixo, como adicionais. Para mudar um grupo, use "Na ficha" no cadastro do grupo: Automático, Sempre junto do nome ou Nunca junto do nome.',
      onde:'Cadastros › Grupos de opções', perms:['impressoras'] },
    { titulo:'Histórico da comanda mais compacto',
      texto:'O histórico da comanda ficou parecido com o do Saipos: os itens aparecem agrupados por lançamento ("SARAH NAYELLEN · 15/11 às 17:49"), um por linha, com os adicionais e a observação em letra pequena. Reimprimir, Repetir e Cancelar viraram ícones (pare o mouse em cima para ver o nome), e o ícone do lançamento reimprime todos os itens dele. Item enviado não tem mais etiqueta; o cancelado fica riscado.',
      onde:'Comandas › comanda aberta', perms:['comandas'] },
    { titulo:'Cliente avulso paga na hora',
      texto:'No clube, cliente avulso (sem cota) não abre mais comanda: escolha os itens e o local, e o sistema vai direto para o pagamento. Pago, o pedido vai para a cozinha com a ficha e a venda fecha. Se fechar o pagamento sem pagar, nada é enviado.',
      onde:'Comandas › Abrir comanda', perms:['comandas'] },
    { titulo:'Pergunta antes de imprimir o cupom fiscal',
      texto:'A NFC-e continua sendo emitida sozinha depois do pagamento, mas o sistema pergunta "Imprimir o cupom fiscal?" antes de imprimir. Enter imprime. Para imprimir direto como antes, desligue "Perguntar antes de imprimir o cupom fiscal" em Configurações › NFC-e.',
      onde:'Pagamento', perms:['caixa'] },
    { titulo:'Imprimir a comanda completa',
      texto:'O botão Imprimir da comanda (e da Conta Resumida) agora imprime de verdade: o administrador escolhe a impressora ou "Imprimir aqui (navegador)", e a última escolha fica marcada. Os demais imprimem direto na impressora do caixa.',
      onde:'Comandas › comanda aberta', perms:['comandas'] },
  ] },
  { id:'2026-11-15-lgpd', data:'15/11/2026', itens:[
    { titulo:'Privacidade dos sócios',
      texto:'O garçom não recebe mais CPF, telefone e endereço dos sócios. Anonimizar um sócio agora apaga o nome também no histórico de vendas e pedidos. Dá para ligar a anonimização automática de quem passou do prazo, com aviso antes, em Configurações › Privacidade.',
      onde:'Configurações › Privacidade', perms:['config-sistema'] },
  ] },
  { id:'2026-11-15-cota-clientes', data:'15/11/2026', itens:[
    { titulo:'Cota na lista de clientes',
      texto:'A lista de clientes mostra a cota de cada sócio na primeira coluna. Para achar pela cota, escolha "Cota" ao lado da pesquisa e digite o número: aparece só aquela cota (18 não traz 180 nem 1801).',
      onde:'Cadastros › Clientes', perms:['associados'] },
  ] },
  { id:'2026-11-14-agente-2-4', data:'14/11/2026', itens:[
    { titulo:'Programa de impressão 2.4',
      texto:'O programa que imprime as fichas ficou mais seguro: só aceita ordens do Commandah oficial, imprime só em impressoras da rede interna e se atualiza sozinho nas próximas versões. Instale esta versão uma vez em cada computador (baixe de novo, feche o programa antigo pelo ícone perto do relógio, troque o arquivo em C:\\Commandah e abra). O pareamento continua valendo.',
      onde:'Configurações › Impressoras', perms:['impressoras'] },
  ] },
  { id:'2026-11-14-conferencia-no-servidor', data:'14/11/2026', itens:[
    { titulo:'Venda conferida com o cadastro',
      texto:'O sistema agora confere cada venda fechada com o cadastro (preço, desconto, crédito e pagamento). Venda que não bate fica listada no relatório Vendas com divergência. Quem tem o ajuste ligado em Configurações passa a ter a venda recusada na hora. Cancelar item ou comanda e receber fiado também passam a exigir a permissão certa.',
      onde:'Relatórios › Vendas com divergência', perms:['relatorios-gerencia'] },
  ] },
  { id:'2026-11-13-caixa-por-operador', data:'13/11/2026', itens:[
    { titulo:'Caixa por operador',
      texto:'Caixa por operador: cada computador tem o seu caixa, com contagem na abertura e no fechamento. Diferença trava até um administrador ou o dono liberar.',
      onde:'Caixa', perms:['caixa'] },
  ] },
  { id:'2026-11-12-dono-duas-etapas', data:'12/11/2026', itens:[
    { titulo:'Verificação em duas etapas para o dono',
      texto:'O dono pode proteger a conta com um código de 6 números de um aplicativo no celular (Google Authenticator ou parecido). Com ela ligada, quem souber só a senha não entra como dono. Garçom, caixa e cozinha continuam entrando só com o PIN.',
      onde:'Tela do PIN › Proteger a conta do dono', perms:['config-sistema'] },
  ] },
  { id:'2026-11-12-selo-pro', data:'12/11/2026', itens:[
    { titulo:'Recursos do plano Pro',
      texto:'Os recursos que ainda estão chegando (Delivery, SMS, Pix Online, Bot WhatsApp e outros) aparecem no menu com o selo "Pro · em breve", no lugar de "Em construção". Eles continuam sem funcionar por enquanto.',
      onde:'Menu' },
  ] },
  { id:'2026-11-12-primeiro-acesso', data:'12/11/2026', itens:[
    { titulo:'Estabelecimento novo começa do zero',
      texto:'Quem cria um estabelecimento novo responde como atende (sócios, mesas, balcão e onde os pedidos são preparados) e segue uma lista de primeiros passos até a primeira venda. Nada muda para quem já usa o sistema.',
      onde:'Primeiro acesso do administrador', perms:['config-sistema'] },
  ] },
  { id:'2026-11-11-nfce-salvar-emissor', data:'11/11/2026', itens:[
    { titulo:'Salvar o emissor provisório da NFC-e',
      texto:'Quem aparece com "Emissor provisório" agora salva esse emissor no próprio estabelecimento com um clique, sem colar o token. Outro estabelecimento continua começando sem emissor, com o campo vazio para cadastrar o dele.',
      onde:'Configurações › NFC-e (nota fiscal)', perms:['config-sistema'] },
  ] },
  { id:'2026-11-11-pin-obvio', data:'11/11/2026', itens:[
    { titulo:'PIN fácil de adivinhar precisa ser trocado',
      texto:'Quem entra com um PIN óbvio (1234, 0000, 123456 ou outra sequência) troca o PIN logo ao entrar, antes de operar. Administrador passa a usar 6 dígitos. Ao cadastrar ou redefinir um colaborador, esses PINs não são mais aceitos.',
      onde:'Tela de entrada (PIN)' },
  ] },
  { id:'2026-11-11-cadastro-convite', data:'11/11/2026', itens:[
    { titulo:'Estabelecimento novo só com convite',
      texto:'Criar um estabelecimento novo no Commandah passou a exigir o código de convite que o cliente recebe ao contratar. Ninguém de fora consegue mais abrir uma conta sozinho. Quem já usa o sistema não precisa fazer nada.',
      onde:'Tela de entrada › Criar novo estabelecimento', perms:['config-sistema'] },
  ] },
  { id:'2026-11-11-nfce-emissor', data:'11/11/2026', itens:[
    { titulo:'Emissor de NFC-e de cada estabelecimento',
      texto:'Cada estabelecimento emite a NFC-e pela própria conta na Brasil NFe. O dono cadastra o token da conta na tela da NFC-e; o token fica guardado só no servidor. A nota de verdade (produção) só sai depois que a equipe do Commandah libera o estabelecimento.',
      onde:'Configurações › NFC-e (nota fiscal)', perms:['config-sistema'] },
  ] },
  { id:'2026-11-10-xml-cancelamento', data:'10/11/2026', itens:[
    { titulo:'XML do cancelamento no pacote da contabilidade',
      texto:'Ao cancelar uma NFC-e, o sistema guarda o XML do evento de cancelamento. O pacote de Cupons Fiscais passa a levar esse arquivo junto da nota.',
      onde:'Relatórios › Cupons Fiscais', perms:['relatorios-gerencia'] },
  ] },
  { id:'2026-11-10-relatorios', data:'10/11/2026', itens:[
    { titulo:'Relatórios detalhados',
      texto:'Novos relatórios: Conta do Cliente (quem deve, última compra e tudo o que comprou), Relatório de Vendas (com filtro por forma de pagamento e itens), Vendas dos Garçons e Cupons Fiscais, com pacote de planilha e XMLs para a contabilidade.',
      onde:'Relatórios', perms:['relatorios-gerencia'] },
    { titulo:'Vendas contam pela data do pagamento',
      texto:'Comanda aberta à noite e paga no dia seguinte agora conta no dia seguinte. Mais Vendidos passou a mostrar os números do período escolhido.',
      onde:'Relatórios', perms:['relatorios-gerencia'] },
  ] },
  { id:'2026-11-09-pix', data:'09/11/2026', itens:[
    { titulo:'Pix pela chave e Pix pela maquininha',
      texto:'Quando o cliente pagar pela chave CNPJ, use o botão "Pix CNPJ". Quando pagar pelo QR Code da maquininha, use o botão "Pix".',
      onde:'Janela de pagamento', perms:['caixa'] },
  ] },
  { id:'2026-11-09-formas', data:'09/11/2026', itens:[
    { titulo:'Formas de pagamento você escolhe',
      texto:'Agora dá para ligar e desligar as formas de pagamento, criar novas (como "Pago online") e dizer quem confere cada uma. O Fiado e o Vale só aparecem na venda se estiverem ligados.',
      onde:'Financeiro › Organização de Contas › Formas de Pagamento', perms:['pagamentos'] },
    { titulo:'Fechamento do caixa: o que contar',
      texto:'Ao fechar, conte o dinheiro e as outras formas que o administrador marcou para você. Você digita o que contou e finaliza; quem vê o valor esperado e a diferença é o administrador.',
      onde:'Principal › Caixa › Abrir/Fechar › Fechar Caixa', perms:['caixa'] },
    { titulo:'Fechamento por forma de pagamento',
      texto:'O fechamento mostra uma linha para cada forma, com o esperado, o contado e a diferença. O recebimento de fiado em Pix ou outra forma aparece separado ("Pix fiado").',
      onde:'Relatórios › Caixa › Histórico do Caixa', perms:['relatorios-gerencia'] },
    { titulo:'Conferência de pagamentos',
      texto:'O administrador confere o que entrou em cartão, Pix e vales e marca vários pagamentos de uma vez.',
      onde:'Financeiro › Conferência › Conferência de pagamentos', perms:['conferir-pagamentos'] },
  ] },
  { id:'2026-11-09', data:'09/11/2026', itens:[
    { titulo:'Novo perfil: Garçom',
      texto:'Para quem atende pelo celular: lança pedido e fecha comanda. Fiado, caixa e cadastros continuam com o caixa e o administrador.',
      onde:'Colaboradores › Editar › Acesso e Permissões', perms:['usuarios'] },
    { titulo:'Produtos em falta',
      texto:'Acabou um item? Pause o produto e ele sai da venda em todos os aparelhos em até 30 segundos. Ative de novo na mesma tela.',
      onde:'Menu › Produtos em falta', perms:['pausar-produto'] },
    { titulo:'Diária de freelancer',
      texto:'Registre a diária como retirada, com o nome da pessoa. Ela aparece separada no fechamento do caixa.',
      onde:'Caixa › Retirada › Diária de freelancer', perms:['caixa'] },
    { titulo:'Conta do colaborador',
      texto:'Cliente do tipo Colaborador tem desconto na comanda, e o consumo fica na conta dele. A comanda fecha só no caixa, e o administrador dá baixa como "Descontado do salário".',
      onde:'Clientes › Editar › Tipo de cliente; Conta Corrente (Fiado)', perms:['associados','receber-fiado'] },
    { titulo:'Cancelar NFC-e: só o administrador',
      texto:'O cancelamento da nota fiscal passou a ser feito apenas pelo administrador.',
      onde:'Comanda fechada › Cancelar NFC-e', perms:['caixa'] },
  ] },
  { id:'2026-11-08', data:'08/11/2026', itens:[
    { titulo:'Entrada mais rápida',
      texto:'O aparelho lembra quem entrou por último ("Continuar como …", só falta o PIN). Para outra pessoa, digite o nome na busca e tecle Enter.',
      onde:'Tela de entrada (login)' },
    { titulo:'Duplo clique abre o item certo',
      texto:'Nas listas com pesquisa ou rolagem, o duplo clique não pula mais para o primeiro item da lista.',
      onde:'Categorias, Insumos, Clientes, Fornecedores, Observações e as outras listas de cadastro',
      perms:['categorias','insumos','associados','fornecedores','observacoes','perguntas','pagamentos','locais'] },
    { titulo:'Ordenar produtos pela coluna',
      texto:'Clique no título de qualquer coluna: ▲ crescente, ▼ decrescente; o 3º clique volta à ordem normal.',
      onde:'Gestão › Produtos', perms:['produtos'] },
    { titulo:'Foto do produto sem limite de tamanho',
      texto:'Qualquer foto entra (até 25 MB); o sistema reduz sozinho para 600 × 600.',
      onde:'Gestão › Produtos › Editar › Selecionar imagem', perms:['produtos'] },
  ] },
];

function chaveNovidadesVistas(){
  const tenant = (typeof storageApi!=='undefined' && storageApi && storageApi.tenantId) || 'local';
  return 'commandah:novidades-vistas:'+tenant+':'+(currentUser && currentUser.id || '');
}
function novidadesVistas(){
  try{ return JSON.parse(localStorage.getItem(chaveNovidadesVistas())||'[]'); }catch(e){ return []; }
}
function marcarNovidadesVistas(ids){
  try{ localStorage.setItem(chaveNovidadesVistas(), JSON.stringify([...new Set([...novidadesVistas(), ...ids])])); }catch(e){}
}
// Entradas com os itens que esta pessoa pode ver (entrada sem nenhum item visível some).
function novidadesDoUsuario(){
  return NOVIDADES.map(n=>({ ...n, itens:n.itens.filter(it=>!it.perms || it.perms.some(p=>hasPerm(p))) })).filter(n=>n.itens.length);
}
// 11/12 (dono, visual A de 4: "a tela das novidades do sino também está horrível"): a janela separa por dia
// (Hoje, Ontem, dd/mm), mostra só o título e o caminho de cada item, abre o texto ao tocar (details) e tem o botão
// "Ir para" quando o caminho bate com um item do menu que a pessoa pode abrir. Mostra os últimos 7 dias;
// "Ver mais antigas" abre tudo. A primeira novidade ainda não vista vem aberta.
let novidadesTodas = false;
function novidadesDataNum(d){ const m = String(d||'').match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? Date.UTC(+m[3], +m[2]-1, +m[1]) : 0; }
function novidadesRotuloDia(d){
  const hoje = new Date(), h0 = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()), n = novidadesDataNum(d), curto = String(d||'').slice(0,5);
  return n===h0 ? 'Hoje · '+curto : n===h0-86400000 ? 'Ontem · '+curto : curto;
}
// Item do menu cujo nome aparece no caminho "Onde" (do fim para o começo), se a pessoa puder abrir.
function novidadesIrPara(onde){
  if(!onde || typeof RIBBON_TABS==='undefined' || !currentUser) return null;
  const allowed = userPermissions(currentUser);
  const itens = RIBBON_TABS.flatMap(t=>(t.groups||[]).flatMap(g=>g.items||[]));
  const partes = String(onde).split(/\s*›\s*/).map(x=>x.trim().toLocaleLowerCase('pt-BR')).reverse();
  for(const p of partes){
    const it = itens.find(i=>String(i.label||'').toLocaleLowerCase('pt-BR')===p);
    if(!it) continue;
    const a = ribbonItemAction(it, allowed);
    return a.enabled && !a.emConstrucao ? { label:it.label, onclick:a.onclick } : null;
  }
  return null;
}
function htmlNovidades(lista, naoVistas){
  const limite = novidadesTodas ? 0 : Math.max(...lista.map(n=>novidadesDataNum(n.data))) - 6*86400000;
  const visiveis = lista.filter(n=>novidadesDataNum(n.data)>=limite);
  const dias = [];
  visiveis.forEach(n=>{ let d = dias.find(x=>x.data===n.data); if(!d){ d = { data:n.data, itens:[] }; dias.push(d); } n.itens.forEach(it=>d.itens.push({ ...it, novo:naoVistas.has(n.id) })); });
  let abriu = false;
  const item = it=>{
    const ir = novidadesIrPara(it.onde);
    const aberto = it.novo && !abriu; if(aberto) abriu = true;
    return `<details class="nov-item${it.novo?' nov-novo':''}" ${aberto?'open':''}><summary><span class="nov-tit">${it.novo?'<span class="tag nov-tag">Novo</span>':''}<b>${h(it.titulo)}</b></span>${it.onde?`<span class="nov-onde">${h(it.onde)}</span>`:''}</summary><p>${h(it.texto)}</p>${ir?`<button type="button" class="op-btn nov-ir" onclick="closeModal();${ir.onclick}">Ir para ${h(ir.label)}</button>`:''}</details>`;
  };
  const corpo = dias.map(d=>{ const novas = d.itens.filter(i=>i.novo).length;
    return `<section class="nov-dia"><div class="nov-dia-cab"><b>${h(novidadesRotuloDia(d.data))}</b>${novas?`<span>${novas} nova${novas>1?'s':''}</span>`:''}</div>${d.itens.map(item).join('')}</section>`; }).join('');
  const resto = lista.length - visiveis.length;
  const rodape = `<div class="nov-rodape"><span>${novidadesTodas?'Mostrando todas as novidades':'Mostrando os últimos 7 dias'}</span>${resto?`<button type="button" class="op-btn" id="novMais" onclick="novidadesTodas=true;abrirNovidades(true)">Ver mais antigas</button>`:''}</div>`;
  return `<div class="novidades">${corpo}</div>${rodape}`;
}
// 10/12 (dono, visual C): as novidades não abrem mais sozinhas ao entrar. O sino embaixo da logo mostra
// quantas atualizações esta pessoa ainda não viu neste aparelho; tocar no sino abre a lista e zera o número.
function novidadesNaoVistas(){
  const vistas = new Set(novidadesVistas());
  return novidadesDoUsuario().filter(n=>!vistas.has(n.id)).reduce((t,n)=>t+n.itens.length, 0);
}
// 10/12 noite (dono): cobrança para conferir (paga na maquininha sem venda, valor diferente...) avisa só no sino,
// não mais no WhatsApp do clube. Conta as cobranças com motivo e ainda não conferidas (a mesma lista de Cobranças).
let sinoConferir = 0;
function sinoPodeConferir(){
  return !!(currentUser && typeof hasPerm==='function' && hasPerm('conferir-pagamentos') && typeof isAdminUser==='function' && isAdminUser()
    && typeof isCloudMode==='function' && isCloudMode() && typeof supabaseClient!=='undefined' && supabaseClient);
}
async function sinoConferirCarregar(){
  if(!sinoPodeConferir()){ sinoConferir = 0; novidadesSinoAtualizar(); return; }
  try{
    const { count, error } = await supabaseClient.from('cobrancas').select('id', { count:'exact', head:true }).not('conferir','is',null).is('conferido_em',null);
    if(!error) sinoConferir = count||0;
  }catch(e){ /* sem rede: fica o número de antes */ }
  novidadesSinoAtualizar();
}
setInterval(()=>{ if(typeof currentUser!=='undefined' && currentUser) sinoConferirCarregar(); }, 120000);
function novidadesSinoAtualizar(){
  const conf = currentUser && sinoPodeConferir() ? sinoConferir : 0;
  const n = (currentUser ? novidadesNaoVistas() : 0) + conf, el = document.getElementById('wbSinoN');
  if(el){ el.hidden = !n; el.textContent = n>9 ? '9+' : String(n); }
  const sino = document.getElementById('btnNovidades');
  if(sino) sino.setAttribute('aria-label', (n ? 'Novidades: '+n+' nova'+(n>1?'s':'') : 'Novidades')+(conf ? ', '+conf+' cobrança'+(conf>1?'s':'')+' para conferir' : ''));
  const nome = currentUser ? String(currentUser.name||currentUser.username||'').trim() : '';
  const qn = document.getElementById('wbQuemNome'), av = document.getElementById('wbAv');
  if(qn) qn.textContent = nome || 'Usuário';
  if(av) av.textContent = (nome||'?').charAt(0).toUpperCase();
}
// Ao entrar: só atualiza o sino (antes abria a janela com as novidades não vistas).
function mostrarNovidadesAoEntrar(){ novidadesSinoAtualizar(); sinoConferirCarregar(); }
// Ajuda › Novidades: todo o histórico que a pessoa pode ver.
function abrirNovidades(mais){
  if(!mais) novidadesTodas = false;
  const lista = novidadesDoUsuario();
  const conf = sinoPodeConferir() ? sinoConferir : 0;
  if(!lista.length && !conf){ toast('Nenhuma novidade para o seu perfil.'); return; }
  const vistas = new Set(novidadesVistas());
  if(!mais) abrirNovidades.naoVistas = new Set(lista.filter(n=>!vistas.has(n.id)).map(n=>n.id));
  marcarNovidadesVistas(lista.map(n=>n.id));
  novidadesSinoAtualizar();
  const aviso = conf ? `<div class="sino-conferir" role="alert"><div><b>${conf} cobrança${conf>1?'s':''} para conferir</b><span>Paga na maquininha sem venda, valor diferente ou pago duas vezes.</span></div><button type="button" class="btn btn-primary" onclick="closeModal();switchView('cobrancas')">Abrir Cobranças</button></div>` : '';
  openModal('Novidades', aviso + (lista.length ? htmlNovidades(lista, abrirNovidades.naoVistas||new Set()) : ''));
  document.querySelector('#modalRoot .modal')?.classList.add('novidades-modal');
}
