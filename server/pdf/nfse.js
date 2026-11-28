// Gerador do PDF oficial da NFS-e no modelo visual da Prefeitura Municipal de Jacareí - SP.
// Número gerado sequencialmente (ex. 0000143 - Série E). Sem digitação manual.
import PDFDocument from 'pdfkit';

const EMITENTE = {
  nome: 'Studio Criativo & Soluções Digitais LTDA',
  cnpj: '12.345.678/0001-99',
  im: '987654-3',
  cidade: 'Jacareí - SP'
};

function brl(v) {
  return (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// dados: { numero, serie, dataHora, competencia, verificacao, tomador:{nome,cnpj,endereco,municipio},
//          itens:[{qtd,descricao,unitario,subtotal}], referencia, vencimento, valorServicos,
//          cancelada:{protocolo, dataHora, aprovador} | null }
export function gerarNfsePdf(dados) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36 });
    const chunks = [];
    doc.on('data', c => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width - 72;
    const left = 36;

    // Impostos
    const base = Number(dados.valorServicos) || 0;
    const pis = base * 0.0065, cofins = base * 0.03, inss = 0, irrf = base * 0.015, csll = base * 0.01;
    const iss = base * 0.02;
    const liquido = base - pis - cofins - irrf - csll - iss;

    // ===== Cabeçalho 3 colunas =====
    doc.lineWidth(0.8).rect(left, 36, W, 70).stroke();
    doc.moveTo(left + 90, 36).lineTo(left + 90, 106).stroke();
    doc.moveTo(left + W - 150, 36).lineTo(left + W - 150, 106).stroke();

    doc.font('Helvetica-Bold').fontSize(18).text('NFS-e', left, 58, { width: 90, align: 'center' });

    doc.font('Helvetica-Bold').fontSize(9)
      .text('PREFEITURA MUNICIPAL DE JACAREÍ - SP', left + 96, 46, { width: W - 150 - 96 });
    doc.font('Helvetica').fontSize(8)
      .text('Secretaria Municipal de Finanças', left + 96, 60, { width: W - 150 - 96 })
      .text('Nota Fiscal de Serviços Eletrônica', left + 96, 72, { width: W - 150 - 96 });

    const qx = left + W - 146;
    doc.font('Helvetica-Bold').fontSize(7).text('NÚMERO DA NOTA', qx, 42, { width: 142 });
    doc.font('Helvetica').fontSize(10).text(`${dados.numero} - Série ${dados.serie}`, qx, 52, { width: 142 });
    doc.font('Helvetica-Bold').fontSize(7).text('DATA E HORA DE EMISSÃO', qx, 68, { width: 142 });
    doc.font('Helvetica').fontSize(8).text(dados.dataHora, qx, 78, { width: 142 });
    doc.font('Helvetica-Bold').fontSize(7).text('COMPETÊNCIA / VERIFICAÇÃO', qx, 90, { width: 142 });
    doc.font('Helvetica').fontSize(7).text(`${dados.competencia} / ${dados.verificacao}`, qx, 99, { width: 142 });

    let y = 116;
    const section = (titulo) => {
      doc.rect(left, y, W, 14).fillAndStroke('#333333', '#333333');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8).text(titulo, left + 4, y + 3);
      doc.fillColor('#000000');
      y += 14;
    };
    const line = (label, value, opts = {}) => {
      doc.font('Helvetica-Bold').fontSize(8).text(label, left + 4, y + 3, { continued: false });
      doc.font('Helvetica').fontSize(8).text(value || '-', left + 150, y + 3, { width: W - 160 });
      y += opts.h || 14;
    };

    // ===== 1. Prestador (dinâmico: empresa + filial de origem do Projeto/PEP) =====
    const prest = dados.prestador || {
      nome: EMITENTE.nome, cnpj: EMITENTE.cnpj, im: EMITENTE.im,
      endereco: '-', municipio: EMITENTE.cidade
    };
    section('1. PRESTADOR DE SERVIÇOS (EMITENTE)');
    doc.rect(left, y, W, 62).stroke();
    line('Razão Social:', prest.nome);
    line('CNPJ:', prest.cnpj);
    line('Inscrição Municipal:', prest.im);
    line('Endereço:', prest.endereco);
    line('Município:', prest.municipio);

    // ===== 2. Tomador =====
    section('2. TOMADOR DE SERVIÇOS (CLIENTE)');
    doc.rect(left, y, W, 48).stroke();
    line('Nome/Razão Social:', dados.tomador?.nome);
    line('CNPJ/CPF:', dados.tomador?.cnpj);
    line('Endereço:', dados.tomador?.endereco);
    line('Município:', dados.tomador?.municipio);

    // ===== 3. Discriminação =====
    section('3. DISCRIMINAÇÃO DOS SERVIÇOS');
    doc.font('Helvetica').fontSize(7).text('Código LC 116/2003: 17.01 - Assessoria e consultoria.', left + 4, y + 2);
    y += 12;
    // tabela
    const cols = [left + 4, left + 60, left + W - 200, left + W - 100];
    doc.font('Helvetica-Bold').fontSize(7)
      .text('Qtd.', cols[0], y).text('Item', cols[1], y).text('Unitário', cols[2], y).text('Subtotal', cols[3], y);
    y += 11;
    doc.moveTo(left, y).lineTo(left + W, y).stroke();
    for (const it of dados.itens || []) {
      doc.font('Helvetica').fontSize(7)
        .text(String(it.qtd), cols[0], y + 2)
        .text(it.descricao, cols[1], y + 2, { width: cols[2] - cols[1] - 6 })
        .text('R$ ' + brl(it.unitario), cols[2], y + 2)
        .text('R$ ' + brl(it.subtotal), cols[3], y + 2);
      y += 14;
    }
    doc.font('Helvetica').fontSize(7).text(`Referência contratual: ${dados.referencia || '-'}`, left + 4, y + 2);
    y += 11;
    doc.text(`Vencimento: ${dados.vencimento || '-'}`, left + 4, y + 2);
    y += 16;

    // ===== 4. Valores e tributos =====
    section('4. VALORES E DEMONSTRATIVO DE TRIBUTOS');
    const half = W / 2;
    const trib = [
      ['PIS', pis], ['COFINS', cofins], ['INSS', inss], ['IRRF', irrf], ['CSLL', csll],
      ['Valor dos Serviços', base], ['Base de Cálculo', base], ['Alíquota ISS', '2,00%'],
      ['Valor do ISS', iss], ['Valor Líquido', liquido]
    ];
    const startY = y;
    trib.forEach((t, i) => {
      const colX = left + (i % 2 === 0 ? 4 : half + 4);
      const rowY = startY + Math.floor(i / 2) * 13;
      doc.font('Helvetica-Bold').fontSize(7).text(t[0] + ':', colX, rowY, { continued: true, width: 120 })
        .font('Helvetica').text(' ' + (typeof t[1] === 'number' ? 'R$ ' + brl(t[1]) : t[1]));
    });
    y = startY + Math.ceil(trib.length / 2) * 13 + 4;

    // ===== 5. Outras informações =====
    section('5. OUTRAS INFORMAÇÕES E AUTENTICIDADE');
    doc.rect(left, y, W, 40).stroke();
    doc.font('Helvetica').fontSize(7)
      .text(`Observações Fiscais: ${dados.observacoes || 'Documento emitido eletronicamente.'}`, left + 4, y + 4, { width: W - 8 })
      .text(`Chave de Acesso Nacional: ${dados.chaveAcesso || gerarChave(dados)}`, left + 4, y + 22, { width: W - 8 });
    y += 44;

    // ===== Carimbo de cancelamento (sobreposto) =====
    if (dados.cancelada) {
      doc.save();
      doc.rotate(-28, { origin: [doc.page.width / 2, 400] });
      doc.font('Helvetica-Bold').fontSize(30).fillColor('#D00000').opacity(0.55)
        .text('NOTA FISCAL CANCELADA', 60, 380, { width: 480, align: 'center' });
      doc.fontSize(10)
        .text(`Protocolo #${dados.cancelada.protocolo} - ${dados.cancelada.dataHora} - Aprovado por ${dados.cancelada.aprovador}`,
          60, 420, { width: 480, align: 'center' });
      doc.restore();
      doc.opacity(1).fillColor('#000000');
    }

    doc.end();
  });
}

function gerarChave(d) {
  const base = `${d.numero}${d.serie}${(d.dataHora || '').replace(/\D/g, '')}`;
  let out = '';
  for (let i = 0; i < 44; i++) out += ((base.charCodeAt(i % base.length) + i) % 10);
  return out.replace(/(.{4})/g, '$1 ').trim();
}
