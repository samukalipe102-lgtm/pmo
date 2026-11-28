// Monta a demanda (e-mail do Gerente/Sócio) de cada serviço: corpo completo + MÚLTIPLOS
// anexos PDF reais exigidos por serviço. Conteúdo gerado por IA (Gemini) com fallback offline.
import { getService } from './catalog.js';
import { gerarCorpoDemanda, randomActors, pick } from './ai.js';
import * as docs from './pdf/docs.js';
import { gerarNfsePdf } from './pdf/nfse.js';
import { getDb, nextSequence } from './db.js';

function opp18() {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let s = '006';
  for (let i = 0; i < 15; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s.slice(0, 18);
}
function cnpj() {
  const n = () => Math.floor(Math.random() * 10);
  return `${n()}${n()}.${n()}${n()}${n()}.${n()}${n()}${n()}/0001-${n()}${n()}`;
}
function moneyVal() { return 50000 + Math.floor(Math.random() * 400000); }

// Reaproveita projetos/PEPs/clientes já cadastrados quando o serviço depende de um existente.
function pickExistingProjeto() {
  const db = getDb();
  return db.prepare("SELECT * FROM projetos_peps WHERE situacao='Ativo' ORDER BY RANDOM() LIMIT 1").get();
}

export async function gerarDemanda(servicoId) {
  const servico = getService(servicoId);
  if (!servico) throw new Error('Serviço inválido');
  const a = randomActors();
  const existente = pickExistingProjeto();
  const cliente = existente?.cliente || a.cliente;
  const ctx = {
    cliente,
    cnpj: cnpj(),
    socio: existente?.socio || a.socio,
    gerente: existente?.gerente || a.gerente,
    grupoEconomico: `Grupo ${cliente.split(' ')[0]}`,
    opportunityId: opp18(),
    oppLineItem: String(100000 + Math.floor(Math.random() * 899999)),
    valorProposta: moneyVal(),
    projeto: existente?.codigo,
    pep: existente?.codigo,
    numeroNf: String(140 + Math.floor(Math.random() * 3)).padStart(7, '0'),
    valorBrutoNf: moneyVal(),
    los: pick(['TAX', 'ASSURANCE', 'ADVISORY']),
    subLos: 'TAX TAXES',
    escritorio: 'PWCSC São Paulo',
    centroCusto: 'CC' + (1000 + Math.floor(Math.random() * 9000)),
    dataHora: new Date().toLocaleString('pt-BR'),
    referencia: `Proposta ${new Date().getFullYear()}/${servicoId}`,
    linkSalesforce: `https://crm.corp/opp/${opp18()}`,
    linkRisk: `https://risk.corp/proc/${cliente.replace(/\s/g, '')}`
  };

  const attachments = await anexosPorServico(servicoId, ctx);
  const dadosBase = dadosCorpo(servicoId, ctx);
  const corpo = await gerarCorpoDemanda({ servico, dadosBase, actors: a, anexos: attachments.map(x => x.filename) });

  return {
    servico, actors: a, ctx,
    subject: `[Demanda PMO] ${servico.nome} - ${cliente}`,
    body: corpo,
    attachments
  };
}

function dadosCorpo(id, ctx) {
  const base = {
    'Cliente': ctx.cliente, 'CNPJ': ctx.cnpj,
    'Sócio Responsável': ctx.socio, 'Gerente Responsável': ctx.gerente,
    'LoS': ctx.los, 'Sub-LoS': ctx.subLos, 'Escritório': ctx.escritorio
  };
  if ([2, 3, 4].includes(id)) {
    Object.assign(base, {
      'Opportunity ID (18 caracteres)': ctx.opportunityId,
      'OPP Line Item': ctx.oppLineItem,
      'Link Salesforce': ctx.linkSalesforce,
      'Link/Status Risk': ctx.linkRisk + ' (Concluído/Aprovado)',
      'Grupo Econômico': ctx.grupoEconomico,
      'Centro de Custo': ctx.centroCusto,
      'Valor da Proposta': 'R$ ' + ctx.valorProposta.toLocaleString('pt-BR')
    });
  }
  if ([6, 7].includes(id)) {
    Object.assign(base, {
      'Número do Projeto': ctx.projeto || 'PC.008.0004125',
      'Código do PEP': ctx.pep || 'PC.008.0004125-B.001',
      'Valor Bruto': 'R$ ' + ctx.valorBrutoNf.toLocaleString('pt-BR'),
      'Histórico da NF': 'Honorários referentes aos serviços prestados.'
    });
  }
  if ([9, 10].includes(id)) {
    Object.assign(base, {
      'Nº da NF original': ctx.numeroNf,
      'Número do Projeto': ctx.projeto || 'PC.008.0004125',
      'Código do PEP': ctx.pep || 'PC.008.0004125-B.001'
    });
  }
  return base;
}

// Mapeamento exato dos anexos por serviço (conforme especificação).
async function anexosPorServico(id, ctx) {
  const A = (filename, content) => ({ filename, content, mime: 'application/pdf' });
  switch (id) {
    case 1:
      return [
        A('Briefing_Comercial_Escopo.pdf', await docs.docPropostaComercial(ctx))
      ];
    case 2:
      return [
        A('Proposta_Contrato_Assinado.pdf', await docs.docPropostaComercial(ctx)),
        A('Aceite_Formal_Cliente.pdf', await docs.docAprovacao(ctx, { tipo: 'Aceite Formal do Cliente', aprovador: 'Representante Legal', cargo: 'Cliente' })),
        A('Acceptance_Summary_Aprovada.pdf', await docs.docRisk(ctx)),
        A('Oportunidade_Salesforce.pdf', await docs.docSalesforce(ctx)),
        A('Print_Tela_Risk_Concluido.pdf', await docs.docRisk(ctx))
      ];
    case 3:
      return [
        A('Aprovacao_Divisao_Escopo_Socios.pdf', await docs.docAprovacao(ctx, { tipo: 'Aprovação de Divisão de Escopo' })),
        A('Oportunidade_Salesforce.pdf', await docs.docSalesforce(ctx)),
        A('Print_Tela_Risk_Concluido.pdf', await docs.docRisk(ctx))
      ];
    case 4:
      return [
        A('Justificativa_Correcao_Cadastral_PEP.pdf', await docs.docGenerico(ctx, { titulo: 'Justificativa de Correção Cadastral do PEP', subtitulo: ctx.cliente, linhas: [['PEP Original', ctx.pep || 'PC.047.608862-B.868'], ['Motivo', 'Correção de Escritório'], ['Cliente', ctx.cliente]] })),
        A('Aprovacao_Socio_Gerente_PEP_Espelho.pdf', await docs.docAprovacao(ctx, { tipo: 'Aprovação de PEP Espelho' })),
        A('Oportunidade_Salesforce.pdf', await docs.docSalesforce(ctx)),
        A('Print_Tela_Risk_Concluido.pdf', await docs.docRisk(ctx))
      ];
    case 5:
      return [
        A('Aprovacao_Alteracao_Projeto_PEP.pdf', await docs.docAprovacao(ctx, { tipo: 'Aprovação de Alteração' })),
        A('Espelho_Cadastro_Atual_SAP.pdf', await docs.docGenerico(ctx, { titulo: 'Espelho de Cadastro SAP', subtitulo: ctx.cliente, linhas: [['Projeto', ctx.projeto || 'PC.008.0004125'], ['PEP', ctx.pep || 'PC.008.0004125-B.001'], ['Cliente', ctx.cliente], ['Sócio Atual', ctx.socio], ['Gerente Atual', ctx.gerente]] }))
      ];
    case 6:
      return [
        A('Autorizacao_Faturamento_Gerente.pdf', await docs.docAprovacao(ctx, { tipo: 'Autorização de Faturamento', aprovador: ctx.gerente, cargo: 'Gerente Responsável' })),
        A('Pedido_Compra_PO_Cliente.pdf', await docs.docGenerico(ctx, { titulo: 'Pedido de Compra (PO)', subtitulo: ctx.cliente, linhas: [['Número do PO', 'PO-' + Math.floor(Math.random() * 999999)], ['Cliente', ctx.cliente], ['Valor', 'R$ ' + ctx.valorBrutoNf.toLocaleString('pt-BR')]] })),
        A('Documento_ISA_Dados_Fiscais.pdf', await docs.docGenerico(ctx, { titulo: 'Documento ISA - Dados Fiscais', subtitulo: ctx.cliente, linhas: [['CNPJ', ctx.cnpj], ['Inscrição Municipal', '123456'], ['Código de Serviço', '17.01']] }))
      ];
    case 7:
      return [
        A('Relatorio_Despesas_Reembolsaveis.pdf', await docs.docRelatorioDespesas(ctx)),
        A('Comprovantes_Fiscais_Consolidados.pdf', await docs.docChecklist(ctx, { titulo: 'Comprovantes Fiscais Consolidados', itens: ['Cupom fiscal táxi', 'NF hospedagem', 'E-ticket aéreo', 'NF alimentação'] })),
        A('Aprovacao_Cobranca_ND.pdf', await docs.docAprovacao(ctx, { tipo: 'Aprovação de Cobrança de ND' }))
      ];
    case 8:
      return [
        A('Extrato_Despesas_Lancar_WO.pdf', await docs.docRelatorioDespesas(ctx)),
        A('Aprovacao_Excecao_WriteOff.pdf', await docs.docAprovacao(ctx, { tipo: 'Aprovação de Exceção (Write Off)' }))
      ];
    case 9:
      return [
        A('NFSe_Original_Jacarei_Emitida.pdf', await nfseOriginal(ctx)),
        A('Aprovacao_Formal_Cancelamento_Socio_TaxController.pdf', await docs.docAprovacao(ctx, { tipo: 'Aprovação de Cancelamento', aprovador: ctx.socio, cargo: 'Tax Controller' }))
      ];
    case 10:
      return [
        A('NFSe_Original_Emitida.pdf', await nfseOriginal(ctx)),
        A('Solicitacao_Formal_Carta_Correcao.pdf', await docs.docGenerico(ctx, { titulo: 'Solicitação de Carta de Correção', subtitulo: ctx.cliente, linhas: [['NF', ctx.numeroNf], ['Campo a corrigir', 'Histórico'], ['Texto correto', 'Serviços de consultoria tributária']] }))
      ];
    case 11:
      return [
        A('Aprovacao_Formal_Socio_Encerramento.pdf', await docs.docAprovacao(ctx, { tipo: 'Aprovação de Encerramento' })),
        A('Checklist_Financeiro_Zerado.pdf', await docs.docChecklist(ctx, { titulo: 'Checklist Financeiro', itens: ['Sem pendência financeira', 'Sem horas a lançar', 'Sem despesas a lançar', 'Sem faturamentos/ND/WO pendentes'] }))
      ];
    case 12:
      return [
        A('Aprovacao_Formal_Socio_Reabertura.pdf', await docs.docAprovacao(ctx, { tipo: 'Aprovação de Reabertura' })),
        A('Justificativa_Lancamento_Posterior.pdf', await docs.docGenerico(ctx, { titulo: 'Justificativa de Lançamento Posterior', subtitulo: ctx.cliente, linhas: [['PEP', ctx.pep || 'PC.008.0004125-B.001'], ['Motivo', 'Lançamento de horas remanescentes']] }))
      ];
    case 13:
      return [
        A('CES_Template_Preenchido.pdf', await docs.docChecklist(ctx, { titulo: 'CES Template', itens: ['Dados cadastrais', 'Hierarquia', 'Documentação fiscal', 'Verification Complete'] })),
        A('Cartao_CNPJ_Comprovante_Entidade.pdf', await docs.docCartaoCnpj(ctx))
      ];
    case 14:
      return [
        A('Checklist_Homologacao_Cliente.pdf', await docs.docChecklist(ctx, { titulo: 'Checklist de Homologação', itens: ['Contrato Social', 'Extratos Bancários', 'Certidões Negativas', 'Comprovante CNPJ/Endereço'] })),
        A('Contrato_Social_Atualizado.pdf', await docs.docGenerico(ctx, { titulo: 'Contrato Social (Consolidado)', subtitulo: ctx.cliente, linhas: [['Razão Social', ctx.cliente], ['CNPJ', ctx.cnpj], ['Capital Social', 'R$ 500.000,00'], ['Sócios', '2 sócios administradores']] })),
        A('Certidoes_Negativas_CND.pdf', await docs.docChecklist(ctx, { titulo: 'Certidões Negativas (CND)', itens: ['CND Federal', 'CND Estadual', 'CND Municipal', 'FGTS'] })),
        A('Comprovante_CNPJ_Dados_Bancarios.pdf', await docs.docCartaoCnpj(ctx))
      ];
    default:
      return [A('Documento_Apoio.pdf', await docs.docGenerico(ctx, { titulo: 'Documento de Apoio', subtitulo: ctx.cliente, linhas: [['Cliente', ctx.cliente]] }))];
  }
}

async function nfseOriginal(ctx) {
  return gerarNfsePdf({
    numero: ctx.numeroNf, serie: 'E',
    dataHora: '10/11/2026 14:32', competencia: '11/2026', verificacao: 'OK',
    tomador: { nome: ctx.cliente, cnpj: ctx.cnpj, endereco: 'Av. Brigadeiro Faria Lima, 3732', municipio: 'São Paulo - SP' },
    itens: [{ qtd: 1, descricao: 'Serviços de consultoria tributária', unitario: ctx.valorBrutoNf, subtotal: ctx.valorBrutoNf }],
    referencia: ctx.referencia, vencimento: '10/12/2026', valorServicos: ctx.valorBrutoNf,
    cancelada: null
  });
}
