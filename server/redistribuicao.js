// Fluxo de REDISTRIBUIÇÃO DE HORAS (subtipo do processo 05. Alteração).
// Monta o plano De/Para pelas 14 categorias profissionais REAIS da seção "5. Distribuição de Horas"
// da Engagement Pricing Tool (mesmas taxas de custo/venda do front), gera a planilha .xlsx oficial
// de 3 abas (calculando Custo CEM e Preço sugerido De/Para) e atualiza o horas_json da Pricing Tool.
import ExcelJS from 'exceljs';
import { formatBP } from './ai.js';

// Mime oficial do .xlsx (Office Open XML).
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Paleta corporativa PwC (mesma dos PDFs executivos).
const COR_HEADER = 'FF2D2D2D';  // cabeçalho escuro
const COR_FAIXA = 'FFD04A02';   // faixa laranja PwC
const COR_ZEBRA = 'FFF3F3F3';   // linha zebrada
const COR_BORDA = 'FFD9D9D9';
const COR_OK = 'FF1E8E3E';
const COR_ALERTA = 'FFB00020';

// 14 categorias OFICIAIS (nome, taxa de custo, taxa de venda) — idênticas à seção 5 da Pricing Tool
// (web/js/pricing.js CATEGORIAS). Esta é a fonte única usada no e-mail, na planilha e na Pricing.
export const CATEGORIAS_PRICING = [
  { categoria: 'Partner', custo: 2330.16, venda: 6256.80 },
  { categoria: 'Associate Partner', custo: 675.21, venda: 1813.02 },
  { categoria: 'Director 2', custo: 598.93, venda: 1608.20 },
  { categoria: 'Director 1', custo: 598.93, venda: 1608.20 },
  { categoria: 'Senior Manager 2', custo: 460.38, venda: 1236.19 },
  { categoria: 'Senior Manager 1', custo: 388.89, venda: 1044.22 },
  { categoria: 'Manager 2', custo: 288.18, venda: 773.81 },
  { categoria: 'Manager 1', custo: 231.29, venda: 621.04 },
  { categoria: 'Senior Associate 2', custo: 125.41, venda: 336.73 },
  { categoria: 'Senior Associate 1', custo: 101.62, venda: 272.86 },
  { categoria: 'Associate 2', custo: 71.02, venda: 190.69 },
  { categoria: 'Associate 1', custo: 66.49, venda: 178.54 },
  { categoria: 'Administrativo/Specialist', custo: 74.78, venda: 200.79 },
  { categoria: 'Intern/Aprendiz', custo: 31.94, venda: 85.77 }
];
// Alias mantido por compatibilidade (passou a ser a lista completa de 14 níveis).
export const CATEGORIAS_REDIST = CATEGORIAS_PRICING;
const CAT_INDEX = Object.fromEntries(CATEGORIAS_PRICING.map((c, i) => [c.categoria, i]));

