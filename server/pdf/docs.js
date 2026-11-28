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
  d.font('Helvetica').fontSize(7).fillColor('#888')
    .text(label, MARGIN, d.page.height - MARGIN + 10, { width: W(d), align: 'right' });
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
  timbre(d, 'Proposta Comercial de Prestação de Serviços', `Ref.: ${ctx.referencia || ctx.cliente}`);
  quadroNumerado(d, 1, 'PARTES', [
    ['Contratante', ctx.cliente], ['CNPJ Contratante', ctx.cnpj || '12.345.678/0001-90'],
    ['Sócio Responsável', ctx.socio], ['Gerente Responsável', ctx.gerente]
  ]);
  d.font('Helvetica-Bold').fontSize(9).text('Escopo e Entregáveis', { underline: false });
  d.moveDown(0.2);
  tabela(d, ['Item', 'Descrição', 'Entregável'], [40, 280, 170], [
    [1, ctx.escopo || 'Assessoria tributária', 'Relatório técnico'],
    [2, 'Reuniões de acompanhamento', 'Atas mensais'],
    [3, ctx.premissas || 'Revisão de documentação', 'Parecer final']
  ]);
  quadroNumerado(d, 2, 'HONORÁRIOS', [
    ['Valor dos Honorários', 'R$ ' + brl(ctx.honorarios || ctx.valorProposta || 85000)],
    ['Condição', 'Conforme cronograma de parcelas'], ['Validade da Proposta', '30 dias']
  ]);
  d.moveDown(0.5);
  d.font('Helvetica').fontSize(8).text(`Aceite formal registrado em ${ctx.dataHora || new Date().toLocaleString('pt-BR')}.`);
  d.moveDown(0.5);
  badge(d, 'ACEITE FORMAL DO CLIENTE: APROVADO');
  footer(d);
  return render(d);
}

export async function docAprovacao(ctx, { tipo = 'Aprovação', aprovador, cargo = 'Sócio Responsável' }) {
  const d = doc();
  timbre(d, 'Registro Formal de Aprovação', 'Comunicação Corporativa Auditável');
  quadroNumerado(d, 1, 'CABEÇALHO DA MENSAGEM', [
    ['De', `${aprovador || ctx.socio} (${cargo})`], ['Para', 'PMO - Central de Solicitações'],
    ['Data/Hora', ctx.dataHora || new Date().toLocaleString('pt-BR')], ['Assunto', `${tipo} - ${ctx.cliente}`]
  ]);
  quadroNumerado(d, 2, 'RESUMO DO OBJETO', [
    ['Cliente', ctx.cliente], ['Projeto/PEP', ctx.projeto || ctx.pep || '-'],
    ['Nota Fiscal', ctx.numeroNf || '-'], ['Valor', ctx.valorBrutoNf ? 'R$ ' + brl(ctx.valorBrutoNf) : '-']
  ]);
  d.font('Helvetica').fontSize(9).text(
    `Declaro, para os devidos fins, que ${tipo.toLowerCase()} está formalmente concedida conforme as políticas internas vigentes.`,
    { width: W(d) });
  d.moveDown(0.6);
  badge(d, 'STATUS: APROVADO');
  d.moveDown(0.4);
  d.font('Helvetica').fontSize(8).text(`Assinatura eletrônica: ${aprovador || ctx.socio} — ${cargo}`);
  footer(d);
  return render(d);
}

export async function docSalesforce(ctx) {
  const d = doc();
  timbre(d, 'Salesforce — Ficha da Oportunidade', 'Extração do CRM corporativo');
  quadroNumerado(d, 1, 'DADOS DA OPORTUNIDADE', [
    ['Link Salesforce', ctx.linkSalesforce || `https://crm.corp/opp/${ctx.opportunityId}`],
    ['Opportunity ID', ctx.opportunityId],
    ['OPP Line Item', ctx.oppLineItem],
    ['Nome da Oportunidade', `Serviços - ${ctx.cliente}`],
    ['Cliente', ctx.cliente], ['Grupo Econômico', ctx.grupoEconomico || ctx.cliente],
    ['Sócio', ctx.socio], ['Gerente', ctx.gerente],
    ['Valor da Proposta', 'R$ ' + brl(ctx.valorProposta || 85000)], ['Moeda', 'BRL']
  ]);
  d.moveDown(0.3);
  badge(d, 'VERIFIED', '#1E8E3E');
  footer(d);
  return render(d);
}

export async function docRisk(ctx) {
  const d = doc();
  timbre(d, 'Acceptance Summary — Processo de Risk', 'Tela do sistema corporativo de Risk');
  quadroNumerado(d, 1, 'PROCESSO DE RISK', [
    ['Link do Processo', ctx.linkRisk || `https://risk.corp/proc/${ctx.cliente?.replace(/\s/g, '')}`],
    ['Cliente', ctx.cliente], ['Data de Aprovação', ctx.dataHora || new Date().toLocaleString('pt-BR')],
    ['Aprovador', ctx.socio]
  ]);
  d.font('Helvetica-Bold').fontSize(9).text('Etapas:');
  tabela(d, ['Etapa', 'Status'], [360, 170], [
    ['Independence Check', 'CONCLUÍDO'], ['AML / KYC', 'CONCLUÍDO'],
    ['Conflict Check', 'APROVADO'], ['Acceptance Summary', 'APROVADO']
  ]);
  badge(d, 'STATUS GERAL: CONCLUÍDO / APROVADO');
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

export async function docGenerico(ctx, { titulo, subtitulo, linhas }) {
  const d = doc();
  timbre(d, titulo, subtitulo);
  quadroNumerado(d, 1, 'DADOS', linhas);
  footer(d);
  return render(d);
}
