# HANDOFF — VPS 2.0 Administração (`viva-para-servir-equipe`)

> **Arquivo de continuidade entre Antigravity, Gemini e ChatGPT.**
> Sempre que uma IA concluir alterações, atualize este arquivo e faça `git push` para a branch `main` no GitHub para que a próxima IA parta exatamente de onde a anterior parou.

---

## 1. Visão geral do ecossistema Viva para Servir

| Projeto Vercel | Domínio | Papel | Repositório GitHub |
| --- | --- | --- | --- |
| `viva-para-servir-2` (`prj_inFbtXyW6gC8nmVaSmDzNRCn7wWl`) | `vivaparaservir.com`, `www.vivaparaservir.com` | Site institucional (26 páginas PT/EN) | `namelessrio/viva-para-servir-2` |
| `viva-para-servir-responsaveis` (`prj_lZioB2zoYoQfxqCcHH7v0BBoQMXK`) | `responsavel.vivaparaservir.com` | Portal dos responsáveis | `namelessrio/viva-para-servir-2` |
| `viva-para-servir-equipe` (`prj_2HViAxKHuXCDLFdlEm0RITMv9RxH`) | `viva-para-servir-equipe.vercel.app` (e futuro subdomínio ex.: `equipe.vivaparaservir.com`) | **VPS 2.0 — Administração (este projeto)** | `namelessrio/viva-para-servir-equipe` |

- **Conta / Team Vercel**: `danieltenorioramos-1111` (`team_Ggx8jbAVV6eXMSwpRZ1SIFTn`), região das Functions: `iad1` (co-localizada com o banco Turso `vps2-equipe-db` em `aws-us-east-1` para menor latência).
- **Integrações já existentes na conta Vercel**: Resend (Free, 3.000 e-mails/mês).
- **Regra de ouro**:
  - Nunca alterar `vivaparaservir.com`, `responsavel.vivaparaservir.com`, HostGator/DNS/Titan Email, Live to Serve ou `namelessrio.com` sem pedido explícito.
  - **Fluxo obrigatório Protótipo → Oficial**: toda alteração futura deve ser aplicada e validada **primeiro no ambiente de protótipo** (mantido sempre sincronizado com o oficial) e **somente depois de aprovada pelo Daniel** publicada no endereço oficial `https://equipe.vivaparaservir.com`.

---

## 2. Arquitetura 100% Vercel (migração do ChatGPT Sites / Cloudflare)

- **Framework**: Next.js 16 (App Router) + React 19 + TypeScript.
- **Banco de dados**: SQLite remoto via `@libsql/client` (**Turso / libSQL** via Vercel Marketplace), preservando 100% do esquema D1/SQLite (`vps2_entities`, `vps2_audit`, `vps2_files`, `vps2_settings`, `vps2_legacy`, `vps2_migration_parts`), sem reescrever SQL.
  - Em desenvolvimento local/testes sem `TURSO_DATABASE_URL`, usa `file:./local-vps2.db`.
  - Em produção na Vercel (`process.env.VERCEL`), exige `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN` para evitar falha silenciosa no filesystem somente-leitura.
- **Armazenamento de fotos e anexos**: **Vercel Blob privado** (`store_wcgxpFF5uh9kyaGN`, nome `vps2-equipe-files`, região `gru1`, `access: 'private'`).
  - Lido e gravado por `server/runtime-env.ts` com `@vercel/blob@^2.9.0` (`put` / `get` / `del` usando `access: 'private'`).
  - Todos os arquivos passam pelo endpoint autenticado `/api/vps2/files`, garantindo que fotos, cartas e documentos de saúde respeitem as permissões de cada perfil.
- **Autenticação**: cookie HttpOnly assinado com HMAC-SHA256 (`vps2_session`) via `/api/vps2/auth` e senhas com `scrypt` (`server/auth.ts`). Proteção SSO da Vercel desativada neste projeto para que a equipe entre direto pela tela de login do VPS 2.0.

---

## 3. Variáveis de ambiente necessárias na Vercel (`viva-para-servir-equipe`)

