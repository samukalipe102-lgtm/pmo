// Razão de lançamentos financeiros já emitidos (06 Faturamento, 07 Nota de Débito, 08 Write-Off).
// Fonte única que sincroniza o Controle de WIP & Aging e as Despesas a Faturar: cada chamado concluído
// entra UMA vez (protocolo é a chave), inclusive os concluídos em versões anteriores do app.
import { getDb } from './db.js';

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const safe = (s) => { try { return JSON.parse(s || '{}'); } catch { return {}; } };
const baseDe = (c) => String(c || '').split(/-[BI]\./)[0];
const ehRaiz = (c) => !/-[BI]\./.test(String(c || ''));
const num = (v) => { if (typeof v === 'number') return isFinite(v) ? v : 0; const s = String(v == null ? '' : v).replace(/[^\d,.-]/g, ''); return parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0; };

let pronto = false;
function init() {
  if (pronto) return;
  getDb().exec(`CREATE TABLE IF NOT EXISTS lancamentos_financeiros (
    protocolo TEXT PRIMARY KEY, servico_id INTEGER NOT NULL, pep_informado TEXT, pep TEXT, destino TEXT NOT NULL, tipo TEXT NOT NULL,
    valor REAL NOT NULL, referencia TEXT, data TEXT, origem TEXT)`);
  pronto = true;
}

export const codigoInformado = (f) => String(f.numeroPep || f.codigoPep || f.elementoCustoPep || f.pep || f.numeroProjeto || '').trim();

// PEP que carrega o WIP: código exato quando é um PEP (-B./-I.); quando informaram só o Projeto (raiz),
// usa o PEP de honorários (-B.) ativo desse projeto.
export function resolverPepWip(codigo) {
  const db = getDb();
  const c = String(codigo || '').trim();
  if (!c) return null;
  const exato = db.prepare('SELECT codigo FROM projetos_peps WHERE codigo=?').get(c);
  if (exato && !ehRaiz(c)) return exato.codigo;
  const pep = db.prepare("SELECT codigo FROM projetos_peps WHERE codigo LIKE ? AND codigo LIKE '%-B.%' ORDER BY (situacao='Ativo') DESC, codigo LIMIT 1").get(baseDe(c) + '-%');
  return pep ? pep.codigo : (exato ? exato.codigo : null);
}

// 08 abate WIP quando o motivo é WIP ou quando a baixa responde a um alerta de WIP (e não a um de despesas).
function woEhDeWip(f, pep) {
  if (f.tipoBaixa === 'WIP' || f.motivoBaixa === 'WIP não faturável' || /WIP/i.test(String(f.tipoBaixaWo || ''))) return true;
  if (f.motivoBaixa && f.motivoBaixa !== 'Outro') return false;
  const db = getDb();
  const n = db.prepare("SELECT origem, valor_wo FROM wip_notificacoes WHERE pep=? AND status='Demanda recebida' ORDER BY id DESC LIMIT 1").get(pep || '');
  return !!(n && (n.origem || 'wip') === 'wip' && Number(n.valor_wo) > 0);
}

function classificar(servicoId, f) {
  const inf = codigoInformado(f);
  const pep = resolverPepWip(inf) || inf;
  if (servicoId === 6) {
    const valor = r2(num(f.valorBruto || f.valorBrutoNf));
    return f.tipoCobranca === 'Reembolso' ? { destino: 'despesas', tipo: 'nd', valor, inf, pep } : { destino: 'wip', tipo: 'fat', valor, inf, pep };
  }
  if (servicoId === 7) return { destino: 'despesas', tipo: 'nd', valor: r2(num(f.valorDespesa || f.valorBruto)), inf, pep };
  if (servicoId === 8) return { destino: woEhDeWip(f, pep) ? 'wip' : 'despesas', tipo: 'wo', valor: r2(num(f.valorBaixar || f.valorDespesa)), inf, pep };
  return null;
}

