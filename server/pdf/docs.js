// Geradores de PDFs de APOIO anexados às demandas (documentos comerciais/fiscais/aprovações
// pré-existentes, enviados pelo Gerente/Sócio). NUNCA usam o cabeçalho "Central 0800".
// Design corporativo profissional, sem caixas vazias, com word-wrap e margens 15-20mm.
import PDFDocument from 'pdfkit';

const MARGIN = 54; // ~19mm

function doc() {
  return new PDFDocument({ size: 'A4', margin: MARGIN });
}
function render(d) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    d.on('data', c => chunks.push(c));
    d.on('end', () => resolve(Buffer.concat(chunks)));
    d.on('error', reject);
    d.end();
  });
}
function brl(v) { return (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 }); }
function W(d) { return d.page.width - MARGIN * 2; }

function footer(d, label = 'Página 1 de 1') {
  // Escreve o rodapé DENTRO dos limites da página (sem disparar página 2).
  const y = d.page.height - MARGIN - 4;
  d.font('Helvetica').fontSize(7).fillColor('#888')
    .text(label, MARGIN, y, { width: W(d), align: 'right', lineBreak: false, height: 10 });
  d.fillColor('#000');
}

// Faixa superior corporativa discreta (cinza-chumbo + laranja).
function timbre(d, titulo, subtitulo) {
  d.rect(MARGIN, MARGIN, W(d), 4).fill('#2F3337');
  d.rect(MARGIN, MARGIN + 4, W(d), 2).fill('#E87722');
  d.fillColor('#000').font('Helvetica-Bold').fontSize(15).text(titulo, MARGIN, MARGIN + 16);
  if (subtitulo) d.font('Helvetica').fontSize(9).fillColor('#555').text(subtitulo, { width: W(d) });
  d.fillColor('#000').moveDown(0.8);
}

function quadroNumerado(d, n, titulo, linhas) {
  const y0 = d.y;
  d.rect(MARGIN, y0, W(d), 16).fill('#444');
  d.fillColor('#fff').font('Helvetica-Bold').fontSize(9).text(`${n}. ${titulo}`, MARGIN + 6, y0 + 4);
  d.fillColor('#000');
  d.y = y0 + 16;
  let y = d.y;
  d.rect(MARGIN, y, W(d), linhas.length * 16 + 6).stroke('#bbb');
  y += 5;
  for (const [k, v] of linhas) {
    d.font('Helvetica-Bold').fontSize(8).text(k, MARGIN + 8, y, { width: 180, continued: false });
    d.font('Helvetica').fontSize(8).text(String(v ?? '-'), MARGIN + 190, y, { width: W(d) - 200 });
    y += 16;
  }
  d.y = y + 8;
}

function badge(d, texto, cor = '#1E8E3E') {
  const w = d.widthOfString(texto) + 14;
  const y = d.y;
  d.roundedRect(MARGIN, y, w, 15, 3).fill(cor);
  d.fillColor('#fff').font('Helvetica-Bold').fontSize(8).text(texto, MARGIN + 7, y + 3);
  d.fillColor('#000').y = y + 22;
}

// Vários badges na mesma linha (status de sistema).
function badgeRow(d, itens) {
  let x = MARGIN;
  const y = d.y;
  itens.forEach(([texto, cor]) => {
    const w = d.widthOfString(texto) + 16;
    d.roundedRect(x, y, w, 16, 8).fill(cor || '#1E8E3E');
    d.fillColor('#fff').font('Helvetica-Bold').fontSize(8).text(texto, x + 8, y + 4);
    x += w + 8;
  });
  d.fillColor('#000').y = y + 24;
}

// Grid de 2 colunas de pares rótulo/valor (IDs alinhados).
function grid2(d, pares) {
  const colW = (W(d) - 12) / 2;
  let i = 0;
  let yRow = d.y;
  for (const [k, v] of pares) {
    const col = i % 2;
    const x = MARGIN + col * (colW + 12);
    if (col === 0) yRow = d.y;
    d.font('Helvetica-Bold').fontSize(7.5).fillColor('#555').text(k, x, yRow, { width: colW });
    d.font('Helvetica').fontSize(9).fillColor('#111').text(String(v ?? '-'), x, yRow + 10, { width: colW });
    if (col === 1 || i === pares.length - 1) d.y = yRow + 26;
    i++;
  }
  d.fillColor('#000');
}

// Cabeçalho estilo e-mail corporativo auditável.
function cabecalhoEmail(d, { de, para, data, assunto }) {
  const h = 58;
  const y0 = d.y;
  d.rect(MARGIN, y0, W(d), h).fillAndStroke('#F7F7F7', '#ccc');
  d.fillColor('#000');
  const row = (lbl, val, yy) => {
    d.font('Helvetica-Bold').fontSize(8).fillColor('#444').text(lbl, MARGIN + 8, yy, { width: 60 });
    d.font('Helvetica').fontSize(8.5).fillColor('#111').text(String(val || '-'), MARGIN + 70, yy, { width: W(d) - 80 });
  };
  row('De:', de, y0 + 6);
  row('Para:', para, y0 + 19);
  row('Data/Hora:', data, y0 + 32);
  row('Assunto:', assunto, y0 + 45);
  d.fillColor('#000').y = y0 + h + 8;
}

// Tabela com cabeçalho cinza-escuro, zebra striping e word-wrap.
function tabela(d, colunas, larguras, linhas) {
  let y = d.y;
  let x = MARGIN;
  d.rect(MARGIN, y, W(d), 16).fill('#333');
  colunas.forEach((c, i) => {
    d.fillColor('#fff').font('Helvetica-Bold').fontSize(8).text(c, x + 4, y + 4, { width: larguras[i] - 8 });
    x += larguras[i];
  });
  d.fillColor('#000');
  y += 16;
  linhas.forEach((row, r) => {
    if (r % 2 === 1) d.rect(MARGIN, y, W(d), 15).fill('#F2F2F2').fillColor('#000');
    x = MARGIN;
    row.forEach((cell, i) => {
      d.fillColor('#000').font('Helvetica').fontSize(8).text(String(cell ?? ''), x + 4, y + 3, { width: larguras[i] - 8 });
      x += larguras[i];
    });
    y += 15;
  });
  d.y = y + 8;
}

