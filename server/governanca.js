// Regras de Governança PMO / Project Controlling (fonte única usada pelas rotas, conclusão e e-mails):
// Risk & Independence, estágio da oportunidade (Won/Approved x Pré-Projeto), PO por cliente,
// alçada de margem, WIP & Aging, trava de encerramento, prazo de cancelamento de NFS-e e CC-e.
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from './db.js';
import { carregarPeps, carregarDespesasFaturar } from './sap.js';
import { getOppPorUid } from './salesforce.js';
import { prestadorPara } from './empresas.js';
import { sincronizarLancamentos, lancamentosPorPep, textoHistorico, resolverPepWip } from './lancamentos.js';
import { completarComCliente, tomadorNfse } from './cliente-cadastro.js';
import { RETENCOES } from './pdf/nfse.js';
import { vincularClienteDoPep } from './pdf/identificacao.js';

export const STATUS_INDEPENDENCIA = ['Unrestricted', 'Restricted - Audit Client', 'SEC Restricted'];
export const TETO_PRE_PROJETO_HORAS = 40;
export const METAS_MARGEM = { ambition: 55, aceitavel: 52, breakeven: 44 };
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const brl = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const safe = (s) => { try { return JSON.parse(s || '{}'); } catch { return {}; } };
const erro = (msg) => Object.assign(new Error(msg), { status: 400 });
const baseDe = (c) => String(c || '').split(/-[BI]\./)[0];

// ---------------- Cliente / independência / PO ----------------
export function govCliente(nome) {
  const c = nome ? getDb().prepare('SELECT * FROM clientes WHERE lower(nome)=lower(?)').get(String(nome).trim()) : null;
  const independence = (c && c.independence_status) || 'Unrestricted';
  return { existe: !!c, id: c && c.id, nome: c ? c.nome : nome, independence, restrito: independence !== 'Unrestricted',
    exigePo: !!(c && c.exige_po), poPadrao: (c && c.numero_po_padrao) || '' };
}
export function salvarGovernanca(id, b) {
  const db = getDb();
  const c = db.prepare('SELECT id FROM clientes WHERE id=?').get(id);
  if (!c) throw Object.assign(new Error('Cliente não encontrado'), { status: 404 });
  if (b.independence && !STATUS_INDEPENDENCIA.includes(b.independence)) throw erro('Status de independência inválido.');
  const po = String(b.numeroPoPadrao || '').trim().slice(0, 40);
  db.prepare('UPDATE clientes SET independence_status=COALESCE(?, independence_status), exige_po=?, numero_po_padrao=? WHERE id=?')
    .run(b.independence || null, b.exigePo ? 1 : 0, po || null, id);
  db.prepare('UPDATE sf_accounts SET independence=(SELECT independence_status FROM clientes WHERE id=?) WHERE cliente_id=?').run(id, id);
  return db.prepare('SELECT id, nome, independence_status, exige_po, numero_po_padrao FROM clientes WHERE id=?').get(id);
}

// ---------------- Oportunidade (Salesforce) ----------------
export function oppStatus(uid) {
  const u = String(uid || '').trim();
  if (!u) return { informado: false, found: false, won: false };
  const o = getOppPorUid(u);
  if (!o) return { informado: true, found: false, won: false, uid: u };
  return { informado: true, found: true, uid: u, id: o.id, name: o.name, stage: o.stage, acceptance: o.acceptance_status,
    won: o.stage === 'Won' && o.acceptance_status === 'Approved' };
}

// ---------------- Pricing vinculada ----------------
export function pricingDoChamado(ch, f) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM pricing ORDER BY id DESC').all();
  const por = (fn) => rows.find(r => fn(safe(r.data), r));
  return por((d, r) => r.protocolo && String(r.protocolo) === String(ch.protocolo))
    || por((d) => d.chamadoBsFinancas && String(d.chamadoBsFinancas) === String(ch.protocolo))
    || (f && f.cliente ? por((d) => d.clientePwcBrasil && String(d.clientePwcBrasil).toLowerCase() === String(f.cliente).toLowerCase()) : null)
    || null;
}
const horasDaPricing = (d) => Array.isArray(d.peps) && d.peps.length
  ? d.peps.reduce((a, p) => a + Object.values(p.horas || {}).reduce((x, h) => x + (Number(h) || 0), 0), 0)
  : (Array.isArray(d.horas_json) ? d.horas_json.reduce((a, h) => a + (Number(h.horas) || 0), 0) : Number(d.totalHoras) || 0);

