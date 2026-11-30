// Fluxo de REDISTRIBUIÇÃO DE HORAS (subtipo do processo 05. Alteração).
// Monta o plano De/Para por categoria, gera a planilha .xlsx oficial de 3 abas
// (template Planilha_Redistribuicao_Horas_PMO) e atualiza o horas_json da Pricing Tool.
// Mantém o equilíbrio financeiro do contrato (remanejamento neutro).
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

// 5 categorias oficiais da redistribuição, com taxa horária de venda (BRL) de referência.
// As taxas batem com o template oficial (CSV Template_Redistribuicao_Horas_PMO).
export const CATEGORIAS_REDIST = [
  { categoria: 'Partner', taxa: 1250.00 },
  { categoria: 'Director', taxa: 980.00 },
  { categoria: 'Manager', taxa: 650.00 },
  { categoria: 'Senior Associate', taxa: 420.00 },
  { categoria: 'Associate', taxa: 280.00 }
];
const TAXA_DE = Object.fromEntries(CATEGORIAS_REDIST.map(c => [c.categoria, c.taxa]));

// Mapeia as categorias detalhadas da Pricing (Director 1/2, Manager 1/2, ...) para as 5 macro.
export function macroCategoria(cat) {
  const c = String(cat || '').toLowerCase();
  if (c.startsWith('partner')) return 'Partner';
  if (c.startsWith('director')) return 'Director';
  if (c.includes('senior associate')) return 'Senior Associate';
  if (c.startsWith('manager') || c.includes('senior manager') || c.includes('associate partner')) return 'Manager';
  if (c.startsWith('associate')) return 'Associate';
  return null; // administrativo/intern não entram na redistribuição macro
}

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function brl(n) { return (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

// Soma as horas por macro-categoria a partir do horas_json salvo na Pricing Tool.
export function horasAtuaisDoPricing(horasJson) {
  const base = Object.fromEntries(CATEGORIAS_REDIST.map(c => [c.categoria, 0]));
  (horasJson || []).forEach(r => {
    const m = macroCategoria(r.categoria);
    if (m) base[m] += Number(r.horas) || 0;
  });
  return base;
}

// Plano De/Para determinístico (iguais no e-mail e na planilha) a partir de uma semente (PEP/cliente).
// Mantém o equilíbrio: a soma das variações de VALOR tende a zero (remanejamento neutro).
// Se vier `horasDe` (horas reais do Pricing), usa-as como ponto de partida.
export function planejarRedistribuicao(ctx = {}) {
  const seedStr = String(ctx.pep || ctx.projeto || ctx.cliente || 'redist');
  let h = 0; for (let i = 0; i < seedStr.length; i++) { h = (h << 5) - h + seedStr.charCodeAt(i); h |= 0; }
  const rnd = (min, max, salt) => { const x = Math.abs((h ^ (salt * 2654435761)) % 1000) / 1000; return Math.round(min + x * (max - min)); }

  // Horas DE: usa as do Pricing se disponíveis; senão valores plausíveis e determinísticos.
  const deEntrada = ctx.horasDe && Object.keys(ctx.horasDe).length ? ctx.horasDe : {
    Partner: 15, Director: 15, Manager: 67, 'Senior Associate': 165, Associate: 222
  };

  // Variações (horas) que preservam o equilíbrio financeiro: redistribui de níveis caros p/ baratos
  // e vice-versa, ajustando o Associate para fechar o valor.
  const varH = {
    Partner: -rnd(2, 4, 1),               // reduz executivo
    Director: 0,                          // mantém supervisão
    Manager: rnd(5, 10, 2),               // reforça revisão
    'Senior Associate': rnd(10, 18, 3)    // reforça frente analítica
  };
  // Associate fecha o equilíbrio financeiro (valor): soma(var_i * taxa_i) == 0.
  const valorParcial = Object.entries(varH).reduce((s, [c, v]) => s + v * TAXA_DE[c], 0);
  varH.Associate = -Math.round(valorParcial / TAXA_DE.Associate);

  const linhas = CATEGORIAS_REDIST.map(({ categoria, taxa }) => {
    const de = Math.max(0, Math.round(Number(deEntrada[categoria]) || 0));
    const variacao = varH[categoria] || 0;
    const para = Math.max(0, de + variacao);
    return {
      categoria, taxa,
      de, para, variacao: para - de,
      valorOriginal: round2(de * taxa),
      valorRedistribuido: round2(para * taxa),
      variacaoValor: round2((para - de) * taxa)
    };
  });

  const totalDe = linhas.reduce((s, l) => s + l.de, 0);
  const totalPara = linhas.reduce((s, l) => s + l.para, 0);
  const totalValorOrig = round2(linhas.reduce((s, l) => s + l.valorOriginal, 0));
  const totalValorRedist = round2(linhas.reduce((s, l) => s + l.valorRedistribuido, 0));
  const deltaValor = round2(totalValorRedist - totalValorOrig);
  const equilibrado = Math.abs(deltaValor) <= Math.max(1, totalValorOrig * 0.005); // tolerância 0,5%

  return {
    linhas,
    totais: { totalDe, totalPara, variacaoHoras: totalPara - totalDe, totalValorOrig, totalValorRedist, deltaValor },
    equilibrado,
    motivo: ctx.motivoRedistribuicao || 'Solicitação formal do cliente priorizando análise sênior.',
    impactoFaturamento: equilibrado ? 'Sem impacto no faturamento total (remanejamento neutro).' : 'Atenção: variação líquida de valor detectada — revisar antes de aprovar.',
    socio: ctx.socio || '—',
    gerente: ctx.gerente || '—',
    socioEmail: ctx.socioEmail || null,
    gerenteEmail: ctx.gerenteEmail || null
  };
}

// Converte o plano em um novo horas_json para a Pricing Tool, preservando taxas e demais categorias.
// Para cada macro-categoria, ajusta proporcionalmente as linhas detalhadas correspondentes;
// se não houver linha detalhada, cria uma linha macro nova.
export function aplicarNoHorasJson(horasJson, plano) {
  const atual = Array.isArray(horasJson) ? horasJson.map(r => ({ ...r })) : [];
  const alvo = Object.fromEntries(plano.linhas.map(l => [l.categoria, l.para]));
  const atualMacro = horasAtuaisDoPricing(atual);

  // Distribui a diferença de horas da macro proporcionalmente entre as linhas detalhadas.
  for (const macro of Object.keys(alvo)) {
    const detalhadas = atual.filter(r => macroCategoria(r.categoria) === macro);
    const somaMacro = atualMacro[macro] || 0;
    const novoTotal = alvo[macro];
    if (detalhadas.length === 0) {
      const taxa = TAXA_DE[macro] || 0;
      atual.push({ categoria: macro, horas: novoTotal, rate_custo: 0, rate_venda: taxa, custo_total: 0, honorario_linha: round2(novoTotal * taxa) });
      continue;
    }
    if (somaMacro === 0) {
      // sem base para proporção: joga tudo na 1ª linha detalhada
      detalhadas.forEach((r, i) => { r.horas = i === 0 ? novoTotal : 0; r.honorario_linha = round2(r.horas * (r.rate_venda || 0)); r.custo_total = round2(r.horas * (r.rate_custo || 0)); });
      continue;
    }
    let acumulado = 0;
    detalhadas.forEach((r, i) => {
      const peso = (Number(r.horas) || 0) / somaMacro;
      const h = i === detalhadas.length - 1 ? (novoTotal - acumulado) : Math.round(novoTotal * peso);
      acumulado += h;
      r.horas = Math.max(0, h);
      r.honorario_linha = round2(r.horas * (r.rate_venda || 0));
      r.custo_total = round2(r.horas * (r.rate_custo || 0));
    });
  }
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
  // cabeçalho de colunas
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

// Gera o Workbook completo (3 abas) e devolve um Buffer .xlsx.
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
    ['E-mail Contas a Pagar', ctx.apEmail || '—'],
    ['Data da Solicitação do Cliente', ctx.dataSolicitacao || new Date().toLocaleDateString('pt-BR')]
  ]);

  // ---- Aba 2: Dados do PEP ----
  const ws2 = wb.addWorksheet('2_Dados_PEP', { properties: { tabColor: { argb: COR_FAIXA } } });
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
    ['Valor Total Contratado (BRL)', Number(ctx.valorProposta) || plano.totais.totalValorOrig]
  ]);
  ws2.getCell('B13') && (ws2.getCell('B13').numFmt = '#,##0.00');

  // ---- Aba 3: Redistribuição de Horas (quadro De/Para com fórmulas) ----
  const ws3 = wb.addWorksheet('3_Redistribuicao_Horas', { properties: { tabColor: { argb: COR_FAIXA } } });
  ws3.columns = [{ width: 22 }, { width: 14 }, { width: 10 }, { width: 10 }, { width: 12 }, { width: 18 }, { width: 18 }, { width: 18 }];
  ws3.mergeCells('A1:H1');
  const f3 = ws3.getCell('A1'); f3.value = 'PwC Brasil • Redistribuição de Horas (De → Para)'; styleFaixa(f3); ws3.getRow(1).height = 24;
  ws3.mergeCells('A2:H2');
  const sub = ws3.getCell('A2'); sub.value = 'Cliente: ' + formatBP(ctx.bpCliente, ctx.cliente) + '  |  PEP: ' + (ctx.pep || ctx.projeto || '—');
  sub.font = { italic: true, color: { argb: 'FF555555' } }; ws3.getRow(2).height = 18;

  const cab = ['Categoria', 'Taxa (R$/h)', 'De (h)', 'Para (h)', 'Variação (h)', 'Valor Original (R$)', 'Valor Redistribuído (R$)', 'Variação (R$)'];
  const hr = ws3.getRow(3); cab.forEach((c, i) => { const cell = hr.getCell(i + 1); cell.value = c; styleHeaderCell(cell); cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; });
  ws3.getRow(3).height = 30;

  const primeiraLinha = 4;
  plano.linhas.forEach((l, i) => {
    const rowIdx = primeiraLinha + i;
    const row = ws3.getRow(rowIdx);
    row.getCell(1).value = l.categoria;
    row.getCell(2).value = l.taxa;
    row.getCell(3).value = l.de;
    row.getCell(4).value = l.para;
    // Fórmulas DINÂMICAS (variação e valores recalculam se o usuário editar De/Para na planilha).
    row.getCell(5).value = { formula: `D${rowIdx}-C${rowIdx}` };
    row.getCell(6).value = { formula: `C${rowIdx}*B${rowIdx}` };
    row.getCell(7).value = { formula: `D${rowIdx}*B${rowIdx}` };
    row.getCell(8).value = { formula: `G${rowIdx}-F${rowIdx}` };
    [2, 6, 7, 8].forEach(c => row.getCell(c).numFmt = '#,##0.00');
    if (i % 2 === 1) for (let c = 1; c <= 8; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_ZEBRA } };
    for (let c = 1; c <= 8; c++) { row.getCell(c).border = bordaFina(); if (c >= 2) row.getCell(c).alignment = { horizontal: 'center' }; }
  });

  // Totais com fórmulas SUM
  const ult = primeiraLinha + plano.linhas.length - 1;
  const totRow = ws3.getRow(ult + 1);
  totRow.getCell(1).value = 'TOTAL GERAL';
  totRow.getCell(3).value = { formula: `SUM(C${primeiraLinha}:C${ult})` };
  totRow.getCell(4).value = { formula: `SUM(D${primeiraLinha}:D${ult})` };
  totRow.getCell(5).value = { formula: `SUM(E${primeiraLinha}:E${ult})` };
  totRow.getCell(6).value = { formula: `SUM(F${primeiraLinha}:F${ult})` };
  totRow.getCell(7).value = { formula: `SUM(G${primeiraLinha}:G${ult})` };
  totRow.getCell(8).value = { formula: `SUM(H${primeiraLinha}:H${ult})` };
  for (let c = 1; c <= 8; c++) { const cell = totRow.getCell(c); cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_HEADER } }; cell.border = bordaFina(); if (c >= 2) cell.alignment = { horizontal: 'center' }; if ([2, 6, 7, 8].includes(c)) cell.numFmt = '#,##0.00'; }

  // Validação automática de equilíbrio financeiro (fórmula IF sobre a Variação Total de Valor).
  const valRow = ws3.getRow(ult + 2);
  ws3.mergeCells(`A${ult + 2}:H${ult + 2}`);
  const vc = valRow.getCell(1);
  vc.value = { formula: `IF(ABS(H${ult + 1})<=1,"✔ EQUILÍBRIO FINANCEIRO MANTIDO (variação de valor ≈ R$ 0,00)","⚠ ATENÇÃO: variação líquida de R$ "&TEXT(H${ult + 1},"#,##0.00")&" — revisar antes de aprovar")` };
  vc.font = { bold: true, color: { argb: plano.equilibrado ? COR_OK : COR_ALERTA } };
  vc.alignment = { horizontal: 'center' };
  valRow.height = 20;

  // Bloco final (Motivo, Impacto, Aprovação, Ação no Sistema).
  let rr = ult + 4;
  const bloco = [
    ['Motivo da Redistribuição', plano.motivo],
    ['Impacto no Faturamento', plano.impactoFaturamento],
    ['Aprovação Sócio / Gerente', `${plano.socio} / ${plano.gerente}`],
    ['Ação no Sistema', `horas_json da Engagement Pricing Tool atualizado para o PEP ${ctx.pep || ctx.projeto || ''}.`]
  ];
  bloco.forEach(([k, v]) => {
    ws3.mergeCells(`A${rr}:B${rr}`); ws3.mergeCells(`C${rr}:H${rr}`);
    const ck = ws3.getCell(`A${rr}`), cv = ws3.getCell(`C${rr}`);
    ck.value = k; ck.font = { bold: true, color: { argb: 'FFFFFFFF' } }; ck.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR_FAIXA } }; ck.alignment = { vertical: 'middle' };
    cv.value = v; cv.alignment = { vertical: 'middle', wrapText: true };
    ck.border = bordaFina(); cv.border = bordaFina();
    ws3.getRow(rr).height = 22;
    rr++;
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
}
