// Novo Microsoft Teams integrado à Central de Solicitações.
// Persistência 100% local (SQLite): teams_channels, teams_chats, teams_messages.
// Mensagens geradas pelo app: Cards de Notificação da Central (dados reais do chamado) e a resposta
// automática do Gerente/Sócio a uma notificação de WIP do PMO (fluxo WIP -> Teams -> e-mail).
import path from 'node:path';
import fs from 'node:fs';
import { getDb } from './db.js';
import { getConfig } from './config.js';
import { sendEmail } from './gmail.js';

let dataDir = null;
const nowIso = () => new Date().toISOString();
const nowBR = () => new Date().toLocaleString('pt-BR');
const safeJson = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

// Equipes e canais oficiais da Central (ordem de exibição preservada).
export const EQUIPES = [
  { equipe: 'BS Finanças - Operações', canais: ['Geral', 'Faturamento & Notas Fiscais', 'Projetos Cobráveis & PEPs', 'Cancelamentos & Cartas de Correção'] },
  { equipe: 'PMO & Pricing Tool', canais: ['Aprovações de Pricing', 'Gestão de PEPs'] }
];

// Serviço (ID do catálogo) -> canal onde o card do chamado é publicado.
const CANAL_POR_SERVICO = {
  1: ['PMO & Pricing Tool', 'Aprovações de Pricing'],
  2: ['BS Finanças - Operações', 'Projetos Cobráveis & PEPs'],
  3: ['BS Finanças - Operações', 'Projetos Cobráveis & PEPs'],
  4: ['BS Finanças - Operações', 'Projetos Cobráveis & PEPs'],
  5: ['BS Finanças - Operações', 'Projetos Cobráveis & PEPs'],
  6: ['BS Finanças - Operações', 'Faturamento & Notas Fiscais'],
  7: ['BS Finanças - Operações', 'Faturamento & Notas Fiscais'],
  8: ['BS Finanças - Operações', 'Faturamento & Notas Fiscais'],
  9: ['BS Finanças - Operações', 'Cancelamentos & Cartas de Correção'],
  10: ['BS Finanças - Operações', 'Cancelamentos & Cartas de Correção'],
  11: ['BS Finanças - Operações', 'Projetos Cobráveis & PEPs'],
  12: ['BS Finanças - Operações', 'Projetos Cobráveis & PEPs'],
  13: ['BS Finanças - Operações', 'Projetos Cobráveis & PEPs'],
  15: ['BS Finanças - Operações', 'Projetos Cobráveis & PEPs'],
  16: ['BS Finanças - Operações', 'Faturamento & Notas Fiscais'],
  17: ['BS Finanças - Operações', 'Faturamento & Notas Fiscais'],
  18: ['BS Finanças - Operações', 'Faturamento & Notas Fiscais'],
  19: ['BS Finanças - Operações', 'Faturamento & Notas Fiscais']
};
// Serviços que criam/alteram PEP: ao concluir, o card também vai para PMO > Gestão de PEPs.
const SERVICOS_PEP = new Set([2, 3, 4, 5, 11, 12, 15]);