// Valida uma Pricing Tool antes do envio para aprovação. Devolve a lista de pendências (vazia = ok).
export function validarPricing(d) {
  const p = [];
  const cli = govCliente(d.clientePwcBrasil);
  if (cli.restrito && !(Array.isArray(d.riAnexos) && d.riAnexos.length))
    p.push(`Cliente com restrição de independência (${cli.independence}): anexe o e-mail de aprovação de Risk & Independence (R&I).`);
  const op = oppStatus(d.opportunityId);
  if (!op.won) {
    const motivo = !op.found ? 'não localizada no Salesforce' : `Stage ${op.stage} / Acceptance ${op.acceptance}`;
    if (d.aberturaPreProjeto !== 'Sim') p.push(`Oportunidade ${motivo}: o PEP Cobrável definitivo está bloqueado. Marque "Abertura de pré-projeto? = Sim" (código provisório).`);
    const h = horasDaPricing(d);
    if (h > TETO_PRE_PROJETO_HORAS) p.push(`Pré-Projeto: teto de ${TETO_PRE_PROJETO_HORAS} horas (informado: ${h}h).`);
    if (Array.isArray(d.parcelas) && d.parcelas.length) p.push('Pré-Projeto: faturamento bloqueado até a oportunidade ficar Won / Approved (remova as parcelas).');
  }
  const em = Number(d.margemEngajamentoPct);
  if (/^(Aditivo Contratual|Aceite Formal Cliente)$/.test(d.overrun || '')) {
    if (!(Array.isArray(d.overrunAnexos) && d.overrunAnexos.some(a => !a.gerado))) p.push(`Overrun por ${d.overrun}: anexe o comprovante assinado (proposta aditiva, SOW complementar ou e-mail de aceite formal do cliente) — o Termo gerado pelo sistema não substitui o comprovante.`);
    if (!(num(d.overrunValorOriginal) > 0)) p.push('Overrun: informe o Valor original do contrato para gerar o Termo de Aditivo.');
  }
  const semAnexo = !(Array.isArray(d.alcadaAnexos) && d.alcadaAnexos.length);
  if (isFinite(em) && d.margemEngajamentoPct != null && semAnexo) {
    const emTxt = em.toFixed(2).replace('.', ',');
    if (em < METAS_MARGEM.breakeven) p.push(`Alçada Excepcional (EM ${emTxt}% abaixo do Breakeven de ${METAS_MARGEM.breakeven}%): anexe a Aprovação do Sócio Líder de LoS & Comitê de Risco/Pricing.`);
    else if (em < METAS_MARGEM.aceitavel) p.push(`Alçada de Margem Abaixo do Aceitável (EM ${emTxt}% < ${METAS_MARGEM.aceitavel}%): anexe a Aprovação do Sócio Líder de LoS / Territory.`);
  }
  return p;
}

// ---------------- WIP & Aging ----------------
function diasDesde(v) {
  const s = String(v || '');
  let d = null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) d = new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/); if (!d && m) d = new Date(+m[3], +m[2] - 1, +m[1]);
  if (!d) { const x = new Date(s); if (!isNaN(x)) d = x; }
  return d ? Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000)) : null;
}
export const faixaAging = (dias) => dias == null ? '—' : dias <= 30 ? '0-30 dias' : dias <= 60 ? '31-60 dias' : dias <= 90 ? '61-90 dias' : '> 90 dias';

