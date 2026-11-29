// Geração do corpo das demandas (e-mail humanizado do Gerente/Sócio ao PMO).
// Com chave Gemini: redige com IA. Sem chave: template local humanizado por blocos.
import { getConfig } from './config.js';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent';

const NOMES_GERENTES = ['Ana Beatriz Moraes', 'Carlos Henrique Dias', 'Fernanda Rocha', 'Rafael Antunes', 'Juliana Prado'];
const NOMES_SOCIOS = ['Roberto Nogueira', 'Patrícia Villela', 'Marcelo Tavares', 'Letícia Camargo'];

export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

export function randomActors() {
  const ehSocio = Math.random() > 0.5;
  return {
    gerente: pick(NOMES_GERENTES),
    socio: pick(NOMES_SOCIOS),
    assinatura: ehSocio ? 'Sócio Responsável • Área Técnica' : 'Gerente de Projetos • Consultoria & Operações'
  };
}

function brl(v) { return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR'); }

export async function gerarCorpoDemanda({ servico, ctx, actors, anexos = [] }) {
  const cfg = getConfig();
  if (cfg.gemini && cfg.gemini.apiKey) {
    try {
      const res = await fetch(`${GEMINI_URL}?key=${cfg.gemini.apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: montarPrompt(servico, ctx, actors, anexos) }] }] })
      });
      if (res.ok) {
        const j = await res.json();
        const text = j?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return text.trim();
      }
    } catch (_) { /* cai no offline */ }
  }
  return corpoHumanizado(servico, ctx, actors, anexos);
}

function montarPrompt(servico, ctx, a, anexos) {
  return [
    'Escreva um e-mail corporativo natural, em primeira pessoa, de um gerente/sócio para o colega Samuel do PMO.',
    'Tom humano e cordial (como um colega escrevendo), em PARÁGRAFOS organizados por blocos — NÃO use listas com bolinhas (•) soltas de dezenas de itens.',
    'Comece com "Olá Samuel, tudo bem?" e explique em 1-2 frases o que fechou e o que precisa.',
    `Serviço solicitado: ${servico.nome} (${servico.caminhoNome}).`,
    `Remetente: ${a.gerente}, cargo "${a.assinatura}". NÃO mencione "PwC".`,
    'Depois do contexto, organize os dados em pequenos blocos com subtítulo (ex.: "Dados da área", "Cliente", "Projeto/Salesforce/Risk", "Equipe e horas", "Condições de faturamento"), cada bloco em frases/linhas curtas e legíveis.',
    'INCLUA TODOS estes dados (não invente, use exatamente estes valores): ' + JSON.stringify(dadosCompletos(servico, ctx), null, 2),
    'No final, cite os documentos anexos: ' + (anexos.join(', ') || 'nenhum') + ', e encerre cordialmente assinando com nome e cargo.',
    'Não inclua nota de rodapé automática nem a palavra "treinamento".'
  ].join('\n');
}

// Valor realista para cada campo do modal (para o bloco "Dados da Solicitação").
function valorCampo(key, ctx) {
  const v = ctx[key];
  if (v !== undefined && v !== null && v !== '') {
    if (/valor|honorario|bruto/i.test(key) && typeof v === 'number') return brl(v);
    return v;
  }
  const map = {
    los: ctx.los, subLos: ctx.subLos, escritorio: ctx.escritorio, escritorioGerente: ctx.escritorio,
    cliente: ctx.cliente, nomeCliente: ctx.cliente, cnpj: ctx.cnpj,
    socio: ctx.socio, socioPrincipal: ctx.socio, socioPep: ctx.socio, socioPepApoio: ctx.socio,
    gerente: ctx.gerente, gerentePrincipal: ctx.gerente, gerentePepApoio: ctx.gerente,
    numeroProjeto: ctx.projeto, numeroPep: ctx.pep, codigoPep: ctx.pep, pep: ctx.pep,
    projetoPrincipal: ctx.pep, projetoOriginal: ctx.pep, elementoCustoPep: ctx.pep, codigoElementoPep: ctx.pep,
    numeroCliente: ctx.bpCliente, bp: ctx.bpCliente,
    centroCusto: ctx.centroCusto, novoCentroCusto: ctx.centroCusto,
    emailNotificacao: ctx.contatoEmail, emailDestinatario: ctx.contatoEmail, emailCliente: ctx.contatoEmail,
    valorDespesa: ctx.valorBrutoNf, valorBaixar: ctx.valorBrutoNf, valorBrutoNf: ctx.valorBrutoNf, valorTransferido: ctx.valorBrutoNf,
    moeda: ctx.moeda, dataEmissao: ctx.dataEmissaoNF, dataVencimento: ctx.dataVencimentoNF, dataEmissaoNf: ctx.dataEmissaoNF,
    numeroNf: ctx.numeroNf, historico: ctx.historicoNF, justificativa: 'Conforme alinhamento entre as áreas.',
    motivo: 'Correção cadastral', motivoCancelamento: 'Erro nos dados do tomador', motivoReabertura: 'Faturamento de parcela residual',
    novoEscritorio: ctx.escritorio, prazoLimite: ctx.dataFim
  };
  if (map[key] !== undefined && map[key] !== null && map[key] !== '') {
    const mv = map[key];
    if (/valor|honorario|bruto/i.test(key) && typeof mv === 'number') return brl(mv);
    return mv;
  }
  // checkboxes do modal -> "Sim"; selects -> primeiro valor plausível
  return '—';
}

// Bloco com 100% dos campos do modal do serviço (fonte: catalog.fields).
function dadosSolicitacao(servico, ctx) {
  const out = {};
  (servico.fields || []).forEach(f => {
    if (f.type === 'checkbox') { out[f.label] = 'Sim'; return; }
    const val = valorCampo(f.key, ctx);
    out[f.label] = (val === '—' && f.options && f.options.length) ? f.options.find(o => !/selecione|automático/i.test(o)) || f.options[0] : val;
  });
  return out;
}

// Monta o conjunto de dados relevantes por serviço (usado no prompt e no template).
function dadosCompletos(servico, ctx) {
  const id = servico.id;
  const d = {};
  // Área/empresa (todas as demandas)
  d.area = { LoS: ctx.los, 'Sub-LoS': ctx.subLos, 'Business Unit': ctx.businessUnit, 'Empresa Contratada': ctx.empresaContratada, 'Escritório Contratado': ctx.escritorio };
  // Cliente
  d.cliente = {
    'Razão Social': ctx.cliente, CNPJ: ctx.cnpj, 'Grupo Econômico': ctx.grupoEconomico,
    'Município Pagador': ctx.municipioPagador, 'Cliente Network é o mesmo?': ctx.clienteNetworkMesmo,
    'BP Network': ctx.bpNetwork, 'Inter-territory?': ctx.interTerritory,
    'Indústria': `${ctx.industriaCod} - ${ctx.industriaDesc}`,
    'Contato Principal': `${ctx.contatoNome} (${ctx.contatoEmail})`,
    'Contas a Pagar': `${ctx.apEmail} / ${ctx.apTelefone}`
  };
  if ([1, 2, 3, 4].includes(id)) {
    d.projeto = {
      'Opportunity ID (18)': ctx.opportunityId, 'OPP Line Item': ctx.oppLineItem,
      'Link Salesforce': ctx.linkSalesforce, 'Link/Status Risk': ctx.linkRisk + ' (Concluído/Aprovado)',
      'Centro de Custo': ctx.centroCusto, Perfil: ctx.perfil, Overrun: ctx.overrun,
      'Despesas incluídas?': ctx.despesasIncluidas, 'Impostos incluídos?': ctx.impostosIncluidos
    };
    if (ctx.projeto) d.projeto['Projeto/PEP de referência'] = ctx.pep || ctx.projeto;
    d.horas = ctx.horas;
    d.faturamento = {
      'Valor Bruto': brl(ctx.valorProposta), Moeda: ctx.moeda, 'Prazo de pagamento': ctx.prazoPagamento,
      'Início': ctx.dataInicio, 'Fim': ctx.dataFim, 'Parcelas': ctx.parcelas,
      'Última parcela atrelada à entrega?': ctx.ultimaAtreladaEntrega
    };
  }
  if (id === 6) {
    // Todos os campos exatos do modal "BS FIN - Faturamento de Nota de Honorários_New".
    d.faturamentoEmpresa = {
      'Entity / Empresa Contratada': ctx.entity || ctx.empresaContratada,
      'Escritório / Filial Contratada': ctx.escritorioFaturamento || ctx.escritorioEmissor,
      'É fundo de Investimento?': ctx.fundoInvestimento || 'Não',
      'Cliente pagador é o mesmo da abertura?': ctx.clientePagadorMesmo || 'Sim',
      'Tipo de Cobrança': ctx.tipoCobranca || 'Honorários',
      'Tipo de Fatura': ctx.tipoFatura || 'Nota de Honorários'
    };
    d.faturamentoPwc = {
      'Gerente Responsável': ctx.gerente, 'E-mail do Gerente': ctx.emailGerente || ctx.contatoEmail,
      'Escritório do Gerente': ctx.escritorioEmissor || ctx.escritorio, 'Sócio Responsável': ctx.socio,
      'LoS': ctx.los, 'Sub-LoS': ctx.subLos
    };
    d.faturamentoProjeto = {
      'Número do Projeto': ctx.projeto, 'Número do PEP': ctx.pep,
      'Número do Cliente (BP)': ctx.bpCliente, 'Razão Social': ctx.cliente,
      'Código de Serviços (LC 116)': ctx.codigoServico, 'Moeda do Faturamento': ctx.moeda
    };
    d.faturamentoProgramacao = {
      'Data de Emissão': ctx.dataEmissaoNF, 'Data de Vencimento': ctx.dataVencimentoNF,
      'Valor BRUTO': brl(ctx.valorBrutoNf), 'Histórico da Nota': ctx.historicoNF
    };
    d.faturamentoContatos = {
      'Contato NF - Nome': ctx.contatoNome, 'Contato NF - Telefone': ctx.contatoTelefoneNF, 'Contato NF - E-mail': ctx.contatoEmail,
      'Contas a Pagar - Nome': ctx.apNome, 'Contas a Pagar - Telefone': ctx.apTelefone, 'Contas a Pagar - E-mail': ctx.apEmail
    };
    d.faturamentoComplementar = {
      'Cliente exige Pedido de Compra?': ctx.exigePedidoCompra + (ctx.exigePedidoCompra === 'Sim' ? ' (PO ' + ctx.numeroPO + ')' : ''),
      'Cliente exige cadastro da NFe no Portal?': ctx.exigePortalNfe
    };
  }
  if (id === 7) {
    d.faturamentoNF = {
      'Número do Projeto': ctx.projeto, 'Código do PEP': ctx.pep,
      'Valor Bruto': brl(ctx.valorBrutoNf), Moeda: ctx.moeda, 'Histórico': ctx.historicoNF || 'Reembolso de despesas.',
      'Contato p/ NF': `${ctx.contatoNome} (${ctx.contatoEmail})`
    };
  }
  if ([9, 10].includes(id)) {
    d.nota = { 'Nº da NF original': ctx.numeroNf, 'Número do Projeto': ctx.projeto || 'PC.008.0004125', 'Código do PEP': ctx.pep || 'PC.008.0004125-B.001', 'Valor Bruto': brl(ctx.valorBrutoNf) };
  }
  // Bloco com 100% dos campos do modal do serviço (garante que NENHUM e-mail seja genérico).
  // Para 06 já existem os blocos de faturamento detalhados; evita duplicar.
  if (id !== 6) d.solicitacao = dadosSolicitacao(servico, ctx);
  return d;
}

// Frase de abertura por serviço.
function aberturaServico(id, ctx) {
  const c = ctx.cliente;
  const m = {
    1: `Fechamos uma oportunidade com a ${c} e preciso da sua ajuda para elaborar a Pricing Tool e montar a proposta comercial.`,
    2: `Fechamos a proposta com a ${c} e já concluímos as etapas de Risk e Salesforce. Preciso que você elabore a Pricing Tool e abra o Projeto Cobrável conforme os dados abaixo.`,
    3: `Preciso abrir um PEP Apoio vinculado ao nosso projeto da ${c}, conforme a divisão de escopo que combinamos entre os sócios.`,
    4: `Identificamos uma divergência cadastral no PEP da ${c} e precisamos abrir um PEP Espelho para corrigir (sem mudar escopo nem valores).`,
    5: `Preciso de um ajuste cadastral no projeto da ${c}. Já tenho a aprovação formal, segue tudo em anexo.`,
    6: `Chegou a hora de faturar o projeto da ${c}. Pode emitir a Nota de Honorários conforme a programação abaixo?`,
    7: `Temos despesas reembolsáveis no projeto da ${c} para cobrar. Pode emitir a Nota de Débito conforme o relatório em anexo?`,
    8: `Preciso baixar uma despesa (Write Off) do projeto da ${c}. Segue a justificativa e a aprovação de exceção.`,
    9: `Precisamos cancelar uma Nota Fiscal da ${c}. Seguem a NF original e a aprovação formal do cancelamento.`,
    10: `Saiu uma Nota Fiscal da ${c} com um dado a corrigir. Pode emitir a Carta de Correção? Não muda valores nem tributos.`,
    11: `O trabalho da ${c} foi concluído e o financeiro está zerado. Pode encerrar o projeto/PEP? Segue a aprovação do sócio.`,
    12: `Preciso reabrir o PEP da ${c} para alguns lançamentos remanescentes. Segue a justificativa e a aprovação do sócio.`,
    13: `Preciso atualizar o cadastro da entidade ${c}. Segue o CES Template preenchido e o cartão CNPJ.`,
    14: `Preciso do apoio para a homologação/cadastro junto à ${c}. Segue a documentação exigida.`
  };
  return m[id] || `Preciso do seu apoio com o processo "${ctx.servicoNome || ''}" para a ${c}.`;
}

function bloco(titulo, pares) {
  const linhas = Object.entries(pares)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}: ${v}`);
  if (!linhas.length) return '';
  return `${titulo}\n` + linhas.join('\n');
}

function corpoHumanizado(servico, ctx, a, anexos) {
  const d = dadosCompletos(servico, ctx);
  const partes = [];
  partes.push('Olá Samuel, tudo bem?');
  partes.push(aberturaServico(servico.id, ctx));

  // Bloco 1 obrigatório: Dados da área e Cliente (empresa/escritório/LoS/Sub-LoS + razão social/CNPJ/BP/sócio/gerente).
  const areaCliente = {
    'Empresa Contratada': ctx.empresaContratada, 'Escritório': ctx.escritorio,
    'LoS': ctx.los, 'Sub-LoS': ctx.subLos,
    'Razão Social': ctx.cliente, 'CNPJ': ctx.cnpj, 'BP do Cliente': ctx.bpCliente,
    'Sócio Responsável': ctx.socio, 'Gerente Responsável': ctx.gerente
  };
  partes.push(bloco('— Dados da área e Cliente —', areaCliente));
  // Bloco 2 obrigatório: Dados da Solicitação (100% dos campos do modal do serviço).
  if (d.solicitacao) partes.push(bloco(`— Dados da Solicitação (${servico.nome}) —`, d.solicitacao));
  if (d.projeto) partes.push(bloco('— Projeto / Salesforce / Risk —', d.projeto));
  // Serviço 06: todos os blocos do modal de faturamento.
  if (d.faturamentoEmpresa) partes.push(bloco('— Entity / Empresa e Escritório Emissor —', d.faturamentoEmpresa));
  if (d.faturamentoPwc) partes.push(bloco('— Informações PwC —', d.faturamentoPwc));
  if (d.faturamentoProjeto) partes.push(bloco('— Informações do Projeto —', d.faturamentoProjeto));
  if (d.faturamentoProgramacao) partes.push(bloco('— Programação do Faturamento —', d.faturamentoProgramacao));
  if (d.faturamentoContatos) partes.push(bloco('— Contatos (NF e Contas a Pagar) —', d.faturamentoContatos));
  if (d.faturamentoComplementar) partes.push(bloco('— Informações Complementares —', d.faturamentoComplementar));
  if (d.faturamentoNF) partes.push(bloco('— Faturamento —', d.faturamentoNF));
  if (d.nota) partes.push(bloco('— Nota Fiscal —', d.nota));
  if (d.horas) {
    const h = Object.entries(d.horas).map(([cat, hrs]) => `${cat}: ${hrs}h`).join(', ');
    partes.push('— Equipe e horas estimadas (para a Pricing Tool) —\n' + h);
  }
  if (d.faturamento) partes.push(bloco('— Condições de faturamento (para a Pricing Tool) —', d.faturamento));

  if (anexos.length) {
    partes.push('Deixei anexados os documentos de apoio: ' + anexos.join(', ') + '.');
  }
  partes.push('Qualquer dúvida me chama. Obrigado desde já!');
  partes.push(`Abraço,\n${a.gerente}\n${a.assinatura}`);

  return partes.filter(Boolean).join('\n\n');
}