// ============================================================================
// TEMPLATE EXECUTIVO PwC (1 página A4) — reproduz o layout HTML/CSS mestre em pdfkit.
// Cores e medidas espelham o template: faixa laranja degradê, header, meta-box,
// seção de identificação (grade 4 col), tabela dinâmica, parecer, assinatura e auditoria.
// ============================================================================
const EX = {
  laranja: '#D04A02', laranjaClaro: '#EB8C00', texto: '#2D2D2D', cinza: '#5A626A',
  borda: '#E1E4E8', fundo: '#F8F9FA', verde: '#137333', verdeBg: '#E6F4EA', verdeBorda: '#CEEAD6',
  rodapeFundo: '#FFF5F0', auditoria: '#6C757D'
};
const EXM = 40;                         // margem lateral (~14mm)
function docEx() { return new PDFDocument({ size: 'A4', margin: EXM, bufferPages: true }); }
function EXW(d) { return d.page.width - EXM * 2; }
function money(v) { return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 }); }
function hashAud(ctx) {
  const s = [ctx.cliente, ctx.pep, ctx.titulo, ctx.dataHora].join('|');
  let h = 0; for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; }
  return 'PMO-' + Math.abs(h).toString(16).toUpperCase().padStart(8, '0').slice(0, 8) + '-' + (new Date().getFullYear());
}
// vazio-seguro: só mostra '—' quando o dado realmente não existe (nunca quando existe no banco/demanda).
function val(v) { return (v === null || v === undefined || String(v).trim() === '') ? '—' : String(v); }