| Variável | Status | Origem |
| --- | --- | --- |
| `BLOB_READ_WRITE_TOKEN` | Configurada | Criada automaticamente ao vincular `vps2-equipe-files` (`private`, `gru1`) |
| `VPS_OWNER_EMAIL` | Configurada | `danieltenorioramos@gmail.com` |
| `VPS_STAFF_AUTH_SECRET` | Configurada | Segredo HMAC aleatório de 64 hex chars (encrypted na Vercel) |
| `TURSO_DATABASE_URL` | Configurada | Criada automaticamente via Turso Marketplace (`vps2-equipe-db`, Starter gratuito) |
| `TURSO_AUTH_TOKEN` | Configurada | Criada automaticamente via Turso Marketplace (`vps2-equipe-db`, Starter gratuito) |

---

## 4. O que já foi corrigido nesta etapa (08/12/2026)

1. Removidos todos os resquícios de Cloudflare/ChatGPT Sites (`wrangler`, `vinext`, `vite`, `@cloudflare/*`, `miniflare`, `app/chatgpt-auth.ts`, `lib/connector*`, `scripts/vite`, `scripts/sites-env.*`, etc.).
2. Atualizado `@vercel/blob` para `^2.9.0` e `@libsql/client` para `^0.18.0`; adicionado `esbuild` em `devDependencies` para os testes automatizados; configurado `serverExternalPackages: ["@libsql/client"]` em `next.config.ts`.
3. Reescrito `server/runtime-env.ts`:
   - Converte linhas do `@libsql/client` para objetos puros idênticos ao D1 (sem índices numéricos nem `length`).
   - Usa Vercel Blob **privado** (`access: 'private'`) por `pathname` ou URL completa, eliminando a dependência quebrada de `BLOB_STORE_URL`.
   - Protege `ensureSchema()` contra promessas rejeitadas em cache e expõe `VPS_MIGRATION_MANIFEST_SHA`.
4. Corrigido bug em `server/api.ts` (`action === 'user'`): agora preserva e salva `passwordHash` quando a direção define nova senha para um voluntário, sem retornar o hash na resposta JSON.
5. Atualizado `scripts/import-backup.mjs` para gravar no Vercel Blob privado com `allowOverwrite: true` e salvar o `pathname` limpo em `vps2_files.storage_key`.
6. Corrigidos `tests/api.test.mjs` e `tests/migration.test.mjs` para mockar `runtimeEnv` em vez de `cloudflare:workers`.
7. Criado projeto Vercel `viva-para-servir-equipe` (`prj_2HViAxKHuXCDLFdlEm0RITMv9RxH`) + Blob store privado `vps2-equipe-files` (`gru1`) + variáveis `VPS_OWNER_EMAIL` e `VPS_STAFF_AUTH_SECRET`.
8. Transpostas todas as atualizações até 08/12/2026:
   - **Inscrições BR** (`app/br-registrations-panel.tsx`, `server/br-registrations.ts`): 14 registros importados (11 pré-cadastros `BR066500368`–`BR066500378`, próximo código automático `BR066500379`), pontuação PPI 1–10 validada 10/10 contra o Excel, exportação Excel 167 colunas (`Relatório VPS`), downloads Ficha/Termo (PDF e Word usando o modelo oficial `term-model.ts` e preenchendo `beneficiário` = participante), botão **Ativar no BR** (trava o código BR definitivamente) e botão **Migrar p/ VPS** (gera código próprio `VPS0665xxxxx` para cadastros arquivados/não aceitos no BR).
   - **Atualização de pendências** (`app/profile-updates-panel.tsx`): 61 registros importados (22 sem pendências, 3 informados pela equipe, 36 pendentes), checklist por item (foto, peso/altura, escola, favoritos, núcleo familiar), ações rápidas de "Sem pendências" / "Informar feito" / "Reabrir" e exportação Excel.
   - **Participantes ativos por padrão**: aba Participantes, Dashboard, Turmas, Chamada e Cartas consideram apenas participantes ativos (`363`, ocultando os `73` inativos por padrão com filtro opcional para consulta).
   - **Modalidade "Atendimento no lar"**: rótulo atualizado na interface no lugar de "Sobrevivência" (preservando compatibilidade interna no banco).
   - **Novo participante → escolha de modalidade**: leva para Inscrições BR (quando BR / Atendimento no lar) ou formulário padrão VPS (quando VPS).
   - **Modo escuro (Dark Mode)** persistido em `localStorage` + melhorias de responsividade mobile e remoção de redundâncias.
