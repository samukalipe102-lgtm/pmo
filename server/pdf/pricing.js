// PDF da Pricing Tool preenchida (revisão / aprovada).
import PDFDocument from 'pdfkit';

function brl(v) { return (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 }); }

export function gerarPricingPdf(data, { status = 'EM REVISÃO', protocolo } = {}) {
  return new Promise((resolve, reject) => {
    const d = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks = [];
    d.on('data', c => chunks.push(c));
    d.on('end', () => resolve(Buffer.concat(chunks)));
    d.on('error', reject);
    const W = d.page.width - 96;

    d.rect(48, 48, W, 4).fill('#E87722');
    d.fillColor('#000').font('Helvetica-Bold').fontSize(16).text('Engagement Pricing Tool', 48, 60);
    d.font('Helvetica').fontSize(9).fillColor('#555')
      .text(`Chamado BS Finanças: ${protocolo || '-'}`, { continued: false });
    d.moveDown(0.5);

    // badge de status
    const cor = status === 'APROVADA' ? '#1E8E3E' : '#B5892E';
    const bw = d.widthOfString(status) + 16;
    const by = d.y;
    d.roundedRect(48, by, bw, 16, 3).fill(cor);
    d.fillColor('#fff').font('Helvetica-Bold').fontSize(9).text(status, 56, by + 4);
    d.fillColor('#000').y = by + 24;

    const secao = (t) => { d.moveDown(0.3); d.font('Helvetica-Bold').fontSize(11).fillColor('#E87722').text(t); d.fillColor('#000').moveDown(0.2); };
    const kv = (k, v) => { d.font('Helvetica-Bold').fontSize(8).text(k + ': ', { continued: true }).font('Helvetica').text(String(v ?? '-')); };

    const s = data || {};
    secao('1. Dados da PwC');
    kv('LoS', s.los); kv('SubLoS', s.subLos); kv('Business Unit', s.businessUnit);
    kv('Empresa Contratada', s.empresaContratada); kv('Escritório Contratado', s.escritorioContratado);

    secao('2. Dados do Cliente');
    kv('Cliente PwC Brasil', s.clientePwc); kv('Grupo Econômico', s.grupoEconomico);
    kv('Município Pagador', s.municipioPagador);

    secao('3. Dados do Projeto');
    kv('Opportunity ID', s.opportunityId); kv('Perfil', s.perfil); kv('Valor da proposta', 'R$ ' + brl(s.valorProposta));

    secao('5. Distribuição de Horas');
    kv('Total de Horas', s.totalHoras || 0); kv('Honorário Bruto', 'R$ ' + brl(s.honorarioBruto));
    kv('Taxa média do projeto', 'R$ ' + brl(s.taxaMedia));

    secao('6. Faturamento e Recebimento');
    kv('Moeda', s.moeda); kv('Nº de Parcelas', (s.parcelas || []).length);
    kv('Soma das Parcelas', (s.somaPercentual || 0).toFixed(2) + '%');

    d.moveDown(1);
    d.font('Helvetica-Oblique').fontSize(8).fillColor('#777')
      .text('Documento gerado pela Central de Solicitações 0800 - PMO.', { align: 'center', width: W });
    d.end();
  });
}
