// Bloco "Engagement Pricing Tool" das demandas de Apoio na Elaboração de Propostas (01) e
// Abertura de Projeto Cobrável (02): todos os dados que o operador digita na nova ferramenta
// (Seções 1 a 6), DETERMINÍSTICOS pela semente da demanda (o mesmo e-mail gera sempre os mesmos dados).
// Pessoas, LoS, Sub-LoS e Centro de Custo vêm SOMENTE de colaboradores_lideranca (37 oficiais).
import { CATEGORIAS_PRICING } from './redistribuicao.js';
import { LOS_COMBOS } from './los-combos.js';

const hash = (s) => { let h = 0; s = String(s || ''); for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; } return Math.abs(h); };

// Catálogo da Pricing Tool (mesmos valores dos dropdowns de web/js/ept.js). Os códigos T-xxxx são da LoS TAX.
export const TIPOS_SERVICO = ['T0001 - TAX-FS CTX Corport Tax', 'T0002 - TAX-FS Transaction Services', 'T0008 - TAX-CIT Customs Int Trade', 'T0009 - TAX-CTX Corporate Tax', 'T0010 - TAX-ITS International Tax', 'T0011 - TAX-VAT Value-Added Tax', 'T0012 - TAX-TIG Tax IncentivGroup', 'T0013 - TAX-TP Transfer Pricing', 'T0015 - TAX-Deals Tax'];
const SERVICO_PRODUTOS = {
  'T0009 - TAX-CTX Corporate Tax': ['T466 - TAX - CTX - CORPORATE TAX CONSULTING', 'T450 - TAX - CTX - CORPORATE STRUCTURING', 'T409 - TAX - CTX - CONTROVERSY - REVIEWS & REPORTS'],
  'T0011 - TAX-VAT Value-Added Tax': ['T452 - TAX - VAT - PIS/COFINS - CONSULTING', 'T525 - TAX - VAT - ICMS / IPI / ISS - CONSULTING & STRUCTURING', 'T527 - TAX - VAT - ICMS/IPI/ISS - CREDIT RECOVERY/MONETIZATION'],
  'T0012 - TAX-TIG Tax IncentivGroup': ['T515 - TAX - TIG - INOVAÇÃO TECNOLÓGICA (LEI DO BEM)', 'T516 - TAX - TIG - LEI DA INFORMÁTICA', 'T517 - TAX - TIG - ROTA 2030'],
  'T0010 - TAX-ITS International Tax': ['T625 - TAX - ITS - INBOUND & OUTBOUND STRUCTURING', 'T627 - TAX - ITS - GENERAL INTERNATIONAL TAX ADVISE', 'T630 - TAX - ITS - PILLAR TWO'],
  'T0013 - TAX-TP Transfer Pricing': ['T629 - TAX - TP - VALUE CHAIN TRANSFORMATION - VCT', 'T651 - TAX - TP - REVIEW', 'T675 - TAX - TP - PLANNING & CONSULTING', 'T676 - TAX - TP - DOCUMENTATION'],
  'T0015 - TAX-Deals Tax': ['T450 - TAX - CTX - CORPORATE STRUCTURING']
};
// Sub-LoS (TAX) da base -> tipos de serviço coerentes.
const SERVICOS_DA_SUBLOS = {
  'TAX TAXES': ['T0009 - TAX-CTX Corporate Tax', 'T0011 - TAX-VAT Value-Added Tax', 'T0012 - TAX-TIG Tax IncentivGroup'],
  'TAX TLS': ['T0009 - TAX-CTX Corporate Tax', 'T0011 - TAX-VAT Value-Added Tax'],
  'TAX LEGAL': ['T0009 - TAX-CTX Corporate Tax'],
  'TAX INTERNATIONAL / TRANSFER PRICING': ['T0013 - TAX-TP Transfer Pricing', 'T0010 - TAX-ITS International Tax'],
  'TAX M&A': ['T0015 - TAX-Deals Tax']
};

// Business Unit coerente com a LoS/Sub-LoS do responsável (combinações oficiais).
export function businessUnitDe(los, subLos) {
  const c = LOS_COMBOS.find(x => x.los === los && x.subLos === subLos) || LOS_COMBOS.find(x => x.subLos === subLos);
  if (c) return c.bu;
  if (/LEGAL/i.test(subLos || '')) return 'Tax & Legal Services';
  return subLos || '';
}

// Perfil de referência da equipe (proporção entre categorias); escalado para o valor da proposta.
const PERFIL = { 'Partner': 4, 'Associate Partner': 6, 'Director 2': 8, 'Director 1': 10, 'Senior Manager 2': 12, 'Senior Manager 1': 16, 'Manager 2': 24, 'Manager 1': 30, 'Senior Associate 2': 50, 'Senior Associate 1': 60, 'Associate 2': 80, 'Associate 1': 90, 'Administrativo/Specialist': 20, 'Intern/Aprendiz': 40 };