export function carregarWip() {
  const db = getDb();
  sincronizarLancamentos();   // 06/08 já concluídos no SQLite entram no razão antes do cálculo
  const hist = lancamentosPorPep('wip');
  const raw = Object.fromEntries(db.prepare('SELECT * FROM projetos_peps').all().map(r => [r.codigo, r]));
  const ultimaNf = {};
  db.prepare("SELECT form_data, concluido_em FROM chamados WHERE servico_id=6 AND status LIKE 'Conclu%'").all().forEach(c => {
    const f = safe(c.form_data); const k = baseDe(f.numeroPep || f.codigoPep || f.numeroProjeto);
    if (k) ultimaNf[k] = c.concluido_em;
  });
  return carregarPeps().filter(x => x.tipoPep !== 'Projeto' && x.situacaoPmo !== 'ENCERRADO' && raw[x.codigo] && raw[x.codigo].situacao === 'Ativo').map(x => {
    const r = raw[x.codigo];
    // Taxa média pelo contrato original: o aditivo amplia o teto (saldo a faturar), não reprecifica as horas já apontadas.
    const taxa = x.horasOrcadas > 0 ? Math.max(0, x.orcamento - (Number(r.aditivo_acumulado) || 0)) / x.horasOrcadas : 0;
    const apontado = r2(x.horasRealiz * taxa);
    const wo = r2(r.wo_wip_acumulado || 0);
    const wip = r2(Math.max(0, apontado - x.faturado - wo));
    const ref = ultimaNf[baseDe(x.codigo)] || r.ultimo_faturamento_em || r.vigencia_inicio || r.criado_em;
    const dias = wip > 0 ? diasDesde(ref) : 0;
    const saldoFaturar = r2(x.orcamento - x.faturado);
    const pr = r.pricing_tool_id ? db.prepare('SELECT data FROM pricing WHERE id=?').get(r.pricing_tool_id) : null;
    const dPr = pr ? safe(pr.data) : {};
    const aceite = (Number(r.aditivo_acumulado) || 0) > 0 || dPr.overrun === 'Aceite Formal Cliente' || dPr.overrun === 'Aditivo Contratual' && Array.isArray(dPr.overrunAnexos) && dPr.overrunAnexos.length > 0;
    const historico = (hist[x.codigo] || []).map(l => ({ protocolo: l.protocolo, servico: l.servico_id, tipo: l.tipo, valor: l.valor, data: l.data, texto: textoHistorico(l) }));
    const diag = diagnosticoWip({ wip, saldoFaturar, dias, aceite, historico });
    return { valorContrato: x.orcamento, saldoFaturar, aceiteCobranca: aceite, diagnostico: diag, codigo: x.codigo, projetoPai: x.projetoPai, cliente: x.cliente, bp: x.bp, socio: x.socio, gerente: x.gerente, empresa: x.empresa, escritorio: x.escritorio,
      horasApontadas: x.horasRealiz, horasOrcadas: x.horasOrcadas, taxaMedia: r2(taxa), valorApontado: apontado, faturado: x.faturado, woWip: wo, saldoWip: wip,
      historico, agingDias: dias, faixa: wip > 0 ? faixaAging(dias) : 'Sem WIP', critico: wip > 0 && dias > 90, preProjeto: !!r.pre_projeto, fonteHoras: x.fonteBurn };
  });
}

// Diagnóstico da ação financeira do WIP (Faturamento x Write-Off x Parcial).
export function diagnosticoWip({ wip, saldoFaturar, dias, aceite, historico = [] }) {
  if (!(wip > 0)) {
    const fat = r2(historico.filter(h => h.tipo === 'fat').reduce((a, h) => a + h.valor, 0)), wo = r2(historico.filter(h => h.tipo === 'wo').reduce((a, h) => a + h.valor, 0));
    const partes = [fat > 0 ? `faturado ${brl(fat)}` : '', wo > 0 ? `Write-Off ${brl(wo)}` : ''].filter(Boolean);
    return { acao: 'liquidado', rotulo: 'Concluído / Liquidado', motivo: partes.length ? `WIP liquidado: ${partes.join(' + ')}.` : 'Sem saldo de WIP pendente.', valorFaturar: 0, valorWo: 0, servicos: [] };
  }
  if (saldoFaturar <= 0) return { acao: 'wo', rotulo: 'Solicitar Write-Off (WO)', motivo: 'Teto contratual 100% faturado — excedente não cobrável sem aditivo.', valorFaturar: 0, valorWo: wip, servicos: [8] };
  if (dias > 90 && !aceite) return { acao: 'wo', rotulo: 'Solicitar Write-Off (WO)', motivo: `Aging de ${dias} dias (> 90) sem aceite de cobrança do cliente.`, valorFaturar: 0, valorWo: wip, servicos: [8] };
  if (wip <= saldoFaturar) return { acao: 'faturar', rotulo: 'Emitir Faturamento', motivo: `Saldo contratual disponível: ${brl(saldoFaturar)}.`, valorFaturar: wip, valorWo: 0, servicos: [6] };
  return { acao: 'parcial', rotulo: 'Faturamento Parcial + WO', motivo: `Faturar ${brl(saldoFaturar)} até o teto do contrato; excedente de ${brl(r2(wip - saldoFaturar))} precisa de WO ou Aditivo.`,
    valorFaturar: saldoFaturar, valorWo: r2(wip - saldoFaturar), servicos: [6, 8] };
}