9. Melhorias avançadas nas **Inscrições BR** (publicadas em `viva-para-servir-equipe.vercel.app`):
   - **Cálculo completo de PPI e renda per capita** (`server/br-registrations.ts`): salário mínimo padrão atualizado para **R\$ 1.621,00**, criança já nascida sempre somada aos moradores (sem duplicar caso já listada) e criança ainda não nascida (`unborn: true`) excluída da contagem; detalhamento de benefício + renda líquida − moradia = renda total ÷ moradores = per capita, percentual do SM, faixas `1/4 SM` e `1/2 SM` e pontuação PPI 1–10 (com Q1 inferida automaticamente).
   - **Edição a qualquer momento**: todas as inscrições BR podem ser reabertas e editadas a qualquer momento (com trava automática do `codeBr` após ativação).
   - **3 PDFs dedicados por inscrição** (`app/br-documents.ts`), sempre preenchendo **"Nome do beneficiário"** com o nome do participante:
     - **Formulário do Beneficiário** — 6 páginas (`Formulario-Beneficiario-{código}.pdf`)
     - **PPI Preenchido** — 3 páginas (`PPI-{código}.pdf`)
     - **Termos de Cessão e Consentimento** — 4 páginas (`Termos-Cessao-Consentimento-{código}.pdf`, preservando o texto integral oficial de `app/term-model.ts` na página 1).
   - **Texto Guia único na Inscrição BR + propagação automática** (`app/br-registrations-panel.tsx`): campo único para colar/arrastar o texto guia (ou pular direto para digitar manualmente), além de sincronização automática Mãe → Responsável e Beneficiário/Mãe/Pai → Moradores sem retrabalho.
   - **Cadastro simplificado + Controle de Cartas com seletor na linha (`Pendente` / `Conferida` / `Enviada para a Compassion`) + Excel + Visão Geral sincronizada**: cada carta aparece com seu próprio código, professora, turmas e indicador de PDF anexado, com seletor colorido direto na linha para Daniel, Dojeilson e Valéria, botão destacado **Abrir carta**, exportação Excel filtrada e contagem 100% sincronizada com a Visão Geral.
   - **Horário Semanal oficial idêntico ao PDF + Horário Individual PDF paisagem** (`server/schedule-view.ts`, `app/schedule-board.tsx`, `app/participant-documents.ts`): grade Segunda–Domingo × horários reais (`06:30` a `18:30`) gerada ao vivo a partir das turmas no banco, com cores fixas por professor replicadas em todo o app (Horário, Turmas, Dados da Turma e PDFs paisagem do projeto e do participante).
   - **Correspondências avançadas** (`app/vps-app.tsx`): código da carta clicável para abrir/baixar, cobrança via **WhatsApp** por carta (com próximos 2 turnos automáticos), seleção múltipla / em lote por códigos ou nomes para marcar situação em massa (`Pendente`, `Conferida`, `Enviada para a Compassion`).
   - **Chamada 1-toque (`P ↔ F`) no celular + Relatórios interativos** (`app/vps-app.tsx`, `app/monthly-calendar.tsx`, `app/class-workspace.tsx`, `app/globals.css`): lista de chamada sem rolagem lateral no telefone com botão único `P ↔ F` (e `JF`), alternância `P ↔ F` em tempo real também na tabela mensal de Relatórios, e setinha visível (`▾`) em todos os `<select>` do site inteiro.
   - **Presentes & Presente de Natal + Importação PDF/Excel + WhatsApp automático com próximos 2 turnos** (`app/gift-panel.tsx`, `app/pdf-import.ts`, `server/attendance-shifts.ts`, `server/policy.ts`, `server/api.ts`): importação de **Excel e PDF** em Cartas e Presentes (incluindo importador direto de **Presente de Natal**), verificação automática de pendências ativas por participante (cartas, atendimento médico sem expor sigilo às professoras, atualização de perfil e presentes), acesso de cada **professora** restrito aos seus alunos e botão **WhatsApp** direto para o responsável já preenchido com o nome da professora/equipe, texto curto aprovado e os **próximos 2 turnos automáticos de atendimento** conforme o horário oficial (`Manhã 08h30 às 10h30` / `Tarde 14h30 às 16h00`, respeitando feriados em `noProject`).
   - **Correspondências em 4 etapas + gráfico interativo por professora + seleção em lote em qualquer filtro** (`app/letters-panel.tsx`, `server/policy.ts`, `server/api.ts`, `app/vps-app.tsx`):
     - 4 situações exatas: **Pendente** (`pendente`), **Entrega a conferir** (`entrega_conferir`, mapeando automaticamente registros legados `produzida` / `recebida`), **Conferida** (`conferida`) e **Enviada à Compassion** (`enviada`).
     - Professoras conseguem marcar 1 clique **"Marcar entregue"** (`Pendente` → `Entrega a conferir`); Daniel, Dojeilson e Valéria conferem, devolvem para pendência, marcam como conferida ou enviada à Compassion.
     - Gráfico horizontal empilhado **Acompanhamento de cartas por professora** clicável (filtra a lista por professora mantendo as cores oficiais de cada professor).
     - Seleção múltipla em **qualquer filtro ativo** (ex.: filtrar `Conferida` → clicar em *Selecionar todas neste filtro* → marcar todas como `Enviada à Compassion` de uma só vez), busca por nome, código BR/VPS ou código da carta, código clicável para abrir/baixar, WhatsApp com próximos 2 turnos e Excel com as 4 situações.
   - **Design minimalista estilo Windows 11 Fluent / Instagram flutuante + Modo Escuro Carvão** (`app/globals.css`, `app/layout.tsx`, `app/vps-app.tsx`):
     - Removidos títulos/faixas redundantes (`"Gestão que cuida"` removido do título para `VPS 2.0 · Viva para Servir`, faixa de banner removida).
     - Topbar translúcida flutuante com desfoque (`backdrop-filter`), barra de ações em lote flutuante, micro-interações suaves ao passar o mouse (`cubic-bezier(0.2, 0.8, 0.2, 1)`), identidade roxa Viva para Servir preservada nos botões e logo oficial.
     - Modo escuro reestilizado para **preto acinzentado carvão** (`#111113` / `#1a1a1e` / `#232329`), sofisticado e responsivo em telefones.
   - **Pacote Oficial de Inscrição BR de 13 páginas sobre o PDF original da Compassion** (`public/templates/inscricao-br-oficial.pdf`, `app/br-documents.ts`, `server/br-registrations.ts`, `app/br-registrations-panel.tsx`):
     - Carrega o modelo oficial de 13 páginas da Compassion diretamente (`PPI + Ficha Socioeconômica 3p` + `Termos de Cessão e Consentimento 4p` + `Formulário BL-001-04 + Complementar Lar BL-003-04 6p`) e estampa todos os campos, quadrículos e marcações `X` exatamente sobre o documento oficial.
     - Botão **Baixar tudo (13p)** para baixar todas as 13 páginas de uma só vez (além dos botões separados `Formulário 6p`, `PPI 3p`, `Termos 4p` e `Excel`).
     - Corrige `Fortaleza` → `Canapi` com a data da inscrição, mantém todas as linhas de assinatura em branco para colher assinatura física com o nome impresso do responsável/testemunha fora da linha, preenche `Nome do Beneficiário` em todos os termos (inclusive na pág. 7), omite campos do bloco "(Se legalmente Maior)" quando menor de 18 anos, propaga endereço e dados do responsável automaticamente (inclusive no Atendimento no Lar `BL-003-04`).
     - Atualiza os pesos oficiais do **PPI Brasil 2013**, exibe **alternativas clicáveis (A–E) pré-preenchidas automaticamente** pelas respostas anteriores, **avança automaticamente para a próxima etapa ao clicar em Salvar**, reorganiza a **Renda Familiar** separando claramente o **Benefício do Governo (qual + valor)** da **Renda Mensal Líquida somente de quem trabalha** (com alerta e correção de duplicidade), e adiciona o cálculo automático da **Ficha Socioeconômica (`011` + `012` + `013` = `001` Pontuação Geral)**.
   - **Frequência das turmas no modelo dos Relatórios com foto dos participantes** (`app/attendance-panel.tsx`, `app/monthly-calendar.tsx`, `app/vps-app.tsx`):
     - Mostra a **foto (`ParticipantAvatar`)** de cada participante tanto na **Frequência** quanto nos **Relatórios**.
     - Exibe os **dias específicos de encontro de cada turma** no mês em botões selecionáveis (`Qua 03/12`, `Sáb 06/12`...) e mantém exatamente o mesmo modelo compacto de célula `P ↔ F` em 1 toque + resumo mensal (`%` e `present/expected`) dos Relatórios.
   - **Testes automatizados**: 34/34 testes passando (incluindo geração e conferência real do PDF oficial de 13 páginas em `tests/br-registrations.test.mjs`).

