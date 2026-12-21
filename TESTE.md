# Roteiro de teste do Portal NF (modo teste)

Teste do ciclo de **Dezembro/2026** (vigência 21/11 a 20/12/2026) da **Psicologia**, com o modo teste ligado. Em modo teste:

- o WhatsApp só vai para quem está na aba **Gestão** do cadastro, e só no número da coluna D;
- os e-mails ao financeiro vão para `email.alerta`, com `[TESTE]` no assunto;
- tudo o que é gravado fica separado da produção: chaves `TESTE-…` nas planilhas e pastas `[TESTE] …` no Drive;
- a tela mostra a faixa **MODO TESTE**.

Login, bloqueio por 3 tentativas e logs funcionam como na produção.

---

## 0. Antes de começar

| # | O que conferir | Como |
|---|---|---|
| 1 | Código novo no Apps Script | Os `.gs` novos e alterados colados (tabela do `CONFIGURACAO.md`: os marcados com "inc. 11" ou "alterado no 11"; dois arquivos novos, `25_Publicado` e `33_RazaoCadastro`) |
| 2 | Estrutura e testes | Rodar `instalarPortal` e depois `testarTudo`. O registro termina com **✅ 91/91 testes passaram** |
| 3 | Implantação | **Implantar → Gerenciar implantações → ✏️ → Nova versão** (mantém a URL) |
| 4 | Site atualizado | Abrir https://nf-mediquo.vercel.app/gestao/ com **Ctrl+F5**. Ao escolher a área, o texto da área de upload aparece |
| 5 | Parâmetros | `teste.ativo = sim` e `teste.deslocamento_dias = 2`. Depois, **Portal NF → Recarregar configuração** |
| 6 | De-para | `DePara_Relatorio` com as 4 linhas da Psicologia |
| 7 | Teste anterior | Se a planilha **Portal NF · Estado** tiver linhas `TESTE-2026-12|Psicologia` de outro teste, apague as linhas `TESTE-…` das abas `Ciclos`, `Valores`, `NFs`, `Travamentos`, `Fila` e `Emails` para começar do zero |

### Relógio do teste

Com `deslocamento_dias = 2`, o sistema age como se fosse 2 dias depois. Os horários do dia não mudam; só as datas.

| Marco do ciclo | Data do ciclo | Data real |
|---|---|---|
| Ciclo de Dezembro abre (aguardando relatório) | 21/12 | **19/12** |
| Prazo do relatório (OK) | 23/12 | 21/12 |
| Lembretes diários (08:00) | 22 a 26/12 | 20 a 24/12 |
| "NF Crítico" (12:00 e 16:00) | 26/12 | 24/12 |
| **Prazo da NF** (até 18:00:59) | 26/12 18:00 | **24/12 18:00** |
| E-mail "no prazo" | 26/12 18:01 | 24/12 18:01 |
| Fim da janela de atraso | 31/12 23:50 | 29/12 23:50 |
| E-mail "atrasados" (só se houver NF em atraso) | 31/12 23:59 | 29/12 23:59 |

Para ver o prazo e os e-mails sem esperar, use o **teste acelerado** (seção 6).

---

## 1. Preparar um relatório com um valor conhecido

Para testar o aceite com uma NF real do projeto, o valor de um profissional precisa bater com uma NF que você tem. A `Competência_corrigido.pdf` é do **Maycon**, NF 27, **R$ 3.330,00**. No relatório de exemplo ele tem R$ 3.360,00.

1. Abra `relatorio_horas_atual.xlsx` no Google Sheets (uma **cópia**).
2. Na aba **Maycon**, mude **E35** para que **E36** fique **R$ 3.330,00**. Por exemplo, se E35 está vazio ou zero, digite `-30`.
3. **Arquivo → Fazer download → Microsoft Excel (.xlsx)**. Esse é o arquivo do teste.

Tenha também à mão o CPF e a data de nascimento do Maycon (cadastro, aba Psicologia, sem código).

---

## 2. Gestão: conferência e OK

