import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';

let db = null;

export function initDb(userDataPath) {
  const dir = userDataPath || path.join(process.cwd(), 'data');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'pmo-central.sqlite');
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  createSchema();
  migrate();
  seedSequences();
  return db;
}

export function getDb() {
  if (!db) throw new Error('DB not initialized');
  return db;
}

// Migrações idempotentes para bancos já existentes (adiciona colunas novas sem perder dados).
function migrate() {
  const addCols = (tabela, defs) => {
    const cols = db.prepare(`PRAGMA table_info(${tabela})`).all().map(c => c.name);
    for (const [name, type] of defs) if (!cols.includes(name)) db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${name} ${type}`);
  };
  // projetos_peps: identidade financeira/fiscal completa (fonte única reutilizada em TODOS os processos).
  addCols('projetos_peps', [
    ['empresa', 'TEXT'], ['cnpj', 'TEXT'], ['bp', 'TEXT'], ['grupo_economico', 'TEXT'],
    ['opportunity_id', 'TEXT'], ['opp_line_item', 'TEXT'], ['valor_bruto', 'REAL'], ['sub_los', 'TEXT'],
    ['contato_nome', 'TEXT'], ['contato_email', 'TEXT'], ['contato_telefone', 'TEXT'], ['financeiro_email', 'TEXT'],
    ['encerrado_em', 'TEXT'], ['reaberto_em', 'TEXT'],
    // Vínculo oficial com a Pricing Tool + PDF do PEP + dados do projeto (gravados na abertura).
    ['nome_projeto', 'TEXT'], ['pricing_tool_id', 'INTEGER'], ['pdf_path', 'TEXT'],
    ['vigencia_inicio', 'TEXT'], ['vigencia_fim', 'TEXT'],
    // Status SAP literal (Consulta SAP Executiva): LIB / ABER | BLQ / REL | ENTE | ENCE.
    ['status_sap', 'TEXT'],
    // Vínculos REAIS da Consulta SAP: faturado acumulado (serviço 06) e horas realizadas (apontamento).
    ['faturado_acumulado', 'REAL'], ['horas_realizadas', 'REAL']
  ]);
  // clientes: cadastro COMPLETO persistido na abertura (fonte dos tamborzinhos e da cascata).
  addCols('clientes', [
    ['bp', 'TEXT'], ['cliente_network', 'TEXT'], ['numero_grupo_economico', 'TEXT'],
    ['industria_cod', 'TEXT'], ['industria_desc', 'TEXT'], ['municipio_pagador', 'TEXT'],
    ['contato_nome', 'TEXT'], ['contato_email', 'TEXT'], ['ap_email', 'TEXT'], ['ap_telefone', 'TEXT'],
    // Dados fiscais do Tomador (NFS-e)
    ['inscricao_municipal', 'TEXT'], ['endereco', 'TEXT'], ['cep', 'TEXT'],
    // Responsável Financeiro (Contas a Pagar) — pessoa distinta do Contato Principal
    ['ap_nome', 'TEXT'],
    // Governança: Risk & Independence e Pedido de Compra
    ['independence_status', 'TEXT'], ['exige_po', 'INTEGER'], ['numero_po_padrao', 'TEXT']
  ]);
  // projetos_peps: Pré-Projeto (código provisório) e Write-Off de WIP aprovado
  addCols('projetos_peps', [['pre_projeto', 'INTEGER DEFAULT 0'], ['horas_limite', 'REAL'], ['wo_wip_acumulado', 'REAL'], ['ultimo_faturamento_em', 'TEXT'], ['aditivo_acumulado', 'REAL']]);
  // demandas_recebidas: guarda o OPP Line Item e o vínculo numérico ao Projeto/PEP real.
  addCols('demandas_recebidas', [['opp_line_item', 'TEXT'], ['projeto_pep_id', 'INTEGER']]);
  // chat_mensagens: flag de leitura (para badge de não lidas).
  addCols('chat_mensagens', [['lida', 'INTEGER DEFAULT 1']]);
  addCols('colaboradores_lideranca', [['codigo', 'TEXT']]);
}

function createSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sequences (
      name TEXT PRIMARY KEY,
      value INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chamados (
      protocolo       TEXT PRIMARY KEY,         -- 7 digitos numericos puros, ex 2566660
      servico_id      INTEGER NOT NULL,          -- 1..14
      servico_nome    TEXT NOT NULL,
      produto         TEXT,
      processo        TEXT,
      modulo          TEXT,
      caminho         TEXT,
      natureza        TEXT,
      severidade      TEXT,
      versao_origem   TEXT,
      titulo          TEXT,
      descricao       TEXT,
      form_data       TEXT,                      -- JSON com todos os campos do modal especifico
      status          TEXT NOT NULL DEFAULT 'Aberto',   -- Aberto | Em andamento | Concluido | Cancelado
      criado_em       TEXT NOT NULL,
      vencimento_em   TEXT NOT NULL,             -- +10 minutos
      concluido_em    TEXT,
      conclusao       TEXT,                      -- JSON com resultado oficial (codigos gerados, NF, etc)
      gmail_thread_id TEXT,
      gmail_subject   TEXT,
      solicitante_email TEXT,
      solicitante_nome  TEXT
    );

    CREATE TABLE IF NOT EXISTS timeline (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      protocolo   TEXT NOT NULL,
      ts          TEXT NOT NULL,
      tipo        TEXT NOT NULL,                 -- criacao | status | email_enviado | email_recebido | pdf | conclusao
      descricao   TEXT NOT NULL,
      meta        TEXT                           -- JSON opcional (gmail_message_id, arquivo, etc)
    );

    CREATE TABLE IF NOT EXISTS anexos (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      protocolo   TEXT,
      nome        TEXT NOT NULL,
      mime        TEXT NOT NULL,
      origem      TEXT,                          -- gerado | recebido | upload
      caminho_rel TEXT,                          -- caminho relativo no diretorio de dados
      criado_em   TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pricing (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      protocolo   TEXT,                          -- Chamado BS Financas vinculado (7 digitos) ou null (rascunho)
      status      TEXT NOT NULL DEFAULT 'Rascunho', -- Rascunho | Em revisao | Aprovada
      data        TEXT NOT NULL,                 -- JSON completo das 6 secoes
      criado_em   TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clientes (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      nome        TEXT NOT NULL,
      cnpj        TEXT,
      grupo_economico TEXT,
      socio       TEXT,
      gerente     TEXT,
      los         TEXT,
      escritorio  TEXT,
      criado_em   TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projetos_peps (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo        TEXT NOT NULL UNIQUE,        -- PC.XXX.XXXXXXX ou PC.XXX.XXXXXXX-B.XXX
      tipo          TEXT NOT NULL,               -- projeto | pep_principal | pep_apoio | pep_espelho
      projeto_pai   TEXT,
      cliente       TEXT,
      socio         TEXT,
      gerente       TEXT,
      centro_custo  TEXT,
      escritorio    TEXT,
      empresa       TEXT,                        -- Empresa Contratada (ex. 0008)
      los           TEXT,
      situacao      TEXT DEFAULT 'Ativo',        -- Ativo | Substituido | Encerrado
      protocolo     TEXT,                        -- chamado que o originou
      criado_em     TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS emails (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      protocolo       TEXT,
      direcao         TEXT NOT NULL,             -- enviado | recebido
      de              TEXT,
      para            TEXT,
      cc              TEXT,
      assunto         TEXT,
      corpo           TEXT,
      gmail_message_id TEXT,
      gmail_thread_id  TEXT,
      anexos          TEXT,                      -- JSON lista de nomes
      ts              TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kb_artigos (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      slug      TEXT UNIQUE,
      titulo    TEXT NOT NULL,
      palavras_chave TEXT,
      conteudo  TEXT NOT NULL,                   -- markdown/html
      ordem     INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS config (
      chave TEXT PRIMARY KEY,
      valor TEXT
    );

    CREATE TABLE IF NOT EXISTS demandas_recebidas (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      servico_id       INTEGER,
      titulo           TEXT,
      cliente_nome     TEXT,
      cliente_bp       TEXT,
      cliente_cnpj     TEXT,
      contato_nome     TEXT,
      contato_email    TEXT,
      contato_telefone TEXT,
      financeiro_email TEXT,
      socio_nome       TEXT,
      socio_email      TEXT,
      gerente_nome     TEXT,
      gerente_email    TEXT,
      empresa          TEXT,
      escritorio       TEXT,
      los              TEXT,
      sub_los          TEXT,
      projeto_numero   TEXT,
      pep_codigo       TEXT,
      valor_bruto      REAL,
      opportunity_id   TEXT,
      gmail_thread_id  TEXT,
      created_at       TEXT
    );

    CREATE TABLE IF NOT EXISTS chat_mensagens (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      parceiro  TEXT NOT NULL,          -- nome do Gerente/Sócio
      papel     TEXT,                   -- Gerente | Sócio
      de        TEXT NOT NULL,          -- 'operador' | 'parceiro'
      texto     TEXT NOT NULL,
      lida      INTEGER DEFAULT 1,      -- 0 = não lida (mensagem proativa do parceiro)
      ts        TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_contexto (
      parceiro         TEXT PRIMARY KEY,     -- nome do Gerente/Sócio (1 contexto ativo por conversa)
      cliente          TEXT,
      pep              TEXT,
      processo         TEXT,                 -- tipo em pauta (wo, pricing, cnpj, emissao, ...)
      atualizado_em    TEXT
    );

    CREATE TABLE IF NOT EXISTS notificacoes (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      parceiro    TEXT NOT NULL,
      papel       TEXT,
      texto       TEXT NOT NULL,        -- prévia/corpo da mensagem proativa
      tipo        TEXT,                 -- 'duvida' | 'processo'
      formalizado TEXT,                 -- JSON do e-mail formal disparado (ou null)
      lida        INTEGER DEFAULT 0,
      ts          TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS socios (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      nome       TEXT UNIQUE NOT NULL,
      email      TEXT,
      escritorio TEXT
    );
    CREATE TABLE IF NOT EXISTS gerentes (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      nome       TEXT UNIQUE NOT NULL,
      email      TEXT,
      escritorio TEXT
    );

    -- FONTE ÚNICA de Sócios e Gerentes (planilha oficial): nome, cargo, LoS, Sub-LoS, escritório, CC, e-mail.
    CREATE TABLE IF NOT EXISTS colaboradores_lideranca (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      nome        TEXT UNIQUE NOT NULL,
      cargo       TEXT NOT NULL,          -- Sócio | Gerente
      los         TEXT,
      sub_los     TEXT,
      escritorio  TEXT,
      centro_custo TEXT,
      email       TEXT
    );
  `);
}

