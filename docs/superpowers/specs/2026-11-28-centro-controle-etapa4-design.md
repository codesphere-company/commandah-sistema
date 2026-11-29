# Centro de controle — Etapa 4: uso dos servidores (28/11/2026)

Continuação de `2026-11-27-centro-de-controle-design.md` (etapa 4, "desenhar à parte").

## Por quê
O dono quer ver no Centro de controle quanto dos planos pagos já está sendo usado, para decidir a tempo se precisa subir
de plano. Em 25/11 o egress do Supabase estourou sem ninguém perceber até o e-mail do Supabase (190% do grátis), e
o dono assinou o Pro às pressas. Com mais clientes, o uso cresce por aparelho.

Sucesso: abrir o painel e saber em 5 segundos se algum recurso está perto do limite e se a VPS do WhatsApp está bem.

## Decisões do dono (28/11)
- **Egress fica fora da medição** (opção B): a API do Supabase não informa egress. O painel mostra um link direto para
  a página de uso da organização no Supabase, e o Supabase já avisa por e-mail perto do limite. Nada de chave de acesso
  da conta Supabase guardada em segredo.
- **Caminho 1:** tudo pelo banco. O Supabase é lido por SQL. A VPS manda o próprio uso por um script agendado que chama
  uma função do banco protegida por segredo. Uma foto por dia guarda o histórico. Descartados: Edge Function própria
  (peça a mais sem ganho) e ferramenta pronta na VPS (fora do painel e pesada para 1 CPU).
- Problema na VPS aparece **só no painel** (faixa amarela), sem WhatsApp: o WhatsApp sai da própria VPS.

## Metas
1. Bloco **Servidores** na tela principal do Centro de controle, abaixo dos clientes: uma barra por recurso (usado / limite
   do plano, verde < 70%, amarelo 70–90%, vermelho > 90%).
2. **Supabase (plano Pro):**
   - banco (`pg_database_size`) / 8 GB;
   - arquivos (soma de `storage.objects`) / 100 GB;
   - usuários ativos no mês (MAU, aproximado: `auth.users.last_sign_in_at` desde o dia 1) / 100.000;
   - conexões abertas (`pg_stat_activity`) / `max_connections`;
   - egress: só o link "Ver egress no Supabase" para `https://supabase.com/dashboard/org/_/usage`.
3. **VPS do WhatsApp (Hostinger KVM 1: 1 CPU, 4 GB, 48 GB):** CPU (média de 5 min), memória (usada sem o cache),
   disco, os 4 serviços (evolution, caddy, postgres, redis) no ar ou parados, e há quanto tempo veio o último sinal.
4. Histórico de 30 dias: uma foto por dia do Supabase e da VPS. O painel mostra o crescimento ("banco +12 MB em 7 dias").
5. Faixa amarela no painel quando: a VPS está sem sinal há mais de 15 min, o disco da VPS passou de 85%, algum dos 4
   serviços está parado, ou algum recurso do Supabase passou de 90%.

## Não-metas
- Medir egress, chamadas de Edge Function, gasto ou fatura (sem API; fica no site do Supabase).
- Reiniciar serviço ou corrigir qualquer coisa sozinho.
- Monitorar outros servidores (Cloudflare, Brasil NFe): fica para a etapa 5 (custos) se fizer sentido.

## Anti-metas
- Cliente (dono, admin, colaborador de qualquer estabelecimento) ver os números da plataforma.
- Segredo da VPS no repositório: fica no vault (`vps_segredo`) e num arquivo só do root na VPS.
- O coletor pesar na VPS (1 CPU): no máximo um `curl` a cada 5 min.
- Alerta falso: um sinal atrasado de 5 min não é problema; só 15 min.

## Restrições
- Mesmo padrão das etapas 1–3: funções `security definer set search_path to ''`, revoke de public/anon, leitura só pelo
  operador (`eh_operador_plataforma`). Migration, merge e mexer na VPS só com o "sim" do dono.
- Front em JS puro, sem build. Leitura junto com o `controle_resumo` (a cada 15 s), mas o custo do SQL de tamanho é
  pequeno; fotos diárias por pg_cron.
- Limites do plano ficam numa tabela (`plataforma_limites`), não no código, para trocar ao mudar de plano.

## Como funciona
### Banco
- `plataforma_limites (recurso text pk, limite numeric, unidade text)`: `banco` 8 GB, `arquivos` 100 GB, `mau` 100000,
  preenchidos na migration. Conexões usa `max_connections` do próprio banco.
- `plataforma_vps (id smallint pk = 1, cpu numeric, mem_usada_mb, mem_total_mb, disco_usado_gb, disco_total_gb,
  servicos jsonb, visto_em)`: o último sinal (um registro só).
- `plataforma_uso_diario (dia date, recurso text, valor numeric, pk(dia, recurso))`: foto diária (Supabase e VPS),
  apagada depois de 90 dias.
- `vps_sinal(p_segredo text, p jsonb)`: chamada pelo coletor com a chave anon. Confere o segredo com o vault
  (`vps_segredo`); errado = erro sem detalhe. Valida e limita os números (0–100%, tamanhos positivos), no máximo 10
  serviços com nome curto.
- `controle_servidores()`: só operador. Devolve os números do Supabase, o último sinal da VPS, os limites e o crescimento
  em 7 e 30 dias a partir de `plataforma_uso_diario`.
- pg_cron diário `plataforma-uso-diario` (07:50) grava a foto do dia; `controle_limpar` apaga fotos com mais de 90 dias.

### VPS
- `/opt/commandah-coletor/coletor.sh` (bash + curl), agendado no cron do root a cada 5 min: lê `/proc/loadavg`, `free`,
  `df /`, `docker ps` e manda para `vps_sinal`. URL, chave anon e segredo em `/opt/commandah-coletor/.env` (chmod 600).
  O script fica versionado em `infra/coletor/`, com instruções no README.

### Tela
- Bloco "Servidores" na lista do Centro de controle: dois cartões (Supabase e VPS do WhatsApp) com as barras, o
  crescimento e o link do egress. Faixa amarela quando há problema (meta 5).

## Deixado ao construtor
- Formato exato das barras e textos, desde que no padrão das telas do painel.
- CPU: load average de 5 min ÷ número de CPUs, em %.
- Se `storage.objects` não existir (banco local da bancada), arquivos = 0.
