// Monta a demanda (e-mail do Gerente/Sócio) de cada serviço: corpo completo + MÚLTIPLOS
// anexos PDF reais exigidos por serviço. Conteúdo gerado por IA (Gemini) com fallback offline.
import { getService } from './catalog.js';
import { gerarCorpoDemanda, randomActors } from './ai.js';
import * as docs from './pdf/docs.js';
import { gerarNfsePdf } from './pdf/nfse.js';
import { getDb, nextSequence } from './db.js';
import { garantirCliente } from './seed.js';
import {
  CLIENTES, INDUSTRIAS, SOCIOS, GERENTES, EMPRESAS_SEED, FILIAIS, CENTROS_CUSTO,
  BUSINESS_UNITS, LOS, SUBLOS, pick, pickSemRepetir
} from './seed-data.js';

function opp18() {
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let s = '006';
  for (let i = 0; i < 15; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s.slice(0, 18);
}
function moneyVal() { return 50000 + Math.floor(Math.random() * 400000); }
function tel() { const n = () => Math.floor(Math.random() * 10); return `(11) 9${n()}${n()}${n()}${n()}-${n()}${n()}${n()}${n()}`; }
function emailDe(nome, dominio) { return nome.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.') + '@' + dominio; }
function dominioDe(cliente) { return cliente.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').slice(0, 12) + '.com.br'; }
function dataFutura(dias) { const d = new Date(Date.now() + dias * 86400000); return d.toLocaleDateString('pt-BR'); }
function empresaDoCodigo(codigo) { const m = String(codigo || '').match(/^PC\.(\d{3})\./); return m ? '0' + m[1] : null; }
function filialComUf(f) {
  const mapa = { 'São Paulo': 'São Paulo - SP', 'Rio de Janeiro': 'Rio de Janeiro - RJ', 'Belo Horizonte': 'Belo Horizonte - MG', 'Campinas': 'Campinas - SP', 'Curitiba': 'Curitiba - PR', 'Ribeirão Preto': 'Ribeirão Preto - SP', 'Porto Alegre': 'Porto Alegre - RS', 'Brasília': 'Brasília - DF', 'Recife': 'Recife - PE' };
  return mapa[f] || (/-\s*[A-Z]{2}$/.test(f) ? f : f + ' - SP');
}

// Escopo de horas por categoria (para a Seção 5 da Pricing Tool).
function escopoHoras() {
  return {
    'Partner': 8 + Math.floor(Math.random() * 10),
    'Director': 15 + Math.floor(Math.random() * 20),
    'Manager': 30 + Math.floor(Math.random() * 40),
    'Senior Associate': 80 + Math.floor(Math.random() * 120),
    'Associate': 120 + Math.floor(Math.random() * 160)
  };
}

// Reaproveita projetos/PEPs já cadastrados quando o serviço depende de um existente.
function pickExistingProjeto() {
  const db = getDb();
  return db.prepare("SELECT * FROM projetos_peps WHERE situacao='Ativo' ORDER BY RANDOM() LIMIT 1").get();
}

export async function gerarDemanda(servicoId) {
  const servico = getService(servicoId);
  if (!servico) throw new Error('Serviço inválido');
  const a = randomActors();

  // Sorteio sem repetir os últimos 5 (cliente/sócio/gerente).
  const cli = pickSemRepetir('cliente', CLIENTES);
  const socio = pickSemRepetir('socio', SOCIOS);
  const gerente = pickSemRepetir('gerente', GERENTES);
  const ind = INDUSTRIAS[cli.ind] || INDUSTRIAS[0];
  const empresa = pick(EMPRESAS_SEED);
  const filial = pick(FILIAIS);
  const existente = pickExistingProjeto();
  const dominio = dominioDe(cli.nome);
  const moeda = Math.random() > 0.8 ? 'USD' : 'BRL';
  const parcelas = pick([1, 2, 3, 6, 12]);
  const prazoPag = pick([30, 45, 60, 90]);
  const inicio = new Date(Date.now() + 7 * 86400000);
  const fim = new Date(inicio.getTime() + (30 + parcelas * 30) * 86400000);

  const ctx = {
    cliente: cli.nome,
    cnpj: cli.cnpj,
    grupoEconomico: cli.grupo,
    industriaCod: ind.cod, industriaDesc: ind.desc,
    socio, gerente,
    los: pick(LOS), subLos: pick(SUBLOS), businessUnit: pick(BUSINESS_UNITS),
    empresaContratada: empresa.rotulo, escritorio: filial,
    municipioPagador: filial, interTerritory: Math.random() > 0.7 ? 'Sim' : 'Não',
    clienteNetworkMesmo: Math.random() > 0.5 ? 'Sim' : 'Não',
    bpNetwork: 'BP-' + (100000 + Math.floor(Math.random() * 899999)),
    contatoNome: a.gerente, contatoEmail: emailDe(a.gerente, dominio),
    apNome: 'Financeiro ' + cli.nome.split(' ')[0], apEmail: 'financeiro@' + dominio, apTelefone: tel(),
    opportunityId: opp18(),
    oppLineItem: String(100000 + Math.floor(Math.random() * 899999)),
    valorProposta: moneyVal(),
    projeto: existente?.codigo, pep: existente?.codigo,
    numeroNf: String(140 + Math.floor(Math.random() * 3)).padStart(7, '0'),
    valorBrutoNf: moneyVal(),
    centroCusto: pick(CENTROS_CUSTO),
    perfil: 'PC', overrun: Math.random() > 0.5 ? 'Sim' : 'Não',
    despesasIncluidas: Math.random() > 0.5 ? 'Sim' : 'Não',
    impostosIncluidos: Math.random() > 0.5 ? 'Sim' : 'Não',
    moeda, parcelas, ultimaAtreladaEntrega: Math.random() > 0.5 ? 'Sim' : 'Não',
    prazoPagamento: prazoPag + ' dias',
    dataInicio: inicio.toLocaleDateString('pt-BR'), dataFim: fim.toLocaleDateString('pt-BR'),
    horas: escopoHoras(),
    dataHora: new Date().toLocaleString('pt-BR'),
    referencia: `Proposta ${new Date().getFullYear()}/${servicoId}`,
    linkSalesforce: `https://crm.corp/opp/${opp18()}`,
    linkRisk: `https://risk.corp/proc/${cli.nome.replace(/\s/g, '')}`
  };

  // ---- Dados de FATURAMENTO (Serviço 06/07): projeto e PEP distintos + campos do modal ----
  // Usa um projeto existente coerente (com empresa/filial) quando houver; senão gera um par válido.
  const existenteProj = (existente && existente.codigo && existente.codigo.includes('-B.'))
    ? existente
    : (existente && existente.codigo ? { ...existente, codigo: existente.codigo } : null);
  const baseProjeto = (existenteProj && existenteProj.codigo) ? existenteProj.codigo.split('-B.')[0] : `PC.${String(8).padStart(3, '0')}.${String(600000 + Math.floor(Math.random() * 99999)).padStart(7, '0')}`;
  const pepCompleto = (existenteProj && existenteProj.codigo && existenteProj.codigo.includes('-B.')) ? existenteProj.codigo : `${baseProjeto}-B.${String(1 + Math.floor(Math.random() * 3)).padStart(3, '0')}`;
  const empFaturamento = empresaDoCodigo(baseProjeto) || empresa.codigo;
  const filialFaturamento = (existenteProj && existenteProj.escritorio) || filial;
  Object.assign(ctx, {
    projeto: baseProjeto,
    pep: pepCompleto,
    entity: `${empFaturamento} - ${empFaturamento === '0001' ? 'Auditores' : (empFaturamento === '0012' ? 'Consultoria Empresarial' : 'Serviços')}`,
    empresaEmissora: empFaturamento,
    escritorioEmissor: filialFaturamento,
    escritorioFaturamento: `${empFaturamento} - ${filialComUf(filialFaturamento)}`,
    bpCliente: 'BP-' + (900000 + Math.floor(Math.random() * 99999)),
    fundoInvestimento: 'Não',
    clientePagadorMesmo: 'Sim',
    tipoCobranca: 'Honorários',
    tipoFatura: 'Nota de Honorários',
    emailGerente: emailDe(gerente, 'corp.com.br'),
    codigoServico: pick(['17.01 - Assessoria ou consultoria de qualquer natureza', '01.07 - Suporte técnico', '17.14 - Advocacia', '17.19 - Contabilidade']),
    dataEmissaoNF: new Date(Date.now() + 2 * 86400000).toLocaleDateString('pt-BR'),
    dataVencimentoNF: new Date(Date.now() + (2 + prazoPag) * 86400000).toLocaleDateString('pt-BR'),
    historicoNF: `Honorários referentes aos serviços prestados conforme contrato ${ctx.referencia}.`,
    exigePedidoCompra: Math.random() > 0.5 ? 'Sim' : 'Não',
    numeroPO: 'PO-' + (100000 + Math.floor(Math.random() * 899999)),
    exigePortalNfe: Math.random() > 0.6 ? 'Sim' : 'Não',
    apTelefoneNF: tel(), contatoTelefoneNF: tel()
  });

  // Auto-cadastro contínuo: grava o cliente desta demanda na base (tamborzinhos).
  garantirCliente({ nome: cli.nome, cnpj: cli.cnpj, grupo: cli.grupo, socio, gerente, los: ctx.los, escritorio: filial });

  const attachments = await anexosPorServico(servicoId, ctx);
  const corpo = await gerarCorpoDemanda({ servico, ctx, actors: a, anexos: attachments.map(x => x.filename) });

  return {
    servico, actors: a, ctx,
    subject: `${servico.caminhoNome} - ${cli.nome}`,
    body: corpo,
    attachments
  };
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
        A('Autorizacao_Faturamento_Gerente.pdf', await docs.docGenerico(ctx, { titulo: 'Autorização de Faturamento (Nota de Honorários)', subtitulo: `Cliente: ${ctx.cliente}`, linhas: [
          ['Entity / Empresa', ctx.entity], ['Escritório / Filial', ctx.escritorioFaturamento],
          ['Gerente Responsável', ctx.gerente], ['E-mail do Gerente', ctx.emailGerente], ['Sócio Responsável', ctx.socio],
          ['LoS / Sub-LoS', `${ctx.los} / ${ctx.subLos}`],
          ['Número do Projeto', ctx.projeto], ['Número do PEP', ctx.pep],
          ['Número do Cliente (BP)', ctx.bpCliente], ['Razão Social', ctx.cliente],
          ['Código de Serviços', ctx.codigoServico], ['Moeda', ctx.moeda],
          ['Data de Emissão', ctx.dataEmissaoNF], ['Data de Vencimento', ctx.dataVencimentoNF],
          ['Valor BRUTO', 'R$ ' + ctx.valorBrutoNf.toLocaleString('pt-BR')],
          ['Histórico da Nota', ctx.historicoNF]
        ] })),
        A('Pedido_Compra_PO_Cliente.pdf', await docs.docGenerico(ctx, { titulo: 'Pedido de Compra (PO)', subtitulo: ctx.cliente, linhas: [
          ['Número do PO', ctx.numeroPO], ['Cliente', ctx.cliente], ['CNPJ', ctx.cnpj],
          ['Valor', 'R$ ' + ctx.valorBrutoNf.toLocaleString('pt-BR')], ['Moeda', ctx.moeda],
          ['Exige PO?', ctx.exigePedidoCompra], ['Exige cadastro NFe no Portal?', ctx.exigePortalNfe]
        ] })),
        A('Documento_ISA_Dados_Fiscais.pdf', await docs.docGenerico(ctx, { titulo: 'Documento ISA — Dados Fiscais', subtitulo: ctx.cliente, linhas: [
          ['Razão Social', ctx.cliente], ['CNPJ', ctx.cnpj], ['Número do Cliente (BP)', ctx.bpCliente],
          ['Inscrição Municipal', '123456-7'], ['Código de Serviço (LC 116)', ctx.codigoServico],
          ['Escritório Emissor', ctx.escritorioFaturamento], ['Entity', ctx.entity],
          ['Contato Contas a Pagar', `${ctx.apNome} — ${ctx.apEmail} — ${ctx.apTelefone}`]
        ] }))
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