// ---------------- Trava de Encerramento (Close-out) ----------------
export function pendenciasEncerramento(codigo) {
  const db = getDb();
  const cod = String(codigo || '').trim();
  if (!cod) return ['Informe o Elemento PEP a encerrar.'];
  const pend = [];
  const linhasWip = carregarWip().filter(w => w.codigo === cod || baseDe(w.codigo) === baseDe(cod));
  const wip = r2(linhasWip.reduce((a, w) => a + w.saldoWip, 0));
  if (wip > 0) pend.push(`Saldo de WIP não faturado de ${brl(wip)} (${linhasWip.filter(w => w.saldoWip > 0).map(w => w.codigo).join(', ')}): fature o residual (serviço 06) ou aprove um Write-Off (serviço 08).`);
  const pep = db.prepare('SELECT * FROM projetos_peps WHERE codigo=? OR codigo LIKE ? ORDER BY (codigo=?) DESC LIMIT 1').get(cod, baseDe(cod) + '-%', cod);
  const pr = pep && pep.pricing_tool_id ? db.prepare('SELECT data FROM pricing WHERE id=?').get(pep.pricing_tool_id) : null;
  const parcelas = pr ? (safe(pr.data).parcelas || []).filter(p => !p.jaFaturada) : [];
  if (parcelas.length) pend.push(`${parcelas.length} parcela(s) pendente(s) de emissão na Pricing Tool (próxima: ${parcelas[0].emissao || '—'} • ${brl(parcelas[0].valorBruto)}).`);
  const desp = carregarDespesasFaturar().filter(d => d.codigo === cod || baseDe(d.codigo) === baseDe(cod)).reduce((a, d) => a + d.totalAFaturar, 0);
  if (desp > 0.005) pend.push(`Despesas a faturar em aberto de ${brl(desp)}: emita a Nota de Débito (serviço 07) ou baixe via Write-Off (serviço 08).`);
  return pend;
}

// ---------------- Prazo fiscal de cancelamento (NFS-e) ----------------
export function prazoCancelamento(dataEmissao) {
  const s = String(dataEmissao || '');
  let d = null; let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/); if (m) d = new Date(+m[3], +m[2] - 1, +m[1]);
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (!d && m) d = new Date(+m[1], +m[2] - 1, +m[3]);
  if (!d) return { informado: false, expirado: false };
  const limite = new Date(d.getFullYear(), d.getMonth() + 1, 10, 23, 59, 59);
  return { informado: true, emissao: d.toLocaleDateString('pt-BR'), limite: limite.toLocaleDateString('pt-BR'), expirado: Date.now() > limite.getTime() };
}

// ---------------- Carta de Correção (CC-e) ----------------
export const CAMPOS_CCE_PERMITIDOS = ['Histórico / Descrição dos serviços', 'Pedido de Compra (PO)'];
export function validarCce(f) {
  const erros = [];
  const campo = String(f.campoCorrigir || '').trim();
  if (campo && !/selecione/i.test(campo) && !CAMPOS_CCE_PERMITIDOS.includes(campo))
    erros.push(`Campo "${campo}" não pode ser corrigido por Carta de Correção. Permitido apenas: ${CAMPOS_CCE_PERMITIDOS.join(' ou ')}.`);
  const t = String(f.textoCorrigido || '');
  const vedados = [
    [/r\$\s*\d/i, 'Valor do Serviço'], [/valor\s+(do|dos)\s+servi/i, 'Valor do Serviço'], [/base\s+de\s+c[aá]lculo/i, 'Base de Cálculo'],
    [/al[ií]quota|\d+([.,]\d+)?\s*%/i, 'Alíquota ISS'], [/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\bcnpj\b/i, 'CNPJ do Tomador'],
    [/data\s+(de|da)\s+emiss[aã]o/i, 'Data de Emissão']
  ];
  const achados = [...new Set(vedados.filter(([re]) => re.test(t)).map(([, n]) => n))];
  if (achados.length) erros.push(`A CC-e não pode alterar campos fiscais vedados por lei (${achados.join(', ')}). Use Cancelamento/Substituição da NFS-e.`);
  return erros;
}

