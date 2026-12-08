# VPS 2.0 — Administração

Aplicativo independente do original, com banco D1 e arquivos R2 próprios. Projeto `appgprj_6afee177a6148191898c246567fc261f`; URL privada https://vps-2-administracao.dan7enorio.chatgpt.site.

## Dados e identidade

A marca utiliza o PNG fornecido pelo proprietário em 19/11/2026. A mesma imagem é usada no cabeçalho, favicon e ícone de instalação. A fonte de apoio Rubik Dirt (OFL, licença em `public/fonts`) é aplicada somente a títulos de destaque; tabelas, datas, formulários e parágrafos mantêm fonte de leitura.

Participantes, vínculos, frequência, voluntários, ponto, padrinhos, correspondências, conferências e históricos são copiados a partir do backup autorizado do aplicativo original, sem alterações no original. Fotos e anexos são gravados no armazenamento privado deste projeto; o backup original integral também é preservado em R2. Nenhum desses dados é incluído no repositório ou no pacote de código.

Os horários seguem o arquivo autorizado `Horário VPS.xlsx` recebido em 19/11/2026. IDs das turmas são preservados. As turmas fora da nova grade continuam cadastradas para preservar seus vínculos e históricos.

## Permissões e compartilhamento

A autenticação utiliza identidade verificada de Sites e o segredo `VPS_OWNER_EMAIL`. O ambiente mantém a audiência privada ao proprietário. A conta do proprietário pode consultar os perfis importados para conferir as permissões. As contas da equipe precisam ser vinculadas por e-mail verificado e autorizadas na audiência do projeto antes do uso individual; a cópia não publica dados nem amplia acesso automaticamente.

O professor vê apenas participantes e registros das suas turmas. Dados clínicos e exportações respeitam as regras do servidor. Jonathas pode exportar apenas frequência. Registros de ponto são individuais; a direção consulta e exporta todos. A consulta de perfis pelo proprietário não lança ponto em nome dos voluntários.

O navegador verifica a revisão compartilhada a cada 5 segundos e ao recuperar foco. Alterações de permissão encerram as telas fora do novo escopo. Formulários em edição não são sobrescritos; conflitos exigem carregar a versão atual. Toda gravação utiliza versões e auditoria.

## Cópia assistida

`server/legacy-projector.ts` preserva IDs e campos desconhecidos, inclusive vínculos encerrados. Frequências originalmente registradas como `J` são normalizadas para `JF`, mantendo `originalStatus` e o registro integral do backup. A edição posterior preserva o identificador antigo e não cria uma frequência duplicada.

`scripts/prepare-legacy-copy.mjs` gera lotes e manifesto em uma pasta ignorada, nunca no código publicado. O importador exige audiência privada de Sites, bearer de serviço existente e `VPS_MIGRATION_MANIFEST_SHA` correspondente ao manifesto exato. Valida hashes, aplica partes idempotentes, confere totais e só então libera alterações. Remover essa variável após concluir e publicar novamente para desativar o importador. Durante a cópia, alterações de registros ficam bloqueadas.

As migrações SQL contêm apenas esquema. Dados e anexos são enviados separadamente. O backup e o manifesto ficam no armazenamento privado do projeto, não em arquivos públicos ou no GitHub. Sessões existentes não são ativadas no novo ambiente; senhas de acesso da equipe não fazem parte do backup de produto.

## Execução e validação

- `npm ci`
- `npx tsc --noEmit`
- `node --test tests/*.test.mjs`
- `npm run build`

Os testes públicos usam dados fictícios. Uma conferência privada em SQLite/R2 em memória valida a restauração de todas as partes, hashes, arquivos, contagens e escopo de professor antes da importação hospedada. Dados reais de conferência permanecem em `.sites-runtime/` e nunca são versionados.

## Configuração ainda necessária

Ativação individual da equipe e MFA administrativo; conexão do provedor de e-mail para os novos envios. O histórico já enviado e as respostas recebidas são preservados. A cópia não reenvia cartas ou notificações e não altera o domínio oficial, HostGator/WordPress, aplicativo original, curso Live to Serve ou projeto musical namelessrio.

## Atualização de gestão e apadrinhamento · 19/11/2026

- Tipografia da interface legível; a fonte da marca continua no PNG original.
- Frequência P/F com gravação por célula e estado otimista; Daniel corrige F→P nos relatórios. Filtros gerais, A–H e oficinas; contatos dos responsáveis na lateral.
- Uma presença de oficina ou de EBD no domingo cobre uma falta regular existente na mesma semana (segunda a domingo), na data real da aula. A chamada e os relatórios mostram P. Cada presença cobre apenas uma falta. O histórico técnico fica na auditoria. Correções da origem recalculam a compensação; nenhuma frequência regular é inventada em outro dia.
- Professores solicitam remoção/transferência apenas de oficinas autorizadas; vínculos só mudam no aceite. Daniel aplica suas próprias mudanças imediatamente. Conferência agrupada por voluntário e aviso dentro do aplicativo a partir das 18h de Brasília; não há disparo externo de e-mail ou WhatsApp.
- Doje tem acompanhamento médico e importação com prévia; PDF de tabela textual até 30 páginas/5 MB, CSV/XLSX até 500 linhas. PDF escaneado não é convertido por OCR. Dados são vinculados pelo código exato à ficha do participante.
- Cartas têm código pesquisável, PDF baixável e Word .doc, logo e identificação de participante/padrinho quando cadastrada. Pendências aparecem aos professores ao entrar. Excel atualiza pelo código da carta sem duplicar. Presentes possuem controle e importação própria; campos adicionais da planilha são preservados para consulta.
- Primeiro acesso de professor exige nome completo, nascimento, e-mail autorizado, telefone e CPF válido. Cadastro pessoal fica visível ao próprio voluntário e à direção. A simulação do proprietário não preenche dados em nome de outro voluntário.
- Edição dos dados e acessos de voluntários pela direção; o único perfil diretor não pode ser desativado.

Validação: TypeScript, build e 20 testes automatizados com dados fictícios. O aplicativo continua privado ao proprietário até a ativação individual autorizada dos voluntários. Não há alteração do sistema original nem do domínio oficial.


## Calendário mensal de frequência

Calendário regular A–H com dois encontros semanais, calculado pelas datas reais de cada mês. Padrões da grade: A/B sexta e sábado; C/D/E quarta e sábado; F/G/H quinta e sábado. Os encontros de jiu-jitsu do regular são incluídos na data correspondente, sem duplicar a contagem do mesmo dia. Daniel, Jonathas e Doje podem definir dois dias por turma/mês e justificar suspensão para todo o projeto ou uma turma. Dias suspensos deixam o denominador e os relatórios gerais, preservando a informação para reativação. Domingo/EBD e oficinas não aumentam o total regular previsto. Dias futuros não viram faltas; dias passados sem marcação são identificados como sem lançamento. Percentual mensal: presenças ÷ encontros válidos previstos no mês. Relatório Excel na frequência e nos relatórios.

Validação desta atualização: TypeScript, build e 24 testes com dados fictícios. Nenhuma alteração no aplicativo original.
