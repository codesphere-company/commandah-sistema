# Centro de controle — saúde do sistema e Grafana (30/11/2026)

Continuação de `2026-11-27-centro-de-controle-design.md` e `2026-11-28-centro-controle-etapa4-design.md`.

## Por quê
Palavras do dono (30/11): "lá eu quero usos de servidores, problemas relacionados a lentidão no sistema, impressão,
comandas que não foram lançadas. Não preciso do número total de vendas. Preciso poder ver em tempo real os recursos
usados dos lugares que usamos: Supabase, Evolution, Cloudflare."

O Centro de controle passa a ser só da **saúde do sistema**: saber antes do cliente ligar que algo travou. Vendas
saem.

"Comanda que não foi lançada" = **o garçom mandou e não chegou ao servidor** (definição do dono).

## Decisões do dono (30/11)
- Recursos em tempo real podem ficar **fora do Commandah**.
- **Dividir:** servidores no **Grafana Cloud**; problemas dos clientes (comanda, impressão, lentidão) continuam no
  painel do Commandah, que já manda WhatsApp e toca som. Botão de uma tela para a outra. Ninguém de fora lê o banco de
  produção.

## Achado que motivou a parte 1
`sendItemsToKitchen` (`assets/js/operacao/cozinha.js`) mostra "Não foi possível enviar o pedido agora. Tente de novo."
quando o `insert` em `orders` falha, e nada fica anotado. O alerta atual `venda_nao_subiu` só vê a comanda parada no
aparelho (diferença local × servidor em `sales`) e tem nome de "venda". O pedido recusado é invisível.

## Metas

### Parte 1 — painel do Commandah (código + migration)
1. **Tirar vendas:** número de vendas/faturamento do topo e dos cartões, comparação com a semana passada, "Vendas por
   hora" e "Mais vendidos" do detalhe. Tirar também do SQL (`controle_resumo`, `controle_cliente`) para não trafegar
   à toa.
2. **Comanda não chegou ao servidor:**
   - O aparelho anota cada envio recusado em `sendItemsToKitchen` (hora, mesa/local, quem, nº de itens, mensagem
     curta do erro, `batchId`) numa lista local (localStorage, no máximo 20), e manda no sinal (`aparelho_sinal`).
   - Quando um envio posterior do mesmo `batchId` passa, aquela anotação sai da lista (o garçom tentou de novo e deu
     certo). Sem `batchId` igual, a anotação sai depois de 30 min com envio bem-sucedido do mesmo aparelho.
   - Incidente novo `comanda_nao_chegou`, **crítico** (WhatsApp + som), texto "comanda da mesa X não chegou ao servidor
     (garçom Fulano, aparelho Y)".
   - `venda_nao_subiu` passa a se chamar na tela "comanda/venda parada no aparelho" (mesmo critério de hoje).
3. **Lentidão:**
   - O aparelho mede o tempo de resposta das chamadas ao Supabase (embrulho no fetch do cliente Supabase) e manda no
     sinal: média e pior caso do último minuto, e quantas passaram de 5 s.
   - Incidente `sistema_lento`: **atenção** (só painel, faixa amarela) quando a média passa de 2 s ou há 3+ chamadas
     acima de 5 s em 3 sinais seguidos; vira **crítico** (WhatsApp) se durar 10 min. Se vários clientes ficarem
     lentos ao mesmo tempo, o painel mostra uma faixa "lentidão geral — provável servidor" no topo.
   - No detalhe do cliente: tempo de resposta por aparelho (média/pior) ao lado do chip do aparelho.
4. **Impressão:** fica como está (ficha não enviada, impressora parada, agente sem sinal). Ganha destaque no cartão:
   ordem dos blocos no cartão = comandas, impressão, lentidão, aparelhos.
5. **Servidores no painel:** o bloco atual (cartões Supabase/VPS) vira um botão "Servidores (Grafana)" que abre o
   painel do Grafana em outra aba. A faixa amarela de servidor no Commandah sai (o Grafana alerta).

