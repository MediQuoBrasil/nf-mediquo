# Configuração do Portal NF

Passos no Google e um conferido no GitHub. Não há segredos nem variáveis de ambiente na Vercel.

## 1. Planilha e projeto Apps Script

1. Com a **conta operacional**, crie no Drive compartilhado a planilha **`Portal NF · Configuração`**.
2. Na planilha: **Extensões → Apps Script**. É o único projeto do sistema: as outras planilhas são abertas por ID por ele.
3. Em **Configurações do projeto** (engrenagem), marque **"Mostrar arquivo de manifesto appsscript.json no editor"**.
4. A conta operacional precisa ter acesso de **edição** ao cadastro `dados_profissionais` (para ler as abas e instalar o gatilho que limpa o cache quando o cadastro muda).

## 2. Colar o código

No editor, crie um arquivo de script para cada `.gs` da pasta `apps-script/` (botão **+ → Script**), com o mesmo nome sem a extensão, e cole o conteúdo. Arquivo que já existe: substitua o conteúdo inteiro.

| Arquivo | Conteúdo | Desde |
|---|---|---|
| `00_Config` | Configuração (aba `Parametros` e demais), validação e cache | inc. 1 |
| `01_Cache` | Cache (CacheService) e limite por sessão | inc. 0 (alterado no 9) |
| `02_Lock` | Exclusão mútua (LockService) | inc. 0 |
| `03_Http` | Entrada do Web App (`doPost`, `doGet`) e ações | inc. 0 (alterado no 9 e no 11) |
| `04_Erros` | Erros e mensagens seguras | inc. 0 (alterado no 9 e no 11) |
| `05_Texto` | Normalização de texto | inc. 1 (alterado no 9) |
| `06_Cripto` | SHA-256, PBKDF2 e AES-GCM em JS puro (pacote do navegador) | inc. 2 |
| `07_ModoTeste` | Modo teste (`teste.ativo`, `teste.deslocamento_dias`) | inc. 2 |
| `08_Estado` | Acesso às abas da planilha "Portal NF · Estado" | inc. 2 (alterado no 11) |
| `10_Cadastro` | Leitura e índice do cadastro | inc. 1 |
| `11_Auth` | Login, "Quem está acessando?", desbloqueio | inc. 1 (alterado no 13) |
| `12_Bloqueio` | Bloqueio após 3 falhas | inc. 1 |
| `13_Sessao` | Sessão (token no servidor) | inc. 1 (alterado no 13, só comentário) |
| `14_Pacote` | Pacote cifrado do navegador (login e painel imediatos) | inc. 2 |
| `15_Painel` | Painel do profissional | inc. 3 |
| `20_Cronograma` | Cronograma do ciclo | inc. 0 |
| `21_Ciclos` | Ciclo por área, publicação e estado | inc. 2 (alterado no 9 e no 11) |
| `22_Valores` | Valores publicados | inc. 2 |
| `23_Conferencia` | Conferência do relatório (estrutura, somas, vínculo, avisos) | inc. 2 (alterado no 10, no 11 e no 13) |
| `24_Publicacao` | `gestao.conferir` e `gestao.ok` | inc. 2 (alterado no 9, no 10 e no 11) |
| `25_Publicado` | Relação publicada e envio de NF da área (`gestao.publicado`) e liberação de novo envio pelo Admin (`gestao.liberarReenvio`) | inc. 11 (alterado no 15) |
| `30_Nfs` | Envio da NF | inc. 4 (alterado no 9, no 13 e no 14) |
| `31_Travamento` | Quarentena e trava | inc. 5 |
| `32_Nomenclatura` | Nome do arquivo da NF | inc. 4 |
| `33_RazaoCadastro` | Razão social das NFs aceitas na coluna B do cadastro | inc. 11 |
| `34_LiberarQuarentena` | Liberação manual de NF correta presa na quarentena (menu) | inc. 14 |
| `40_Drive` | Pastas e arquivos no Drive | inc. 2 |
| `41_PdfIndividual` | PDF individual de cada profissional | inc. 6 (alterado no 10) |
| `50_Fila` | Fila de WhatsApp | inc. 7 (alterado no 9 e no 11; no 13, só comentário) |
| `51_AgendaZap` | Cliente do AgendaZap e CPF fictício da contabilidade | inc. 7 (alterado no 11 e no 13) |
| `52_Rodadas` | Rodadas e enviador da fila | inc. 7 (alterado no 9, no 11 e no 13) |
| `60_Email` | E-mails ao financeiro e alertas | inc. 8 (alterado no 12) |
| `70_LogNegocio` | Logs na planilha "Portal NF · Logs" | inc. 1 (alterado no 9 e no 13) |
| `71_LogTecnico` | Log técnico | inc. 0 |
| `80_Gatilhos` | Gatilhos `onChange` e de tempo (1, 5 e 10 min) | inc. 1 (alterado no 2 e no 11) |
| `81_Menu` | Menu "Portal NF" na planilha | inc. 1 (alterado no 14) |
| `82_Instalacao` | `instalarPortal` | inc. 1 (alterado no 10 e no 11) |
| `90_Testes` | Testes (`testarTudo`) | inc. 0 (alterado no 10, no 11, no 13 e no 14) |
| `91_SimulacaoEmail` | Simulação do e-mail de atrasados (`simularEmailAtrasados`; só para `email.alerta`, não grava nada) | inc. 12 |

