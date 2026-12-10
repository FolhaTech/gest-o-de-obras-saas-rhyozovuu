# Backend em PostgreSQL (Azure)

O app deixou de depender do Supabase hospedado. O front continua usando o `supabase-js`, mas
ele fala com a **própria aplicação**, que expõe o mesmo protocolo (PostgREST / GoTrue / Storage)
sobre um banco PostgreSQL no Azure:

```
navegador ──supabase-js──▶ /rest/v1 /auth/v1 /storage/v1 /functions/v1
                              │  (vercel.json reescreve para api/gateway.ts)
                              ▼
                        server/*.ts ──pg──▶ Azure PostgreSQL (banco gestao_obras)
```

* `server/rest.ts` – subconjunto do PostgREST (select com embeds, filtros, order, count, insert/upsert/update/delete).
  Cada requisição roda numa transação com `SET LOCAL ROLE obras_anon|obras_authenticated` e as claims do JWT,
  então as **políticas RLS** de `02_schema.sql` continuam sendo a barreira de acesso.
* `server/auth.ts` – login, cadastro, refresh, `getUser`, troca de senha. Senhas em bcrypt, JWT HS256.
* `server/storage.ts` – arquivos no próprio Postgres (`storage.objects.data`), com upload em pedaços para > 4 MB.
* `server/functions.ts` – `generate-composition` e `parse-receipt` (usam `OPENAI_API_KEY` se existir) e `analyze-schedule`
  (prioridades do Cronograma com o Gemini, `server/schedule-ai.ts`; sem `GEMINI_API_KEY`, ou se a IA falhar, devolve a
  análise por regras de `server/schedule-analysis.ts`, com aviso).

## Variáveis de ambiente (nunca vão para o git)

| Variável | Onde | Para quê |
| --- | --- | --- |
| `DATABASE_URL` | Vercel + `.env.local` | `postgres://usuario:senha@host:5432/gestao_obras` (senha com `%`-encoding) |
| `JWT_SECRET` | Vercel + `.env.local` | 32+ caracteres aleatórios; assina os tokens de login |
| `OPENAI_API_KEY` | Vercel (opcional) | IA de composição e leitura de nota fiscal |
| `GEMINI_API_KEY` | Vercel + `.env.local` (opcional) | IA do Cronograma (Prioridades com IA). Sem ela, vale a análise por regras |
| `GEMINI_MODEL` | Vercel (opcional) | Modelo do Gemini; padrão `gemini-3.5-flash`, com `gemini-3.6-flash` e `gemini-3.5-flash-lite` de reserva (o Google aposenta modelos; a cota é por modelo) |
| `ALLOW_SIGNUP` | Vercel (opcional) | O cadastro aberto vem **fechado**; `true` o abre (não recomendado). Quem cria usuários é o administrador (Configurações → Usuários → Novo usuário) |
| `VITE_SUPABASE_ANON_KEY` | `.env` (público) | gerada por `node server/gen-anon-key.mjs` |

## Preparar um banco novo

