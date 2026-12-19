/* ============ CENTRAL DE AJUDA: CONTEÚDO ============ */
/* 05/12/2026. Um objeto por artigo:
   { id, cat, titulo, popular?, perfis?, intro, onde?, passos?, secoes?:[{h,p?,lista?,numerada?}], dicas?, atencao?, ver?:[ids], tags?, atualizado? }
   [[Menu › Tela]] vira o destaque de caminho. Texto em português simples, do jeito que a equipe fala.
   REGRA (dono, 05/12): toda regra, função ou tela nova do sistema entra aqui no mesmo PR (artigo novo ou
   atualizado, com "atualizado" na data), junto da entrada em NOVIDADES (assets/js/sistema/novidades.js). */
window.AJUDA_ASSUNTOS = [
  { id:'primeiros-passos', nome:'Primeiros passos', desc:'Entrar, PIN, atualizações e navegação' },
  { id:'caixa', nome:'Caixa', desc:'Abrir, fechar, passar o caixa e lançamentos' },
  { id:'cofre', nome:'Cofre', desc:'Sangrias, troco e recolhimento' },
  { id:'comandas', nome:'Comandas e pedidos', desc:'Abrir comanda, Novo pedido e itens' },
  { id:'ficha', nome:'Ficha (balcão)', desc:'Venda rápida no caixa e cliente avulso' },
  { id:'pagamento', nome:'Pagamento', desc:'Formas, troco, desconto, dividir a conta' },
  { id:'garcom', nome:'App do garçom', desc:'Pedidos e cobrança pelo celular' },
  { id:'cozinha', nome:'Cozinha e Monitor de Pedidos', desc:'Monitor de preparo e TV do cliente' },
  { id:'impressao', nome:'Impressoras e fichas', desc:'Programa de impressão, modelo e corte' },
  { id:'produtos', nome:'Produtos', desc:'Cadastro, tamanhos, opções e código de barras' },
  { id:'estoque', nome:'Estoque', desc:'Estoque por produto, contagem e insumos' },
  { id:'notas-compra', nome:'Notas de compra', desc:'Notas dos fornecedores e compra sem nota' },
  { id:'clientes', nome:'Clientes e sócios', desc:'Cadastro, cota, colaborador e privacidade' },
  { id:'fiado', nome:'Fiado (Conta Corrente)', desc:'Bloqueio, pagamento, crédito e cobrança' },
  { id:'maquininhas', nome:'Maquininhas e TEF', desc:'Taxas, vínculos e cobrança integrada' },
  { id:'pix', nome:'Pix e Mercado Pago', desc:'Chave Pix, QR e link de pagamento' },
  { id:'nfce', nome:'Cupom fiscal (NFC-e)', desc:'Emissão, CPF na nota e cancelamento' },
  { id:'financeiro', nome:'Financeiro', desc:'Contas a pagar, categorias e conferência' },
  { id:'relatorios', nome:'Relatórios', desc:'Vendas, caixas, recebimentos e DRE' },
  { id:'whatsapp', nome:'WhatsApp', desc:'Conversas, conta e cobrança do fiado' },
  { id:'cardapio', nome:'Cardápio digital (QR)', desc:'Cardápio na mesa e pedido pelo celular' },
  { id:'delivery', nome:'Delivery', desc:'Pedidos do iFood, 99Food e Keeta numa fila só' },
  { id:'marketing', nome:'Marketing', desc:'Cupons de desconto' },
  { id:'equipe', nome:'Equipe e acesso', desc:'Colaboradores, perfis, PIN e segurança' },
  { id:'configuracoes', nome:'Configurações', desc:'Central de configurações e ajustes gerais' },
  { id:'escritorio', nome:'Escritório de contabilidade', desc:'Acesso do contador e arquivos' },
  { id:'dono', nome:'Página do dono', desc:'Números do dia no celular e gerentes' },
  { id:'totem', nome:'Totem de autoatendimento', desc:'Pedido pelo próprio cliente' }
];