Apague o `Código.gs` inicial e substitua o conteúdo do `appsscript.json` pelo do repositório (fuso `America/Sao_Paulo`, V8).

Propriedades do script (**Configurações do projeto → Propriedades do script**):

| Propriedade | Valor |
|---|---|
| `AGENDAZAP_TOKEN` | Token da API do AgendaZap (o mesmo do `api-agendazap-v3.md`). Nunca na planilha nem no GitHub. |

As propriedades `PACOTE_*`, `FILA_ULTIMO_ENVIO` e `RAZAO_ULTIMA_LINHA_NF` são criadas pelo próprio sistema: não mexa.

## 3. Instalar a estrutura

No menu de funções do editor, selecione **`instalarPortal`** e clique em **Executar**. Na primeira vez o Google pede autorização (planilhas, Drive e gatilhos): autorize com a conta operacional.

A função pode ser rodada de novo a qualquer momento: ela só cria o que falta e nunca sobrescreve um valor. Ela:

- cria na planilha de configuração as abas `Parametros`, `Templates_Email`, `Siglas`, `Particulas` e `DePara_Relatorio` (já com as linhas da Psicologia: duas do relatório atual e duas da agenda, ver §8);
- preenche `Parametros` com os valores da especificação, incluindo `modelo_relatorio.{Área}` e `ajuste_manual.{Área}` para cada aba do cadastro (Clínica geral = `pega_plantao` / `sim`; demais = `v1_atual` / `nao`);
- cria **`Portal NF · Estado`** (aba `Bloqueios`) e **`Portal NF · Logs`** (`Log_{Área}`, `Log_Gestão`, `Log_Falhas_Sistema`) na mesma pasta da configuração e grava os IDs em `Parametros`;
- acha ou cria a pasta **`Sistema de notas fiscais`** ao lado e grava o ID em `drive.raiz_id`;
- cria na `Portal NF · Estado` as abas `Ciclos`, `Valores`, `NFs`, `Travamentos`, `Fila` e `Emails`; numa instalação existente, completa os títulos de colunas novas (ex.: `Reenvio liberado (JSON)` na `Ciclos`);
- inclui em `Templates_Email` os tipos `no_prazo` e `atrasados` (edite o texto à vontade; placeholders `{area} {mes} {inicio} {fim} {pendentes} {prazo_nf}`);
- instala os gatilhos: os dois que limpam o cache quando a configuração ou o cadastro mudam e os de tempo (`gatilhoMinuto`: PDFs individuais e retomada de OK; `gatilhoFila`: fila de WhatsApp, num gatilho só dela; `gatilhoCincoMinutos`: e-mails; `gatilhoDezMinutos`: rodadas de WhatsApp);
- valida tudo. O registro de execução termina com **`✅ Configuração válida`** ou com **`❌ Configuração inválida: {motivo}`**.

Confira em `Parametros`:

- `planilha.cadastro_id`: vem preenchido com o ID do `dados_profissionais`. Troque se for outro.
- `email.alerta`: vem com o e-mail da conta operacional. Inclua os e-mails do Admin, separados por `;`.

Depois de abrir de novo a planilha de configuração aparece o menu **Portal NF**: *Recarregar configuração*, *Desbloquear CPF…*, *Liberar NF da quarentena…* e *Instalar / atualizar estrutura*.

**Admin.** Admin é quem tem `Admin` na coluna J da aba **Gestão** do cadastro **e** CPF e data de nascimento preenchidos. A linha "Admin" de hoje não tem CPF e é ignorada. Para alguém desbloquear CPFs pela tela `/gestao/`, coloque `Admin` na coluna J da linha dessa pessoa. O menu da planilha funciona para quem edita a planilha de configuração.

## 4. Testar no Apps Script

