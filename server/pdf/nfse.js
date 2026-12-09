// NFS-e no layout do modelo oficial (Prefeitura de São Paulo e demais municípios dos escritórios):
// cabeçalho com o BRASÃO OFICIAL do município do prestador, quadros Prestador / Tomador,
// Discriminação, Valor Total, retenções federais e ISS. 1 página A4.
import PDFDocument from 'pdfkit';
import { cabecalhoMunicipio } from '../brasoes.js';

const brl = (v) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const up = (v) => String(v == null ? '' : v).toUpperCase();
const COR = { borda: '#3C3C3C', faixa: '#EEF0F2', rotulo: '#555555', texto: '#111111' };

// Retenções na fonte (modelo oficial) e ISS (alíquota padrão 5%, sobrescrevível por dados.aliquotaIss).
export const RETENCOES = { irrf: 0.015, pis: 0.0065, cofins: 0.03, csll: 0.01, inss: 0 };

function codigoVerificacao(d) {
  let h = 0; const s = `${d.numero}|${d.dataHora}|${(d.prestador || {}).cnpj}|${d.valorServicos}`;
  for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; }
  const AL = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let out = ''; let x = Math.abs(h);
  for (let i = 0; i < 8; i++) { out += AL[x % AL.length]; x = Math.floor(x / AL.length) + (i + 7) * 131; }
  return out.slice(0, 4) + '-' + out.slice(4);
}

