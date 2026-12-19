# Configuração do Portal NF · passo a passo

Este guia explica **o que criar, onde e em que ordem** para colocar o Portal NF no ar. O `README.md` explica como o sistema funciona; este arquivo explica como configurá-lo.

> **Estado atual: incremento 0 (fundação).** Por enquanto, configure só a **Parte A**. A Parte B lista o que vai ser pedido nos próximos incrementos, para você se planejar, mas ainda não é usado pelo código.

---

## Visão geral

```
Navegador ──► Vercel (nf-mediquo.vercel.app)      ──► Google Apps Script (Web App)  ──► Planilhas e Drive
              páginas + /api (BFF)                     um único projeto, vinculado       no Drive compartilhado
              variáveis: GAS_URL, GAS_HMAC_SECRET      à planilha de Configuração
```

São **três lugares** para configurar:

| Lugar | O que fica lá | Quem configura |
|---|---|---|
| **Google Drive compartilhado** | Planilha de Configuração (com o Apps Script), depois Estado, Logs e as pastas das NFs | Conta operacional |
| **Apps Script** (dentro da planilha de Configuração) | Código de `apps-script/`, segredo em *Script Properties*, implantação como Web App | Conta operacional |
| **Vercel** (projeto nf-mediquo) | Variáveis de ambiente `GAS_URL` e `GAS_HMAC_SECRET` | Admin da Vercel |

---

## Apps Script separado ou dentro de uma planilha?

**Dentro da planilha "Portal NF · Configuração"** (projeto *vinculado*, aberto pelo menu **Extensões → Apps Script**). É um projeto só, que faz tudo.

| Critério | Vinculado à planilha de Configuração ✅ | Separado (standalone) |
|---|---|---|
| Menus na planilha (*Recarregar configuração*, *Desbloquear CPF*, spec §4.5 e §5) | Funciona direto (`onOpen`) | Não cria menu na planilha de forma confiável |
| Onde o código fica | Junto da planilha que a gestão já edita: quem tem a planilha acha o código | Arquivo solto no Drive, fácil de perder de vista |
| Web App, gatilhos de tempo, acesso às outras planilhas por ID | Funciona | Funciona |
| `clasp` (enviar o código do GitHub) | Funciona (usa o ID do projeto) | Funciona |

Não crie um Apps Script em cada planilha. As planilhas de **Estado**, **Logs** e o **Cadastro** (`dados_profissionais`) são abertas pelo mesmo projeto, pelo ID de cada uma (isso entra no incremento 1).

---

## Parte A · Configurar agora (incremento 0)

### Pré-requisitos

- **Conta operacional** do Google Workspace (ex.: uma conta de serviço do setor, não pessoal). Tudo no Google é criado e implantado **com ela**: o Web App roda com as permissões de quem o implantou, e os gatilhos pertencem a quem os criou.
- **Drive compartilhado** onde a conta operacional seja *Administrador*.
- **Vercel no plano Pro** (limite de 4,5 MB por requisição, região `gru1`).
- Para enviar o código: **Node 22** e o **clasp** (`npm i -g @google/clasp`). Sem o clasp, dá para copiar os arquivos à mão (passo A3, alternativa).

### A1. Drive compartilhado

1. Crie (ou escolha) o Drive compartilhado, por exemplo **"Portal NF"**.
2. Dentro dele, crie a pasta **"Sistema de notas fiscais"**. É a pasta raiz das NFs (spec §11); o ID dela vai para a configuração no incremento 1.

### A2. Planilha de Configuração + projeto Apps Script

1. Logado com a **conta operacional**, crie no Drive compartilhado uma planilha chamada **`Portal NF · Configuração`**. As abas entram no incremento 1; por ora ela pode ficar vazia.
2. Na planilha: **Extensões → Apps Script**. Abre um projeto vinculado.
3. Renomeie o projeto (canto superior esquerdo) para **`Portal NF`**.
4. Em **Configurações do projeto** (ícone de engrenagem):
   - marque **"Mostrar arquivo de manifesto appsscript.json no editor"**;
   - copie o **ID do script** (você vai usar no A3).

### A3. Enviar o código para o Apps Script

**Com o clasp (recomendado):**

1. Ative a API: abra https://script.google.com/home/usersettings com a conta operacional e ligue **"Google Apps Script API"**.
2. No terminal, na raiz do repositório:
   ```bash
   clasp login                      # entre com a conta operacional
   cp apps-script/.clasp.json.example apps-script/.clasp.json
   # edite apps-script/.clasp.json e cole o ID do script em "scriptId"
   cd apps-script
   clasp push                       # responda "y" se ele perguntar sobre o manifesto
   ```
   O `clasp push` **substitui** todos os arquivos do projeto (o `Código.gs` inicial some, como deve ser). O `apps-script/.clasp.json` está no `.gitignore` e não vai para o GitHub.

