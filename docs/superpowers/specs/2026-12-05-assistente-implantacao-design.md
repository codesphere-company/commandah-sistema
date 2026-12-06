# Assistente de implantação — design

05/12/2026. Passo 2 do plano estratégico (Claude Doc Ur9Z2wo8iMcdiQqDFBToFV). O dono escolheu o caminho A.

## Por quê

A implantação hoje é manual: o dono pede o convite ao Claude (`convite_criar` no banco), manda o código ao
cliente e depois configura quase tudo com ele. Para vender 4 a 6 clientes por mês sozinho, o dono precisa:
gerar o convite sem depender de ninguém, e o cliente chegar sozinho até a primeira venda.

## Objetivos

1. O dono gera o convite numa tela, escolhendo o plano (Balcão, Salão, Clube), e copia uma mensagem pronta
   para mandar no WhatsApp.
2. O cliente responde, no primeiro acesso, três blocos curtos, e o sistema já liga o que ele marcou.
3. Os "Primeiros passos" mostram só os passos do plano e das respostas, em ordem, até a primeira venda.

## Não objetivos

- Bloquear tela por plano (o "selo por plano" é o passo seguinte, outro projeto). Aqui o plano só muda as
  perguntas e a lista de passos.
- Cobrança automática da assinatura, página de vendas, mudança para app.commandah.com.br.
- Mudar o Clube Olímpico ou o demo: contas existentes nunca veem o assistente.

## Antiobjetivos

- Gravar padrão por cima de dado real (mesma regra de hoje: só conta sem `settings.atendimento`, sem produto
  e sem venda).
- Qualquer pessoa fora da equipe conseguir gerar convite.
- Travar o cliente: dá para pular os blocos 2 e 3 e responder depois.

## O que o dono decidiu

- Caminho A: o convite leva o plano; o cliente responde a operação.
- Preços fechados: Balcão, Salão, Clube (ver memória modulos-planos). Adicionais: NFC-e no Balcão, WhatsApp,
  TEF por maquininha, caixa extra.

## Desenho

### 1. Painel da equipe: commandah.com.br/painel (decisão do dono, 05/12)

Página própria, fora do sistema dos estabelecimentos (como a Central de Ajuda), com tudo sobre os clientes.
**Só ver** a assinatura nesta versão (dono: "só ver por enquanto"); a cobrança vem com a plataforma de pagamento.

- Entrada: usa a sessão do dono já aberta em commandah.com.br (mesmo navegador, mesmo armazenamento do
  supabase-js). Sem sessão: "Entre no sistema com a sua conta de dono" + link. Acesso só para quem está em
  `equipe_commandah` **e** com a verificação em duas etapas feita (`aal2` no token); senão "Sem acesso".
- Migration: `equipe_commandah (user_id)` com a conta do dono; `clientes_contato (tenant_id, responsavel,
  telefone, obs, atualizado_em)`; RPCs `security definer` que conferem equipe + aal2:
  `sou_equipe()`, `painel_clientes()`, `painel_salvar_contato(...)`, `convite_gerar(p_plano, p_obs)`,
  `convites_recentes()`.
- **Clientes:** lista com nome (settings.clubName ou business_name), plano, situação, vencimento, entrada,
  último uso (última venda), vendas dos últimos 30 dias, passos da implantação feitos/total.
- **Ficha do cliente:** responsável, telefone e observações (editáveis pela equipe), convites usados por ele,
  respostas do assistente e passos feitos.
- **Convites:** plano (3 cartões com preço), nome do cliente, "Gerar convite", código + "Copiar mensagem"
  (link + código + "vale 30 dias"); lista dos recentes (aberto, usado, vencido, cancelado).

### 2. Plano visível para o estabelecimento

- RPC `meu_plano()` (`security definer`): devolve `plano` de `assinaturas` do `current_tenant_id()`.
  `padrao` ou sem linha = sem restrição (contas antigas, clube isento).
- Lido uma vez na abertura; guardado em `state.plano`.

### 3. Assistente no primeiro acesso (amplia "Como você atende?")

Mesma condição de hoje para aparecer (administrador, conta nova). Vira três passos numa só camada, com
"Voltar" e "Continuar":

1. **O negócio** (obrigatório, é a tela de hoje): nome, atendimento (sócios só aparece no plano Clube),
   mesas e quantidade, balcão com ficha, onde prepara.
2. **Como recebe** (pode pular): formas de pagamento que aceita (Dinheiro, Pix, Débito, Crédito marcadas por
   padrão; Vale-refeição opcional; Fiado só no Clube); se usa maquininha integrada (TEF ConnectTEF, sim/não);
   se emite nota fiscal (NFC-e sim/não; no Balcão avisa que é adicional).
3. **Como fala com o cliente** (pode pular): WhatsApp (sim/não), cardápio digital por QR (sim/não),
   cobrança automática do fiado (só Clube).

"Concluir" grava as respostas em `settings.implantacao` (respostas + data) junto com o que já grava hoje,
cria as formas de pagamento marcadas que não existirem e liga só os interruptores que já existem no
sistema para cada recurso. Nada é contratado ou conectado aqui: WhatsApp, TEF e NFC-e viram passos da lista.

### 4. "Primeiros passos" pelo plano e respostas

Lista montada por `passosPrimeirosPassos` com os passos que se aplicam:

| Passo | Quando aparece |
|---|---|
| Dados do estabelecimento | sempre |
| Colaboradores com PIN | sempre |
| Produtos (cadastrar ou importar) | sempre |
| Impressoras | sempre |
| Maquininha TEF | respondeu sim |
| Nota fiscal | respondeu sim |
| Conectar WhatsApp | respondeu sim |
| Cardápio digital (imprimir o QR) | respondeu sim |
| Sócios e cotas (importar planilha) | plano Clube e marcou sócios |
| Primeira venda de teste | sempre, por último |

Cada passo abre a tela certa e tem artigo na Central de Ajuda. Mesma conferência automática de hoje onde
houver dado para conferir; senão, "Já fiz".

## Restrições

- JS puro, sem build; regras sem DOM em `primeiro-acesso-regras.js`, testadas por
  `scripts/test-primeiro-acesso.js` (ampliar os testes).
- Migration e deploy só com o "sim" do dono (autorizado como parte do passo 2, mas avisar antes de aplicar).
- Publicação às 07:00 (robô) ou com "publica agora". NOVIDADES e Central de Ajuda no mesmo PR.
- Visual no padrão do sistema (tokens, roxo).

## Para o construtor decidir

- Chaves exatas dos interruptores de cada recurso (conferir no código; não criar interruptor novo).
- Texto da mensagem do convite.
- Teste em conta nova na bancada local antes de publicar.