Selecione **`testarTudo`** e clique em **Executar**.

- Deu certo: o registro de execução termina com **`✅ 95/95 testes passaram`**.
- Deu errado: cada falha aparece com **`❌`**, o caso e o valor esperado × obtido. Me envie essas linhas.

O teste de bloqueio cria uma planilha temporária ("Portal NF · teste (apagar)") e a manda para a lixeira no fim. Os outros não tocam nas planilhas reais.

## 5. Implantar e conferir a URL

1. **Implantar → Gerenciar implantações → ✏️ → Versão: Nova versão → Implantar** (mantém a URL). Na primeira implantação: **Implantar → Nova implantação → App da Web**, executar como **Eu**, acesso **Qualquer pessoa**.
2. Abra a URL `/exec` no navegador. Deve aparecer um JSON com `"pong":true` e a hora de Brasília.
3. Confira se essa URL é a mesma de `assets/js/config/portal.js` no GitHub. Se não for, edite a linha `gasUrl` direto no GitHub e faça o commit.

## 6. Testar o login no site

- **Profissional:** https://nf-mediquo.vercel.app/ → CPF (+ código) e nascimento `ddmmaaaa` (+ código) → "Quem está acessando?". Quem está em mais de uma área vê todas no painel. O login entra no `Log_{Área}` (de cada área) com Profissional/Contabilidade.
- **Gestão:** https://nf-mediquo.vercel.app/gestao/ → login da aba Gestão → escolha da área. O Admin vê a lista de CPFs bloqueados e desbloqueia com dois cliques.
- **Bloqueio:** 3 tentativas erradas seguidas com um CPF do cadastro → "Acesso bloqueado. Procure a gestão." até um Admin desbloquear (tela de gestão ou menu da planilha).
- **Configuração inválida:** apague um valor obrigatório em `Parametros` (ex.: `fila.inicio_diario`) → o login mostra "Sistema temporariamente indisponível." Desfaça e use *Portal NF → Recarregar configuração*.

## 7. Modo teste (antes de liberar para todos)

Em `Parametros`:

| Chave | Valor | Efeito |
|---|---|---|
| `teste.ativo` | `sim` | WhatsApp **só** para quem está na aba **Gestão** do cadastro, e só no número da coluna D (nunca o da contabilidade). Num OK da Psicologia: Gabriela e Alícia (estão no relatório) e, como extras, Leandro, Thamyres, Ivan e Natália. E-mails ao financeiro vão para `email.alerta`, com `[TESTE]` no assunto. Tudo o que é gravado fica separado (chaves `TESTE-…`, pastas `[TESTE] …`): ao desligar, a produção começa do zero. A tela mostra a faixa **MODO TESTE**. |
| `teste.deslocamento_dias` | `0` (ou N) | Adianta o relógio do ciclo em N dias, para testar antes da data. Ex.: em 19/12, `2` faz o sistema agir como em 21/12. Logs, Drive e horários do AgendaZap usam o relógio real. |

Roteiro sugerido (o relatório de Psicologia anexado é do ciclo de Dezembro, 21/11–20/12/2026, que vira operacional em **21/12**):

1. `teste.ativo = sim` (e `teste.deslocamento_dias = 2` se for antes de 21/12). *Portal NF → Recarregar configuração*.
2. `/gestao/` → login da Gabriela → Psicologia → escolher `relatorio_horas_atual.xlsx` → conferir (35 profissionais, R$ 63.380,00, avisos de Elaine, Ana Carolina, Marina Aguillar e Débora Ferreira) → **Publicar (OK)** → **Confirmar publicação**.
3. Em até 2 minutos a fila começa: 2 agendamentos por minuto no AgendaZap (aba `Fila` da planilha Estado mostra `ENVIADO`, com o ID do AgendaZap). São 6 pessoas, todas da Gestão. Item em `ERRO` mostra o motivo na coluna L e o telefone e o nome usados na tentativa nas colunas R e S.
4. `/` → login da Gabriela → Profissional → o painel mostra R$ 2.635,00 → enviar a NF dela. Aceita: aparece "NF recebida" e o arquivo vai para `Sistema de notas fiscais/Psicologia/[TESTE] Dezembro: 21-11-26 a 20-12-26/Notas fiscais`. Com erro: quarentena e trava (a tela mostra o que está errado); a NF cancelada destrava.
5. Depois do prazo da NF (+1 min), o e-mail "no prazo" chega para `email.alerta`, com a planilha base, os PDFs individuais num único ZIP e as NFs aceitas (uma a uma).
6. Para encerrar o teste: `teste.ativo = nao` e `teste.deslocamento_dias = 0`. Os registros `TESTE-…` podem ficar (são ignorados) ou ser apagados à mão.