**Sem o clasp (alternativa):** no editor, crie um arquivo de script para cada `.gs` de `apps-script/`, com o **mesmo nome sem a extensão** (`01_Cache`, `02_Lock`, `03_Http`, `04_Erros`, `20_Cronograma`, `71_LogTecnico`), cole o conteúdo, apague o `Código.gs` e substitua o conteúdo do `appsscript.json` pelo do repositório.

Confira no `appsscript.json` do editor: `"timeZone": "America/Sao_Paulo"` e `"runtimeVersion": "V8"`.

### A4. Segredo compartilhado (HMAC)

1. Gere um segredo forte, uma vez só:
   ```bash
   openssl rand -base64 48
   ```
   Guarde-o no cofre de senhas do setor. **Nunca** em planilha, e-mail, chat ou código.
2. No Apps Script: **Configurações do projeto → Propriedades do script → Adicionar propriedade**:

   | Propriedade | Valor |
   |---|---|
   | `GAS_HMAC_SECRET` | o segredo gerado (mínimo 32 caracteres) |

### A5. Implantar como Web App

1. No editor: **Implantar → Nova implantação**.
2. Engrenagem ao lado de "Selecionar tipo" → **App da Web**.
3. Preencha:
   - **Descrição:** `Portal NF`
   - **Executar como:** **Eu** (a conta operacional)
   - **Quem pode acessar:** **Qualquer pessoa**
4. **Implantar** e autorize os acessos pedidos (com a conta operacional).
5. Copie a **URL do app da Web**: ela termina em **`/exec`**.

"Qualquer pessoa" é necessário porque a Vercel chama o Apps Script de servidor para servidor, sem login Google. Mesmo assim, toda requisição sem a assinatura do segredo é recusada (`NAO_AUTORIZADO`). Se essa opção não aparecer, o administrador do Workspace bloqueou Web Apps públicos: peça a liberação para a conta operacional.

### A6. Variáveis de ambiente na Vercel

No projeto **nf-mediquo**: **Settings → Environment Variables**. Adicione para o ambiente **Production** (e **Preview**, se quiser que os deploys de teste também falem com o Apps Script):

| Nome | Valor |
|---|---|
| `GAS_URL` | URL do passo A5 (`https://script.google.com/macros/s/…/exec`) |
| `GAS_HMAC_SECRET` | **o mesmo** segredo do passo A4 |

Depois, **Deployments → ⋯ → Redeploy** no último deploy, para as variáveis valerem.

O BFF só aceita uma `GAS_URL` no formato `https://script.google.com/macros/s/{id}/exec`. A URL de teste (`/dev`) é recusada de propósito.

### A7. Testar a ponte

Na raiz do repositório, com Node 22:

```bash
GAS_URL='https://script.google.com/macros/s/…/exec' \
GAS_HMAC_SECRET='o-segredo' \
node tools/ping-gas.mjs
```

Esperado:

```
Ponte OK: {"pong":true,"horaServidor":"19/12/2026 16:30","horaRecebimento":"19/12/2026 16:30","fuso":"America/Sao_Paulo"}
```

A hora precisa ser a de **Brasília**. Isso confirma, de uma vez: a implantação, o segredo nos dois lados, o relógio e o fuso. Para ver os registros do lado do Google: Apps Script → **Execuções**.

---

## Atualizar o código do Apps Script depois

Quando um incremento mudar algo em `apps-script/`:

1. `cd apps-script && clasp push`
2. No editor: **Implantar → Gerenciar implantações → ✏️ (editar) → Versão: Nova versão → Implantar.**

**Não** use "Nova implantação" para atualizar: ela gera **outra URL**, e a `GAS_URL` da Vercel deixa de funcionar. Editando a implantação existente, a URL continua a mesma.

---

## Trocar o segredo (rotação)

1. Gere um novo (`openssl rand -base64 48`).
2. Troque nas **Propriedades do script** e na **Vercel** (e faça o redeploy), em sequência rápida.
3. Entre a primeira e a segunda troca, as chamadas falham com `NAO_AUTORIZADO`; nada é gravado pela metade. Faça fora do horário de prazo de NF.

---

## Problemas comuns