---

## 5. Comandos de validação e importação

```bash
npm install
npx tsc --noEmit
npm test
npm run build
```

Importação do backup completo (`vps2-backup-2026-12-08.zip`, com 202 fotos, 111 anexos, `vps2_state_2026-12-08.json` e `vps2_archives_2026-12-08.json`):

```bash
# Com TURSO_DATABASE_URL, TURSO_AUTH_TOKEN e BLOB_READ_WRITE_TOKEN no ambiente:
node scripts/import-backup.mjs <pasta-extraida-do-backup>
```

---

## 6. Estado atual em produção (validado em 09/12/2026)

- **URLs ativas na Vercel** (`prj_2HViAxKHuXCDLFdlEm0RITMv9RxH`, deploy automático da branch `main` de `namelessrio/viva-para-servir-equipe`):
  - https://viva-para-servir-equipe.vercel.app
  - Domínio oficial **`equipe.vivaparaservir.com`** já adicionado e **verificado** (`verified: true`) na Vercel — aguardando apenas a troca do CNAME `equipe` no DNS da HostGator (`custom-domains.chatgpt.site` → `a92724575b4a4ddc.vercel-dns-017.com`).
- **Conferência de alterações no `equipe.vivaparaservir.com` antigo (09/12/2026)**:
  - **0 alterações** registradas em `08/12` e `09/12` no aplicativo antigo (último registro: `07/12/2026` às 20h37 — já 100% presente no Turso).
