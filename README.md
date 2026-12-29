# NF · MediQuo

Repositório do **Portal Financeiro de NF** (em construção, ver seção abaixo) e do **Verificador de NF**, publicado em `/verificador/` (https://nf-mediquo.vercel.app/verificador/).

## Verificador de NF

Webapp 100% front-end que confere se as notas fiscais de serviço (NFS-e) foram emitidas para o **tomador correto** — MEDIQUO SAUDE CONECTADA LTDA, CNPJ 38.545.772/0001-81, Rua Santa Rita Durão, 20, Sala 801, Funcionários, Belo Horizonte/MG, CEP 30140-110 —, se a **competência** está no mesmo mês da emissão da NFS-e, se as **retenções federais** (PIS, COFINS, CSLL e IRRF = 6,15%) estão corretas e se o **ISS está retido** quando o prestador é de Belo Horizonte/MG.

O profissional arrasta vários PDFs de uma vez e recebe, para cada arquivo, o status **Sem erro**, **Erro encontrado em …**, **Revisar** ou **Falha**, com o detalhe campo a campo (esperado × encontrado). Os PDFs **nunca saem do navegador**.

---

## Deploy (GitHub + Vercel)

1. Suba o conteúdo desta pasta para um repositório no GitHub.
2. Na Vercel: **Add New → Project → Import** o repositório.
3. Framework Preset: **Other**. Sem build command, sem output directory (raiz).
4. Deploy. Os cabeçalhos de segurança (CSP etc.) vêm do `vercel.json`.

Para testar localmente: `npx serve .` (ou qualquer servidor estático) e abra `http://localhost:3000/verificador/`. Abrir o `verificador/index.html` direto pelo `file://` não funciona (módulos ES exigem HTTP).

Diagnóstico: acrescente `?debug=1` à URL para logs detalhados no console (dados numéricos sensíveis são mascarados).

---

## Portal Financeiro de NF (em construção)

**Como configurar: ver [`CONFIGURACAO.md`](CONFIGURACAO.md).**

Especificação: `docs/fase1-proposta-portal-financeiro.md` (projeto "Verificador NF"), implementada em incrementos (seção 17). Estado: **incrementos 0 a 10, completos** (conferência e OK, painel por situação, envio da NF com as 5 frentes, quarentena/trava/cancelada, PDFs individuais, fila do AgendaZap, e-mails, casos de borda, modelos v2/v3 da agenda e ajustes manuais), com **modo teste**.

```
apps-script/                 Backend (Web App + Sheets/Drive/AgendaZap/e-mail). Arquivos .gs colados no projeto
                             vinculado à planilha "Portal NF · Configuração". Fora do deploy da Vercel.
apps-script/34_LiberarQuarentena.gs  Menu "Liberar NF da quarentena…": NF correta recusada por engano (sem cancelar a nota).
apps-script/90_Testes.gs     Testes: rodar testarTudo() no editor do Apps Script.
apps-script/91_SimulacaoEmail.gs  Simulação do e-mail de atrasados: rodar simularEmailAtrasados() (ver TESTE.md, 6.4).
assets/js/config/portal.js   Configuração pública (URL /exec do Web App). Sem segredos.
assets/js/portal/            Profissional: login, "Quem está acessando?", painel, envio da NF. Entrada: app-profissional.js.
assets/js/portal/pacote/     Pacote cifrado no IndexedDB (login e painel sem esperar o servidor).
assets/js/gestao/            Gestão: área, relatório (conferência e OK), envio de NF, relação publicada, desbloqueio. Entrada: app-gestao.js.
assets/js/relatorio/         Leitores de .xlsx e .csv sem biblioteca, adaptadores (v1, Pega Plantão, v2, v3) e ajustes manuais.
assets/js/validation/        5 frentes da NF (as 4 do verificador + valor), metadados, NFS-e e cancelada.
index.html · gestao/index.html  Páginas do profissional e da gestão.
```

O navegador chama o Web App direto (sem funções na Vercel e sem segredos na Vercel).

**Desempenho:** ao abrir a página, o navegador lê do IndexedDB um pacote com um registro **cifrado** por pessoa (PBKDF2 da credencial → identificador + chave AES-GCM) e pergunta ao servidor, em paralelo, se há versão nova. O login e o painel abrem no navegador em ~100 ms; o login no servidor (sessão, bloqueio, log) roda em segundo plano e é a autoridade. Quem não sabe a credencial não acha nem lê nenhum registro. O pdf.js é pré-carregado quando o envio da NF aparece.

**Sessão:** como o Apps Script não emite cookie `HttpOnly`, a sessão é um token aleatório de 256 bits guardado no `CacheService` do servidor (30 min de inatividade, 8 h no máximo, logout apaga). O navegador guarda só o token, no `sessionStorage` da aba. Toda ação reconfere a pessoa e a área no cadastro atual.

---

## Como funciona

```
PDF ──► file-guard (extensão, tamanho, assinatura %PDF-)
    ──► pdf.js: texto digital por página, reconstruído em linhas (x/y)
         └─ página sem texto (escaneada)? ──► render em canvas ──► limpeza (fundo cinza → branco,
            linhas da grade apagadas; core/image-preprocess.js) ──► Tesseract.js (por)
         └─ cada linha guarda também a posição x das colunas (rótulo × valor em grade)
    ──► recorte da seção do TOMADOR (cabeçalho de início/fim)
    ──► verificações por campo + competência × emissão
         + retenções federais + ISS (retido só p/ prestador BH) ──► veredito
```

| Campo | Obrigatório | Como é verificado |
|---|---|---|
| Razão social | sim | Busca aproximada (Levenshtein) por "MEDIQUO SAUDE CONECTADA" |
| CNPJ | sim | Sequência de dígitos da seção (imune a máscara/espaços); detecta CPF e CNPJ alfanumérico |
| Endereço | sim | Busca aproximada por "SANTA RITA DURAO" (expande "R.", "Sta") |
| Município | sim | "BELO HORIZONTE" ou código IBGE 3106200 |
| Número | se existir | Número logo após o logradouro ou após o rótulo "Número" |
| Complemento | se existir | Token "801" (Sala 801, SL 801…) |
| Bairro | se existir | "Funcionários" / "Funcionarios" |
| UF | se existir | Token "MG"; acusa outra UF junto ao rótulo ou município |
| CEP | se existir | 30140-110, 30.140-110 ou 30140110 |
| Competência | sim | Mesmo mês/ano da data de emissão da NFS-e (o dia pode diferir) — ver abaixo |
| PIS · COFINS · CSLL · IRRF | se destacados | 0,65% · 3% · 1% · 1,5% do valor do serviço — ver abaixo |
| Retenções federais (total) | sim* | 6,15% do valor do serviço (*não se aplica a optante do Simples Nacional) |
| ISS retido | sim | Prestador com endereço em Belo Horizonte/MG → ISS retido pelo tomador; qualquer outro município → ISS **não** retido |

**Status por campo:** `ok`, `erro` (divergente), `alerta` (grafia diferente ou leitura OCR inconclusiva → "Revisar") e `ausente` (campo opcional não informado — neutro).

### Competência × emissão

| Competência da NFS-e | Data e hora da emissão da NFS-e | Resultado |
|---|---|---|
| 21/09/2026 | 21/09/2026 16:22:09 | Sem erro |
| 20/09/2026 | 21/09/2026 12:21:05 | Sem erro |
| 21/08/2026 | 21/09/2026 16:22:09 | **Erro** |

Metodologia (`validation/date-fields.js`): reconhece todas as datas do documento (`dd/mm/aaaa`, `mm/aaaa`, `aaaa-mm-dd`, `setembro/2026`) e classifica cada uma pelas palavras que a antecedem — na mesma coluna, na coluna vizinha ou, em layouts em grade (DANFSe), na linha de cima (mesma coluna ou mesma ordem). Rótulos reconhecidos: "Competência da NFS-e", "Competência", "Data do fato gerador", "Data e Hora da emissão da NFS-e", "Emissão da NFS-e", "Data de emissão", "Emitida em" e variações. A emissão da DPS/RPS e o "Local de emissão" são descartados.

- **Emissão não localizada:** a competência é comparada com o **mês atual** (em outubro, precisa ser `xx/10`).
- **Competência não localizada:** "Revisar".
- **Leitura por OCR com mês divergente:** "Revisar" (o OCR pode trocar dígitos), não "Erro".

### Retenções federais (frente 3)

Referência: planilha `Cálculo_Impostos.xlsx`. Os valores esperados são calculados em centavos sobre o **valor do serviço** e arredondados ao centavo.

| NF de R$ 1.000,00 | PIS 0,65% | COFINS 3% | CSLL 1% | IRRF 1,5% | Total 6,15% | Líquido |
|---|---|---|---|---|---|---|
| Esperado | R$ 6,50 | R$ 30,00 | R$ 10,00 | R$ 15,00 | R$ 61,50 | R$ 938,50 |

- **Tributos separados:** cada tributo retido tem de bater com a sua alíquota. Reter só parte de PIS, COFINS e CSLL = erro.
- **Retenção em soma:** basta o total ("Retenções Federais") bater 6,15%. Havendo separados **e** total, ambos são conferidos.
- **DANFSe Nacional — aprovação automática:** "Descrição Contrib. Sociais - Retidas: **0 - PIS/COFINS/CSLL Não Retidos**" aprova a nota na análise de impostos, qualquer que seja o prestador. Ex.: `ISS_corrigido.pdf`.
- **DANFSe Nacional com retenção:** o retido aparece somado em "Contribuições Sociais - Retidas" (conferido como 4,65% = 0,65 + 3 + 1), mais o IRRF. Os campos "PIS/COFINS - Débito Apuração Própria" são o valor recolhido pelo próprio prestador (não retido) e não entram na conta.
- **Prefeitura de Uberaba:** o retido aparece somado em "PIS/COFINS/CSLL Retido" (4,65%), mais o IR. "PIS Próprio" e "COFINS Próprio" não são retenção e não entram na conta.
- **Não retido:** a nota é aceita como está (regra da MediQuo, qualquer regime). Vale para a nota inteira ou só para um grupo: PIS/COFINS/CSLL ou IRRF.
- **Tolerância:** 1 centavo por tributo (arredondamento × truncamento do emissor); 2 centavos em somas. O total também é aceito quando é exatamente a soma dos tributos destacados e todos estão corretos.
- **Valor do serviço não localizado** ou **nenhum campo de retenção localizado:** "Revisar".

| Exemplo | Resultado |
|---|---|
| `Imposto_Errado.pdf` — base R$ 660,00, COFINS R$ 6,60 (1%), total R$ 27,39 | **Erro** em COFINS (esperado R$ 19,80) e Retenções federais (esperado R$ 40,59) |
| `Imposto_Corrigido.pdf` — COFINS R$ 19,80, total R$ 40,59 | Impostos sem erro |

### ISS retido (frente 4)

A regra depende do endereço do **prestador** (nome do município ou código IBGE 3106200 na seção do prestador):

- **Belo Horizonte/MG:** o ISS **tem de estar retido**. Não retido = erro.
- **Qualquer outro município:** o ISS **não pode estar retido**. Retido = erro.
- **Campo de retenção não localizado**, município não lido ou divergência em leitura por OCR: "Revisar".

- A seção do prestador vai do cabeçalho do prestador até o início da seção do tomador — o endereço da MediQuo (também em BH) nunca é confundido com o do prestador.
- Formatos de retenção reconhecidos: "Retenção do ISSQN: Não Retido / Retido pelo Tomador" (DANFSe), "ISSQN a Reter ( ) Sim (X) Não", "ISS Retido (R$)" com valor, e a frase "o ISSQN … foi retido pelo Tomador".

| Exemplo | Resultado |
|---|---|
| `ISS_errado.pdf` — prestador em BH, "Não Retido" | **Erro** em ISS retido |
| `ISS_corrigido.pdf` — prestador em BH, "Retido pelo Tomador" | Sem erro |
| `Tomador_errado.pdf` — prestador em Uberaba, ISS retido | **Erro** em ISS retido (além do tomador) |
| `Competência_corrigido.pdf` — prestador em Congonhas, "Não Retido" | Sem erro |

### Rótulo × valor em layouts em grade

Os valores de impostos ficam em tabelas (rótulo numa linha, valor na de baixo). Cada linha reconstruída guarda a posição horizontal das colunas, e o valor é a célula logo abaixo **na mesma faixa horizontal do rótulo** (`validation/labeled-values.js`). Isso funciona mesmo quando uma célula está vazia (Santos: 10 rótulos × 9 valores) ou quando o título da seção ocupa a primeira coluna (DANFSe). No OCR as posições são aproximadas, então vale a ordem da coluna.

Layouts testados: DANFSe do Padrão Nacional (rótulos em grade, valor na linha de baixo) e NFS-e da Prefeitura de BH (rótulo e valor na mesma linha). A pasta `exemplos/` traz PDFs sintéticos (dados fictícios) cobrindo acertos, erros e notas escaneadas.

---

## Manutenção

| Quero… | Arquivo |
|---|---|
| Alterar os dados oficiais do tomador | `assets/js/config/tomador.js` |
| Suportar um novo layout/rótulo de prefeitura | `assets/js/config/layout-terms.js` |
| Reconhecer um novo rótulo de competência/emissão | `DATE_LABEL_TERMS` em `assets/js/config/layout-terms.js` |
| Alterar alíquotas, tolerância ou o município do ISS retido | `assets/js/config/tributos.js` |
| Reconhecer um novo rótulo de imposto, valor do serviço, ISS ou Simples | `VALUE_LABELS` em `assets/js/config/layout-terms.js` |
| Ajustar limites (nº de arquivos, tamanho, páginas de OCR, tolerância) | `assets/js/config/app.js` |

### Atualizar a versão do pdf.js ou do Tesseract.js

1. Altere a URL no import map do `verificador/index.html` **e** os recursos auxiliares em `config/app.js`.
2. Recalcule o hash SRI da biblioteca:
   `curl -s <URL> | openssl dgst -sha384 -binary | openssl base64 -A`
   e atualize o campo `integrity` do import map.
3. Recalcule o hash CSP do import map: `node tools/import-map-hash.mjs` e substitua o `sha256-…` em `script-src` no `vercel.json`.

Se o passo 3 for esquecido, a página não carrega (a CSP bloqueia o import map) — falha segura.

---

## Estrutura

```
index.html                     Portal: login do profissional (painel completo no incremento 3)
gestao/index.html              Portal: login da gestão e desbloqueio de CPF (Admin)
verificador/index.html         Verificador: página + import map (versões fixas + SRI)
vercel.json                    CSP e cabeçalhos de segurança
assets/css/style.css           Design system (base: style.css de referência)
assets/js/
  main.js                      Inicialização e ligação dos componentes
  app/store.js                 Estado em memória dos arquivos
  app/processor.js             Fila sequencial de análise
  config/                      Dados do tomador, vocabulário dos layouts, limites
  core/                        Leitura de PDF, OCR, normalização, datas, logs, retry, erros
  validation/                  Seções do tomador/prestador, regras por campo, competência,
                               retenções federais, ISS retido, veredito
  ui/                          Tema, toast, upload, resumo, cartões, dados de referência
  export/csv-export.js         Relatório CSV (Excel pt-BR)
tools/import-map-hash.mjs      Gera o hash CSP do import map
exemplos/                      PDFs de teste (não vão para o deploy)
demo/index.html                Demonstração para reunião (/demo/): telas reais do portal e da gestão
                               com servidor simulado (assets/js/demo/, assets/css/demo.css). Dados fictícios,
                               nada é enviado. Roteiro de 22 passos; teclas ← → navegam, H oculta o roteiro.
apresentacao/index.html        Apresentação do processo ao financeiro (/apresentacao/): 11 cenas, setas ← → navegam.
                               Telas e verificador reais com dados fictícios (assets/js/apresentacao/,
                               assets/css/apresentacao.css). O simulador gera um PDF e passa pelo `analisarNf`.
```

---

## Segurança

- **Processamento local:** nenhum PDF ou dado extraído é enviado ou armazenado; ao fechar a aba, tudo some.
- **Sem XSS:** nome de arquivo e texto do PDF entram no DOM apenas via `textContent`.
- **CSP restritiva** (`default-src 'none'`), apenas `self`, jsDelivr e Google Fonts; `frame-ancestors 'none'`.
- **Supply chain:** versões fixas e SRI (import map `integrity`) para pdf.js e Tesseract.js.
- **pdf.js endurecido:** `isEvalSupported: false` (mitiga CVE-2024-4367), XFA desativado.
- **CSV seguro:** células iniciadas por `= + - @` são neutralizadas (CSV injection).
- **Logs** sem conteúdo das notas; sequências numéricas longas mascaradas.

> Esta é uma ferramenta de **autoconferência** para o profissional. Por rodar no navegador, ela não é um controle fiscal: se a verificação precisar **bloquear** o envio de notas (ex.: no fluxo de pagamento), a mesma regra deve ser executada também no servidor (ex.: Apps Script recebendo o PDF), pois validações no cliente podem ser contornadas.

## Limitações conhecidas

- Lê até 5 páginas por PDF e aplica OCR em no máximo 2 (configurável).
- Um PDF com várias notas é avaliado pela primeira seção de tomador encontrada (e pela primeira competência/emissão e primeiros valores de impostos).
- Em notas escaneadas, tabelas de impostos podem ser fragmentadas pelo OCR: divergências e campos não lidos viram "Revisar". Município do prestador não lido pelo OCR também vira "Revisar" na regra do ISS.
- Os PDFs sintéticos de `exemplos/` não têm campos de impostos nem de ISS: neles essas duas regras aparecem como "Revisar". Use as notas reais anexadas ao projeto como referência das frentes 3 e 4.
- OCR depende da qualidade do escaneamento; leituras duvidosas viram "Revisar", não "Sem erro".
- O fallback "mês atual" usa o relógio do computador do profissional: uma nota de setembro conferida em outubro **sem data de emissão legível** aparece como erro.
- Primeira nota escaneada da sessão baixa o modelo de OCR (~1,4 MB, depois fica em cache no navegador).