// ---------------- Checklist de Validação & Compliance do chamado (trava do "Concluir") ----------------
// Cada item obrigatório não atendido vira um bloqueio da conclusão (mesma regra na tela e no servidor).
export const ORIGENS_ANEXO = { ri: 'Aprovação de Risk & Independence', overrun: 'Comprovante de Overrun / Aditivo', proposta: 'Pricing Tool / Proposta comercial aprovada', aprovacao: 'Aprovação formal do Sócio/Gerente' };
const temAnexo = (protocolo, origem) => !!getDb().prepare('SELECT 1 FROM anexos WHERE protocolo=? AND origem=?').get(String(protocolo), origem);
const brl2 = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function complianceChamado(ch) {
  const db = getDb();
  const f = completarComCliente(vincularClienteDoPep({ ...safe(ch.form_data) }));
  const out = { servicoId: ch.servico_id, alertas: [], bloqueios: [], checklist: [] };
  const item = (id, texto, ok, detalhe, extra = {}) => out.checklist.push({ id, texto, ok: !!ok, detalhe: detalhe || '', obrigatorio: true, ...extra });
  const cli = govCliente(f.cliente);
  out.cliente = cli;
  const pr = pricingDoChamado(ch, f);
  const dPr = pr ? safe(pr.data) : {};
  const anexosAbertura = db.prepare("SELECT nome FROM anexos WHERE protocolo=? AND origem NOT IN ('gerado')").all(String(ch.protocolo)).map(a => a.nome);

  // 02 — Abertura de Projeto Cobrável (Criação de Projeto / PEP)
  if (ch.servico_id === 2) {
    const uid = String(f.opportunityId || dPr.opportunityId || '').trim();
    const op = oppStatus(uid);
    out.opp = op;
    out.preProjeto = (f.aberturaPreProjeto || dPr.aberturaPreProjeto) === 'Sim';
    const uidOk = /^[A-Za-z0-9]{18}$/.test(uid);
    const det = !uid ? 'Opportunity Unique ID não informado (Pricing Tool / chamado).'
      : !uidOk ? `"${uid}" não tem 18 caracteres alfanuméricos.`
      : !op.found ? `${uid} não localizado no Salesforce.`
      : `${uid} • Stage ${op.stage} • Acceptance Summary ${op.acceptance}`;
    if (op.won && uidOk) item('opp', 'Opportunity Unique ID válido no Salesforce (Won + Acceptance Summary Approved)', true, det);
    else if (out.preProjeto) {
      item('opp', 'Opportunity Unique ID válido no Salesforce (Won + Acceptance Summary Approved)', true, det + ' — exceção: Pré-Projeto (código provisório, teto 40h, faturamento bloqueado).', { excecao: true });
      out.alertas.push('Oportunidade ainda não Won / Approved: será aberto apenas Pré-Projeto (teto 40h, faturamento bloqueado).');
    } else item('opp', 'Opportunity Unique ID válido no Salesforce (Won + Acceptance Summary Approved)', false, det + ' — PEP Cobrável definitivo bloqueado (ou marque Pré-Projeto na Pricing Tool).');
    const prAprovada = pr && pr.status === 'Aprovada';
    const anexoProp = temAnexo(ch.protocolo, 'proposta') || anexosAbertura.some(n => /pricing|proposta|contrato|sow/i.test(n));
    item('pricing', 'Engagement Pricing Tool aprovada ou proposta comercial aprovada anexada', prAprovada || anexoProp,
      prAprovada ? `Pricing Tool #${pr.id} aprovada (${dPr.clientePwcBrasil || f.cliente || ''})` : anexoProp ? 'Proposta / Pricing anexada ao chamado.' : 'Anexe a Pricing Tool aprovada ou a proposta comercial assinada.', { upload: 'proposta' });
    const temRi = temAnexo(ch.protocolo, 'ri') || (Array.isArray(dPr.riAnexos) && dPr.riAnexos.length > 0);
    out.exigeRi = cli.restrito; out.temRi = temRi;
    if (cli.restrito) item('ri', `E-mail de aprovação de Risk & Independence (cliente ${cli.independence})`, temRi, temRi ? 'Aprovação R&I anexada.' : 'Anexe o e-mail de aprovação de R&I.', { upload: 'ri' });
  }

  // 05 (subtipo Aditivo / Overrun) e 06 com cobrança de overrun
  const ov = overrunDoChamado(ch, f, dPr);
  if (ov.exige) {
    out.exigeOverrun = true; out.temOverrun = ov.temAnexo; out.overrunTipo = ov.tipo;
    item('comprovanteAditivo', 'Anexo comprobatório: Termo de Aditivo Contratual assinado ou Aceite Formal do Cliente', ov.temAnexo,
      ov.temAnexo ? 'Comprovante anexado ao chamado.' : 'Proposta aditiva assinada, SOW complementar ou e-mail de aceite formal (.pdf, .docx, .msg, .eml).', { upload: 'overrun' });
    if (ch.servico_id === 5) {
      item('formalizacao', 'Formalização do Overrun selecionada', ov.formalizado, ov.formalizado ? f.formalizacaoOverrun : 'Selecione Aditivo Contratual ou Aceite Formal Cliente no formulário.');
      item('justificativaAditivo', 'Justificativa do aditivo preenchida', String(f.justificativaAditivo || '').trim().length > 0, String(f.justificativaAditivo || '').trim().slice(0, 140) || 'Preencha a Justificativa do Aditivo.');
      const v = num(f.valorAditivo), h = num(f.horasAdicionais);
      item('valorAditivo', 'Valor / horas do aditivo preenchidos', v > 0, v > 0 ? `Valor aditivado ${brl2(v)}${h ? ' • ' + h + 'h adicionais' : ''}` : 'Informe o Valor Aditivado (e as horas adicionais, quando houver).');
    }
  }

  // 06 — Faturamento (NFS-e) e 07 — Nota de Débito
  if (ch.servico_id === 6 || ch.servico_id === 7) {
    const cod = f.numeroPep || f.codigoPep || f.numeroProjeto;
    const alvo = resolverPepWip(cod);
    const row = alvo ? db.prepare('SELECT * FROM projetos_peps WHERE codigo=?').get(alvo) : null;
    if (row && row.pre_projeto && ch.servico_id === 6) out.bloqueios.push('PEP em Pré-Projeto: faturamento bloqueado até a oportunidade ficar Won / Approved no Salesforce.');
    if (ch.servico_id === 6) {
      const x = alvo ? carregarPeps().find(p => p.codigo === alvo) : null;
      const valor = num(f.valorBruto);
      const saldo = x ? r2(x.orcamento - x.faturado) : 0;
      const cobreAditivo = ov.exige && ov.formalizado && ov.temAnexo;
      item('saldo', 'PEP com Saldo a Faturar suficiente para o valor solicitado', !!x && valor > 0 && (valor <= saldo + 0.005 || cobreAditivo),
        !x ? `PEP ${cod || '(não informado)'} não localizado no SAP.` : !(valor > 0) ? 'Informe o Valor BRUTO da nota.'
          : `Valor solicitado ${brl2(valor)} • Saldo a Faturar ${brl2(saldo)} (PEP ${x.codigo}, contrato ${brl2(x.orcamento)})` + (valor > saldo + 0.005 ? (cobreAditivo ? ' — excedente coberto pelo aditivo/aceite anexado.' : ' — excede o teto do contrato: formalize um Aditivo (05) ou o Aceite de Overrun.') : ''));
      const prox = (Array.isArray(dPr.parcelas) ? dPr.parcelas : []).find(p => !p.jaFaturada);
      out.parcelaSugerida = prox ? `Parcela ${prox.numero} — emissão ${String(prox.emissao || '').split('-').reverse().join('/')} — ${brl2(prox.valorBruto)}` : `Evento de faturamento — ${brl2(valor)}`;
      item('parcela', 'Parcela / evento de faturamento confirmado', !!String(f.confirmacaoParcela || '').trim(),
        f.confirmacaoParcela ? 'Confirmado: ' + f.confirmacaoParcela : (prox ? 'Confirme a ' + out.parcelaSugerida + ' do cronograma da Pricing Tool.' : 'Sem cronograma na Pricing Tool: confirme o evento/marco que está sendo faturado.'), { confirmar: 'confirmacaoParcela' });
      const prest = prestadorPara((row && row.empresa) || f.empresaEmissora || '0008', (row && row.escritorio) || f.escritorioGerente || 'PWCSC SP');
      item('municipioPrestador', 'Município do Prestador (firma/filial emissora)', !!prest.municipio, prest.municipio ? `${prest.razaoSocial || prest.nome} — ${prest.municipio}` : 'Empresa/filial emissora sem município.');
      const tom = tomadorNfse(f);
      item('municipioTomador', 'Município do Tomador (cadastro do cliente)', !!tom.municipio, tom.municipio ? `${tom.nome} — ${tom.municipio}` : 'Cliente sem Município Pagador no cadastro: atualize o cadastro (serviço 13).');
      item('codigoServico', 'Código de Serviço (LC 116/2003)', !!String(f.codigoServicos || '').trim(), String(f.codigoServicos || '').trim() || 'Informe o Código de Serviços no formulário.');
      const t = Object.entries(RETENCOES).filter(([, a]) => a > 0).map(([k, a]) => `${k.toUpperCase()} ${(a * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% = ${brl2(valor * a)}`);
      item('retencoes', 'Retenções na fonte calculadas', valor > 0, valor > 0 ? t.join(' • ') + ` • Líquido ${brl2(valor * (1 - Object.values(RETENCOES).reduce((a, b) => a + b, 0)))}` : 'Sem valor bruto para calcular as retenções.');
      out.exigePo = cli.exigePo; out.poPadrao = cli.poPadrao; out.po = f.numeroPO || '';
    } else {
      const valor = num(f.valorDespesa);
      const linha = carregarDespesasFaturar().find(d => d.codigo === cod) || carregarDespesasFaturar().find(d => d.codigo === alvo);
      item('saldoDespesas', 'Despesas a Faturar suficientes para o valor da ND', !!linha && valor > 0 && valor <= linha.totalAFaturar + 0.005,
        !linha ? `PEP ${cod || '(não informado)'} sem despesas a faturar.` : `Valor da ND ${brl2(valor)} • Total a Faturar ${brl2(linha.totalAFaturar)} (${linha.codigo})`);
      const tom = tomadorNfse(f);
      item('municipioTomador', 'Município do Tomador (cadastro do cliente)', !!tom.municipio, tom.municipio ? `${tom.nome} — ${tom.municipio}` : 'Cliente sem Município Pagador no cadastro: atualize o cadastro (serviço 13).');
    }
  }

  // 08 — Baixa de Despesas / Horas (Write-Off)
  if (ch.servico_id === 8) {
    const cod = f.codigoPep || f.numeroPep || f.numeroProjeto;
    const alvo = resolverPepWip(cod);
    const n = db.prepare("SELECT * FROM wip_notificacoes WHERE pep IN (?, ?) AND status='Demanda recebida' AND COALESCE(valor_wo,0)>0 ORDER BY id DESC LIMIT 1").get(String(cod || ''), String(alvo || ''));
    const dem = db.prepare('SELECT titulo, created_at FROM demandas_recebidas WHERE servico_id=8 AND pep_codigo IN (?, ?) ORDER BY id DESC LIMIT 1').get(String(cod || ''), String(alvo || ''));
    const anexo = temAnexo(ch.protocolo, 'aprovacao');
    const fonte = anexo ? 'Aprovação formal anexada ao chamado.'
      : n ? `Vinculada ao Teams: ${n.destinatario}${n.socio && n.socio !== n.destinatario ? ' / ' + n.socio : ''} autorizou em ${n.respondido_em} (e-mail "${n.demanda_assunto}").`
      : dem ? `Vinculada ao e-mail recebido no Gmail: "${dem.titulo}" (${dem.created_at}).`
      : ch.gmail_thread_id ? 'Vinculada à thread do Gmail que originou o chamado.' : 'Anexe a aprovação do Sócio/Gerente (.pdf, .msg, .eml) ou abra o chamado a partir da solicitação recebida.';
    item('aprovacaoWo', 'Aprovação formal do Sócio/Gerente (anexada ou vinculada à solicitação Teams/Gmail)', anexo || !!n || !!dem || !!ch.gmail_thread_id, fonte, { upload: 'aprovacao' });
    const j = String(f.justificativa || '').trim();
    item('justificativaWo', 'Justificativa do Write-Off preenchida', j.length >= 10, j ? j.slice(0, 160) : 'Preencha a Justificativa Detalhada no formulário.');
  }

  if (ch.servico_id === 9) {
    out.prazo = prazoCancelamento(f.dataEmissaoNf);
    if (out.prazo.expirado) out.alertas.push(`Prazo fiscal de cancelamento expirado (emissão ${out.prazo.emissao}; limite ${out.prazo.limite}). O pedido será convertido para Substituição / Nota de Crédito com justificativa formal obrigatória.`);
  }
  if (ch.servico_id === 10) validarCce(f).forEach(e => out.bloqueios.push(e));
  if (ch.servico_id === 11) pendenciasEncerramento(f.elementoCustoPep || f.codigoPep || f.numeroPep).forEach(e => out.bloqueios.push(e));
  out.checklist.filter(i => i.obrigatorio && !i.ok).forEach(i => out.bloqueios.push(`${i.texto}: ${i.detalhe}`));
  out.checklistOk = out.checklist.every(i => !i.obrigatorio || i.ok);
  return out;
}