1. https://nf-mediquo.vercel.app/gestao/ → login da **Gabriela** → área **Psicologia**. A faixa **MODO TESTE** aparece.
2. Escolha o `.xlsx` preparado. A conferência deve mostrar:
   - **35 profissionais**, total **R$ 63.350,00** (R$ 63.380,00 − R$ 30,00);
   - Maycon com valor final **R$ 3.330,00**;
   - Clara e Ana Clara Vieira vinculadas pelo de-para;
   - avisos **sem cadastro** de Elaine, Ana Carolina, Marina Aguillar e Débora Ferreira (esta também com **valor zerado**);
   - nenhum aviso "WhatsApp E com 10 dígitos (fixo)" (ex.: Michele Barbosa): o fixo só é avisado no número do profissional (coluna D).
3. **Publicar (OK)** → **Confirmar publicação**. O toast mostra **Publicado (versão 1)**.
4. Logo abaixo aparece **Relação publicada**: versão 1, total, a tabela **Geral** e, em **Individual**, um bloco por profissional (abra o do Maycon: R$ 3.330,00 e os dias da vigência, como no painel dele).
5. A área de envio do relatório some, com a frase "Um novo envio nesta vigência só com liberação de um Admin". Saia da área e volte (ou recarregue a página): continua assim.
6. **Liberação (Admin):** entre na gestão com o seu login de Admin → Psicologia → **Relação publicada → Liberar novo envio → Confirmar liberação**. A área de envio volta, com "Novo envio liberado por um Admin". `Log_Gestão`: `Liberação de reenvio · Sucesso - publicado v1`. Não publique nada agora: a liberação fica valendo até o próximo OK (seção 5 usa).

O que conferir:

| Onde | Esperado |
|---|---|
| Estado → `Ciclos` | Linha `TESTE-2026-12|Psicologia`, `PUBLICADO`, versão 1 |
| Estado → `Valores` | 31 linhas (só os vinculados) |
| Drive | `Sistema de notas fiscais/Psicologia/[TESTE] Dezembro: 21-11-26 a 20-12-26/` com `Planilha base`; em alguns minutos, `Relatórios individuais` com um PDF por profissional |
| Logs → `Log_Gestão` | `Login`, `Upload planilha · Sucesso`, `OK · Sucesso` |
| Estado → `Fila` | 6 itens `NF Disponível`: Gabriela e Alícia (estão no relatório) + Leandro, Thamyres, Ivan e Natália. Em até 3 minutos ficam `ENVIADO`, com o ID do AgendaZap, 2 por minuto (30 s entre um e outro). Os 6 recebem o WhatsApp. Item em `ERRO` (ex.: CPF já cadastrado no AgendaZap) mostra o motivo na coluna L, o telefone na R e o nome na S |

---

## 3. Profissional: casos de recusa (nada trava)

Faça login em https://nf-mediquo.vercel.app/ como **Gabriela → Psicologia → Profissional**. O painel mostra **Envie sua NF até 26/12/2026 18:00** (data do ciclo) e o valor dela, **R$ 2.635,00**, com os dias da vigência.

| # | Envie | Esperado na tela | `Log_Psicologia` (Resultado) |
|---|---|---|---|
| 3.1 | Um PDF qualquer que não seja NF | "O arquivo não parece uma NFS-e…" | `Recusado - arquivo não é NFS-e` |
| 3.2 | `NF_cancelada.pdf` | "Este PDF é de uma NF cancelada. Envie a nota válida." | `Recusado - NF cancelada` |
| 3.3 | `exemplos/11_escaneada_cnpj_cep_errados.pdf` (do repositório) | "Não foi possível conferir a nota com segurança. Envie o PDF original…" | `Recusado - revisar (…)` |

Depois de cada envio, o painel continua com o upload liberado: nada foi para a quarentena.

---

## 4. Quarentena, trava e cancelada (Maycon)

Saia e entre como **Maycon → Psicologia → Profissional** (ou **Contabilidade**, para ver a coluna "Quem" mudar no log). O painel mostra **R$ 3.330,00**.