// Horas De de referência por categoria (exemplo oficial do template, usado quando não há Pricing).
const DE_REFERENCIA = {
  'Partner': 4, 'Associate Partner': 6, 'Director 2': 8, 'Director 1': 10,
  'Senior Manager 2': 12, 'Senior Manager 1': 16, 'Manager 2': 24, 'Manager 1': 30,
  'Senior Associate 2': 50, 'Senior Associate 1': 60, 'Associate 2': 80, 'Associate 1': 90,
  'Administrativo/Specialist': 20, 'Intern/Aprendiz': 40
};
// Variação Para-De de referência (exemplo oficial — equilíbrio financeiro neutro).
const VAR_REFERENCIA = {
  'Partner': -1, 'Senior Manager 2': 2, 'Manager 2': 4, 'Senior Associate 2': 6,
  'Associate 2': -8, 'Associate 1': -4
};

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function brl(n) { return (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

// Horas atuais por categoria a partir do horas_json salvo na Pricing Tool (casamento direto por nome).
export function horasPorCategoria(horasJson) {
  const base = Object.fromEntries(CATEGORIAS_PRICING.map(c => [c.categoria, 0]));
  (horasJson || []).forEach(r => { if (base[r.categoria] !== undefined) base[r.categoria] += Number(r.horas) || 0; });
  return base;
}
// Alias de compatibilidade (nome anterior).
export const horasAtuaisDoPricing = horasPorCategoria;

// Plano De/Para determinístico pelas 14 categorias. Se vier `horasDe` (do Pricing), usa-as como base
// e aplica as variações de referência; senão parte dos valores do template oficial.
export function planejarRedistribuicao(ctx = {}) {
  const temBase = ctx.horasDe && Object.values(ctx.horasDe).some(v => Number(v) > 0);
  const deBase = temBase ? ctx.horasDe : DE_REFERENCIA;

  const linhas = CATEGORIAS_PRICING.map(({ categoria, custo, venda }) => {
    const de = Math.max(0, Math.round(Number(deBase[categoria]) || 0));
    const variacao = Number(VAR_REFERENCIA[categoria] || 0);
    const para = Math.max(0, de + variacao);
    return {
      categoria, custo, venda,
      de, para, variacao: para - de,
      custoCemDe: round2(de * custo), custoCemPara: round2(para * custo),
      precoDe: round2(de * venda), precoPara: round2(para * venda),
      variacaoValor: round2((para - de) * venda)
    };
  });

  const t = {
    totalDe: linhas.reduce((s, l) => s + l.de, 0),
    totalPara: linhas.reduce((s, l) => s + l.para, 0),
    custoCemDe: round2(linhas.reduce((s, l) => s + l.custoCemDe, 0)),
    custoCemPara: round2(linhas.reduce((s, l) => s + l.custoCemPara, 0)),
    precoDe: round2(linhas.reduce((s, l) => s + l.precoDe, 0)),
    precoPara: round2(linhas.reduce((s, l) => s + l.precoPara, 0))
  };
  t.variacaoHoras = t.totalPara - t.totalDe;
  t.deltaValor = round2(t.precoPara - t.precoDe);
  const equilibrado = Math.abs(t.deltaValor) <= Math.max(1, t.precoDe * 0.02); // tolerância 2% (venda)

  return {
    linhas, totais: t, equilibrado,
    motivo: ctx.motivoRedistribuicao || 'Solicitação formal do cliente priorizando análise sênior, mantendo o valor total do contrato.',
    impactoFaturamento: equilibrado ? 'Sem impacto no faturamento total (remanejamento neutro).' : 'Atenção: variação líquida de valor detectada — revisar antes de aprovar.',
    socio: ctx.socio || '—', gerente: ctx.gerente || '—',
    socioEmail: ctx.socioEmail || null, gerenteEmail: ctx.gerenteEmail || null
  };
}

// Converte o plano em um novo horas_json para a Pricing Tool (casamento direto por categoria),
// preservando as taxas; recalcula custo_total e honorario_linha de cada linha.
export function aplicarNoHorasJson(horasJson, plano) {
  const atual = Array.isArray(horasJson) ? horasJson.map(r => ({ ...r })) : [];
  const porCat = Object.fromEntries(atual.map((r, i) => [r.categoria, i]));
  plano.linhas.forEach(l => {
    const taxaCusto = l.custo, taxaVenda = l.venda;
    if (porCat[l.categoria] != null) {
      const r = atual[porCat[l.categoria]];
      r.horas = l.para;
      r.rate_custo = r.rate_custo != null ? r.rate_custo : taxaCusto;
      r.rate_venda = r.rate_venda != null ? r.rate_venda : taxaVenda;
      r.custo_total = round2(l.para * (r.rate_custo || taxaCusto));
      r.honorario_linha = round2(l.para * (r.rate_venda || taxaVenda));
    } else {
      atual.push({ categoria: l.categoria, horas: l.para, rate_custo: taxaCusto, rate_venda: taxaVenda, custo_total: round2(l.para * taxaCusto), honorario_linha: round2(l.para * taxaVenda) });
    }
  });
  // mantém a ordem oficial das 14 categorias
  atual.sort((a, b) => (CAT_INDEX[a.categoria] ?? 99) - (CAT_INDEX[b.categoria] ?? 99));
  return atual;
}

// ---------- Geração da planilha .xlsx oficial (3 abas) ----------

function styleHeaderCell(cell) {
  cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_HEADER } };
  cell.alignment = { vertical: 'middle', horizontal: 'left' };
}
function styleFaixa(cell) {
  cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 12 };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_FAIXA } };
  cell.alignment = { vertical: 'middle', horizontal: 'left' };
}
function bordaFina() { const b = { style: 'thin', color: { argb: COR_BORDA } }; return { top: b, left: b, bottom: b, right: b }; }