export function initTeams(userDataPath) {
  dataDir = userDataPath || path.join(process.cwd(), 'data');
  fs.mkdirSync(path.join(dataDir, 'teams-arquivos'), { recursive: true });
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS teams_channels (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      equipe     TEXT NOT NULL,
      nome       TEXT NOT NULL,
      ordem      INTEGER DEFAULT 0,
      criado_em  TEXT NOT NULL,
      UNIQUE (equipe, nome)
    );
    CREATE TABLE IF NOT EXISTS teams_chats (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo               TEXT NOT NULL,            -- chat | canal
      canal_id           INTEGER,                  -- teams_channels.id (tipo=canal)
      contato_nome       TEXT,                     -- colaboradores_lideranca.nome (tipo=chat)
      contato_email      TEXT,
      contato_cargo      TEXT,
      contato_los        TEXT,
      contato_sub_los    TEXT,
      contato_escritorio TEXT,
      fixado             INTEGER DEFAULT 0,
      ultima_leitura_id  INTEGER DEFAULT 0,
      criado_em          TEXT NOT NULL,
      atualizado_em      TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_teams_chats_canal ON teams_chats(canal_id) WHERE canal_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS ux_teams_chats_contato ON teams_chats(contato_nome) WHERE tipo = 'chat';
    CREATE TABLE IF NOT EXISTS teams_messages (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id     INTEGER NOT NULL,
      origem      TEXT NOT NULL,                   -- operador | sistema
      autor_nome  TEXT,
      autor_email TEXT,
      texto       TEXT,
      prioridade  TEXT DEFAULT 'Padrão',           -- Padrão | Importante | Urgente
      protocolo   TEXT,                            -- chamado vinculado (card)
      card_json   TEXT,
      anexos_json TEXT,
      ts          TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_teams_messages_chat ON teams_messages(chat_id, id);
  `);
  // Canais oficiais (idempotente) + um "chat" de canal para cada um.
  const insC = db.prepare('INSERT OR IGNORE INTO teams_channels (equipe,nome,ordem,criado_em) VALUES (?,?,?,?)');
  let ordem = 0;
  EQUIPES.forEach(e => e.canais.forEach(c => insC.run(e.equipe, c, ordem++, nowIso())));
  const canais = db.prepare('SELECT id FROM teams_channels').all();
  const insChat = db.prepare("INSERT OR IGNORE INTO teams_chats (tipo,canal_id,criado_em,atualizado_em) VALUES ('canal',?,?,?)");
  canais.forEach(c => insChat.run(c.id, nowIso(), nowIso()));
}

// ---------------- Leitura ----------------
function chatDoCanal(equipe, nome) {
  return getDb().prepare(`SELECT tc.* FROM teams_chats tc JOIN teams_channels ch ON ch.id = tc.canal_id
    WHERE ch.equipe = ? AND ch.nome = ?`).get(equipe, nome);
}

function decorarChat(c) {
  const db = getDb();
  const ult = db.prepare('SELECT * FROM teams_messages WHERE chat_id=? ORDER BY id DESC LIMIT 1').get(c.id);
  const naoLidas = db.prepare("SELECT COUNT(*) n FROM teams_messages WHERE chat_id=? AND id>? AND origem<>'operador'").get(c.id, c.ultima_leitura_id || 0).n;
  let canal = null;
  if (c.canal_id) canal = db.prepare('SELECT * FROM teams_channels WHERE id=?').get(c.canal_id);
  return {
    id: c.id, tipo: c.tipo, fixado: !!c.fixado,
    nome: c.tipo === 'canal' ? canal.nome : c.contato_nome,
    equipe: canal ? canal.equipe : null,
    email: c.contato_email || '', cargo: c.contato_cargo || '', los: c.contato_los || '',
    subLos: c.contato_sub_los || '', escritorio: c.contato_escritorio || '',
    ultima: ult ? { texto: previa(ult), ts: ult.ts, origem: ult.origem } : null,
    atualizado_em: c.atualizado_em, naoLidas
  };
}
function previa(m) {
  if (m.card_json) {
    const c = safeJson(m.card_json, {});
    if (c.tipo === 'chamado') return `📋 Chamado #${c.protocolo} — ${c.statusAtual || c.status || ''}`;
    if (c.tipo === 'pricing') return `💲 Pricing Tool #${c.idExibicao || c.id} — ${c.status || ''}`;
    if (c.tipo === 'wip') return `⏳ WIP ${c.pep} — ${c.saldoFmt}`;
  }
  const anx = safeJson(m.anexos_json, []);
  const t = String(m.texto || '').replace(/\*\*|\*/g, '').trim();
  if (!t && anx.length) return '📎 ' + anx.map(a => a.nome).join(', ');
  return t;
}

export function listarChats() {
  const rows = getDb().prepare('SELECT * FROM teams_chats ORDER BY atualizado_em DESC').all();
  return rows.map(decorarChat);
}

export function listarCanais() {
  const db = getDb();
  const canais = db.prepare('SELECT * FROM teams_channels ORDER BY ordem').all();
  return EQUIPES.map(e => ({
    equipe: e.equipe,
    canais: canais.filter(c => c.equipe === e.equipe).map(c => {
      const chat = db.prepare('SELECT * FROM teams_chats WHERE canal_id=?').get(c.id);
      return decorarChat(chat);
    })
  }));
}

export function contatos(q) {
  const s = String(q || '').trim().toLowerCase();
  let rows = getDb().prepare('SELECT codigo,nome,cargo,los,sub_los,escritorio,centro_custo,email FROM colaboradores_lideranca ORDER BY codigo').all();
  if (s) rows = rows.filter(r => [r.codigo, r.nome, r.email, r.los, r.sub_los, r.escritorio, r.cargo].some(v => String(v || '').toLowerCase().includes(s)));
  return rows;
}

export function abrirChatCom(nome) {
  const db = getDb();
  const col = db.prepare('SELECT * FROM colaboradores_lideranca WHERE nome=?').get(String(nome || '').trim());
  if (!col) throw Object.assign(new Error('Colaborador não encontrado em colaboradores_lideranca'), { status: 404 });
  let chat = db.prepare("SELECT * FROM teams_chats WHERE tipo='chat' AND contato_nome=?").get(col.nome);
  if (!chat) {
    const info = db.prepare(`INSERT INTO teams_chats (tipo,contato_nome,contato_email,contato_cargo,contato_los,contato_sub_los,contato_escritorio,criado_em,atualizado_em)
      VALUES ('chat',?,?,?,?,?,?,?,?)`).run(col.nome, col.email, col.cargo, col.los, col.sub_los, col.escritorio, nowIso(), nowIso());
    chat = db.prepare('SELECT * FROM teams_chats WHERE id=?').get(info.lastInsertRowid);
  }
  return decorarChat(chat);
}

export function getChat(id) {
  const c = getDb().prepare('SELECT * FROM teams_chats WHERE id=?').get(id);
  return c ? decorarChat(c) : null;
}

function msgOut(m) {
  return { id: m.id, chatId: m.chat_id, origem: m.origem, autor: m.autor_nome, autorEmail: m.autor_email,
    texto: m.texto || '', prioridade: m.prioridade || 'Padrão', protocolo: m.protocolo,
    card: safeJson(m.card_json, null), anexos: safeJson(m.anexos_json, []), ts: m.ts };
}

export function mensagens(chatId, marcarLida = true) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM teams_messages WHERE chat_id=? ORDER BY id').all(chatId);
  if (marcarLida && rows.length) db.prepare('UPDATE teams_chats SET ultima_leitura_id=? WHERE id=?').run(rows[rows.length - 1].id, chatId);
  return rows.map(msgOut);
}

