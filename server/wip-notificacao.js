// Fluxo WIP -> Teams -> E-mail: o PMO NÃO abre chamado sozinho. Ele notifica o Gerente do PEP no Teams;
// o Gerente responde automaticamente no chat e envia a demanda formal (Faturamento 06 ou Write-Off 08)
// por e-mail para a caixa do analista, que então abre o chamado pelo fluxo normal.
import { getDb } from './db.js';
import { carregarWip } from './governanca.js';
import * as Teams from './teams.js';

let enviarDemanda = null;   // (servicoId, opts) => Promise<{subject, mode}> — injetado pelo servidor
const ATRASO_MS = 4000;
const nowBR = () => new Date().toLocaleString('pt-BR');
const brl = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const ACOES = { faturar: 'Faturamento do residual (06)', wo: 'Write-Off de WIP (08)' };

export function initWipNotificacao(fnEnviarDemanda) {
  enviarDemanda = fnEnviarDemanda;
  getDb().exec(`CREATE TABLE IF NOT EXISTS wip_notificacoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, pep TEXT NOT NULL, destinatario TEXT, socio TEXT, acao TEXT, saldo REAL, aging INTEGER,
    chat_id INTEGER, status TEXT NOT NULL, demanda_assunto TEXT, erro TEXT, notificado_em TEXT, respondido_em TEXT)`);
  // Notificações pendentes (app fechado antes da resposta) são respondidas na próxima inicialização.
  getDb().prepare("SELECT id FROM wip_notificacoes WHERE status='Notificado'").all().forEach(r => setTimeout(() => responder(r.id), ATRASO_MS));
}

export function ultimasNotificacoes() {
  const rows = getDb().prepare('SELECT * FROM wip_notificacoes ORDER BY id DESC').all();
  const out = {};
  rows.forEach(r => { if (!out[r.pep]) out[r.pep] = r; });
  return out;
}

export function notificar(codigo, b = {}) {
  const db = getDb();
  const w = carregarWip().find(x => x.codigo === codigo);
  if (!w) throw Object.assign(new Error('PEP não encontrado no Controle de WIP.'), { status: 404 });
  if (!(w.saldoWip > 0)) throw Object.assign(new Error('O PEP não tem saldo de WIP a tratar.'), { status: 400 });
  const acao = ACOES[b.acao] ? b.acao : (w.agingDias > 90 ? 'wo' : 'faturar');
  const base = new Set(db.prepare('SELECT nome FROM colaboradores_lideranca').all().map(r => r.nome));
  const dest = base.has(w.gerente) ? w.gerente : (base.has(w.socio) ? w.socio : null);
  if (!dest) throw Object.assign(new Error('Gerente/Sócio do PEP não está na base oficial de contatos.'), { status: 400 });
  const chat = Teams.abrirChatCom(dest);
  const card = { tipo: 'wip', evento: 'alerta', pep: w.codigo, cliente: w.cliente, saldo: w.saldoWip, saldoFmt: brl(w.saldoWip), aging: w.agingDias, faixa: w.faixa,
    horas: w.horasApontadas, faturado: w.faturado, acao: ACOES[acao], socio: w.socio, gerente: w.gerente, publicadoEm: nowBR() };
  const texto = String(b.mensagem || '').trim() ||
    `Olá ${dest.split(' ')[0]}, o PEP **${w.codigo}** (${w.cliente}) tem **${brl(w.saldoWip)}** de WIP não faturado há ${w.agingDias} dias (${w.faixa}). Sugestão do PMO: ${ACOES[acao]}. Pode me enviar a solicitação formal por e-mail para eu abrir o chamado?`;
  Teams.enviarCard(chat.id, { texto, card, prioridade: w.agingDias > 90 ? 'Urgente' : 'Importante' });
  const info = db.prepare(`INSERT INTO wip_notificacoes (pep,destinatario,socio,acao,saldo,aging,chat_id,status,notificado_em) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(w.codigo, dest, w.socio, acao, w.saldoWip, w.agingDias, chat.id, 'Notificado', nowBR());
  const id = info.lastInsertRowid;
  setTimeout(() => responder(id), ATRASO_MS);
  return { id, chatId: chat.id, destinatario: dest, acao: ACOES[acao], status: 'Notificado' };
}

// Resposta automática do Gerente no Teams + envio da demanda formal por e-mail.
export async function responder(id) {
  const db = getDb();
  const n = db.prepare('SELECT * FROM wip_notificacoes WHERE id=?').get(id);
  if (!n || n.status !== 'Notificado') return;
  try {
    const w = carregarWip().find(x => x.codigo === n.pep) || { codigo: n.pep, saldoWip: n.saldo, agingDias: n.aging, horasApontadas: 0 };
    const servicoId = n.acao === 'wo' ? 8 : 6;
    const dem = await enviarDemanda(servicoId, { pepCodigo: n.pep, wip: w });
    const txt = n.acao === 'wo'
      ? `Oi Samuel, obrigado pelo alerta do PEP ${n.pep}. Essas horas não serão cobradas do cliente — de acordo com o Write-Off de ${brl(w.saldoWip)}. Acabei de te enviar o e-mail formal ("${dem.subject}") com a aprovação para você abrir o chamado.`
      : `Oi Samuel, obrigado pelo alerta do PEP ${n.pep}. De acordo: pode faturar o residual de ${brl(w.saldoWip)}. Acabei de te enviar o e-mail formal ("${dem.subject}") com os dados da nota para você abrir o chamado.`;
    Teams.mensagemDoContato(n.chat_id, n.destinatario, txt);
    db.prepare("UPDATE wip_notificacoes SET status='Demanda recebida', demanda_assunto=?, respondido_em=? WHERE id=?").run(dem.subject, nowBR(), id);
  } catch (e) {
    db.prepare("UPDATE wip_notificacoes SET status='Erro', erro=? WHERE id=?").run(e.message, id);
    console.error('[wip] resposta', e.message);
  }
}
