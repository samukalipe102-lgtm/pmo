// PDF executivo da Engagement Pricing Tool (padrão visual PwC).
// Desenhado com pdfkit (mesma biblioteca dos demais PDFs; roda offline dentro do .exe).
// Aceita o modelo novo (peps[], rateio, parcelas com "liquido") e o legado (horas_json, pep1_*).
import PDFDocument from 'pdfkit';
import { CATEGORIAS_PRICING } from '../redistribuicao.js';

const COR = { laranja: '#D04A02', laranjaSuave: '#F7941D', grafite: '#2D2D2D', card: '#F7F7F7', borda: '#E0E0E0', zebra: '#FAFAFA', total: '#EAEAEA', rotulo: '#666666', verde: '#1E7E34', cinza: '#7D7D7D', ambar: '#B7791F' };
const IMPOSTO = 0.1425;
const M = 36;                     // margem
const num = (v) => { if (typeof v === 'number') return isFinite(v) ? v : 0; const s = String(v == null ? '' : v).replace(/[^\d,.-]/g, ''); if (!s) return 0; return parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0; };
const n2 = (v) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl = (v) => 'R$ ' + n2(v);
const txt = (v) => (v == null || String(v).trim() === '' ? '—' : String(v));
const dBR = (s) => { const v = String(s || ''); const m = v.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : (v || '—'); };

// Números consolidados (recalcula a partir dos dados salvos quando necessário).
function consolidar(s) {
  const horasCat = {};
  (Array.isArray(s.horas_json) ? s.horas_json : []).forEach(h => { horasCat[h.categoria] = (horasCat[h.categoria] || 0) + num(h.horas); });
  if (!Object.keys(horasCat).length && Array.isArray(s.peps)) s.peps.forEach(p => Object.entries(p.horas || {}).forEach(([c, h]) => { horasCat[c] = (horasCat[c] || 0) + num(h); }));
  const linhas = CATEGORIAS_PRICING.map(c => { const h = horasCat[c.categoria] || 0; return { categoria: c.categoria, horas: h, custo: c.custo, venda: c.venda, custoCem: h * c.custo, preco: h * c.venda }; });
  const totH = linhas.reduce((a, l) => a + l.horas, 0), totCusto = linhas.reduce((a, l) => a + l.custoCem, 0), totPreco = linhas.reduce((a, l) => a + l.preco, 0);
  const vp = num(s.valorProposta);
  let bruto, liquido;
  if (s.honorarioLiquido != null) { bruto = num(s.honorarioBruto); liquido = num(s.honorarioLiquido); }
  else if (vp > 0) { const incl = s.modContratacaoImpostos === 'Sim'; bruto = incl ? vp : vp / (1 - IMPOSTO); liquido = incl ? vp * (1 - IMPOSTO) : vp; }
  else { bruto = num(s.honorarioBruto) || totPreco; liquido = bruto * (1 - IMPOSTO); }
  const desp = s.despesasViagem != null ? num(s.despesasViagem) : (Array.isArray(s.peps) ? s.peps.reduce((a, p) => a + num(p.despesasViagem), 0) : 0);
  const em = liquido - totCusto - desp;
  return { linhas, totH, totCusto, totPreco, vp, bruto, liquido, imposto: bruto - liquido, desp, em,
    emPct: liquido > 0 ? em / liquido * 100 : 0, taxaLiq: totH > 0 ? liquido / totH : 0, taxaMedia: totH > 0 ? bruto / totH : 0 };
}