### Parte 2 — Grafana Cloud (configuração, fora do site)
6. Conta Grafana Cloud grátis (3 usuários, 14 dias de histórico) criada pelo dono; o Claude configura com os tokens.
7. **Um agente Grafana Alloy na VPS** coleta tudo e manda para o Grafana Cloud:
   - **VPS/Evolution:** CPU, memória, disco, rede, contêineres (evolution, caddy, postgres, redis) no ar/parados.
   - **Evolution:** instâncias conectadas/desconectadas (pelas métricas da própria Evolution se a versão expõe;
     senão, checagem HTTP do estado das instâncias a cada minuto).
   - **Supabase:** raspagem do endereço de métricas do projeto
     (`https://<ref>.supabase.co/customer/v1/privileged/metrics`) a cada minuto: CPU, memória, disco, IO, conexões.
   - **Cloudflare:** exportador do Alloy com uma chave **só de leitura** (Analytics Read) da conta: requisições, banda,
     erros 4xx/5xx do commandah.com.br.
8. Um painel (dashboard) "Commandah — servidores" com as três partes e os limites do plano (8 GB banco, etc.).
9. **Alertas do Grafana por e-mail** ao dono: VPS sem dados há 5 min, disco da VPS > 85%, contêiner parado, instância
   do WhatsApp desconectada há 10 min, CPU do Supabase > 80% por 10 min, conexões > 80% do máximo, erros 5xx da
   Cloudflare acima do normal.
10. Desligar o coletor antigo (cron em `/opt/commandah-coletor`) depois que o Alloy estiver mandando. As tabelas
    `plataforma_vps`/`plataforma_uso_diario` e a função `vps_sinal` ficam até uma limpeza futura.

## Não-metas
- Egress do Supabase (continua só no site do Supabase).
- Custos/faturas (etapa 5, separada).
- Reiniciar ou corrigir qualquer coisa sozinho.
- Grafana lendo o banco de produção.

## Anti-metas
- Chave de serviço do Supabase ou chave da Cloudflare no Grafana Cloud ou no repositório: ficam **só na VPS**, num
  arquivo do root (chmod 600). Para o Grafana Cloud sai só o token de escrita de métricas.
- Cliente ver números da plataforma.
- O agente pesar na VPS (1 CPU, 4 GB): Alloy com no máximo ~150 MB e raspagem de 60 s.
- Alerta falso de lentidão por uma chamada isolada (precisa de 3 sinais seguidos).
- O garçom ver mensagem nova ou diferente: a anotação é silenciosa.

## Restrições
- Mesmo padrão das etapas 1–4: funções `security definer set search_path to ''`, revoke de public/anon, leitura só pelo
  operador. Migration, merge, deploy e mexer na VPS só com o "sim" do dono.
- JS puro, sem build. Sinal continua de 60 s.
- Limites do sinal validados no banco (no máximo 20 comandas recusadas por sinal, textos curtos, tempos 0–120 s).
- Execução direta na sessão + uma revisão final (pedido do dono de economizar tokens).

## Abordagens consideradas
- **A. Tudo dentro do Commandah, leitura ao vivo por Edge Function** — descartada: o dono aceitou ferramenta de fora e
  o Grafana já tem as integrações prontas.
- **B. Coleta no banco a cada minuto** — descartada: grava ~1.440 linhas/dia sem ninguém olhando.
- **C. Grafana Cloud** — escolhida, **dividida**: só servidores. "Tudo no Grafana" descartado porque exigiria usuário
  de leitura do banco de produção exposto ao Grafana e refazer os alertas de WhatsApp.

## Chamadas do Claude (o dono pode corrigir)
- Supabase e Cloudflare raspados **pela VPS** (não direto pelo Grafana Cloud) para as chaves não saírem da nossa
  máquina. Efeito: se a VPS cair, os gráficos do Supabase/Cloudflare param também — e o alerta "VPS sem dados" dispara.
- Alertas de servidor por **e-mail**, não WhatsApp (o WhatsApp sai da própria VPS que pode estar fora).
- Limites da lentidão: média 2 s, chamada lenta = 5 s, 3 sinais seguidos, crítico após 10 min.
- Ordem: parte 1 primeiro (código, testável na bancada), depois parte 2 (precisa da conta do dono).

## Deixado ao construtor
- Onde embrulhar o fetch para medir (opção `global.fetch` do `createClient`), ignorando o próprio `aparelho_sinal` e o
  Realtime.
- Formato da lista de comandas recusadas e textos exatos, no padrão das telas do painel.
- Versão do Alloy e se a Evolution instalada expõe `/metrics`.
- Testes: bancada `db/t-controle-*` e e2e `t104`–`t106` ajustados (vendas saem), novos para comanda recusada e
  lentidão.