export function arquivosDoChat(chatId) {
  const rows = getDb().prepare('SELECT * FROM teams_messages WHERE chat_id=? ORDER BY id DESC').all(chatId);
  return extrairArquivos(rows);
}
export function todosArquivos() {
  const rows = getDb().prepare('SELECT * FROM teams_messages ORDER BY id DESC').all();
  return extrairArquivos(rows).map(a => ({ ...a, chat: (getChat(a.chatId) || {}).nome || '' }));
}
function extrairArquivos(rows) {
  const out = [];
  rows.forEach(m => {
    safeJson(m.anexos_json, []).forEach(a => out.push({ ...a, chatId: m.chat_id, msgId: m.id, ts: m.ts, autor: m.autor_nome }));
    const card = safeJson(m.card_json, null);
    (card && card.anexos || []).forEach(a => out.push({ ...a, chatId: m.chat_id, msgId: m.id, ts: m.ts, autor: 'Central de Solicitações', protocolo: card.protocolo }));
  });
  return out;
}

// ---------------- Escrita ----------------
function inserirMensagem(chatId, m) {
  const db = getDb();
  const ts = nowIso();
  const info = db.prepare(`INSERT INTO teams_messages (chat_id,origem,autor_nome,autor_email,texto,prioridade,protocolo,card_json,anexos_json,ts)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(chatId, m.origem, m.autor_nome || null, m.autor_email || null, m.texto || '',
    m.prioridade || 'Padrão', m.protocolo || null, m.card ? JSON.stringify(m.card) : null,
    m.anexos && m.anexos.length ? JSON.stringify(m.anexos) : null, ts);
  db.prepare('UPDATE teams_chats SET atualizado_em=? WHERE id=?').run(ts, chatId);
  // A própria mensagem do operador não conta como não lida.
  if (m.origem === 'operador') db.prepare('UPDATE teams_chats SET ultima_leitura_id=? WHERE id=?').run(info.lastInsertRowid, chatId);
  return msgOut(db.prepare('SELECT * FROM teams_messages WHERE id=?').get(info.lastInsertRowid));
}

const PRIORIDADES = ['Padrão', 'Importante', 'Urgente'];

// Mensagem do OPERADOR com card livre (ex.: notificação de WIP).
export function enviarCard(chatId, { texto, card, prioridade }) {
  const op = getConfig().operador;
  return inserirMensagem(chatId, { origem: 'operador', autor_nome: op.nome, autor_email: op.email, texto: texto || '', prioridade: PRIORIDADES.includes(prioridade) ? prioridade : 'Padrão', card });
}
// Mensagem de um CONTATO da base oficial (resposta do Gerente/Sócio).
export function mensagemDoContato(chatId, nome, texto) {
  const c = getDb().prepare('SELECT email FROM colaboradores_lideranca WHERE nome=?').get(nome);
  return inserirMensagem(chatId, { origem: 'contato', autor_nome: nome, autor_email: c && c.email, texto });
}

export function enviarMensagem(chatId, b) {
  const db = getDb();
  const chat = db.prepare('SELECT * FROM teams_chats WHERE id=?').get(chatId);
  if (!chat) throw Object.assign(new Error('Chat não encontrado'), { status: 404 });
  const texto = String(b.texto || '').slice(0, 20000);
  const prioridade = PRIORIDADES.includes(b.prioridade) ? b.prioridade : 'Padrão';
  let card = null, protocolo = null;
  if (b.protocolo) {
    card = cardDoChamado(String(b.protocolo).trim(), 'vinculado');
    if (!card) throw Object.assign(new Error('Chamado não encontrado'), { status: 404 });
    protocolo = card.protocolo;
  }
  // Anexos: [{nome, mime, base64}] -> gravados em teams-arquivos/
  const anexos = [];
  (Array.isArray(b.anexos) ? b.anexos : []).slice(0, 10).forEach(a => {
    if (!a || !a.nome || !a.base64) return;
    const buf = Buffer.from(String(a.base64), 'base64');
    if (buf.length > 20 * 1024 * 1024) throw Object.assign(new Error('Arquivo acima de 20 MB: ' + a.nome), { status: 400 });
    const limpo = path.basename(String(a.nome)).replace(/[^\w.\- ()À-ú]+/g, '_').slice(0, 120) || 'arquivo';
    const rel = path.join('teams-arquivos', `${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${limpo}`);
    fs.writeFileSync(path.join(dataDir, rel), buf);
    anexos.push({ nome: limpo, mime: a.mime || 'application/octet-stream', tamanho: buf.length, caminho_rel: rel.split(path.sep).join('/') });
  });
  if (!texto.trim() && !card && !anexos.length) throw Object.assign(new Error('Mensagem vazia'), { status: 400 });
  const op = getConfig().operador;
  return inserirMensagem(chatId, { origem: 'operador', autor_nome: op.nome, autor_email: op.email, texto, prioridade, protocolo, card, anexos });
}

export function fixarChat(chatId, fixado) {
  getDb().prepare('UPDATE teams_chats SET fixado=? WHERE id=?').run(fixado ? 1 : 0, chatId);
  return getChat(chatId);
}

export function marcarLido(chatId) {
  const db = getDb();
  const ult = db.prepare('SELECT MAX(id) m FROM teams_messages WHERE chat_id=?').get(chatId).m || 0;
  db.prepare('UPDATE teams_chats SET ultima_leitura_id=? WHERE id=?').run(ult, chatId);
}

// ---------------- Cards da Central ----------------
function pepDoChamado(f, conc) {
  const cands = [conc.codigoPep, conc.pepFaturado, f.codigoPep, f.pep, f.elementoPep, f.codigoElementoPep, f.numeroPep, f.pepDestino, f.pepOrigem, f.numeroProjeto, f.codigoProjeto];
  const v = cands.find(x => x && String(x).trim());
  if (v) return String(v).trim();
  const k = Object.keys(f).find(k => /pep/i.test(k) && f[k] && typeof f[k] === 'string');
  return k ? f[k] : '';
}

export function cardDoChamado(protocolo, evento, extra) {
  const db = getDb();
  const ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(protocolo);
  if (!ch) return null;
  const f = safeJson(ch.form_data, {});
  const conc = safeJson(ch.conclusao, {});
  const anexos = evento === 'concluido'
    ? db.prepare("SELECT nome,mime,caminho_rel FROM anexos WHERE protocolo=? AND caminho_rel IS NOT NULL ORDER BY id").all(protocolo)
    : [];
  return {
    tipo: 'chamado', evento, protocolo: ch.protocolo,
    titulo: ch.titulo || ch.servico_nome, servico: ch.servico_nome, servicoId: ch.servico_id,
    pep: pepDoChamado(f, conc), cliente: f.cliente || '',
    solicitante: ch.solicitante_nome || ch.solicitante_email || '',
    status: ch.status, statusAtual: ch.status,
    tramite: extra && extra.tramite ? String(extra.tramite).slice(0, 500) : '',
    anexos, publicadoEm: nowBR()
  };
}

const TEXTO_EVENTO = {
  criado: 'Novo chamado aberto na Central de Solicitações',
  tramitado: 'Novo trâmite registrado no chamado',
  concluido: 'Chamado concluído na Central de Solicitações',
  vinculado: 'Chamado vinculado à conversa'
};

// Publica o card de notificação no canal da área do serviço. Nunca derruba a rota chamadora.
export function publicarChamado(protocolo, evento, extra) {
  try {
    const card = cardDoChamado(protocolo, evento, extra);
    if (!card) return null;
    const [equipe, canal] = CANAL_POR_SERVICO[card.servicoId] || ['BS Finanças - Operações', 'Geral'];
    const destinos = [[equipe, canal]];
    if (evento === 'concluido' && SERVICOS_PEP.has(card.servicoId)) destinos.push(['PMO & Pricing Tool', 'Gestão de PEPs']);
    const out = [];
    destinos.forEach(([e, c]) => {
      const chat = chatDoCanal(e, c);
      if (chat) out.push(inserirMensagem(chat.id, {
        origem: 'sistema', autor_nome: 'Central de Solicitações', texto: TEXTO_EVENTO[evento] || '',
        prioridade: 'Padrão', protocolo: card.protocolo, card
      }));
    });
    return out;
  } catch (e) { console.error('[teams] publicarChamado', e.message); return null; }
}

// Card de Pricing Tool aprovada (canal PMO & Pricing Tool > Aprovações de Pricing).
export function publicarPricingAprovada(pricingRow) {
  try {
    const d = safeJson(pricingRow.data, {});
    const m = String(pricingRow.criado_em || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
    const idExibicao = (m ? m[3] + m[2] : '') + String(pricingRow.id).padStart(4, '0');
    const card = {
      tipo: 'pricing', evento: 'aprovada', id: pricingRow.id, idExibicao, protocolo: pricingRow.protocolo || '',
      cliente: d.clientePwcBrasil || '', projeto: d.nomeProjetoPrincipal || '', valor: Number(d.valorProposta) || 0,
      socio: d.socioProjeto || '', gerente: d.gerenteProjeto || '', status: pricingRow.status, publicadoEm: nowBR()
    };
    const chat = chatDoCanal('PMO & Pricing Tool', 'Aprovações de Pricing');
    if (!chat) return null;
    return inserirMensagem(chat.id, { origem: 'sistema', autor_nome: 'Central de Solicitações', texto: 'Pricing Tool aprovada', protocolo: card.protocolo || null, card });
  } catch (e) { console.error('[teams] publicarPricingAprovada', e.message); return null; }
}

// ---------------- Pesquisa (Ctrl+E) ----------------
export function buscar(q) {
  const s = String(q || '').trim();
  if (!s) return { pessoas: [], chats: [], chamados: [] };
  const low = s.toLowerCase();
  const db = getDb();
  const pessoas = contatos(s).slice(0, 15);
  const chats = listarChats().filter(c => [c.nome, c.equipe, c.email, c.los].some(v => String(v || '').toLowerCase().includes(low))).slice(0, 10);
  const like = '%' + s + '%';
  const msgs = db.prepare('SELECT DISTINCT chat_id FROM teams_messages WHERE texto LIKE ? OR protocolo LIKE ? OR card_json LIKE ? LIMIT 20').all(like, like, like);
  msgs.forEach(m => { if (!chats.some(c => c.id === m.chat_id)) { const c = getChat(m.chat_id); if (c) chats.push(c); } });
  const chamados = db.prepare(`SELECT protocolo,servico_nome,titulo,status,form_data,conclusao,criado_em FROM chamados
      WHERE protocolo LIKE ? OR form_data LIKE ? OR conclusao LIKE ? OR titulo LIKE ? ORDER BY protocolo DESC LIMIT 15`)
    .all(like, like, like, like)
    .map(r => ({ protocolo: r.protocolo, servico: r.servico_nome, titulo: r.titulo, status: r.status,
      pep: pepDoChamado(safeJson(r.form_data, {}), safeJson(r.conclusao, {})), cliente: safeJson(r.form_data, {}).cliente || '' }));
  return { pessoas, chats, chamados };
}

// Chamados reais para o seletor "📋 Vincular Chamado" / menção "#".
export function chamadosParaVincular(q) {
  const s = String(q || '').trim();
  const like = '%' + s + '%';
  const rows = s
    ? getDb().prepare('SELECT * FROM chamados WHERE protocolo LIKE ? OR form_data LIKE ? OR conclusao LIKE ? OR servico_nome LIKE ? OR titulo LIKE ? ORDER BY protocolo DESC LIMIT 50').all(like, like, like, like, like)
    : getDb().prepare('SELECT * FROM chamados ORDER BY protocolo DESC LIMIT 50').all();
  return rows.map(r => {
    const f = safeJson(r.form_data, {});
    return { protocolo: r.protocolo, servico: r.servico_nome, titulo: r.titulo, status: r.status,
      pep: pepDoChamado(f, safeJson(r.conclusao, {})), cliente: f.cliente || '', solicitante: r.solicitante_nome || r.solicitante_email || '' };
  });
}

// ---------------- Atividade / Calendário ----------------
export function atividade() {
  const rows = getDb().prepare("SELECT * FROM teams_messages WHERE origem='sistema' ORDER BY id DESC LIMIT 100").all();
  return rows.map(m => ({ ...msgOut(m), chat: (getChat(m.chat_id) || {}).nome || '', equipe: (getChat(m.chat_id) || {}).equipe || '' }));
}

// Eventos reais: vencimento dos chamados em aberto e fim de vigência dos PEPs ativos.
export function calendario() {
  const db = getDb();
  const ev = [];
  db.prepare("SELECT protocolo,servico_nome,status,vencimento_em FROM chamados WHERE status NOT IN ('Concluído','Concluido','Cancelado')").all()
    .forEach(c => ev.push({ tipo: 'chamado', data: c.vencimento_em, titulo: `Vencimento do chamado #${c.protocolo}`, detalhe: c.servico_nome + ' — ' + c.status, protocolo: c.protocolo }));
  db.prepare("SELECT codigo,cliente,vigencia_fim FROM projetos_peps WHERE situacao='Ativo' AND vigencia_fim IS NOT NULL AND vigencia_fim<>''").all()
    .forEach(p => ev.push({ tipo: 'pep', data: p.vigencia_fim, titulo: `Fim de vigência do PEP ${p.codigo}`, detalhe: p.cliente || '' }));
  return ev.map(e => ({ ...e, dataIso: paraIso(e.data) })).filter(e => e.dataIso).sort((a, b) => a.dataIso.localeCompare(b.dataIso));
}
function paraIso(s) {
  const v = String(s || '');
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

// ---------------- Presença ----------------
const STATUS = ['Disponível', 'Ocupado', 'Não incomodar', 'Volto logo'];
export function getPresenca() {
  const r = getDb().prepare("SELECT valor FROM config WHERE chave='teams_presenca'").get();
  const op = getConfig().operador;
  return { nome: op.nome, email: op.email, status: r && STATUS.includes(r.valor) ? r.valor : 'Disponível', opcoes: STATUS };
}
export function setPresenca(status) {
  if (!STATUS.includes(status)) throw Object.assign(new Error('Status inválido'), { status: 400 });
  getDb().prepare("INSERT INTO config (chave,valor) VALUES ('teams_presenca',?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(status);
  return getPresenca();
}

// ---------------- Resumo por e-mail (Gmail) ----------------
export async function enviarResumoEmail(chatId, b) {
  const db = getDb();
  const chat = getChat(chatId);
  if (!chat) throw Object.assign(new Error('Chat não encontrado'), { status: 404 });
  const para = String(b.para || chat.email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para)) throw Object.assign(new Error('Informe um e-mail de destino válido'), { status: 400 });
  const protocolo = b.protocolo ? String(b.protocolo).trim() : '';
  const linhas = [];
  let assunto = `Resumo da conversa no Teams — ${chat.nome}`;
  let ch = null;
  if (protocolo) {
    ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(protocolo);
    if (!ch) throw Object.assign(new Error('Chamado não encontrado'), { status: 404 });
    const card = cardDoChamado(protocolo, 'resumo');
    assunto = `Status do chamado #${protocolo} — ${ch.servico_nome}`;
    linhas.push(`Chamado: #${card.protocolo}`, `Título: ${card.titulo}`, `Serviço: ${card.servico}`,
      `PEP: ${card.pep || '-'}`, `Cliente: ${card.cliente || '-'}`, `Solicitante: ${card.solicitante || '-'}`, `Status: ${card.status}`, '');
    const tl = db.prepare('SELECT ts,descricao FROM timeline WHERE protocolo=? ORDER BY id DESC LIMIT 10').all(protocolo).reverse();
    if (tl.length) { linhas.push('Últimos trâmites:'); tl.forEach(t => linhas.push(`  ${t.ts} — ${t.descricao}`)); linhas.push(''); }
  }
  if (b.incluirConversa !== false) {
    const msgs = mensagens(chatId, false).slice(-30);
    linhas.push(`Conversa (${chat.tipo === 'canal' ? chat.equipe + ' > ' : ''}${chat.nome}) — últimas ${msgs.length} mensagens:`);
    msgs.forEach(m => {
      const quando = new Date(m.ts).toLocaleString('pt-BR');
      const corpo = m.card ? previa({ card_json: JSON.stringify(m.card) }) : String(m.texto || '').replace(/\*\*|\*/g, '');
      const anx = m.anexos.length ? ` [anexos: ${m.anexos.map(a => a.nome).join(', ')}]` : '';
      linhas.push(`  [${quando}] ${m.autor || ''}${m.prioridade !== 'Padrão' ? ' (' + m.prioridade + ')' : ''}: ${corpo}${anx}`);
    });
  }
  const op = getConfig().operador;
  linhas.push('', 'Atenciosamente,', op.nome, 'BS Finanças — Central de Solicitações 0800 PMO');
  const corpo = linhas.join('\n');
  const sent = await sendEmail({ to: para, cc: b.cc || '', subject: assunto, bodyText: corpo, threadId: (ch && ch.gmail_thread_id) || undefined });
  if (ch) {
    db.prepare('INSERT INTO emails (protocolo,direcao,de,para,cc,assunto,corpo,gmail_message_id,gmail_thread_id,anexos,ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(ch.protocolo, 'enviado', op.email, para, b.cc || '', assunto, corpo, sent.gmail_message_id, sent.gmail_thread_id, '[]', nowBR());
    db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao,meta) VALUES (?,?,?,?,?)')
      .run(ch.protocolo, nowBR(), 'email_enviado', `Resumo do Teams enviado por e-mail para ${para}`, JSON.stringify({ mode: sent.mode }));
  }
  const registro = inserirMensagem(chatId, {
    origem: 'operador', autor_nome: op.nome, autor_email: op.email,
    texto: `✉️ Resumo enviado por e-mail para ${para}${sent.mode === 'gmail' ? ' (Gmail)' : ' (Gmail desconectado: salvo como .eml)'}${protocolo ? ' — chamado #' + protocolo : ''}`
  });
  return { mode: sent.mode, para, assunto, mensagem: registro, file: sent.file || null };
}