export function gerarPricingPdf(data, { status = 'EM REVISÃO', protocolo, id, criadoEm } = {}) {
  return new Promise((resolve, reject) => {
    const d = new PDFDocument({ size: 'A4', margins: { top: M, left: M, right: M, bottom: 54 }, bufferPages: true,
      info: { Title: 'Engagement Pricing Tool', Author: 'Central de Solicitações 0800 - PMO' } });
    const chunks = [];
    d.on('data', c => chunks.push(c));
    d.on('end', () => resolve(Buffer.concat(chunks)));
    d.on('error', reject);
    const W = d.page.width - 2 * M;
    const BOTTOM = () => d.page.height - 60;
    const s = data || {};
    const c = consolidar(s);
    let y = M;
    const ensure = (h) => { if (y + h > BOTTOM()) { d.addPage(); y = M; } };
    // Reduz a fonte (até 6pt) para o texto caber na largura antes de recorrer às reticências.
    const caber = (t, w, size) => { let z = size; while (z > 6 && d.fontSize(z).widthOfString(String(t)) > w) z -= 0.25; return z; };
    const cell = (t, x, yy, w, o = {}) => {
      d.font(o.bold ? 'Helvetica-Bold' : 'Helvetica');
      const z = caber(t, w - 8, o.size || 8);
      d.fontSize(z).fillColor(o.color || COR.grafite)
        .text(String(t), x + 4, yy + (o.pad != null ? o.pad : 4), { width: w - 8, align: o.align || 'left', lineBreak: false, height: (o.size || 8) + 2, ellipsis: true });
    };
    const tituloSecao = (t) => {
      ensure(26);
      d.rect(M, y, 3, 13).fill(COR.laranja);
      d.font('Helvetica-Bold').fontSize(10.5).fillColor(COR.grafite).text(t, M + 9, y + 1.5, { lineBreak: false });
      y += 20;
    };

    // ================= Cabeçalho executivo =================
    // Marca "pwc": blocos laranja + logotipo grafite
    d.rect(M + 30, y, 9, 9).fill('#FFB600');
    d.rect(M + 40, y + 3, 13, 7).fill(COR.laranjaSuave);
    d.rect(M + 34, y + 8, 16, 5).fill(COR.laranja);
    d.font('Helvetica-Bold').fontSize(24).fillColor('#000000').text('pwc', M, y + 12, { lineBreak: false });
    d.rect(M + 62, y + 4, 1, 38).fill(COR.borda);
    d.font('Helvetica-Bold').fontSize(17).fillColor(COR.grafite).text('Engagement Pricing Tool', M + 72, y + 6, { lineBreak: false });
    d.font('Helvetica-Oblique').fontSize(9.5).fillColor(COR.rotulo).text('Resumo Executivo de Precificação', M + 72, y + 28, { lineBreak: false });
    // Caixa de identificação
    const bw = 170, bx = M + W - bw, by = y;
    d.rect(bx, by, bw, 60).fillAndStroke(COR.card, COR.borda);
    const m = String(criadoEm || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
    const idPricing = id ? (m ? m[3] + m[2] : new Date().toISOString().slice(0, 7).replace('-', '')) + String(id).padStart(4, '0') : '—';
    const idLinha = (k, v, yy) => {
      d.font('Helvetica').fontSize(7).fillColor(COR.rotulo).text(k.toUpperCase(), bx + 8, yy, { lineBreak: false });
      d.font('Helvetica-Bold').fontSize(8.5).fillColor(COR.grafite).text(v, bx + 82, yy - 1, { width: bw - 90, lineBreak: false, ellipsis: true, height: 10 });
    };
    idLinha('ID Pricing', idPricing, by + 8);
    idLinha('Chamado BS Fin.', txt(protocolo || s.chamadoBsFinancas), by + 21);
    idLinha('Data de Emissão', new Date().toLocaleDateString('pt-BR'), by + 34);
    const st = String(status || '').toUpperCase();
    const rotuloSt = /APROV/.test(st) ? 'APROVADA' : /REVIS/.test(st) ? 'EM REVISÃO' : 'DRAFT';
    const corSt = rotuloSt === 'APROVADA' ? COR.verde : rotuloSt === 'EM REVISÃO' ? COR.ambar : COR.cinza;
    d.font('Helvetica-Bold').fontSize(8);
    const sw = d.widthOfString(rotuloSt) + 16;
    d.roundedRect(bx + 8, by + 45, sw, 11, 5.5).fill(corSt);
    d.fillColor('#FFFFFF').text(rotuloSt, bx + 16, by + 47.5, { lineBreak: false });
    y += 66;
    // Nome do projeto e cliente em destaque
    const nome = s.nomeProjetoPrincipal || s.oppName || '';
    const cli = [s.bpCliente, s.clientePwcBrasil || s.clientePwc].filter(Boolean).join(' - ');
    d.font('Helvetica-Bold').fontSize(11).fillColor(COR.laranja).text(nome || 'Projeto sem nome', M, y, { width: W, lineBreak: false, ellipsis: true, height: 13 });
    d.font('Helvetica').fontSize(9).fillColor(COR.rotulo).text(cli || '', M, y + 14, { width: W, lineBreak: false, ellipsis: true, height: 11 });
    y += 30;
    d.rect(M, y, W, 1.5).fill(COR.laranja);
    y += 10;

    // ================= KPIs =================
    const kpis = [
      ['Valor da Proposta (R$)', brl(c.vp), s.modContratacaoImpostos === 'Sim' ? 'Impostos incluídos' : 'Sem impostos'],
      ['Honorário Bruto (R$)', brl(c.bruto), 'Líquido ' + brl(c.liquido)],
      ['Total de Horas & Taxa Média', n2(c.totH).replace(/,00$/, '') + ' h', 'Taxa média líquida ' + brl(c.taxaLiq) + '/h'],
      ['Margem de Engajamento (EM %)', n2(c.emPct) + '%', 'EM ' + brl(c.em)]
    ];
    const kw = (W - 3 * 8) / 4;
    kpis.forEach(([l, v, sub], i) => {
      const x = M + i * (kw + 8);
      d.rect(x, y, kw, 54).fill(COR.card);
      d.rect(x, y, kw, 3).fill(COR.laranja);
      d.font('Helvetica-Bold'); d.fontSize(caber(l.toUpperCase(), kw - 16, 6.8)).fillColor(COR.rotulo).text(l.toUpperCase(), x + 8, y + 10, { width: kw - 16, lineBreak: false, ellipsis: true, height: 9 });
      d.font('Helvetica-Bold').fontSize(13).fillColor(COR.grafite).text(v, x + 8, y + 22, { width: kw - 16, lineBreak: false, ellipsis: true, height: 15 });
      d.font('Helvetica').fontSize(7.2).fillColor(COR.rotulo).text(sub, x + 8, y + 40, { width: kw - 16, lineBreak: false, ellipsis: true, height: 9 });
    });
    y += 66;

    // ================= 1 e 2 lado a lado =================
    const tabelaKV = (x, w, titulo, pares, y0) => {
      d.rect(x, y0, w, 17).fill(COR.grafite);
      d.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF').text(titulo, x + 6, y0 + 5, { lineBreak: false });
      let yy = y0 + 17;
      pares.forEach(([k, v], i) => {
        if (i % 2) d.rect(x, yy, w, 15).fill(COR.zebra);
        d.rect(x, yy, w, 15).lineWidth(0.5).stroke(COR.borda);
        cell(k, x, yy, w * 0.36, { color: COR.rotulo, size: 7.5, pad: 4 });
        cell(txt(v), x + w * 0.36, yy, w * 0.64, { bold: true, size: 7.8, pad: 4 });
        yy += 15;
      });
      return yy;
    };
    const pwc = [
      ['Empresa Contratada', s.empresaContratada], ['Escritório', s.escritorioContratado],
      ['LoS / Sub-LoS', [s.los, s.subLos].filter(Boolean).join(' / ')], ['Business Unit', s.businessUnit],
      ['Local de prestação', s.localPrestacao], ['Moeda de faturamento', s.moedaFaturamento || s.moeda || 'BRL'],
      ['Charge Code', s.chargeCode]
    ];
    const cliente = [
      ['Cliente PwC Brasil (BP)', cli], ['CNPJ', s.cnpj], ['Grupo Econômico', [s.numeroGrupoEconomico, s.grupoEconomico].filter(Boolean).join(' - ')],
      ['Município Pagador', s.municipioClientePagador || s.municipioPagador], ['Indústria', [s.codigoIndustria, s.descIndustria].filter(Boolean).join(' - ')],
      ['Contato', [s.contatoNome, s.contatoEmail].filter(Boolean).join(' • ')], ['Contas a Pagar', [s.emailContasPagar, s.telContasPagar].filter(Boolean).join(' • ')]
    ];
    ensure(17 + 15 * 7 + 30);
    tituloSecao('1. Dados da PwC  •  2. Dados do Cliente');
    const cw = (W - 10) / 2;
    const y1 = tabelaKV(M, cw, '1. DADOS DA PWC', pwc, y);
    const y2 = tabelaKV(M + cw + 10, cw, '2. DADOS DO CLIENTE', cliente, y);
    y = Math.max(y1, y2) + 14;

    // ================= 3. Dados do Projeto (grade 3 colunas) =================
    tituloSecao('3. Dados do Projeto');
    const itens = [
      ['Opportunity ID', s.opportunityId], ['Perfil (PC/PI)', s.perfilProjeto || s.perfil], ['Recorrente', s.recorrente],
      ['Sócio do Projeto', s.socioProjeto], ['Gerente do Projeto', s.gerenteProjeto], ['Overrun', s.overrun],
      ['Vigência (Início / Fim)', (s.expectativaInicio || s.expectativaTermino) ? dBR(s.expectativaInicio) + '  a  ' + dBR(s.expectativaTermino) : ''],
      ['Impostos Incluídos', s.modContratacaoImpostos], ['Despesas Incluídas', s.despesasIncluidas],
      ['Sigiloso', s.sigiloso], ['Código Projeto FY Atual', s.codProjFyAtual], ['Duração', s.duracaoTotal]
    ];
    const gw = W / 3;
    for (let i = 0; i < itens.length; i += 3) {
      ensure(30);
      d.rect(M, y + 27, W, 0.5).fill(COR.borda);
      itens.slice(i, i + 3).forEach(([k, v], j) => {
        const x = M + j * gw;
        d.font('Helvetica-Bold').fontSize(7).fillColor(COR.rotulo).text(k.toUpperCase(), x + 2, y + 2, { width: gw - 10, lineBreak: false, ellipsis: true, height: 9 });
        d.font('Helvetica-Bold').fontSize(9.5).fillColor(COR.grafite).text(txt(v), x + 2, y + 12, { width: gw - 10, lineBreak: false, ellipsis: true, height: 12 });
      });
      y += 31;
    }
    y += 8;

    // ================= Tabela genérica com cabeçalho laranja =================
    const tabela = (cols, linhas, opts = {}) => {
      const rh = opts.rh || 14, hh = 17;
      const head = () => {
        let x = M; d.rect(M, y, W, hh).fill(opts.headColor || COR.laranjaSuave);
        cols.forEach(col => { cell(col.t, x, y, col.w, { bold: true, color: '#FFFFFF', size: 7.6, align: col.a || 'left', pad: 5 }); x += col.w; });
        y += hh;
      };
      ensure(hh + rh * Math.min(linhas.length, 3));
      head();
      linhas.forEach((ln, i) => {
        if (y + rh > BOTTOM()) { d.addPage(); y = M; head(); }
        const tot = opts.totalIndex === i;
        if (tot) d.rect(M, y, W, rh).fill(COR.total); else if (i % 2) d.rect(M, y, W, rh).fill(COR.zebra);
        d.rect(M, y, W, rh).lineWidth(0.5).stroke(COR.borda);
        let x = M;
        cols.forEach((col, j) => { cell(ln[j], x, y, col.w, { bold: tot || (j === 0 && opts.boldFirst), size: 7.8, align: col.a || 'left', pad: 3.5 }); x += col.w; });
        y += rh;
      });
      y += 10;
    };

    // ================= 4. Distribuição de Horas + Rateio =================
    tituloSecao('4. Distribuição de Horas por Categoria & Rateio da Receita');
    const colsH = [{ t: 'Categoria do profissional', w: 150 }, { t: 'Horas', w: 55, a: 'right' }, { t: 'Taxa de custo', w: 70, a: 'right' }, { t: 'Taxa de venda', w: 70, a: 'right' }, { t: 'Custo CEM (R$)', w: 85, a: 'right' }, { t: 'Preço Sugerido', w: W - 430, a: 'right' }];
    const linhasH = c.linhas.map(l => [l.categoria, n2(l.horas).replace(/,00$/, ''), n2(l.custo), n2(l.venda), l.horas > 0 ? n2(l.custoCem) : '-', l.horas > 0 ? n2(l.preco) : '-']);
    linhasH.push(['Total', n2(c.totH).replace(/,00$/, ''), '-', '-', n2(c.totCusto), n2(c.totPreco)]);
    tabela(colsH, linhasH, { totalIndex: linhasH.length - 1, boldFirst: false });

    const rateios = [];
    (Array.isArray(s.peps) ? s.peps : []).forEach((p, i) => (p.rateio || []).forEach(rt => rateios.push([
      p.nomePep || 'PEP ' + (i + 1), txt(rt.socio), n2(rt.pctSocio) + '%', txt(rt.gerente), n2(rt.pctGerente) + '%',
      rt.secondOwner ? rt.secondOwner : 'Não se aplica', rt.secondOwner ? n2(rt.pctSecond) + '%' : '-'])));
    if (!rateios.length && (s.socioProjeto || s.gerenteProjeto)) rateios.push(['PEP 1', txt(s.socioProjeto), '100,00%', txt(s.gerenteProjeto), '100,00%', 'Não se aplica', '-']);
    if (rateios.length) {
      ensure(50);
      d.font('Helvetica-Bold').fontSize(8.5).fillColor(COR.grafite).text('Rateio da Receita', M, y, { lineBreak: false }); y += 12;
      tabela([{ t: 'Elemento PEP', w: 110 }, { t: 'Sócio PEP', w: 100 }, { t: '%', w: 45, a: 'right' }, { t: 'Gerente PEP', w: 100 }, { t: '%', w: 45, a: 'right' }, { t: 'Second Owner', w: W - 445 }, { t: '%', w: 45, a: 'right' }], rateios);
    }

    // ================= 5. Faturamento & Resumo =================
    tituloSecao('5. Faturamento & Resumo do Projeto');
    ensure(14);
    d.font('Helvetica').fontSize(8).fillColor(COR.rotulo).text(
      `Moeda: ${s.moedaFaturamento || s.moeda || 'BRL'}   •   Prazo de pagamento: ${s.prazoPagamentoDias != null ? s.prazoPagamentoDias + ' dias' : (s.prazoPagamento || '—')}   •   Periodicidade: ${s.periodicidadeDias ? s.periodicidadeDias + ' dias' : '—'}   •   Parcelas: ${(s.parcelas || []).length}`,
      M, y, { width: W, lineBreak: false });
    y += 14;
    const parc = Array.isArray(s.parcelas) ? s.parcelas : [];
    if (parc.length) {
      const tb = c.bruto || parc.reduce((a, p) => a + num(p.valorBruto), 0);
      const linhasP = parc.map((p, i) => [String(p.numero || i + 1), dBR(p.emissao), dBR(p.vencimento), n2(p.liquido != null ? p.liquido : p.acca), n2(p.valorBruto),
        n2(p.pct != null ? p.pct : (tb ? num(p.valorBruto) / tb * 100 : 0)) + '%']);
      linhasP.push(['Total', '', '', n2(parc.reduce((a, p) => a + num(p.liquido != null ? p.liquido : p.acca), 0)), n2(parc.reduce((a, p) => a + num(p.valorBruto), 0)),
        n2(parc.reduce((a, p) => a + num(p.pct != null ? p.pct : 0), 0) || 100) + '%']);
      tabela([{ t: 'Parcela', w: 55 }, { t: 'Emissão', w: 85 }, { t: 'Vencimento', w: 85 }, { t: 'Vlr Líquido ACCA', w: 110, a: 'right' }, { t: 'Valor Bruto', w: 110, a: 'right' }, { t: '% Fat.', w: W - 445, a: 'right' }], linhasP, { totalIndex: linhasP.length - 1 });
    } else {
      ensure(16);
      d.font('Helvetica-Oblique').fontSize(8).fillColor(COR.rotulo).text('Nenhuma parcela de faturamento gerada nesta Pricing Tool.', M, y, { lineBreak: false }); y += 16;
    }
    // Resumo do Projeto
    const res = [['Honorário Bruto', brl(c.bruto)], ['(-) Imposto', brl(c.imposto)], ['Honorário Líquido', brl(c.liquido)],
      ['(-) EM Cost', brl(c.totCusto)], ['(-) Despesas de Viagens', brl(c.desp)], ['(=) Margem de Engajamento', brl(c.em) + '  (' + n2(c.emPct) + '%)']];
    ensure(17 + 15 * res.length + 6);
    const rw = 300;
    d.rect(M, y, rw, 17).fill(COR.grafite);
    d.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF').text('RESUMO DO PROJETO', M + 6, y + 5, { lineBreak: false });
    y += 17;
    res.forEach(([k, v], i) => {
      const destaque = i === 2 || i === res.length - 1;
      if (destaque) d.rect(M, y, rw, 15).fill(COR.total); else if (i % 2) d.rect(M, y, rw, 15).fill(COR.zebra);
      d.rect(M, y, rw, 15).lineWidth(0.5).stroke(COR.borda);
      cell(k, M, y, 170, { bold: destaque, size: 8 });
      cell(v, M + 170, y, rw - 170, { bold: true, size: 8, align: 'right' });
      y += 15;
    });
    // Metas de margem ao lado do resumo
    const mx = M + rw + 14, mw = W - rw - 14;
    const metas = [['% Margem Ambition', s.margemAmbition], ['% Margem Aceitável', s.margemAceitavel], ['% Margem Breakeven', s.margemBreakeven]].filter(x => x[1] != null);
    if (metas.length) {
      let my = y - 15 * res.length - 17;
      d.rect(mx, my, mw, 17).fill(COR.laranjaSuave);
      d.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF').text('METAS DE MARGEM', mx + 6, my + 5, { lineBreak: false });
      my += 17;
      metas.forEach(([k, v]) => {
        const ok = c.emPct >= num(v);
        d.rect(mx, my, mw, 15).lineWidth(0.5).stroke(COR.borda);
        cell(k + ': ' + n2(v) + '%', mx, my, mw * 0.62, { size: 8 });
        cell(ok ? 'Atingida' : 'Abaixo', mx + mw * 0.62, my, mw * 0.38, { bold: true, size: 8, align: 'right', color: ok ? COR.verde : '#C0392B' });
        my += 15;
      });
    }

    // ================= Rodapé institucional (todas as páginas) =================
    const range = d.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      d.switchToPage(i);
      const fy = d.page.height - 42;
      d.page.margins.bottom = 0;
      d.rect(M, fy, W, 1.5).fill(COR.laranja);
      d.font('Helvetica').fontSize(7.5).fillColor(COR.rotulo)
        .text('Documento confidencial gerado pela Central de Solicitações 0800 - PMO • PwC Brasil', M, fy + 7, { width: W - 80, lineBreak: false });
      d.text(`Página ${i - range.start + 1} de ${range.count}`, M + W - 80, fy + 7, { width: 80, align: 'right', lineBreak: false });
    }
    d.end();
  });
}
