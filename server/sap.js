// Módulo executivo de Consulta SAP PS (CJ20N / CN43N): agrega os Projetos/PEPs do banco com a
// Pricing Tool vinculada (orçamento + horas orçadas), deriva faturado/saldo e o % de burn de horas,
// expõe KPIs do portfólio e gera a planilha executiva .xlsx de 3 abas.
import ExcelJS from 'exceljs';
import { getDb } from './db.js';
import { parseEscritorio } from './escritorios-oficiais.js';
import { horasPorCategoria, XLSX_MIME } from './redistribuicao.js';
import { sincronizarLancamentos, lancamentosPorPep, textoHistorico } from './lancamentos.js';

export { XLSX_MIME };

const COR_HEADER = 'FF2D2D2D';
const COR_FAIXA = 'FFD04A02';
const COR_ZEBRA = 'FFF3F3F3';
const COR_BORDA = 'FFD9D9D9';
const COR_OK = 'FF1E8E3E';
const COR_ALERTA = 'FFB5892E';
const COR_ENC = 'FF9AA1A9';

function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
// Hash determinístico (para derivar burn/faturado de forma estável por PEP, sem apontamento SAP real).
function hash(s) { let h = 0; const str = String(s || ''); for (let i = 0; i < str.length; i++) { h = (h << 5) - h + str.charCodeAt(i); h |= 0; } return Math.abs(h); }

// Mapeia a situação PMO (Ativo|Bloqueado|Encerrado|Substituido) + um status SAP coerente.
// Só 'Encerrado' sai dos tamborzinhos de operação ativa.
export function statusSapDe(situacao, statusSapSalvo) {
  const s = String(situacao || 'Ativo');
  if (statusSapSalvo) return statusSapSalvo;
  if (s === 'Encerrado') return 'ENCE';
  if (s === 'Bloqueado') return 'BLQ / REL';
  if (s === 'Substituido') return 'ENTE';
  return 'LIB / ABER';
}
export function situacaoPmoDe(situacao) {
  const s = String(situacao || 'Ativo');
  if (s === 'Encerrado') return 'ENCERRADO';
  if (s === 'Bloqueado') return 'BLOQUEADO';
  return 'ATIVO';
}

// Número-base (raiz) de um código de Projeto/PEP: "PC.008.0004126-B.002" -> "PC.008.0004126".
export function baseDoCodigo(codigo) { return String(codigo || '').split(/-[BI]\./)[0]; }
// É a linha RAIZ/Principal? (o próprio projeto "PC.008.0004126" ou o PEP principal "-B.001").
export function ehRaiz(codigo) { const c = String(codigo || ''); return !/-[BI]\./.test(c) || /-B\.001$/.test(c); }

// ENCERRAMENTO EM CASCATA: aplica situação + status SAP ao Projeto Pai (raiz) e a TODOS os
// elementos PEP filhos vinculados (-B.001, -B.002, -I.001...). Retorna a lista de códigos afetados.
export function aplicarStatusCascata(db, codigo, situacao, statusSap) {
  const base = baseDoCodigo(codigo);
  const filhos = db.prepare('SELECT id, codigo FROM projetos_peps WHERE codigo = ? OR codigo LIKE ?').all(base, base + '-%');
  if (!filhos.length) return [];
  const encTs = situacao === 'Encerrado' ? ' , encerrado_em = ?' : '';
  const stmt = db.prepare("UPDATE projetos_peps SET situacao=?, status_sap=?" + (situacao === 'Encerrado' ? ", encerrado_em=?" : "") + " WHERE id=?");
  const now = new Date().toLocaleString('pt-BR');
  const tx = db.transaction(() => {
    for (const f of filhos) { if (situacao === 'Encerrado') stmt.run(situacao, statusSap, now, f.id); else stmt.run(situacao, statusSap, f.id); }
  });
  tx();
  return filhos.map(f => f.codigo);
}

