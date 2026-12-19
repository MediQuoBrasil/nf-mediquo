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
| `01_Cache` | Cache (CacheService) | inc. 0 |
| `02_Lock` | Exclusão mútua (LockService) | inc. 0 |
| `03_Http` | Entrada do Web App (`doPost`, `doGet`) e ações | inc. 0 (alterado no 1) |
| `04_Erros` | Erros e mensagens seguras | inc. 0 (alterado no 1) |
| `05_Texto` | Normalização de texto | inc. 1 |
| `10_Cadastro` | Leitura e índice do cadastro | inc. 1 |
| `11_Auth` | Login, "Quem está acessando?", desbloqueio | inc. 1 |
| `12_Bloqueio` | Bloqueio após 3 falhas | inc. 1 |
| `13_Sessao` | Sessão (token no servidor) | inc. 1 |
| `20_Cronograma` | Cronograma do ciclo | inc. 0 |
| `70_LogNegocio` | Logs na planilha "Portal NF · Logs" | inc. 1 |
| `71_LogTecnico` | Log técnico | inc. 0 |
| `80_Gatilhos` | Gatilhos `onChange` | inc. 1 |
| `81_Menu` | Menu "Portal NF" na planilha | inc. 1 |
| `82_Instalacao` | `instalarPortal` | inc. 1 |
| `90_Testes` | Testes (`testarTudo`) | inc. 0 (alterado no 1) |

Apague o `Código.gs` inicial e substitua o conteúdo do `appsscript.json` pelo do repositório (fuso `America/Sao_Paulo`, V8).

Propriedades do script: **nenhuma** por enquanto.

## 3. Instalar a estrutura

No menu de funções do editor, selecione **`instalarPortal`** e clique em **Executar**. Na primeira vez o Google pede autorização (planilhas, Drive e gatilhos): autorize com a conta operacional.

A função pode ser rodada de novo a qualquer momento: ela só cria o que falta e nunca sobrescreve um valor. Ela:

- cria na planilha de configuração as abas `Parametros`, `Templates_Email`, `Siglas`, `Particulas` e `DePara_Relatorio` (já com as duas linhas da Psicologia);
- preenche `Parametros` com os valores da especificação, incluindo `modelo_relatorio.{Área}` e `ajuste_manual.{Área}` para cada aba do cadastro (Clínica geral = `pega_plantao` / `sim`; demais = `v1_atual` / `nao`);
- cria **`Portal NF · Estado`** (aba `Bloqueios`) e **`Portal NF · Logs`** (`Log_{Área}`, `Log_Gestão`, `Log_Falhas_Sistema`) na mesma pasta da configuração e grava os IDs em `Parametros`;
- acha ou cria a pasta **`Sistema de notas fiscais`** ao lado e grava o ID em `drive.raiz_id`;
- instala os gatilhos que limpam o cache quando a configuração ou o cadastro mudam;
- valida tudo. O registro de execução termina com **`✅ Configuração válida`** ou com **`❌ Configuração inválida: {motivo}`**.

Confira em `Parametros`:

- `planilha.cadastro_id`: vem preenchido com o ID do `dados_profissionais`. Troque se for outro.
- `email.alerta`: vem com o e-mail da conta operacional. Inclua os e-mails do Admin, separados por `;`.

Depois de abrir de novo a planilha de configuração aparece o menu **Portal NF**: *Recarregar configuração*, *Desbloquear CPF…* e *Instalar / atualizar estrutura*.

**Admin.** Admin é quem tem `Admin` na coluna J da aba **Gestão** do cadastro **e** CPF e data de nascimento preenchidos. A linha "Admin" de hoje não tem CPF e é ignorada. Para alguém desbloquear CPFs pela tela `/gestao/`, coloque `Admin` na coluna J da linha dessa pessoa. O menu da planilha funciona para quem edita a planilha de configuração.

## 4. Testar no Apps Script

Selecione **`testarTudo`** e clique em **Executar**.

- Deu certo: o registro de execução termina com **`✅ 42/42 testes passaram`**.
- Deu errado: cada falha aparece com **`❌`**, o caso e o valor esperado × obtido. Me envie essas linhas.

O teste de bloqueio cria uma planilha temporária ("Portal NF · teste (apagar)") e a manda para a lixeira no fim. Os outros não tocam nas planilhas reais.

## 5. Implantar e conferir a URL

1. **Implantar → Gerenciar implantações → ✏️ → Versão: Nova versão → Implantar** (mantém a URL). Na primeira implantação: **Implantar → Nova implantação → App da Web**, executar como **Eu**, acesso **Qualquer pessoa**.
2. Abra a URL `/exec` no navegador. Deve aparecer um JSON com `"pong":true` e a hora de Brasília.
3. Confira se essa URL é a mesma de `assets/js/config/portal.js` no GitHub. Se não for, edite a linha `gasUrl` direto no GitHub e faça o commit.

## 6. Testar o login no site

- **Profissional:** https://nf-mediquo.vercel.app/ → CPF (+ código) e nascimento `ddmmaaaa` (+ código) → área, se tiver mais de uma → "Quem está acessando?". O login entra no `Log_{Área}` com Profissional/Contabilidade.
- **Gestão:** https://nf-mediquo.vercel.app/gestao/ → login da aba Gestão → escolha da área. O Admin vê a lista de CPFs bloqueados e desbloqueia com dois cliques.
- **Bloqueio:** 3 tentativas erradas seguidas com um CPF do cadastro → "Acesso bloqueado. Procure a gestão." até um Admin desbloquear (tela de gestão ou menu da planilha).
- **Configuração inválida:** apague um valor obrigatório em `Parametros` (ex.: `fila.inicio_diario`) → o login mostra "Sistema temporariamente indisponível." Desfaça e use *Portal NF → Recarregar configuração*.

**Para atualizar o código depois:** cole os arquivos novos, rode `instalarPortal` e `testarTudo` e publique uma **Nova versão** da implantação existente. "Nova implantação" cria outra URL.
