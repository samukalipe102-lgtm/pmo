// Monta os dados do Termo de Aditivo Contratual a partir de uma Pricing Tool (ou dos dados de uma demanda).
// Acceptance Summary Status e Contracting Legal Entity vêm da oportunidade no Salesforce (sf_opportunities)
// quando o Opportunity ID existe lá.
import { getOppPorUid, entidadeContratante } from './salesforce.js';
import { buscarCliente } from './cliente-cadastro.js';
import { prestadorPara } from './empresas.js';

// Qualificação das partes (Contratada = firma/filial do PEP; Contratante = cadastro do cliente).
export function partesDoTermo({ cliente, bp, empresa, escritorio, fallback = {} }) {
  const c = buscarCliente({ nome: cliente, bp }) || {};
  const pr = prestadorPara(empresa || '0008', escritorio || 'PWCSC SP');
  const cn = c.nome || cliente || '';
  return {
    prestador: pr,
    contractingEntity: escritorio || empresa ? entidadeContratante(empresa, escritorio) : '',
    cliente: {
      razaoSocial: [c.bp || bp, cn].filter(Boolean).join(' - '),
      cnpj: c.cnpj || fallback.cnpj || '',
      im: c.inscricao_municipal || '',
      endereco: [c.endereco, c.cep ? 'CEP ' + c.cep : ''].filter(Boolean).join(' - ') || fallback.endereco || '',
      municipio: c.municipio_pagador || fallback.municipio || '',
      contato: c.contato_nome ? `${c.contato_nome} <${c.contato_email || ''}>` : (fallback.contato || ''),
      financeiro: c.ap_nome || c.ap_email ? `${c.ap_nome || 'Contas a Pagar'} <${c.ap_email || ''}>${c.ap_telefone ? ' • ' + c.ap_telefone : ''}` : (fallback.financeiro || '')
    }
  };
}

const num = (v) => { if (typeof v === 'number') return isFinite(v) ? v : 0; const s = String(v == null ? '' : v).replace(/[^\d,.-]/g, ''); return parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0; };

function horasTotais(d) {
  if (Array.isArray(d.peps) && d.peps.length) return d.peps.reduce((a, p) => a + Object.values(p.horas || {}).reduce((x, h) => x + num(h), 0), 0);
  if (Array.isArray(d.horas_json)) return d.horas_json.reduce((a, h) => a + num(h.horas), 0);
  return num(d.totalHoras);
}

export function termoDaPricing(d, { id, protocolo } = {}) {
  const novoValor = num(d.valorProposta);
  const novoHoras = horasTotais(d);
  const valorOriginal = num(d.overrunValorOriginal);
  const horasOriginais = num(d.overrunHorasOriginais);
  if (!(valorOriginal > 0)) throw Object.assign(new Error('Informe o "Valor original do contrato (R$)" no bloco de Overrun.'), { status: 400 });
  if (!(novoValor > 0)) throw Object.assign(new Error('Informe o Valor da proposta (novo valor total).'), { status: 400 });
  const opp = d.opportunityId ? getOppPorUid(d.opportunityId) : null;
  const ano = new Date().getFullYear();
  const partes = partesDoTermo({ cliente: d.clientePwcBrasil, bp: d.bpCliente, empresa: d.empresaContratada, escritorio: d.escritorioContratado,
    fallback: { cnpj: d.cnpj, endereco: [d.enderecoCliente, d.cepCliente ? 'CEP ' + d.cepCliente : ''].filter(Boolean).join(' - '), municipio: d.municipioClientePagador,
      contato: d.contatoNome ? `${d.contatoNome} <${d.contatoEmail || ''}>` : '', financeiro: d.emailContasPagar ? `${d.nomeContasPagar || 'Contas a Pagar'} <${d.emailContasPagar}>${d.telContasPagar ? ' • ' + d.telContasPagar : ''}` : '' } });
  return {
    prestador: partes.prestador, cliente: partes.cliente,
    parcelas: Array.isArray(d.parcelas) ? d.parcelas : [],
    numero: `ADT-${ano}-${id ? String(id).padStart(4, '0') : Date.now().toString().slice(-6)}`,
    tipo: d.overrun || 'Aditivo Contratual',
    pep: d.codProjFyAtual || d.codigoProjetoPrincipal || (Array.isArray(d.peps) && d.peps[0] && d.peps[0].codPepFyAtual) || '',
    oppUid: d.opportunityId || '',
    acceptance: opp ? opp.acceptance_status : (d.opportunityId ? 'Oportunidade não localizada no Salesforce' : ''),
    contratada: d.empresaContratada || '',
    contractingEntity: (opp && opp.contracting_entity) || partes.contractingEntity || String(d.empresaContratada || '').replace(/^\d{4}\s*-\s*/, ''),
    socio: d.socioProjeto || '', gerente: d.gerenteProjeto || '',
    protocolo: protocolo || d.chamadoBsFinancas || '',
    valorOriginal, valorAditado: novoValor - valorOriginal, novoValor,
    horasOriginais, horasAdicionais: novoHoras - horasOriginais, novoTotalHoras: novoHoras,
    deliveryStart: d.expectativaInicio || (opp && opp.delivery_start) || '',
    deliveryEnd: d.expectativaTermino || (opp && opp.delivery_end) || '',
    escopo: d.overrunEscopo || ''
  };
}

// Termo para os e-mails de demanda (01/02) a partir do ctx/pricing da demanda.
export function termoDaDemanda(ctx) {
  const p = ctx.pricing || {};
  const vp = Number(ctx.valorProposta) || 0;
  const d = {
    valorProposta: vp, overrunValorOriginal: p.overrunValorOriginal, overrunHorasOriginais: p.overrunHorasOriginais,
    horas_json: (p.linhasHoras || []).map(l => ({ categoria: l.categoria, horas: l.horas })),
    overrun: p.overrun, opportunityId: ctx.opportunityId, empresaContratada: ctx.empresaContratada,
    bpCliente: String(ctx.bpCliente || '').replace(/\D/g, '').slice(-5), clientePwcBrasil: ctx.cliente, cnpj: ctx.cnpj,
    socioProjeto: ctx.socio, gerenteProjeto: ctx.gerente, codProjFyAtual: ctx.pep || ctx.projeto || '',
    expectativaInicio: ctx.dataInicio, expectativaTermino: ctx.dataFim, overrunEscopo: p.overrunEscopo, escritorioContratado: ctx.escritorio
  };
  return termoDaPricing(d, {});
}
