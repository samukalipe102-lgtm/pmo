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
  const d = doc();
  timbre(d, 'Registro Formal de Aprovação', 'Comunicação corporativa auditável');
  cabecalhoEmail(d, {
    de: `${aprovador || ctx.socio} <${(aprovador || ctx.socio || 'aprovador').toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(/\s+/g, '.')}@corp.com.br> (${cargo})`,
    para: 'PMO — Central de Solicitações <pmo@corp.com.br>',
    data: ctx.dataHora || new Date().toLocaleString('pt-BR'),
    assunto: `${tipo} — ${ctx.cliente}`
  });

  d.font('Helvetica-Bold').fontSize(9).fillColor('#2F3337').text('Resumo do objeto', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  grid2(d, [
    ['Cliente', ctx.cliente],
    ['Projeto / PEP', ctx.pep || ctx.projeto || '-'],
    ['Nota Fiscal', ctx.numeroNf || '-'],
    ['Valor', ctx.valorBrutoNf ? 'R$ ' + brl(ctx.valorBrutoNf) : (ctx.valorProposta ? 'R$ ' + brl(ctx.valorProposta) : '-')],
    ['Centro de Custo', ctx.centroCusto || '-'],
    ['Escritório', ctx.escritorio || '-']
  ]);

  d.moveDown(0.2);
  d.font('Helvetica').fontSize(9.5).fillColor('#111').text(
    `Prezados, aprovo formalmente ${tipo.toLowerCase()} referente ao objeto acima, em conformidade com as políticas internas vigentes. Podem seguir com o atendimento do chamado.`,
    MARGIN, d.y, { width: W(d) });
  d.fillColor('#000').moveDown(0.8);
  badgeRow(d, [['STATUS: APROVADO', '#1E8E3E']]);
  d.moveDown(0.4);
  d.font('Helvetica').fontSize(8.5).fillColor('#444')
    .text(`____________________________\nAssinatura eletrônica\n${aprovador || ctx.socio} — ${cargo}\nValidado em ${ctx.dataHora || new Date().toLocaleString('pt-BR')}`, MARGIN, d.y, { width: 280 });
  d.fillColor('#000');
  footer(d);
  return render(d);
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
export async function docConfirmacaoPep(ctx) {
  const d = doc();
  timbre(d, 'COMPROVANTE DE CADASTRO DE PROJETO E ELEMENTO PEP',
    `Protocolo ${ctx.protocolo || '-'} • Concluído em ${ctx.dataHora || new Date().toLocaleString('pt-BR')}`);
  badgeRow(d, [['STATUS: ATIVO / CADASTRADO NO SAP', '#1E8E3E']]);

  d.font('Helvetica-Bold').fontSize(9).fillColor('#334155').text('1. Identificação Estrutural', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  grid2(d, [
    ['Número do Projeto', ctx.numeroProjeto || ctx.projetoPrincipal || '-'],
    ['Código do Elemento PEP', ctx.codigoPep || '-'],
    ['Perfil', ctx.perfil || 'PC'],
    ['Empresa Contratada', ctx.empresa || '0008'],
    ['Escritório / Filial', ctx.escritorio || '-'],
    ['Centro de Custo', ctx.centroCusto || '-'],
    ['LoS', ctx.los || '-'],
    ['Sub-LoS', ctx.subLos || '-'],
    ['Business Unit', ctx.businessUnit || 'Tax Consulting']
  ]);

  d.font('Helvetica-Bold').fontSize(9).fillColor('#334155').text('2. Dados do Cliente e Oportunidade', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  grid2(d, [
    ['Razão Social', ctx.cliente || '-'],
    ['CNPJ', ctx.cnpj || '-'],
    ['Grupo Econômico', ctx.grupoEconomico || '-'],
    ['Município Pagador', ctx.municipioPagador || ctx.escritorio || '-'],
    ['Opportunity ID', ctx.opportunityId || '-'],
    ['OPP Line Item', ctx.oppLineItem || '-']
  ]);

  d.font('Helvetica-Bold').fontSize(9).fillColor('#334155').text('3. Responsáveis e Governança', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  grid2(d, [
    ['Sócio Responsável', ctx.socio || '-'],
    ['Gerente Responsável', ctx.gerente || '-'],
    ['Analista PMO Executor', 'Samuel Filipe'],
    ['Valor Bruto', ctx.valorProposta ? 'R$ ' + brl(ctx.valorProposta) : '-'],
    ['Moeda', ctx.moeda || 'BRL'],
    ['Overrun', ctx.overrun || 'Não']
  ]);

  d.font('Helvetica-Bold').fontSize(9).fillColor('#334155').text('4. Instruções Operacionais e Trilha de Auditoria', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  const y0 = d.y;
  d.rect(MARGIN, y0, W(d), 64).fillAndStroke('#F7F7F7', '#CBD5E1');
  d.fillColor('#333').font('Helvetica').fontSize(8).text(
    '• Apontamento de horas (timesheet) deve ser lançado exclusivamente neste Elemento PEP.\n' +
    '• O faturamento está vinculado à empresa/filial de abertura (' + (ctx.empresa || '0008') + ' - ' + (ctx.escritorio || '-') + ').\n' +
    '• Qualquer alteração de escopo/valor exige novo PEP Apoio; correção cadastral exige PEP Espelho.',
    MARGIN + 8, y0 + 6, { width: W(d) - 16 });
  d.fillColor('#000').y = y0 + 70;
  d.font('Helvetica').fontSize(7).fillColor('#888')
    .text('Hash de auditoria: ' + (ctx.protocolo || '') + '-' + Date.now().toString(36).toUpperCase(), MARGIN, d.y);
  d.fillColor('#000');
  footer(d);
  return render(d);
}

// Termo de formalização de decisão alinhada no Teams (e-mail auditável, 1 página A4).
export async function docFormalizacao(ctx) {
  const d = doc();
  timbre(d, ctx.titulo || 'Formalização de Decisão (PMO)', 'Registro formal — alinhado no chat e formalizado por e-mail');
  cabecalhoEmail(d, {
    de: `${ctx.parceiro || 'Responsável'} <${String(ctx.parceiro || 'responsavel').toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(/\s+/g, '.')}@corp.com.br> (${ctx.papel || 'Gerente'})`,
    para: 'Samuel Filipe — PMO <samuelfilipesouzas@gmail.com>',
    data: ctx.dataHora || new Date().toLocaleString('pt-BR'),
    assunto: (ctx.titulo || 'Formalização') + (ctx.protocolo ? ' — Chamado ' + ctx.protocolo : '')
  });
  d.font('Helvetica-Bold').fontSize(9).fillColor('#334155').text('Resumo da decisão', MARGIN, d.y);
  d.fillColor('#000').moveDown(0.2);
  const linhas = [
    ['Chamado PMO', ctx.protocolo || '-'],
    ['Cliente', ctx.cliente || '-'],
    ['Projeto / PEP', ctx.pep || '-']
  ];
  if (ctx.bp) linhas.push(['Número do Cliente (BP)', ctx.bp]);
  if (ctx.cnpj) linhas.push(['CNPJ do Tomador', ctx.cnpj]);
  if (ctx.opportunityId) linhas.push(['Opportunity ID', ctx.opportunityId]);
  if (ctx.oppLineItem) linhas.push(['OPP Line Item', ctx.oppLineItem]);
  if (ctx.honorarioBruto != null) linhas.push(['Honorário Bruto (Pricing)', 'R$ ' + brl(ctx.honorarioBruto)]);
  if (ctx.valorProposta != null) linhas.push(['Valor da Proposta (OPP)', 'R$ ' + brl(ctx.valorProposta)]);
  // Campos completos de Write Off (08) — permitem preencher o formulário do chamado.
  if (ctx.empresa) linhas.push(['Empresa Contratada', ctx.empresa]);
  if (ctx.escritorio) linhas.push(['Escritório / Filial', ctx.escritorio]);
  if (ctx.tipoBaixa) linhas.push(['Tipo de Baixa', ctx.tipoBaixa]);
  if (ctx.periodoRef) linhas.push(['Período de Referência', ctx.periodoRef]);
  if (ctx.horasWo) linhas.push(['Quantidade de Horas', ctx.horasWo]);
  if (ctx.valorWo != null) linhas.push(['Valor Total do Write Off', 'R$ ' + brl(ctx.valorWo)]);
  if (ctx.centroCusto) linhas.push(['Centro de Custo Impactado', ctx.centroCusto]);
  // Contatos REAIS da demanda recebida (nunca inventa domínio) — úteis para Pricing/NF.
  if (ctx.contatoNome || ctx.contatoEmail) linhas.push(['Contato do Cliente', [ctx.contatoNome, ctx.contatoEmail].filter(Boolean).join(' — ')]);
  if (ctx.contatoTelefone) linhas.push(['Telefone do Contato', ctx.contatoTelefone]);
  if (ctx.financeiroEmail) linhas.push(['Financeiro / Contas a Pagar', ctx.financeiroEmail]);
  if (ctx.socioEmail || ctx.gerenteEmail) linhas.push(['E-mail do Responsável (PwC)', ctx.socioEmail || ctx.gerenteEmail]);
  grid2(d, linhas);
  d.moveDown(0.2);
  d.font('Helvetica').fontSize(9.5).fillColor('#111').text(
    textoFormalizacao(ctx), MARGIN, d.y, { width: W(d) });
  d.fillColor('#000').moveDown(0.8);
  badgeRow(d, [['STATUS: FORMALIZADO POR E-MAIL', '#1E8E3E']]);
  d.moveDown(0.4);
  d.font('Helvetica').fontSize(8.5).fillColor('#444')
    .text(`Assinatura eletrônica: ${ctx.parceiro || ''} — ${ctx.papel || ''}\nFormalizado em ${ctx.dataHora || new Date().toLocaleString('pt-BR')}`, MARGIN, d.y, { width: 300 });
  d.fillColor('#000');
  footer(d);
  return render(d);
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

// PDF 1/2 do Write Off: quadro completo de aprovação do Sócio (1 página A4).
export async function docWriteOffAprovacao(ctx) {
  const d = doc();
  timbre(d, 'Aprovação de Write Off (Baixa de Horas/Despesas)', `Cliente: ${ctx.cliente || '-'} • PEP: ${ctx.pep || '-'}`);
  quadroNumerado(d, 1, 'IDENTIFICAÇÃO DO PROJETO/PEP', [
    ['Número do Projeto', ctx.projeto || (ctx.pep ? String(ctx.pep).split('-B.')[0] : '-')],
    ['Código do PEP', ctx.pep || '-'],
    ['Cliente', ctx.cliente || '-'], ['Número do Cliente (BP)', ctx.bp || '-'],
    ['Empresa Contratada', ctx.empresa || '-'], ['Escritório / Filial', ctx.escritorio || '-'],
    ['Sócio Responsável', ctx.parceiroSocio || ctx.socio || '-'], ['Gerente', ctx.gerente || '-']
  ]);
  quadroNumerado(d, 2, 'DADOS DO WRITE OFF', [
    ['Tipo de Baixa', ctx.tipoBaixa || '-'],
    ['Período de Referência', ctx.periodoRef || '-'],
    ['Quantidade de Horas', ctx.horasWo || '-'],
    ['Valor Total do Write Off', ctx.valorWo != null ? 'R$ ' + brl(ctx.valorWo) : '-'],
    ['Centro de Custo Impactado', ctx.centroCusto || '-']
  ]);
  quadroNumerado(d, 3, 'JUSTIFICATIVA OPERACIONAL', [
    ['Justificativa', ctx.justificativaWo || 'Absorção de horas/despesas não previstas no escopo fechado, autorizada pelo Sócio antes do encerramento do PEP.']
  ]);
  d.moveDown(0.3);
  badgeRow(d, [['APROVADO PELO SÓCIO', '#1E8E3E'], ['STATUS: FORMALIZADO POR E-MAIL', '#334155']]);
  footer(d);
  return render(d);
}

// PDF 2/2 do Write Off: extrato de WIP discriminando os lançamentos a baixar (1 página A4).
export async function docExtratoWip(ctx) {
  const d = doc();
  timbre(d, 'Extrato de WIP — Lançamentos a Baixar (Write Off)', `PEP: ${ctx.pep || '-'} • ${ctx.cliente || '-'}`);
  const linhas = (ctx.lancamentosWo && ctx.lancamentosWo.length) ? ctx.lancamentosWo : [
    ['Horas Senior Associate', ctx.periodoRef || '-', ctx.horasWo || '-', ctx.valorWo != null ? 'R$ ' + brl(ctx.valorWo) : '-']
  ];
  tabela(d, ['Lançamento', 'Período', 'Qtde', 'Valor'], [200, 130, 90, 110], linhas);
  const total = ctx.valorWo != null ? ctx.valorWo : 0;
  d.font('Helvetica-Bold').fontSize(9).text('Total a baixar: R$ ' + brl(total), { align: 'right', width: W(d) });
  d.moveDown(0.4);
  d.font('Helvetica').fontSize(8.5).fillColor('#444').text('Centro de Custo impactado: ' + (ctx.centroCusto || '-') + '  •  Tipo: ' + (ctx.tipoBaixa || '-'), MARGIN, d.y, { width: W(d) });
  d.fillColor('#000');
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