| Sintoma (`ping-gas` ou log da Vercel) | Causa provável | O que fazer |
|---|---|---|
| `CONFIG_INVALIDA — GAS_URL ausente ou inválida` | Variável vazia ou URL `/dev` | Use a URL `/exec` do passo A5 |
| `CONFIG_INVALIDA — GAS_HMAC_SECRET ausente ou curto` | Segredo vazio ou com menos de 32 caracteres na Vercel | Refaça A4/A6 |
| `Apps Script recusou: CONFIG_INVALIDA` | Propriedade `GAS_HMAC_SECRET` ausente no Apps Script | Refaça A4 (nome exato, sem espaços) |
| `Apps Script recusou: NAO_AUTORIZADO` | Segredos diferentes nos dois lados, ou relógio da máquina com mais de 2 min de diferença | Copie o mesmo valor nos dois; confira o relógio |
| `GAS_RESPOSTA_INVALIDA — resposta não é JSON` | O Google devolveu uma página de login: o acesso não está como "Qualquer pessoa", ou o Workspace bloqueia | Refaça A5; fale com o admin do Workspace |
| `GAS_INDISPONIVEL — HTTP 404` | ID da implantação errado ou implantação arquivada | Copie de novo a URL em *Gerenciar implantações* |
| `ERRO_INTERNO` com `ReferenceError` em *Execuções* | Faltou algum arquivo `.gs`, ou estão fora de ordem | Rode `clasp push` de novo (ou confira os nomes no editor) |
| `ERRO_INTERNO` com erro de `Intl`/`timeZone` em *Execuções* | O runtime não converteu o fuso de São Paulo | Confira `"runtimeVersion": "V8"` no manifesto e me envie o erro: o cronograma depende dessa conversão |

---

## Parte B · O que vem nos próximos incrementos (ainda não configure)

Lista para planejamento. Cada incremento traz o passo a passo exato quando for entregue.

| Incremento | Configuração prevista |
|---|---|
| **1** · Config, cadastro, login | Abas da planilha de Configuração: `Parametros`, `Templates_Email`, `Siglas`, `Particulas`, `DePara_Relatorio` (spec §4.2). Criar as planilhas **`Portal NF · Estado`** e **`Portal NF · Logs`** no Drive compartilhado. Informar ao Apps Script os IDs do Estado, dos Logs, do Cadastro e da pasta "Sistema de notas fiscais". Na Vercel: `SESSION_SECRET` (outro segredo, gerado do mesmo jeito) |
| **2** · Conferência e OK | Gatilho de continuação do OK (criado pelo menu da planilha) |
| **6** · PDFs individuais | Gatilho de tempo para o job de PDFs |
| **7** · WhatsApp | Propriedade do script `AGENDAZAP_TOKEN`. Parâmetros `agendazap.*` e `fila.*`. Gatilhos `agendarRodadas` (10 min) e `enviarFila` (1 min) |
| **8** · E-mails | Parâmetros `email.*`. Gatilho de e-mails (5 min) |

Parâmetros do cronograma que entram na aba `Parametros` no incremento 1. O código desta fundação já os valida:

| Chave | Valor atual (vigência 21–20) | Significado |
|---|---|---|
| `cronograma.modelo` | `vigencia_21_20` | ou `mes_fechado` |
| `cronograma.prazo_relatorio_dias` | `3` | dias após o fim da vigência (até 23:59) |
| `cronograma.prazo_nf_dias` | `6` | dias após o fim da vigência |
| `cronograma.prazo_nf_hora` | `18:00` | hora do prazo da NF |
| `cronograma.email_no_prazo_minutos` | `1` | minutos após o prazo para o e-mail "no prazo" |
| `cronograma.janela_atraso_hora` | `23:50` | fim da janela de atraso, no último dia do mês do prazo |
| `cronograma.email_atrasados_hora` | `23:59` | e-mail dos atrasados, mesmo dia |
| `cronograma.pagamento_dia` | `10` | dia do pagamento no mês seguinte ao fim da vigência (`15` no mês fechado) |

Horas como `18:00` devem ficar com formato **Texto simples** na planilha, para não virarem data.

---

## Onde ficam os segredos

| Segredo | Onde | Nunca em |
|---|---|---|
| `GAS_HMAC_SECRET` | Propriedades do script + Vercel | planilha, código, chat, e-mail |
| `SESSION_SECRET` (incremento 1) | Vercel | idem |
| `AGENDAZAP_TOKEN` (incremento 7) | Propriedades do script | idem |

IDs de planilhas e pastas **não** são segredos, mas só a conta operacional e a gestão devem ter acesso de edição a elas.
