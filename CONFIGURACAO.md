# Configuração do Portal NF

Três passos no Google e um conferido no GitHub. Não há segredos nem variáveis de ambiente na Vercel.

## 1. Planilha e projeto Apps Script

1. Com a **conta operacional**, crie no Drive compartilhado a planilha **`Portal NF · Configuração`** (as abas entram no incremento 1).
2. Na planilha: **Extensões → Apps Script**. É o único projeto do sistema: as outras planilhas serão abertas por ID por ele.
3. Em **Configurações do projeto** (engrenagem), marque **"Mostrar arquivo de manifesto appsscript.json no editor"**.

## 2. Colar o código

No editor, crie um arquivo de script para cada `.gs` da pasta `apps-script/` (botão **+ → Script**), com o mesmo nome sem a extensão, e cole o conteúdo:

| Arquivo | Conteúdo |
|---|---|
| `01_Cache` | Cache (CacheService) |
| `02_Lock` | Exclusão mútua (LockService) |
| `03_Http` | Entrada do Web App (`doPost`, `doGet`) |
| `04_Erros` | Erros e mensagens seguras |
| `20_Cronograma` | Cronograma do ciclo |
| `71_LogTecnico` | Log técnico |
| `90_Testes` | Testes (`testarTudo`) |

Apague o `Código.gs` inicial e substitua o conteúdo do `appsscript.json` pelo do repositório (fuso `America/Sao_Paulo`, V8).

Propriedades do script: **nenhuma** por enquanto. Se existir `GAS_HMAC_SECRET` de testes anteriores, apague.

## 3. Testar no Apps Script

No menu de funções do editor, selecione **`testarTudo`** e clique em **Executar**.

- Deu certo: o registro de execução termina com **`✅ 20/20 testes passaram`**.
- Deu errado: cada falha aparece com **`❌`**, o caso e o valor esperado × obtido. Me envie essas linhas.

## 4. Implantar e conferir a URL

1. **Implantar → Nova implantação → App da Web**: executar como **Eu**, acesso **Qualquer pessoa**.
2. Abra a URL `/exec` no navegador. Deve aparecer um JSON com `"pong":true` e a hora de Brasília.
3. Confira se essa URL é a mesma de `assets/js/config/portal.js` no GitHub. Se não for, edite a linha `gasUrl` direto no GitHub e faça o commit.

**Para atualizar o código depois:** cole os arquivos novos, rode `testarTudo` e use **Implantar → Gerenciar implantações → ✏️ → Versão: Nova versão → Implantar**. Assim a URL não muda. "Nova implantação" cria outra URL.