// Faixa superior laranja com degradê (D04A02 -> EB8C00) simulada por 2 blocos (72%/28%).
function exTopo(d) {
  const y = EXM, w = EXW(d);
  d.rect(EXM, y, w * 0.72, 5).fill(EX.laranja);
  d.rect(EXM + w * 0.72, y, w * 0.28, 5).fill(EX.laranjaClaro);
  d.fillColor('#000');
  return y + 11;
}
// Cabeçalho: título + subtítulo à esquerda; badge de status + timestamp à direita.
function exHeader(d, yTop, { titulo, subtitulo, badge, dataHora }) {
  const w = EXW(d);
  d.font('Helvetica-Bold').fontSize(15).fillColor(EX.texto).text(titulo || 'Documento', EXM, yTop, { width: w * 0.62 });
  const yTit = d.y;
  if (subtitulo) d.font('Helvetica').fontSize(8.5).fillColor(EX.cinza).text(subtitulo, EXM, d.y + 1, { width: w * 0.62 });
  // Badge verde arredondado (direita)
  const bTxt = '✔ ' + (badge || 'FORMALIZADO POR E-MAIL');
  d.font('Helvetica-Bold').fontSize(7.5);
  const bw = d.widthOfString(bTxt) + 20;
  const bx = d.page.width - EXM - bw;
  d.roundedRect(bx, yTop, bw, 16, 8).fillAndStroke(EX.verdeBg, EX.verdeBorda);
  d.fillColor(EX.verde).text(bTxt.toUpperCase(), bx, yTop + 4.5, { width: bw, align: 'center' });
  d.font('Helvetica').fontSize(8).fillColor(EX.cinza).text('Emitido em ' + (dataHora || new Date().toLocaleString('pt-BR')), bx - 60, yTop + 20, { width: bw + 60, align: 'right' });
  const yEnd = Math.max(d.y, yTop + 34) + 6;
  d.moveTo(EXM, yEnd).lineTo(d.page.width - EXM, yEnd).lineWidth(1).strokeColor(EX.borda).stroke();
  d.fillColor('#000');
  return yEnd + 8;
}
// meta-box cinza (2 colunas): Remetente / Destinatário / Processo PMO / Chamado PMO.
function exMetaBox(d, y, itens) {
  const w = EXW(d), colW = (w - 24) / 2, rh = 14, rows = Math.ceil(itens.length / 2);
  const h = rows * rh + 12;
  d.roundedRect(EXM, y, w, h, 6).fillAndStroke(EX.fundo, EX.borda);
  itens.forEach(([lbl, v], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = EXM + 12 + col * (colW);
    const yy = y + 7 + row * rh;
    d.font('Helvetica-Bold').fontSize(8).fillColor(EX.cinza).text(lbl + ' ', x, yy, { continued: true, width: colW - 12 });
    d.font('Helvetica').fontSize(8).fillColor(EX.texto).text(val(v), { width: colW - 12 });
  });
  d.fillColor('#000');
  return y + h + 12;
}
// Título de seção laranja com underline.
function exSecao(d, y, texto) {
  d.font('Helvetica-Bold').fontSize(9).fillColor(EX.laranja).text(texto.toUpperCase(), EXM, y, { width: EXW(d) });
  const yl = d.y + 2;
  d.moveTo(EXM, yl).lineTo(d.page.width - EXM, yl).lineWidth(1.5).strokeColor(EX.laranja).stroke();
  d.fillColor('#000');
  return yl + 7;
}
// Grade de campos (células com borda): cada célula = rótulo pequeno + valor. cells: [{label,value,span}]
function exInfoGrid(d, y, cells) {
  const w = EXW(d), col = w / 4, rh = 30;
  let x = EXM, yy = y, usados = 0;
  cells.forEach((c) => {
    const span = c.span || 1;
    const cw = col * span;
    if (usados + span > 4) { usados = 0; x = EXM; yy += rh; }
    d.rect(x, yy, cw, rh).lineWidth(0.8).strokeColor(EX.borda).stroke();
    d.font('Helvetica-Bold').fontSize(7).fillColor(EX.cinza).text(String(c.label).toUpperCase(), x + 7, yy + 5, { width: cw - 14 });
    d.font('Helvetica-Bold').fontSize(9).fillColor(EX.texto).text(val(c.value), x + 7, yy + 15, { width: cw - 14, lineBreak: false, height: 11 });
    x += cw; usados += span;
  });
  d.fillColor('#000');
  const linhas = Math.ceil((cells.reduce((s, c) => s + (c.span || 1), 0)) / 4);
  return y + linhas * rh + 12;
}
// Tabela dinâmica: cabeçalho preto, zebra, rodapé laranja (total). cols:[{t,w,num}], rows:[[...]], foot:[...]
function exTabela(d, y, cols, rows, foot) {
  const w = EXW(d), hH = 17, rH = 16;
  let x = EXM;
  d.rect(EXM, y, w, hH).fill(EX.texto);
  cols.forEach(c => {
    d.fillColor('#fff').font('Helvetica-Bold').fontSize(7.5).text(String(c.t).toUpperCase(), x + 6, y + 5, { width: c.w - 12, align: c.num ? 'right' : 'left' });
    x += c.w;
  });
  let yy = y + hH;
  rows.forEach((r, ri) => {
    if (ri % 2 === 1) { d.rect(EXM, yy, w, rH).fill(EX.fundo); }
    x = EXM;
    r.forEach((cell, ci) => {
      d.fillColor(EX.texto).font('Helvetica').fontSize(8.5).text(val(cell), x + 6, yy + 4, { width: cols[ci].w - 12, align: cols[ci].num ? 'right' : 'left', lineBreak: false, height: 11 });
      x += cols[ci].w;
    });
    yy += rH;
  });
  if (foot && foot.length) {
    d.rect(EXM, yy, w, rH + 2).fill(EX.rodapeFundo);
    d.moveTo(EXM, yy).lineTo(EXM + w, yy).lineWidth(1.5).strokeColor(EX.laranja).stroke();
    d.moveTo(EXM, yy + rH + 2).lineTo(EXM + w, yy + rH + 2).lineWidth(1.5).strokeColor(EX.laranja).stroke();
    x = EXM;
    foot.forEach((cell, ci) => {
      d.fillColor(EX.texto).font('Helvetica-Bold').fontSize(8.5).text(val(cell), x + 6, yy + 5, { width: cols[ci].w - 12, align: cols[ci].num ? 'right' : 'left', lineBreak: false, height: 11 });
      x += cols[ci].w;
    });
    yy += rH + 2;
  }
  d.fillColor('#000');
  return yy + 12;
}
// Caixa de parecer com borda esquerda laranja.
function exParecer(d, y, texto) {
  const w = EXW(d);
  const alt = d.heightOfString(texto, { width: w - 24, align: 'justify' }) + 24;
  d.roundedRect(EXM, y, w, alt, 4).fillAndStroke(EX.fundo, EX.borda);
  d.rect(EXM, y, 4, alt).fill(EX.laranja);
  d.font('Helvetica-Bold').fontSize(8.5).fillColor(EX.texto).text('Parecer e Justificativa Operacional', EXM + 12, y + 7, { width: w - 24 });
  d.font('Helvetica').fontSize(8.8).fillColor('#3C4043').text(texto, EXM + 12, d.y + 2, { width: w - 24, align: 'justify' });
  d.fillColor('#000');
  return y + alt + 10;
}
// Assinatura (esquerda) + caixa de auditoria (direita).
function exAssinatura(d, y, { nome, cargo, losEsc, dataHora, hash }) {
  const w = EXW(d);
  d.moveTo(EXM, y).lineTo(EXM + w, y).dash(2, { space: 2 }).lineWidth(1).strokeColor('#CBD2D9').stroke().undash();
  const yb = y + 8;
  // assinatura
  d.moveTo(EXM, yb + 2).lineTo(EXM + 200, yb + 2).lineWidth(1).strokeColor(EX.texto).stroke();
  d.font('Helvetica-Bold').fontSize(9.5).fillColor(EX.texto).text(val(nome), EXM, yb + 6);
  d.font('Helvetica').fontSize(8).fillColor(EX.cinza).text(`${val(cargo)} • ${val(losEsc)}`, EXM, d.y + 1, { width: 260 });
  d.font('Helvetica').fontSize(8).fillColor(EX.cinza).text('Assinado eletronicamente via e-mail corporativo em ' + val(dataHora), EXM, d.y + 1, { width: 260 });
  // auditoria (direita)
  const aw = 180, ax = d.page.width - EXM - aw, ah = 42;
  d.roundedRect(ax, yb, aw, ah, 4).fillAndStroke(EX.fundo, EX.borda);
  d.font('Helvetica-Bold').fontSize(7.3).fillColor(EX.auditoria).text('Código de Autenticidade: ', ax + 8, yb + 6, { continued: true, width: aw - 16 });
  d.font('Helvetica').text(val(hash));
  d.font('Helvetica').fontSize(7.3).fillColor(EX.auditoria).text('Integridade: válido para anexo no chamado', ax + 8, d.y + 2, { width: aw - 16 });
  d.text('Formato: 1 página A4 (Uso Interno)', ax + 8, d.y + 1, { width: aw - 16 });
  d.fillColor('#000');
  return Math.max(d.y, yb + ah) + 6;
}
function exRodape(d) {
  // Fica ACIMA do limite inferior (height - margin) para não disparar paginação do pdfkit.
  const y = d.page.height - EXM - 16;
  d.moveTo(EXM, y - 4).lineTo(d.page.width - EXM, y - 4).lineWidth(1).strokeColor(EX.borda).stroke();
  d.font('Helvetica').fontSize(7.3).fillColor(EX.auditoria)
    .text('Central de Solicitações 0800 — Governança PMO Brasil', EXM, y, { width: EXW(d) * 0.7, lineBreak: false, height: 10 });
  d.text('Página 1 de 1', EXM, y, { width: EXW(d), align: 'right', lineBreak: false, height: 10 });
  d.fillColor('#000');
}