// Aba de pares label/valor (abas 1 e 2).
function abaPares(ws, titulo, pares) {
  ws.columns = [{ width: 42 }, { width: 62 }];
  ws.mergeCells('A1:B1');
  const faixa = ws.getCell('A1'); faixa.value = 'PwC Brasil • Central de Governança PMO & Faturamento'; styleFaixa(faixa);
  ws.getRow(1).height = 24;
  ws.mergeCells('A2:B2');
  const h = ws.getCell('A2'); h.value = titulo; styleHeaderCell(h);
  ws.getRow(2).height = 20;
  const hc = ws.getRow(3); hc.getCell(1).value = 'Campo'; hc.getCell(2).value = 'Valor';
  [1, 2].forEach(c => { const cell = hc.getCell(c); cell.font = { bold: true }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_ZEBRA } }; cell.border = bordaFina(); });
  let r = 4;
  pares.forEach(([campo, valor], i) => {
    const row = ws.getRow(r++);
    row.getCell(1).value = campo;
    row.getCell(2).value = valor == null ? '—' : valor;
    row.getCell(1).font = { bold: true };
    if (i % 2 === 1) [1, 2].forEach(c => { row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_ZEBRA } }; });
    [1, 2].forEach(c => { row.getCell(c).border = bordaFina(); row.getCell(c).alignment = { vertical: 'middle', wrapText: true }; });
  });
}