window.AJUDA_ARTIGOS = [

/* ---------- 01 PRIMEIROS PASSOS ---------- */
{ id:'mapa-do-menu', cat:'primeiros-passos', atualizado:'16/12/2026', popular:true, titulo:'Onde fica cada tela? (mapa do menu)',
  perfis:['Todos'],
  intro:'Em 05/12/2026 o menu foi reorganizado para cada assunto ficar num lugar só. Nenhuma função mudou, só o caminho.',
  secoes:[
    { h:'Principal (menu da esquerda)', lista:['Caixa: Abrir/Fechar. Os ajustes do caixa (caixa por operador, nomes, troco e impressora de cada caixa) ficam em <b>Configurações › Configurações do Sistema › Caixa</b> (administrador).','Pedidos: Mesas, Comandas, Caixa/PDV, Monitor de Cozinha.','Clientes e WhatsApp (o WhatsApp se configura pelo botão <b>Configurar WhatsApp</b> dentro da própria tela).'] },
    { h:'Produtos', lista:['Produtos: cadastro, Alterar em Lote e <b>Produtos em falta</b>.','Organização de Produtos: grupos de opções, observações, categorias, grades.','<b>Estoque e Compras</b>: estoque, insumos, Notas de compra (o XML da nota entra pelo botão <b>Importar XML</b>) e Fornecedores.'] },
    { h:'Financeiro', lista:['<b>Recebimentos</b>: Formas de Pagamento, Pix Online, Cobranças, Conferência de pagamentos.','Contas a Pagar / Receber.','Organização de Contas: categorias e contas bancárias.','Fiado: Conta Corrente.','<b>Fiscal</b>: NFC-e, Cupons Fiscais, Exportar para o Contador.'] },
    { h:'Marketing', lista:['<b>Promoções e cupons</b>: um item só, com as abas Promoções, Fidelidade e Cupons.'] },
    { h:'Relatórios', lista:['Vendas (com Meu Negócio e Resumo do Dia), Caixa, Fiado, Financeiro, Estoque e Auditoria (com Logs).'] },
    { h:'Apps', lista:['Atendimento online: Fila, Agendados, Cardápio Digital.','<b>Delivery</b>: pedidos do iFood, 99Food e Keeta numa fila só (a conexão está chegando; hoje a tela mostra um exemplo).','<b>Pagamentos</b>: TEF (maquininhas, taxas e integração).','Telas e monitores: Painel de Senhas, Monitor de Pedidos.','Ferramentas: Mobile (app do garçom), Balança, Connect, Mapas, Bina.'] },
    { h:'Configurações', lista:['Estabelecimento, Equipe e acesso, Áreas e impressão (com <b>Horário da Cozinha</b>), Dados e registros, Plano e ajuda.'] }
  ],
  dicas:['Em cada área há uma busca no topo: digite o nome da tela.'] },
{ id:'menu-recolhido', cat:'primeiros-passos', atualizado:'18/12/2026', titulo:'Como recolher ou deixar aberto o menu da esquerda?',
  perfis:['Todos'],
  intro:'No computador, o menu da esquerda fica recolhido: cada tela mostra o ícone com o nome curto embaixo (por exemplo, "Em falta" e "Ajustes"). Assim sobra mais espaço para a tela.',
  passos:['Recolhido, o menu fica sempre pequeno, mesmo com o mouse em cima.','Quer ver os nomes inteiros? Toque no alfinete no pé do menu (<b>Deixar aberto</b>): o menu fica aberto.','Para recolher de novo, toque em <b>Recolher menu</b>.'],
  dicas:['A escolha fica guardada em cada computador.','O Modo escuro também fica no pé do menu (ícone da lua).','No celular o menu continua sendo a faixa do topo.'] },

{ id:'entrar-com-pin', cat:'primeiros-passos', atualizado:'19/12/2026', popular:true, titulo:'Como entrar no Commandah com o PIN?',
  perfis:['Todos'],
  intro:'Cada pessoa da equipe entra com o <b>próprio PIN</b>. É pelo PIN que o sistema sabe quem lançou cada pedido, quem abriu o caixa e quem deu cada desconto.',
  onde:'Tela de entrada do sistema (app.commandah.com.br)',
  passos:[
    'Abra <b>app.commandah.com.br</b> no computador, tablet ou celular.',
    'Toque no seu nome. Se não aparecer, digite o nome na busca e tecle <b>Enter</b>.',
    'Digite o seu PIN.',
    'Na próxima vez o aparelho lembra quem entrou por último e mostra <b>Continuar como…</b>: só falta o PIN.'
  ],
  dicas:['Na entrada com e-mail e senha do dono, toque no <b>olho</b> dentro do campo Senha para ver o que digitou. No computador, depois da senha é só teclar <b>Enter</b> para entrar.','Precisa entrar como dono neste aparelho (por exemplo, para ligar ou trocar o aplicativo autenticador)? Toque em <b>Sair deste aparelho e entrar com o e-mail do dono</b>, embaixo da lista. O aparelho volta para a tela de e-mail e senha; as vendas continuam salvas.','No celular, use “Adicionar à tela inicial” do navegador: o Commandah abre como um aplicativo.'],
  atencao:[
    'Nunca use o PIN de outra pessoa. Tudo o que for lançado fica no nome de quem entrou.',
    'Se aparecer que o PIN <b>não pôde ser conferido</b>, o problema é a internet, não o PIN. Confira a conexão e tente de novo.'
  ], ver:['pin-facil','sessao-unica'] },

{ id:'endereco-novo', cat:'primeiros-passos', atualizado:'09/12/2026', titulo:'O endereço do sistema mudou para app.commandah.com.br. O que eu faço?',
  perfis:['Todos'],
  intro:'O sistema agora fica em <b>app.commandah.com.br</b>. O endereço antigo, commandah.com.br, passa a ser a página que apresenta o Commandah. Cada aparelho muda sozinho e leva junto o que já estava configurado nele.',
  onde:'Qualquer aparelho que abra o sistema',
  passos:[
    'Abra o sistema como sempre. Com o aparelho parado (sem janela aberta e sem venda pela metade), ele muda sozinho para <b>app.commandah.com.br</b> em até um minuto.',
    'Vão junto: quem entrou por último, qual caixa é este computador, a TV que entra sozinha, a impressora deste aparelho e a cópia para vender sem internet.',
    'Se houver venda guardada sem internet, o aparelho envia primeiro e só muda depois.',
    'Nos favoritos e na tela inicial do celular, troque o atalho para <b>app.commandah.com.br</b>.'
  ],
  atencao:[
    'Se depois da mudança o aparelho pedir o PIN de novo, é normal: entre com o seu PIN.',
    'Se algo ficar faltando (por exemplo, o computador não sabe mais qual caixa é), avise o administrador.'
  ],
  dicas:['O administrador vê em Relatórios › Log quais aparelhos já mudaram: aparece <b>Aparelho mudou para app.commandah.com.br</b>.'],
  ver:['entrar-com-pin'] },
{ id:'pin-facil', cat:'primeiros-passos', titulo:'Por que o sistema pediu para trocar o meu PIN?',
  perfis:['Todos'],
  intro:'PINs fáceis de adivinhar, como 1234, 0000, 123456 ou outras sequências, não são aceitos. Quem entra com um PIN assim troca o PIN logo ao entrar, antes de operar.',
  passos:['Entre com o PIN atual.','Na janela que aparece, digite um PIN novo que não seja sequência nem número repetido.','Confirme. A partir daí use o PIN novo.'],
  dicas:['Administrador usa PIN de 6 dígitos.'] },

{ id:'sino-novidades', cat:'primeiros-passos', titulo:'Sino das novidades e troca de usuário',
  perfis:['Todos'],
  intro:'Embaixo da logo ficam o nome de quem está usando o sistema e um sino. O número vermelho no sino é quanto há de novidade que você ainda não viu neste aparelho.',
  passos:['Toque no sino para ler as novidades. O número some depois de abrir.','Para sair, trocar de pessoa ou bloquear o aparelho, toque no seu nome, ao lado do sino.'],
  dicas:['As novidades não abrem mais sozinhas ao entrar: elas esperam no sino.','No celular aparecem só o círculo com a inicial e o sino, no topo.'], atualizado:'10/12/2026' },

{ id:'versao-nova', cat:'primeiros-passos', titulo:'Por que o aparelho voltou para a tela do PIN sozinho?',
  perfis:['Todos'],
  intro:'Quando sai uma atualização do Commandah, todos os aparelhos reiniciam sozinhos e voltam para a tela do PIN. Assim ninguém fica trabalhando numa versão velha.',
  passos:['Entre de novo com o seu PIN.','Pronto: você já está na versão nova. O sino embaixo da logo mostra quantas novidades você ainda não viu: toque nele para ler.'],
  dicas:['Quem estiver no meio de um pedido, com uma janela aberta ou esperando a maquininha termina antes: o aparelho só reinicia depois.'],
  ver:['sessao-unica'] },

{ id:'sessao-unica', cat:'primeiros-passos', titulo:'Por que fui desconectado quando entrei em outro aparelho?',
  perfis:['Todos'],
  intro:'Cada conta de colaborador fica aberta em <b>um aparelho por vez</b>. Se a mesma conta entrar em outro aparelho, o anterior volta para a tela do PIN em até 30 segundos, com um aviso.',
  dicas:['A conta da Cozinha fica de fora dessa regra: ela pode abrir o monitor em mais de uma tela.'],
  atencao:['Se você foi desconectado sem ter entrado em outro lugar, avise o administrador: alguém pode estar usando o seu PIN.'] },

{ id:'navegar-menus', cat:'primeiros-passos', atualizado:'07/12/2026', titulo:'Como encontrar as telas do sistema?',
  perfis:['Todos'],
  intro:'O menu da esquerda leva às áreas do sistema. Relatórios, Configurações, Financeiro, Marketing, Produtos e Apps abrem uma página com os itens em grupos, uma linha explicando cada um e uma busca.',
  passos:[
    'Toque na área no menu da esquerda (por exemplo, <b>Relatórios</b>).',
    'Digite parte do nome na busca do alto ou toque no item.',
    'Dentro de um item, a barra de cima mostra o botão de voltar (ex.: <b>‹ Relatórios</b>) e os outros itens do mesmo grupo.'
  ],
  dicas:['O botão voltar do navegador e o gesto de voltar do celular fazem o mesmo que o voltar do sistema: fecham a janela aberta ou voltam para a tela anterior. Eles não saem do Commandah.','As buscas não diferenciam acento: “acai” acha “Açaí”.','No celular, as listas com muitas colunas (por exemplo <b>Erros do Sistema</b>, <b>Diagnóstico de Serviços</b> e <b>[[Apps › Agendados]]</b>) mostram cada linha como um cartão, com os botões dentro dele. Backup e Ajuda ficam em blocos, um embaixo do outro.'] },

{ id:'esqueci-a-senha', cat:'primeiros-passos', atualizado:'14/12/2026', popular:true, titulo:'Esqueci a senha: como criar uma nova?',
  perfis:['Dono','Escritório de contabilidade','Gerente'],
  intro:'Na tela de entrada, o botão <b>Esqueci a senha</b> fica logo abaixo do campo Senha. Funciona na entrada do estabelecimento, na do escritório de contabilidade e na página do dono. Chega um código de 6 números no seu e-mail; você digita o código e a senha nova no mesmo aparelho.',
  passos:[
    'Na tela de entrada, toque em <b>Esqueci a senha</b> (embaixo do campo Senha).',
    'Confira o e-mail da conta, espere o quadro "não sou robô" e toque em <b>Mandar código</b>.',
    'Abra o seu e-mail (pode ser no celular) e procure a mensagem do Commandah com o código de 6 números. Não achou? Olhe no Spam.',
    'Digite os 6 números nas caixinhas (ou cole o código), escreva a senha nova com 8 letras ou mais e toque em <b>Salvar e entrar</b>.',
    'Se a conta tem o aplicativo autenticador, ele pede o código do aplicativo antes de trocar a senha.'
  ],
  dicas:['O código vale por 1 hora e só uma vez. Não chegou ou venceu? Toque em <b>Não chegou? Mandar de novo</b>.','A senha nova precisa ser diferente da antiga.'],
  atencao:['Ninguém do Commandah pede esse código. Não passe o código para outra pessoa.','Os colaboradores entram com PIN, não com senha: quem esqueceu o PIN fala com o administrador.'],
  tags:['senha','esqueci','recuperar','trocar senha','código','e-mail','entrar'],
  ver:['conta-do-dono-2fa','escritorio-acesso','dono-celular'] },

{ id:'primeiro-acesso', cat:'primeiros-passos', atualizado:'08/12/2026', titulo:'Implantação de um estabelecimento novo',
  perfis:['Dono','Administrador'],
  intro:'Depois do cadastro, o Commandah abre a Implantação em tela cheia: uma pergunta por vez, como no pedido pelo QR da mesa, e depois os primeiros passos até a primeira venda. O Caixa só aparece quando você terminar ou sair.',
  passos:[
    'Crie o estabelecimento na tela de entrada (teste grátis ou código de convite) e entre com o PIN do administrador.',
    'Responda uma pergunta por tela e toque em <b>Próximo passo</b>: nome do negócio, como você atende (mesas, balcão com ficha e, no plano Clube, sócios), quantas mesas, onde os pedidos são preparados, como você recebe e como fala com o cliente.',
    'Na tela das mesas, <b>digite o número</b> ou use os botões <b>− 1</b> e <b>+ 1</b>. Não tem mesas? Toque em <b>Não tenho mesas</b>.',
    'Errou uma resposta? Toque em <b>‹ Voltar</b> no alto. Pagamento e cliente têm <b>Pular por enquanto</b>.',
    'Em seguida vêm os primeiros passos, um por tela (dados, colaboradores, produtos, impressoras e o que você escolheu). <b>Fazer agora</b> abre a tela certa; <b>Já fiz</b> marca os que o sistema não confere sozinho; <b>Fazer depois</b> passa para o próximo.',
    'Para voltar à implantação, toque em [[Implantação]], o primeiro item do menu. Ela também reabre ao entrar, até terminar.',
    'No fim, toque em <b>Começar a vender</b>. O que faltar pode ser feito depois em Configurações.'
  ],
  dicas:['Nada é gravado antes da última pergunta: se fechar no meio, a implantação recomeça do início.','Tudo pode ser mudado depois em Configurações e em Financeiro › Recebimentos.'],
  atencao:['O item Implantação some do menu quando você toca em Começar a vender.','No plano Balcão a nota fiscal (NFC-e) é um adicional.'],
  tags:['assistente','implantação','primeiro acesso','plano','mesas','começar'],
  ver:['conta-do-dono-2fa','cadastrar-colaborador'] },

{ id:'painel-da-equipe', cat:'primeiros-passos', atualizado:'07/12/2026', titulo:'Painel da equipe Commandah (só para a equipe)',
  perfis:['Equipe Commandah'],
  intro:'Página separada do sistema, em commandah.com.br/painel, com todos os estabelecimentos, a ficha de cada cliente e os convites. Tem entrada própria: só a conta da equipe Commandah entra, com senha e verificação em duas etapas. Entrar no painel não muda quem está logado no sistema.',
  passos:[
    'Abra <b>commandah.com.br/painel</b>. Na primeira vez, toque em <b>Primeiro acesso ou esqueci a senha</b>, digite o e-mail da equipe e abra o link que chegar para definir a senha.',
    'Entre com e-mail e senha. Na primeira entrada, o painel pede para ativar a verificação em duas etapas: leia o QR com um aplicativo autenticador e digite o código. Nas próximas, só o código.',
    '<b>Clientes:</b> plano, situação da assinatura, vencimento, último uso, vendas dos últimos 30 dias e andamento da implantação. Clique na linha para abrir a ficha e anotar responsável, telefone e observações.',
    '<b>Convites:</b> escolha o plano (Balcão, Salão ou Clube), escreva o nome do cliente e toque em <b>Gerar convite</b>. Depois toque em <b>Copiar mensagem</b> e cole no WhatsApp do cliente.',
    '<b>Mudar o plano:</b> na ficha do cliente, no quadro <b>Assinatura</b>, escolha o plano, marque os adicionais (NFC-e, WhatsApp, TEF, caixa extra), a situação e o vencimento. O valor da mensalidade aparece embaixo; para um preço combinado (fundador), escreva em <b>Valor combinado</b>. Toque em <b>Salvar assinatura</b>, confira o resumo e toque em <b>Confirmar</b>.',
    'Se o cliente já tem uma mensalidade aberta, marque <b>Atualizar também a mensalidade já aberta</b> para ela passar ao valor novo; sem a marca, o valor novo vale a partir da próxima. Toda mudança fica no quadro <b>Mudanças na assinatura</b>, com data e quem fez.'
  ],
  atencao:['O código do convite aparece só uma vez, logo depois de gerar. Vale 30 dias e só pode ser usado uma vez.','O estabelecimento vê o plano novo ao recarregar o sistema.','Isento ou Cancelada cancelam a mensalidade aberta. Suspensa trava os recursos pagos; caixa e ficha seguem.','Mudar o valor da mensalidade aberta descarta o Pix já gerado: o cliente gera outro em Configurações › Minha Assinatura.'],
  tags:['convite','clientes','plano','assinatura','equipe'] },

{ id:'sem-internet', cat:'primeiros-passos', atualizado:'08/12/2026', popular:true, titulo:'O que fazer quando a internet cai?',
  perfis:['Caixa','Administrador'],
  intro:'O computador do caixa continua vendendo sem internet. As vendas ficam guardadas nele e sobem sozinhas quando a internet voltar, sem repetir.',
  onde:'Faixa amarela no alto da tela › [[Ver]]',
  secoes:[
    { h:'Enquanto a internet está fora', numerada:true, lista:[
      'Aparece a faixa amarela <b>Sem internet · pode continuar vendendo neste computador</b>, e o rodapé mostra <b>● Sem internet</b>.',
      'Continue usando Ficha, Comandas e Caixa como sempre. A ficha sai com o número normal.',
      'Receba em dinheiro ou na maquininha. Na maquininha integrada, passe o cartão digitando o valor nela: a cobrança integrada volta com a internet.',
      'A ficha da impressora deste computador sai na hora. A de impressora ligada em outro computador sai sozinha quando a internet voltar (ou toque em <b>Imprimir aqui</b> no aviso).',
      'A nota fiscal (NFC-e) da venda fica pendente e é emitida sozinha quando a internet voltar.',
      'Não feche o navegador nem limpe os dados dele: as vendas guardadas estão ali.'
    ]},
    { h:'Trocar de operador sem internet', lista:[
      'Entra com o PIN quem já entrou <b>neste computador</b> com internet nos últimos 3 dias. Quem nunca entrou aqui precisa esperar a internet.',
      'O <b>administrador</b> não entra sem internet, por segurança: o PIN dele nunca fica guardado no computador. Deixe um caixa entrar com internet antes do movimento.',
      'Cinco PINs errados bloqueiam aquele nome por 15 minutos neste computador.',
      'Se o computador for desligado ou a página recarregada sem internet, ele abre de novo e mostra só quem pode entrar.'
    ]},
    { h:'Quando a internet volta', numerada:true, lista:[
      'A faixa fica verde: <b>Internet de volta · enviando…</b>, e some sozinha quando tudo subir.',
      'Toque em <b>Ver</b> na faixa para abrir <b>Vendas guardadas</b>: o que está esperando, o que foi enviado hoje e o que precisa de conferência.',
      'Em <b>Precisam de conferência</b> aparece a venda que o servidor não aceitou ou a nota que não saiu, com o que fazer. Depois de conferir, toque em <b>Já conferi</b>.'
    ]}
  ],
  atencao:['Funciona só no computador do caixa. Celular do garçom, cardápio do QR, totem e delivery esperam a internet voltar: use o Wi-Fi do estabelecimento ou leve o pedido ao caixa.',
    'Para funcionar sem internet, o computador precisa ter aberto o Commandah com internet nos últimos 3 dias.'],
  ver:['caiu-internet'] },

{ id:'tela-ajuda', cat:'primeiros-passos', atualizado:'11/12/2026', titulo:'Onde peço ajuda dentro do sistema?',
  intro:'No menu, abra <b>Ajuda</b>. A tela tem a busca, a Central de Ajuda, o WhatsApp do suporte e as folhas para imprimir.',
  passos:['Escreva a dúvida na busca e toque em <b>Buscar</b>: a Central de Ajuda abre já com a pesquisa.','<b>Ver todos os tópicos da ajuda</b> abre a Central com todos os assuntos.','<b>Falar no WhatsApp</b> abre a conversa com o suporte do Commandah, com o nome do estabelecimento e de quem está pedindo ajuda.','Em <b>Folhas para imprimir</b>, escolha a folha (Caixa, Garçom, Cozinha, Caiu a internet, Treino) e toque em <b>Imprimir esta folha</b>.'],
  dicas:['Diagnóstico e Backup ficam em Configurações.'],
  tags:['ajuda','suporte','whatsapp','manual','folha','imprimir','treino'] },

{ id:'caiu-internet', cat:'primeiros-passos', atualizado:'08/12/2026', titulo:'O que fazer quando cai a internet ou a impressora?',
  perfis:['Todos'],
  intro:'Sem internet, o computador do caixa continua vendendo (veja o artigo ao lado). Aqui: o celular do garçom e a impressora.',
  secoes:[
    { h:'Caiu a internet', numerada:true, lista:[
      'No computador do caixa, siga o artigo <b>O que fazer quando a internet cai?</b>: dá para continuar vendendo.',
      'Celular do garçom sem sinal: use o Wi-Fi do estabelecimento ou leve o pedido ao caixa, que lança em <b>Novo pedido</b>.',
      'Apareceu a faixa vermelha <b>“Não foi possível salvar”</b> num cadastro? Não feche a página. Quando a internet voltar, toque em <b>Tentar de novo</b>.'
    ]},
    { h:'Parou a impressora', numerada:true, lista:[
      'Confira papel, tampa fechada e se está ligada. O computador da impressão precisa estar ligado e com internet.',
      'Enquanto isso, a cozinha vê os pedidos no <b>Monitor de Cozinha</b>.',
      'Depois de arrumar, na comanda, toque em <b>Reimprimir</b> nos itens que não saíram.'
    ]}
  ],
  atencao:['Se aparecer erro ao enviar um pedido, ele <b>não</b> foi para a cozinha. Confira a comanda antes de mandar de novo, para não sair dobrado.'],
  ver:['sem-internet','programa-impressao'] },

/* ---------- 02 CAIXA ---------- */
{ id:'abrir-caixa', cat:'caixa', popular:true, titulo:'Como abrir o caixa?',
  perfis:['Caixa','Administrador'],
  intro:'O caixa precisa estar aberto para receber pagamentos. Na abertura você informa o dinheiro de troco que está na gaveta.',
  onde:'[[Caixa]] (menu da esquerda)',
  passos:[
    'Entre com o seu PIN e toque em <b>Caixa</b>.',
    'Com o caixa fechado, aparece o cartão com o campo grande para contar a gaveta.',
    'Conte o dinheiro da gaveta e digite o valor.',
    'Toque em <b>Abrir caixa</b>.',
    'Confira no rodapé: <b>Conexão: Conectado</b> e <b>Caixa: Aberto</b>.'
  ],
  dicas:['Com o “caixa por operador” ligado, cada computador é um caixa (Caixa 1, Caixa 2...). Se o computador ainda não é um caixa, o administrador escolhe ali mesmo qual caixa ele é.'],
  ver:['caixa-por-operador','fechar-caixa'] },

{ id:'fechar-caixa', cat:'caixa', popular:true, titulo:'Como fechar o caixa no fim do turno?',
  perfis:['Caixa','Administrador'],
  intro:'No fechamento você conta o dinheiro da gaveta e as outras formas que o administrador marcou. O fechamento é “às cegas”: quem fecha não vê o valor esperado.',
  onde:'[[Caixa › Fechar / passar o caixa]]',
  passos:[
    'Conte a gaveta <b>antes</b> de fechar.',
    'Toque em <b>Fechar / passar o caixa</b> e escolha <b>Fechar no fim da noite</b>.',
    'Digite o dinheiro contado e as outras formas pedidas e toque em <b>Conferir contagem</b>.',
    'O sistema avisa quanto deixar de troco na gaveta e quanto separar para o cofre.',
    'Confira o que digitou e toque em <b>Finalizar</b>.'
  ],
  atencao:['Use <b>Corrigir contagem</b> só se contou errado, nunca para “fazer bater”. A diferença, se houver, é vista pelo administrador.','Com diferença, o caixa pode ficar travado até um administrador ou o dono liberar.'],
  ver:['passar-caixa','troco-por-caixa','relatorio-caixas'] },

{ id:'passar-caixa', cat:'caixa', titulo:'Como passar o caixa para outra pessoa (troca de turno)?',
  perfis:['Caixa','Administrador'],
  intro:'Na troca de pessoa (por exemplo, na janta), o caixa é passado sem fechar o dia: o dinheiro continua na gaveta.',
  onde:'[[Caixa › Fechar / passar o caixa]]',
  passos:[
    'Quem sai toca em <b>Fechar / passar o caixa</b> e escolhe <b>Passar o caixa</b>.',
    'Se a contagem na passagem estiver ligada, conta a gaveta e confirma.',
    'Quem entra faz login com o próprio PIN e toca em <b>Abrir caixa</b>.'
  ],
  dicas:['O administrador pode desligar “Contar o dinheiro na passagem de caixa” em [[Configurações › Configurações do Sistema › Caixa]]. Desligado, ninguém conta na troca; o fechamento do fim da noite continua contado.'] },

{ id:'novo-lancamento-caixa', cat:'caixa', atualizado:'11/12/2026', titulo:'Como lançar sangria, reforço de troco ou pagamento pelo caixa?',
  perfis:['Caixa','Administrador'],
  intro:'Todo dinheiro que entra ou sai da gaveta fora de uma venda é lançado no caixa, sempre com o motivo.',
  onde:'[[Caixa › Novo lançamento]]',
  passos:[
    'Toque em <b>Novo lançamento</b>.',
    'Escolha o tipo: entrada (reforço de troco), sangria, pagamento de funcionário, diária de freelancer ou outro pagamento.',
    'Digite o valor e o motivo (e o nome de quem recebeu, quando for pagamento).',
    'Pagamento de funcionário ou diária por hora: digite <b>Entrada</b>, <b>Saída</b> e o <b>Valor da hora</b>. O sistema conta as horas e mostra o valor <b>A pagar</b>.',
    'Confirme.'
  ],
  dicas:['A sangria vai para a lista “A recolher” do cofre.','A diária de freelancer aparece separada no fechamento.','Saída antes da entrada conta como turno que virou a noite (18:00 às 02:30 = 8h30).','O valor da hora fica lembrado para aquela pessoa neste computador.','Dá para mudar o valor A pagar à mão (para arredondar). Sem entrada e saída, o valor é livre.','A entrada, a saída e as horas ficam guardadas na observação do lançamento.'],
  atencao:['“Outro pagamento” só o administrador lança.'],
  ver:['cofre-recolher'] },

{ id:'caixa-por-operador', cat:'caixa', titulo:'Como funciona o caixa por operador (vários caixas)?',
  perfis:['Administrador','Dono'],
  intro:'Com o caixa por operador, cada computador tem o seu caixa (Caixa 1, Caixa 2...), com contagem na abertura e no fechamento. Diferença trava até um administrador ou o dono liberar.',
  onde:'[[Configurações › Configurações do Sistema › Caixa]]',
  passos:[
    'Ligue o caixa por operador em <b>Configurações › Configurações do Sistema › Caixa</b> (administrador).',
    'Em cada computador, escolha uma vez <b>Este computador é o…</b> (Caixa 1, Caixa 2...).',
    'Em cada caixa, escolha a <b>Impressora deste caixa</b> e o <b>Troco (R$)</b> que fica de uma noite para a outra.'
  ],
  dicas:[
    'O administrador e o dono veem todos os caixas numa tela: quem está em cada um, desde que horas e se algum está travado.',
    'Ligue <b>Uma pessoa pode abrir vários caixas</b> se a mesma pessoa opera Caixa 1 e Caixa 2 ao mesmo tempo.'
  ],
  ver:['troco-por-caixa','cofre-visao-geral'] },

{ id:'troco-por-caixa', cat:'caixa', titulo:'Como definir o troco que fica em cada caixa?',
  perfis:['Administrador'],
  intro:'Cada caixa tem o campo <b>Troco (R$)</b>: o dinheiro que fica na gaveta de uma noite para a outra. O que passar do troco vai para o cofre.',
  onde:'[[Configurações › Configurações do Sistema › Caixa]]',
  passos:['Abra <b>Caixa por operador</b>.','No caixa desejado, preencha <b>Troco (R$)</b>.','Salve. No fechamento, o sistema avisa: “Deixe R$ X de troco na gaveta e separe R$ Y para o cofre.”'] },

{ id:'fechamentos-anteriores', cat:'caixa', titulo:'Como ver os meus fechamentos anteriores?',
  perfis:['Caixa'],
  intro:'O operador vê só os turnos que ele mesmo fechou, com as transações de cada um. O caixa de outra pessoa não aparece.',
  onde:'[[Caixa › Fechamentos anteriores]]',
  ver:['relatorio-caixas'] },

/* ---------- 03 COFRE ---------- */
{ id:'cofre-visao-geral', cat:'cofre', popular:false, titulo:'Para que serve o Cofre?',
  perfis:['Administrador'],
  intro:'O Cofre guarda o dinheiro que sai dos caixas (sangrias e sobra do fechamento). Ele mostra o saldo, o que falta recolher e o extrato. Só aparece para o administrador e com o caixa por operador ligado.',
  onde:'[[Caixa › Todos os caixas › Cofre]] (último item da lista)',
  secoes:[{ h:'As seis escolhas do Cofre', lista:[
    '<b>A recolher</b>: sangrias esperando chegar ao cofre.',
    '<b>Contar cofre</b>: confere o saldo; a diferença fica no extrato.',
    '<b>Abastecer caixa</b>: leva troco do cofre para um caixa.',
    '<b>Recolher de caixa fechado</b>: traz o dinheiro de um caixa que já fechou.',
    '<b>Outra saída</b>: qualquer outra retirada, com motivo.',
    '<b>Extrato</b>: tudo o que entrou e saiu.'
  ]}],
  ver:['cofre-recolher'] },

{ id:'cofre-recolher', cat:'cofre', titulo:'Como recolher uma sangria no cofre?',
  perfis:['Administrador'],
  intro:'A sangria tirada do caixa entra na lista “A recolher”. Quando o dinheiro chega ao cofre, o administrador confirma e conta o valor.',
  onde:'[[Cofre › A recolher]]',
  passos:['Abra o Cofre e toque em <b>A recolher</b>.','Escolha a sangria.','Conte o dinheiro e digite o valor recebido.','Confirme. Se não bater, a diferença fica registrada no extrato.'] },

/* ---------- 04 COMANDAS ---------- */
{ id:'abrir-comanda', cat:'comandas', popular:true, titulo:'Como abrir uma comanda?',
  perfis:['Caixa','Garçom','Administrador'],
  intro:'A comanda junta tudo o que um cliente consome até pagar. No clube, a comanda é do sócio (pela cota).',
  onde:'[[Pedidos › Comandas]]',
  passos:['Toque em <b>+ Abrir comanda</b>.','Busque o cliente pelo nome ou pela cota (só números = cota exata).','Confirme. A comanda aparece na lista de comandas em andamento.'],
  dicas:['Cliente avulso (sem cota) não abre comanda: escolha os itens e o local e o sistema vai direto para o pagamento.','Se a pessoa já tem comanda aberta (aberta em qualquer aparelho, inclusive pelo garçom), o sistema abre a dela em vez de criar outra.'],
  atencao:['Se aparecer <b>Consumo bloqueado</b>, o cliente tem fiado pendente. Receba o pagamento ou chame o administrador.'],
  ver:['novo-pedido','bloqueio-fiado'] },

{ id:'novo-pedido', cat:'comandas', popular:true, titulo:'Como lançar um Novo pedido na comanda?',
  perfis:['Caixa','Administrador'],
  intro:'O Novo pedido lança itens na comanda e manda as fichas para a cozinha, o bar ou a churrasqueira. Ele tem duas etapas: primeiro os itens, depois a entrega.',
  onde:'[[Comandas › abrir a comanda › Novo pedido]]',
  passos:[
    'Abra a comanda e toque em <b>Novo pedido</b>.',
    'Toque na categoria e nos produtos. A busca procura em todos os produtos, mesmo dentro de uma categoria. Na comanda que já tem pedidos, o primeiro bloco é <b>Já pedidos</b>.',
    'Produto com opções (tamanho, sabor, ponto) abre a escolha. Para alterar um item do carrinho, toque no lápis.',
    'Avance para a entrega: escolha <b>quem está pedindo</b>, o <b>local de entrega</b> (digite parte do nome ou o número da mesa) e a <b>observação do pedido</b>, se houver.',
    'Na linha <b>Fichas</b>, escolha <b>Tudo junto</b> ou <b>Uma por item</b>.',
    'Confirme. As fichas saem nas impressoras de cada estação e o pedido aparece no Monitor da cozinha.'
  ],
  dicas:['Com leitor de código de barras no caixa, é só bipar: o produto entra no pedido.','Se um produto voltar ao estoque enquanto você lança, ele aparece em até 10 segundos, sem sair do pedido.'],
  atencao:['Todo pedido pede o local de entrega. Se o cliente vai buscar, escolha <b>Retirar no balcão</b>.'],
  ver:['fichas-tudo-junto','observacao-pedido','editar-item-enviado'] },

{ id:'fichas-tudo-junto', cat:'comandas', atualizado:'10/12/2026', titulo:'Fichas: tudo junto ou uma por item?',
  perfis:['Caixa','Administrador','Garçom'],
  intro:'Ao enviar um pedido, o caixa, o administrador e o garçom escolhem como as fichas saem. <b>Tudo junto</b> imprime uma ficha com todos os itens. <b>Uma por item</b> separa cada item e cada unidade (2 cervejas + 1 batata = 3 fichas).',
  onde:'[[Novo pedido › Entrega › Fichas]] e, no app do garçom, [[Revisar › Como imprimir as fichas]]',
  dicas:['A escolha fica guardada no aparelho.'],
  atencao:['Na impressora da <b>cozinha</b>, cada item sempre sai numa ficha própria, uma por unidade, qualquer que seja a escolha.'],
  ver:['ficha-por-impressora'] },

{ id:'observacao-pedido', cat:'comandas', titulo:'Como mandar uma observação para a cozinha?',
  perfis:['Caixa','Garçom'],
  intro:'A observação do pedido (“sem cebola”, “ponto da carne”) sai impressa na ficha, aparece no Monitor da cozinha e fica no histórico da comanda.',
  passos:['No Novo pedido (ou no app do garçom), preencha <b>Observação do pedido</b> na etapa de entrega.','Para um item só, use a observação do item ao escolher as opções.'],
  dicas:['O tamanho da letra da observação na ficha é ajustável em [[Configurações › Impressoras › Modelo da ficha]].'] },

{ id:'editar-item-enviado', cat:'comandas', titulo:'Como mudar a quantidade de um item já enviado?',
  perfis:['Caixa','Administrador'],
  intro:'Na comanda, o item já enviado tem o botão <b>Quantidade</b> (lápis).',
  passos:['Abra a comanda e encontre o item no histórico.','Toque no lápis de <b>Quantidade</b>.','Aumentar manda só a diferença para a cozinha. Diminuir tira só a parte que sai, devolve o estoque e corrige o Monitor.','Para diminuir, um administrador escolhe o nome dele e digita o PIN na mesma janela.'],
  dicas:['Antes de enviar, use <b>Editar</b> no carrinho para trocar tamanho, sabores, adicionais ou observação.'],
  ver:['cancelar-item'] },

{ id:'cancelar-item', cat:'comandas', titulo:'Como cancelar ou reimprimir um item da comanda?',
  perfis:['Caixa','Administrador'],
  intro:'O histórico da comanda mostra os itens agrupados por lançamento. Cada linha tem os ícones de Reimprimir, Repetir e Cancelar (pare o mouse em cima para ver o nome).',
  passos:['Abra a comanda.','No item errado, toque em <b>Cancelar</b>. O item fica riscado e o estoque volta.','Ficha que não saiu: toque em <b>Reimprimir</b>. O ícone do lançamento reimprime todos os itens dele.'],
  atencao:['Item que já foi para a cozinha só sai com o PIN de um administrador, digitado na janela de cancelar (vale também para diminuir a quantidade). Item ainda pendente sai sem PIN. O nome de quem autorizou fica no histórico.','<b>Cancelar comanda</b> (Mais Opções) segue a mesma regra: com algum item já enviado para a cozinha, pede o PIN de um administrador; sem nada enviado, cancela como antes.'], atualizado:'10/12/2026' },

{ id:'imprimir-comanda', cat:'comandas', titulo:'Como imprimir a comanda completa?',
  perfis:['Caixa','Garçom','Administrador'],
  intro:'Quando o cliente pede a conta, o botão Imprimir da comanda (e da Conta Resumida) imprime cada produto com a quantidade e o preço de cada um (2 x R$ 8,00 = R$ 16,00), o crédito, o serviço e o total.',
  passos:['Abra a comanda e toque em <b>Imprimir</b>. No app do garçom, toque em <b>Imprimir conta</b>.','O administrador escolhe a impressora na janela “Onde imprimir a comanda?” (ou “Imprimir aqui (navegador)”). A última escolha fica marcada.','Os demais imprimem direto na impressora do caixa.'],
  dicas:['A conta sempre mostra o preço de cada produto, mesmo que a ficha da cozinha esteja em “Total da linha”.','Colaborador marcado como “não imprime” não vê o botão.'] },

{ id:'bloquear-pedido', cat:'comandas', titulo:'Para que serve o Bloquear pedido?',
  perfis:['Caixa'],
  intro:'<b>Bloquear pedido</b> impede novos pedidos na comanda, por exemplo quando o cliente já pediu a conta. No app do garçom, a comanda aparece com cadeado.' },

{ id:'mandar-conta-whatsapp', cat:'comandas', titulo:'Como mandar a conta da comanda pelo WhatsApp?',
  perfis:['Caixa','Administrador'],
  intro:'Na comanda aberta de um cliente, <b>Mandar conta pelo WhatsApp</b> envia pelo número do estabelecimento a conta em imagem (itens com data e hora, total e QR do Pix) e, em seguida, o código Pix copia e cola.',
  passos:['Abra a comanda e toque em <b>Mandar conta pelo WhatsApp</b>.','A comanda fica com o selo <b>Conta enviada · aguardando Pix</b>.','Quando o cliente mandar o comprovante, confira e dê baixa como sempre.'],
  atencao:['Para o Pix ir junto, preencha a chave, o nome e a cidade em [[Configurações › Sistema › Ajustes do Cupom]].','Recurso do plano Pro, com o WhatsApp conectado.'],
  ver:['whatsapp-conectar'] },

{ id:'mapa-de-mesas', cat:'comandas', popular:true, atualizado:'16/12/2026', titulo:'Como usar o mapa de mesas?',
  perfis:['Caixa','Garçom','Administrador'],
  intro:'As mesas cadastradas aparecem desenhadas na tela, cada uma com o número e as cadeiras. A cor mostra a situação: <b>branca</b> é livre, <b>roxa</b> é ocupada (com o valor gasto) e <b>amarela</b> é quando a conta já foi impressa ou enviada pelo WhatsApp.',
  onde:'[[Pedidos › Mesas]]',
  passos:['Cadastre as mesas em [[Cadastros › Locais/Áreas]] com <b>Adicionar vários</b> (ex.: Mesa 1 a Mesa 20). Elas já aparecem no mapa.','Abra <b>Mesas</b> no menu da esquerda (fica separada de Comandas, como a Ficha).','Toque numa mesa livre para abrir a mesa e lançar o pedido. No clube, abre a busca do sócio (nome ou cota): a comanda é dele e fica nessa mesa.','Toque numa mesa ocupada para ver os itens e usar <b>Novo pedido</b>, <b>Imprimir conta</b> ou <b>Fechar conta</b>.','As comandas de mesa não aparecem na lista de Comandas: ficam só aqui.','Se mais de uma comanda estiver na mesma mesa, escolha qual pelo botão com o nome; o valor da mesa soma todas.','No app do garçom, toque no card <b>Mesa</b>: as mesas aparecem desenhadas. Livre abre a mesa (no clube, a busca do sócio); ocupada continua o pedido.'],
  dicas:['No clube, a conta é sempre do sócio: a comanda dele aparece em Comandas e também na mesa onde ele está (o local de entrega). Mudar o local de entrega muda a mesa.','Mesa marcada como inativa em Locais/Áreas some do mapa.','A mesa pode ter nome em vez de número (ex.: Mesa VIP, Mesa Varanda): basta começar com “Mesa”.','No celular ou tablet em pé, tocar na mesa ocupada abre a comanda inteira.','Se a mesma mesa for aberta em dois aparelhos ao mesmo tempo, o primeiro pedido junta tudo na comanda aberta primeiro.','O garçom só abre mesa com o caixa aberto.'],
  ver:['garcom-cards-ficha','comandas-funcionarios'] },

{ id:'arrumar-salao', cat:'comandas', atualizado:'16/12/2026', titulo:'Como arrumar o salão (posição das mesas)?',
  perfis:['Administrador'],
  intro:'O administrador pode deixar o mapa de mesas igual ao lugar de verdade: arrastar cada mesa, escolher o formato, quantas cadeiras e em que área ela fica (Salão, Varanda, Piscina...). Fica igual em todos os aparelhos, no caixa e no celular do garçom.',
  onde:'[[Pedidos › Mesas › Arrumar salão]]',
  passos:['Abra <b>Mesas</b> e toque em <b>Arrumar salão</b>.','Arraste cada mesa para o lugar dela.','Toque numa mesa para escolher <b>Formato</b> (quadrada, redonda ou comprida), <b>Cadeiras</b> (2, 4, 6 ou 8) e a <b>Área</b>. <b>Girar</b> deixa a mesa comprida em pé ou deitada.','Para criar uma área nova, toque em <b>+ Área</b> e dê o nome. Depois troque a área das mesas que ficam nela.','Mesa que não está montada hoje: <b>Tirar do salão</b>. Ela aparece embaixo, em “Fora do salão”; toque para pôr de volta.','Toque em <b>Salvar salão</b>. <b>Cancelar</b> volta como estava.'],
  dicas:['Enquanto ninguém arrumou o salão, as mesas aparecem em grade, por número.','Com mais de uma área, o caixa e o garçom veem uma aba para cada área.','Mesa nova cadastrada em Locais/Áreas entra no Salão; depois é só arrumar.'],
  ver:['mapa-de-mesas'] },

{ id:'comandas-funcionarios', cat:'comandas', atualizado:'05/12/2026', titulo:'Onde ficam as comandas dos funcionários?',
  perfis:['Caixa','Administrador'],
  intro:'As comandas de clientes do tipo Funcionário ficam separadas, na aba <b>Funcionários</b> da lista de comandas. Assim a lista do dia mostra só os clientes.',
  onde:'[[Pedidos › Comandas › Funcionários]]',
  passos:['Abra Comandas.','Toque na aba <b>Funcionários</b> (aparece quando há comanda de funcionário aberta).','Toque na comanda para lançar ou receber.'],
  ver:['conta-colaborador'] },

{ id:'cliente-avulso-comanda', cat:'comandas', titulo:'Como atender um cliente avulso (sem cota)?',
  perfis:['Caixa'],
  intro:'No clube, o cliente avulso não abre comanda: ele paga na hora.',
  passos:['Em <b>Comandas › Abrir comanda</b>, escolha cliente avulso.','Escolha os itens e o local.','O sistema vai direto para o pagamento. Pago, o pedido vai para a cozinha e a venda fecha.'],
  atencao:['Se fechar o pagamento sem pagar, nada é enviado para a cozinha.'],
  ver:['venda-ficha'] },

/* ---------- 05 FICHA ---------- */
{ id:'venda-ficha', cat:'ficha', popular:true, titulo:'Como fazer uma venda rápida na Ficha (balcão)?',
  perfis:['Caixa','Administrador'],
  intro:'A Ficha é a venda de balcão: o cliente escolhe, paga e retira. Ela abre nas categorias em blocos grandes, como no app do garçom.',
  onde:'[[Pedidos › Caixa/PDV]] (Ficha)',
  passos:[
    'Toque na categoria e nos produtos (ou use a busca, ou bipe o código de barras).',
    'Digite o <b>nome para chamar</b> o cliente. Ele sai na ficha, no Monitor da cozinha e na TV do Monitor de Pedidos.',
    'No campo <b>Local de entrega</b> (vem em branco), digite o começo do nome ou o número da mesa e toque no local na lista. Sem escolher, fica retirar no balcão.',
    'Toque em cobrar, escolha a forma de pagamento e confirme.',
    'Depois de cobrar, a Ficha volta às categorias.'
  ],
  dicas:['Se o cliente for sócio com fiado, a Ficha também recebe o fiado junto com os produtos.'],
  ver:['pagar-fiado-levar-mais','escolher-forma'] },

{ id:'bipar-produto', cat:'ficha', titulo:'Como usar o leitor de código de barras?',
  perfis:['Caixa'],
  intro:'Com o leitor ligado ao computador do caixa, basta bipar: o produto entra na Ficha, no Novo pedido ou na comanda aberta.',
  passos:['Cadastre o código de barras no produto (ou em cada tamanho).','No caixa, bipe o produto. O código de um tamanho já lança o produto naquele tamanho.','Se o código não for encontrado, o sistema avisa o código lido.'],
  ver:['codigo-barras'] },

/* ---------- 06 PAGAMENTO ---------- */
{ id:'escolher-forma', cat:'pagamento', popular:true, titulo:'Como receber o pagamento de uma comanda?',
  perfis:['Caixa','Administrador'],
  intro:'Na janela de Pagamento você escolhe a forma, confere o valor e confirma. Nenhuma forma vem marcada: é preciso escolher antes de confirmar.',
  onde:'[[Comanda › Pagamento]] (também na Ficha e no delivery)',
  passos:[
    'Toque em <b>Pagamento</b>.',
    'Escolha a forma (atalhos: A dinheiro, P Pix, C crédito, B débito, F fiado).',
    'Confira o valor. Para misturar formas, digite o valor da primeira, adicione e escolha a próxima.',
    'Com maquininha integrada, o valor vai sozinho para a maquininha e a parte só entra quando ela aprovar.',
    'Toque em <b>Confirmar pagamento</b>.'
  ],
  dicas:['CPF na nota, cupom, desconto, rachar e dividir por produto ficam em <b>Mais opções</b>.','O campo Associado aparece sozinho quando você escolhe Fiado.','Comprovante só se o cliente pedir: marque <b>Imprimir comprovante</b> antes de concluir.'],
  ver:['troco','desconto','dividir-por-produto'] },

{ id:'troco', cat:'pagamento', titulo:'Como calcular o troco?',
  perfis:['Caixa'],
  intro:'Digite em <b>Valor desta forma</b> o valor que o cliente entregou em dinheiro. O troco aparece na hora. Ao confirmar, uma janela mostra o troco até alguém tocar em OK.' },

{ id:'desconto', cat:'pagamento', titulo:'Como dar desconto na hora de cobrar?',
  perfis:['Caixa','Administrador'],
  intro:'Na tela de pagamento, em <b>Mais opções</b>, há o campo <b>Desconto</b> em R$ ou %.',
  passos:['Abra <b>Mais opções › Desconto</b>.','Digite o valor e escolha R$ ou %.','Toque em <b>Aplicar</b>.'],
  atencao:['O administrador aplica direto. Outro perfil precisa do PIN de um administrador. O desconto fica na venda com quem autorizou.'],
  ver:['cupons'] },

{ id:'dividir-por-produto', cat:'pagamento', titulo:'Como dividir a conta por produto?',
  perfis:['Caixa','Administrador'],
  intro:'Cada pessoa paga só o que consumiu. A comanda continua cobrando o que falta.',
  onde:'[[Comanda › Pagamento › Mais opções › Dividir por produto]]',
  passos:[
    'Toque em <b>Dividir por produto</b> e marque o que a pessoa consumiu.',
    'O sistema pergunta se ela vai pedir mais alguma coisa. “Sim” abre o Novo pedido; confirmado, a divisão volta com o pedido novo marcado.',
    'Receba a parte. Com maquininha integrada, a parte vai direto para a maquininha e só entra na comanda depois de aprovada.'
  ],
  ver:['receber-parcial'] },

{ id:'receber-parcial', cat:'pagamento', atualizado:'17/12/2026', titulo:'Como receber uma parte da conta (pagamento parcial)?',
  perfis:['Caixa'],
  intro:'Alguém vai embora antes e paga a parte dele: use <b>Receber parcial</b>. O valor sai do total da comanda.',
  dicas:['Em débito, crédito ou Pix, escolha a <b>Maquininha</b>. A do colaborador ou a do caixa deste computador já vem marcada; se ela for ligada ou trocada em Colaboradores, vale na próxima cobrança, sem sair e entrar. Com a maquininha integrada, o valor vai direto para ela e o parcial só entra na comanda depois de aprovado.','O “Falta” da comanda considera o crédito do sócio e a taxa de serviço, e a comanda impressa mostra os dois.'] },

{ id:'cpf-na-nota', cat:'pagamento', titulo:'Como colocar CPF ou CNPJ na nota fiscal?',
  perfis:['Caixa'],
  intro:'Na tela de pagamento, em Mais opções, preencha <b>CPF ou CNPJ na nota (opcional)</b>. O número vai na NFC-e da venda. O sistema confere se o número é válido.',
  dicas:['Também dá para preencher no quadro da NFC-e da comanda antes de emitir.'] },

{ id:'formas-pagamento', cat:'pagamento', titulo:'Como ligar, desligar ou criar formas de pagamento?',
  perfis:['Administrador'],
  intro:'As formas de pagamento são configuráveis: ligue, desligue, crie novas (como “Pago online”) e diga quem confere cada uma. Fiado e Vale só aparecem na venda se estiverem ligados.',
  onde:'[[Financeiro › Recebimentos › Formas de Pagamento]]',
  dicas:['Use “Pix CNPJ” quando o cliente pagar pela chave e “Pix” quando pagar pelo QR da maquininha.','Cada forma de cartão e Pix da maquininha pode ter taxa (%) e prazo para o dinheiro cair.'],
  ver:['cadastrar-maquininha'] },

{ id:'trocar-forma', cat:'pagamento', titulo:'Como corrigir uma forma de pagamento lançada errada?',
  perfis:['Administrador'],
  intro:'O administrador troca a forma de um pedido ou de um pagamento de fiado lançado errado.',
  onde:'[[Relatórios › Recebimentos (Pedidos e Fiado)]]',
  atencao:['Não troca o que foi pago na maquininha integrada, pagamento parcial nem pedido com nota fiscal autorizada.'] },

{ id:'admin-imprimir', cat:'pagamento', titulo:'Por que o sistema pergunta se quero imprimir?',
  perfis:['Administrador'],
  intro:'Com um administrador logado, ao lançar um pedido aparece “Imprimir as fichas?”: Imprimir ou Não imprimir. O pedido entra na comanda e na tela da cozinha do mesmo jeito. Caixa e garçom imprimem direto.' },

/* ---------- 07 APP DO GARÇOM ---------- */
{ id:'garcom-lancar-pedido', cat:'garcom', popular:true, atualizado:'08/12/2026', titulo:'Como o garçom lança um pedido pelo celular?',
  perfis:['Garçom'],
  intro:'O garçom lança os pedidos pelo celular. O pedido vai direto para a cozinha, a churrasqueira ou o bar, e a ficha imprime lá. Não precisa avisar o caixa.',
  passos:[
    'Abra o Commandah no celular e entre com o seu PIN.',
    'Na tela de comandas, digite o nome ou a cota do cliente, ou toque numa comanda em andamento.',
    'Escolha <b>quem está pedindo</b> (titular ou dependente).',
    'Toque na categoria e nos produtos, ou use a busca. O que o cliente já pediu aparece primeiro em <b>Costuma pedir</b>.',
    'Toque em <b>Revisar</b>: confira as quantidades, o local e a observação.',
    'Toque em <b>Enviar pedido</b>.'
  ],
  dicas:['O botão <b>+ Abrir comanda</b> fica sempre no rodapé.','Desistiu antes de enviar? <b>Descartar pedido</b>.','Só aparecem os produtos com <b>Comanda Mobile</b> marcado no cadastro. Para tirar um produto do celular do garçom (ex.: pacote vendido só no caixa), desmarque essa opção em [[Produtos › Cadastro do produto]].'],
  atencao:['Comanda com cadeado: o caixa travou a comanda. Fale com o caixa.','Cliente com consumo bloqueado: não insista. Ele paga o fiado antes (veja “Pagar o fiado pelo app do garçom”).','Erro ao enviar = o pedido <b>não</b> foi. Confira a comanda antes de mandar de novo.'],
  ver:['garcom-cobrar','garcom-fiado'] },

{ id:'garcom-cards-ficha', cat:'garcom', atualizado:'16/12/2026', titulo:'Como usar só Ficha, Mesa ou Comanda no app do garçom?',
  perfis:['Administrador','Garçom'],
  intro:'Ao abrir o app do garçom aparecem só os cards <b>Ficha</b>, <b>Mesa</b> e <b>Comanda</b>. Toque em um: <b>Ficha</b> vai direto para os produtos, <b>Mesa</b> mostra só as mesas abertas e <b>Comanda</b> mostra só as comandas. Para trocar, toque em <b>‹</b> no topo. O administrador escolhe quais cards aparecem. Num evento só à vista, deixe só a Ficha.',
  onde:'[[Configurações › Configurações do Sistema › App do garçom]]',
  passos:['Entre como administrador e abra [[Configurações › Configurações do Sistema]].','Toque em <b>App do garçom</b>.','Ligue ou desligue Ficha, Mesa e Comanda e toque em <b>Salvar</b>.','No celular, o garçom vê só os cards ligados.'],
  secoes:[{ h:'Venda por ficha', numerada:true, lista:['O garçom toca em <b>Ficha</b>, escolhe os produtos e cobra na hora.','A venda ganha um número (ex.: Ficha 128).','O número sai no papel do cliente e aparece no Monitor de Pedidos quando fica pronto.','A cozinha e o bar recebem só o produto da estação deles, com o número da ficha.'] }],
  dicas:['Só o administrador vê a opção <b>App do garçom</b>. O garçom não consegue mudar os cards.','Deixe ao menos um card ligado.','O papel do cliente sai na impressora do <b>Comprovante do caixa</b> do garçom. Sem essa impressora, saem só as fichas de sempre.','No clube, a Comanda busca pelo nome ou cota do sócio. No bar, pelo nome do cliente. Venda à vista de quem não tem comanda é pela Ficha.'],
  ver:['garcom-lancar-pedido','monitor-pedidos'] },
{ id:'garcom-lancado-por-garcom', cat:'garcom', atualizado:'11/12/2026', titulo:'Como ver o que cada garçom lançou na comanda?',
  perfis:['Garçom'],
  intro:'No app do garçom, a parte <b>Já lançado</b> da comanda mostra os itens separados por garçom: uma linha para cada um, com o total e a hora do último item.',
  onde:'[[App do garçom › Comanda › Já lançado]]',
  passos:['Toque na comanda do cliente.','Em <b>Já lançado</b>, toque no nome de um garçom para abrir os itens dele.','Toque de novo para fechar.'],
  dicas:['O seu grupo já abre sozinho.','Garçom é quem lançou o item no sistema. Item lançado pelo caixa aparece com o nome do operador do caixa.','O total da comanda, o Novo pedido, o Imprimir conta e o Fechar conta continuam iguais.'],
  ver:['garcom-repetir'] },
{ id:'garcom-repetir', cat:'garcom', atualizado:'11/12/2026', titulo:'Como repetir um item pelo app do garçom?',
  perfis:['Garçom'],
  intro:'Na comanda aberta no celular, cada item já lançado tem o botão <b>Repetir</b>, igual ao da comanda no caixa.',
  onde:'[[App do garçom › Comanda › Já lançado › Repetir]]',
  passos:['Toque na comanda do cliente.','Em <b>Já lançado</b>, toque no nome do garçom que lançou o item para ver os itens dele.','No item que o cliente quer de novo, toque em <b>Repetir</b>.','Na confirmação, ajuste a quantidade, o local e a observação, se precisar.','Toque em <b>Enviar pedido</b>.'],
  dicas:['O item repete com o mesmo tamanho e as mesmas opções, para a mesma pessoa (titular ou dependente).','Dá para repetir item lançado por outro garçom. O pedido novo entra no seu grupo, porque conta para quem lançou.'],
  atencao:['Carne por peso não repete: lance a peça nova pelo peso.','Item cancelado ou produto tirado do cardápio não aparece com o botão.'] },

{ id:'garcom-cobrar', cat:'garcom', titulo:'Como o garçom fecha a conta no celular?',
  perfis:['Garçom'],
  intro:'O garçom pode cobrar a comanda pelo app. Com maquininha integrada (TEF), o valor vai sozinho para a maquininha.',
  onde:'[[App do garçom › comanda › Cobrar]]',
  passos:['Abra a comanda e toque em <b>Cobrar</b>.','Escolha a forma (crédito, débito, Pix...).','Se tiver maquininha ligada a você, ela já vem marcada; com TEF, o valor vai para ela.','A venda só fecha depois de aprovada na maquininha.'],
  ver:['vincular-maquininha','tef-garcom'] },

{ id:'garcom-fiado', cat:'garcom', titulo:'Como pagar o fiado e pedir mais pelo app do garçom?',
  perfis:['Garçom'],
  intro:'Quando o cliente está bloqueado pelo fiado, o garçom pode receber o fiado e já lançar produtos novos, tudo numa passada na maquininha.',
  passos:[
    'No cliente bloqueado, toque em <b>Pagar</b>.',
    'O sistema pergunta se o cliente vai levar mais alguma coisa. Toque em <b>Sim, adicionar produtos</b>.',
    'Escolha os produtos no próprio app.',
    'No Cobrar aparecem os produtos e o fiado em aberto. Passe tudo de uma vez na maquininha.',
    'O pedido vai para a cozinha e o fiado é baixado.'
  ],
  ver:['bloqueio-fiado','pagar-fiado-levar-mais'] },

/* ---------- 08 COZINHA ---------- */
{ id:'monitor-cozinha', cat:'cozinha', popular:true, atualizado:'13/12/2026', titulo:'Como usar o Monitor de Cozinha?',
  perfis:['Cozinha'],
  intro:'O Monitor de Cozinha mostra os pedidos na tela, do mais antigo para o mais novo, com o tempo de espera. Ele mostra as escolhas do item igual à ficha (ex.: “1x CHAPA DE SUÍNO 1kg AO PONTO”).',
  onde:'[[Pedidos › Monitor de Cozinha]]',
  passos:[
    'Entre com o PIN da cozinha. A tela entra no Modo TV (letra grande).',
    'Se houver mais de uma área, escolha qual estação é esta tela (cozinha, churrasqueira, bar).',
    'Ao começar um pedido, toque em <b>Iniciar preparo</b>.',
    'Quando estiver pronto, toque em <b>Pronto</b>: fecha o pedido inteiro.'
  ],
  secoes:[{ h:'TV da cozinha que volta sozinha depois de atualizar', numerada:true, lista:['Em [[Configurações › Colaboradores]], crie um colaborador só para a TV (ex.: TV Cozinha), com o perfil <b>Cozinha</b> e um PIN.','Em <b>TV que entra sozinha</b>, escolha <b>Monitor de Cozinha (preparos)</b> e salve.','Na TV, entre uma vez com esse PIN.','Quando o sistema atualiza, a TV recarrega e volta sozinha para o Monitor de Cozinha, sem pedir o PIN. Tocar em Sair pede o PIN de novo.'] }],
  dicas:['Vários pedidos da mesma comanda ou da mesma mesa ganham <b>1/2</b>, <b>2/2</b>… antes do nome, na ordem em que chegaram, para montar tudo junto.','No Modo TV, sem pedido na tela, a TV passa as imagens das promoções: com a cozinha aberta, a faixa diz <b>Cozinha aberta · Peça pelo garçom ou no caixa</b>; fechada, <b>Cozinha fechada</b> e quando abre. Chegou pedido, as imagens saem na hora. Os anúncios são cadastrados em [[Marketing › Promoções e cupons › Na TV]].','A cor do cartão mostra o tempo do pedido: <b>azul</b> é novo (até 5 min), <b>verde</b> a partir de 5 min, <b>laranja</b> a partir de 10 e <b>vermelho</b> a partir de 20. A cor muda sozinha.','Tocou errado? A barra <b>Desfazer</b> aparece embaixo por 2 minutos e devolve o pedido para onde estava.','Item riscado com “Cancelado”: o cliente desistiu. Não prepare.'],
  ver:['monitor-pedidos','anuncios-tv'] },

{ id:'monitor-pedidos', cat:'cozinha', atualizado:'17/12/2026', titulo:'Como ligar o Monitor de Pedidos na TV do cliente?',
  perfis:['Administrador'],
  intro:'O Monitor de Pedidos mostra numa TV três colunas com o nome do cliente: Na fila, Em preparo e Pronto, e os últimos chamados embaixo. Quando a cozinha toca em Iniciar preparo ou Pronto, o nome muda de coluna com animação.',
  onde:'[[Apps › Telas e monitores › Monitor de Pedidos]]',
  passos:['Abra o Monitor de Pedidos no computador ligado à TV.','Em <b>Configurar</b>, escolha o <b>Visual padrão das TVs</b>: <b>Colunas</b> (Na fila, Em preparo, Pronto, com fundo de brasa, piscina ou foto), <b>Número grande</b> (o último pronto ocupa a TV), <b>Lanchonete</b> (vermelho e mostarda), <b>Placar</b> (letras que viram, como painel de aeroporto), <b>Neon</b> (letreiro de bar), <b>Brasa</b>, <b>Quadro de giz</b>, <b>Fliperama</b>, <b>Letreiro de cinema</b> ou <b>Piscina do clube</b> (nomes boiando na água).','Para uma TV ficar com outro visual, abra o Monitor nela e escolha em <b>Configurar › Visual nesta TV</b>. Cada TV pode ter o seu.','Escolha o fundo e a animação do pedido pronto (valem para o visual Colunas).','Deixe em tela cheia.'],
  secoes:[{ h:'Tela Configurar: tudo numa página', numerada:true, lista:['Toque em <b>Configurar</b>. No topo, toque no visual que as TVs vão usar. Em <b>Visual nesta TV</b>, escolha um diferente só para este aparelho, se quiser.','Em <b>O que aparece na TV</b>, escolha a <b>animação</b> de quando o pedido fica pronto e toque em <b>Testar animação</b> para ver na prévia.','Em <b>Máximo de nomes em Pronto</b>, escolha quantos nomes cabem no Pronto (o padrão é 4). Passou disso, os mais antigos vão para os <b>Últimos que saíram</b>.','Ligue <b>Últimos que saíram</b> para mostrar, embaixo do Pronto, os nomes que já foram chamados. Escolha quantos aparecem (até 4) e por quanto tempo ficam ali depois de sair do Pronto (depois somem).','Escreva os <b>recados do rodapé</b>, um por linha.','Em <b>Anúncios na TV</b>, ligue ou desligue cada anúncio e escolha quanto tempo cada um fica. Toque em <b>Editar</b> ou <b>Novo anúncio</b>: o editor abre ali mesmo, embaixo do anúncio. Toque em <b>Salvar anúncio</b> para gravar.','A prévia <b>Como fica</b>, à direita, mostra o último visual em que você tocou e muda na hora. Toque em <b>Salvar</b> no fim.'] },{ h:'Publicidade paga (anunciantes de fora)', numerada:true, lista:['Em <b>Configurar</b>, desça até <b>Publicidade paga</b>. Enquanto não houver anunciante no ar, a TV não mostra nenhum espaço de anúncio.','Na tabela de espaços, ligue os que você quer vender: <b>Rodapé</b> (logo e frase na faixa de baixo), <b>Coluna lateral</b> (logo, oferta e QR à direita), <b>Intervalo</b> (quase a tela toda por alguns segundos, de tempos em tempos), <b>Chamado patrocinado</b> ("oferecido por" junto do nome que ficou pronto) e <b>Patrocinador do monitor</b> (uma marca fixa no alto).','Para cada espaço, escolha quantas <b>cotas</b> vender, quantos <b>segundos</b> cada anunciante fica e o <b>preço por mês</b>. Toque em <b>Salvar espaços</b>.','Toque em <b>Novo anunciante</b>: escreva o nome, o ramo, a frase, o valor por mês, o link do QR (opcional) e escolha o logo. Marque o período do contrato, os dias e o horário, e toque em <b>Salvar anunciante</b>.','Fora do período, o anunciante sai da TV sozinho. Quando o nome fica pronto, um intervalo que esteja passando sai na hora.'] },{ h:'TV que volta sozinha depois de atualizar', numerada:true, lista:['Em [[Configurações › Colaboradores]], crie um colaborador só para a TV (ex.: Monitor TV), com o perfil <b>Cozinha</b> e um PIN.','Em <b>TV que entra sozinha</b>, escolha <b>Monitor de Cozinha (preparos)</b> ou <b>Monitor de Pedidos (TV do cliente)</b> e salve.','Na TV, entre uma vez com esse PIN. Ela abre direto na tela escolhida.','Quando o sistema atualiza, a TV recarrega e volta sozinha para essa tela, sem pedir o PIN.'] }],
  dicas:['O último pedido que ficou pronto aparece no topo do Pronto, num cartão verde grande escrito <b>Acabou de sair</b>, até sair o próximo. Vale em todos os visuais.','Quando o pedido fica pronto, o nome sai de Preparando, atravessa a tela e pousa no Pronto. Com a animação <b>Calma</b>, ele só aparece.','Na TV do cliente (colaborador com <b>TV que entra sozinha</b> no Monitor de Pedidos), o Monitor entra em tela cheia sozinho. Se o navegador não deixar (depois de recarregar, por exemplo), toque na tela ou aperte OK no controle uma vez. No computador nada muda.','No visual <b>Número grande</b>, a venda por ficha mostra só o número (ex.: 128).','Nos visuais <b>Lanchonete</b>, <b>Placar</b>, <b>Neon</b> e <b>Piscina do clube</b>, Preparando fica à esquerda e os prontos à direita, com o último pronto em destaque. A faixa de baixo passa os seus recados (em <b>Configurar › Recados da faixa de baixo</b>, um por linha, até 5) e a propaganda do Commandah. O vídeo de propaganda continua passando, com a coluna de prontos nas cores do visual.','Para passar um vídeo de propaganda em tela cheia, cadastre um anúncio do tipo <b>Vídeo</b> em [[Marketing › Promoções e cupons › Na TV]]. Para ver na hora, toque em <b>▶ Testar</b> no topo do Monitor.','Enquanto o vídeo passa, ele fica à esquerda e os pedidos prontos aparecem numa coluna à direita, sem cobrir o vídeo: em cima, em amarelo, <b>Pode retirar</b> com o último pronto; embaixo, os outros prontos. Se um pedido ficar pronto durante o vídeo, o quadro amarelo troca para ele. Quando o vídeo acaba, a coluna cresce e o Monitor volta ao normal.','A animação <b>Calma</b> faz o nome aparecer e sumir devagar, sem clarão.','A animação <b>Leve</b> é para aparelho muito fraco: o nome entra inteiro, com pouco confete e fundo parado.','Em <b>Configurar › Este aparelho</b>, a Smart TV é reconhecida sozinha e usa o modo TV: fundo parado e confete mais leve, para não travar. A festa do pronto continua igual. Se a TV ainda travar, escolha <b>TV ou aparelho fraco</b>; num computador, <b>Computador</b>. Vale só para o aparelho onde você escolheu.','O vídeo de propaganda é baixado uma vez para a TV assim que o Monitor abre e depois toca do próprio aparelho, sem gastar internet a cada vez. Logo depois de trocar o vídeo, a primeira vez pode demorar um pouco.','O Monitor pede para a tela da TV ficar acesa e passa um vídeo invisível, sem som, para a TV não entrar em descanso. Se a TV bloquear o vídeo, aperte qualquer botão do controle uma vez. Se a TV ainda desligar sozinha, desligue o desligamento automático nas configurações de energia da própria TV.','No navegador da TV, digite o endereço completo, com <b>https://</b> no começo. Sem ele, o PIN não é aceito.','A TV mostra só os pedidos da estação Cozinha. Fora do horário da cozinha, mostra o logo e quando ela abre; com promoções cadastradas, passa as promoções (uma a cada 5 segundos) com a faixa “Cozinha fechada” embaixo, que de tempos em tempos ocupa a tela toda. Com a cozinha aberta e nenhum pedido esperando ou em preparo, passa as mesmas promoções com a faixa “Cozinha aberta”, igual ao Monitor de Cozinha. Quando chega pedido, as promoções saem; quando um pedido fica pronto, o nome aparece com a animação e fica uns segundos na tela antes de a propaganda voltar. Os anúncios são cadastrados em [[Marketing › Promoções e cupons › Na TV]].','Esse colaborador só vê o Monitor. Tocar em <b>Sair</b> na TV faz pedir o PIN de novo.'],
  ver:['horario-cozinha','anuncios-tv'] },

/* ---------- 09 IMPRESSÃO ---------- */
{ id:'programa-impressao', cat:'impressao', popular:true, titulo:'Como instalar o programa de impressão?',
  perfis:['Administrador'],
  intro:'As fichas e comprovantes saem pelo programa de impressão do Commandah, instalado no computador ligado às impressoras. Ele só aceita ordens do Commandah oficial e imprime só em impressoras da rede interna.',
  onde:'[[Configurações › Impressoras]]',
  passos:['Em <b>Configurações › Impressoras</b>, baixe o programa.','Coloque o arquivo em <b>C:\\Commandah</b> e abra.','Faça o pareamento com o estabelecimento seguindo a tela.','Cadastre as impressoras (cozinha, bar, churrasqueira, caixa) e a estação de cada uma.'],
  dicas:['O programa se atualiza sozinho nas versões novas.'],
  atencao:['O computador da impressão precisa ficar ligado e com internet durante o expediente.'] },

{ id:'tela-impressoras', cat:'impressao', popular:true, atualizado:'11/12/2026', titulo:'Minhas impressoras estão funcionando?',
  perfis:['Administrador'],
  intro:'Em [[Configurações › Impressoras]] a faixa de cima diz se está tudo imprimindo. Embaixo, <b>O que imprime onde</b> mostra cada área (Cozinha, Bar, Comprovante do caixa…), a impressora dela, o computador que manda a ficha e quando saiu a última.',
  passos:['Faixa verde <b>Tudo imprimindo</b>: nada a fazer.','Faixa amarela: a área parada aparece num quadro vermelho, com o motivo e o que fazer (ligar o computador, conferir o cabo de rede, papel).','<b>Testar</b> manda um papel de teste para a impressora da área.','<b>Trocar</b> escolhe outra impressora para a área, ou <b>Não imprimir</b>.'],
  secoes:[{ h:'Os botões de baixo', lista:['<b>Computadores</b>: os computadores com o programa de impressão, conectar um novo e as impressoras que cada um encontrou.','<b>Fila de impressão</b>: as fichas que estão esperando ou deram erro.','<b>Modelo da ficha</b>: como a ficha sai no papel.','<b>Avançado</b>: cadastro manual e token antigo. Quase nunca é preciso.']}],
  tags:['impressora','imprimir','ficha','não imprime','parada','testar','trocar'] },

{ id:'fichas-na-maquininha', cat:'impressao', titulo:'Como imprimir as fichas na maquininha do garçom?',
  perfis:['Administrador','Garçom'],
  intro:'Em eventos, o garçom pode cobrar e entregar as fichas na hora: a ficha sai na própria maquininha (Smart POS ligada em Recebimentos), uma ficha para cada produto.',
  onde:'[[Cadastros › Colaboradores]]',
  atualizado:'10/12/2026',
  secoes:[{ h:'Como ligar', lista:[
    'Abra o colaborador e escolha a <b>Maquininha</b> dele (ela precisa estar ativada em Recebimentos).',
    'Em <b>Ligar e desligar</b>, marque <b>Imprimir as fichas na maquininha</b> e salve.',
  ]},{ h:'Como usar no evento', lista:[
    'No app do garçom, faça a venda avulsa e toque em <b>Cobrar</b>: o valor vai para a maquininha.',
    'Depois de aprovado, as fichas saem na mesma maquininha, uma para cada unidade (2 cervejas = 2 fichas), para o cliente retirar um produto de cada vez.',
    'Se a maquininha não receber a ficha, ela sai na impressora da estação, como sempre.',
    'Com a opção ligada, a via do cartão não sai sozinha: a maquininha mostra a via do cliente e a do estabelecimento e pergunta se quer imprimir.',
    'Pedido lançado na comanda (Enviar pedido) ainda não é cobrado na hora: as fichas saem na maquininha, mas a cobrança fica para o fechamento.',
  ]}]},
{ id:'ficha-por-impressora', cat:'impressao', titulo:'Como personalizar a ficha de cada impressora?',
  perfis:['Administrador'],
  intro:'Em Modelo da ficha há uma aba para cada impressora. Ela usa o Padrão até você tocar em <b>Personalizar esta impressora</b>.',
  onde:'[[Configurações › Impressoras › Modelo da ficha]]',
  atualizado:'10/12/2026',
  secoes:[{ h:'Modelo Destaque (o de fábrica)', lista:[
    'No topo: a estação (Cozinha, Bar, Churrasqueira). O número do pedido e a hora ficam no fim, junto de quem lançou.',
    'Pedido com mais de uma ficha na mesma estação: ao lado da mesa sai a posição da ficha (MESA 47 - 1/2, MESA 47 - 2/2).',
    'Na Bematech (corte ESC/Bema) a ficha sai mais curta: sem o nome da estação, sem linhas em branco e sem a linha dupla do fim. O papel até o corte é o "Avanço antes do corte" da impressora.',
    'Depois, em letra grande e com espaço entre eles: o local (mesa) branco no fundo preto e, na linha de baixo, o nome do cliente e a cota juntos. A observação do pedido também sai em letra grande. Na impressora Bematech em modo de fábrica (ESC/Bema), a mesa sai numa caixa, porque ela não imprime o fundo preto.',
    'Cada item com acompanhamento, copos ou observação ganha uma caixa embaixo dele, com tudo junto. Item sem nada disso sai sem caixa.',
    '“0 copos” não sai mais. Quem lançou e a data ficam no fim.',
    'Prefere o jeito antigo? Em <b>Produtos › Modelo</b>, escolha <b>Clássico</b>. O comprovante do caixa não muda.'
  ]},{ h:'O que dá para ajustar', lista:[
    'Tamanho da observação do item e do pedido (normal, um pouco maior ou 2x).',
    'Preço na linha: total ou detalhado (10 x 8,00 = 80,00) e linha entre os produtos.',
    'Tamanho dos adicionais e o sabor junto do nome (“1x ÁGUA COM GÁS”).',
    'Corte do papel e linhas antes do corte.'
  ]}],
  dicas:['Dá para copiar de outra impressora ou voltar ao Padrão.'],
  ver:['corte-papel','fichas-tudo-junto'] },

{ id:'corte-papel', cat:'impressao', titulo:'A impressora não corta ou corta o texto. O que fazer?',
  perfis:['Administrador'],
  intro:'Cada impressora pode ter o seu corte do papel. A impressora avança só até a guilhotina e corta, com menos sobra.',
  onde:'[[Configurações › Impressoras › Modelo da ficha › Corte do papel]]',
  passos:['Abra a aba da impressora.','Bematech em modo ESC/Bema: escolha a opção <b>Bematech (ESC/Bema)</b>.','Se o texto sai baixo ou é cortado, aumente as <b>linhas antes do corte</b>.'] },

{ id:'colaborador-sem-imprimir', cat:'impressao', titulo:'Como fazer um colaborador lançar sem imprimir?',
  perfis:['Administrador'],
  intro:'Desmarque <b>Imprimir fichas e comprovantes</b> no cadastro do colaborador: os pedidos dele não imprimem em lugar nenhum e continuam indo para a tela da cozinha.',
  onde:'[[Configurações › Colaboradores]]' },

/* ---------- 10 PRODUTOS ---------- */
{ id:'cadastrar-produto', cat:'produtos', popular:true, titulo:'Como cadastrar um produto?',
  perfis:['Administrador'],
  intro:'O cadastro do produto define nome, preço, categoria, foto, onde ele é preparado (estação) e os dados fiscais.',
  onde:'[[Produtos › Produtos › Novo]]',
  passos:[
    'Toque em <b>Novo</b>.',
    'Preencha nome, categoria e preço.',
    'Escolha a estação de preparo (cozinha, bar, churrasqueira...).',
    'Se quiser, escolha a foto (qualquer foto até 25 MB; o sistema reduz sozinho).',
    'Na aba <b>Fiscal</b>, confira NCM, CFOP e CSOSN.',
    'Salve. O Salvar fica sempre à vista no alto da janela.'
  ],
  dicas:['Produto sem Código PDV ganha o próximo número livre ao salvar. É esse código que sai na NFC-e.','A janela do produto não fecha ao clicar fora: feche pelo X ou por Cancelar.'],
  ver:['tamanhos','grupos-opcoes','codigo-barras'] },

{ id:'tamanhos', cat:'produtos', titulo:'Como cadastrar produto com tamanhos?',
  perfis:['Administrador'],
  intro:'Produto com tamanhos (lata, 600 ml, 2 L) usa uma grade de tamanhos, com preço, estoque e código de barras por tamanho.',
  onde:'[[Produtos › cadastro › aba Tamanhos]]',
  passos:['Cadastre a grade em <b>Produtos › Grades de tamanho</b>.','No produto, escolha o tipo <b>Produto por Tamanho</b> e a grade.','Em cada tamanho, preencha preço e, se quiser, código de barras e estoque.'],
  dicas:['Tamanho que acabou: desmarque <b>Ativo / Em falta</b> e salve. Ele some da venda até marcar de novo.','Para trocar entre Produto e Produto por Tamanho, selecione o produto e toque em <b>Trocar tipo</b>: preço, ficha, código e estoque vão junto.'],
  ver:['separar-sabores'] },

{ id:'separar-sabores', cat:'produtos', titulo:'Como separar os sabores em produtos diferentes?',
  perfis:['Administrador'],
  intro:'Produto com pergunta de sabor (ex.: FANTA) pode virar um produto por sabor (FANTA LARANJA, FANTA UVA...), cada um com o seu estoque.',
  onde:'[[Produtos › selecionar o produto › Separar sabores]]',
  passos:['Selecione o produto na lista.','Toque em <b>Separar sabores</b> e escolha qual pergunta é o sabor.','Marque os tamanhos de cada sabor e confirme. O preço e o cadastro são copiados e o original é apagado.','Depois, ligue o estoque e o código de barras em cada um.'] },

{ id:'grupos-opcoes', cat:'produtos', titulo:'Como criar grupos de opções (adicionais, ponto da carne)?',
  perfis:['Administrador'],
  intro:'Grupos de opções são as perguntas do produto: sabor da água, ponto da carne, adicionais do lanche. Cada grupo tem mínimo, máximo e itens inclusos.',
  onde:'[[Produtos › Grupos de opções]]',
  dicas:['Em grupo de escolha única, a escolha sai junto do nome na ficha (“1x ÁGUA COM GÁS”). Para mudar, use <b>Na ficha</b>: Automático, Sempre junto do nome ou Nunca.'] },

{ id:'codigo-barras', cat:'produtos', titulo:'Como cadastrar o código de barras?',
  perfis:['Administrador'],
  intro:'O campo <b>Código de barras</b> fica no cadastro do produto e em cada tamanho. Aceita o que o leitor mandar.',
  passos:['Abra o produto.','Clique no campo Código de barras e bipe a embalagem.','Salve.'],
  ver:['bipar-produto'] },

{ id:'produtos-em-falta', cat:'produtos', atualizado:'08/12/2026', popular:true, titulo:'Como tirar um produto da venda quando acaba?',
  perfis:['Caixa','Administrador'],
  intro:'Acabou um item? Pause o produto e ele sai da venda em todos os aparelhos (caixa, garçom e cardápio) em poucos segundos.',
  onde:'[[Produtos › Produtos em falta]]',
  passos:['Abra <b>Produtos em falta</b>.','Pause o produto.','Quando voltar, ative de novo na mesma tela.'],
  ver:['esgotar-sem-estoque'] },

{ id:'alterar-em-lote', cat:'produtos', titulo:'Como mudar o preço de vários produtos de uma vez?',
  perfis:['Administrador'],
  intro:'<b>Alterar em Lote</b> muda preço e outros dados de vários produtos de uma vez.',
  onde:'[[Produtos › Produtos › Alterar em Lote]]' },

{ id:'excluir-cadastro', cat:'produtos', titulo:'Como excluir um produto ou outro cadastro?',
  perfis:['Administrador'],
  intro:'Produtos, Observações, Categorias, Insumos, Clientes, Fornecedores, Categoria de Contas e Contas a Pagar têm o botão <b>Excluir</b> na barra.',
  passos:['Marque a linha na lista.','Toque em <b>Excluir</b> e confirme.'],
  atencao:['Categoria com produto, insumo em ficha técnica e cliente com saldo ou comanda aberta não são excluídos.'] },

/* ---------- 11 ESTOQUE ---------- */
{ id:'estoque-produto', cat:'estoque', popular:true, titulo:'Como controlar o estoque dos produtos?',
  perfis:['Administrador'],
  intro:'Dá para colocar quanto tem de cada produto (e de cada tamanho). Cada venda baixa 1 e as entradas pelas Notas de compra somam.',
  onde:'[[Produtos › Estoque e Compras › Estoque dos produtos]]',
  passos:[
    'Abra <b>Estoque dos produtos</b>. A tela abre nas categorias.',
    'Toque na categoria e digite o que contou na prateleira: o número digitado vira o estoque.',
    'Produto com tamanhos tem uma linha por tamanho.'
  ],
  dicas:['Também dá para ligar produto por produto na aba <b>Estoque</b> do cadastro.','Estoque lançado em outro aparelho aparece na Ficha e no Novo pedido em até 10 segundos.'],
  atencao:['Se acabar, o sistema vende mesmo assim: o estoque fica negativo, em vermelho, para recontar. Para tirar da venda no zero, veja o artigo abaixo.'],
  ver:['esgotar-sem-estoque','insumos'] },

{ id:'esgotar-sem-estoque', cat:'estoque', titulo:'Como tirar o produto da venda quando o estoque chega a zero?',
  perfis:['Administrador'],
  intro:'A chave <b>Tirar da venda quando o estoque chegar a zero</b> faz o produto ou tamanho com estoque controlado sair da venda no zero e voltar sozinho quando o estoque é contado ou entra por nota.',
  onde:'[[Produtos › Estoque e Compras › Estoque dos produtos]]',
  atencao:['Conte o estoque antes de ligar, senão produtos com estoque errado somem da venda.'] },

{ id:'insumos', cat:'estoque', atualizado:'08/12/2026', titulo:'O que são insumos e ficha técnica?',
  perfis:['Administrador'],
  intro:'Insumos são os ingredientes e porções usados nas fichas técnicas (ex.: carne moída em porções). A venda do produto baixa os insumos da ficha.',
  onde:'[[Produtos › Insumos]]',
  dicas:['Insumo pode ter a unidade “porção” e, se quiser, as gramas de cada porção.','A tela Insumos mostra só os insumos. O estoque dos produtos fica em [[Produtos › Estoque dos produtos]].','Na ficha técnica, o insumo marcado “estoque do produto” é o que a chave Controlar estoque deste produto criou. Ele não aparece em Insumos: o estoque dele fica em Estoque dos produtos.','Trocou o insumo ou a quantidade na ficha de um produto com Controlar estoque ligado? Ao salvar, a ficha nova vale e o controle por quantidade é desligado: o estoque passa a sair dos insumos da ficha.'] },

/* ---------- 12 NOTAS DE COMPRA ---------- */
{ id:'notas-compra', cat:'notas-compra', atualizado:'08/12/2026', popular:true, titulo:'Como funcionam as Notas de compra?',
  perfis:['Administrador'],
  intro:'As notas fiscais emitidas contra o CNPJ do estabelecimento chegam sozinhas. Cada nota passa por quatro etapas: conferida, contabilidade, pagamento e estoque.',
  onde:'[[Produtos › Estoque e Compras › Notas de compra]]',
  passos:[
    'Abra a nota.',
    'Diga o que cada item é: insumo, produto ou algo que não vai para o estoque. Digite o nome para achar o produto na lista (achou um só, ele já fica escolhido). Item já ligado aparece fechado, com o que entra no estoque; toque em <b>Trocar</b> para mudar.',
    'No quadro da direita, em Pagamento, escolha <b>Já paguei</b> (com a data) ou <b>Pagar depois</b>. Sem escolher, a nota não é lançada.',
    'Escolha a forma de pagamento e a conta (Itaú, Cofre...), mesmo que ainda vá pagar.',
    'Confira o resumo <b>Ao confirmar</b> e toque em <b>Confirmar nota</b>: a entrada no estoque e a conta a pagar saem juntas. Dá para desfazer.'
  ],
  dicas:['Com a <b>Busca automática</b> ligada, as notas chegam a cada 2 horas. “Buscar agora” busca na hora.','As notas pendentes ficam em grupos pelo que falta fazer: Conferir, Contabilidade, Pagar e Dar entrada no estoque. O botão de cada nota leva à próxima etapa.','Na próxima nota do mesmo fornecedor, forma e conta já vêm escolhidas.'],
  ver:['nota-pela-chave','compra-sem-nota'] },

{ id:'ver-nota-pdf', cat:'notas-compra', atualizado:'17/12/2026', titulo:'Como ver a nota inteira e baixar em PDF?',
  perfis:['Administrador','Contador'],
  intro:'Toda nota de compra que chegou com o XML (pela busca automática, pela chave ou importada) abre no formato do DANFE, com fornecedor, itens, impostos e duplicatas. Dela sai o PDF e o XML.',
  onde:'[[Produtos › Estoque e Compras › Notas de compra]] (abra a nota) e [[app.commandah.com.br/?escritorio › Compras]] (escritório)',
  passos:[
    'Abra a nota e toque em <b>Ver nota</b>. No painel do escritório, o botão fica na linha da compra.',
    'Confira a nota inteira na folha que abre.',
    'Toque em <b>Baixar PDF</b> e, na janela que abrir, escolha <b>Salvar como PDF</b>.',
    'Precisa do arquivo da nota? Toque em <b>Baixar XML</b>.',
    'Toque em <b>‹ Voltar</b> (ou Esc) para fechar.'
  ],
  dicas:['Vale também para as notas antigas: a folha é montada na hora a partir do XML guardado.','Compra sem nota (recibo) não tem a folha: use <b>Ver recibo</b>.'],
  ver:['notas-compra','nota-pela-chave'] },

{ id:'nota-pela-chave', cat:'notas-compra', titulo:'Como lançar uma nota que não chegou sozinha?',
  perfis:['Administrador'],
  intro:'Use <b>Lançar pela chave</b> e digite ou bipe os 44 números da chave de acesso do papel da nota. O sistema busca a nota completa, com os itens.',
  onde:'[[Notas de compra › Lançar pela chave]]' },

{ id:'compra-sem-nota', cat:'notas-compra', atualizado:'05/12/2026', titulo:'Como lançar uma compra sem nota fiscal?',
  perfis:['Administrador'],
  intro:'Para fornecedor que não emite nota (feira, produtor, padaria), use <b>Compra sem nota</b>.',
  onde:'[[Notas de compra › Compra sem nota]]',
  passos:[
    'Pesquise o fornecedor pelo nome ou CPF/CNPJ. Se não aparecer, toque em <b>Cadastrar</b> ali mesmo.',
    'Escolha a data e lance os itens com quantidade e valor.',
    'Se quiser, use <b>Ler recibo</b>: tire a foto (ou PDF) do recibo e o sistema preenche fornecedor, data, itens e valores.',
    'Confira tudo e salve. A compra segue como uma nota: escolha o destino de cada item.',
    'No Pagamento, toque em <b>Já paguei</b> se já pagou (a conta entra como paga em Contas a Pagar) ou em <b>Pagar depois</b>. Depois confirme.'
  ],
  atencao:['A leitura do recibo pode errar. Nada é gravado antes de você tocar em Salvar. Há um limite de leituras por dia.'] },

{ id:'produto-novo-pela-nota', cat:'notas-compra', titulo:'Como criar um produto novo a partir da nota?',
  perfis:['Administrador'],
  intro:'Ao abrir uma nota, marque o item como <b>Produto novo no cardápio</b>, informe nome e preço de venda. No Confirmar, o produto é criado com a ficha técnica ligada ao estoque. Os dados fiscais vêm da nota e ficam marcados “conferir”.' },

{ id:'tratar-no-sistema', cat:'notas-compra', titulo:'O que é “Tratar no sistema” numa nota antiga?',
  perfis:['Administrador'],
  intro:'Nota emitida antes da data de início fica só para consulta. O administrador abre a nota e clica em <b>Tratar no sistema</b>: só ela passa a ficar pendente para conferir, dar entrada no estoque e lançar as contas.' },

/* ---------- 13 CLIENTES ---------- */
{ id:'cadastrar-cliente', cat:'clientes', popular:true, titulo:'Como cadastrar um cliente ou sócio?',
  perfis:['Caixa','Administrador'],
  intro:'O cadastro do cliente guarda cota (no clube), nome, celular e tipo de cliente. A cota é o primeiro campo.',
  onde:'[[Clientes › Clientes › Novo]]',
  passos:['Toque em <b>Novo</b>.','Preencha a <b>Cota</b> e o <b>Nome</b>.','Preencha o celular com DDD (usado pelo WhatsApp e pelo cardápio digital).','Salve.'],
  dicas:['A lista mostra os clientes em grupos pela última visita: últimos 7 dias, últimos 30 dias, sumidos há mais de 30 dias e nunca compraram. No grupo dos sumidos, <b>Chamar todos no WhatsApp</b> deixa a mensagem pronta para cada um.','Para achar pela cota, digite só o número: 18 não traz 180. Com 4 números ou mais, a busca também procura no telefone e no CPF.','A ordem (última visita, nome, cota ou quem mais gastou no mês) e a etiqueta ficam ao lado da pesquisa. A aba <b>Arquivados</b> tem o botão Restaurar.'],
  ver:['conta-colaborador','excluir-cliente','cota-vendida'] },

{ id:'cota-vendida', cat:'clientes', atualizado:'18/12/2026', titulo:'O sócio vendeu a cota: como cadastrar o novo sócio?',
  perfis:['Caixa','Administrador'],
  intro:'O novo sócio é um cadastro novo na mesma cota, começando sem consumo e sem fiado. O sócio antigo é arquivado: o histórico dele fica guardado.',
  onde:'[[Clientes › Clientes › Novo cliente]]',
  passos:['Toque em <b>Novo cliente</b> e preencha a <b>Cota</b> antiga e o <b>Nome</b> do novo sócio.','Toque em <b>Salvar e Voltar</b>. O sistema avisa que a cota já é do sócio antigo.','Toque em <b>Cota vendida: arquivar</b>. O antigo vai para a aba <b>Arquivados</b> e o novo é salvo.'],
  dicas:['Se o sócio antigo tiver fiado em aberto, o botão fica bloqueado: receba o fiado antes.','<b>Salvar mesmo assim</b> deixa os dois ativos na mesma cota. <b>Voltar</b> não salva (serve para corrigir um número digitado errado).','O sócio arquivado não aparece no garçom, no caixa nem no cardápio. Para trazer de volta, use Restaurar na aba Arquivados.'],
  ver:['cadastrar-cliente','excluir-cliente'] },

{ id:'conta-colaborador', cat:'clientes', atualizado:'05/12/2026', titulo:'Como funciona a conta do funcionário?',
  perfis:['Administrador','Caixa'],
  intro:'Cliente do tipo <b>Funcionário</b> tem desconto na comanda. A comanda dele fica na aba <b>Funcionários</b> das comandas e pode ficar sempre aberta.',
  onde:'[[Clientes › Editar › Tipo › Funcionário]] (só o administrador define)',
  secoes:[{ h:'Como o funcionário paga', lista:[
    '<b>Na hora</b>: dinheiro, Pix, cartão ou qualquer forma ligada, como um cliente normal (no caixa ou no app do garçom).',
    '<b>Conta do colaborador</b> (só no caixa): o valor vai para a conta dele e o administrador dá baixa como <b>Descontado do salário</b> na Conta Corrente.'
  ]}],
  dicas:['A dívida do funcionário não bloqueia o consumo.'],
  ver:['comandas-funcionarios'] },

{ id:'excluir-cliente', cat:'clientes', titulo:'Como excluir ou anonimizar um cliente?',
  perfis:['Administrador'],
  intro:'Sem histórico, o cadastro é apagado. Com vendas, fiado ou pontos, o sistema oferece anonimizar, para não quebrar os relatórios.',
  onde:'[[Clientes › cadastro › Excluir]]',
  atencao:['Saldo ou comanda aberta impedem a exclusão.'],
  ver:['privacidade'] },

{ id:'privacidade', cat:'clientes', titulo:'Como o Commandah protege os dados dos sócios (LGPD)?',
  perfis:['Administrador','Dono'],
  intro:'O garçom não recebe CPF, telefone e endereço dos sócios. Anonimizar um sócio apaga o nome também no histórico de vendas e pedidos.',
  onde:'[[Configurações › Privacidade]]',
  dicas:['Dá para ligar a anonimização automática de quem passou do prazo, com aviso antes.'] },

/* ---------- 14 FIADO ---------- */
{ id:'conta-corrente', cat:'fiado', popular:true, titulo:'Como ver e receber o fiado na Conta Corrente?',
  perfis:['Caixa','Administrador'],
  intro:'A Conta Corrente (Fiado) abre mostrando quem deve, em grupos pelo atraso: Mais de 60 dias, 31 a 60 dias e Até 30 dias, cada um com o total. No alto aparecem o total a receber, quantos clientes devem, quanto passa de 60 dias e o que já foi recebido no mês.',
  onde:'[[Financeiro › Conta Corrente (Fiado)]]',
  passos:[
    'Pesquise pelo nome ou pela cota.',
    'Toque em <b>Receber</b> na linha do cliente (ou toque no cliente e use <b>Receber</b> na janela dele).',
    'Escolha a forma e o valor. No cartão ou Pix, o valor pode ir direto para a maquininha; o pagamento só entra depois de aprovado.',
    'Confirme. Pagando tudo, o cliente desbloqueia.'
  ],
  dicas:['Cada fiado tem <b>Ver comanda</b> (só consulta) e <b>Imprimir comanda</b>.','Tocar no cliente abre a janela com o saldo, o histórico, o estorno e Lançar fiado.','As abas Com crédito, Colaboradores, Todos e Arquivados mostram os outros clientes; quem está zerado aparece em Todos, no grupo Em dia.'],
  ver:['credito-fiado','cobrar-por-pix','pagar-fiado-levar-mais'] },

{ id:'bloqueio-fiado', cat:'fiado', atualizado:'16/12/2026', titulo:'Por que o cliente está com consumo bloqueado?',
  perfis:['Todos'],
  intro:'O cliente com fiado pendente fica bloqueado para novos pedidos na comanda, na Ficha, no app do garçom e no cardápio digital.',
  secoes:[{ h:'Como liberar', lista:[
    'Receber o fiado (Conta Corrente, Pagar do cliente bloqueado ou app do garçom).',
    'Ou o administrador libera o cliente. A liberação vale só para a dívida daquele momento: um fiado novo lançado depois bloqueia de novo.'
  ]},{ h:'Deixar um garçom receber o fiado para desbloquear', numerada:true, lista:[
    'Em [[Configurações › Colaboradores]], abra o garçom.',
    'Em <b>Ligar e desligar</b>, ligue <b>Pode receber fiado para desbloquear</b> (só aparece para o perfil Garçom) e toque em <b>Salvar</b>.',
    'No app do garçom, quando o titular estiver bloqueado, aparece <b>Pagar para desbloquear</b> embaixo de "Quem está pedindo".',
    'O garçom escolhe a forma de pagamento e cobra na maquininha, como num pedido. Aprovado, o fiado é baixado, o valor entra no caixa e a cota volta a aceitar pedidos.',
    'Garçom sem a marcação não vê o botão. O caixa precisa estar aberto.'
]}],
  ver:['conta-corrente','garcom-fiado'] },

{ id:'pagar-fiado-levar-mais', cat:'fiado', titulo:'Como receber o fiado e vender mais na mesma passada?',
  perfis:['Caixa'],
  intro:'Ao receber o fiado, o sistema pergunta se o cliente vai levar mais alguma coisa. “Sim” abre a Ficha com o cliente: os produtos e o fiado passam juntos na maquininha.',
  ver:['garcom-fiado'] },

{ id:'credito-fiado', cat:'fiado', titulo:'Como adicionar ou remover crédito do cliente?',
  perfis:['Caixa','Administrador'],
  intro:'O cliente pode deixar um valor adiantado, que abate sozinho nas próximas compras.',
  onde:'[[Financeiro › Conta Corrente (Fiado)]]',
  secoes:[
    { h:'Adicionar crédito', numerada:true, lista:['Toque no cliente para abrir a janela dele.','Toque em <b>Adicionar crédito</b>.','Digite o valor e escolha a forma de pagamento (entra no caixa).','Confirme.'] },
    { h:'Remover crédito (administrador)', numerada:true, lista:['Selecione o cliente com crédito.','Toque em <b>Remover crédito</b>.','Digite o valor (até o crédito que o cliente tem) e o motivo.','Confirme. O caixa não muda.'] }
  ],
  dicas:['Pagamento maior que a dívida também vira crédito, com confirmação.'] },

{ id:'cobrar-por-pix', cat:'fiado', atualizado:'15/12/2026', titulo:'Como cobrar o fiado por link de Pix?',
  perfis:['Caixa','Administrador'],
  intro:'Com o Mercado Pago cadastrado em [[Apps › TEF]] (Quem recebe), a Conta Corrente ganha <b>Cobrar por Pix</b> e <b>Cobrar todos</b>, sem mais nenhuma escolha: gera um link de 3 dias com o saldo do cliente e manda pelo WhatsApp. Quando o cliente paga, a baixa entra sozinha e ele desbloqueia.',
  onde:'[[Financeiro › Conta Corrente (Fiado) › Cobrar por Pix]]',
  passos:['Selecione o cliente e toque em Cobrar por Pix › Gerar link.','A janela mostra o link e o Pix copia e cola do Mercado Pago. Dá para copiar qualquer um dos dois.','Toque em Mandar pelo WhatsApp: vai a comanda (consumo, conta anterior e total) com o QR do Pix do Mercado Pago, e o copia e cola numa mensagem logo depois.'],
  dicas:['Com o Mercado Pago ativo, toda cobrança do fiado pelo WhatsApp (Cobrar por Pix, Mandar cobrança, a que sai sozinha ao fechar no fiado e o Cobrar todos) leva o Pix do Mercado Pago. Cada cobrança tem o seu código: quando o cliente paga, a baixa entra no fiado sozinha.','A chave Pix fixa de Ajustes do Cupom só vai na cobrança quando não há Mercado Pago. Pago por ela, a baixa continua sendo à mão.','No Cobrar todos a comanda vai em texto (sem imagem), com o copia e cola no fim da mensagem.'],
  ver:['mercado-pago','cobrar-todos-atrasados'] },

{ id:'cobrar-todos-atrasados', cat:'fiado', atualizado:'07/12/2026', titulo:'Como cobrar de uma vez quem deve há mais de 7 dias?',
  perfis:['Caixa','Administrador'],
  intro:'O botão <b>Cobrar todos</b> gera um link de Pix de 3 dias para cada cliente que deve há mais de X dias (vem 7; dá para trocar nos botões). Com o WhatsApp do Commandah conectado, as mensagens entram numa fila e saem sozinhas, no ritmo que não bloqueia o número.',
  onde:'[[Financeiro › Conta Corrente (Fiado) › Cobrar todos]]',
  passos:[
    'Toque em <b>Cobrar todos</b>.',
    'No alto aparecem quantos clientes, quanto há a receber e quanto tempo a fila vai levar.',
    'Em <b>Deve há mais de</b>, toque em Todos, 3, 7, 15 ou 30 dias. A lista mostra cada cliente, há quantos dias deve, a situação (A cobrar, Link aberto, Sem telefone ou Conferir) e o valor.',
    'Toque em <b>Cobrar N clientes</b>. Na frente de cada nome aparece a situação: Aguardando, Gerando, Na fila, Link pronto, Sem telefone ou Erro (passe o mouse no Erro para ver o motivo).',
    'Pode fechar a janela: as mensagens saem sozinhas.'
  ],
  dicas:['Para não bloquear o número, quem não escreveu ao clube nas últimas 24 horas recebe no máximo 1 mensagem a cada 2 minutos e 15 por hora. 60 clientes levam cerca de 4 horas.','A fila só manda das 8h às 21h. O que sobrar continua no dia seguinte, enquanto o link valer.','Colaboradores ficam de fora. Cliente sem telefone válido aparece como Sem telefone, com o botão Copiar para mandar o link por outro meio.','Para ver há quantos dias cada um deve, use também <b>Saldos em atraso</b>.'],
  ver:['cobrar-por-pix','cobrancas'] },

{ id:'cobrancas', cat:'fiado', titulo:'Como acompanhar as cobranças enviadas?',
  perfis:['Administrador'],
  intro:'A tela Cobranças mostra os links e cobranças, com filtros de período, situação, forma e origem, e exporta planilha.',
  onde:'[[Financeiro › Recebimentos › Cobranças]]',
  atualizado:'11/12/2026',
  dicas:['Cobrança para conferir (paga na maquininha sem venda, valor diferente, paga duas vezes) aparece no <b>sino</b> embaixo da logo, com o botão <b>Abrir Cobranças</b>. O aviso não vai mais para o WhatsApp.'] },
/* ---------- 15 MAQUININHAS E TEF ---------- */
{ id:'cadastrar-maquininha', cat:'maquininhas', atualizado:'15/12/2026', popular:true, titulo:'Como cadastrar uma maquininha com as taxas?',
  perfis:['Administrador'],
  intro:'Cadastre cada maquininha de cartão (qualquer marca) com a taxa e o prazo do contrato: débito, crédito à vista, parcelado de 2x a 12x, Pix e vale. A taxa fica gravada em cada venda.',
  onde:'[[Apps › TEF]], bloco Maquininhas',
  passos:[
    'Toque em <b>Nova maquininha</b>.',
    'Em cada forma, marque se faz, a taxa (%) e os dias para o dinheiro cair.',
    'Em <b>Juros do parcelado</b>, diga se a casa paga ou o cliente paga.',
    'Se quiser, abra <b>Taxas por bandeira</b> e copie a tabela da operadora.',
    'Salve.'
  ],
  dicas:['<b>Copiar as taxas de</b> puxa a tabela inteira de outra maquininha igual.','Desligar <b>Em uso</b> tira a maquininha do caixa e mantém o histórico.'],
  ver:['vincular-maquininha','tef-ativar'] },

{ id:'vincular-maquininha', cat:'maquininhas', titulo:'Como deixar uma maquininha fixa no caixa ou com um garçom?',
  perfis:['Administrador'],
  intro:'A maquininha ligada já vem marcada no pagamento. Quem não tem maquininha ligada pode tocar numa para mandar o valor, ou seguir sem escolher (vale a taxa geral).',
  secoes:[
    { h:'Fixa no caixa', p:'No cadastro da maquininha, escolha em <b>Fica no caixa</b> o caixa onde ela fica.' },
    { h:'Com um colaborador', p:'Em [[Configurações › Equipe e acesso › Colaboradores]], escolha em <b>Maquininha deste colaborador</b> a que fica com ele.' }
  ] },

{ id:'tef-ativar', cat:'maquininhas', atualizado:'15/12/2026', titulo:'Como ativar a maquininha integrada (TEF)?',
  perfis:['Administrador'],
  intro:'Com a maquininha integrada, o caixa e o garçom mandam o valor direto para a maquininha, sem digitar. O fornecedor da integração é cadastrado em Apps › TEF.',
  onde:'[[Apps › TEF]]',
  passos:[
    'Cadastre o fornecedor da integração em <b>Quem recebe (TEF)</b>, com <b>Novo fornecedor</b>.',
    'Em <b>Maquininhas</b>, toque em <b>Editar</b> na linha da maquininha e, no bloco <b>TEF</b>, em <b>Ativar pela maquininha</b>.',
    'Na maquininha, abra o app do fornecedor, toque em <b>Vincular PDV</b> e leia o QR Code da tela.',
    'A coluna TEF da maquininha muda para <b>TEF ligada</b>.'
  ],
  dicas:['No mesmo bloco ficam <b>Trocar código</b> e <b>Desligar</b>.'],
  ver:['tef-caixa'] },

{ id:'tef-caixa', cat:'maquininhas', atualizado:'15/12/2026', titulo:'Como o caixa cobra pela maquininha integrada?',
  perfis:['Caixa'],
  intro:'Com a opção <b>Cobrar na maquininha pelo caixa</b> ligada em <b>Apps › TEF › Ajustes</b>, ao escolher a forma e tocar em Adicionar ou Confirmar, o valor vai sozinho para a maquininha.',
  passos:['Escolha a forma (débito, crédito, Pix ou vale), a maquininha e as parcelas.','Toque em Confirmar. A tela mostra “Aguardando na maquininha”.','A parte só entra quando a maquininha aprovar, com bandeira e NSU. Recusou: aparece o motivo.'],
  dicas:['Se a maquininha não responder, dá para lançar sem integração, como antes.','Na Stone, depois de aprovado, ela pergunta se imprime a segunda via.'] },

{ id:'tef-garcom', cat:'maquininhas', titulo:'Como o garçom cobra pela maquininha integrada?',
  perfis:['Garçom'],
  intro:'No app do garçom, ao escolher crédito, débito ou Pix e marcar uma maquininha ativada no TEF, o valor vai sozinho para a maquininha. A venda só fecha depois de aprovada.',
  ver:['garcom-cobrar'] },

{ id:'conferencia-pagamentos', cat:'maquininhas', titulo:'Como conferir o que entrou nas maquininhas?',
  perfis:['Administrador'],
  intro:'A Conferência de pagamentos mostra o que entrou em cartão, Pix e vales, com taxa, líquido, dia previsto e maquininha. Marque vários pagamentos de uma vez como conferidos.',
  onde:'[[Financeiro › Recebimentos › Conferência de pagamentos]]',
  dicas:['Filtre pela maquininha para bater com o extrato de cada uma.'] },

/* ---------- 16 PIX ---------- */
{ id:'chave-pix', cat:'pix', titulo:'Como configurar a chave Pix que sai na conta?',
  perfis:['Administrador'],
  intro:'A chave Pix, o nome e a cidade preenchidos em Ajustes do Cupom saem na conta do WhatsApp (QR e copia e cola) e na comanda.',
  onde:'[[Configurações › Sistema › Ajustes do Cupom]]' },

{ id:'mercado-pago', cat:'pix', atualizado:'15/12/2026', titulo:'Como ligar o Mercado Pago para receber o fiado por Pix?',
  perfis:['Administrador','Dono'],
  intro:'Com o Mercado Pago ligado, o “Cobrar por Pix” manda pelo WhatsApp o link com o Pix do saldo. Quando o cliente paga, a baixa entra no fiado sozinha.',
  onde:'[[Apps › TEF]]',
  passos:['Na conta do Mercado Pago do estabelecimento, gere o Access Token de produção.','Cole o token no Commandah em <b>Recebimentos</b> e salve.','Teste com uma cobrança pequena.'],
  atencao:['O token é como uma senha: cole só no Commandah e não mande por mensagem.'],
  ver:['cobrar-por-pix'] },

/* ---------- 17 NFC-e ---------- */
{ id:'nfce-emissao', cat:'nfce', popular:true, titulo:'Como funciona a emissão da NFC-e?',
  perfis:['Caixa','Administrador'],
  intro:'Com a NFC-e ligada, o cupom fiscal é emitido sozinho ao concluir o pagamento. O sistema pergunta “Imprimir o cupom fiscal?” antes de imprimir (Enter imprime).',
  onde:'[[Financeiro › Fiscal › NFC-e]]',
  dicas:['Para imprimir direto, desligue “Perguntar antes de imprimir o cupom fiscal”.','O mesmo produto pelo mesmo preço sai numa linha só, com a quantidade somada.'],
  atencao:['Apareceu o aviso vermelho “NFC-e não emitida” ou “recusou”? Avise o administrador. Sem internet a nota não sai; ela é emitida depois pelo detalhe do pedido.'],
  ver:['cpf-na-nota','nfce-cancelar'] },

{ id:'nfce-cancelar', cat:'nfce', titulo:'Como cancelar uma NFC-e?',
  perfis:['Administrador'],
  intro:'Só o administrador cancela a nota fiscal, pela comanda fechada. O sistema guarda o XML do cancelamento, que vai no pacote da contabilidade.',
  onde:'[[Comanda fechada › Cancelar NFC-e]]' },

{ id:'nfce-emprestado', cat:'nfce', titulo:'Itens emprestados (caixa térmica) saem na nota?',
  perfis:['Administrador'],
  intro:'Não. Produto com CFOP 5908 (caixa térmica, travessa emprestada) não entra na NFC-e: a nota sai com os outros itens da comanda.',
  onde:'[[Produtos › Editar › aba Fiscal]]' },

{ id:'nfce-emissor', cat:'nfce', titulo:'Como cadastrar o emissor da NFC-e?',
  perfis:['Dono'],
  intro:'Cada estabelecimento emite pela própria conta no emissor de notas. O dono cadastra o token da conta na tela da NFC-e; o token fica guardado só no servidor.',
  onde:'[[Financeiro › Fiscal › NFC-e (nota fiscal)]]',
  atencao:['A nota de verdade (produção) só sai depois que a equipe do Commandah libera o estabelecimento.'] },

/* ---------- 18 FINANCEIRO ---------- */
{ id:'contas-pagar', cat:'financeiro', popular:true, titulo:'Como usar as Contas a Pagar?',
  perfis:['Administrador'],
  intro:'As contas aparecem em grupos: Vencidas, Vence hoje, Próximos 7 dias e Mais adiante, cada um com o total. As notas de compra viram contas a pagar sozinhas.',
  onde:'[[Financeiro › Contas a Pagar]]',
  passos:['Filtre por Em aberto, Pagas ou Tudo, pesquisa e categoria.','Na conta, toque em <b>Pagar</b> (já abre com “pago” marcado).','Informe a forma e a conta usada e confirme.'] },

{ id:'contas-receber', cat:'financeiro', atualizado:'15/12/2026', titulo:'Como usar as Contas a Receber?',
  perfis:['Administrador'],
  intro:'Mostra quando o dinheiro das vendas cai na conta. Cada venda fechada entra sozinha, junta por forma, maquininha e dia: o dia em que cai é o dia da venda mais o prazo da maquininha. No alto aparecem o que cai hoje, nos próximos 7 dias, o que já caiu no mês e as taxas do mês.',
  onde:'[[Financeiro › Contas a Receber]]',
  passos:['Filtre por Para cair, Já caiu ou Tudo, pesquisa, forma e maquininha.','Toque em <b>Conferir</b> para ver os pedidos do crédito, com bruto, taxa e líquido. O administrador abre dali a Conferência de pagamentos já filtrada.','Para outras entradas (aluguel, patrocínio), use <b>Lançar receita</b>. Quando o dinheiro cair, toque em <b>Recebi</b>.'],
  dicas:['A taxa e o prazo vêm de Apps › TEF (Maquininhas) e Formas de Pagamento, gravados na hora da venda.','Fiado não entra aqui: o que o cliente deve fica na Conta Corrente.'] },

{ id:'categorias-conta', cat:'financeiro', titulo:'Como organizar as categorias de conta?',
  perfis:['Administrador'],
  intro:'As categorias organizam despesas e receitas e alimentam o DRE. Sem categoria cadastrada, use <b>Criar categorias sugeridas</b>.',
  onde:'[[Financeiro › Categoria de Contas]]',
  dicas:['Marque o Grupo DRE “Compra de mercadorias (estoque)” na categoria das compras de mercadoria, para o DRE não contar a mercadoria duas vezes.'] },

{ id:'contas-bancarias', cat:'financeiro', titulo:'Como cadastrar as contas bancárias?',
  perfis:['Administrador'],
  intro:'Cadastre as contas da casa (bancos, Cofre...). Ao lançar uma nota ou conta a pagar, escolha de qual conta sai o pagamento.',
  onde:'[[Financeiro › Contas Bancárias]]' },

{ id:'fornecedores', cat:'financeiro', titulo:'Como cadastrar fornecedores?',
  perfis:['Administrador'],
  intro:'Os fornecedores ficam em Produtos › Estoque e Compras › Fornecedores. Na compra sem nota, dá para cadastrar ali mesmo, sem duplicar.',
  onde:'[[Produtos › Estoque e Compras › Fornecedores]]' },

/* ---------- 19 RELATÓRIOS ---------- */
{ id:'relatorios-lista', cat:'relatorios', atualizado:'16/12/2026', popular:true, titulo:'Quais relatórios o Commandah tem?',
  perfis:['Administrador'],
  intro:'Os relatórios ficam numa página com grupos e busca. Todos têm o mesmo jeito: filtros na coluna da esquerda, os números do período no topo e a tabela embaixo.',
  onde:'[[Relatórios]]',
  secoes:[
    { h:'Vendas', lista:['Relatório de Vendas (por forma de pagamento e itens)','Vendas dos Garçons','Mais Vendidos','Histórico de Pedidos (busca por nome ou cota)','Vendas com divergência','Histórico de Itens Vendidos','Ranking de Atendimentos','Meu Negócio','Resumo do Dia'] },
    { h:'Caixa', lista:['Relatório dos Caixas','Histórico do Caixa'] },
    { h:'Fiado', lista:['Conta do Cliente'] },
    { h:'Financeiro', lista:['Recebimentos (Pedidos e Fiado)','Resumo Financeiro','DRE Simplificado'] },
    { h:'Estoque', lista:['Entradas e Saídas','Estoque do Período (saldo, entradas, saídas e Excel)'] },
    { h:'Auditoria', lista:['Movimentações por Usuário','Logs'] },
    { h:'Em outras áreas', p:'Meu Negócio e Resumo do Dia ficam em Vendas. Cupons Fiscais e Exportar para o Contador ficam em [[Financeiro › Fiscal]]; Meu Delivery em [[Apps › Delivery]].' }
  ],
  dicas:['As vendas contam pela data do pagamento: comanda aberta à noite e paga no dia seguinte conta no dia seguinte.'] },

{ id:'relatorio-estoque', cat:'relatorios', atualizado:'16/12/2026', popular:true, titulo:'Como tirar o relatório de estoque?',
  perfis:['Administrador'],
  intro:'O Estoque do Período mostra, para cada produto e insumo, quanto tinha no começo, o que entrou, o que saiu e quanto ficou no fim. Serve para o saldo de hoje, para o saldo de um dia passado e para o movimento de um período.',
  onde:'[[Relatórios › Estoque do Período]]',
  passos:['Abra [[Relatórios › Estoque do Período]].','Escolha o período em De e Até, ou toque num atalho (Hoje, Mês, Mês ant.).','Para o saldo de hoje, deixe Até no dia de hoje. Para o saldo de um dia passado (ex.: fechamento do mês), coloque De e Até nesse dia.','Se quiser, filtre por produto ou insumo (digite parte do nome), Tipo, Categoria ou Mostrar (só com movimento, só zerados, só abaixo do mínimo) e toque em Pesquisar.','Toque em Exportar Excel para baixar a planilha, por exemplo para mandar ao escritório. Imprimir sai igual à tela.'],
  dicas:['Os valores em R$ usam o custo atual de cada item.','O saldo de dias passados é calculado pelas entradas e saídas registradas (compras, vendas, perdas, contagens). Se o estoque de um item foi mudado direto no cadastro, sem lançar entrada ou saída, o saldo antigo dele pode não bater.','Produto com estoque controlado aparece como Produto, com a categoria dele; o resto aparece como Insumo.','A lista de cada lançamento continua em [[Relatórios › Entradas e Saídas]].'] },

{ id:'relatorio-filtros', cat:'relatorios', atualizado:'06/12/2026', titulo:'Como filtrar um relatório pelo período?',
  perfis:['Administrador'],
  intro:'Todo relatório tem os mesmos atalhos de período e a mesma coluna de filtros.',
  onde:'[[Relatórios]]',
  passos:['Abra o relatório. Os filtros ficam na coluna da esquerda.','Toque num atalho: Hoje, Ontem, 7 dias, 30 dias, Mês ou Mês ant. O relatório já pesquisa sozinho.','Para outras datas, mude De e Até e toque em Pesquisar.','Os números no topo (faturamento, quantidade, total) mudam junto com o período.'],
  dicas:['O botão Filtros, no alto, esconde e mostra a coluna. Nos relatórios com muitas colunas ela começa escondida, para a tabela usar a tela toda. O sistema lembra a sua escolha em cada relatório.','No celular a coluna começa fechada e a tabela vira uma lista: cada linha mostra o nome da coluna ao lado do valor.','Imprimir e Exportar Excel ficam sempre no canto direito.'] },

{ id:'ordenar-colunas', cat:'relatorios', atualizado:'05/12/2026', popular:true, titulo:'Como ordenar uma lista pela coluna?',
  perfis:['Todos'],
  intro:'Em relatórios e cadastros, clique no título de uma coluna para ordenar a lista por ela.',
  passos:['1º clique: crescente (A a Z, menor para maior, data mais antiga primeiro). Aparece ▲.','2º clique: decrescente. Aparece ▼.','3º clique: volta à ordem original.'],
  dicas:['Valores em R$, números, porcentagens e datas são ordenados pelo valor, não pelo texto.','Linhas de total ficam sempre no fim.','A ordem escolhida continua quando a tela se atualiza sozinha.'] },

{ id:'relatorio-caixas', cat:'relatorios', titulo:'Como ver o Relatório dos Caixas?',
  perfis:['Administrador'],
  intro:'Um grupo por dia e uma linha por turno, com o vendido e se o caixa bateu, sobrou ou faltou. <b>Ver</b> abre as transações do turno: vendas, sangrias, pagamentos e fiado recebido.',
  onde:'[[Relatórios › Caixa › Relatório dos Caixas]]',
  dicas:['A pesquisa procura cliente, cota, forma ou valor e mostra os turnos que têm.','Exportar CSV gera uma linha por transação.'] },

{ id:'recebimentos', cat:'relatorios', titulo:'Qual a diferença entre vendido e recebido?',
  perfis:['Administrador'],
  intro:'Recebimentos e Resumo Financeiro mostram só o dinheiro que entrou: o pago na hora mais o fiado pago (inclusive conta antiga). O que ficou no fiado entra quando o cliente pagar. O descontado do salário aparece à parte.',
  onde:'[[Relatórios › Recebimentos (Pedidos e Fiado)]]' },

{ id:'vendas-divergencia', cat:'relatorios', titulo:'O que é o relatório Vendas com divergência?',
  perfis:['Administrador'],
  intro:'O sistema confere cada venda fechada com o cadastro (preço, desconto, crédito e pagamento). Venda que não bate fica listada nesse relatório.',
  onde:'[[Relatórios › Vendas com divergência]]' },

{ id:'dre', cat:'relatorios', titulo:'Como ler o DRE Simplificado?',
  perfis:['Administrador','Dono'],
  intro:'O DRE mostra receitas, custo dos produtos, taxas de cartão e despesas do período. Contas da categoria “Compra de mercadorias” aparecem numa linha à parte.',
  onde:'[[Relatórios › DRE Simplificado]]',
  ver:['categorias-conta'] },

/* ---------- 20 WHATSAPP ---------- */
{ id:'whatsapp-conectar', cat:'whatsapp', titulo:'Como conectar o WhatsApp do estabelecimento?',
  perfis:['Administrador'],
  intro:'O administrador conecta o número do estabelecimento lendo um QR com o celular, como no WhatsApp Web. Recurso do plano Pro.',
  onde:'[[WhatsApp › Configurar WhatsApp]]',
  atencao:['Use um número só do estabelecimento.','Evite mandar muitas mensagens seguidas (por exemplo, dezenas de cobranças em poucos minutos): o WhatsApp pode bloquear o número. O sistema já segura esse ritmo sozinho.'] },

{ id:'minha-assinatura', cat:'configuracoes', atualizado:'11/12/2026', titulo:'Minha Assinatura: pagar, trocar de plano e cancelar',
  perfis:['Administrador'],
  intro:'Tudo da assinatura do Commandah fica em [[Configurações › Minha Assinatura]], com um menu à esquerda: Resumo, Plano, Adicionais, Pagamento, Histórico, Dados para a nota e Cancelar assinatura.',
  passos:['<b>Resumo</b>: plano, valor, vencimento e situação. Para pagar com Pix, toque em <b>Pagar com Pix</b>: aparece o QR e o código copia e cola. O sistema confirma sozinho em alguns minutos.','<b>Pagamento</b>: <b>Cobrar todo mês no cartão</b> abre o Mercado Pago para cadastrar o cartão; depois a cobrança é automática. Ali também dá para <b>Trocar cartão</b> ou <b>Voltar para Pix</b>.','<b>Histórico</b>: os pagamentos feitos, com o botão <b>Recibo</b> para imprimir.','<b>Dados para a nota</b>: CPF ou CNPJ, nome ou razão social e e-mail que vão na nota e no recibo.'],
  secoes:[
    { h:'Trocar de plano e adicionais', lista:[
      '<b>Subir de plano</b> (ou ligar um adicional) libera na hora. Você paga só a diferença dos dias que faltam até o vencimento, com Pix.',
      '<b>Descer de plano</b> (ou desligar um adicional) vale a partir do próximo vencimento. Até lá continua tudo como está. Não há devolução.',
      'Mudou de ideia antes da data? Em Plano, toque em <b>Manter</b> no plano atual.',
      'Com a mensalidade atrasada ou suspensa, pague primeiro; depois dá para mudar o plano e os adicionais.',
      'Quem tem valor combinado com o Commandah muda o plano falando com a gente.',
      'Quem usa o Commandah sem mensalidade (isento) vê a tela só para consulta: plano, adicionais, histórico e dados para a nota. Para mudar, fale com a gente.'
    ]},
    { h:'Cancelar', lista:[
      'Em <b>Cancelar assinatura</b>, o cancelamento vale no fim do mês pago: até lá o sistema funciona normalmente. Se a mensalidade não está paga, vale no mesmo dia.',
      'Depois, o sistema fica só para consulta: os dados continuam salvos e dá para ver e exportar em Relatórios. A cobrança no cartão para.',
      'Antes da data, dá para <b>Desfazer o cancelamento</b>. Depois, para voltar, é só escolher um plano e pagar.'
    ]}
  ],
  atencao:['A mensalidade aparece para pagar 5 dias antes do vencimento.','Sem pagamento, 7 dias depois do vencimento a assinatura fica <b>suspensa</b>: os recursos do plano (comandas, garçom, nota fiscal, WhatsApp...) travam. O caixa e a ficha continuam funcionando.','Pagando, tudo volta na hora, sem perder nada.'],
  ver:['planos'] },

{ id:'teste-gratis', cat:'primeiros-passos', titulo:'Teste grátis de 14 dias', atualizado:'08/12/2026',
  perfis:['Administrador'],
  intro:'Quem ainda não é cliente pode criar o estabelecimento sozinho e usar o Commandah inteiro por <b>14 dias grátis</b>, sem cartão.',
  passos:['Na tela de entrada, toque em <b>Começar teste grátis</b>. Preencha o nome do estabelecimento, o e-mail e uma senha com 8 letras ou mais, espere a verificação "não sou robô" e toque em <b>Começar teste grátis</b>.','Quem recebeu um código ao contratar toca em <b>Tenho um código de convite</b>, digita o código e toca em <b>Criar estabelecimento</b>.','Durante o teste, a pílula no alto mostra <b>Teste grátis: faltam N dias</b>. Nos últimos 4 dias ela fica amarela. Tocar nela abre <b>Minha Assinatura</b>.','Em <b>Minha Assinatura</b>, escolha <b>Balcão</b>, <b>Salão</b> ou <b>Clube</b> e pague com Pix ou cartão. Pagando, o plano começa na hora.'],
  atencao:['Quando os 14 dias acabam, aparece a faixa <b>Seu teste grátis acabou — escolha um plano para continuar.</b> Nada é apagado: dá para ver e exportar tudo em <b>Relatórios</b>, mas vender, lançar e alterar cadastros fica travado até pagar.','Do mesmo endereço de internet saem no máximo 3 cadastros por dia.'],
  tags:['teste','grátis','cadastro','plano','assinatura','convite','robô','verificação'],
  dicas:['Se a verificação "não sou robô" não passar, a tela mostra um código e o que fazer; toque em <b>Tentar de novo</b>. Se o quadrinho nem aparecer, recarregue a página. Costuma resolver: deixar a data e a hora do celular automáticas, desligar VPN, bloqueador de anúncios ou "DNS privado", ou abrir no Chrome.'],
  ver:['minha-assinatura','planos'] },

{ id:'planos', cat:'configuracoes', titulo:'O que cada plano libera',
  perfis:['Administrador'],
  intro:'O Commandah tem 3 planos. O que não faz parte do seu plano continua no menu, com o selo <b>Plano Salão</b>, <b>Plano Clube</b> ou <b>Adicional</b>; tocar nele mostra como liberar.',
  passos:['<b>Balcão</b>: caixa, ficha, cozinha, produtos, estoque e compras, relatórios de venda, cardápio digital, painel de senhas e monitor de pedidos.','<b>Salão</b>: tudo do Balcão, mais mesas e comandas, app do garçom, financeiro (contas a pagar e a receber), fiado (conta corrente), delivery e agendados, e a nota fiscal (NFC-e).','<b>Clube</b>: tudo do Salão, mais cobrança automática do fiado (Pix e Cobranças) e o WhatsApp incluso.','<b>Adicionais</b>, em qualquer plano: NFC-e no Balcão, WhatsApp, maquininha integrada (TEF) e caixa extra.'],
  atencao:['Mudar de plano não apaga nada: o que já está cadastrado continua lá e volta a aparecer quando o recurso é liberado.','Nota fiscal, WhatsApp e maquininha integrada também são conferidos no servidor: sem o plano ou o adicional, o sistema avisa e não emite nem cobra.'],
  ver:[] },

{ id:'whatsapp-ritmo', cat:'whatsapp', titulo:'Por que a conta foi para a fila do WhatsApp?',
  perfis:['Administrador','Caixa'],
  intro:'Para o número não ser bloqueado, mensagem para quem <b>não escreveu ao estabelecimento nas últimas 24 horas</b> sai no máximo 1 a cada 2 minutos e 15 por hora. Para quem escreveu, não há limite.',
  passos:['Ao mandar a conta ou a cobrança além desse ritmo, aparece <b>Na fila do WhatsApp: sai por volta das …</b>.','A conta sai sozinha nessa hora, mesmo com o sistema fechado. A comanda já fica com o selo <b>Conta enviada</b>.','Se não sair depois de 3 tentativas, a cobrança de um cliente vai para <b>WhatsApp › Não enviadas</b>.'],
  atencao:['No chat da tela WhatsApp, mensagem para quem não escreveu hoje não entra na fila: o sistema diz quanto esperar.','Antes de cada mensagem o WhatsApp mostra “digitando…” por 1 a 2 segundos, como uma pessoa.'],
  ver:['whatsapp-queda'] },

{ id:'whatsapp-queda', cat:'whatsapp', titulo:'O WhatsApp desconectou ou o número foi bloqueado. E agora?',
  perfis:['Administrador'],
  intro:'Se o número sair sem ninguém pedir (saída pelo celular, bloqueio do WhatsApp), aparece no topo do sistema <b>O WhatsApp desconectou em …</b> até reconectar. Enquanto isso, contas e cobranças não saem.',
  passos:['Toque em <b>Abrir WhatsApp</b> na faixa.','Em <b>Configurar WhatsApp</b>, toque em <b>Conectar</b> e leia o QR com o celular do estabelecimento.','Se o número foi bloqueado, leia o QR com o <b>chip reserva</b> (outro número só do estabelecimento, já com WhatsApp instalado). As conversas antigas ficam no sistema.'],
  dicas:['Deixe um chip reserva pronto, com o WhatsApp ativado e usado de vez em quando (número parado há muito tempo bloqueia mais fácil).','Depois de reconectar, reenvie o que ficou em <b>WhatsApp › Não enviadas</b>.'] },

{ id:'whatsapp-conversas', cat:'whatsapp', atualizado:'08/12/2026', titulo:'Como responder clientes pela tela WhatsApp?',
  perfis:['Caixa','Administrador'],
  intro:'A tela WhatsApp mostra as conversas do número do estabelecimento. Mensagem nova aparece com aviso e som em qualquer tela.',
  onde:'[[Clientes › WhatsApp]]',
  dicas:['Use as respostas prontas de chave Pix e horário da cozinha.','Ligue a conversa ao cadastro do cliente para ver a cota e a conta.'],
  ver:['whatsapp-enviar-cliente'] },

{ id:'whatsapp-enviar-cliente', cat:'whatsapp', atualizado:'08/12/2026', titulo:'Como mandar conta, nota, extrato ou Pix pela tela WhatsApp?',
  perfis:['Caixa','Administrador'],
  intro:'Na conversa de um cliente, o painel da direita, “Enviar para o cliente”, junta tudo o que dá para mandar com um toque.',
  onde:'[[Clientes › WhatsApp]]',
  passos:['Abra a conversa do cliente. Se ela ainda não estiver ligada ao cadastro, ligue primeiro.','No painel da direita, escolha o que mandar: <b>Conta da comanda</b>, <b>Fiado</b> (Cobrar), <b>Nota fiscal</b> (a última nota autorizada), <b>Extrato do mês</b>, <b>Cardápio</b>, <b>Pix de outro valor</b> ou <b>Foto ou arquivo</b>.','Confira a prévia na janela e toque em Mandar.'],
  dicas:['Foto ou arquivo aceita PNG, JPG, WebP ou PDF de até 4 MB.','No alto do painel aparece se o WhatsApp está Conectado ou Desconectado.'],
  atencao:['Se o WhatsApp estiver desconectado, nada sai: conecte de novo antes de mandar.'],
  ver:['whatsapp-conectar','mandar-conta-whatsapp'] },

{ id:'whatsapp-conectar-facebook', cat:'whatsapp', atualizado:'15/12/2026', titulo:'Como conectar o WhatsApp oficial com o Facebook (assistente)?',
  perfis:['Administrador'],
  intro:'O assistente liga o número do <b>WhatsApp Business</b> do celular da casa à API oficial da Meta, sem QR. O celular continua funcionando junto com o Commandah. Só dono e administrador conectam.',
  onde:'[[Clientes › WhatsApp › Configurar WhatsApp › Conectar WhatsApp oficial]]',
  secoes:[
    { h:'Antes de começar', lista:['O WhatsApp Business do celular da casa, na versão 2.24.17 ou mais nova. No WhatsApp comum não funciona: instale o WhatsApp Business e migre o número.','O celular na mão, com internet.','O Facebook de quem administra a casa.','Ao conectar, o WhatsApp deste sistema que usa o QR é desligado.'] },
    { h:'Os 4 passos', numerada:true, lista:['<b>Antes de começar</b>: confira os três itens e toque em <b>Começar</b>.','<b>Entrar no Facebook</b>: toque em <b>Abrir a janela da Meta</b>, entre, escolha a empresa (ou crie uma, só com o nome) e o número da casa. O Commandah não vê a sua senha. A janela não abriu? Libere janelas deste site no navegador.','<b>Confirmar no celular</b>: no WhatsApp Business do celular, toque em confirmar. Deixe a tela aberta.','<b>Pronto</b>: o assistente mostra o número, se o celular segue junto, os contatos, as conversas chegando e as mensagens prontas. Toque em <b>Ir para o WhatsApp</b>. Se a Meta não aceitar o pedido dos contatos ou das conversas, o assistente avisa em cada linha e termina assim mesmo.'] },
    { h:'Cartão na Meta', p:'A Meta cobra as mensagens prontas no cartão do próprio estabelecimento. Sem cartão, só saem respostas dentro das 24 horas depois que o cliente escreve. Se aparecer <b>Cadastre o cartão na Meta para mandar mensagens prontas</b>, toque no link e cadastre o cartão na conta da Meta.' },
    { h:'Se der erro', lista:['Aparece <b>Não deu certo em</b> e o nome da etapa. Toque em <b>Tentar de novo</b>: as etapas que já deram certo não se repetem.','Se foi na entrada com o Facebook, o assistente volta ao passo 2 para você entrar de novo.','Fechou a janela da Meta sem terminar? O assistente volta ao passo 2, sem erro.'] },
    { h:'Avisos na tela WhatsApp', lista:['<b>O WhatsApp desligou porque o celular ficou sem abrir o WhatsApp Business</b>: abra o app no celular e conecte de novo em Configurar WhatsApp.','<b>Abra o WhatsApp Business no celular para a ligação não cair</b>: aparece depois de 10 dias sem o celular mandar nada. Basta abrir o app.'] },
  ],
  dicas:['Abra o WhatsApp Business no celular de vez em quando: a Meta desliga o número se o celular ficar muito tempo parado.'],
  tags:['meta','facebook','conectar','api oficial','assistente','whatsapp business','celular','cartao'],
  ver:['whatsapp-oficial','whatsapp-queda'] },

{ id:'whatsapp-oficial', cat:'whatsapp', atualizado:'15/12/2026', titulo:'Como funciona o WhatsApp oficial (API da Meta): janela de 24 h, mensagens prontas e custo?',
  perfis:['Caixa','Administrador'],
  intro:'No WhatsApp oficial, a Meta deixa mandar texto livre, de graça, só até 24 horas depois da última mensagem do cliente. Passou disso, só sai <b>mensagem pronta</b> aprovada pela Meta, e cada uma tem custo (cerca de R$ 0,04).',
  onde:'[[Clientes › WhatsApp]]',
  secoes:[
    { h:'A janela de 24 horas na lista', p:'Cada conversa tem uma faixa colorida e o tempo que falta:', lista:['<b>Verde</b> (ex.: 21 h): texto livre, grátis.','<b>Laranja</b> (ex.: 2 h 15): a janela acaba em menos de 3 horas.','<b>Cinza</b> (só modelo): o cliente não escreve há mais de 24 h. Só mensagem pronta.'] },
    { h:'Conversa com a janela fechada', numerada:true, lista:['No alto da conversa aparece “Janela fechada há N dias” e o aviso laranja.','A caixa de texto fica fechada. Toque em <b>Escolher modelo</b>.','Escolha a mensagem pronta (conta da comanda, fiado, nota, extrato ou cardápio), veja a prévia e o custo e toque para mandar.','Quando o cliente responder, o texto livre volta.'] },
    { h:'Painel “Enviar para o cliente”', p:'Com a janela fechada, cada linha mostra o custo (~R$ 0,04) e o botão já manda a mensagem pronta certa. Com a janela aberta, sai como sempre, grátis. Foto ou arquivo do computador só com a janela aberta.', lista:['Conta ou cobrança com a janela fechada precisa do Pix copia e cola (chave Pix em Configurações) ou do link do Mercado Pago. Sem nenhum dos dois, o botão de mandar fica desligado e a janela explica o motivo.','Se a Meta disser que a janela já fechou, o sistema manda a mensagem pronta na hora, com o custo dela.'] },
    { h:'Mensagem “não enviada”', p:'Quando a Meta não entrega, a bolha mostra <b>não enviada</b> e o motivo curto (por exemplo, “o número não recebe mensagens” ou “o cliente parou as mensagens da empresa”).' },
    { h:'Gasto do mês (dono e administrador)', lista:['A faixa no alto mostra o gasto com a Meta no mês, o limite (padrão R$ 100,00), as mensagens prontas, as respostas grátis e a mensagem que mais gastou. <b>Ver por modelo e por dia</b> abre o detalhe.','Com 80% do limite a faixa fica amarela.','No limite, aparece <b>Limite do mês atingido</b>: só saem respostas grátis. Toque em <b>Destravar</b> e escolha <b>Liberar até o fim do mês</b> ou <b>Aumentar o limite</b>. Fica registrado em [[Relatórios › Auditoria]].'] },
    { h:'Conectar com o Facebook', p:'Quem ainda não usa a API oficial conecta pelo botão <b>Conectar WhatsApp oficial</b> em [[Clientes › WhatsApp › Configurar WhatsApp]]: um assistente de 4 passos, sem QR, com o celular junto. Veja o artigo Como conectar o WhatsApp oficial com o Facebook.' },
    { h:'Configurar WhatsApp na API oficial', p:'Em [[Clientes › WhatsApp › Configurar WhatsApp]] aparece o cartão <b>API oficial</b>, sem QR (só dono e administrador):', lista:['Número, nome exibido, qualidade (Alta, Média ou Baixa) e o limite diário de contatos da Meta.','As 10 mensagens prontas, cada uma <b>Aprovado</b>, <b>Em análise</b> ou <b>Recusado</b>. Mensagem que não está aprovada não sai com a janela de 24 h fechada.','O limite do mês (dono e administrador): digite o novo valor e toque em <b>Salvar limite</b>. Deixe o campo vazio para ficar sem limite. No limite aparece <b>Destravar</b>. Cada mudança fica registrada em [[Relatórios › Auditoria]].'] },
    { h:'Código do cardápio e Cobrar todos', lista:['O código de 6 números do cardápio digital é uma mensagem paga da Meta mesmo quando o cliente escreveu há pouco, e conta no limite do mês. São no máximo 20 códigos por hora por estabelecimento.','No Cobrar todos, as cobranças saem das 8h às 21h como mensagem pronta (cerca de R$ 0,04 cada), em poucos minutos.','Mensagem automática que não sai por causa do limite do mês tenta de novo no dia seguinte, até vencer. Se vencer, aparece em <b>Avisos de recebimento</b>.'] },
    { h:'Avisos de recebimento (administrador)', p:'O aviso de cobrança paga com valor diferente não vai mais pelo WhatsApp: fica no botão <b>Avisos de recebimento</b>, no alto da tela, com os últimos 7 dias.' },
  ],
  dicas:['O caixa não vê o gasto nem o limite, só os avisos quando uma mensagem não sai.'],
  atencao:'Mensagens que podem aparecer ao mandar: “O cliente não escreve há mais de 24 h: use uma mensagem pronta.”, “Limite do mês do WhatsApp atingido.”, “Meta pediu para esperar. O resto sai em alguns minutos.” e “Mensagem pronta aguardando aprovação da Meta.”',
  tags:['meta','api oficial','janela','24 horas','modelo','mensagem pronta','custo','limite','destravar'],
  ver:['whatsapp-conectar-facebook','whatsapp-conversas','whatsapp-enviar-cliente'] },
{ id:'whatsapp-comprovante', cat:'whatsapp', atualizado:'10/12/2026', titulo:'Cliente mandou o comprovante do Pix pelo WhatsApp: como dar baixa e desbloquear?',
  perfis:['Caixa','Administrador'],
  intro:'Quando um cliente com fiado em aberto manda foto ou PDF pela conversa, aparece uma faixa verde no topo: “Fulano mandou um comprovante”, com o botão <b>Dar baixa e desbloquear</b>.',
  onde:'[[Clientes › WhatsApp]]',
  passos:['Abra a conversa do cliente e veja o comprovante (Ver foto ou Abrir PDF).','Confira no app do banco se o Pix caiu na conta do estabelecimento, com o valor certo.','Toque em <b>Dar baixa e desbloquear</b>. A janela de pagamento do fiado abre com o valor da dívida e a forma Pix.','Ajuste o valor se o cliente pagou só uma parte e toque em Salvar.'],
  dicas:['Pagando a dívida toda, o cliente fica liberado para comprar e a faixa some.','A faixa aparece por 3 dias depois da foto ou do PDF, enquanto houver fiado em aberto.','Esse pagamento não vai para a maquininha: o Pix já caiu na chave do estabelecimento.'],
  atencao:['O sistema não lê o comprovante: uma foto pode ser falsa. Só dê baixa depois de ver o dinheiro no banco.'],
  ver:['whatsapp-enviar-cliente'] },

{ id:'whatsapp-fiado-auto', cat:'whatsapp', titulo:'Como mandar a conta do fiado sozinho pelo WhatsApp?',
  perfis:['Administrador'],
  intro:'Com “No fiado, mandar sozinho” ligado, a conta vai pelo WhatsApp quando a comanda fecha no fiado, e o aviso de consumo liberado vai quando o pagamento zera a conta.',
  onde:'[[WhatsApp › Configurar WhatsApp]]',
  dicas:['Se não der para mandar, a mensagem fica em <b>WhatsApp › Não enviadas</b>, com Reenviar e Descartar.'] },

/* ---------- 21 CARDÁPIO ---------- */
{ id:'cardapio-ligar', cat:'cardapio', titulo:'Como ligar o cardápio digital no QR da mesa?',
  perfis:['Administrador'],
  intro:'O cliente aponta a câmera para o QR da mesa e vê os produtos com foto, preço e opções no celular, sem instalar nada.',
  onde:'[[Apps › Cardápio Digital]]',
  passos:['Ligue o cardápio.','Imprima o QR de cada mesa.','Produto pausado ou sem estoque some do cardápio.'],
  atencao:['“Desligar o cardápio” fica no fim, em vermelho, e pede confirmação.'] },

{ id:'cardapio-pedir', cat:'cardapio', atualizado:'16/12/2026', titulo:'Como o sócio pede pelo cardápio e marca na cota?',
  perfis:['Cliente'],
  intro:'Ao ler o QR, o cliente confirma a mesa, diz se é sócio (cota e código de 6 números no WhatsApp) ou visitante, escolhe os produtos e envia. O pedido vai para a cozinha como o do garçom.',
  passos:['Na tela de pagamento, escolha em <b>Onde você está?</b> o seu local (mesa, quiosque, piscina...) ou <b>Retirar no balcão</b>. É obrigatório; aberto pelo QR, a mesa já vem escolhida.','Toque em <b>Enviar pedido</b>. As fichas saem nas impressoras das estações (churrasqueira, bar, cozinha), como no app do garçom.'],
  atencao:['O pedido é lançado por um computador de caixa ligado e logado.','Quem está bloqueado por fiado não consegue pedir.'] },

/* ---------- 21b DELIVERY ---------- */
{ id:'delivery-fila', cat:'delivery', titulo:'Como funciona a fila do Delivery?',
  perfis:['Caixa','Administrador'],
  intro:'Os pedidos do iFood, da 99Food e da Keeta caem numa fila só, separados pela etapa em que estão. Cada pedido mostra o tempo, o cliente, os itens, o aplicativo (na cor dele), o pagamento e o botão do próximo passo.',
  onde:'[[Apps › Delivery]]',
  passos:[
    '<b>Aguardando aceite</b> fica no topo, com borda vermelha e a contagem até o prazo do aplicativo. Toque em <b>Aceitar e imprimir</b> ou em <b>Recusar</b>.',
    '<b>Cliente pediu cancelamento</b>: escolha <b>Manter pedido</b> ou <b>Aceitar cancelamento</b> antes do prazo.',
    '<b>Em preparo</b>: quando ficar pronto, toque em <b>Marcar pronto</b>. <b>Reimprimir</b> manda a ficha de novo.',
    '<b>Pronto</b>: toque em <b>Entregue ao entregador</b> (entrega do aplicativo) ou <b>Saiu para entrega</b> (entrega da loja).',
    '<b>Saiu para entrega</b>: toque em <b>Concluir</b> quando o cliente receber.',
    '<b>Concluído, falta receber</b>: toque em <b>Receber</b> e feche como qualquer venda. Pedido pago no aplicativo: escolha a forma <b>Pago no iFood</b>.'
  ],
  dicas:['Os aplicativos cancelam sozinhos o pedido que não é aceito a tempo (8 minutos no iFood, 5 nos outros). A contagem de cada pedido mostra quanto falta.','Para <b>Recusar</b>, escolha o motivo na lista do aplicativo. O aplicativo avisa o cliente; recusar demais pode gerar penalidade.','Os pedidos novos aparecem sozinhos na fila em até 30 segundos.','Pedido aceito vira venda sozinho: os itens vão para a cozinha e as fichas saem na impressora, com o número da venda na fila. Precisa de um computador ou celular com o caixa aberto no sistema.','Item do aplicativo com o mesmo código do <b>Código personalizado / PDV</b> do produto baixa o estoque desse produto. Sem código igual, entra com o nome e o preço do aplicativo.','Se o aplicativo cancelar um pedido que ainda não foi recebido, a venda é cancelada e o estoque volta sozinho.','Item com o aviso <b>sem vínculo</b> não está ligado a um produto do sistema. O pedido chega mesmo assim.','Pedidos de delivery feitos à mão antes desta tela continuam no fim da fila, em <b>Pedidos manuais antigos</b>.'],
  atencao:['O aceite automático só acontece se o Commandah estiver aberto em pelo menos um computador ou celular da loja. Com tudo fechado, o pedido espera alguém aceitar.','Se o aplicativo não responder, a fila avisa e o pedido fica como estava. Toque de novo em alguns segundos.','A nota fiscal (NFC-e) não sai sozinha para pedido de aplicativo por enquanto.','O iFood está ligado em teste. A 99Food e a Keeta chegam nas próximas atualizações; sem aplicativo ligado, a tela mostra pedidos de exemplo.'],
  atualizado:'15/12/2026' },

/* ---------- 22 MARKETING ---------- */
{ id:'anuncios-tv', cat:'marketing', atualizado:'15/12/2026', titulo:'Como colocar anúncios e promoções na TV?',
  perfis:['Administrador'],
  intro:'Os anúncios passam no Monitor de Pedidos e na TV da cozinha quando não há pedido na tela ou quando a cozinha está fechada. Cada anúncio pode ser um produto do cardápio (foto, nome e preço) ou uma arte pronta, feita no Canva ou no celular.',
  onde:'[[Marketing › Promoções e cupons › Na TV]]',
  passos:['Toque em <b>Novo</b>.','Escolha <b>Do produto</b> e o produto, ou <b>Arte pronta</b> e a imagem.','No produto, se quiser, digite o <b>preço da promoção</b> (o preço normal aparece riscado) e uma frase curta.','Marque os <b>dias</b> e o horário (das, às). Sem horário, passa o dia todo.','Confira em <b>Como fica na TV</b> e toque em <b>Salvar</b>.'],
  dicas:['<b>Vídeo</b>: em <b>Novo</b>, escolha <b>Vídeo</b>, envie o arquivo MP4 (até 150 MB) e escolha de quanto em quanto tempo ele entra (ex.: a cada 10 min). Ele toca em tela cheia no Monitor de Pedidos e some no fim. Com <b>Esperar se tiver número sendo chamado</b>, ele espera o número pronto sair da tela.','Vídeo grande demora para enviar. Deixe a tela aberta até aparecer <b>Anúncio salvo</b>. A TV baixa o vídeo uma vez só e guarda.','A TV troca sozinha em até 1 minuto depois de salvar.','A foto do anúncio de produto é a do cadastro do produto ([[Produtos › Editar]]). Sem foto, a TV mostra só o nome e o preço.','Para tirar um anúncio da TV sem apagar, desmarque <b>Ligado</b>.','Em <b>Cada anúncio fica</b>, escolha quantos segundos cada um fica na tela.','Use arte deitada (formato de TV, 16:9) para ocupar a tela toda.','Horário que passa da meia-noite vale (ex.: das 18:00 às 02:00).'],
  atencao:['Só o dono ou um administrador pode mudar os anúncios.'],
  ver:['monitor-pedidos','monitor-cozinha'] },

{ id:'cupons', cat:'marketing', atualizado:'07/12/2026', titulo:'Como criar um cupom de desconto?',
  perfis:['Administrador'],
  intro:'Cupons dão desconto na conta toda ou só em categorias e produtos marcados.',
  onde:'[[Marketing › Promoções e cupons]], aba Cupons',
  passos:['Crie o cupom com o código e o desconto.','Se quiser, marque as categorias ou produtos com desconto (busque e use “Marcar todos da busca”).','No pagamento, aplique o cupom em Mais opções.'] },

/* ---------- 23 EQUIPE ---------- */
{ id:'cadastrar-colaborador', cat:'equipe', popular:true, atualizado:'17/12/2026', titulo:'Como cadastrar um colaborador e o PIN?',
  perfis:['Administrador'],
  intro:'Cada pessoa da equipe tem o próprio cadastro, perfil e PIN.',
  onde:'[[Configurações › Equipe e acesso › Colaboradores]]',
  passos:['Toque em <b>Novo</b>. A janela tem tudo numa página só, em 4 partes.','<b>1 · Quem é</b>: nome (sai em “Lançado por” na ficha), e-mail e telefone.','<b>2 · Como entra</b>: usuário, PIN e perfil.','<b>3 · No trabalho</b>: TV que entra sozinha (perfil Cozinha), maquininha, origem dos pedidos e impressora.','<b>4 · Ligar e desligar</b>: caixa, impressão, avisos do WhatsApp e se a pessoa está ativa.','Toque em <b>Salvar</b>. Se o servidor recusar o PIN, a janela diz o motivo.'],
  dicas:['Toque num nome da lista para abrir a <b>ficha</b> ao lado: onde trabalha (de onde saem os pedidos, em que impressora imprime e qual maquininha usa), acesso (PIN, login, último acesso), o que pode fazer, contato e os últimos acessos.','Na ficha ficam <b>Editar</b>, <b>Desativar</b> (não entra mais com o PIN, até reativar) e <b>Excluir</b>.','Os botões acima da lista filtram por perfil (Admin, Caixa, Garçom, Cozinha) e mostram os <b>Inativos</b>. A busca acha também por e-mail e telefone.'],
  ver:['perfis'] },

{ id:'perfis', cat:'equipe', titulo:'Quais são os perfis de acesso?',
  perfis:['Administrador'],
  intro:'O perfil define o que cada pessoa pode fazer. Dá para dar permissões a mais para um colaborador específico.',
  secoes:[{ h:'Perfis', lista:[
    '<b>Administrador</b>: tudo, inclusive relatórios, configurações, descontos e cancelamentos.',
    '<b>Caixa</b>: caixa, comandas, Ficha, pagamentos e fiado.',
    '<b>Garçom</b>: lança pedido e fecha comanda pelo celular.',
    '<b>Cozinha</b>: Monitor de Cozinha.'
  ]}] },

{ id:'conta-do-dono-2fa', cat:'equipe', titulo:'Como proteger a conta do dono com verificação em duas etapas?',
  perfis:['Dono'],
  intro:'O dono protege a conta com um código de 6 números de um aplicativo no celular (Google Authenticator ou parecido). Quem souber só a senha não entra como dono.',
  onde:'[[Tela do PIN › Proteger a conta do dono]]', atualizado:'18/12/2026',
  passos:['Na tela do PIN, com a conta do dono, toque em <b>Proteger a conta do dono</b>. Não aparece? Toque em <b>Sair deste aparelho e entrar com o e-mail do dono</b> e entre com e-mail e senha.','Leia o QR com o aplicativo autenticador e digite o código de 6 números.','Para pôr em <b>outro celular</b>: toque em <b>Verificação em duas etapas ligada · Gerenciar</b> › <b>+ Adicionar outro celular</b>, digite o código de um celular que já está ligado e leia o QR novo com o outro celular. Os dois passam a valer.','Trocou ou perdeu um celular? Em Gerenciar, toque em <b>Tirar</b> ao lado dele (precisa do código de outro celular ligado).','O código só é pedido quando o dono entra com e-mail e senha. Aparelho já configurado reabre direto na tela do PIN: garçom, caixa e administrador não precisam do código.'],
  dicas:['O QR só aparece na hora de ligar ou adicionar: guarde a chave em texto no cofre de senhas, se quiser.','Perdeu todos os celulares? A equipe do Commandah desliga a verificação para você entrar só com a senha.'] },

/* ---------- 24 CONFIGURAÇÕES ---------- */
{ id:'central-configuracoes', cat:'configuracoes', titulo:'Como encontrar uma configuração?',
  perfis:['Administrador'],
  intro:'Configurações abre uma página com tudo em grupos (Estabelecimento, Equipe e acesso, Áreas e impressão, Dados e registros, Plano e ajuda), uma linha explicando cada item e uma busca.',
  onde:'[[Configurações]]' },

{ id:'horario-cozinha', cat:'configuracoes', titulo:'Como configurar o horário da cozinha?',
  perfis:['Administrador'],
  intro:'O horário da cozinha é usado pelo Monitor de Pedidos e pelas respostas prontas do WhatsApp.',
  onde:'[[Configurações › Áreas e impressão › Horário da Cozinha]]' },

{ id:'abertura-copia-local', cat:'configuracoes', atualizado:'07/12/2026', titulo:'Por que o sistema abre mais rápido depois da primeira vez?',
  perfis:['Administrador','Caixa','Garçom'],
  intro:'Cada aparelho guarda uma cópia das vendas, dos produtos, das configurações, dos clientes e do fiado. Ao abrir, o sistema pergunta ao servidor o que mudou desde a última vez e baixa só isso; depois confere as quantidades e, se algo não bater, baixa tudo de novo sozinho. A primeira abertura em um aparelho (ou depois de 3 dias sem abrir) baixa tudo, como antes.',
  passos:['Abra o sistema normalmente: não há nada para ligar.','O bloqueio de cliente por fiado continua sendo conferido no servidor na hora de vender.','O histórico de estoque é buscado quando você abre [[Produtos › Estoque e Compras]] (Histórico ou Contagem) ou o relatório de Entradas e Saídas.'],
  atencao:['A cópia fica no navegador do aparelho e é separada por perfil (o garçom não guarda o cadastro completo dos clientes).','Em aparelho que não é do estabelecimento, use [[Configurações › Sobre › Trocar/reconfigurar este aparelho]] ao terminar: isso apaga todas as cópias. Sair e entrar com outro PIN não apaga.'],
  tags:['lento','demora','abrir','carregar','cache','internet','wi-fi'] },

{ id:'logo-cores', cat:'configuracoes', atualizado:'05/12/2026', titulo:'Como trocar o logotipo?',
  perfis:['Administrador'],
  intro:'O logotipo pode ser escolhido em qualquer tamanho: o sistema reduz sozinho e mantém o fundo transparente. Desde 05/12/2026 as cores do sistema e do cardápio digital são as do Commandah (roxo); o estabelecimento personaliza o logotipo e o nome.',
  onde:'[[Configurações › Sistema]]' },

{ id:'areas-e-impressao', cat:'configuracoes', atualizado:'11/12/2026', titulo:'Locais, Quem Levou, Estações e Origens',
  perfis:['Administrador'],
  intro:'Em [[Configurações › Áreas e impressão]] ficam os cadastros de onde o pedido é entregue, quem leva, onde é preparado e de onde chega.',
  secoes:[{ h:'Locais e Áreas', lista:['A coluna <b>Pedidos em 30 dias</b> mostra quanto cada local foi usado. Os mais usados vêm primeiro.','Os botões <b>Mesas</b>, <b>Espaços</b>, <b>Quiosques</b>… filtram pelo tipo, que vem do começo do nome.','Desligue <b>Em uso</b> para tirar o local da lista do garçom, da ficha e do cardápio sem apagar.','<b>Adicionar vários</b> cria uma sequência de uma vez, por exemplo Mesa 1 até Mesa 80. Os que já existem ficam como estão.']},
    { h:'Quem Levou', lista:['Mostra se a pessoa também é colaborador.','Desligue <b>Em uso</b> quando alguém sai: some da lista "Quem levou?" e o histórico fica.']},
    { h:'Estações', lista:['Escolha na própria linha se o pedido sai em <b>Imprimir</b>, <b>Tela</b> ou <b>Os dois</b>.','A coluna <b>Impressora</b> mostra onde a ficha sai. <b>Escolher impressora</b> em vermelho leva para Impressoras.']},
    { h:'Origens de Pedido', lista:['Mostra quantos colaboradores usam cada origem e se ela tem impressora própria ou segue a impressora da estação.']}],
  tags:['local','mesa','quiosque','espaço','quem levou','entregador','estação','origem','desligar','adicionar vários'] },

{ id:'local-obrigatorio', cat:'configuracoes', titulo:'Como funciona o local de entrega obrigatório?',
  perfis:['Administrador'],
  intro:'Todo pedido pede o local de entrega antes de enviar. Se o cliente vai buscar, escolha “Retirar no balcão”.',
  onde:'[[Configurações › Geral › Pedidos]]' },

{ id:'backup', cat:'configuracoes', atualizado:'11/12/2026', titulo:'Backup: meus dados estão protegidos?',
  perfis:['Administrador'],
  intro:'Em [[Configurações › Backup]] a faixa de cima mostra o último backup automático. O Commandah copia o banco inteiro uma vez por dia, com senha, e guarda 120 dias.',
  passos:['Faixa verde <b>Seus dados estão protegidos</b>: o backup automático deu certo nas últimas 48 horas.','Faixa amarela: o backup automático atrasou ou falhou. Baixe uma cópia e toque em <b>Avisar o suporte</b>.','<b>Baixar uma cópia agora</b> baixa um arquivo com produtos, clientes, vendas e configurações, para guardar num pen drive.','<b>Baixar as fotos</b> baixa as fotos dos produtos num arquivo separado.'],
  secoes:[{ h:'Recuperar dados', lista:['No sistema na nuvem, quem recupera é o suporte, a partir do backup automático: toque em <b>Recuperar dados…</b> e depois em <b>Falar com o suporte</b>. Assim nenhuma venda de hoje se perde por engano.','No modo local (sem nuvem), o administrador toca em <b>Recuperar dados…</b> e escolhe o arquivo.','A janela mostra a data do arquivo e quantas vendas e clientes ele tem. Se for de dias atrás, avisa que o que foi feito depois some.','Digite o PIN de administrador e a palavra <b>RESTAURAR</b>.','Antes de trocar, o sistema baixa uma cópia do que existe hoje (arquivo backup-commandah-antes-de-recuperar).']}],
  tags:['backup','cópia','recuperar','restaurar','pen drive','fotos'] },
{ id:'erros-sistema', cat:'configuracoes', atualizado:'11/12/2026', titulo:'Onde vejo os erros do sistema?',
  perfis:['Administrador'],
  intro:'Em [[Configurações › Erros do Sistema]] o placar mostra quantos erros de verdade, quantos avisos apareceram na tela e quantos aparelhos tiveram problema.',
  passos:['Cada tipo de problema vira um cartão: <b>ERRO</b> (vermelho) é falha de internet ou de programa; <b>AVISO</b> (amarelo) é uma faixa que apareceu no alto da tela, como WhatsApp desconectado.','O cartão explica o que aconteceu, quantas vezes, quantas pessoas e quando foi a última. Quando dá, tem o botão que resolve, como <b>Reconectar WhatsApp</b>.','<b>Ver as ocorrências</b> mostra cada vez que aconteceu, com quem, em que tela e a mensagem completa.','Use o período (Hoje, 7 ou 30 dias), a pessoa e a tela para filtrar.','<b>Mandar para o suporte</b> abre o WhatsApp do Commandah com o resumo pronto.'],
  atencao:['Avisos com mais de 30 dias saem sozinhos. Os erros ficam.'],
  onde:'[[Configurações › Erros do Sistema]]' },
{ id:'diagnostico', cat:'configuracoes', atualizado:'11/12/2026', titulo:'Diagnóstico de Serviços: o que está errado e como corrigir',
  perfis:['Administrador'],
  intro:'O Diagnóstico confere os cadastros deste aparelho e mostra, para cada problema, quais registros estão errados, como corrigir e um botão que leva direto ao lugar.',
  onde:'[[Configurações › Diagnóstico de Serviços]]',
  passos:['Toque em <b>Checar</b>.','Em cima aparece o placar: quantos itens <b>para corrigir</b>, quantos <b>recomendados</b> e quantos estão <b>certos</b>.','Cada cartão diz o problema, como corrigir e traz um botão em cada registro.','Depois de corrigir, toque em <b>Checar de novo</b>: o cartão some quando está tudo certo.'],
  secoes:[
    { h:'O que cada cartão quer dizer', lista:[
      '<b>Fichas técnicas</b>: o produto usa um insumo que foi apagado. <b>Abrir produto</b> abre a Ficha Técnica para trocar ou tirar o insumo.',
      '<b>Estoque negativo</b>: saiu mais do que entrou. Conte a prateleira e use <b>Acertar estoque</b> para lançar o número contado como acerto de inventário.',
      '<b>Pedido da cozinha solto</b>: a venda foi apagada e o pedido ficou parado na cozinha. <b>Limpar</b> pede o PIN de um administrador e marca o pedido como cancelado.',
      '<b>Backup</b>: o último foi há mais de 7 dias. <b>Baixar uma cópia agora</b> baixa o arquivo.',
      '<b>Vendas de cliente apagado</b>: a venda continua valendo; se ainda há fiado, cadastre o cliente de novo e avise o suporte.',
      '<b>Códigos repetidos</b> e <b>itens vendidos sem nome ou preço</b>: não apague nada, chame o suporte.'
    ]}
  ],
  atencao:['Impressora, WhatsApp, Pix, SMS, Bina e Balança não são testados aqui: o Diagnóstico só mostra se estão configurados. Para a impressora, use a impressão de teste em Impressoras.'],
  tags:['diagnóstico','erro','estoque negativo','ficha técnica','backup','corrigir'] },

/* ---------- 26 PÁGINA DO DONO ---------- */
{ id:'dono-celular', cat:'dono', popular:true, titulo:'Acompanhar o estabelecimento pelo celular (página do dono)',
  perfis:['Dono'],
  intro:'Uma página só para olhar, feita para o celular: quanto vendeu hoje até agora, comandas abertas, pontos de atenção (cancelamentos, descontos, estornos e caixa com diferença), caixa, formas de pagamento, mais vendidos, venda por garçom e os últimos 7 dias. Ela não muda nada no sistema e não pede PIN.',
  onde:'Abra <b>app.commandah.com.br/dono</b> no celular',
  passos:['Entre com o e-mail e a senha da conta dona do estabelecimento.','Para ter um atalho, use <b>Adicionar à tela inicial</b> no navegador do celular.'],
  secoes:[
    { h:'Os números se atualizam sozinhos', p:'Com a página aberta, os números se atualizam a cada minuto e quando você volta para ela. No alto aparece a hora da última leitura. Sem internet, a página continua mostrando os últimos números e avisa <b>Sem internet — números de HH:MM</b>.' },
    { h:'O dia vira às 05:00', p:'Nesta página, o dia vai das 05:00 de um dia às 04:59 do seguinte, para a noite do bar não ser cortada à meia-noite. Uma venda à 01:30 conta no dia anterior. Para mudar a hora, toque em <b>Pessoas com acesso</b> e escolha em <b>O dia vira às</b>. O Resumo do Dia e os relatórios do sistema continuam de 00:00 a 23:59.' },
    { h:'Liberar um gerente', numerada:true, lista:['Toque em <b>Pessoas com acesso</b> e em <b>Gerar código para um gerente</b>.','Mande a mensagem pronta ao gerente (botão Copiar mensagem). O código vale por 7 dias e uma vez só; gerar outro cancela o anterior.','O gerente abre app.commandah.com.br/dono, toca em <b>Sou gerente: primeiro acesso com código</b>, cria a conta dele e liga o autenticador.'] },
    { h:'Tirar o acesso de um gerente', p:'Em <b>Pessoas com acesso</b>, toque em <b>Remover</b> e confirme. Na próxima atualização a página dele fecha.' }
  ],
  dicas:['O gerente vê os mesmos números que você, só para olhar, e não vê a lista de pessoas com acesso.','Gerente de mais de um estabelecimento: já dentro da página, use o menu › <b>Ligar outro estabelecimento</b> e cole o código do outro dono.'],
  atencao:['Os aparelhos do estabelecimento entram com a mesma senha da conta dona, então quem sabe essa senha também abre a página do dono. Não passe a senha para quem não deve ver os números.','Gerentes entram com a conta deles e sempre com o código do aplicativo autenticador.'],
  atualizado:'10/12/2026',
  ver:['escritorio-acesso'] },

/* ---------- 25 ESCRITÓRIO ---------- */
{ id:'escritorio-acesso', cat:'escritorio', titulo:'Como dar acesso ao escritório de contabilidade?',
  perfis:['Dono'],
  intro:'O escritório ganha acesso ao dia a dia, compras, contas, vendas e notas fiscais. Por padrão ele só consulta; você pode liberar a edição de contas a pagar, compras e conferência (veja o artigo ligado abaixo).',
  onde:'[[Tela do PIN › Escritório de contabilidade]] (só com a conta dona)',
  passos:['Toque em <b>Escritório de contabilidade</b> e gere o código (uso único, vale 7 dias).','Mande o código ao escritório.','O escritório abre <b>app.commandah.com.br/?escritorio</b>, cria a conta e usa o código.'],
  dicas:['No mesmo botão você vê os escritórios ligados e remove o acesso a qualquer hora.','A equipe Commandah também pode abrir essa página, só para leitura, para ajudar no suporte.'],
  atualizado:'14/12/2026',
  ver:['escritorio-editar','escritorio-xml'] },

{ id:'escritorio-editar', cat:'escritorio', titulo:'Como o escritório filtra e edita no painel?',
  perfis:['Dono','Contador'],
  intro:'No painel do escritório, a barra de filtros no topo vale para todas as abas. O escritório só edita se o dono ligar a chave. Vendas e caixa continuam sempre só leitura.',
  onde:'[[Tela do PIN › Escritório de contabilidade]] (dono) e [[app.commandah.com.br/?escritorio]] (escritório)',
  passos:['Filtros: escolha o <b>Período</b> (Hoje, Ontem, 7 dias, Mês ou De/Até, de qualquer tamanho; acima de 12 meses avisa que pode demorar), a <b>Forma</b> de pagamento e, para caixas e saídas do caixa, o <b>Caixa</b>.','No <b>Dia a dia</b>, veja <b>Entrou</b> (vendas e fiado recebido) e <b>Saiu</b> (contas pagas e saídas do caixa) por forma de pagamento. Conta paga sem forma aparece como <b>Sem forma</b>. Com um Caixa escolhido, Entrou e Saiu continuam somando todos os caixas; o valor de cada caixa fica em <b>Caixa fechado</b>.','Dono, para liberar a edição: em <b>Escritório de contabilidade</b>, ligue <b>Escritório pode editar</b> no escritório desejado. Ela começa desligada.','Com a chave ligada, o painel mostra o selo <b>Pode editar</b> (senão, <b>Só consulta</b>). O escritório edita contas a pagar: <b>Editar</b>, <b>Nova conta a pagar</b> e <b>Excluir</b> (só das lançadas à mão). Na aba Pagamentos, dá baixa em <b>Contas a pagar em aberto</b>.','Também com a chave ligada: na Conferência, marca os recebimentos como <b>A conferir</b>, <b>Confirmado</b> ou <b>Não recebido</b>; nas Compras, edita fornecedor, emissão e observação.','Para ver o que o escritório mudou, toque em <b>Ver o que o escritório mudou</b>: mostra os últimos 90 dias, com o valor antigo e o novo.'],
  dicas:['Com a chave ligada, as <b>Contas a pagar em aberto</b> seguem o período pelo <b>vencimento</b> (e a Forma, se escolhida). Conta <b>vencida</b> e conta sem vencimento aparecem sempre; a vencida vem marcada em vermelho.','A observação do escritório aparece para o estabelecimento na nota de compra.','Desligou a chave? O painel avisa "O dono desligou a edição para o seu escritório." e volta a só consultar.'],
  atencao:['Não recebido exige observação.','Depois que a compra foi tratada (entrada no estoque, conferida ou paga), o fornecedor não troca mais.','O escritório nunca muda vendas, caixa, estoque, sócios, fiado nem contas a receber.'],
  atualizado:'17/12/2026',
  ver:['escritorio-acesso','escritorio-xml','ver-nota-pdf'] },

{ id:'escritorio-xml', cat:'escritorio', titulo:'Como o escritório baixa os XML das notas?',
  perfis:['Contador'],
  intro:'Na página do escritório, a aba Notas fiscais separa Autorizadas, Canceladas e Rejeitadas. <b>Baixar XML (.zip)</b>, com as datas De e Até, gera a planilha e os XML do período.',
  onde:'[[app.commandah.com.br/?escritorio › Notas fiscais]]' },

/* ---------- 26 TOTEM ---------- */
{ id:'totem', cat:'totem', titulo:'Como usar o totem de autoatendimento?',
  perfis:['Administrador'],
  intro:'O totem deixa o próprio cliente montar o pedido numa tela (tablet ou monitor de toque).',
  onde:'[[Apps › Totem]]',
  passos:['Abra o Totem no aparelho que ficará com o cliente.','Toque em <b>Tela cheia</b>.','O cliente escolhe os produtos e finaliza.'],
  dicas:['Em tela pequena, o título e os botões passam para a linha de baixo. O totem não sugere nomes digitados por clientes anteriores.'] }

];