// Carrega todos os PEPs com os dados agregados (join clientes + pricing) e métricas derivadas.
export function carregarPeps() {
  const db = getDb();
  const peps = db.prepare('SELECT * FROM projetos_peps ORDER BY projeto_pai IS NULL DESC, COALESCE(projeto_pai, codigo), codigo').all();
  const pricings = db.prepare('SELECT id, data FROM pricing').all().map(p => { let d = {}; try { d = JSON.parse(p.data || '{}'); } catch {} return { id: p.id, d }; });
  const clientes = db.prepare('SELECT * FROM clientes').all();
  const cliPorNome = Object.fromEntries(clientes.map(c => [String(c.nome || '').toLowerCase(), c]));

  function pricingDoPep(pep) {
    if (pep.pricing_tool_id) { const byId = pricings.find(p => p.id === pep.pricing_tool_id); if (byId) return byId.d; }
    const base = String(pep.codigo || '').split(/-[BI]\./)[0];
    const m = pricings.find(p => p.d && (p.d.codigoProjetoPrincipal === pep.codigo || p.d.codigoProjetoPrincipal === base || (p.d.clientePwcBrasil && pep.cliente && String(p.d.clientePwcBrasil).toLowerCase() === String(pep.cliente).toLowerCase())));
    return m ? m.d : null;
  }

  return peps.map(pep => {
    const cli = cliPorNome[String(pep.cliente || '').toLowerCase()] || {};
    const pr = pricingDoPep(pep) || {};
    const esc = parseEscritorio(pep.escritorio);
    const horasJson = Array.isArray(pr.horas_json) ? pr.horas_json : [];
    const somaHoras = horasJson.length ? Object.values(horasPorCategoria(horasJson)).reduce((s, h) => s + h, 0) : (Number(pr.totalHoras) || 0);
    const horasOrcadas = Math.round(somaHoras) || 0;
    const orcamento = r2(Number(pep.valor_bruto) || Number(pr.valorProposta) || Number(pr.honorarioBruto) || 0);

    const enc = pep.situacao === 'Encerrado';
    const sub = pep.situacao === 'Substituido';
    const seed = hash(pep.codigo);

    // FATURADO: usa o valor REAL acumulado (serviço 06) quando houver; senão deriva (determinístico).
    const faturadoReal = pep.faturado_acumulado != null && pep.faturado_acumulado !== '';
    let faturado;
    if (faturadoReal) faturado = r2(Number(pep.faturado_acumulado) || 0);
    else { const pctFat = enc ? 100 : Math.max(0, Math.min(100, (35 + (seed % 60)) - 5 - (seed % 15))); faturado = r2(orcamento * pctFat / 100); }
    faturado = Math.min(faturado, orcamento || faturado);
    const saldo = r2(Math.max(0, orcamento - faturado));

    // HORAS REALIZADAS / BURN: usa o apontamento REAL quando houver; senão deriva (determinístico).
    const horasReal = pep.horas_realizadas != null && pep.horas_realizadas !== '';
    let horasRealiz, pctBurn;
    if (horasReal) { horasRealiz = Math.round(Number(pep.horas_realizadas) || 0); pctBurn = horasOrcadas > 0 ? Math.round(horasRealiz / horasOrcadas * 100) : (horasRealiz > 0 ? 100 : 0); }
    else if (enc || sub) { pctBurn = 100; horasRealiz = horasOrcadas; }
    else { pctBurn = 35 + (seed % 60); horasRealiz = Math.round(horasOrcadas * pctBurn / 100); }
    pctBurn = Math.min(999, Math.max(0, pctBurn)); // permite > 100 (overrun) quando apontamento real estoura

    // Alerta de vigência / SLA / Overrun.
    let alerta = 'OK';
    const fim = pep.vigencia_fim ? new Date(pep.vigencia_fim.split('/').reverse().join('-')) : null;
    if (enc) alerta = 'Encerrado';
    else if (pctBurn > 100) alerta = 'OVERRUN — burn > 100%';
    else if (pctBurn >= 90) alerta = 'Burn ≥ 90% — revisar SLA';
    else if (fim && !isNaN(fim) && (fim - new Date()) < 15 * 86400000) alerta = 'Vigência < 15 dias';

    const tipoPep = /-I\./.test(pep.codigo) ? 'Despesas (I)' : (/-B\.001$/.test(pep.codigo) ? 'Principal' : (/-B\./.test(pep.codigo) ? 'Apoio/Espelho' : 'Projeto'));

    return {
      codigo: pep.codigo,
      tipoPep,
      projetoPai: pep.projeto_pai || String(pep.codigo).split(/-[BI]\./)[0],
      statusSap: statusSapDe(pep.situacao, pep.status_sap),
      situacaoPmo: situacaoPmoDe(pep.situacao),
      apontamento: enc ? 'Bloqueado' : 'Liberado',
      faturamento: enc ? 'Encerrado' : (saldo > 0 ? 'Em aberto' : 'Faturado'),
      cliente: pep.cliente || '',
      bp: cli.bp || pep.bp || '',
      cnpj: cli.cnpj || pep.cnpj || '',
      empresa: pep.empresa || (esc && esc.empresaCodigo) || '',
      escritorio: pep.escritorio || '',
      prefixo: esc ? esc.prefixo : '',
      losSubLos: [pep.los, pep.sub_los].filter(Boolean).join(' / '),
      centroCusto: pep.centro_custo || '',
      orcamento, faturado, saldo,
      horasRealiz, horasOrcadas,
      pctBurn,
      fonteFaturado: faturadoReal ? 'real' : 'estimado',
      fonteBurn: horasReal ? 'real' : 'estimado',
      socio: pep.socio || '', gerente: pep.gerente || '',
      alerta,
      nomeProjeto: pep.nome_projeto || '',
      opportunityId: pep.opportunity_id || '',
      // Pricing: "Despesas incluídas?" (Sim = All-in, sem reembolso; Não = despesas reembolsáveis pelo cliente).
      despesasIncluidas: ((Array.isArray(pr.peps) && pr.peps.find(p => p && p.codPepFyAtual === pep.codigo)) || {}).despesasIncluidas || pr.despesasIncluidas || '',
      vigencia: [pep.vigencia_inicio, pep.vigencia_fim].filter(Boolean).join(' a ')
    };
  });
}

