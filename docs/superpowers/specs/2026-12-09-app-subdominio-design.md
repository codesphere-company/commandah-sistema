# Sistema em app.commandah.com.br, com mudança automática dos aparelhos

09/12/2026. Pedido do dono: "mudar o sistema para app.commandah.com.br".

## Por quê

O Commandah vai se cadastrar na Meta (WhatsApp oficial) em nome do próprio CNPJ. A Meta abre o site informado e confere se ele mostra o que a empresa vende e os dados do Cartão CNPJ. Hoje commandah.com.br abre a tela de login do sistema. Decisão do dono (09/12): **o site de vendas fica em commandah.com.br e o sistema vai para app.commandah.com.br.** Documento da Meta: https://claude.ai/artifact/7t6tCWyMzxuipfyweyTsAp

## Metas

- O sistema abre em `https://app.commandah.com.br`, igual ao de hoje.
- Cada aparelho do clube muda sozinho na próxima vez que abrir o endereço antigo, **levando o que guarda no navegador** (escolha do dono: jeito B, "levar os dados sozinho"). Ninguém refaz PIN, caixa do aparelho, TV fixa ou impressora.
- Nenhuma venda se perde: venda na fila sem enviar nunca fica para trás.
- Continuam funcionando no endereço antigo, para sempre: `/publico/*`, `cardapio.html` e `pagar.html` (QR impressos nas mesas e links de Pix já enviados no WhatsApp) e `/ajuda`.
- `commandah.com.br/?escritorio` leva para `app.commandah.com.br/?escritorio`.

## Fora deste trabalho

- O site de vendas em si e as páginas de Privacidade e Termos (trabalho seguinte; o site está parado em `vendas-site/`).
- A integração com a API oficial da Meta.

## O que não pode acontecer

- O aparelho trocar de endereço com venda na fila sem enviar, ou com a cópia de dados pela metade.
- Um aparelho ficar preso num vai e volta entre os dois endereços.
- Abrir qualquer página do sistema dentro de outro site (a proteção contra clickjacking continua; a exceção é só a página receptora e só para commandah.com.br).

## O que o navegador guarda hoje (por endereço)

- **localStorage**, entre outras: sessão do Supabase (`sb-ezfoymdesmarpunmixbs-auth-token`), `commandah:tenant_id`, `commandah:caixaDoAparelho`, `commandah:monitorFixo`, `commandah:fichaModo`, `cantina2:imprimirComandaEm`, `cantina2:kitchenStation`, `cantina2:theme`, `cantina2:tvmode`, último login, novidades vistas, avisos de notas, cobranças de maquininha pendentes (`COB_MAQ_PENDENTES`), dados da venda sem internet (`sem-internet.js`). Leva **todas** as chaves, sem lista fixa, para não esquecer nenhuma que surgir depois.
- **IndexedDB**: `commandah-fila` (loja `pendentes`: vendas ainda não enviadas), `commandah-copias` (loja `copias`: cópia para vender sem internet) e `commandah-vendas` (loja `copias`). Leva as três inteiras.
- sessionStorage não vai (é só da aba). O service worker e o cache dele não vão: o endereço novo instala o seu.

## Abordagens consideradas

1. **Página escondida do endereço novo (escolhida pelo dono).** O endereço antigo abre `app.commandah.com.br/receber.html` num iframe escondido e entrega tudo por `postMessage`. Funciona porque os dois endereços são do mesmo site (commandah.com.br): o navegador não separa o armazenamento do iframe. Confere o que chegou antes de trocar.
2. Guardar no servidor e baixar no endereço novo. Descartada: o navegador não tem identidade do aparelho, então cada aparelho teria que digitar um código, quase igual a refazer à mão.
3. Exportar e importar um arquivo. Descartada: manual, contra a escolha do dono.

## Como funciona

### Peças