function addDias(d, n) { const x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
const br = (d) => d.toLocaleDateString('pt-BR');

/**
 * Monta os dados da Pricing Tool para a demanda.
 * @param {object} o { seed, ctx, socioRow, gerenteRow, gerentes (rows Gerente da base) }
 */
export function montarPricingDemanda({ seed, ctx, socioRow, gerenteRow, gerentes }) {
  const h = (k) => hash(seed + '|' + k);
  const vp = Number(ctx.valorProposta) || 0;
  const los = ctx.los, subLos = ctx.subLos;

  // ---- Seção 4: horas por categoria, escaladas para que o Preço sugerido ≈ Valor da proposta ----
  const vendaRef = CATEGORIAS_PRICING.reduce((a, c) => a + PERFIL[c.categoria] * c.venda, 0);
  const fator = vendaRef > 0 ? vp / vendaRef : 1;
  const horas = {};
  CATEGORIAS_PRICING.forEach(c => {
    const variacao = 0.85 + (h('h' + c.categoria) % 31) / 100;   // 0,85 .. 1,15 (estável)
    horas[c.categoria] = Math.max(0, Math.round(PERFIL[c.categoria] * fator * variacao));
  });
  const linhasHoras = CATEGORIAS_PRICING.map(c => ({ categoria: c.categoria, horas: horas[c.categoria], custo: c.custo, venda: c.venda,
    custoCem: horas[c.categoria] * c.custo, preco: horas[c.categoria] * c.venda }));
  const totalHoras = linhasHoras.reduce((a, l) => a + l.horas, 0);
  const totalCusto = linhasHoras.reduce((a, l) => a + l.custoCem, 0);
  const totalPreco = linhasHoras.reduce((a, l) => a + l.preco, 0);

  // Tipo de serviço / Produto: catálogo T-xxxx só existe para a LoS TAX (sem inventar para as demais).
  let tipoServico = '', produto = '';
  if (los === 'TAX') {
    const opcoes = SERVICOS_DA_SUBLOS[subLos] || ['T0009 - TAX-CTX Corporate Tax'];
    tipoServico = opcoes[h('ts') % opcoes.length];
    const prods = SERVICO_PRODUTOS[tipoServico] || [];
    produto = prods.length ? prods[h('pr') % prods.length] : '';
  }

  // Rateio da Receita: Sócio e Gerente do PEP = responsáveis da demanda (100%); Second Owner opcional
  // = outro Gerente da MESMA LoS na base oficial.
  let secondOwner = null;
  if (h('so') % 3 === 0) {
    const pares = (gerentes || []).filter(g => g.nome !== (gerenteRow && gerenteRow.nome) && g.los === los);
    if (pares.length) secondOwner = pares[h('so2') % pares.length];
  }

  // Flags contratuais e faturamento.
  const despesasIncluidas = h('desp') % 2 === 0 ? 'Sim' : 'Não';
  const impostosIncluidos = h('imp') % 3 === 0 ? 'Sim' : 'Não';
  const sigiloso = h('sig') % 5 === 0 ? 'Sim' : 'Não';
  const despesasViagem = despesasIncluidas === 'Sim' ? Math.round(vp * (0.015 + (h('dv') % 20) / 1000) / 100) * 100 : 0;
  const inicio = new Date(String(ctx.dataInicio).split('/').reverse().join('-') + 'T12:00:00');
  const primeiraEmissao = isNaN(inicio) ? '' : br(addDias(inicio, 30));
  const nParc = Number(ctx.parcelas) || 1;

  return {
    // Seção 1
    empresaContratada: ctx.empresaContratada, escritorio: ctx.escritorio,
    los, subLos, businessUnit: businessUnitDe(los, subLos), centroCusto: ctx.centroCusto,
    // Seção 3
    recorrente: 'Não', sigiloso, perfil: 'Projeto Cobrável', overrun: 'Aditivo Contratual',
    localPrestacao: 'No país do cliente', despesasIncluidas, impostosIncluidos,
    // Seção 4
    tipoServico, produto, linhasHoras, totalHoras, totalCusto, totalPreco,
    rateio: {
      socio: socioRow ? socioRow.nome : ctx.socio, pctSocio: 100,
      gerente: gerenteRow ? gerenteRow.nome : ctx.gerente, pctGerente: 100,
      secondOwner: secondOwner ? secondOwner.nome : null, pctSecond: secondOwner ? 50 : 0
    },
    // Overrun (Aditivo Contratual): valor/horas do contrato ORIGINAL (~80% do novo total) e escopo adicional
    overrunValorOriginal: Math.round(vp * 0.8 / 1000) * 1000,
    overrunHorasOriginais: Math.round(totalHoras * 0.8),
    overrunEscopo: `Ampliação do escopo contratado de ${ctx.oppName || ctx.nomeProjeto || 'projeto'}: inclusão de atividades adicionais solicitadas pelo cliente, com horas e honorários complementares conforme a Distribuição de Horas desta proposta.`,
    // Seção 6
    prazoPagamentoDias: parseInt(ctx.prazoPagamento, 10) || 30, moeda: ctx.moeda || 'BRL',
    primeiraEmissao, periodicidadeDias: 30, qtdParcelas: nParc, despesasViagem
  };
}