// Gera o Workbook completo (4 abas) e devolve um Buffer .xlsx.
export async function gerarXlsxRedistribuicao(ctx, plano) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Central de Solicitações 0800 — PMO'; wb.created = new Date();

  // ---- Aba 1: Dados do Cliente ----
  const ws1 = wb.addWorksheet('1_Dados_Cliente', { properties: { tabColor: { argb: COR_FAIXA } } });
  abaPares(ws1, '1. Dados do Cliente', [
    ['Cliente (BP, Razão Social)', formatBP(ctx.bpCliente, ctx.cliente)],
    ['CNPJ do Cliente', ctx.cnpj || '—'],
    ['Grupo Econômico', ctx.grupoEconomico || '—'],
    ['Indústria / Setor', [ctx.industriaDesc, ctx.industriaCod].filter(Boolean).join(' (') + (ctx.industriaCod ? ')' : '')],
    ['Contato Principal do Cliente', ctx.contatoNome || '—'],
    ['E-mail do Contato (Cliente)', ctx.contatoEmail || '—'],
    ['Responsável Financeiro (Contas a Pagar)', ctx.apNome || '—'],
    ['E-mail Contas a Pagar', ctx.apEmail || '—'],
    ['Endereço', ctx.enderecoCliente || '—'],
    ['Município / UF', ctx.municipioPagador || ctx.municipioCliente || '—'],
    ['Data da Solicitação do Cliente', ctx.dataSolicitacao || new Date().toLocaleDateString('pt-BR')]
  ]);

  // ---- Aba 2: Detalhamento da Alteração / Redistribuição ----
  const wsD = wb.addWorksheet('2_Detalhamento', { properties: { tabColor: { argb: COR_FAIXA } } });
  wsD.columns = [{ width: 24 }, { width: 24 }, { width: 26 }, { width: 10 }, { width: 10 }, { width: 12 }, { width: 18 }, { width: 60 }];
  wsD.mergeCells('A1:H1');
  const fD = wsD.getCell('A1'); fD.value = 'PwC Brasil • Central de Governança PMO & Faturamento'; styleFaixa(fD); wsD.getRow(1).height = 24;
  wsD.mergeCells('A2:H2');
  const hD = wsD.getCell('A2'); hD.value = '2. Detalhamento da Alteração / Redistribuição'; styleHeaderCell(hD); wsD.getRow(2).height = 20;
  const cabD = ['PEP Origem', 'PEP Destino', 'Categoria', 'Horas De', 'Horas Para', 'Variação (h)', 'Valor (R$)', 'Justificativa'];
  const rD = wsD.getRow(3); cabD.forEach((c, i) => { const cell = rD.getCell(i + 1); cell.value = c; styleHeaderCell(cell); cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
  const pepO = ctx.pepOrigem || ctx.pep || ctx.projeto || '—', pepD = ctx.pepDestino || ctx.pep || ctx.projeto || '—';
  const movs = plano.linhas.filter(l => l.para !== l.de);
  (movs.length ? movs : plano.linhas).forEach((l, i) => {
    const row = wsD.getRow(4 + i);
    const vals = [pepO, pepD, l.categoria, l.de, l.para, l.para - l.de, Math.round((l.para - l.de) * l.venda * 100) / 100, plano.motivo || '—'];
    vals.forEach((v, j) => { const c = row.getCell(j + 1); c.value = v; c.border = bordaFina(); c.alignment = { vertical: 'middle', wrapText: j === 7, horizontal: j >= 3 && j <= 6 ? 'center' : 'left' }; if (i % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_ZEBRA } }; });
    row.getCell(7).numFmt = '#,##0.00';
  });

  // ---- Aba 3: Dados do PEP ----
  const ws2 = wb.addWorksheet('3_Dados_PEP', { properties: { tabColor: { argb: COR_FAIXA } } });
  abaPares(ws2, '2. Dados do Projeto / PEP', [
    ['Código do Projeto / PEP', ctx.pep || ctx.projeto || '—'],
    ['Nome do Projeto', ctx.nomeProjeto || ('Projeto ' + String(ctx.cliente || '').split(' ')[0])],
    ['Perfil do Projeto', ctx.perfil || 'PC'],
    ['Empresa Contratada', ctx.empresaContratada || '—'],
    ['Escritório Contratado', ctx.escritorio || '—'],
    ['LoS / Sub-LoS', [ctx.los, ctx.subLos].filter(Boolean).join(' / ')],
    ['Centro de Custo', ctx.centroCusto || '—'],
    ['Sócio Responsável', [ctx.socio, ctx.socioEmail && ('(' + ctx.socioEmail + ')')].filter(Boolean).join(' ')],
    ['Gerente Responsável', [ctx.gerente, ctx.gerenteEmail && ('(' + ctx.gerenteEmail + ')')].filter(Boolean).join(' ')],
    ['Opportunity ID (Salesforce)', ctx.opportunityId || '—'],
    ['Vigência do Projeto', [ctx.dataInicio, ctx.dataFim].filter(Boolean).join(' a ')],
    ['Valor Total Contratado (BRL)', Number(ctx.valorProposta) || plano.totais.precoPara]
  ]);
  const vtc = ws2.getCell('B13'); if (vtc) vtc.numFmt = '#,##0.00';

  // ---- Aba 3: Redistribuição de Horas (14 níveis, De/Para, Custo CEM e Preço sugerido com fórmulas) ----
  const ws3 = wb.addWorksheet('4_Redistribuicao_Horas', { properties: { tabColor: { argb: COR_FAIXA } } });
  // Colunas: A Categoria | B TaxaCusto | C TaxaVenda | D De | E Para | F Var(h)
  //          G CustoCEM De | H CustoCEM Para | I Preço De | J Preço Para | K Var(R$ venda)
  ws3.columns = [
    { width: 24 }, { width: 13 }, { width: 13 }, { width: 8 }, { width: 8 }, { width: 9 },
    { width: 15 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 15 }
  ];
  ws3.mergeCells('A1:K1');
  const f3 = ws3.getCell('A1'); f3.value = 'PwC Brasil • Redistribuição de Horas (De → Para) — Seção 5. Distribuição de Horas'; styleFaixa(f3); ws3.getRow(1).height = 24;
  ws3.mergeCells('A2:K2');
  const sub = ws3.getCell('A2'); sub.value = 'Cliente: ' + formatBP(ctx.bpCliente, ctx.cliente) + '  |  PEP: ' + (ctx.pep || ctx.projeto || '—');
  sub.font = { italic: true, color: { argb: 'FF555555' } }; ws3.getRow(2).height = 18;

  const cab = ['Categoria Profissional', 'Taxa de Custo (R$)', 'Taxa de Venda (R$)', 'De (h)', 'Para (h)', 'Variação (h)', 'Custo CEM De (R$)', 'Custo CEM Para (R$)', 'Preço Sugerido De (R$)', 'Preço Sugerido Para (R$)', 'Variação (R$)'];
  const hr = ws3.getRow(3); cab.forEach((c, i) => { const cell = hr.getCell(i + 1); cell.value = c; styleHeaderCell(cell); cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; });
  ws3.getRow(3).height = 34;

  const P = 4; // primeira linha de dados
  plano.linhas.forEach((l, i) => {
    const R = P + i;
    const row = ws3.getRow(R);
    row.getCell(1).value = l.categoria;
    row.getCell(2).value = l.custo;
    row.getCell(3).value = l.venda;
    row.getCell(4).value = l.de;
    row.getCell(5).value = l.para;
    // Fórmulas DINÂMICAS (recalculam se o usuário editar De/Para ou as taxas):
    row.getCell(6).value = { formula: `E${R}-D${R}` };            // variação horas
    row.getCell(7).value = { formula: `D${R}*B${R}` };            // Custo CEM De
    row.getCell(8).value = { formula: `E${R}*B${R}` };            // Custo CEM Para
    row.getCell(9).value = { formula: `D${R}*C${R}` };            // Preço sugerido De
    row.getCell(10).value = { formula: `E${R}*C${R}` };           // Preço sugerido Para
    row.getCell(11).value = { formula: `J${R}-I${R}` };           // variação R$ (venda)
    [2, 3, 7, 8, 9, 10, 11].forEach(c => row.getCell(c).numFmt = '#,##0.00');
    if (i % 2 === 1) for (let c = 1; c <= 11; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_ZEBRA } };
    for (let c = 1; c <= 11; c++) { row.getCell(c).border = bordaFina(); if (c >= 2) row.getCell(c).alignment = { horizontal: 'center' }; }
  });

  // Totais (SUM por coluna).
  const U = P + plano.linhas.length - 1;
  const tot = ws3.getRow(U + 1);
  tot.getCell(1).value = 'TOTAL GERAL';
  [4, 5, 6, 7, 8, 9, 10, 11].forEach(c => { const col = String.fromCharCode(64 + c); tot.getCell(c).value = { formula: `SUM(${col}${P}:${col}${U})` }; });
  for (let c = 1; c <= 11; c++) { const cell = tot.getCell(c); cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_HEADER } }; cell.border = bordaFina(); if (c >= 2) cell.alignment = { horizontal: 'center' }; if ([2, 3, 7, 8, 9, 10, 11].includes(c)) cell.numFmt = '#,##0.00'; }

  // Validação automática de equilíbrio financeiro (variação total de PREÇO ≈ 0).
  const val = ws3.getRow(U + 2);
  ws3.mergeCells(`A${U + 2}:K${U + 2}`);
  const vc = val.getCell(1);
  vc.value = { formula: `IF(ABS(K${U + 1})<=1,"✔ EQUILÍBRIO FINANCEIRO MANTIDO (variação de preço ≈ R$ 0,00)","⚠ ATENÇÃO: variação líquida de R$ "&TEXT(K${U + 1},"#,##0.00")&" — revisar antes de aprovar")` };
  vc.font = { bold: true, color: { argb: plano.equilibrado ? COR_OK : COR_ALERTA } };
  vc.alignment = { horizontal: 'center' }; val.height = 20;

  // Bloco final (Motivo, Impacto, Aprovação, Ação no Sistema).
  let rr = U + 4;
  const bloco = [
    ['Motivo da Redistribuição', plano.motivo],
    ['Impacto no Faturamento', plano.impactoFaturamento],
    ['Aprovação Sócio / Gerente', `${plano.socio} / ${plano.gerente}`],
    ['Ação no Sistema', `horas_json da Engagement Pricing Tool atualizado para o PEP ${ctx.pep || ctx.projeto || ''}.`]
  ];
  bloco.forEach(([k, v]) => {
    ws3.mergeCells(`A${rr}:C${rr}`); ws3.mergeCells(`D${rr}:K${rr}`);
    const ck = ws3.getCell(`A${rr}`), cv = ws3.getCell(`D${rr}`);
    ck.value = k; ck.font = { bold: true, color: { argb: 'FFFFFFFF' } }; ck.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_FAIXA } }; ck.alignment = { vertical: 'middle' };
    cv.value = v; cv.alignment = { vertical: 'middle', wrapText: true };
    ck.border = bordaFina(); cv.border = bordaFina();
    ws3.getRow(rr).height = 22; rr++;
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
}