- **Novidades adicionais publicadas em 09/12/2026** (38/38 testes passando):
  - **Saúde**: situação `pendente` destacada em **vermelho** e `concluído` em **verde**.
  - **Correspondências**: botão **Abrir Carta** baixa diretamente o PDF oficial original da Compassion (109 PDFs reais vinculados), importação múltipla de vários PDFs de uma vez com vinculação automática por código BR/código da carta/nome, acesso completo das 4 etapas concedido à **Bia** (junto com Daniel, Doje e Valéria), e visão simplificada para **Professoras** (`Pendente` vermelho ↔ `Entregue` laranja com aviso *Aguardando confirmação* → `Concluída` verde após conferência).
  - **Inscrição BR**: capacidade atualizada para **35 vagas**, campo `006` (caracteres não latinos) sempre em branco, **Texto Guia** estruturado com preenchimento automático e regra de idade (`< 3` anos Atendimento no Lar / `>= 3` anos Atendimento no Projeto), passo a passo visual numerado (1–10) e cadastro `BR066500379` (Gabriel Barbosa Silva) atualizado no banco.
- **Dados no banco em produção (Turso `vps2-equipe-db` + Blob privado `vps2-equipe-files`)**:
  - 436 participantes, 23 turmas, 801 vínculos, 6.637 frequências, 239 cartas, 269 presentes de Natal, 407 atendimentos de saúde, 21 voluntários, 184 pontos, 61 atualizações de perfil, 14+ inscrições BR, 202 fotos e 109 PDFs oficiais de cartas.
- **Sites existentes preservados**: `vivaparaservir.com` (`viva-para-servir-2`) e `responsavel.vivaparaservir.com` (`viva-para-servir-responsaveis`) não foram alterados.

## 7. Como alternar entre Antigravity, Gemini e ChatGPT sem perder o fio

1. **Fonte única de verdade**: todo código fica na branch `main` de `https://github.com/namelessrio/viva-para-servir-equipe`. Qualquer push para `main` publica automaticamente na Vercel.
2. **Passagem de bastão**: ao terminar uma rodada de alterações em qualquer IA (Antigravity, Gemini ou ChatGPT), atualize a seção de histórico deste `HANDOFF.md` e faça commit/push para `main`.
3. **Ao trocar de IA**: basta pedir para ela ler o repositório `namelessrio/viva-para-servir-equipe` (ou o `HANDOFF.md`) e puxar o último commit (`git pull`) antes de editar.

## 8. Próximos passos opcionais (quando você quiser)

1. Trocar a visibilidade do repositório `namelessrio/viva-para-servir-equipe` para **Privado** no GitHub (hoje está Público, sem segredos nem dados reais no código).
2. Alterar a senha inicial da conta `daniel` dentro do próprio aplicativo (ou definir senhas individuais dos voluntários pela aba de Acessos — agora corrigida).
3. Apontar um subdomínio oficial (ex.: `equipe.vivaparaservir.com`) no DNS do HostGator para a Vercel e atualizar o link no site institucional `vivaparaservir.com`.
4. Conectar o **Resend** (já instalado na conta Vercel) para envio de cartas/notificações por e-mail.