// Consulta "Despesas a Faturar (SDC-BSFFT007_SAP)": por PEP, despesas lançadas x ND (07) / Write-Off (08)
// já concluídos (razão de lançamentos) + aging, com o diagnóstico da ação necessária.
// Despesas lançadas e transferências são determinísticas por PEP (não há extrato de despesas no banco).
export const AGING_LIMITE_DESPESAS = 120;
export function diagnosticoDespesa({ totalAFaturar, agingDias, despesasIncluidas }) {
  if (!(totalAFaturar > 0)) return { acao: 'concluido', rotulo: 'Concluído / Sem Saldo', motivo: 'Sem saldo de despesas a faturar (ND, Write-Off ou transferência já concluídos).', servicos: [] };
  if (despesasIncluidas === 'Sim') return { acao: 'wo', rotulo: 'Solicitar Write-Off (WO)', motivo: 'Contrato All-in (despesas incluídas nos honorários): sem reembolso pelo cliente.', servicos: [8] };
  if (agingDias > AGING_LIMITE_DESPESAS) return { acao: 'wo', rotulo: 'Solicitar Write-Off (WO)', motivo: `Aging de ${agingDias} dias (> ${AGING_LIMITE_DESPESAS}): acima do prazo aceito pelo cliente para reembolso.`, servicos: [8] };
  return { acao: 'nd', rotulo: 'Emitir Faturamento / ND', servicos: [7],
    motivo: despesasIncluidas === 'Não' ? `Contrato prevê reembolso de despesas; aging de ${agingDias} dias (≤ ${AGING_LIMITE_DESPESAS}).`
      : `Aging de ${agingDias} dias (≤ ${AGING_LIMITE_DESPESAS}). Pricing sem "Despesas incluídas?" preenchido: confirme o reembolso com o Gerente.` };
}
export function carregarDespesasFaturar() {
  sincronizarLancamentos();
  const peps = carregarPeps().filter(x => x.situacaoPmo !== 'ENCERRADO');
  // Cada ND/WO abate a linha do código informado no chamado (PEP ou Projeto raiz); código desconhecido cai no Projeto raiz.
  const codigos = new Set(peps.map(x => x.codigo));
  const porLinha = {};
  Object.values(lancamentosPorPep('despesas')).flat().forEach(l => {
    const alvo = codigos.has(l.pep_informado) ? l.pep_informado : (codigos.has(baseDoCodigo(l.pep_informado || l.pep)) ? baseDoCodigo(l.pep_informado || l.pep) : l.pep);
    (porLinha[alvo] = porLinha[alvo] || []).push(l);
  });
  return peps.map(x => {
    const ls = porLinha[x.codigo] || [];
    const nd = r2(ls.filter(l => l.tipo === 'nd').reduce((a, l) => a + l.valor, 0));
    const wo = r2(ls.filter(l => l.tipo === 'wo').reduce((a, l) => a + l.valor, 0));
    const seed = hash(x.codigo);
    const lancadas = r2(x.orcamento ? x.orcamento * (0.04 + (seed % 8) / 100) : 1000 + (seed % 9000));
    const totalTransferido = r2(((seed >> 3) % 3 === 0) ? lancadas * 0.1 : 0);
    const totalDespesas = r2(Math.max(lancadas, nd + wo + totalTransferido));
    const totalAFaturar = r2(Math.max(0, totalDespesas - wo - nd - totalTransferido));
    const agingDias = 30 + (seed % 220);
    const diagnostico = diagnosticoDespesa({ totalAFaturar, agingDias, despesasIncluidas: x.despesasIncluidas });
    return {
      codigo: x.codigo, projetoPai: x.projetoPai, cliente: x.cliente, bp: x.bp,
      empresa: x.empresa, escritorio: x.escritorio, prefixo: x.prefixo,
      socio: x.socio, gerente: x.gerente, despesasIncluidas: x.despesasIncluidas,
      totalDespesas, totalNd: nd, totalBaixadoWo: wo, totalTransferido, totalAFaturar,
      agingDias, aging180: agingDias > 180, agingAlerta: agingDias > AGING_LIMITE_DESPESAS, diagnostico,
      historico: ls.map(l => ({ protocolo: l.protocolo, tipo: l.tipo, valor: l.valor, data: l.data, texto: textoHistorico(l) }))
    };
  });
}
export function kpisDespesas(linhas) {
  const L = linhas || carregarDespesasFaturar();
  return {
    totalPeps: L.length,
    totalDespesas: r2(L.reduce((s, x) => s + x.totalDespesas, 0)),
    totalNd: r2(L.reduce((s, x) => s + x.totalNd, 0)),
    totalWo: r2(L.reduce((s, x) => s + x.totalBaixadoWo, 0)),
    totalAFaturar: r2(L.reduce((s, x) => s + x.totalAFaturar, 0)),
    aging180: L.filter(x => x.aging180).length
  };
}