**Para atualizar o código depois:** cole os arquivos novos, rode `instalarPortal` e `testarTudo` e publique uma **Nova versão** da implantação existente. "Nova implantação" cria outra URL.

## 8. Relatórios da agenda (v2 e v3) e ajustes manuais

Trocar o modelo de uma área é trocar uma célula em `Parametros` e usar *Portal NF → Recarregar configuração*. Faça a troca **antes** do OK do ciclo: o ciclo já publicado segue com o que foi publicado.

| `modelo_relatorio.{Área}` | O gestor envia | O profissional vê |
|---|---|---|
| `v1_atual` | o .xlsx do Google Sheets | dias da vigência (como a aba individual) |
| `pega_plantao` | o .xlsx do Pega Plantão | plantões |
| `v2_geral_mais_individual` | **todos de uma vez**: o geral + um individual por profissional (.csv ou .xlsx). O nome de cada individual precisa ter o `professionalId` do geral (ex.: `0ac802ee-a15a-171c-81a1-5aebafe10007.csv`) | dias da vigência (feriado em destaque) |
| `v3_so_geral` | só o geral (.csv ou .xlsx) | resumo: horas pagas, valor das horas, marketplace e atendimentos |

- A vigência do v2/v3 é a do ciclo da área (o arquivo da agenda não traz vigência). Linhas de outra especialidade no geral são ignoradas, com aviso.
- **Vínculo com o cadastro** (v2/v3): o nome da agenda ("Alicia Rodrigues") casa com a pessoa da área cuja primeira palavra é igual e cujo nome contém todas as palavras ("Alícia Rodrigues dos Santos"). Com o geral de exemplo, 29 de 31 casam; os outros dois começam pelo segundo nome e precisam de linha em `DePara_Relatorio` (uma instalação nova já cria; numa instalação existente, inclua à mão):

| Área | Nome no relatório | Nome no cadastro |
|---|---|---|
| Psicologia | Clara Corrêa | Ana Clara Minghin De Mendonça Corrêa |
| Psicologia | Eduarda Fernandes | Maria Eduarda Fernandes Silva Santos |

- **Ajustes manuais:** com `ajuste_manual.{Área} = sim` e modelo `pega_plantao`, `v2_…` ou `v3_…`, a conferência mostra **Ajustes manuais**: profissional, adição ou subtração, valor e justificativa (obrigatória). Cada ajuste reconfere no servidor; o OK publica o que foi conferido por último. O ajuste aparece para o profissional com a justificativa, entra no valor esperado da NF e no PDF individual. No `v1_atual` não há ajuste manual (o ajuste vem na planilha, E35).
- No v2/v3 a "planilha base" anexada ao e-mail é o arquivo geral (.csv ou .xlsx); os individuais do v2 ficam na pasta `Planilha base` do ciclo. Se o texto do template de e-mail falar em ".XLSX", ajuste em `Templates_Email`.

## 9. Casos de borda (o que o sistema faz)

