// PDF "Termo de Aditivo Contratual & Registro de Overrun" (padrão visual PwC, pdfkit, 1 página A4).
import PDFDocument from 'pdfkit';

const COR = { laranja: '#D04A02', suave: '#F7941D', grafite: '#2D2D2D', borda: '#D9D9D9', zebra: '#FAFAFA', rotulo: '#666666' };
const n2 = (v) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nh = (v) => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const txt = (v) => (v == null || String(v).trim() === '' ? '—' : String(v));
const dBR = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : txt(s); };

export function gerarTermoAditivoPdf(t) {
  return new Promise((resolve, reject) => {
    const d = new PDFDocument({ size: 'A4', margin: 40, info: { Title: 'Termo de Aditivo Contratual & Registro de Overrun' } });
    const ch = []; d.on('data', c => ch.push(c)); d.on('end', () => resolve(Buffer.concat(ch))); d.on('error', reject);
    const L = 40, W = d.page.width - 80;
    let y = 40;
    // cabeçalho
    d.rect(L + 30, y, 9, 9).fill('#FFB600'); d.rect(L + 40, y + 3, 13, 7).fill(COR.suave); d.rect(L + 34, y + 8, 16, 5).fill(COR.laranja);
    d.font('Helvetica-Bold').fontSize(22).fillColor('#000').text('pwc', L, y + 11, { lineBreak: false });
    d.font('Helvetica-Bold').fontSize(14).fillColor(COR.grafite).text('Termo de Aditivo Contratual & Registro de Overrun', L + 72, y + 4, { width: W - 72 });
    d.font('Helvetica').fontSize(9).fillColor(COR.rotulo).text(`${txt(t.tipo)}  •  Nº ${txt(t.numero)}  •  Emitido em ${t.data || new Date().toLocaleDateString('pt-BR')}`, L + 72, y + 24, { width: W - 72 });
    y += 48; d.rect(L, y, W, 1.5).fill(COR.laranja); y += 12;

    const titulo = (s) => { d.rect(L, y, 3, 13).fill(COR.laranja); d.font('Helvetica-Bold').fontSize(10.5).fillColor(COR.grafite).text(s, L + 9, y + 1.5, { lineBreak: false }); y += 20; };
    const grade = (pares) => {
      const cw = W / 2;
      for (let i = 0; i < pares.length; i += 2) {
        pares.slice(i, i + 2).forEach(([k, v], j) => {
          const x = L + j * cw;
          if ((i / 2) % 2) d.rect(x, y, cw, 26).fill(COR.zebra);
          d.rect(x, y, cw, 26).lineWidth(0.5).stroke(COR.borda);
          d.font('Helvetica-Bold').fontSize(7).fillColor(COR.rotulo).text(k.toUpperCase(), x + 6, y + 4, { width: cw - 12, lineBreak: false });
          d.font('Helvetica-Bold').fontSize(9).fillColor(COR.grafite).text(txt(v), x + 6, y + 13, { width: cw - 12, lineBreak: false, ellipsis: true, height: 11 });
        });
        y += 26;
      }
      y += 12;
    };

    titulo('1. Identificação do Contrato, Oportunidade (Salesforce) e Partes');
    grade([
      ['Nº Aditivo', t.numero], ['Código PEP', t.pep],
      ['Opportunity Unique ID', t.oppUid], ['Acceptance Summary Status', t.acceptance],
      ['Contratada PwC', t.contratada], ['Contracting Legal Entity', t.contractingEntity],
      ['Contratante / Cliente', t.cliente], ['CNPJ', t.cnpj],
      ['Sócio Responsável', t.socio], ['Gerente do Projeto', t.gerente],
      ['Chamado BS Finanças', t.protocolo ? '#' + t.protocolo : ''], ['Tipo de formalização', t.tipo]
    ]);

    titulo('2. Detalhamento do Overrun, Escopo Adicional e Impacto Financeiro');
    const cols = [W * 0.4, W * 0.2, W * 0.2, W * 0.2];
    const head = ['Indicador', 'Original', 'Aditado / Overrun', 'Novo Total'];
    let x = L; d.rect(L, y, W, 18).fill(COR.suave);
    head.forEach((h, i) => { d.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFF').text(h, x + 6, y + 5, { width: cols[i] - 12, align: i ? 'right' : 'left', lineBreak: false }); x += cols[i]; });
    y += 18;
    [['Valor (R$)', n2(t.valorOriginal), n2(t.valorAditado), n2(t.novoValor)], ['Horas', nh(t.horasOriginais), nh(t.horasAdicionais), nh(t.novoTotalHoras)]].forEach((r, ri) => {
      x = L; if (ri % 2) d.rect(L, y, W, 18).fill(COR.zebra);
      d.rect(L, y, W, 18).lineWidth(0.5).stroke(COR.borda);
      r.forEach((v, i) => { d.font(i === 3 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.8).fillColor(COR.grafite).text(v, x + 6, y + 5, { width: cols[i] - 12, align: i ? 'right' : 'left', lineBreak: false }); x += cols[i]; });
      y += 18;
    });
    y += 8;
    grade([['Delivery Start Date', dBR(t.deliveryStart)], ['Delivery End Date', dBR(t.deliveryEnd)]]);
    d.font('Helvetica-Bold').fontSize(7.5).fillColor(COR.rotulo).text('DESCRIÇÃO TÉCNICA DO ESCOPO ADICIONAL', L, y); y += 11;
    const esc = txt(t.escopo);
    const hEsc = Math.max(48, d.font('Helvetica').fontSize(9).heightOfString(esc, { width: W - 14 }) + 14);
    d.rect(L, y, W, hEsc).lineWidth(0.5).stroke(COR.borda);
    d.fillColor(COR.grafite).text(esc, L + 7, y + 7, { width: W - 14 });
    y += hEsc + 18;

    titulo('3. Formalização e Assinaturas');
    d.font('Helvetica').fontSize(8.5).fillColor(COR.grafite).text('As partes reconhecem o escopo adicional e os valores descritos acima, que passam a integrar o contrato original. As demais cláusulas permanecem inalteradas.', L, y, { width: W });
    y = d.y + 40;
    const aw = (W - 40) / 3;
    [['Sócio PwC', t.socio], ['Gerente PMO / Projeto', t.gerente], ['Representante Legal do Cliente', t.cliente]].forEach(([k, v], i) => {
      const ax = L + i * (aw + 20);
      d.moveTo(ax, y).lineTo(ax + aw, y).lineWidth(0.8).stroke(COR.grafite);
      d.font('Helvetica-Bold').fontSize(8.5).fillColor(COR.grafite).text(k, ax, y + 5, { width: aw, align: 'center' });
      d.font('Helvetica').fontSize(8).fillColor(COR.rotulo).text(txt(v), ax, y + 17, { width: aw, align: 'center', lineBreak: false, ellipsis: true, height: 10 });
      d.text('Data: ____/____/______', ax, y + 30, { width: aw, align: 'center', lineBreak: false });
    });

    const fy = d.page.height - 46;
    d.page.margins.bottom = 0;
    d.rect(L, fy, W, 1.5).fill(COR.laranja);
    d.font('Helvetica').fontSize(7.5).fillColor(COR.rotulo).text('Documento confidencial gerado pela Central de Solicitações 0800 - PMO • PwC Brasil', L, fy + 7, { width: W, lineBreak: false });
    d.end();
  });
}