// Monta o documento executivo completo. opts define título/badge/parecer/tabela da Seção 2.
// ctx carrega os dados reais (cliente, bp, cnpj, pep, empresa, etc.).
async function docExecutivo(ctx, opts = {}) {
  const d = docEx();
  const remNome = ctx.parceiro || ctx.socio || ctx.gerente || 'Responsável PwC';
  const remEmail = ctx.socioEmail || ctx.gerenteEmail || emailCorpPdf(remNome);
  const remCargo = ctx.papel || (ctx.parceiroSocio === ctx.parceiro ? 'Sócio' : 'Gerente');
  const losEsc = [val(ctx.los) + (ctx.subLos ? '/' + ctx.subLos : ''), ctx.escritorio].filter(x => x && x !== '—').join(' — ') || '—';
  let y = exTopo(d);
  y = exHeader(d, y, { titulo: opts.titulo || ctx.titulo, subtitulo: opts.subtitulo || 'Formalização operacional — alinhada no Teams e registrada por e-mail', badge: opts.badge, dataHora: ctx.dataHora });
  y = exMetaBox(d, y, [
    ['Remetente:', `${remNome} • ${remCargo} <${remEmail}>`],
    ['Destinatário:', 'Samuel Filipe • Analista PMO <samuelfilipesouzas@gmail.com>'],
    ['Processo PMO:', opts.processoLabel || (ctx.processoId ? ctx.processoId + ' — ' + (ctx.titulo || '') : (ctx.titulo || '—'))],
    ['Chamado PMO:', ctx.protocolo ? String(ctx.protocolo) : 'Aguardando abertura']
  ]);
  y = exSecao(d, y, '1. Identificação do Cliente, Projeto e Estrutura Fiscal');
  y = exInfoGrid(d, y, [
    { label: 'Razão Social do Cliente', value: ctx.cliente, span: 2 },
    { label: 'Código BP', value: ctx.bp },
    { label: 'CNPJ do Tomador', value: ctx.cnpj },
    { label: 'Número do Projeto', value: ctx.projeto || (ctx.pep ? String(ctx.pep).split('-B.')[0] : '') },
    { label: 'Código do Elemento PEP', value: ctx.pep },
    { label: 'Empresa Contratada', value: ctx.empresa },
    { label: 'Escritório / Filial', value: ctx.escritorio },
    { label: 'LoS / Sub-LoS', value: [ctx.los, ctx.subLos].filter(Boolean).join(' / ') },
    { label: 'Centro de Custo', value: ctx.centroCusto },
    { label: 'Sócio Responsável', value: ctx.socio || ctx.parceiroSocio },
    { label: 'Gerente Responsável', value: ctx.gerente }
  ]);
  y = exSecao(d, y, '2. Detalhamento Operacional e Financeiro da Solicitação');
  const t = opts.tabela || tabelaPadrao(ctx);
  y = exTabela(d, y, t.cols, t.rows, t.foot);
  y = exParecer(d, y, opts.parecer || 'Formalizo a decisão alinhada no Teams, conforme os dados acima, para que o Samuel dê andamento no chamado correspondente.');
  y = exAssinatura(d, y, { nome: remNome, cargo: remCargo, losEsc, dataHora: ctx.dataHora, hash: hashAud(ctx) });
  exRodape(d);
  return render(d);
}
function emailCorpPdf(nome) { return String(nome || 'responsavel').toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.') + '@pwc.com'; }

// Tabela padrão da Seção 2 quando o processo não define uma específica (OPP Line Item NUNCA vira valor R$).
function tabelaPadrao(ctx) {
  const rows = [];
  if (ctx.opportunityId) rows.push(['Opportunity ID', ctx.opportunityId]);
  if (ctx.oppLineItem) rows.push(['OPP Line Item', ctx.oppLineItem]);           // código do item, nunca R$
  if (ctx.valorProposta != null) rows.push(['Valor da Proposta (OPP)', money(ctx.valorProposta)]);
  if (ctx.honorarioBruto != null && ctx.honorarioBruto !== ctx.valorProposta) rows.push(['Honorário Bruto (Pricing)', money(ctx.honorarioBruto)]);
  if (ctx.contatoNome || ctx.contatoEmail) rows.push(['Contato do Cliente', [ctx.contatoNome, ctx.contatoEmail].filter(Boolean).join(' — ')]);
  if (ctx.contatoTelefone) rows.push(['Telefone do Contato', ctx.contatoTelefone]);
  if (ctx.financeiroEmail) rows.push(['Financeiro / Contas a Pagar', ctx.financeiroEmail]);
  if (!rows.length) rows.push(['Solicitação', ctx.titulo || 'Formalização PMO']);
  // Largura de conteúdo A4 com margem EXM=40: 595.28 - 80 = 515.28 pt.
  return { cols: [{ t: 'Campo', w: 250 }, { t: 'Valor', w: 265 }], rows };
}

// ===================== DOCUMENTOS =====================

export async function docCartaoCnpj(ctx) {
  const d = doc();
  timbre(d, 'Comprovante de Inscrição e de Situação Cadastral', 'Cadastro Nacional da Pessoa Jurídica');
  quadroNumerado(d, 1, 'IDENTIFICAÇÃO DA PESSOA JURÍDICA', [
    ['Nome Empresarial', ctx.cliente], ['CNPJ', ctx.cnpj || '12.345.678/0001-90'],
    ['Nome Fantasia', ctx.cliente?.split(' ')[0]], ['Porte', 'DEMAIS']
  ]);
  quadroNumerado(d, 2, 'ATIVIDADE ECONÔMICA', [
    ['CNAE Principal', '70.20-4-00 - Atividades de consultoria em gestão empresarial'],
    ['Natureza Jurídica', '206-2 - Sociedade Empresária Limitada']
  ]);
  quadroNumerado(d, 3, 'ENDEREÇO E CONTATO', [
    ['Logradouro', 'Av. Brigadeiro Faria Lima, 3732'], ['Município/UF', 'São Paulo / SP'],
    ['CEP', '04538-132'], ['E-mail', ctx.contatoEmail || 'contato@cliente.com.br']
  ]);
  d.moveDown(0.3);
  badge(d, 'SITUAÇÃO CADASTRAL: ATIVA');
  footer(d);
  return render(d);
}

export async function docPropostaComercial(ctx) {
  const d = doc();
  const valor = Number(ctx.valorProposta || ctx.honorarios || 85000);
  timbre(d, 'Proposta Comercial de Prestação de Serviços', `${ctx.referencia || 'Proposta'} — Cliente: ${ctx.cliente}`);

  // Identificação das Partes (Contratada x Contratante)
  d.font('Helvetica-Bold').fontSize(9).fillColor('#2F3337').text('Identificação das Partes', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  grid2(d, [
    ['CONTRATADA', 'Serviços Profissionais Ltda'],
    ['CONTRATANTE', ctx.cliente],
    ['CNPJ (Contratada)', '12.345.678/0001-90'],
    ['CNPJ (Contratante)', ctx.cnpj || '12.345.678/0001-90'],
    ['Escritório Contratado', ctx.escritorio || 'São Paulo'],
    ['Grupo Econômico', ctx.grupoEconomico || '-'],
    ['Sócio Responsável', ctx.socio || '-'],
    ['Gerente Responsável', ctx.gerente || '-']
  ]);

  // Escopo dos Serviços
  d.font('Helvetica-Bold').fontSize(9).fillColor('#2F3337').text('Escopo dos Serviços', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  tabela(d, ['Item', 'Descrição do Serviço', 'Entregável'], [36, 304, 170], [
    [1, 'Diagnóstico e planejamento do engagement', 'Plano de trabalho'],
    [2, 'Execução técnica e reuniões de acompanhamento', 'Relatórios parciais'],
    [3, 'Consolidação e emissão do parecer final', 'Parecer / Relatório final']
  ]);

  // Equipe e Honorários
  d.font('Helvetica-Bold').fontSize(9).fillColor('#2F3337').text('Equipe e Honorários', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  const horas = ctx.horas || { Partner: 10, Director: 20, Manager: 40, 'Senior Associate': 120, Associate: 160 };
  const totalH = Object.values(horas).reduce((a, b) => a + Number(b), 0);
  const linhasEquipe = Object.entries(horas).map(([cat, h]) => [cat, `${h}h`, '—']);
  linhasEquipe.push(['Total estimado', `${totalH}h`, 'R$ ' + brl(valor)]);
  tabela(d, ['Categoria Profissional', 'Horas', 'Honorário'], [280, 110, 120], linhasEquipe);

  // Cronograma de Faturamento
  d.font('Helvetica-Bold').fontSize(9).fillColor('#2F3337').text('Cronograma de Faturamento', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  const parcelas = Number(ctx.parcelas || 1);
  const porParcela = valor / parcelas;
  const linhasParc = [];
  for (let i = 1; i <= Math.min(parcelas, 6); i++) {
    linhasParc.push([`${i}/${parcelas}`, ctx.moeda || 'BRL', 'R$ ' + brl(porParcela)]);
  }
  tabela(d, ['Parcela', 'Moeda', 'Valor'], [120, 110, 150], linhasParc);
  d.font('Helvetica').fontSize(8).fillColor('#555')
    .text(`Prazo de pagamento: ${ctx.prazoPagamento || '30 dias'}. Vigência: ${ctx.dataInicio || '-'} a ${ctx.dataFim || '-'}.`, MARGIN, d.y, { width: W(d) });
  d.fillColor('#000').moveDown(0.6);

  // Aceite Formal
  d.font('Helvetica-Bold').fontSize(9).fillColor('#2F3337').text('Aceite Formal', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  d.font('Helvetica').fontSize(8.5).text(`O CONTRATANTE declara ciência e concordância com o escopo, honorários e condições acima, registrando o aceite formal em ${ctx.dataHora || new Date().toLocaleString('pt-BR')}.`, { width: W(d) });
  d.moveDown(0.5);
  badgeRow(d, [['ACEITE FORMAL DO CLIENTE', '#1E8E3E']]);
  d.font('Helvetica').fontSize(8).fillColor('#444').text(`Assinatura eletrônica: Representante Legal — ${ctx.cliente}`, MARGIN, d.y);
  d.fillColor('#000');
  footer(d);
  return render(d);
}

export async function docAprovacao(ctx, { tipo = 'Aprovação', aprovador, cargo = 'Sócio Responsável' }) {
  const c = { ...ctx, parceiro: aprovador || ctx.socio || ctx.parceiro, papel: cargo, dataHora: ctx.dataHora || new Date().toLocaleString('pt-BR') };
  const rows = [];
  if (c.cliente) rows.push(['Cliente', c.cliente]);
  if (c.pep || c.projeto) rows.push(['Projeto / PEP', c.pep || c.projeto]);
  if (c.numeroNf) rows.push(['Nota Fiscal', c.numeroNf]);
  const valor = c.valorBrutoNf != null ? c.valorBrutoNf : c.valorProposta;
  if (valor != null) rows.push(['Valor', money(valor)]);
  if (c.centroCusto) rows.push(['Centro de Custo', c.centroCusto]);
  if (!rows.length) rows.push(['Objeto', tipo]);
  return docExecutivo(c, {
    titulo: 'Registro Formal de Aprovação — ' + tipo,
    badge: /tax controller|cancel/i.test(tipo) ? 'Aprovado (Tax Controller)' : 'Aprovado pelo Sócio',
    processoLabel: tipo,
    tabela: { cols: [{ t: 'Campo', w: 250 }, { t: 'Valor', w: 265 }], rows },
    parecer: `Aprovo formalmente ${tipo.toLowerCase()} referente ao objeto acima, em conformidade com as políticas internas vigentes (${cargo}: ${val(aprovador || ctx.socio)}). Podem seguir com o atendimento do chamado.`
  });
}

export async function docSalesforce(ctx) {
  const d = doc();
  timbre(d, 'Salesforce — Ficha da Oportunidade', 'CRM corporativo');
  badgeRow(d, [['CLOSED WON', '#1E8E3E'], ['PROPOSAL APPROVED', '#1E8E3E']]);
  d.font('Helvetica-Bold').fontSize(9).fillColor('#2F3337').text('Identificadores', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  grid2(d, [
    ['Opportunity ID (18 dígitos)', ctx.opportunityId],
    ['OPP Line Item', ctx.oppLineItem],
    ['Link Salesforce', ctx.linkSalesforce || `https://crm.corp/opp/${ctx.opportunityId}`],
    ['Stage', 'Closed Won'],
    ['Nome da Oportunidade', `Engagement — ${ctx.cliente}`],
    ['Close Date', ctx.dataInicio || new Date().toLocaleDateString('pt-BR')]
  ]);
  d.font('Helvetica-Bold').fontSize(9).fillColor('#2F3337').text('Conta e valores', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  grid2(d, [
    ['Cliente', ctx.cliente],
    ['Grupo Econômico', ctx.grupoEconomico || ctx.cliente],
    ['Sócio', ctx.socio], ['Gerente', ctx.gerente],
    ['Valor da Proposta', 'R$ ' + brl(ctx.valorProposta || 85000)],
    ['Moeda', ctx.moeda || 'BRL']
  ]);
  footer(d);
  return render(d);
}

export async function docRisk(ctx) {
  const d = doc();
  timbre(d, 'Acceptance Summary — Processo de Risk', 'Sistema corporativo de Risk & Independence');
  badgeRow(d, [['RISK APPROVED', '#1E8E3E'], ['ACCEPTANCE SUMMARY VERIFIED', '#1E8E3E']]);
  d.font('Helvetica-Bold').fontSize(9).fillColor('#2F3337').text('Identificadores do processo', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  grid2(d, [
    ['Link do Processo', ctx.linkRisk || `https://risk.corp/proc/${ctx.cliente?.replace(/\s/g, '')}`],
    ['Cliente', ctx.cliente],
    ['Opportunity ID', ctx.opportunityId || '-'],
    ['Data de Aprovação', ctx.dataHora || new Date().toLocaleString('pt-BR')],
    ['Aprovador', ctx.socio || '-'],
    ['Grupo Econômico', ctx.grupoEconomico || '-']
  ]);
  d.font('Helvetica-Bold').fontSize(9).fillColor('#2F3337').text('Etapas verificadas', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  tabela(d, ['Etapa', 'Status'], [360, 170], [
    ['Independence Check', 'VERIFIED'], ['AML / KYC', 'VERIFIED'],
    ['Conflict Check', 'APPROVED'], ['Acceptance Summary', 'APPROVED']
  ]);
  footer(d);
  return render(d);
}

export async function docChecklist(ctx, { titulo, itens }) {
  const d = doc();
  timbre(d, titulo, `Cliente: ${ctx.cliente}`);
  tabela(d, ['Documento / Item', 'Status'], [400, 130],
    itens.map(i => [i, '[✓] OK']));
  d.moveDown(0.3);
  badge(d, 'CHECKLIST COMPLETO');
  footer(d);
  return render(d);
}

export async function docRelatorioDespesas(ctx) {
  const d = doc();
  timbre(d, 'Relatório de Despesas Reembolsáveis', `Projeto: ${ctx.projeto || ctx.numeroProjeto || '-'}`);
  const linhas = [
    ['Transporte (táxi)', '12/11/2026', 'R$ 184,50'],
    ['Hospedagem', '12/11/2026', 'R$ 620,00'],
    ['Passagem aérea', '10/11/2026', 'R$ 1.240,00'],
    ['Alimentação', '13/11/2026', 'R$ 98,70']
  ];
  tabela(d, ['Natureza', 'Data', 'Valor'], [300, 110, 120], linhas);
  const total = 184.5 + 620 + 1240 + 98.7;
  d.font('Helvetica-Bold').fontSize(9).text('Total: R$ ' + brl(total), { align: 'right', width: W(d) });
  footer(d);
  return render(d);
}

// Comprovante denso de Cadastro de Projeto/PEP (4 blocos, 1 página A4 cheia).
// Comprovante de Conclusão (Cadastro de Projeto/PEP) no template executivo PwC.
export async function docConfirmacaoPep(ctx) {
  const c = {
    ...ctx,
    pep: ctx.codigoPep || ctx.pep,
    projeto: ctx.numeroProjeto || ctx.projetoPrincipal || (ctx.codigoPep ? String(ctx.codigoPep).split('-B.')[0] : ''),
    parceiro: ctx.socio || ctx.gerente || 'PMO Brasil',
    papel: 'Sócio',
    dataHora: ctx.dataHora || new Date().toLocaleString('pt-BR')
  };
  const rows = [];
  if (c.opportunityId) rows.push(['Opportunity ID', c.opportunityId]);
  if (c.oppLineItem) rows.push(['OPP Line Item', c.oppLineItem]);     // código do item, nunca R$
  const valor = c.valorProposta != null ? c.valorProposta : c.valorBruto;
  if (valor != null) rows.push(['Valor Bruto', money(valor)]);
  rows.push(['Perfil', c.perfil || 'PC']);
  rows.push(['Moeda', c.moeda || 'BRL']);
  rows.push(['Business Unit', c.businessUnit || 'Tax Consulting']);
  rows.push(['Analista PMO Executor', 'Samuel Filipe']);
  return docExecutivo(c, {
    titulo: 'Comprovante de Cadastro de Projeto e Elemento PEP',
    subtitulo: `Protocolo ${c.protocolo || '—'} • Concluído em ${c.dataHora}`,
    badge: 'Ativo / Cadastrado no SAP',
    processoLabel: 'Comprovante de Conclusão (SAP)',
    tabela: { cols: [{ t: 'Campo', w: 250 }, { t: 'Valor', w: 265 }], rows },
    parecer: `Projeto/Elemento PEP cadastrado e ATIVO no SAP. Apontamento de horas exclusivamente neste PEP; faturamento vinculado à empresa/filial de abertura (${val(c.empresa)} - ${val(c.escritorio)}). Alteração de escopo/valor exige PEP Apoio; correção cadastral exige PEP Espelho.`
  });
}

// Termo de formalização (template executivo PwC, 1 página A4). A Seção 2 muda por processo.
export async function docFormalizacao(ctx) {
  ctx = { ...ctx, dataHora: ctx.dataHora || new Date().toLocaleString('pt-BR') };
  return docExecutivo(ctx, {
    titulo: ctx.titulo || 'Formalização de Decisão (PMO)',
    badge: 'Formalizado por E-mail',
    tabela: tabelaSecao2PorProcesso(ctx),
    parecer: textoFormalizacao(ctx)
  });
}

// Monta a tabela da Seção 2 conforme o processo (dados reais; OPP Line Item nunca vira valor R$).
function tabelaSecao2PorProcesso(ctx) {
  const id = ctx.processoId || null;
  const C2 = [{ t: 'Campo', w: 250 }, { t: 'Valor', w: 265 }];
  const linhasComuns = [];
  if (ctx.opportunityId) linhasComuns.push(['Opportunity ID', ctx.opportunityId]);
  if (ctx.oppLineItem) linhasComuns.push(['OPP Line Item', ctx.oppLineItem]);
  if (ctx.valorProposta != null) linhasComuns.push(['Valor da Proposta (OPP)', money(ctx.valorProposta)]);

  // Write Off (08): quadro completo de baixa.
  if (id === '08' || ctx.tipoBaixa) {
    return { cols: C2, rows: [
      ['Tipo de Baixa', ctx.tipoBaixa], ['Período de Referência', ctx.periodoRef],
      ['Quantidade de Horas', ctx.horasWo], ['Centro de Custo Impactado', ctx.centroCusto],
      ['Valor Total do Write Off', ctx.valorWo != null ? money(ctx.valorWo) : null]
    ], foot: ['TOTAL', ctx.valorWo != null ? money(ctx.valorWo) : '—'] };
  }
  // Ajuste de Pricing / Abertura: grade de horas x rate por categoria + total fechando na OPP.
  if (Array.isArray(ctx.gradeHoras) && ctx.gradeHoras.length) {
    return {
      cols: [{ t: 'Categoria', w: 185 }, { t: 'Horas', w: 70, num: true }, { t: 'Rate (venda)', w: 130, num: true }, { t: 'Honorário', w: 130, num: true }],
      rows: ctx.gradeHoras,
      foot: ['TOTAL', '', '', money(ctx.honorarioBruto != null ? ctx.honorarioBruto : ctx.valorProposta)]
    };
  }
  // Emissão de NF (06): parcela, retenções, PO, vencimento.
  if (id === '06') {
    return { cols: C2, rows: [
      ['CNPJ do Tomador', ctx.cnpj], ['Empresa/Filial Emissora', [ctx.empresa, ctx.escritorio].filter(Boolean).join(' - ')],
      ['Código de Serviço (LC 116)', ctx.codigoServico || '17.01'], ['Número da Parcela', ctx.numeroParcela || '1/1'],
      ['Valor Bruto da Parcela', ctx.valorProposta != null ? money(ctx.valorProposta) : null],
      ['Número do PO', ctx.numeroPO], ['Data de Vencimento', ctx.dataVencimentoNF]
    ], foot: ['VALOR BRUTO', ctx.valorProposta != null ? money(ctx.valorProposta) : '—'] };
  }
  // Contato / OPP / demais: tabela comum (campo x valor).
  const rows = [...linhasComuns];
  if (ctx.contatoNome || ctx.contatoEmail) rows.push(['Contato do Cliente', [ctx.contatoNome, ctx.contatoEmail].filter(Boolean).join(' — ')]);
  if (ctx.contatoTelefone) rows.push(['Telefone do Contato', ctx.contatoTelefone]);
  if (ctx.financeiroEmail) rows.push(['Financeiro / Contas a Pagar', ctx.financeiroEmail]);
  if (ctx.socioEmail || ctx.gerenteEmail) rows.push(['E-mail do Responsável (PwC)', ctx.socioEmail || ctx.gerenteEmail]);
  if (!rows.length) rows.push(['Solicitação', ctx.titulo || 'Formalização PMO']);
  return { cols: C2, rows };
}
function textoFormalizacao(ctx) {
  const t = ctx.tipo;
  const pep = ctx.pep || '-';
  // Referência genérica quando o chamado ainda não existe (nunca inventa número).
  const ref = ctx.protocolo ? `do chamado ${ctx.protocolo}` : (ctx.cliente ? `da ${ctx.cliente}` : 'em questão');
  ctx.__ref = ref;
  if (t === 'proxima_etapa') return `Confirmo que o PEP ${pep} (${ctx.cliente || ''}) está ativo. Solicito a emissão da 1ª parcela de honorários deste projeto, conforme a programação de faturamento, com os dados e documentos anexos. Favor dar andamento no chamado correspondente.`;
  if (t === 'opp') {
    const partes = [];
    if (ctx.opportunityId) partes.push(`Opportunity ID ${ctx.opportunityId}`);
    if (ctx.oppLineItem) partes.push(`OPP Line Item ${ctx.oppLineItem}`);
    const det = partes.length ? ` ${partes.join(' / ')}.` : '';
    return `Segue a confirmação dos dados da Oportunidade (Salesforce) referente ${ref} para preenchimento na Pricing Tool / abertura de projeto.${det} Dados de uso interno — favor tratar com confidencialidade.`;
  }
  if (t === 'contato') {
    const c = [];
    if (ctx.contatoNome || ctx.contatoEmail) c.push(`contato principal ${[ctx.contatoNome, ctx.contatoEmail].filter(Boolean).join(' (') }${ctx.contatoEmail ? ')' : ''}`);
    if (ctx.financeiroEmail) c.push(`financeiro/contas a pagar ${ctx.financeiroEmail}`);
    const det = c.length ? ` São eles: ${c.join('; ')}.` : '';
    return `Segue a confirmação dos dados de contato do cliente ${ctx.cliente || ''} para preenchimento na Pricing Tool / Nota Fiscal.${det}`;
  }
  if (t === 'cnpj') return `Confirmo que a Nota Fiscal ${ref} deve ser emitida contra o CNPJ da unidade tomadora constante no Contrato/PO assinado (filial)${ctx.cnpj ? ' — CNPJ ' + ctx.cnpj : ''}, e não o da matriz.`;
  if (t === 'cce') return `Formalizo a Carta de Correção (CC-e) da Nota Fiscal ${ref}: a correção abrange apenas texto descritivo (PO, centro de custo, contato), sem alterar valor, alíquota, CNPJ, data ou código de serviço.`;
  if (t === 'pricing') return `Confirmo a autorização do ajuste de distribuição de horas na Pricing Tool ${ref}, mantendo o Honorário Bruto alinhado ao valor da Opportunity (OPP). Podem seguir com a submissão/aprovação.`;
  if (t === 'po') return `Segue o Pedido de Compra (PO) do cliente referente à solicitação ${ref} para anexo e emissão da Nota Fiscal.`;
  if (t === 'cancelamento') return `Aprovo formalmente o cancelamento da Nota Fiscal ${ref}, na condição de Tax Controller, conforme alinhado.`;
  if (t === 'risk') return `Segue o Aceite Formal do Cliente / Acceptance Summary (Risk aprovado) referente à solicitação ${ref} para prosseguimento.`;
  if (t === 'parcelas') return `Autorizo o ajuste de parcelas/prazo de pagamento ${ref} conforme o contrato/PO assinado.`;
  if (t === 'wo') {
    const det = [];
    if (ctx.tipoBaixa) det.push(ctx.tipoBaixa.toLowerCase());
    if (ctx.horasWo) det.push(ctx.horasWo);
    if (ctx.valorWo != null) det.push('R$ ' + brl(ctx.valorWo));
    if (ctx.periodoRef) det.push('período ' + ctx.periodoRef);
    const resumo = det.length ? ` (${det.join(', ')})` : '';
    const just = ctx.justificativaWo ? ` Justificativa: ${ctx.justificativaWo}` : '';
    return `Autorizo, como Sócio responsável, o Write Off dos lançamentos do PEP ${pep}${resumo} antes do encerramento.${just} Seguem anexos a aprovação com o quadro completo e o extrato de WIP discriminado para abertura do chamado.`;
  }
  return `Formalizo a decisão alinhada referente à solicitação ${ref}, conforme conversado.`;
}

// PDF 1/2 do Write Off: quadro completo de aprovação do Sócio (template executivo, 1 página A4).
export async function docWriteOffAprovacao(ctx) {
  ctx = { ...ctx, processoId: '08', dataHora: ctx.dataHora || new Date().toLocaleString('pt-BR') };
  const just = ctx.justificativaWo || 'Absorção de horas/despesas não previstas no escopo fechado, autorizada pelo Sócio antes do encerramento do PEP.';
  return docExecutivo(ctx, {
    titulo: 'Aprovação de Write Off (Baixa de Horas/Despesas)',
    badge: 'Aprovado pelo Sócio',
    processoLabel: '08 — Baixa de Despesas (Write Off)',
    tabela: { cols: [{ t: 'Campo', w: 250 }, { t: 'Valor', w: 265 }], rows: [
      ['Tipo de Baixa', ctx.tipoBaixa], ['Período de Referência', ctx.periodoRef],
      ['Quantidade de Horas', ctx.horasWo], ['Centro de Custo Impactado', ctx.centroCusto],
      ['Valor Total do Write Off', ctx.valorWo != null ? money(ctx.valorWo) : null]
    ], foot: ['TOTAL', ctx.valorWo != null ? money(ctx.valorWo) : '—'] },
    parecer: `Autorizo, como Sócio responsável, o Write Off dos lançamentos do PEP ${val(ctx.pep)}. ${just}`
  });
}

// PDF 2/2 do Write Off: extrato de WIP discriminando os lançamentos a baixar (template executivo).
export async function docExtratoWip(ctx) {
  ctx = { ...ctx, processoId: '08', dataHora: ctx.dataHora || new Date().toLocaleString('pt-BR') };
  const linhas = (ctx.lancamentosWo && ctx.lancamentosWo.length) ? ctx.lancamentosWo : [
    ['Horas Senior Associate', ctx.periodoRef || '—', ctx.horasWo || '—', ctx.valorWo != null ? money(ctx.valorWo) : '—']
  ];
  return docExecutivo(ctx, {
    titulo: 'Extrato de WIP — Lançamentos a Baixar',
    badge: 'Write Off',
    processoLabel: '08 — Extrato de WIP (Write Off)',
    tabela: {
      cols: [{ t: 'Lançamento', w: 180 }, { t: 'Período', w: 150 }, { t: 'Qtde', w: 80, num: true }, { t: 'Valor', w: 105, num: true }],
      rows: linhas,
      foot: ['TOTAL A BAIXAR', '', '', ctx.valorWo != null ? money(ctx.valorWo) : '—']
    },
    parecer: `Segue o extrato de WIP com os lançamentos a baixar no PEP ${val(ctx.pep)} (Centro de Custo ${val(ctx.centroCusto)}, tipo: ${val(ctx.tipoBaixa)}), para abertura do chamado de Write Off.`
  });
}

// Documento genérico (Espelho SAP, PO, Tax Controller, etc.) no template executivo PwC.
// linhas = [[rotulo, valor], ...] vira a tabela da Seção 2.
export async function docGenerico(ctx, { titulo, subtitulo, linhas }) {
  const c = { ...ctx, dataHora: ctx.dataHora || new Date().toLocaleString('pt-BR') };
  const rows = (linhas || []).map(([k, v]) => [k, v]);
  return docExecutivo(c, {
    titulo: titulo || 'Documento PMO',
    subtitulo: subtitulo || undefined,
    badge: 'Documento Oficial',
    tabela: { cols: [{ t: 'Campo', w: 250 }, { t: 'Valor', w: 265 }], rows: rows.length ? rows : [['Documento', titulo || '—']] },
    parecer: ctx.parecer || `Documento ${titulo || ''} emitido para instrução e anexo ao chamado correspondente, conforme os dados acima.`
  });
}
