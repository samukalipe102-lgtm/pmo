// Fluxo WIP -> Teams -> E-mail: o PMO NÃO abre chamado sozinho. Ele notifica o Gerente do PEP no Teams;
// o Gerente responde automaticamente no chat e envia a demanda formal (Faturamento 06 ou Write-Off 08)
// por e-mail para a caixa do analista, que então abre o chamado pelo fluxo normal.
import { getDb } from './db.js';
import { carregarWip } from './governanca.js';
import { carregarDespesasFaturar } from './sap.js';
import * as Teams from './teams.js';

let enviarDemanda = null;   // (servicoId, opts) => Promise<{subject, mode}> — injetado pelo servidor
const ATRASO_MS = 4000;
const nowBR = () => new Date().toLocaleString('pt-BR');
const brl = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const ACOES = { faturar: 'Emitir Faturamento (Serviço 06)', wo: 'Solicitar Write-Off (Serviço 08)', parcial: 'Faturamento Parcial (06) + Write-Off do excedente (08)' };

export function initWipNotificacao(fnEnviarDemanda) {
  enviarDemanda = fnEnviarDemanda;
  getDb().exec(`CREATE TABLE IF NOT EXISTS wip_notificacoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, pep TEXT NOT NULL, destinatario TEXT, socio TEXT, acao TEXT, saldo REAL, aging INTEGER,
    chat_id INTEGER, status TEXT NOT NULL, demanda_assunto TEXT, erro TEXT, notificado_em TEXT, respondido_em TEXT)`);
  const cols = getDb().prepare('PRAGMA table_info(wip_notificacoes)').all().map(c => c.name);
  [['valor_faturar', 'REAL'], ['valor_wo', 'REAL'], ['chat_socio_id', 'INTEGER'], ['motivo', 'TEXT'], ['origem', "TEXT DEFAULT 'wip'"]].forEach(([c, t]) => { if (!cols.includes(c)) getDb().exec(`ALTER TABLE wip_notificacoes ADD COLUMN ${c} ${t}`); });
  // Notificações pendentes (app fechado antes da resposta) são respondidas na próxima inicialização.
  getDb().prepare("SELECT id FROM wip_notificacoes WHERE status='Notificado'").all().forEach(r => setTimeout(() => responder(r.id), ATRASO_MS));
}

export function ultimasNotificacoes(origem = 'wip') {
  const rows = getDb().prepare("SELECT * FROM wip_notificacoes WHERE COALESCE(origem,'wip')=? ORDER BY id DESC").all(origem);
  const out = {};
  rows.forEach(r => { if (!out[r.pep]) out[r.pep] = r; });
  return out;
}

// Texto do pedido conforme o diagnóstico calculado (Faturamento / Write-Off / Parcial).
export function textoDiagnostico(w) {
  const g = w.diagnostico;
  const base = `Identificamos ${brl(w.saldoWip)} de WIP acumulado no PEP ${w.codigo} (${w.cliente}) — Aging: ${w.agingDias} dias.`;
  if (g.acao === 'faturar') return `${base} Como ainda há saldo contratual disponível (${brl(w.saldoFaturar)}), solicitamos a abertura do chamado de **Faturamento (Serviço 06)** no valor de ${brl(g.valorFaturar)}.`;
  if (g.acao === 'parcial') return `${base} O saldo contratual disponível é de ${brl(w.saldoFaturar)}: solicitamos o **Faturamento (Serviço 06)** de ${brl(g.valorFaturar)} até o teto do contrato e a **Baixa de Despesas / Write-Off (Serviço 08)** do excedente de ${brl(g.valorWo)} (ou um Aditivo Contratual).`;
  if (w.saldoFaturar <= 0) return `${base} Como o teto do contrato já foi 100% faturado, solicitamos a abertura do chamado de **Baixa de Despesas / Write-Off (Serviço 08)** no valor de ${brl(g.valorWo)}.`;
  return `${base} Como o aging passou de 90 dias sem aceite de cobrança do cliente, solicitamos a abertura do chamado de **Baixa de Despesas / Write-Off (Serviço 08)** no valor de ${brl(g.valorWo)}.`;
}