| # | Envie | Esperado |
|---|---|---|
| 4.1 | `Competência_errada.pdf` (NF 26, competência 26/10, emitida em 25/11) | "A NF ficou em quarentena. Veja acima o que está errado e o que fazer." O painel passa a pedir **a NF 26 cancelada** e mostra o bloco **"O que está errado na NF 26"**: cada erro numerado ("1 - Erro na competência (mês do serviço)"), com "Como está na sua nota" e "Como é o correto", e o passo a passo. **Recarregue a página (F5)**: o bloco continua lá. Log: `Falha - Competência` (ou com mais frentes, se houver). Drive: `Quarentena/QUARENTENA - MAYCON - NF 26 - ….pdf`. Estado → `Travamentos`: uma linha ativa; `NFs`: coluna `Erros (JSON)` preenchida |
| 4.2 | `Competência_corrigido.pdf` (ainda travado) | "Este arquivo não é uma NF cancelada." Log: `Recusado - não é cancelada`. Continua travado |
| 4.3 | `NF_cancelada.pdf` | "NF 26 cancelada recebida. Agora envie a nota correta." O bloco de erros some. Log: `Sucesso - cancelada (destrava NF 26)`. Drive: `CANCELADA - NF 26 - ….pdf` na Quarentena |
| 4.4 | `Competência_corrigido.pdf` | **NF recebida**. Log: `Sucesso`. Drive: `Notas fiscais/MAYCON - NF 27 - 3.330,00.pdf`. A partir daqui o Maycon sai da fila de lembretes |
| 4.5 | `Competência_corrigido.pdf` de novo | Sem upload na tela (NF já recebida). Se outra aba ainda tinha o upload aberto: "Já existe NF recebida neste ciclo." |

**NF de outra pessoa:** entre como **Gabriela** e envie `Competência_corrigido.pdf`. Esperado: recusa **sem travar**. Log: `Recusado - NF repetida`.

**Dois envios ao mesmo tempo (opcional):** dois navegadores, Maycon como Profissional e como Contabilidade, enviando ao mesmo tempo. Só o primeiro é aceito; o segundo vê "Já existe NF recebida neste ciclo." e nada trava.

---

## 5. Relatórios da agenda e ajustes manuais (só conferência)

O ciclo de Dezembro da Psicologia já foi publicado no v1. Aqui só se confere a leitura do v2/v3 e o componente de ajustes. **Não clique em Publicar** nesta seção: seria um reenvio. A conferência só abre com o novo envio liberado pelo Admin (passo 6 da seção 2); sem a liberação, a área de envio não aparece.

1. Em `Parametros`: `modelo_relatorio.Psicologia = v3_so_geral` e `ajuste_manual.Psicologia = sim`. **Portal NF → Recarregar configuração**. Recarregue a página da gestão.
2. Gestão → Psicologia → escolha `relatorio_horas_futuro_geral.csv`. Esperado:
   - **31 profissionais**, total **R$ 8.130,00**;
   - todos vinculados (29 pela regra do nome + Clara Corrêa e Eduarda Fernandes pelo de-para).
3. Abra **Ajustes manuais**:
   - escolha **Alicia Rodrigues**, **Adição**, `50,00`, justificativa `Palestra` → **Adicionar ajuste**. A conferência é refeita: total **R$ 8.180,00** e Alicia com valor final **R$ 365,00**;
   - tente uma subtração maior que o valor final, ou sem justificativa: a tela recusa com a mensagem;
   - **Remover** volta ao total de R$ 8.130,00.
4. v2: `modelo_relatorio.Psicologia = v2_geral_mais_individual`, recarregar a configuração e a página. Renomeie `relatorio_horas_futuro_individual.csv` para `0ac802ee-a15a-171c-81a1-5aebafe10007.csv` e escolha **os dois arquivos juntos** (geral + individual). Esperado: Alicia com 3 linhas de detalhe e R$ 315,00; aviso "Sem relatório individual" para os outros 30.
5. **Volte a configuração:** `modelo_relatorio.Psicologia = v1_atual` e `ajuste_manual.Psicologia = nao`. **Recarregar configuração**.