const somar = (col, valor, codigo) => getDb().prepare(`UPDATE projetos_peps SET ${col}=ROUND(COALESCE(${col},0)+?,2)${col === 'faturado_acumulado' ? ', ultimo_faturamento_em=?' : ''} WHERE codigo=?`)
  .run(...(col === 'faturado_acumulado' ? [valor, new Date().toISOString().slice(0, 10), codigo] : [valor, codigo]));

// Registra (e aplica no PEP) o lançamento de um chamado concluído. Idempotente pelo protocolo.
// `legado` = conclusão de versão anterior: o valor pode já ter sido somado no PEP (ou no Projeto raiz).
export function registrarLancamento(ch, f, conc = {}, { legado = false } = {}) {
  init();
  const db = getDb();
  if (db.prepare('SELECT 1 FROM lancamentos_financeiros WHERE protocolo=?').get(String(ch.protocolo))) return null;
  const k = classificar(ch.servico_id, f);
  if (!k || !(k.valor > 0) || !k.pep) return null;
  const temPep = !!db.prepare('SELECT 1 FROM projetos_peps WHERE codigo=?').get(k.pep);
  const col = k.destino === 'wip' ? (k.tipo === 'fat' ? 'faturado_acumulado' : 'wo_wip_acumulado') : null;
  db.transaction(() => {
    if (col && temPep) {
      const jaEm = legado ? (k.tipo === 'fat' ? conc.pepFaturado : (conc.writeOffWip ? conc.codigoPep : null)) : null;
      if (!jaEm) somar(col, k.valor, k.pep);
      else if (jaEm !== k.pep) { somar(col, -k.valor, jaEm); somar(col, k.valor, k.pep); }   // somado no Projeto raiz: move para o PEP do WIP
    }
    const ref = conc.numeroNfse ? 'NFS-e ' + conc.numeroNfse : (ch.servico_id === 8 ? 'Write-Off' : '');
    db.prepare('INSERT INTO lancamentos_financeiros (protocolo,servico_id,pep_informado,pep,destino,tipo,valor,referencia,data,origem) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(String(ch.protocolo), ch.servico_id, k.inf, k.pep, k.destino, k.tipo, k.valor, ref, ch.concluido_em || new Date().toLocaleString('pt-BR'), legado ? 'sincronizado' : 'conclusao');
  })();
  return { ...k, aplicado: !!(col && temPep) };
}

// Sincroniza chamados 06/07/08 já concluídos no SQLite que ainda não estão no razão.
export function sincronizarLancamentos() {
  init();
  const db = getDb();
  const pend = db.prepare(`SELECT protocolo, servico_id, form_data, conclusao, concluido_em FROM chamados c WHERE servico_id IN (6,7,8) AND status LIKE 'Conclu%'
    AND NOT EXISTS (SELECT 1 FROM lancamentos_financeiros l WHERE l.protocolo=c.protocolo)`).all();
  pend.forEach(c => { try { registrarLancamento(c, safe(c.form_data), safe(c.conclusao), { legado: true }); } catch (e) { console.error('[lancamentos]', c.protocolo, e.message); } });
  return pend.length;
}

export function lancamentosPorPep(destino) {
  init();
  const out = {};
  getDb().prepare('SELECT * FROM lancamentos_financeiros WHERE destino=? ORDER BY rowid').all(destino).forEach(l => { (out[l.pep] = out[l.pep] || []).push(l); });
  return out;
}

// Texto do histórico real para a coluna Notificação.
export function textoHistorico(l) {
  const brl = 'R$ ' + (Number(l.valor) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (l.tipo === 'fat') return `NFS-e emitida (#${l.protocolo}${l.referencia ? ' • ' + l.referencia.replace(/^NFS-e /, 'nº ') : ''}) — ${brl}`;
  if (l.tipo === 'nd') return `Nota de Débito emitida (#${l.protocolo}) — ${brl}`;
  return `Write-Off concluído (#${l.protocolo}) — ${brl}`;
}