// KPIs do portfólio (5 cards).
export function calcularKpis(linhas) {
  const L = linhas || carregarPeps();
  const ativos = L.filter(x => x.situacaoPmo === 'ATIVO');
  const bloqueados = L.filter(x => x.situacaoPmo === 'BLOQUEADO');
  return {
    totalPeps: L.length,
    pepsAtivos: ativos.length,
    pepsBloqueados: bloqueados.length,
    orcamentoAtivo: r2(ativos.reduce((s, x) => s + x.orcamento, 0)),
    saldoAtivo: r2(ativos.reduce((s, x) => s + x.saldo, 0))
  };
}

// Consolidação por entidade legal (para a aba Dashboard).
export function consolidarPorEntidade(linhas) {
  const L = linhas || carregarPeps();
  const map = {};
  L.forEach(x => {
    const p = x.prefixo || '—';
    map[p] = map[p] || { entidade: p, peps: 0, ativos: 0, orcamento: 0, saldo: 0 };
    map[p].peps++; if (x.situacaoPmo === 'ATIVO') map[p].ativos++;
    map[p].orcamento = r2(map[p].orcamento + x.orcamento);
    map[p].saldo = r2(map[p].saldo + x.saldo);
  });
  return Object.values(map).sort((a, b) => b.orcamento - a.orcamento);
}