```bash
psql "$ADMIN_URL/postgres" -f db/azure/00_roles.sql      # uma vez por servidor
psql "$ADMIN_URL/postgres" -c "CREATE DATABASE gestao_obras"
psql "$ADMIN_URL/gestao_obras" -f db/azure/01_shim.sql   # schemas auth e storage
psql "$ADMIN_URL/gestao_obras" -f db/azure/02_schema.sql # tabelas, triggers, RLS (gerado de supabase_schema.sql)
psql "$ADMIN_URL/gestao_obras" -f db/azure/03_grants.sql
psql "$ADMIN_URL/gestao_obras" -f db/azure/04_planner_progress.sql  # só em bancos criados antes da coluna de progresso
psql "$ADMIN_URL/gestao_obras" -f db/azure/05_cronograma_planner_sync.sql  # Cronograma <-> Planner (gatilhos); teste: node db/azure/test-cronograma-sync.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/06_work_rented_materials.sql  # materiais locados por obra
psql "$ADMIN_URL/gestao_obras" -f db/azure/07_planner_status_delayed.sql  # status Em Atraso nas tarefas
psql "$ADMIN_URL/gestao_obras" -f db/azure/08_permissoes_prestador.sql  # permissões do Prestador; teste: node db/azure/test-permissoes.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/09_planner_so_vinculados.sql  # só Admin vê todos os cards do Planner
psql "$ADMIN_URL/gestao_obras" -f db/azure/10_responsavel_usuario.sql  # Pessoa Responsável = usuário do sistema (substituída pela 13)
psql "$ADMIN_URL/gestao_obras" -f db/azure/11_perdas_metas_financeiro.sql  # perdas de materiais, metas/premiação e financeiro fechado ao Prestador; teste: node db/azure/test-perdas-metas.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/12_materiais_alocados_valores.sql  # materiais alocados com valores (R$), valores fechados ao Prestador; teste: node db/azure/test-materiais-valores.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/13_responsavel_equipe.sql  # Pessoa Responsável = membro da Equipe; usuário vinculado ao membro vê só os cards dele; testes: test-permissoes.mjs, test-cronograma-sync.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/14_rls_por_papel.sql  # permissões por papel: sem acesso anônimo, mínimo privilégio, Gestor como Admin sem valores (R$); teste: node db/azure/test-papeis.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/15_prestadores_responsavel.sql  # Prestadores (Equipes) também são opção de Pessoa Responsável (linha espelho em team_members); teste: node db/azure/test-prestadores-responsavel.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/16_equipamentos.sql  # Equipamentos (Materiais): compra, manutenções e alertas; teste: node db/azure/test-equipamentos.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/17_equipamentos_quantidade.sql  # quantidade de unidades por equipamento
psql "$ADMIN_URL/gestao_obras" -f db/azure/18_veiculos.sql  # Veículos: cadastro, manutenções e notas de combustível (só Admin e Gestor); teste: node db/azure/test-veiculos.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/19_planner_historico_progresso.sql  # histórico do progresso de cada card do Planner (quando mudou, quem mudou, dias até 100%); teste: node db/azure/test-planner-historico.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/20_excluir_material.sql  # excluir material usado em composição de obra (o retrato sai junto); com consumo registrado continua protegido; teste: node db/azure/test-excluir-material.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/21_manutencao_casas.sql  # Manutenção das casas: check-in/check-out (hora do servidor), materiais usados com baixa no estoque; teste: node db/azure/test-manutencao-casas.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/22_faturamento.sql  # papel Financeiro, Faturamento > Compras (solicitações) e Pagamento (Equipe); teste: node db/azure/test-faturamento.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/23_compras_so_financeiro.sql  # Compras: só o Financeiro atende (o Admin acompanha); quem pediu vê "pendente pelo financeiro"; teste: node db/azure/test-faturamento.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/24_compras_fluxo_cotacao.sql  # Compras em etapas: cotações (mín. 3 fornecedores) -> aprovação do admin -> compra -> pagamento antecipado/após a entrega -> recebimento; tabela purchase_quotes; teste: node db/azure/test-faturamento.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/25_compras_nota_fiscal_arquivo.sql  # Compras: foto/PDF da nota fiscal em bucket PRIVADO "purchase-invoices" (Admin e Financeiro leem, só o Financeiro envia; PDF/imagem até 15 MB); colunas invoice_file_*; excluir a solicitação apaga os arquivos; teste: node db/azure/test-faturamento.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/26_pagamento_semanal_equipe.sql  # Pagamento (Equipe): a presença (sábado a sexta) vira pagamento pendente por pessoa e semana, pago na sexta; complemento se a presença mudar depois de paga; teste: node db/azure/test-pagamento-semanal.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/27_financeiro_consulta.sql  # Financeiro consulta (só leitura, com valores) Dashboard, Obras, Despesas, Equipes, Materiais e Relatórios; segue sem escrever fora do Faturamento; teste: node db/azure/test-financeiro-consulta.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/28_compras_imagem_item.sql  # Compras: imagem do item no pedido e imagem em cada cotação (bucket PRIVADO "purchase-images": quem vê o pedido vê a do item; só Admin e Financeiro veem a da cotação); teste: node db/azure/test-compras-imagem.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/29_cronograma_ia_observacoes.sql  # Cronograma com IA: observações do responsável (motivo de não seguir uma sugestão; a IA se adapta); só Admin e Gestor; teste: node db/azure/test-cronograma-ia.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/30_compras_entrega_e_recebimento.sql  # Compras: data de entrega obrigatória na compra; recebimento/encerramento feito por quem SOLICITOU (o financeiro libera o pagamento depois, se for após a entrega); teste: node db/azure/test-faturamento.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/31_equipe_conferencia_sexta.sql  # Equipe: conferência de toda sexta: o admin aprova a semana (team_week_approvals) e só então o financeiro paga; presença/extra/diária alterados derrubam a aprovação; teste: node db/azure/test-pagamento-semanal.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/32_pagamento_prestadores.sql  # Financeiro: pagamento de prestadores de serviços externos por solicitação (o admin abre com Nome, PIX, Tratativa, NF, Casa, Valor e Vencimento; o financeiro paga); tabela provider_payments; teste: node db/azure/test-prestadores-pagamento.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/33_compras_etapa6_admin.sql  # Compras: a etapa 6 (recebimento / encerramento) é do ADMIN que abriu a solicitação (se quem abriu não é admin, qualquer admin e quem pediu); o financeiro não recebe, só libera o pagamento; teste: node db/azure/test-faturamento.mjs
psql "$ADMIN_URL/gestao_obras" -f db/azure/34_pagamento_fornecedores.sql  # Equipes > Fornecedores (tabela suppliers, com PIX) e Financeiro: pagamento de fornecedores por solicitação (mesmo fluxo dos prestadores); tabela supplier_payments
psql "$ADMIN_URL/gestao_obras" -f db/azure/35_fornecedores_documentos.sql  # Equipes > Fornecedores: documentos (PDF, imagens, Word, Excel) no bucket privado supplier-documents; tabela supplier_documents
psql "$ADMIN_URL/gestao_obras" -f db/azure/36_planner_usuario_sem_vinculo.sql  # Planner: usuário sem vínculo cria cards e escolhe qualquer Pessoa Responsável (vê só os que criou)
psql "$ADMIN_URL/gestao_obras" -f db/azure/37_responsavel_usuario_planner.sql  # Planner: Pessoa Responsável = usuário do sistema (assignee_id -> profiles), etapas com manager_user_id
```

## Desenvolvimento local

```bash
pnpm dev:api   # API em http://localhost:3001 (lê .env.local). Para o smoke: ALLOW_SIGNUP=true ROLE_CACHE_MS=0 pnpm dev:api
pnpm dev       # front em http://localhost:8080, com proxy para a API
pnpm smoke     # teste de ponta a ponta com o supabase-js (cria e apaga os próprios dados)
```

## Senhas

A API do Supabase não expõe o hash das senhas, então os usuários migrados ficaram **sem senha**.
Defina uma para cada um (ou gere uma aleatória):

```bash
node db/azure/set-password.mjs usuario@empresa.com
```

Recuperação de senha por e-mail e reenvio de confirmação **não estão ativos** (não há servidor de e-mail
configurado): a API responde `email_not_configured`.

## Limites conhecidos

* A Vercel limita o corpo de cada requisição a ~4,5 MB; o cliente envia arquivos maiores em pedaços
  (`src/lib/supabase/client.ts`). Evite vídeos muito grandes: tudo fica dentro do Postgres.
* O servidor Azure precisa aceitar conexões vindas da Vercel (firewall do Azure).