- **Cloudflare:** o mesmo Worker (`wrangler.jsonc`) passa a atender também `app.commandah.com.br` (custom domain). Os dois endereços servem os mesmos arquivos.
- **`receber.html`** (novo, na raiz): página mínima, sem o app. Só aceita mensagem de `https://commandah.com.br` e `https://www.commandah.com.br` (confere `event.origin`). Grava o que recebe e responde com o resumo do que gravou.
- **`assets/js/core/mudar-endereco.js`** (novo, carregado cedo no `index.html`): roda só quando o `location.hostname` é `commandah.com.br` ou `www.commandah.com.br`. Faz a mudança e, no fim, `location.replace('https://app.commandah.com.br/' + location.search + location.hash)`.

### Passo a passo no aparelho

1. O aparelho abre commandah.com.br e o app carrega como hoje (login e venda funcionam durante todo o processo).
2. O `mudar-endereco.js` espera o app ficar ocioso: nenhuma janela aberta, nenhum pagamento em andamento. Usa a mesma regra do `podeDerrubarAgora()` da atualização de versão.
3. **Fila primeiro:** se `commandah-fila` tiver venda pendente, tenta enviar (o mesmo envio de hoje) e não muda até a fila zerar. Sem internet, tenta de novo no próximo ciclo.
4. Lê todo o localStorage e as três bases do IndexedDB, chave a chave.
5. Abre o iframe escondido com `receber.html` e manda, com `targetOrigin` exato `https://app.commandah.com.br` (nunca `*`: o pacote tem sessão e dados de clientes), `{ tipo:'commandah-mudanca', versao:1, local:{…}, bases:{ nome:{ loja:[[chave, valor], …] } } }`.
6. O `receber.html` grava. **Chave que já existe no endereço novo não é sobrescrita** (se existe, o aparelho já usou o app.\* depois; decisão do Claude, porque as chaves não têm data). A exceção é a fila de vendas: se a mesma entrada (estabelecimento + chave) já existir no novo, **nada é gravado e o aparelho não muda**; registra o erro e continua no endereço antigo, enviando a própria fila (juntar dois pedaços de diferença arrisca perder venda; ajuste do plano).
7. O `receber.html` responde com a contagem do que recebeu por base e o número de chaves (gravadas + mantidas por já existirem).
8. O antigo confere: a contagem bate com o que mandou? Se bater, grava `commandah:mudouPara=app` no localStorage antigo e troca de endereço. Se não bater, ou se passarem 15 s sem resposta, não troca, registra o erro no console e no registro de erros do front que já existe, e tenta de novo na próxima abertura.
10. No endereço novo, na primeira abertura depois de receber, o app grava no log de ações "Aparelho mudou para app.commandah.com.br" (com o caixa do aparelho ou a TV fixa, se houver). É assim que o dono confere, em Relatórios › Log, quais aparelhos já mudaram.
9. Depois da troca, os dados antigos **ficam** no endereço antigo (não apaga). Eles servem de cópia de segurança. A limpeza fica para depois do teste no clube.

### Sessão de login

A sessão do Supabase vai junto (mesmo projeto). O token de renovação gira a cada uso: se o endereço antigo renovar depois de entregar a sessão, a cópia do novo pode ser recusada. Por isso:

- o `mudar-endereco.js` roda **antes** do `boot.js` criar o cliente do Supabase quando `commandah:mudouPara=app` já está gravado (vai direto, sem abrir sessão no antigo);
- na primeira mudança, a troca de endereço acontece logo depois da confirmação, sem esperar nada;
- se a sessão chegar recusada no novo, o aparelho pede o PIN uma vez, como hoje quando a sessão vence. As outras configurações já estão lá.

### Contra o vai e volta

- `receber.html` e o app em app.\* nunca mandam de volta para commandah.com.br.
- Com `commandah:mudouPara=app` gravado, o endereço antigo vai direto para o novo sem copiar de novo. Se nesse meio-tempo surgir uma venda pendente na fila antiga, copia antes de ir.
- Chave de emergência (decisão do Claude): `commandah.com.br/?ficar` não muda nada, para socorro no dia da virada.

### Proteções de página

