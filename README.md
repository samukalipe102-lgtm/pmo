# Central de Solicitações 0800 – PMO

Aplicação **desktop (Electron)** que reproduz um portal corporativo legado (estilo SAP Web / BS Finanças) para o operador do PMO abrir e concluir chamados dos **14 serviços**, usar a **Pricing Tool**, consultar a **Base de Conhecimento** e trocar e-mails reais via **Gmail API (OAuth 2.0)**.

> Não é o sistema oficial de nenhuma empresa e não acessa SAP/Salesforce/ServiceNow reais. As "demandas de Gerentes/Sócios" são **conteúdo de treinamento gerado pelo sistema** (via IA Gemini, nível gratuito), com envio **real** por e-mail quando o Gmail está conectado.

## Arquitetura

- **Electron** (`electron/main.cjs`) — processo principal em CommonJS; abre a janela Chromium.
- **Servidor embutido** (`server/`) — Express + SQLite (`better-sqlite3`), sobe em `127.0.0.1` numa porta local.
- **Frontend** (`web/`) — HTML/CSS/JS puro, estética legada.
- **PDFs** (`server/pdf/`) — NFS-e oficial (modelo Prefeitura de Jacareí - SP) e documentos de apoio dos 14 serviços (PDFKit).
- **Gmail** (`server/gmail.js`) — OAuth 2.0, envio `multipart/mixed` com anexos PDF reais. Sem conexão, grava `.eml` no disco (modo offline auditável).
- **IA** (`server/ai.js`) — Google Gemini para redigir as demandas; fallback por template local.

Dados e segredos ficam em `userData/` (fora do binário): `config.json` (OAuth/Gemini), `pmo-central.sqlite`, `pdfs/`, `emails-eml/`. Nada disso é versionado.

## Rodar em desenvolvimento

```bash
npm install
npm start          # abre o app Electron
# ou somente o servidor web (sem Electron):
npm run server     # imprime a porta; abra no navegador
```

## Gerar o executável (.exe)

O `.exe` é gerado pelo **GitHub Actions** no runner `windows-latest` (instalador NSIS + versão portátil). Não é possível empacotar Windows a partir de um ambiente Linux de forma confiável por causa dos módulos nativos (`better-sqlite3`).

1. Faça o push do código.
2. Crie uma tag de versão:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
3. O workflow `.github/workflows/desktop-build.yml` compila e:
   - publica os `.exe` como **artifact** do run (aba Actions), e
   - anexa os `.exe` à **Release** da tag.

Também é possível disparar manualmente em **Actions → Build Desktop (.exe) → Run workflow**.

### Build local no Windows (opcional)
Em uma máquina Windows com Node 22 e ferramentas de build:
```bash
npm install
npm run dist:win       # NSIS + portable em ./release
```

## Conectar o Gmail (OAuth 2.0)

Nunca é pedida senha. Você usa **suas próprias credenciais** do Google Cloud:

1. No [Google Cloud Console](https://console.cloud.google.com/), crie um projeto, ative a **Gmail API** e crie uma credencial **OAuth Client ID** do tipo *Desktop*/*Web* com o redirect `http://127.0.0.1:53682/oauth2callback`.
2. No app, abra **Status Gmail (OAuth)** e informe **Client ID**, **Client Secret** e (opcional) a **chave do Gemini**.
3. Clique em **Conectar Gmail**, autorize no navegador e cole o `code` retornado.

Conectado, os envios saem de verdade pela conta autorizada. Sem conexão, o app continua 100% funcional e grava cada e-mail como `.eml` em `userData/emails-eml/`.

## Os 14 serviços

01 Apoio na Elaboração de Propostas · 02 Abertura de Projeto Cobrável · 03 Abertura de PEP Apoio · 04 Abertura de PEP Espelho · 05 Alterações/Atualizações de Projetos · 06 Emissão de Honorários (NF) · 07 Notas de Débito (ND) · 08 Baixa de Despesas (Write Off) · 09 Cancelamento de NF · 10 Carta de Correção · 11 Encerramento de Projetos · 12 Reabertura de Projetos · 13 Atualização Cadastral · 14 PwC no Cliente.

## Regras-chave implementadas

- Protocolo numérico puro de 7 dígitos iniciando em **2566660**.
- SLA de **+10 minutos** com indicador verde/amarelo/vermelho.
- NFS-e sequencial (ex. **0000143 - Série E**) gerada na conclusão de 06/07, sem digitação manual; carimbo diagonal **NOTA FISCAL CANCELADA** no serviço 09.
- Códigos de Projeto/PEP gerados na conclusão de 02/03/04 (padrão `PC.XXX.XXXXXXX-B.XXX`) e persistidos na base, alimentando os **tamborzinhos**.
- Pricing Tool (Engagement Pricing Tool) com as 6 seções, tabela de horas das 14 categorias e geração automática de parcelas fechando em 100%.
- Resposta ao solicitante **manual** pelo operador (compositor na mesma thread do Gmail).