- **Prazo da NF:** vale o instante em que o servidor recebe o arquivo. 18:00:00 e 18:00:59 contam no prazo; 18:01:00 já é atraso. Envio que chega depois das 23:50:59 do último dia é recusado sem travar ("O envio de NF não está aberto agora.").
- **Profissional e contabilidade ao mesmo tempo:** o primeiro que chega é registrado; o segundo recebe "Já existe NF recebida neste ciclo." e nada é travado.
- **Novo envio do relatório depois do OK:** na mesma vigência, a área de envio some e o servidor recusa a conferência e o OK ("…só com liberação de um Admin"). O Admin libera em **Relação publicada → Liberar novo envio** (dois cliques; até o prazo da NF). O próximo OK pede a justificativa, publica a versão seguinte e consome a liberação: um segundo reenvio precisa de nova liberação. Log_Gestão: `Liberação de reenvio` e `OK · Sucesso - reenvio vN (liberado por …)`.
- **Envio de NF (gestão):** depois do OK, a gestão vê todos da aba da área no cadastro e quem está na relação publicada, com a situação de cada um lida da aba `NFs` da `Portal NF · Estado` e das travas: *Enviada* (com data, quem enviou e número; *Enviada com atraso* se veio na janela de atraso), *NF com erro* (quarentena), *Pendente* (vira *Em atraso* depois do prazo da NF e *Não enviada* quando a janela fecha) e *Sem valor no ciclo* (no cadastro mas fora da relação, ou com valor zero). O botão **Atualizar** relê. Cada gestor só vê as áreas da coluna J da aba Gestão: o servidor recusa qualquer outra área (Psicologia não vê Nutrição e vice-versa); o Admin vê todas.
- **Relação publicada:** depois do OK, a gestão vê o que está valendo: geral (nome no relatório e no cadastro, total, ajustes, valor final) e individual (o mesmo bloco que o profissional vê, com o detalhe). Só entram os vinculados ao cadastro. Na conferência (antes do OK) continua só o geral.
- **WhatsApp com 10 dígitos:** a conferência avisa "(fixo)" só no número do profissional (coluna D). O da contabilidade (coluna E) com 10 dígitos é aceito sem aviso; número com outra quantidade de dígitos continua com aviso "inválido" nas duas colunas.
- **WhatsApp da contabilidade (coluna E):** no AgendaZap, cada CPF é de um cliente só, e o do profissional já é dele. Por isso a contabilidade é agendada como **`Contabilidade - {nome do profissional}`**, com o telefone dela e um **CPF fictício** gerado a partir desse telefone (sempre o mesmo, inclusive nos lembretes seguintes e quando ela atende vários profissionais). Se o AgendaZap disser que o CPF fictício já existe, o sistema tenta outro, até 3 vezes. Com "Ambos" e o **mesmo número** nas colunas D e E, sai uma mensagem só, para o profissional.
- **Profissional em mais de uma área** (ex.: clínica geral que cobre ginecologia): cada área tem o seu relatório, valor, prazo, NF e quarentena. No painel aparece um bloco por área, com o nome da área em vermelho no botão de envio. Para cadastrar, **copie a linha inteira da pessoa** para a aba da outra área, com o **mesmo código (coluna I) e a mesma data de nascimento**: o login só abre as áreas em que os dois conferem (se forem diferentes, a conferência avisa). Faça isso antes do OK da área. NF enviada no botão errado, com o valor da outra área, é recusada sem quarentena, com a indicação do botão certo. Os lembretes de WhatsApp saem por área: com duas NFs pendentes, são dois.
- **Razão social no cadastro:** a cada 5 minutos, as NFs **aceitas em produção** (não as do modo teste nem as de quarentena) preenchem a coluna B da aba da área no `dados_profissionais` com a razão social do prestador lida da NF. Só célula vazia é preenchida (o que alguém digitou fica); com várias NFs, vale a mais recente. Para corrigir uma razão, edite a célula: o sistema não a sobrescreve.
- **Gestão reenviou a planilha** enquanto o profissional estava com a tela aberta: a NF conferida contra o valor antigo é recusada sem travar ("O valor do ciclo foi atualizado…"), o painel é relido e mostra o valor novo. Quem saiu do relatório vê "Sem valor a receber". Quem entrou ou mudou de valor recebe o WhatsApp "NF Disponível" da versão nova.
- **NF correta presa na quarentena** (o verificador errou, ex.: layout de prefeitura novo): corrija o verificador e use **Portal NF → Liberar NF da quarentena…** na planilha de configuração. O menu mostra os erros apontados e pede confirmação. A trava sai, o profissional envia o mesmo PDF de novo (sem cancelar a nota) e a NF passa por todas as frentes. Não apague linhas da aba `NFs` à mão nem só o PDF no Drive: apagar o PDF não destrava, e excluir a linha atrapalha o preenchimento da razão social. Fica no `Log_Gestão` como "Liberação de quarentena".
- **Número da NF de Uberaba:** é a linha de baixo, sem os zeros ("Nota: 202600 / 0000063" → `63`). O `202600` é o ano e fica de fora, então o número pode se repetir no ano seguinte. Por isso a "NF repetida" é decidida pela chave de acesso; número + CNPJ só vale quando falta a chave em uma das notas.
- **PDF escaneado (lido por imagem)** com erro ou valor ilegível: recusado sem quarentena e sem trava, pedindo o PDF original. Só o PDF digital com erro vai para a quarentena.
- **Gatilho atrasado:** ao voltar, só a rodada mais recente já vencida é criada (no dia do prazo, só o último "NF Crítico"); nada sai depois do prazo da NF; nada é enviado duas vezes.
- **Mudança de configuração no meio do ciclo:** os marcos e os horários da fila ficam congelados no OK. Trocar o modelo de cronograma não tira de cena um ciclo já publicado cuja janela ainda está aberta.
- **Registros só de log** (recusa no navegador, falha de leitura, planilha ilegível): no máximo 30 por sessão a cada 10 minutos.