- `_headers` hoje manda `X-Frame-Options: DENY` e `frame-ancestors 'none'` para tudo. Exceção só para `/receber.html`: `Content-Security-Policy: frame-ancestors https://commandah.com.br https://www.commandah.com.br` e sem `X-Frame-Options`.
- A meta CSP do `index.html` ganha `frame-src https://app.commandah.com.br` (mudança na CSP: pedir ok ao dono, regra do CLAUDE.md).
- O `receber.html` não carrega nenhum script de fora, só o próprio código inline com hash na CSP.

### O que muda junto (endereço novo vira o oficial)

| Onde | Mudança | Precisa do "sim" |
| --- | --- | --- |
| `wrangler.jsonc` | rota `app.commandah.com.br` (custom domain) | não (vai no merge) |
| `supabase/functions/_shared/cors.ts` | `SITES_OFICIAIS` ganha `https://app.commandah.com.br` (as antigas ficam) | sim, deploy de todas as funções |
| `supabase/functions/cobranca/servico.ts` | link de pagamento continua em commandah.com.br (`/pagar.html` fica no antigo); sem mudança | — |
| `supabase/functions/mensalidade/index.ts` | volta do pagamento para `https://app.commandah.com.br/` | sim, deploy |
| Painel do Supabase › Auth | Site URL e Redirect URLs com app.\* | dono ou Claude com "sim" |
| Turnstile (Cloudflare) | hostname app.commandah.com.br no widget | dono no painel |
| `publicar-cloudflare.yml` | conferir no ar também em app.\* | não |
| Textos: `escritorio*.js`, `painel/painel.js`, `planos.js`, `novidades.js`, Ajuda | "abra app.commandah.com.br" | não |
| Grafana, Caddyfile, coletor | sondas também em app.\* | não |
| Agente de impressão | nada (fala com o Supabase, não com o site) | — |

### Ordem de publicação

1. **Etapa 1, nada muda para o clube:** rota app.\* no Worker, CORS com app.\*, Turnstile e Auth. Testar login, venda, TEF, impressão e WhatsApp em app.\* num aparelho de teste.
2. **Etapa 2, mudança ligada:** `receber.html`, `mudar-endereco.js`, `_headers` e CSP. Cada aparelho do clube muda sozinho ao abrir. Publicar às 07:00 (regra do dono), com o painel de erros aberto.
3. **Etapa 3, depois do site de vendas:** só quando o log mostrar que todos os aparelhos do clube mudaram. A raiz de commandah.com.br passa a servir o site de vendas. O site de vendas carrega uma versão leve da mudança por pelo menos 30 dias, para o aparelho que demorar: sem o app, ela não consegue enviar a fila, então copia a fila como está e o app.\* envia. Antes de ligar essa versão, quem constrói confere que o envio da fila não duplica venda (o servidor junta pelo id da venda e do movimento).

## Testes

- Bancada (`../auditoria-2026-11-03`): dois endereços locais do mesmo site (por exemplo `commandah.localhost` e `app.commandah.localhost`, ou duas portas com nomes no arquivo hosts) para testar o iframe de verdade. Casos:
  - mudança completa, com cada chave e base conferida;
  - fila com venda pendente (sem internet não muda; com internet envia e depois muda);
  - resposta errada ou ausente (não muda);
  - app.\* já usado antes (não apaga nada mais novo);
  - `?ficar`;
  - `?escritorio` e `/publico/` continuam onde estão;
  - mensagem de outra origem recusada pelo `receber.html`.
- No clube, depois da etapa 2: conferir cada aparelho (caixa do aparelho, TV fixa, impressora, PIN lembrado).

## Fica para quem construir

- Nomes de funções e a forma exata do pacote, mantendo `versao` para mudanças futuras.
- Como ler o IndexedDB em blocos se a cópia for grande (hoje cabe numa mensagem; `postMessage` aceita objetos estruturados).
- Texto do aviso curto ("Atualizando o endereço do sistema…") enquanto troca, no padrão visual do Commandah.
