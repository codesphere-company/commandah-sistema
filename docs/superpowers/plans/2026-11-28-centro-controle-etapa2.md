# Centro de controle — Etapa 2 (tela)

**Spec:** `docs/superpowers/specs/2026-11-27-centro-de-controle-design.md`, seção 5. **Maquete:** https://claude.ai/artifact/D4CHMFNFerXTJyXo1pP8ZQ

**Objetivo:** o operador da plataforma vê todos os clientes numa tela (cartão verde/amarelo/vermelho/cinza), os incidentes abertos, os aparelhos e os números de hoje. Crítico novo toca som e fica numa faixa no topo até "Ciente".

## Decisões (calls do Claude, 28/11)
- **Entrada antes do PIN.** O PIN troca a sessão do Supabase pela do colaborador (`staff-auth` + `setSession`) e nenhum colaborador usa a conta dona, então `eh_operador_plataforma()` só vale com a sessão da conta dona. O painel abre na tela de entrada: `commandah.com.br/?controle` (link do WhatsApp) abre direto; sem o parâmetro, aparece o botão "Centro de controle" embaixo da lista de colaboradores. Por isso não há item no menu lateral (lá a sessão já é do colaborador).
- **Operador só com a sessão completa:** `eh_operador_plataforma()` passa a exigir `dono_sessao_ok()` (código das duas etapas quando ligado).
- Uma RPC só, `controle_resumo()`, a cada 15 s e só com a aba visível. Os números já vêm somados, até 50 aparelhos por cliente (~1,6 KB com 2 clientes).
- Vendas de hoje = `status = 'closed'`, não cancelada, sem `deleted_at`, `closedAt` desde 00:00 de São Paulo. Total com texto estranho conta 0 (não derruba a leitura).
- Situação do cartão: crítico > atenção > "Tudo certo" (funcionando) > "Sem movimento" (caixa aberto, sem venda há 1 h) > "Fechado".
- Som: dois toques a cada leitura enquanto houver crítico não ciente. "Ciente" fica guardado no aparelho (`commandah:controleCientes`), some quando o incidente fecha, e não para o WhatsApp. Aberto sem clique (link), o botão vira "Tocar para liberar o som".
- Aparelho com sinal = visto há menos de 3 min e não saiu para o PIN (o mesmo limite das regras). O chip marca "versão antiga" quando o `?v=` do aparelho é diferente do da tela.
- Faixa amarela quando há aviso de WhatsApp preso há mais de 3 min (instância desconectada), com o último erro.

## Arquivos
- `supabase/migrations/20261130000000_controle_tela.sql`: `controle_resumo()` e `eh_operador_plataforma()` com `dono_sessao_ok()`.
- `assets/js/sistema/controle.js` (novo): a tela. `index.html`: a tag depois de `core/dono-mfa.js`. `core/login.js`: `renderLogin` chama `controleNaEntrada()`.
- `assets/css/ajustes.css`: bloco `.controle-app`/`.ctl-*`.

## Bancada
- `db/t-controle-tela.js` 14/14; `db/t-controle.js` 32/32.
- `e2e/t104-controle-tela.js` 25/25; t102 13/13, t82 19/19, t29 32/32.

## Fica para a etapa 3
Vendas por hora, mais vendidos, detalhe do cliente (`controle_cliente`). "Ver cliente" hoje só leva ao cartão.

## Publicação (só com o "sim" do dono)
1. Aplicar a migration `20261130000000` e rodar `migration repair`.
2. Fazer o merge do front.
3. Abrir `commandah.com.br/?controle` com a conta dona (e-mail, senha e código).
