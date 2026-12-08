# Cadastro sozinho com teste grátis — desenho (07/12/2026)

## Por quê
Hoje um estabelecimento novo só entra com código de convite gerado pelo dono (#272). Para vender para
todo o mercado (do carrinho de rua ao clube), o interessado precisa entrar no site, criar a conta e usar
sozinho, sem falar com ninguém, e pagar pela tela Minha Assinatura quando decidir. É o passo seguinte ao
isolamento entre estabelecimentos (#571) na ordem definida pelo dono.

## Decidido pelo dono (07/12)
- Teste de **14 dias**, com tudo liberado (situação `teste` já libera tudo, #549).
- Acabou sem pagar: **só consulta** — vê e exporta os dados, Minha Assinatura funciona; não vende,
  não lança, não altera nada.
- Trava pelo **caminho C**: tela + servidor só no que custa dinheiro ou dá vantagem.

## Objetivos
- Interessado cria conta e estabelecimento sozinho, cai no assistente de implantação (05/12).
- Teste vence sozinho no 15º dia e vira só consulta; pagar a mensalidade reabre na hora.
- Avisos do fim do teste.

## Fora (não-objetivos)
- Mudar preços/planos, página de vendas nova, app.commandah.com.br, Asaas.
- Trava em todas as 49 tabelas (caminho B, descartado).

## Anti-objetivos
- Qualquer risco à venda do clube: `isento` nunca passa pela trava nova.
- Robôs criando estabelecimentos em massa.
- Teste vencido conseguir emitir NFC-e, mandar WhatsApp, cobrar na maquininha ou receber pedido do cardápio.

## Caminhos considerados
- **A** trava só na tela: pequeno, mas burlável gravando direto no banco.
- **B** tela + todas as tabelas: à prova de burla, mexe na RLS de 49 tabelas, risco ao clube.
- **C (escolhido)** tela + servidor no que custa/importa: NFC-e, WhatsApp, maquininha, cardápio público
  e gravação de `app_data` e vendas. Usa `plano_libera` com situação nova `teste_vencido`.

## Como funciona
1. **Cadastro sem convite** — função `cadastro` aceita pedido sem `codigo` quando vem com token do
   Turnstile válido (conferido no servidor com o secret; a API de admin pula o captcha do Auth).
   Convite continua valendo (fundador/implantação feita por nós). Cria assinatura `teste` com
   `teste_ate = hoje + 14 dias` (Brasília). Limite por IP (ex.: 3 cadastros/dia) numa tabela simples.
2. **Banco** — coluna `assinaturas.teste_ate date`; situação nova `teste_vencido` no check.
   Rotina das 07:10 (`mensalidades_rotina`) passa `teste` com `teste_ate < hoje` para `teste_vencido`
   (clube e convites antigos sem `teste_ate` ficam como estão). `mensalidade_paga` trata
   `teste_vencido` como `teste` (vira `ativa`). Tela Minha Assinatura gera a 1ª mensalidade a partir do teste.
3. **Servidor** — `plano_libera` devolve falso para tudo em `teste_vencido`; nova
   `tenant_pode_gravar(tenant)` usada nas políticas de gravação de `app_data` e das tabelas de venda
   (lista exata a cargo do construtor, conferida no teste de isolamento do CI). `nfce`, `cobranca`,
   `whatsapp`, `cardapio` recusam (402).
4. **Tela** — `teste_vencido`: faixa fixa "Seu teste grátis acabou — escolha um plano para continuar"
   com botão para Minha Assinatura; menu só com Relatórios, exportações e Minha Assinatura; botões de
   gravar escondidos. Durante o teste: selo "Teste grátis: faltam N dias"; aviso mais forte nos dias 10 e 13
   (também por e-mail se já houver envio pronto; senão só na tela).
5. **Painel da plataforma** — mostra `teste_ate` e permite estender o teste (`painel_salvar_assinatura`).
6. **Ajuda** — artigo novo em `ajuda/artigos.js` (teste grátis e o que acontece no fim); entrada em NOVIDADES.

## Chamadas do Claude (dono pode mudar)
- 14 dias contados do dia do cadastro; vence às 07:10 do 15º dia.
- Confirmação de e-mail: não exigida no teste (Turnstile + limite por IP bastam por agora).
- Telas novas (cadastro sem convite, faixa de teste vencido): 4 maquetes antes de codar.

## Testes
Bancada: cadastro sem convite (com/sem Turnstile, limite por IP), rotina vencendo o teste, `plano_libera`
e gravação recusada em `teste_vencido`, pagamento reabrindo, clube `isento` intocado. CI de isolamento verde.