const fmtBRL = n => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------- Planilha executiva .xlsx de 3 abas ----------
function styleHeader(cell) { cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_HEADER } }; cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; }
function styleFaixa(cell) { cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 13 }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_FAIXA } }; cell.alignment = { vertical: 'middle', horizontal: 'left' }; }
function borda() { const b = { style: 'thin', color: { argb: COR_BORDA } }; return { top: b, left: b, bottom: b, right: b }; }

export async function gerarXlsxConsultaSap() {
  const linhas = carregarPeps();
  const kpis = calcularKpis(linhas);
  const consol = consolidarPorEntidade(linhas);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Central de Solicitações 0800 — PMO'; wb.created = new Date();

  // ===== Aba 1: Dashboard_Executivo_SAP =====
  const ws1 = wb.addWorksheet('Dashboard_Executivo_SAP', { properties: { tabColor: { argb: COR_FAIXA } }, views: [{ showGridLines: false }] });
  ws1.columns = [{ width: 34 }, { width: 22 }, { width: 16 }, { width: 18 }, { width: 18 }];
  ws1.mergeCells('A1:E1');
  const t1 = ws1.getCell('A1'); t1.value = 'PwC Brasil • Consulta SAP PS Executiva (CJ20N / CN43N) — Portfólio de PEPs'; styleFaixa(t1); ws1.getRow(1).height = 26;
  ws1.mergeCells('A2:E2'); const t2 = ws1.getCell('A2'); t2.value = 'Gerado em ' + new Date().toLocaleString('pt-BR'); t2.font = { italic: true, color: { argb: 'FF555555' } };

  // KPI cards (rótulo + valor).
  const kpiDefs = [
    ['Total de PEPs no Portfólio', kpis.totalPeps, 'num'],
    ['PEPs Ativos (LIB / ABER)', kpis.pepsAtivos, 'ok'],
    ['PEPs Bloqueados (BLQ / REL)', kpis.pepsBloqueados, 'alerta'],
    ['Orçamento Ativo Contratado (R$)', kpis.orcamentoAtivo, 'brl'],
    ['Saldo a Faturar em PEPs Ativos (R$)', kpis.saldoAtivo, 'brl']
  ];
  let rr = 4;
  kpiDefs.forEach(([lbl, val, tipo]) => {
    const rot = ws1.getCell('A' + rr); rot.value = lbl; rot.font = { bold: true }; rot.border = borda();
    ws1.mergeCells(`B${rr}:C${rr}`);
    const cel = ws1.getCell('B' + rr); cel.value = (tipo === 'brl') ? Number(val) : val;
    if (tipo === 'brl') cel.numFmt = '"R$" #,##0.00';
    cel.font = { bold: true, size: 13, color: { argb: tipo === 'ok' ? COR_OK : (tipo === 'alerta' ? COR_ALERTA : (tipo === 'brl' ? COR_FAIXA : COR_HEADER)) } };
    cel.alignment = { horizontal: 'center' }; cel.border = borda();
    ws1.getRow(rr).height = 22; rr++;
  });

  // Consolidação por entidade.
  rr += 1;
  ws1.mergeCells(`A${rr}:E${rr}`); const ch = ws1.getCell('A' + rr); ch.value = 'Consolidação por Entidade Legal'; styleHeader(ch); ch.alignment = { horizontal: 'left' }; rr++;
  const consCab = ['Entidade', 'PEPs', 'Ativos', 'Orçamento (R$)', 'Saldo a Faturar (R$)'];
  const hr = ws1.getRow(rr); consCab.forEach((c, i) => { const cc = hr.getCell(i + 1); cc.value = c; cc.font = { bold: true }; cc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_ZEBRA } }; cc.border = borda(); }); rr++;
  const consIni = rr;
  consol.forEach((e, i) => {
    const row = ws1.getRow(rr);
    row.getCell(1).value = e.entidade; row.getCell(2).value = e.peps; row.getCell(3).value = e.ativos;
    row.getCell(4).value = e.orcamento; row.getCell(5).value = e.saldo;
    [4, 5].forEach(c => row.getCell(c).numFmt = '"R$" #,##0.00');
    if (i % 2 === 1) for (let c = 1; c <= 5; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_ZEBRA } };
    for (let c = 1; c <= 5; c++) row.getCell(c).border = borda();
    rr++;
  });
  const consFim = rr - 1;
  // "Gráfico" de barras do orçamento por entidade (barras em Data Bar).
  if (consFim >= consIni) {
    ws1.addConditionalFormatting({ ref: `D${consIni}:D${consFim}`, rules: [{ type: 'dataBar', cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: COR_FAIXA } }] });
  }

  // ===== Aba 2: Consulta_SAP_PEPs (20 colunas) =====
  const ws2 = wb.addWorksheet('Consulta_SAP_PEPs', { properties: { tabColor: { argb: COR_FAIXA } }, views: [{ state: 'frozen', ySplit: 2 }] });
  const cols = [
    ['Código PEP', 18], ['Tipo PEP', 14], ['Projeto Pai (Raiz)', 18], ['Status SAP', 13], ['Situação PMO', 13],
    ['Apontamento', 12], ['Faturamento', 12], ['Cliente (BP, Razão Social)', 32], ['CNPJ', 20], ['Empresa / Escritório', 20],
    ['LoS / Sub-LoS', 18], ['Centro de Custo', 13], ['Orçamento Total (R$)', 16], ['Faturado Acum. (R$)', 16], ['Saldo a Faturar (R$)', 16],
    ['Horas Realiz.', 11], ['Horas Orçadas', 12], ['% Burn Horas', 12], ['Sócio / Gerente', 28], ['Alerta Vigência / SLA', 20]
  ];
  ws2.columns = cols.map(c => ({ width: c[1] }));
  ws2.mergeCells('A1:T1'); const f2 = ws2.getCell('A1'); f2.value = 'Consulta SAP PS — Extrato Analítico de PEPs (20 colunas)'; styleFaixa(f2); ws2.getRow(1).height = 22;
  const hr2 = ws2.getRow(2); cols.forEach((c, i) => { const cc = hr2.getCell(i + 1); cc.value = c[0]; styleHeader(cc); }); ws2.getRow(2).height = 30;

  const P = 3;
  linhas.forEach((x, i) => {
    const R = P + i; const row = ws2.getRow(R);
    const bpNome = x.bp ? `(${String(x.bp).replace(/\D/g, '').slice(-5)}, ${x.cliente})` : x.cliente;
    const vals = [
      x.codigo, x.tipoPep, x.projetoPai, x.statusSap, x.situacaoPmo, x.apontamento, x.faturamento,
      bpNome, x.cnpj, [x.empresa, x.escritorio].filter(Boolean).join(' / '), x.losSubLos, x.centroCusto,
      x.orcamento, x.faturado, x.saldo, x.horasRealiz, x.horasOrcadas, x.pctBurn / 100,
      [x.socio, x.gerente].filter(Boolean).join(' / '), x.alerta
    ];
    vals.forEach((v, c) => { row.getCell(c + 1).value = v; });
    [13, 14, 15].forEach(c => row.getCell(c).numFmt = '"R$" #,##0.00');
    row.getCell(18).numFmt = '0%';
    // cor do status PMO
    const corSit = x.situacaoPmo === 'ATIVO' ? COR_OK : (x.situacaoPmo === 'BLOQUEADO' ? COR_ALERTA : COR_ENC);
    row.getCell(5).font = { bold: true, color: { argb: corSit } };
    if (i % 2 === 1) for (let c = 1; c <= 20; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_ZEBRA } };
    for (let c = 1; c <= 20; c++) { row.getCell(c).border = borda(); if ([4, 5, 6, 7, 12, 16, 17, 18].includes(c)) row.getCell(c).alignment = { horizontal: 'center' }; }
    row.getCell(18).value = { formula: `IF(Q${R}=0,0,P${R}/Q${R})` }; // % Burn = Realiz/Orçadas
  });
  const U = P + linhas.length - 1;
  if (U >= P) {
    // Totalizadores
    const tot = ws2.getRow(U + 1);
    tot.getCell(1).value = 'TOTAL GERAL';
    tot.getCell(13).value = { formula: `SUM(M${P}:M${U})` };
    tot.getCell(14).value = { formula: `SUM(N${P}:N${U})` };
    tot.getCell(15).value = { formula: `SUM(O${P}:O${U})` };
    tot.getCell(16).value = { formula: `SUM(P${P}:P${U})` };
    tot.getCell(17).value = { formula: `SUM(Q${P}:Q${U})` };
    for (let c = 1; c <= 20; c++) { const cc = tot.getCell(c); cc.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_HEADER } }; cc.border = borda(); if ([13, 14, 15].includes(c)) cc.numFmt = '"R$" #,##0.00'; }
    // Data Bar visual na coluna % Burn (R)
    ws2.addConditionalFormatting({ ref: `R${P}:R${U}`, rules: [{ type: 'dataBar', cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 1 }], color: { argb: COR_FAIXA } }] });
    ws2.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: 20 } };
  }

  // ===== Aba 3: Matriz_Governanca_SAP =====
  const ws3 = wb.addWorksheet('Matriz_Governanca_SAP', { properties: { tabColor: { argb: COR_FAIXA } } });
  ws3.columns = [{ width: 18 }, { width: 22 }, { width: 24 }, { width: 46 }];
  ws3.mergeCells('A1:D1'); const f3 = ws3.getCell('A1'); f3.value = 'Matriz de Governança SAP PS — Status × Regras Operacionais'; styleFaixa(f3); ws3.getRow(1).height = 22;
  const cab3 = ['Status SAP', 'Situação PMO', 'Apontamento / Faturamento', 'Regra de Governança'];
  const h3 = ws3.getRow(2); cab3.forEach((c, i) => { const cc = h3.getCell(i + 1); cc.value = c; styleHeader(cc); cc.alignment = { horizontal: 'left' }; });
  const matriz = [
    ['LIB / ABER', 'ATIVO', 'Liberado / Em aberto', 'PEP operacional: aparece nos tamborzinhos, aceita apontamento e faturamento.'],
    ['BLQ / REL', 'BLOQUEADO', 'Bloqueado / Em aberto', 'PEP temporariamente bloqueado (ex.: fechamento fiscal); não fatura até reliberar.'],
    ['ENTE', 'SUBSTITUÍDO', 'Transferido', 'PEP substituído por PEP Espelho; lançamentos transferidos.'],
    ['ENCE', 'ENCERRADO', 'Encerrado', 'PEP concluído: sai dos tamborzinhos de operação ativa; reabrir via serviço 12.']
  ];
  let r3 = 3;
  matriz.forEach((m, i) => {
    const row = ws3.getRow(r3);
    m.forEach((v, c) => { row.getCell(c + 1).value = v; row.getCell(c + 1).border = borda(); row.getCell(c + 1).alignment = { vertical: 'middle', wrapText: true }; });
    if (i % 2 === 1) for (let c = 1; c <= 4; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_ZEBRA } };
    row.getCell(1).font = { bold: true };
    ws3.getRow(r3).height = 30; r3++;
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
}