// dados: { numero, dataHora, prestador:{razaoSocial|nome, cnpj, im, ie, endereco, cep, cidade, uf, municipio},
//          tomador:{nome, cnpj, im, email, endereco, municipio}, valorServicos, projeto, pep, protocolo,
//          parcela, vencimento, formaPagamento, discriminacao, codigoServico, aliquotaIss, verificacao,
//          cancelada:{protocolo, dataHora, aprovador} | null }
export async function gerarNfsePdf(dados) {
  const prest = dados.prestador || {};
  const cidade = prest.cidade || String(prest.municipio || 'São Paulo - SP').split(' - ')[0];
  const cab = await cabecalhoMunicipio(cidade, prest.uf);
  return new Promise((resolve, reject) => {
    const d = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `NFS-e ${dados.numero}`, Author: 'Central BS Finanças' } });
    const chunks = [];
    d.on('data', c => chunks.push(c)); d.on('end', () => resolve(Buffer.concat(chunks))); d.on('error', reject);
    const L = 40, W = d.page.width - 80;
    d.lineWidth(0.9).strokeColor(COR.borda);

    // ---------- Cabeçalho ----------
    const hh = 92, c1 = 92, c3 = 135;
    d.rect(L, 40, W, hh).stroke();
    d.moveTo(L + c1, 40).lineTo(L + c1, 40 + hh).stroke();
    d.moveTo(L + W - c3, 40).lineTo(L + W - c3, 40 + hh).stroke();
    if (cab.imagem) {
      try { d.image(cab.imagem, L + 6, 47, { fit: [c1 - 12, 52], align: 'center', valign: 'center' }); } catch (_) {}
    }
    d.font('Helvetica-Bold').fontSize(6.6).fillColor(COR.texto);
    d.text(cab.logo[0], L + 2, 102, { width: c1 - 4, align: 'center', lineBreak: false });
    d.fontSize(7.6).text(cab.logo[1], L + 2, 110, { width: c1 - 4, align: 'center', lineBreak: false, ellipsis: true, height: 10 });
    const mx = L + c1 + 8, mw = W - c1 - c3 - 16;
    d.font('Helvetica-Bold').fontSize(11.5).fillColor(COR.texto).text(cab.prefeitura, mx, 48, { width: mw });
    const yS = d.y + 3;
    d.font('Helvetica').fontSize(8).fillColor('#333').text(cab.secretaria, mx, yS, { width: mw });
    d.font('Helvetica-Bold').fontSize(10).fillColor(COR.texto).text('NOTA FISCAL DE SERVIÇOS ELETRÔNICA - NFS-e', mx, d.y + 4, { width: mw });
    const rx = L + W - c3, rh = hh / 3;
    const verif = dados.verificacao && dados.verificacao !== 'OK' ? dados.verificacao : codigoVerificacao(dados);
    [['Número da Nota', String(dados.numero || '').padStart(8, '0'), 11], ['Data e Hora de Emissão', String(dados.dataHora || '').replace(',', ''), 8.5], ['Código de Verificação', verif, 9]].forEach(([k, v, z], i) => {
      const y = 40 + i * rh;
      if (i) d.moveTo(rx, y).lineTo(L + W, y).stroke();
      d.font('Helvetica-Bold').fontSize(7.5).fillColor(COR.rotulo).text(k, rx + 6, y + 5, { width: c3 - 12, lineBreak: false });
      d.font('Helvetica-Bold').fontSize(z).fillColor(COR.texto).text(v, rx + 6, y + 16, { width: c3 - 12, lineBreak: false, ellipsis: true, height: 13 });
    });
    let y = 40 + hh + 14;

    // ---------- helpers de quadro ----------
    const faixa = (t) => {
      d.rect(L, y, W, 18).fillAndStroke(COR.faixa, COR.borda);
      d.font('Helvetica-Bold').fontSize(8.5).fillColor(COR.texto).text(t, L, y + 5.5, { width: W, align: 'center', lineBreak: false });
      y += 18;
    };
    // linha de células [{k, v, w(fração), bold}]
    const linha = (cells, h = 30) => {
      let x = L;
      cells.forEach(c => {
        const w = W * c.w;
        d.rect(x, y, w, h).stroke();
        d.font('Helvetica-Bold').fontSize(7.5).fillColor(COR.rotulo).text(c.k, x + 5, y + 4, { width: w - 10, lineBreak: false });
        d.font(c.bold === false ? 'Helvetica' : 'Helvetica-Bold').fontSize(8.3).fillColor(COR.texto)
          .text(c.v == null || c.v === '' ? '—' : String(c.v), x + 5, y + 14, { width: w - 10, height: h - 15, ellipsis: true });
        x += w;
      });
      y += h;
    };

    // ---------- Prestador ----------
    faixa('PRESTADOR DE SERVIÇOS');
    linha([{ k: 'CPF / CNPJ', v: prest.cnpj, w: 0.415 }, { k: 'Inscrição Municipal', v: prest.im, w: 0.25 }, { k: 'Inscrição Estadual', v: prest.ie || 'ISENTO', w: 0.335, bold: false }]);
    linha([{ k: 'Nome / Razão Social', v: up(prest.razaoSocial || String(prest.nome || '').replace(/^\d{4}\s*-\s*/, '')), w: 1 }]);
    linha([{ k: 'Endereço', v: up([prest.endereco, prest.cep ? 'CEP: ' + prest.cep : ''].filter(Boolean).join(' - ')), w: 0.665, bold: false },
      { k: 'Município / UF', v: up(prest.municipio || [prest.cidade, prest.uf].filter(Boolean).join(' - ')), w: 0.335 }], 38);
    y += 12;

    // ---------- Tomador ----------
    const tom = dados.tomador || {};
    faixa('TOMADOR DE SERVIÇOS');
    linha([{ k: 'Nome / Razão Social', v: up(tom.nome), w: 1 }]);
    linha([{ k: 'CPF / CNPJ', v: tom.cnpj, w: 0.4 }, { k: 'Inscrição Municipal', v: tom.im, w: 0.25, bold: false }, { k: 'E-mail', v: tom.email, w: 0.35, bold: false }]);
    linha([{ k: 'Endereço', v: up(tom.endereco), w: 0.665, bold: false }, { k: 'Município / UF', v: up(tom.municipio), w: 0.335 }]);
    y += 12;

    // ---------- Discriminação ----------
    faixa('DISCRIMINAÇÃO DOS SERVIÇOS');
    const base = Number(dados.valorServicos) || 0;
    const t = { inss: base * RETENCOES.inss, irrf: base * RETENCOES.irrf, csll: base * RETENCOES.csll, cofins: base * RETENCOES.cofins, pis: base * RETENCOES.pis };
    const aliq = dados.aliquotaIss != null ? Number(dados.aliquotaIss) : 0.05;
    const iss = base * aliq;
    const liquido = base - t.inss - t.irrf - t.csll - t.cofins - t.pis;
    const y0 = y;
    // Vencimento: o informado ou a data de emissão + 30 dias.
    let venc = dados.vencimento && dados.vencimento !== '-' ? dados.vencimento : '';
    if (!venc) { const m = String(dados.dataHora || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); if (m) { const dt = new Date(+m[3], +m[2] - 1, +m[1] + 30); venc = dt.toLocaleDateString('pt-BR'); } }
    venc = venc || '—';
    // Linha com trechos em negrito/normal, posicionados lado a lado (sem quebra).
    const rico = (partes, yy) => {
      let x = L + 6;
      partes.forEach(([b, t]) => {
        d.font(b ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor(COR.texto);
        d.text(t, x, yy, { lineBreak: false });
        x += d.widthOfString(t);
      });
      d.y = yy + 11;
    };
    rico([[true, 'Referência Projeto / PEP: '], [false, `${dados.pep || dados.projeto || '—'} • `], [true, 'Chamado BS Finanças: '], [false, dados.protocolo ? '#' + dados.protocolo : '—']], y + 6);
    rico([[true, 'Parcela: '], [false, `${dados.parcela || '01/01'} • `], [true, 'Vencimento: '], [false, `${venc} • `], [true, 'Forma de Pagamento: '], [false, dados.formaPagamento || 'Transferência Bancária / Boleto']], d.y + 3);
    if (dados.po) rico([[true, 'Pedido de Compra (PO): '], [false, String(dados.po)]], d.y + 3);
    d.font('Helvetica').fontSize(8.5).fillColor(COR.texto)
      .text(dados.discriminacao || 'Prestação de serviços técnicos especializados de consultoria e auditoria conforme proposta comercial aprovada e escopo contratual.', L + 6, d.y + 10, { width: W - 12 })
      .text('Retenções na fonte conforme legislação vigente (IRRF 1,50% • PIS 0,65% • COFINS 3,00% • CSLL 1,00%).', L + 6, d.y + 1, { width: W - 12 });
    y = d.y + 7;
    d.rect(L, y0, W, y - y0).stroke();
    d.rect(L, y, W, 20).fillAndStroke(COR.faixa, COR.borda);
    d.font('Helvetica-Bold').fontSize(10).fillColor(COR.texto).text(`VALOR TOTAL DA NOTA = R$ ${brl(base)}`, L, y + 5.5, { width: W, align: 'center', lineBreak: false });
    y += 32;

    // ---------- Tributos ----------
    const cols = [0.205, 0.21, 0.13, 0.175, 0.28];
    const grade = (heads, vals, opts = {}) => {
      let x = L;
      heads.forEach((h, i) => {
        const w = W * cols[i];
        d.rect(x, y, w, opts.h || 34).stroke();
        if (opts.split) {
          d.font('Helvetica-Bold').fontSize(8).fillColor(COR.rotulo).text(h, x + 4, y + 4, { width: w - 8, align: 'right', lineBreak: false });
          d.font('Helvetica-Bold').fontSize(8.6).fillColor(COR.texto).text(vals[i], x + 4, y + 18, { width: w - 8, align: 'right', lineBreak: false });
        } else {
          d.font('Helvetica-Bold').fontSize(8.5).fillColor(COR.texto).text(h, x, y + 5, { width: w, align: 'center', lineBreak: false });
        }
        x += w;
      });
      y += opts.h || 34;
    };
    grade(['INSS (R$)', 'IRRF (R$)', 'CSLL (R$)', 'COFINS (R$)', 'PIS/PASEP (R$)'], [], { h: 18 });
    let x = L;
    [t.inss, t.irrf, t.csll, t.cofins, t.pis].forEach((v, i) => {
      const w = W * cols[i];
      d.rect(x, y, w, 18).stroke();
      d.font('Helvetica').fontSize(8.6).fillColor(COR.texto).text(brl(v), x + 4, y + 5, { width: w - 8, align: 'right', lineBreak: false });
      x += w;
    });
    y += 18;
    const cod = dados.codigoServico || '17.01 - Assessoria ou consultoria de qualquer natureza, não contida em outros itens desta lista';
    d.rect(L, y, W, 30).stroke();
    d.font('Helvetica-Bold').fontSize(7.8).fillColor(COR.rotulo).text('Código do Serviço (LC 116/2003)', L + 5, y + 4, { lineBreak: false });
    d.font('Helvetica-Bold').fontSize(8.3).fillColor(COR.texto).text(String(cod).replace(/^C[óo]digo LC 116\/2003:\s*/i, ''), L + 5, y + 15, { width: W - 10, lineBreak: false, ellipsis: true, height: 11 });
    y += 30;
    grade(['Valor Deduções (R$)', 'Base de Cálculo (R$)', 'Alíquota (%)', 'Valor do ISS (R$)', 'Valor Líquido (R$)'],
      [brl(0), brl(base), brl(aliq * 100) + '%', brl(iss), brl(liquido)], { split: true });

    // ---------- Carimbo de cancelamento ----------
    if (dados.cancelada) {
      d.save();
      d.rotate(-28, { origin: [d.page.width / 2, 430] });
      d.font('Helvetica-Bold').fontSize(30).fillColor('#D00000').opacity(0.45).text('NOTA FISCAL CANCELADA', 60, 410, { width: 480, align: 'center' });
      d.fontSize(10).text(`Protocolo #${dados.cancelada.protocolo} - ${dados.cancelada.dataHora} - Aprovado por ${dados.cancelada.aprovador}`, 60, 448, { width: 480, align: 'center' });
      d.restore(); d.opacity(1);
    }

    // ---------- Rodapé ----------
    const fy = d.page.height - 52;
    d.moveTo(L, fy).lineTo(L + W, fy).lineWidth(0.6).strokeColor('#9AA0A6').stroke();
    d.page.margins.bottom = 0;
    d.font('Helvetica').fontSize(7.8).fillColor('#555').text('Documento Auxiliar de Nota Fiscal de Serviços Eletrônica • Emissão via Central BS Finanças', L, fy + 8, { width: W - 70, lineBreak: false });
    d.text('Page 1 of 1', L + W - 70, fy + 8, { width: 70, align: 'right', lineBreak: false });
    d.end();
  });
}
