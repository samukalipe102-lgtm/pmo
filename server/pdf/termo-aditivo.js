// PDF "Termo de Aditivo Contratual & Registro de Overrun" (padrão PwC, pdfkit).
// Seções: cabeçalho institucional, 1. Identificação, 2. Qualificação das Partes, 3. Objeto e Resumo
// Financeiro, 4. Cronograma de Parcelas Atualizado, 5. Formalização e Assinaturas.
import PDFDocument from 'pdfkit';

const COR = { laranja: '#D04A02', suave: '#F7941D', grafite: '#2D2D2D', borda: '#D9D9D9', zebra: '#FAFAFA', rotulo: '#666666', total: '#EAEAEA' };
const n2 = (v) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nh = (v) => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const txt = (v, alt) => (v == null || String(v).trim() === '' ? (alt || 'Não informado') : String(v));
const dBR = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : txt(s); };

export function gerarTermoAditivoPdf(t) {
  return new Promise((resolve, reject) => {
    const d = new PDFDocument({ size: 'A4', margins: { top: 40, left: 40, right: 40, bottom: 56 }, bufferPages: true, info: { Title: 'Termo de Aditivo Contratual & Registro de Overrun' } });
    const ch = []; d.on('data', c => ch.push(c)); d.on('end', () => resolve(Buffer.concat(ch))); d.on('error', reject);
    const L = 40, W = d.page.width - 80, BOT = () => d.page.height - 64;
    let y = 40;
    const ensure = (h) => { if (y + h > BOT()) { d.addPage(); y = 40; } };
    const pr = t.prestador || {}, cl = t.cliente || {};

    // ---------- Cabeçalho institucional ----------
    d.rect(L + 30, y, 9, 9).fill('#FFB600'); d.rect(L + 40, y + 3, 13, 7).fill(COR.suave); d.rect(L + 34, y + 8, 16, 5).fill(COR.laranja);
    d.font('Helvetica-Bold').fontSize(22).fillColor('#000').text('pwc', L, y + 11, { lineBreak: false });
    d.font('Helvetica-Bold').fontSize(14).fillColor(COR.grafite).text('Termo de Aditivo Contratual & Registro de Overrun', L + 72, y + 2, { width: W - 72 });
    d.font('Helvetica').fontSize(8.5).fillColor(COR.rotulo)
      .text(`${txt(pr.razaoSocial || pr.nome)} • CNPJ ${txt(pr.cnpj)} • ${txt(pr.municipio)}`, L + 72, y + 21, { width: W - 72, lineBreak: false, ellipsis: true, height: 10 })
      .text(`${txt(t.tipo)} • Nº ${txt(t.numero)} • Chamado BS Finanças ${t.protocolo ? '#' + t.protocolo : 'não vinculado'} • PEP ${txt(t.pep, 'a definir')} • Emitido em ${t.data || new Date().toLocaleDateString('pt-BR')}`, L + 72, y + 33, { width: W - 72 });
    y = Math.max(y + 50, d.y + 5); d.rect(L, y, W, 1.5).fill(COR.laranja); y += 12;

    const titulo = (s) => { ensure(28); d.rect(L, y, 3, 13).fill(COR.laranja); d.font('Helvetica-Bold').fontSize(10.5).fillColor(COR.grafite).text(s, L + 9, y + 1.5, { lineBreak: false }); y += 20; };
    const grade = (pares, cols = 2) => {
      const cw = W / cols;
      for (let i = 0; i < pares.length; i += cols) {
        const linha = pares.slice(i, i + cols);
        // Altura dinâmica: o valor quebra em linhas (sem reticências) para não cortar endereço/CEP, e-mails etc.
        d.font('Helvetica-Bold').fontSize(8.6);
        const h = Math.max(26, ...linha.map(([, v]) => 15 + d.heightOfString(txt(v), { width: cw - 12, lineGap: 0.5 })));
        ensure(h);
        linha.forEach(([k, v], j) => {
          const x = L + j * cw;
          if ((i / cols) % 2) d.rect(x, y, cw, h).fill(COR.zebra);
          d.rect(x, y, cw, h).lineWidth(0.5).stroke(COR.borda);
          d.font('Helvetica-Bold').fontSize(7).fillColor(COR.rotulo).text(String(k).toUpperCase(), x + 6, y + 4, { width: cw - 12, lineBreak: false });
          d.font('Helvetica-Bold').fontSize(8.6).fillColor(COR.grafite).text(txt(v), x + 6, y + 13, { width: cw - 12, lineGap: 0.5 });
        });
        y += h;
      }
      y += 10;
    };
    const tabela = (cols, linhas, totalIdx) => {
      const head = () => { let x = L; d.rect(L, y, W, 18).fill(COR.suave); cols.forEach(c => { d.font('Helvetica-Bold').fontSize(8).fillColor('#FFF').text(c.t, x + 6, y + 5, { width: c.w - 12, align: c.a || 'left', lineBreak: false }); x += c.w; }); y += 18; };
      // Tabelas curtas ficam inteiras na mesma página (evita o Total isolado).
      const total = 18 + 17 * linhas.length;
      ensure(total <= BOT() - 40 ? total : 40); head();
      linhas.forEach((r, i) => {
        if (y + 17 > BOT()) { d.addPage(); y = 40; head(); }
        if (i === totalIdx) d.rect(L, y, W, 17).fill(COR.total); else if (i % 2) d.rect(L, y, W, 17).fill(COR.zebra);
        d.rect(L, y, W, 17).lineWidth(0.5).stroke(COR.borda);
        let x = L; r.forEach((v, j) => { d.font(i === totalIdx || j === cols.length - 1 && cols[j].b ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.4).fillColor(COR.grafite).text(String(v), x + 6, y + 5, { width: cols[j].w - 12, align: cols[j].a || 'left', lineBreak: false, ellipsis: true, height: 10 }); x += cols[j].w; });
        y += 17;
      });
      y += 10;
    };

    titulo('1. Identificação do Contrato, Oportunidade (Salesforce) e Partes');
    grade([['Nº Aditivo', t.numero], ['Código PEP', txt(t.pep, 'a definir na abertura')], ['Opportunity Unique ID', txt(t.oppUid, 'não vinculada')], ['Acceptance Summary Status', txt(t.acceptance, 'não vinculada')],
      ['Contratada PwC', t.contratada], ['Contracting Legal Entity', t.contractingEntity], ['Sócio Responsável', t.socio], ['Gerente do Projeto', t.gerente],
      ['Chamado BS Finanças', t.protocolo ? '#' + t.protocolo : 'não vinculado'], ['Tipo de formalização', t.tipo]]);

    titulo('2. Qualificação das Partes');
    d.font('Helvetica-Bold').fontSize(8.5).fillColor(COR.laranja).text('CONTRATADA', L, y); y += 12;
    grade([['Razão Social', pr.razaoSocial || pr.nome], ['CNPJ', pr.cnpj], ['Inscrição Municipal', pr.im], ['Inscrição Estadual', pr.ie || 'ISENTO'],
      ['Endereço', [pr.endereco, pr.cep ? 'CEP ' + pr.cep : ''].filter(Boolean).join(' - ')], ['Município / UF', pr.municipio]]);
    d.font('Helvetica-Bold').fontSize(8.5).fillColor(COR.laranja).text('CONTRATANTE', L, y); y += 12;
    grade([['Razão Social', cl.razaoSocial], ['CNPJ', cl.cnpj], ['Inscrição Municipal', cl.im], ['Inscrição Estadual', cl.ie || 'ISENTO (prestação de serviços — ISS)'],
      ['Endereço', cl.endereco], ['Município / UF', cl.municipio], ['Contato Principal', cl.contato], ['Responsável Financeiro (Contas a Pagar)', cl.financeiro]]);

    titulo('3. Objeto e Resumo Financeiro do Aditivo');
    const cw = [W * 0.4, W * 0.2, W * 0.2, W * 0.2];
    tabela([{ t: 'Indicador', w: cw[0] }, { t: 'Original', w: cw[1], a: 'right' }, { t: 'Aditivado / Overrun', w: cw[2], a: 'right' }, { t: 'Novo Total Consolidado', w: cw[3], a: 'right', b: true }],
      [['Valor do contrato (R$)', n2(t.valorOriginal), n2(t.valorAditado), n2(t.novoValor)], ['Horas / Alocação', nh(t.horasOriginais), nh(t.horasAdicionais), nh(t.novoTotalHoras)]]);
    grade([['Delivery Start Date', dBR(t.deliveryStart)], ['Delivery End Date', dBR(t.deliveryEnd)]]);
    ensure(70);
    d.font('Helvetica-Bold').fontSize(7.5).fillColor(COR.rotulo).text('JUSTIFICATIVA DO ADITIVO / DESCRIÇÃO DO ESCOPO ADICIONAL', L, y); y += 11;
    const esc = txt(t.escopo, 'Ampliação de escopo / overrun conforme comprovante anexado ao chamado.');
    const hEsc = Math.max(40, d.font('Helvetica').fontSize(9).heightOfString(esc, { width: W - 14 }) + 14);
    d.rect(L, y, W, hEsc).lineWidth(0.5).stroke(COR.borda);
    d.fillColor(COR.grafite).text(esc, L + 7, y + 7, { width: W - 14 });
    y += hEsc + 14;

    const parc = Array.isArray(t.parcelas) ? t.parcelas : [];
    // Título acompanha a tabela: não deixa o cabeçalho da seção isolado no pé da página.
    const hParc = 20 + 18 + 17 * (parc.length + 1);
    if (parc.length && hParc <= BOT() - 40) ensure(hParc);
    titulo('4. Cronograma de Parcelas Atualizado');
    if (parc.length) {
      const tot = parc.reduce((a, p) => a + (Number(p.valorBruto) || 0), 0);
      const linhas = parc.map((p, i) => [String(p.numero || i + 1), dBR(p.emissao), dBR(p.vencimento), p.aditivo ? 'Aditivo' : (p.jaFaturada ? 'Faturada' : 'A faturar'), n2(p.valorBruto)]);
      linhas.push(['Total', '', '', '', n2(tot)]);
      tabela([{ t: 'Parcela', w: W * 0.12 }, { t: 'Emissão', w: W * 0.2 }, { t: 'Vencimento', w: W * 0.2 }, { t: 'Situação', w: W * 0.22 }, { t: 'Valor Bruto (R$)', w: W * 0.26, a: 'right' }], linhas, linhas.length - 1);
    } else {
      ensure(18); d.font('Helvetica-Oblique').fontSize(8.5).fillColor(COR.rotulo).text('Sem parcelas programadas: o valor aditivado será faturado conforme nova programação do chamado de Faturamento (06).', L, y, { width: W }); y += 20;
    }

    ensure(130);
    titulo('5. Formalização e Assinaturas');
    d.font('Helvetica').fontSize(8.5).fillColor(COR.grafite).text('As partes reconhecem o escopo adicional e os valores descritos acima, que passam a integrar o contrato original. As demais cláusulas permanecem inalteradas.', L, y, { width: W });
    y = d.y + 40;
    const aw = (W - 40) / 3;
    [['Sócio Responsável PwC', t.socio], ['Gerente do Engajamento', t.gerente], ['Representante do Cliente', cl.contato ? String(cl.contato).split(' <')[0] + '\n' + txt(cl.razaoSocial) : cl.razaoSocial]].forEach(([k, v], i) => {
      const ax = L + i * (aw + 20);
      d.moveTo(ax, y).lineTo(ax + aw, y).lineWidth(0.8).stroke(COR.grafite);
      d.font('Helvetica-Bold').fontSize(8.5).fillColor(COR.grafite).text(k, ax, y + 5, { width: aw, align: 'center' });
      d.font('Helvetica').fontSize(7.8).fillColor(COR.rotulo).text(txt(v), ax, y + 17, { width: aw, align: 'center' });
      d.text('Data: ____/____/______', ax, y + 40, { width: aw, align: 'center', lineBreak: false });
    });

    const range = d.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      d.switchToPage(i);
      const fy = d.page.height - 46; d.page.margins.bottom = 0;
      d.rect(L, fy, W, 1.5).fill(COR.laranja);
      d.font('Helvetica').fontSize(7.5).fillColor(COR.rotulo).text('Documento confidencial gerado pela Central de Solicitações 0800 - PMO • PwC Brasil', L, fy + 7, { width: W - 80, lineBreak: false });
      d.text(`Página ${i - range.start + 1} de ${range.count}`, L + W - 80, fy + 7, { width: 80, align: 'right', lineBreak: false });
    }
    d.end();
  });
}