Para testar o ajuste da **Clínica geral** (Pega Plantão) de ponta a ponta, é preciso um relatório do Pega Plantão com vigência **21/11/2026~20/12/2026**. O arquivo de exemplo é de agosto/setembro e a conferência bloqueia por vigência diferente, como deve.

---

## 6. Teste acelerado: prazo, atraso, fechamento e e-mails

Cada mudança de `teste.deslocamento_dias` pede **Recarregar configuração**. Os marcos do ciclo ficaram congelados no OK; só o relógio anda.

| Passo | `deslocamento_dias` (a partir de 19/12 à noite) | Relógio do ciclo | Esperado |
|---|---|---|---|
| 6.1 | `7` | 26/12 à noite (depois das 18:01) | Painel da Gabriela em **vermelho**: "Prazo encerrado em 26/12/2026 18:00". Em até 5 min chega em `email.alerta` o **`[TESTE] Relatório e notas fiscais - Psicologia…`** com a planilha base, os PDFs individuais num único ZIP e a NF do Maycon (anexo à parte). No corpo, a lista de pendentes. Nenhum WhatsApp novo |
| 6.2 | `7` | — | Envie uma NF pela Gabriela (se tiver a dela, de R$ 2.635,00): aceita com log **`Sucesso - atraso`**, em `Notas fiscais/Atrasadas/` |
| 6.3 | `13` | 01/01/2027 | Painel: "Aguarde a finalização do relatório financeiro". Upload fechado. Se houve NF em atraso, chega o e-mail **`[TESTE] [ATRASADOS] …`** |

**6.4 — Simular o e-mail de atrasados (sem precisar de outra NF).** Serve para ver assunto, corpo e anexos do `[ATRASADOS]` quando você só tem uma NF (já usada no envio no prazo). Não grava nada (o e-mail real do ciclo continua pendente), não dispara WhatsApp e vai só para `email.alerta`, com `[SIMULAÇÃO]` no assunto.

1. No editor do Apps Script, abra `91_SimulacaoEmail.gs` e edite `SIMULACAO_EMAIL`: `area` (ex.: `'Psicologia'` ou `'Clínica geral'`), `nfUrl` (link do PDF no Drive, ou `''` para sair sem NF) e, se quiser, `profissionais` (nomes que farão o papel de atrasados; vazio = o primeiro em ordem alfabética).
2. Salve, selecione `simularEmailAtrasados` → **Executar**.
3. Chega em `email.alerta`: planilha base + ZIP `… - atrasados.zip` com o PDF individual dos escolhidos + a NF (se informada). Os escolhidos saem da lista de pendentes do corpo.

Usa o ciclo publicado mais recente da área no modo atual (`teste.ativo`). O PDF do Drive precisa estar acessível para a conta dona do script.

Para conferir o corte exato (18:00:59 no prazo, 18:01:00 em atraso), confie nos testes automáticos (`testarTudo`, suíte "Casos de borda"): o relógio do teste anda em dias inteiros.

---

## 7. Razão social no cadastro (só produção)

As NFs do modo teste **não** preenchem o cadastro. Depois de liberar a produção, na primeira NF aceita de cada profissional: em até 5 minutos a coluna **B** (Razão social) da linha dele, na aba da área do `dados_profissionais`, recebe a razão social do prestador lida da NF. Célula já preenchida não é alterada. O log técnico (Execuções → `gatilhoCincoMinutos`) mostra `razões sociais conferidas no cadastro` com quantas foram gravadas.

---

## 8. Encerrar o teste

1. `teste.ativo = nao` e `teste.deslocamento_dias = 0` → **Recarregar configuração**. A fila de teste para na hora: os itens `TESTE-…` não são mais lidos.
2. Os registros `TESTE-…` podem ficar (são ignorados) ou ser apagados à mão. As pastas `[TESTE] …` do Drive também.
3. A produção do mesmo ciclo começa do zero: o OK real da Psicologia publica a versão 1 de produção, e todos com valor recebem o WhatsApp.

## Se algo não sair como esperado

Me envie:
- a linha do log, que tem o **ID de correlação** (coluna G);
- a mensagem da tela;
- se for erro de sistema, a linha de `Log_Falhas_Sistema`.