const num = (v) => { if (typeof v === 'number') return v; const s = String(v == null ? '' : v).replace(/[^\d,.-]/g, ''); return parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0; };
export const ehAditivo = (f) => /aditivo|overrun/i.test(String(f.subtipo || ''));
export function overrunDoChamado(ch, f, dPr = {}) {
  const formalizado = ['Aditivo Contratual', 'Aceite Formal Cliente'].includes(f.formalizacaoOverrun);
  const exige = (ch.servico_id === 5 && ehAditivo(f)) || (ch.servico_id === 6 && (f.cobrancaOverrun === 'Sim' || formalizado));
  const anexoChamado = !!getDb().prepare("SELECT 1 FROM anexos WHERE protocolo=? AND origem='overrun'").get(ch.protocolo);
  // O comprovante precisa estar no próprio chamado (05 ou 06): anexos de outra Pricing/chamado do mesmo cliente não valem.
  return { exige, formalizado, tipo: formalizado ? f.formalizacaoOverrun : 'Overrun / Aditivo Contratual', temAnexo: anexoChamado };
}

// ---------------- E-mail de retorno padronizado ----------------
export function emailConclusaoPadrao(ch, dataDir) {
  const db = getDb();
  const f = safe(ch.form_data), conc = safe(ch.conclusao);
  const pepCod = conc.codigoPep || conc.codigoPepGerado || conc.pepFaturado || f.numeroPep || f.codigoPep || f.elementoCustoPep || '';
  const pep = pepCod ? db.prepare('SELECT * FROM projetos_peps WHERE codigo=? OR codigo LIKE ? ORDER BY (codigo=?) DESC LIMIT 1').get(pepCod, baseDe(pepCod) + '-%', pepCod) : null;
  const pr = pricingDoChamado(ch, f);
  const d = pr ? safe(pr.data) : {};
  const prest = prestadorPara((pep && pep.empresa) || f.empresaEmissora || '0008', (pep && pep.escritorio) || f.escritorioGerente || f.escritorio || 'PWCSC SP');
  const cli = govCliente(f.cliente || (pep && pep.cliente));
  const opp = (pep && pep.opportunity_id) || f.opportunityId || d.opportunityId || '';
  const po = f.numeroPO || conc.numeroPO || (cli.exigePo ? cli.poPadrao : '');
  const valor = Number((pep && pep.valor_bruto) || d.valorProposta || f.valorBruto || f.valorBrutoNf || 0);
  const em = d.margemEngajamentoPct != null ? Number(d.margemEngajamentoPct) : null;
  const prox = (d.parcelas || []).find(p => !p.jaFaturada);
  const cliente = (f.cliente || (pep && pep.cliente) || '').trim();
  const assunto = `[BS Finanças • ${ch.protocolo}] ${ch.servico_nome} | ${cliente || '—'} | PEP: ${pepCod || '—'}`;
  const status = conc.fluxoConvertido ? `Concluído — convertido para ${conc.fluxoConvertido}` : (conc.preProjeto ? 'Concluído — Pré-Projeto (código provisório; faturamento bloqueado)' : 'Concluído / Liberado no SAP & Workforce');
  const linhas = [
    `Status: ${status}`,
    `Código PEP & Firma Contratada: ${pepCod || '—'} | ${prest.razaoSocial || prest.nome} — ${prest.municipio}`,
    `Opportunity Unique ID & PO: ${opp || '—'} | ${po || (cli.exigePo ? 'PO obrigatório' : 'Não aplicável')}`,
    `Resumo Financeiro: valor total ${valor ? brl(valor) : '—'} • margem EM ${em != null && isFinite(em) ? em.toFixed(2).replace('.', ',') + '%' : '—'} • próxima parcela ${prox ? (prox.emissao ? prox.emissao.split('-').reverse().join('/') : '—') + ' (' + brl(prox.valorBruto) + ')' : 'sem parcelas pendentes'}`
  ];
  // Anexos oficiais: gerados na conclusão + Pricing aprovada (PDF) + Termo de Aditivo, quando houver.
  const extras = [];
  if (d.overrunAnexos) d.overrunAnexos.filter(a => a.gerado || /^Termo_Aditivo/i.test(a.nome)).forEach(a => {
    const full = path.join(dataDir, a.caminho_rel); if (fs.existsSync(full)) extras.push({ filename: a.nome, content: fs.readFileSync(full), mime: 'application/pdf' });
  });
  return { assunto, linhas, pricing: pr && pr.status === 'Aprovada' ? pr : null, extras };
}
