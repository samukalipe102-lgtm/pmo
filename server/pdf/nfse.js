// Gerador do PDF da NFS-e. Prestador e Prefeitura são DINÂMICOS (empresa + filial do Projeto/PEP).
// Sem dados fixos "Studio Criativo" / "Jacareí". Layout limpo, 1 página A4, sem linhas atravessando texto.
import PDFDocument from 'pdfkit';

function brl(v) {
  return (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Fallback APENAS se nenhum prestador for informado (não deveria ocorrer no fluxo normal).
const PRESTADOR_FALLBACK = {
  nome: '0008 - PricewaterhouseCoopers Serviços Profissionais Ltda.',
  cnpj: '12.345.678/0001-90', im: '1.234.567-8',
  endereco: 'Av. Brigadeiro Faria Lima, 3732', municipio: 'São Paulo - SP'
};

// dados: { numero, serie, dataHora, competencia, verificacao, prestador:{nome,cnpj,im,endereco,municipio},
//          tomador:{nome,cnpj,endereco,municipio}, itens:[{qtd,descricao,unitario,subtotal}],
//          referencia, vencimento, valorServicos, projeto, pep, protocolo,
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
    const prest = dados.prestador || PRESTADOR_FALLBACK;
    // Município da Prefeitura = município da filial emissora (em caixa alta).
    const municipioPrefeitura = String(prest.municipio || 'São Paulo - SP').toUpperCase();

    // Impostos
    const base = Number(dados.valorServicos) || 0;
    const pis = base * 0.0065, cofins = base * 0.03, inss = 0, irrf = base * 0.015, csll = base * 0.01;
    const iss = base * 0.02;
    const liquido = base - pis - cofins - irrf - csll - iss;

    // ===== Cabeçalho 3 colunas =====
    doc.lineWidth(0.8).rect(left, 36, W, 70).stroke();
    doc.moveTo(left + 90, 36).lineTo(left + 90, 106).stroke();
    doc.moveTo(left + W - 150, 36).lineTo(left + W - 150, 106).stroke();

    doc.font('Helvetica-Bold').fontSize(18).fillColor('#000').text('NFS-e', left, 58, { width: 90, align: 'center' });

    doc.font('Helvetica-Bold').fontSize(9)
      .text('PREFEITURA MUNICIPAL DE ' + municipioPrefeitura, left + 96, 46, { width: W - 150 - 96 });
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

    let y = 112;
    const LH = 13; // altura de linha consistente

    // Barra de título de seção.
    const section = (titulo) => {
      doc.rect(left, y, W, 14).fill('#333333');
      doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8).text(titulo, left + 5, y + 4, { lineBreak: false });
      doc.fillColor('#000000');
      y += 14;
    };
    // Bloco de pares rótulo/valor com moldura que acompanha EXATAMENTE o nº de linhas
    // (evita a borda cortar o texto). Rótulo e valor na mesma linha, sem sublinhado.
    const bloco = (pares) => {
      const n = pares.length;
      const h = n * LH + 6;
      doc.rect(left, y, W, h).stroke('#CBD5E1');
      let ly = y + 5;
      pares.forEach(([k, v]) => {
        doc.font('Helvetica-Bold').fontSize(8).fillColor('#000').text(k, left + 6, ly, { width: 150, lineBreak: false });
        doc.font('Helvetica').fontSize(8).fillColor('#111').text(v == null || v === '' ? '-' : String(v), left + 158, ly, { width: W - 168, lineBreak: false });
        ly += LH;
      });
      doc.fillColor('#000');
      y += h;
    };

    // ===== 1. Prestador (dinâmico) =====
    section('1. PRESTADOR DE SERVIÇOS (EMITENTE)');
    bloco([
      ['Razão Social', prest.nome],
      ['CNPJ', prest.cnpj],
      ['Inscrição Municipal', prest.im],
      ['Endereço', prest.endereco],
      ['Município / UF', prest.municipio]
    ]);

    // ===== 2. Tomador =====
    section('2. TOMADOR DE SERVIÇOS (CLIENTE)');
    bloco([
      ['Nome / Razão Social', dados.tomador?.nome],
      ['CNPJ / CPF', dados.tomador?.cnpj],
      ['Endereço', dados.tomador?.endereco],
      ['Município / UF', dados.tomador?.municipio]
    ]);

    // ===== 3. Discriminação =====
    section('3. DISCRIMINAÇÃO DOS SERVIÇOS');
    const codServico = dados.codigoServico || 'Código LC 116/2003: 17.01 - Assessoria e consultoria.';
    const discLines = [
      `${codServico}`,
      `Projeto: ${dados.projeto || '-'}  |  Elemento PEP: ${dados.pep || '-'}  |  Chamado PMO: #${dados.protocolo || '-'}`,
      `Referência contratual: ${dados.referencia || '-'}  |  Vencimento: ${dados.vencimento || '-'}`
    ];
    const discItens = dados.itens || [];
    const hDisc = 6 + discLines.length * 11 + 13 + discItens.length * 12 + 4;
    doc.rect(left, y, W, hDisc).stroke('#CBD5E1');
    let dy = y + 5;
    doc.font('Helvetica').fontSize(7).fillColor('#111');
    discLines.forEach(t => { doc.text(t, left + 6, dy, { width: W - 12, lineBreak: false }); dy += 11; });
    // mini-tabela de itens
    const cols = [left + 6, left + 44, left + W - 170, left + W - 90];
    doc.font('Helvetica-Bold').fontSize(7)
      .text('Qtd.', cols[0], dy, { lineBreak: false }).text('Descrição', cols[1], dy, { lineBreak: false })
      .text('Unitário', cols[2], dy, { lineBreak: false }).text('Subtotal', cols[3], dy, { lineBreak: false });
    dy += 12;
    discItens.forEach(it => {
      doc.font('Helvetica').fontSize(7).fillColor('#111')
        .text(String(it.qtd), cols[0], dy, { lineBreak: false })
        .text(String(it.descricao), cols[1], dy, { width: cols[2] - cols[1] - 6, lineBreak: false })
        .text('R$ ' + brl(it.unitario), cols[2], dy, { lineBreak: false })
        .text('R$ ' + brl(it.subtotal), cols[3], dy, { lineBreak: false });
      dy += 12;
    });
    doc.fillColor('#000');
    y += hDisc;

    // ===== 4. Valores e tributos =====
    section('4. VALORES E DEMONSTRATIVO DE TRIBUTOS');
    const trib = [
      ['PIS', 'R$ ' + brl(pis)], ['COFINS', 'R$ ' + brl(cofins)],
      ['INSS', 'R$ ' + brl(inss)], ['IRRF', 'R$ ' + brl(irrf)],
      ['CSLL', 'R$ ' + brl(csll)], ['Valor dos Serviços', 'R$ ' + brl(base)],
      ['Base de Cálculo', 'R$ ' + brl(base)], ['Alíquota ISS', '2,00%'],
      ['Valor do ISS', 'R$ ' + brl(iss)], ['Valor Líquido', 'R$ ' + brl(liquido)]
    ];
    const rows = Math.ceil(trib.length / 2);
    const hTrib = rows * LH + 6;
    const half = W / 2;
    doc.rect(left, y, W, hTrib).stroke('#CBD5E1');
    doc.moveTo(left + half, y).lineTo(left + half, y + hTrib).stroke('#CBD5E1');
    trib.forEach((t, i) => {
      const colX = left + (i % 2 === 0 ? 6 : half + 6);
      const rowY = y + 5 + Math.floor(i / 2) * LH;
      doc.font('Helvetica-Bold').fontSize(7).fillColor('#000').text(t[0], colX, rowY, { width: 120, lineBreak: false });
      doc.font('Helvetica').fontSize(7).fillColor('#111').text(t[1], colX + 110, rowY, { width: half - 120, lineBreak: false });
    });
    doc.fillColor('#000');
    y += hTrib;

    // ===== 5. Outras informações =====
    section('5. OUTRAS INFORMAÇÕES E AUTENTICIDADE');
    const hOut = 40;
    doc.rect(left, y, W, hOut).stroke('#CBD5E1');
    doc.font('Helvetica').fontSize(7).fillColor('#111')
      .text(`Observações Fiscais: ${dados.observacoes || 'Documento emitido eletronicamente. Local da prestação: ' + (prest.municipio || '-') + '.'}`, left + 6, y + 5, { width: W - 12 })
      .text(`Chave de Acesso Nacional: ${dados.chaveAcesso || gerarChave(dados)}`, left + 6, y + 24, { width: W - 12, lineBreak: false });
    doc.fillColor('#000');
    y += hOut;

    // ===== Carimbo de cancelamento (sobreposto) =====
    if (dados.cancelada) {
      doc.save();
      doc.rotate(-28, { origin: [doc.page.width / 2, 400] });
      doc.font('Helvetica-Bold').fontSize(28).fillColor('#D00000').opacity(0.5)
        .text('NOTA FISCAL CANCELADA', 60, 380, { width: 480, align: 'center' });
      doc.fontSize(10)
        .text(`Protocolo #${dados.cancelada.protocolo} - ${dados.cancelada.dataHora} - Aprovado por ${dados.cancelada.aprovador}`,
          60, 416, { width: 480, align: 'center' });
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