function seedSequences() {
  const up = db.prepare('INSERT OR IGNORE INTO sequences (name, value) VALUES (?, ?)');
  // Protocolo comeca em 2566660 (primeiro chamado usa 2566660).
  up.run('protocolo', 2566660);
  // NFS-e comeca em 0000142; primeira emissao gera 0000143.
  up.run('nfse', 142);
  // (Legado) sequencial de projeto — o número do PEP agora é 000+4 dígitos ALEATÓRIOS
  // (server/conclude.js novoNumeroProjeto), com unicidade verificada no banco. Mantido por compat.
  up.run('projeto', 9000);
}

export function nextSequence(name) {
  const tx = db.transaction(() => {
    const row = db.prepare('SELECT value FROM sequences WHERE name = ?').get(name);
    const current = row ? row.value : 0;
    const next = name === 'protocolo' ? current : current + 1;
    // protocolo: retorna o atual e incrementa para o proximo
    const used = name === 'protocolo' ? current : next;
    const stored = name === 'protocolo' ? current + 1 : next;
    db.prepare('UPDATE sequences SET value = ? WHERE name = ?').run(stored, name);
    return used;
  });
  return tx();
}

export function peekSequence(name) {
  const row = db.prepare('SELECT value FROM sequences WHERE name = ?').get(name);
  return row ? row.value : 0;
}

// Número de CHAMADO aleatório de 7 dígitos (2100000..2999999), único na tabela chamados.
// Substitui a sequência fixa (2566660, 2566661...) pelo comportamento do portal real.
export function novoProtocolo() {
  for (let tent = 0; tent < 1000; tent++) {
    const n = String(2100000 + Math.floor(Math.random() * 900000)); // 2100000..2999999
    const existe = db.prepare('SELECT 1 FROM chamados WHERE protocolo = ? LIMIT 1').get(n);
    if (!existe) return n;
  }
  // fallback improvável: timestamp dentro da faixa
  return String(2100000 + (Date.now() % 900000));
}