export function notificar(codigo, b = {}) {
  const db = getDb();
  const w = carregarWip().find(x => x.codigo === codigo);
  if (!w) throw Object.assign(new Error('PEP não encontrado no Controle de WIP.'), { status: 404 });
  if (!(w.saldoWip > 0)) throw Object.assign(new Error('O PEP não tem saldo de WIP a tratar.'), { status: 400 });
  const g = w.diagnostico;
  const base = new Set(db.prepare('SELECT nome FROM colaboradores_lideranca').all().map(r => r.nome));
  const dest = base.has(w.gerente) ? w.gerente : (base.has(w.socio) ? w.socio : null);
  if (!dest) throw Object.assign(new Error('Gerente/Sócio do PEP não está na base oficial de contatos.'), { status: 400 });
  const card = { tipo: 'wip', evento: 'alerta', pep: w.codigo, cliente: w.cliente, saldo: w.saldoWip, saldoFmt: brl(w.saldoWip), aging: w.agingDias, faixa: w.faixa,
    horas: w.horasApontadas, faturado: w.faturado, contrato: w.valorContrato, saldoFaturar: w.saldoFaturar, acao: g.rotulo, motivo: g.motivo,
    valorFaturar: g.valorFaturar, valorWo: g.valorWo, socio: w.socio, gerente: w.gerente, publicadoEm: nowBR() };
  const pedido = textoDiagnostico(w);
  const texto = (String(b.mensagem || '').trim() || `Olá ${dest.split(' ')[0]}${w.socio && w.socio !== dest ? ' e ' + w.socio.split(' ')[0] : ''}, ${pedido.charAt(0).toLowerCase() + pedido.slice(1)} Podem me enviar a solicitação formal por e-mail para eu abrir o chamado?`);
  const prio = g.acao === 'faturar' ? 'Importante' : 'Urgente';
  const chat = Teams.abrirChatCom(dest);
  Teams.enviarCard(chat.id, { texto, card, prioridade: prio });
  let chatSocio = null;
  if (w.socio && w.socio !== dest && base.has(w.socio)) { chatSocio = Teams.abrirChatCom(w.socio); Teams.enviarCard(chatSocio.id, { texto, card, prioridade: prio }); }
  const info = db.prepare(`INSERT INTO wip_notificacoes (pep,destinatario,socio,acao,saldo,aging,chat_id,chat_socio_id,status,notificado_em,valor_faturar,valor_wo,motivo) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(w.codigo, dest, w.socio, g.acao, w.saldoWip, w.agingDias, chat.id, chatSocio ? chatSocio.id : null, 'Notificado', nowBR(), g.valorFaturar, g.valorWo, g.motivo);
  const id = info.lastInsertRowid;
  setTimeout(() => responder(id), ATRASO_MS);
  return { id, chatId: chat.id, destinatario: dest, socio: chatSocio ? w.socio : null, acao: g.rotulo, diagnostico: g, texto, status: 'Notificado' };
}

// Resposta automática do Gerente (e do Sócio) no Teams + demanda(s) formal(is) tipificada(s) por e-mail.
export async function responder(id) {
  const db = getDb();
  const n = db.prepare('SELECT * FROM wip_notificacoes WHERE id=?').get(id);
  if (!n || n.status !== 'Notificado') return;
  if (n.origem === 'despesas') return responderDespesa(n);
  try {
    const w = carregarWip().find(x => x.codigo === n.pep) || { codigo: n.pep, saldoWip: n.saldo, agingDias: n.aging, horasApontadas: 0 };
    const acao = ACOES[n.acao] ? n.acao : 'faturar';
    const vFat = n.valor_faturar != null ? n.valor_faturar : (acao === 'faturar' ? n.saldo : 0);
    const vWo = n.valor_wo != null ? n.valor_wo : (acao === 'wo' ? n.saldo : 0);
    const assuntos = [];
    if (vFat > 0) assuntos.push((await enviarDemanda(6, { pepCodigo: n.pep, wip: { ...w, saldoWip: vFat, diag: acao, totalWip: n.saldo, motivo: n.motivo } })).subject);
    if (vWo > 0) assuntos.push((await enviarDemanda(8, { pepCodigo: n.pep, wip: { ...w, saldoWip: vWo, diag: acao, totalWip: n.saldo, motivo: n.motivo } })).subject);
    const lista = assuntos.map(a => `"${a}"`).join(' e ');
    const txt = acao === 'parcial'
      ? `Oi Samuel, obrigado pelo alerta do PEP ${n.pep}. De acordo: fature ${brl(vFat)} até o teto do contrato e baixe o excedente de ${brl(vWo)} via Write-Off. Acabei de te enviar ${assuntos.length} e-mails formais (${lista}) para você abrir os chamados 06 e 08.`
      : acao === 'wo'
        ? `Oi Samuel, obrigado pelo alerta do PEP ${n.pep}. ${n.motivo || ''} De acordo com o Write-Off de ${brl(vWo)}. Acabei de te enviar o e-mail formal (${lista}) com a aprovação para você abrir o chamado 08.`
        : `Oi Samuel, obrigado pelo alerta do PEP ${n.pep}. De acordo: pode faturar ${brl(vFat)}. Acabei de te enviar o e-mail formal (${lista}) com os dados da nota para você abrir o chamado 06.`;
    Teams.mensagemDoContato(n.chat_id, n.destinatario, txt.replace(/\s+/g, ' '));
    if (n.chat_socio_id && n.socio) Teams.mensagemDoContato(n.chat_socio_id, n.socio, `De acordo, Samuel. Aprovo a ação para o PEP ${n.pep} (${ACOES[acao]}); a solicitação formal já foi enviada por e-mail por ${String(n.destinatario).split(' ')[0]}.`);
    db.prepare("UPDATE wip_notificacoes SET status='Demanda recebida', demanda_assunto=?, respondido_em=? WHERE id=?").run(assuntos.join(' | '), nowBR(), id);
  } catch (e) {
    db.prepare("UPDATE wip_notificacoes SET status='Erro', erro=? WHERE id=?").run(e.message, id);
    console.error('[wip] resposta', e.message);
  }
}

// ---------------- Despesas a Faturar: mesmo fluxo Teams -> resposta -> e-mail formal ----------------
const ACOES_DESP = { nd: 'Emitir Faturamento / ND (Serviço 07 — Nota de Débito)', wo: 'Solicitar Write-Off (Serviço 08 — Baixa de Despesas)' };
export function textoDespesa(x) {
  const g = x.diagnostico;
  const base = `O PEP ${x.codigo} (${x.cliente}) tem ${brl(x.totalDespesas)} de despesas lançadas e ${brl(x.totalAFaturar)} ainda a faturar — Aging: ${x.agingDias} dias.`;
  if (g.acao === 'nd') return `${base} ${g.motivo} Diagnóstico: **Faturamento / ND** — solicitamos a emissão da **Nota de Débito (Serviço 07)** de reembolso no valor de ${brl(x.totalAFaturar)}.`;
  return `${base} ${g.motivo} Diagnóstico: **Write-Off (WO)** — solicitamos a **Baixa de Despesas / Write-Off (Serviço 08)** no valor de ${brl(x.totalAFaturar)}.`;
}
export function textoPedidoDespesa(x) {
  const pri = String(x.gerente || x.socio || '').split(' ')[0];
  const sec = x.socio && x.socio !== x.gerente ? ' e ' + String(x.socio).split(' ')[0] : '';
  const t = textoDespesa(x);
  return `Olá ${pri}${sec}, ${t.charAt(0).toLowerCase() + t.slice(1)} Podem me enviar a solicitação formal por e-mail para eu abrir o chamado?`;
}
export function notificarDespesa(codigo, b = {}) {
  const db = getDb();
  const x = carregarDespesasFaturar().find(d => d.codigo === codigo);
  if (!x) throw Object.assign(new Error('PEP não encontrado em Despesas a Faturar.'), { status: 404 });
  if (!(x.totalAFaturar > 0)) throw Object.assign(new Error('O PEP não tem despesas a faturar.'), { status: 400 });
  const g = x.diagnostico;
  const base = new Set(db.prepare('SELECT nome FROM colaboradores_lideranca').all().map(r => r.nome));
  const dest = base.has(x.gerente) ? x.gerente : (base.has(x.socio) ? x.socio : null);
  if (!dest) throw Object.assign(new Error('Gerente/Sócio do PEP não está na base oficial de contatos.'), { status: 400 });
  const card = { tipo: 'despesas', evento: 'alertaDespesas', pep: x.codigo, cliente: x.cliente, totalDespesas: x.totalDespesas, totalAFaturar: x.totalAFaturar,
    totalNd: x.totalNd, totalWo: x.totalBaixadoWo, aging: x.agingDias, acao: g.rotulo, motivo: g.motivo, socio: x.socio, gerente: x.gerente, publicadoEm: nowBR() };
  const texto = String(b.mensagem || '').trim() || textoPedidoDespesa(x);
  const prio = g.acao === 'nd' ? 'Importante' : 'Urgente';
  const chat = Teams.abrirChatCom(dest);
  Teams.enviarCard(chat.id, { texto, card, prioridade: prio });
  let chatSocio = null;
  if (x.socio && x.socio !== dest && base.has(x.socio)) { chatSocio = Teams.abrirChatCom(x.socio); Teams.enviarCard(chatSocio.id, { texto, card, prioridade: prio }); }
  const info = db.prepare(`INSERT INTO wip_notificacoes (pep,destinatario,socio,acao,saldo,aging,chat_id,chat_socio_id,status,notificado_em,valor_faturar,valor_wo,motivo,origem) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'despesas')`)
    .run(x.codigo, dest, x.socio, g.acao, x.totalAFaturar, x.agingDias, chat.id, chatSocio ? chatSocio.id : null, 'Notificado', nowBR(), g.acao === 'nd' ? x.totalAFaturar : 0, g.acao === 'wo' ? x.totalAFaturar : 0, g.motivo);
  const id = info.lastInsertRowid;
  setTimeout(() => responder(id), ATRASO_MS);
  return { id, chatId: chat.id, destinatario: dest, socio: chatSocio ? x.socio : null, acao: g.rotulo, diagnostico: g, texto, status: 'Notificado' };
}
async function responderDespesa(n) {
  const db = getDb();
  try {
    const x = carregarDespesasFaturar().find(d => d.codigo === n.pep) || { codigo: n.pep, totalAFaturar: n.saldo, agingDias: n.aging };
    const servico = n.acao === 'wo' ? 8 : 7;
    const valor = servico === 8 ? n.valor_wo : n.valor_faturar;
    const r = await enviarDemanda(servico, { pepCodigo: n.pep, despesa: { ...x, valor, acao: n.acao, motivo: n.motivo } });
    const txt = servico === 7
      ? `Oi Samuel, obrigado pelo alerta das despesas do PEP ${n.pep}. De acordo: pode emitir a Nota de Débito de reembolso de ${brl(valor)}. Acabei de te enviar o e-mail formal ("${r.subject}") com o relatório de despesas para você abrir o chamado 07.`
      : `Oi Samuel, obrigado pelo alerta das despesas do PEP ${n.pep}. ${n.motivo || ''} De acordo com o Write-Off de ${brl(valor)}. Acabei de te enviar o e-mail formal ("${r.subject}") com a aprovação para você abrir o chamado 08.`;
    Teams.mensagemDoContato(n.chat_id, n.destinatario, txt.replace(/\s+/g, ' '));
    if (n.chat_socio_id && n.socio) Teams.mensagemDoContato(n.chat_socio_id, n.socio, `De acordo, Samuel. Aprovo a ação para as despesas do PEP ${n.pep} (${ACOES_DESP[n.acao] || n.acao}); a solicitação formal já foi enviada por e-mail por ${String(n.destinatario).split(' ')[0]}.`);
    db.prepare("UPDATE wip_notificacoes SET status='Demanda recebida', demanda_assunto=?, respondido_em=? WHERE id=?").run(r.subject, nowBR(), n.id);
  } catch (e) {
    db.prepare("UPDATE wip_notificacoes SET status='Erro', erro=? WHERE id=?").run(e.message, n.id);
    console.error('[despesas] resposta', e.message);
  }
}
