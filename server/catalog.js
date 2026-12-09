// Catálogo central dos 14 serviços do PMO.
// Cada serviço define sua posição na árvore Produto > Processo > Módulo > Caminho
// e a lista de campos do formulário modal específico.
//
// tipos de campo: text | textarea | select | date | checkbox | number | money | lookup
// lookup = campo de código com tamborzinho (consulta) + borracha (limpar).
import { ESCRITORIOS_OFICIAIS } from './escritorios-oficiais.js';

// Opções oficiais de Escritório (formato "PREFIXO SIGLA") compartilhadas pelos formulários.
const ESCRITORIOS_OPCOES = ESCRITORIOS_OFICIAIS.map(e => e.escritorio);

// Opções de "Escritório de Faturamento / Empresa" no formato oficial "CÓDIGO - Cidade - UF"
// (código da entidade legal emissora + cidade/UF da filial). Substitui as opções legadas fixas.
const ESCRITORIOS_FATURAMENTO = ['Selecione uma Opção'].concat(
  [...new Map(ESCRITORIOS_OFICIAIS.map(e => {
    const rot = `${e.empresaCodigo} - ${e.cidade} - ${e.uf}`;
    return [rot, rot];
  })).keys()]
);

export const SERVICES = [
  {
    id: 1,
    nome: '01. Apoio na Elaboração de Propostas',
    caminhoNome: 'Apoio na Elaboração de Propostas',
    produto: 'PMO / Apoio Administrativo',
    processo: 'Propostas e Documentação',
    modulo: 'Propostas Comerciais',
    modalTitulo: 'Apoio na Elaboração de Propostas',
    pricing: true,
    fields: [
      { key: 'socio', label: 'Sócio Responsável', type: 'lookup', required: true },
      { key: 'gerente', label: 'Gerente Responsável', type: 'lookup', required: true },
      { key: 'los', label: 'LoS', type: 'select', required: true, options: ['TAX', 'ASSURANCE', 'ADVISORY', 'IFS'] },
      { key: 'subLos', label: 'Sub-LoS', type: 'select', required: true, options: ['TAX TAXES', 'TAX TLS', 'ASR AUDIT', 'ADV DEALS'] },
      { key: 'escritorio', label: 'Escritório', type: 'select', required: true, options: ESCRITORIOS_OPCOES },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'escopo', label: 'Escopo Resumido', type: 'textarea', required: true },
      { key: 'premissas', label: 'Premissas e Entregáveis', type: 'textarea', required: true },
      { key: 'honorarios', label: 'Honorários Estimados', type: 'money', required: true },
      { key: 'prazo', label: 'Prazo de Entrega', type: 'date', required: true },
      { key: 'chkLgpd', label: 'Cláusula LGPD', type: 'checkbox', required: true },
      { key: 'chkConfid', label: 'Confidencialidade', type: 'checkbox', required: true },
      { key: 'chkResp', label: 'Responsabilidades', type: 'checkbox', required: true },
      { key: 'chkTemplate', label: 'Template Institucional', type: 'checkbox', required: true }
    ]
  },
  {
    id: 2,
    nome: '02. Abertura de Projeto Cobrável',
    caminhoNome: 'Cadastro de projeto cobrável',
    produto: 'BS Finanças',
    processo: 'Projeto Cobrável',
    modulo: 'Criação de Projetos e/ou Peps',
    modalTitulo: 'BS FIN - Cadastro de Projeto Cobrável_New',
    pricing: true,
    fields: [
      // Bloco 1 — Informações PwC (todos com tamborzinho + borracha).
      { key: 'los', label: 'LoS', type: 'lookup', required: true, group: 'Informações PwC' },
      { key: 'subLos', label: 'Sub-LoS', type: 'lookup', required: true, group: 'Informações PwC' },
      { key: 'escritorioGerente', label: 'Escritório do Gerente Responsável', type: 'lookup', required: true, group: 'Informações PwC' },
      { key: 'gerente', label: 'Gerente Responsável', type: 'lookup', required: true, group: 'Informações PwC' },
      // Bloco 2 — Informações do Projeto. Tipo de Projeto = select Novo/Existente (com aviso AUDIT ao escolher "Novo").
      { key: 'tipoProjeto', label: 'Tipo de Projeto', type: 'select', required: true, options: ['Selecione uma Opção', 'Novo', 'Existente'], group: 'Informações do Projeto', reveal: 'avisoAudit', revealOn: 'Novo' },
      { key: 'avisoAudit', type: 'info', group: 'Informações do Projeto', hidden: true,
        html: 'AS. Para projetos de AUDIT não recorrentes – "NOVO" (A000 e A003), é obrigatório preencher o formulário de classificação e anexar o PDF do formulário preenchido a este chamado.',
        link: { text: 'Classificação do Cliente e Rotação Audit – Preencher o formulário', href: 'https://sites.google.com/pwc.com/one-sdc-brasil/bst/classificacao-audit' } },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true, group: 'Informações do Projeto' },
      { key: 'socio', label: 'Sócio Responsável', type: 'lookup', required: true, group: 'Informações do Projeto' },
      // Bloco 3 — Informações Complementares (Observações + texto fixo em negrito).
      { key: 'observacoes', label: 'Observações', type: 'textarea', required: false, group: 'Informações Complementares' },
      { key: 'textoAnexosObrig', type: 'info', group: 'Informações Complementares', strong: true,
        html: 'Anexar ao chamado: Proposta/Contrato assinado ou Minuta + Aceite formal do cliente e Tela do Acceptance Summary Aprovada. Aceite formal entre as áreas (caso trabalho de suporte a Auditoria).' }
    ],
    instrucao: 'Anexar ao chamado: Proposta/Contrato assinado ou Minuta + Aceite formal do cliente e Tela do Acceptance Summary Aprovada. Aceite formal entre as áreas (caso trabalho de suporte a Auditoria).'
  },
  {
    id: 3,
    nome: '03. Abertura de PEP Apoio',
    caminhoNome: 'Cadastro peps apoio',
    produto: 'BS Finanças',
    processo: 'Projeto Cobrável',
    modulo: 'Criação de Projetos e/ou Peps',
    modalTitulo: 'BS FIN - Cadastro de PEP Apoio',
    pricing: true,
    fields: [
      { key: 'projetoPrincipal', label: 'Código do Projeto/PEP Principal', type: 'lookup', required: true, placeholder: 'PC.XXX.XXXXXXX-B.XXX' },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'socioPrincipal', label: 'Sócio Principal', type: 'lookup', required: true },
      { key: 'gerentePrincipal', label: 'Gerente Principal', type: 'lookup', required: true },
      { key: 'valorTransferido', label: 'Valor a ser Transferido', type: 'money', required: true },
      { key: 'justificativa', label: 'Justificativa da Divisão', type: 'textarea', required: true },
      { key: 'centroCusto', label: 'Centro de Custo', type: 'lookup', required: true },
      { key: 'escritorio', label: 'Escritório', type: 'select', required: true, options: ESCRITORIOS_OPCOES },
      { key: 'los', label: 'LoS', type: 'select', required: true, options: ['TAX', 'ASSURANCE', 'ADVISORY', 'IFS'] },
      { key: 'subLos', label: 'Sub-LoS', type: 'select', required: true, options: ['TAX TAXES', 'TAX TLS', 'ASR AUDIT'] },
      { key: 'gerentePepApoio', label: 'Gerente PEP Apoio', type: 'lookup', required: true },
      { key: 'socioPepApoio', label: 'Sócio PEP Apoio', type: 'lookup', required: true }
    ]
  },
  {
    id: 4,
    nome: '04. Abertura de PEP Espelho',
    caminhoNome: 'Cadastro PEP Espelho',
    produto: 'BS Finanças',
    processo: 'Projeto Cobrável',
    modulo: 'Criação de Projetos e/ou Peps',
    modalTitulo: 'BS FIN - Cadastro de PEP Espelho',
    pricing: false,
    fields: [
      { key: 'projetoOriginal', label: 'Código do Projeto/PEP Original', type: 'lookup', required: true },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'socio', label: 'Sócio', type: 'lookup', required: true },
      { key: 'gerente', label: 'Gerente', type: 'lookup', required: true },
      { key: 'motivo', label: 'Motivo da Substituição', type: 'select', required: true, options: ['Correção de Escritório', 'Centro de Custo', 'Outro'] },
      { key: 'novoEscritorio', label: 'Novo Escritório', type: 'select', required: true, options: ESCRITORIOS_OPCOES },
      { key: 'novoCentroCusto', label: 'Novo Centro de Custo', type: 'lookup', required: true },
      { key: 'los', label: 'LoS', type: 'select', required: true, options: ['TAX', 'ASSURANCE', 'ADVISORY', 'IFS'] },
      { key: 'subLos', label: 'Sub-LoS', type: 'select', required: true, options: ['TAX TAXES', 'TAX TLS', 'ASR AUDIT'] }
    ],
    alerta: 'O PEP Espelho substitui um PEP original para correção cadastral e não deve ser utilizado para incluir novos escopos ou valores (para isso, abra um PEP Apoio). Após a abertura, orientar a transferência dos lançamentos e encerrar o PEP anterior.'
  },
  {
    id: 5,
    nome: '05. Alterações e Atualizações de Projetos',
    caminhoNome: 'Alteração de Projeto Cobrável',
    produto: 'BS Finanças',
    processo: 'Projeto Cobrável',
    modulo: 'Alterações/Atualizações',
    modalTitulo: 'BS FIN - Alteração de Projeto Cobrável',
    pricing: false,
    fields: [
      // Informações PwC
      { key: 'gerente', label: 'Gerente Responsavel', type: 'lookup', required: true, group: 'Informações PwC' },
      { key: 'los', label: 'LoS', type: 'lookup', group: 'Informações PwC', w: '230px' },
      { key: 'subLos', label: 'Sub-LoS', type: 'lookup', group: 'Informações PwC' },
      { key: 'function', label: 'Fuction', type: 'text', group: 'Informações PwC' },
      { key: 'escritorio', label: 'Escritorio', type: 'lookup', required: true, group: 'Informações PwC' },
      // Informações do Projeto (ordem exata do portal: "Atual" seguido da pergunta "Alteração ...?" + ☐ Sim)
      { key: 'numeroProjeto', label: 'Numero do Projeto', type: 'lookup', required: true, group: 'Informações do Projeto', w: '220px' },
      { key: 'pep', label: 'Pep', type: 'lookup', required: true, group: 'Informações do Projeto' },
      { key: 'tipoServico', label: 'Tipo de Serviço', type: 'text', group: 'Informações do Projeto' },
      { key: 'bp', label: 'BP', type: 'lookup', required: true, group: 'Informações do Projeto', w: '230px' },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true, group: 'Informações do Projeto', w: '730px' },
      { key: 'socioAtual', label: 'Sócio Atual Projeto', type: 'lookup', group: 'Informações do Projeto', w: '730px' },
      { key: 'chkSocioProjeto', label: 'Alteração de sócio do projeto?', type: 'checkbox', group: 'Informações do Projeto', reveal: 'novoSocioProjeto' },
      { key: 'novoSocioProjeto', label: 'Novo Sócio do Projeto', type: 'lookup', group: 'Informações do Projeto', hidden: true, w: '730px' },
      { key: 'socioAtualPep', label: 'Sócio Atual Pep', type: 'lookup', group: 'Informações do Projeto', w: '730px' },
      { key: 'chkSocioPep', label: 'Alteração de sócio do Pep?', type: 'checkbox', group: 'Informações do Projeto', reveal: 'novoSocioPep' },
      { key: 'novoSocioPep', label: 'Novo Sócio do PEP', type: 'lookup', group: 'Informações do Projeto', hidden: true, w: '730px' },
      { key: 'gerenteAtual', label: 'Gerente Atual Projeto', type: 'lookup', group: 'Informações do Projeto', w: '730px' },
      { key: 'chkGerenteProjeto', label: 'Alteração de gerente do projeto?', type: 'checkbox', group: 'Informações do Projeto', reveal: 'novoGerenteProjeto' },
      { key: 'novoGerenteProjeto', label: 'Novo Gerente do Projeto', type: 'lookup', group: 'Informações do Projeto', hidden: true, w: '730px' },
      { key: 'gerenteAtualPep', label: 'Gerente Atual Pep', type: 'lookup', group: 'Informações do Projeto', w: '730px' },
      { key: 'chkGerentePep', label: 'Alteração de gerente do Pep?', type: 'checkbox', group: 'Informações do Projeto', reveal: 'novoGerentePep' },
      { key: 'novoGerentePep', label: 'Novo Gerente do PEP', type: 'lookup', group: 'Informações do Projeto', hidden: true, w: '730px' },
      { key: 'secondOwnerAtual', label: 'Second Owner Atual Pep', type: 'lookup', lookupTipo: 'gerentes', group: 'Informações do Projeto', w: '730px' },
      { key: 'chkSecondOwnerPep', label: 'Alteração de second owner do Pep?', type: 'checkbox', group: 'Informações do Projeto', reveal: 'novoSecondOwner' },
      { key: 'novoSecondOwner', label: 'Novo Second Owner', type: 'lookup', lookupTipo: 'gerentes', group: 'Informações do Projeto', hidden: true, w: '730px' },
      { key: 'chkIncluirSecondOwner', label: 'Inclusão de Second Owner?', type: 'checkbox', group: 'Informações do Projeto', reveal: 'secondOwnerIncluir' },
      { key: 'secondOwnerIncluir', label: 'Second Owner a Incluir', type: 'lookup', lookupTipo: 'gerentes', group: 'Informações do Projeto', hidden: true, w: '730px' },
      { key: 'nomeAtual', label: 'Nome Atual Projeto', type: 'text', group: 'Informações do Projeto', w: '730px' },
      { key: 'chkNomeProjeto', label: 'Alteração de nome do projeto?', type: 'checkbox', group: 'Informações do Projeto', reveal: 'novoNomeProjeto' },
      { key: 'novoNomeProjeto', label: 'Novo Nome do Projeto', type: 'text', group: 'Informações do Projeto', hidden: true, w: '730px' },
      { key: 'nomeAtualPep', label: 'Nome Atual Pep', type: 'text', group: 'Informações do Projeto', w: '730px' },
      { key: 'chkNomePep', label: 'Alteração de nome do Pep?', type: 'checkbox', group: 'Informações do Projeto', reveal: 'novoNomePep' },
      { key: 'novoNomePep', label: 'Novo Nome do PEP', type: 'text', group: 'Informações do Projeto', hidden: true, w: '730px' },
      { key: 'chkTipoServico', label: 'Alteração do tipo de serviço?', type: 'checkbox', group: 'Informações do Projeto', reveal: 'novoTipoServico' },
      { key: 'novoTipoServico', label: 'Novo Tipo de Serviço', type: 'text', group: 'Informações do Projeto', hidden: true },
      { key: 'fyAtual', label: 'FY Atual', type: 'text', group: 'Informações do Projeto', w: '45px' },
      { key: 'chkFy', label: 'Alterar FY', type: 'checkbox', group: 'Informações do Projeto', reveal: 'novoFy' },
      { key: 'novoFy', label: 'Novo FY', type: 'text', group: 'Informações do Projeto', hidden: true, w: '80px' },
      { key: 'chkOrcamento', label: 'Alteração de orçamento?', type: 'checkbox', group: 'Informações do Projeto', reveal: 'novoOrcamento' },
      { key: 'novoOrcamento', label: 'Novo Orçamento / Detalhe', type: 'text', group: 'Informações do Projeto', hidden: true },
      // Informações Complementares (o aviso do Fechamento Fiscal aparece em negrito logo abaixo)
      { key: 'observacoes', label: 'Observações', type: 'textarea', group: 'Informações Complementares' },
      { key: 'subtipo', label: 'Subtipo da Alteração', type: 'select', required: true, options: ['Alteração Cadastral', 'Redistribuição de Horas', 'Aditivo Contratual / Overrun'], help: 'Escolha "Redistribuição de Horas" para remanejamento de horas por categoria a pedido do cliente, ou "Aditivo Contratual / Overrun" para aumento de escopo, reajuste de honorários ou estouro de horas.', group: 'Informações Complementares' },
      // Aditivo Contratual / Overrun (preencher quando o subtipo for "Aditivo Contratual / Overrun")
      { key: 'formalizacaoOverrun', label: 'Formalização do Overrun', type: 'select', options: ['Selecione uma Opção', 'Aditivo Contratual', 'Aceite Formal Cliente'], group: 'Aditivo Contratual / Overrun', help: 'Obrigatório anexar o comprovante (proposta aditiva assinada, SOW complementar ou e-mail de aceite formal do cliente) antes de concluir.' },
      { key: 'valorAditivo', label: 'Valor Aditivado (Overrun / Escopo Adicional)', type: 'money', group: 'Aditivo Contratual / Overrun' },
      { key: 'horasAdicionais', label: 'Horas Adicionais', type: 'text', group: 'Aditivo Contratual / Overrun' },
      { key: 'parcelasAditivo', label: 'Quantidade de Parcelas do Aditivo', type: 'text', group: 'Aditivo Contratual / Overrun' },
      { key: 'emissaoParcelaAditivo', label: 'Emissão da 1ª Parcela do Aditivo', type: 'date', group: 'Aditivo Contratual / Overrun' },
      { key: 'justificativaAditivo', label: 'Justificativa do Aditivo', type: 'textarea', group: 'Aditivo Contratual / Overrun' }
    ],
    alerta: 'Atenção: mensalmente, durante o Fechamento Fiscal, o sistema permanece fechado para alterações. O sistema reabrirá por volta do 5º dia útil do mês sequente.'
  },
  {
    id: 6,
    nome: '06. Faturamento – Emissão de Honorários',
    caminhoNome: 'Emissão de Honorários (NF)',
    produto: 'BS Finanças',
    processo: 'Faturamento',
    modulo: 'Honorários (NF)',
    modalTitulo: 'BS FIN - Faturamento de Nota de Honorários_New',
    pricing: false,
    gerarNfse: true,
    fields: [
      // Informações PwC (departamentos com tamborzinho + borracha, base colaboradores_lideranca)
      { key: 'gerente', label: 'Gerente Responsável', type: 'lookup', required: true, group: 'Informações PwC', help: 'Gerente responsável pelo projeto/faturamento (base colaboradores_lideranca).' },
      { key: 'emailGerente', label: 'Email', type: 'lookup', lookupTipo: 'gerentes', required: true, group: 'Informações PwC' },
      { key: 'los', label: 'LoS', type: 'lookup', required: true, group: 'Informações PwC', w: '230px' },
      { key: 'subLos', label: 'Sub-LoS', type: 'lookup', required: true, group: 'Informações PwC' },
      { key: 'escritorioGerente', label: 'Escritório do Gerente Responsável', type: 'lookup', required: true, group: 'Informações PwC' },
      // Informações do Projeto
      { key: 'numeroProjeto', label: 'Número do Projeto', type: 'lookup', required: true, group: 'Informações do Projeto', w: '220px' },
      { key: 'numeroPep', label: 'Número do Pep', type: 'lookup', required: true, group: 'Informações do Projeto', w: '220px' },
      { key: 'escritorioFaturamento', label: 'Escritório de Faturamento / Empresa', type: 'select', required: true, options: ESCRITORIOS_FATURAMENTO, group: 'Informações do Projeto', w: '520px' },
      { key: 'numeroCliente', label: 'Número do Cliente', type: 'lookup', lookupTipo: 'clientes', required: true, group: 'Informações do Projeto', help: 'Quando o cliente pagador NÃO for o da abertura, use o tamborzinho busca_clientes: ele preenche apenas Número e Nome do Cliente.' },
      { key: 'cliente', label: 'Nome do Cliente', type: 'text', required: true, group: 'Informações do Projeto', w: '1000px' },
      { key: 'socio', label: 'Nome do Socio', type: 'lookup', required: true, group: 'Informações do Projeto' },
      { key: 'avisoIsa', type: 'info', group: 'Informações do Projeto', plain: true, html: 'Por favor, anexar o documento Service Agrement (ISA). Requediro pela China para pagamento' },
      { key: 'entity', label: 'Entity', type: 'text', required: true, group: 'Informações do Projeto', w: '1000px' },
      // Informações de Faturamento
      { key: 'fundoInvestimento', label: 'O faturamento é um fundo de Investimento?', type: 'radio', required: true, options: ['Sim', 'Não'], group: 'Informações de Faturamento' },
      { key: 'clientePagadorMesmo', label: 'Cliente pagador é o mesmo da abertura do projeto?', type: 'radio', required: true, options: ['Sim', 'Não'], group: 'Informações de Faturamento' },
      { key: 'tipoCobranca', label: 'Tipo de Cobrança', type: 'select', options: ['Selecione uma Opção', 'Honorários', 'Reembolso', 'Misto'], group: 'Informações de Faturamento', w: '195px' },
      { key: 'tipoFatura', label: 'Tipo de Fatura', type: 'select', options: ['Selecione uma Opção', 'Nota de Honorários', 'Fatura Complementar'], group: 'Informações de Faturamento', w: '195px' },
      { key: 'cobrancaOverrun', label: 'Cobrança de Overrun', type: 'select', options: ['Selecione uma Opção', 'Sim', 'Não'], group: 'Informações de Faturamento', w: '195px' },
      { key: 'formalizacaoOverrun', label: 'Formalização do Overrun', type: 'select', options: ['Selecione uma Opção', 'Aditivo Contratual', 'Aceite Formal Cliente'], group: 'Informações de Faturamento', w: '230px', help: 'Com cobrança de overrun, anexe o comprovante (aditivo assinado ou aceite formal do cliente) antes de concluir.' },
      { key: 'subtipoPep', label: 'Subtipo do Pep', type: 'lookup', lookupTipo: 'peps', group: 'Informações de Faturamento', w: '610px' },
      // Informações de Novo Faturamento ou Reemissão
      { key: 'reemissao', label: 'Essa emissão é um novo faturamento ou uma reemissão de NF cancelada ou a cancelar?', type: 'select', required: true, options: ['Selecione uma Opção', 'Novo faturamento', 'Reemissão de NF cancelada', 'Reemissão de NF a cancelar'], group: 'Informações de Novo Faturamento ou Reemissão', w: '440px' },
      // Impostos
      { key: 'codigoServicos', label: 'Código de Serviços', type: 'lookup', required: true, group: 'Impostos' },
      { key: 'moeda', label: 'Moeda do Faturamento (Os valores abaixo devem ser preenchidos de acordo com esta moeda.)', type: 'select', required: true, options: ['Selecione uma Opção', 'BRL', 'USD', 'EUR'], group: 'Impostos', w: '760px' },
      // Programação do faturamento — 3 colunas lado a lado
      { key: 'emissao', label: 'Emissão', type: 'date', required: true, inline: true, w: '320px', group: 'Programação do faturamento (Valor Bruto / Conforme Proposta)', help: 'Data de emissão da Nota Fiscal.' },
      { key: 'vencimento', label: 'Vencimento', type: 'date', required: true, inline: true, w: '320px', group: 'Programação do faturamento (Valor Bruto / Conforme Proposta)' },
      { key: 'valorBruto', label: 'Valor BRUTO', type: 'money', required: true, inline: true, w: '320px', group: 'Programação do faturamento (Valor Bruto / Conforme Proposta)', help: 'Valor bruto total da Nota Fiscal (antes de retenções). Deve bater com o valor contratado/pricing.' },
      // Dados da Nota
      { key: 'historico', label: 'Histórico', type: 'textarea', required: true, group: 'Dados da Nota', w: '950px', help: 'Descrição dos serviços que constará no corpo da Nota Fiscal (histórico fiscal).' },
      // Contato para envio da NF — 3 colunas
      { key: 'contatoNome', label: 'Nome do contato', type: 'text', required: true, inline: true, w: '430px', group: 'Dados do contato para envio de Nota Fiscal por e-mail' },
      { key: 'contatoTelefone', label: 'Telefone', type: 'text', inline: true, w: '170px', group: 'Dados do contato para envio de Nota Fiscal por e-mail' },
      { key: 'contatoEmail', label: 'Email', type: 'text', required: true, inline: true, w: '430px', group: 'Dados do contato para envio de Nota Fiscal por e-mail' },
      { key: 'emailCc', label: 'Email C.C', type: 'text', group: 'E-mail C.C', w: '1050px', help: 'E-mails adicionais em cópia no envio da Nota Fiscal (separe por vírgula).' },
      // Contas a Pagar — 3 colunas
      { key: 'apNome', label: 'Nome', type: 'text', inline: true, w: '430px', group: 'Dados do contato de Contas a Pagar do Cliente' },
      { key: 'apTelefone', label: 'Telefone', type: 'text', inline: true, w: '170px', group: 'Dados do contato de Contas a Pagar do Cliente' },
      { key: 'apEmail', label: 'Email', type: 'text', inline: true, w: '430px', group: 'Dados do contato de Contas a Pagar do Cliente' },
      // Informações Complementares
      { key: 'observacoes', label: 'Observações', type: 'textarea', group: 'Informações Complementares', w: '990px' },
      { key: 'exigePedidoCompra', label: 'Cliente exige pedido de Compra?', type: 'select', options: ['Selecione uma Opção', 'Sim', 'Não'], group: 'Informações Complementares', w: '565px' },
      { key: 'numeroPO', label: 'Número do PO (Pedido de Compra)', type: 'text', group: 'Informações Complementares', w: '565px', help: 'Obrigatório quando o cliente exige PO para faturar. Impresso na discriminação da NFS-e.' },
      { key: 'exigePortalNfe', label: 'Cliente exige cadastramento da NFe no Portal?', type: 'select', options: ['Selecione uma Opção', 'Sim', 'Não'], group: 'Informações Complementares', w: '770px' }
    ],
    instrucao: 'Informamos que o SLA de atendimento é D+1 e os faturamentos serão gerados, na data da sua emissão, se a mesma for solicitada até às 12:00 do dia anterior. Portanto, os chamados serão atendidos por ordem de chegada. Após esse horário, por favor optar pela data seguinte e/ou em casos excepcionais entrar em contato com a equipe de Faturamento de Nota Fiscal (Honorários) pelo e-mail: br_bs_financas@pwc.com e/ou contatar os pontos focais - https://sites.google.com/pwc.com/one-sdc-brasil/bst/pontos-focais'
  },
  {
    id: 7,
    nome: '07. Notas de Débito (Despesas)',
    caminhoNome: 'Emissão de Nota de Débito',
    produto: 'BS Finanças',
    processo: 'Faturamento',
    modulo: 'Despesas (ND)',
    modalTitulo: 'BS FIN - Emissão de Nota de Débito',
    pricing: false,
    gerarNfse: true,
    fields: [
      { key: 'numeroProjeto', label: 'Número do Projeto', type: 'lookup', required: true },
      { key: 'codigoPep', label: 'Código do PEP', type: 'lookup', required: true },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'gerente', label: 'Gerente', type: 'lookup', required: true },
      { key: 'socio', label: 'Sócio', type: 'lookup', required: true },
      { key: 'tipoDespesa', label: 'Tipo de Despesa', type: 'select', required: true, options: ['Quilometragem', 'Passagens Aéreas', 'Hotel', 'Outras'] },
      { key: 'valorDespesa', label: 'Valor da Despesa', type: 'money', required: true },
      { key: 'moeda', label: 'Moeda', type: 'select', required: true, options: ['BRL', 'USD', 'EUR'] },
      { key: 'dataEmissao', label: 'Data de Emissão', type: 'date', required: true },
      { key: 'dataVencimento', label: 'Data de Vencimento', type: 'date', required: true },
      { key: 'historico', label: 'Histórico da ND / Pedido', type: 'textarea', required: true },
      { key: 'contatoNome', label: 'Nome do Contato', type: 'text', required: true },
      { key: 'emailCliente', label: 'E-mail do Cliente', type: 'text', required: true },
      { key: 'emailCc', label: 'E-mail C.C', type: 'text' }
    ]
  },
  {
    id: 8,
    nome: '08. Baixa de Despesas (Write Off – WO)',
    caminhoNome: 'Baixa de Despesas',
    produto: 'BS Finanças',
    processo: 'Gestão de Despesas',
    modulo: 'Write Off (WO)',
    modalTitulo: 'BS FIN - Baixa de Despesas (Write Off)',
    pricing: false,
    fields: [
      { key: 'numeroProjeto', label: 'Número do Projeto', type: 'lookup', required: true },
      { key: 'codigoPep', label: 'Código do PEP', type: 'lookup', required: true },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'gerente', label: 'Gerente', type: 'lookup', required: true },
      { key: 'socio', label: 'Sócio', type: 'lookup', required: true },
      { key: 'valorBaixar', label: 'Valor Exato da Despesa a Baixar', type: 'money', required: true },
      { key: 'naturezaDespesa', label: 'Natureza da Despesa', type: 'select', required: true, options: ['Táxi', 'Almoço com cliente', 'Estacionamento', 'Outros'] },
      { key: 'motivoBaixa', label: 'Motivo da Baixa', type: 'select', required: true, options: ['Despesa incluída no projeto', 'Cobrança tardia', 'Ausência de comprovantes', 'WIP não faturável', 'Outro'] },
      { key: 'justificativa', label: 'Justificativa Detalhada', type: 'textarea', required: true }
    ]
  },
  {
    id: 9,
    nome: '09. Cancelamento de Nota Fiscal',
    caminhoNome: 'Cancelamento de honorários (NF)',
    produto: 'BS Finanças',
    processo: 'Faturamento',
    modulo: 'Honorários (NF)',
    modalTitulo: 'Cancelamento de notas – NF',
    pricing: false,
    carimboCancelamento: true,
    fields: [
      // Informações PwC
      { key: 'gerente', label: 'Gerente responsável', type: 'lookup', required: true, group: 'Informações PwC' },
      { key: 'los', label: 'LoS (Linha de Serviços)', type: 'lookup', group: 'Informações PwC', w: '370px' },
      { key: 'subLos', label: 'Sub-LoS', type: 'lookup', group: 'Informações PwC', w: '370px' },
      { key: 'escritorioGerente', label: 'Escritório do Gerente Responsável', type: 'lookup', group: 'Informações PwC', w: '370px' },
      // Motivos e responsabilidades
      { key: 'motivoCancelamento', label: 'Motivo para cancelamento', type: 'select', required: true, options: ['Erro nos dados do tomador', 'Erro de valor', 'Duplicidade', 'Solicitação do cliente', 'Erro de competência', 'Outros'], group: 'Motivos e Responsabilidades' },
      { key: 'solicitanteCancelamento', label: 'Solicitante do cancelamento', type: 'text', required: true, group: 'Motivos e Responsabilidades' },
      { key: 'temIssRecolhido', label: 'Tem ISS Recolhido?', type: 'select', required: true, options: ['Sim', 'Não'], group: 'Motivos e Responsabilidades' },
      { key: 'justificativa', label: 'Justificativa pelo Cancelamento', type: 'textarea', required: true, group: 'Motivos e Responsabilidades' },
      // Informações para cancelamento NF1
      { key: 'empresaEscritorioEmissor', label: 'Empresa/Escritório emissor da Nota Fiscal', type: 'lookup', required: true, group: 'Informações para Cancelamento NF1' },
      { key: 'numeroNf', label: 'Nº NF a ser cancelada', type: 'lookup', required: true, group: 'Informações para Cancelamento NF1' },
      { key: 'numeroCliente', label: 'Nº Cliente', type: 'lookup', required: true, group: 'Informações para Cancelamento NF1' },
      { key: 'cliente', label: 'Cliente Pagador da Nota Fiscal', type: 'lookup', required: true, group: 'Informações para Cancelamento NF1' },
      { key: 'dataEmissaoNf', label: 'Data Emissão NF', type: 'date', required: true, group: 'Informações para Cancelamento NF1' },
      { key: 'valorBrutoNf', label: 'Valor da NF', type: 'money', required: true, group: 'Informações para Cancelamento NF1' },
      { key: 'numeroProjeto', label: 'Número do Projeto', type: 'lookup', group: 'Informações para Cancelamento NF1' },
      { key: 'codigoPep', label: 'Elemento PEP (Projeto)', type: 'lookup', group: 'Informações para Cancelamento NF1' },
      { key: 'cancelarParcelas', label: 'Deseja cancelar parcela(s) programadas nesse contrato?', type: 'select', required: true, options: ['Sim', 'Não'], group: 'Informações para Cancelamento NF1' },
      { key: 'pepAtivo', label: 'Elemento PEP (Projeto) está ativo?', type: 'select', required: true, options: ['Sim', 'Não'], group: 'Informações para Cancelamento NF1' },
      { key: 'cancelarMaisNf', label: '1. Deseja cancelar mais Notas Fiscais neste pedido?', type: 'select', required: true, options: ['Sim', 'Não'], group: 'Informações para Cancelamento NF1' },
      { key: 'seraoRefaturadas', label: 'Essas Notas serão refaturadas?', type: 'select', required: true, options: ['Sim', 'Não'], group: 'Informações para Cancelamento NF1' },
      { key: 'emailDestinatario', label: 'E-mail do Destinatário/Solicitante', type: 'text', required: true, group: 'Informações para Cancelamento NF1' },
      // Aprovação obrigatória (mantém as 3 chaves exigidas pela validação do modal)
      { key: 'aprovador', label: 'Aprovador Responsável', type: 'select', required: true, options: ['Sócio Responsável', 'Tax Controller'], group: 'Aprovação Obrigatória' },
      { key: 'nomeAprovador', label: 'Nome do Aprovador', type: 'text', required: true, group: 'Aprovação Obrigatória' },
      { key: 'dataAprovacao', label: 'Data da Aprovação', type: 'date', required: true, group: 'Aprovação Obrigatória' }
    ],
    instrucao: 'Informativo: o cancelamento de NF dentro do mês da emissão não gera recolhimento indevido de ISS; fora do mês, exige processo de restituição. SLA de atendimento: D+2. Em caso de dúvida, contatar br_bs_financas@pwc.com.'
  },
  {
    id: 10,
    nome: '10. Carta de Correção',
    caminhoNome: 'Carta de Correção - Nota Fiscal (NF)',
    produto: 'BS Finanças',
    processo: 'Faturamento',
    modulo: 'Honorários (NF)',
    modalTitulo: 'BS FIN - Carta de Correção - Nota Fiscal',
    pricing: false,
    fields: [
      // Ordem e rótulos exatos do portal (fieldset único "Informações").
      { key: 'empresaPwc', label: 'Empresa PwC', type: 'lookup', lookupTipo: 'empresas', required: true, group: 'Informações', w: '520px' },
      { key: 'escritorioFaturamento', label: 'Escritório de Faturamento', type: 'lookup', lookupTipo: 'escritorios', required: true, group: 'Informações', w: '370px' },
      { key: 'los', label: 'LoS', type: 'lookup', required: true, group: 'Informações', w: '370px' },
      { key: 'subLos', label: 'Sub LoS', type: 'lookup', required: true, group: 'Informações', w: '370px' },
      { key: 'procurarCliente', label: 'Procure o Cliente Utilizando Nome / CPNJ / SIR', type: 'text', required: true, group: 'Informações', w: '520px' },
      { key: 'cliente', label: 'Cliente Faturado', type: 'lookup', lookupTipo: 'clientes', required: true, group: 'Informações', w: '370px' },
      { key: 'numeroNf', label: 'Numero da Nota', type: 'text', required: true, group: 'Informações', w: '370px' },
      { key: 'campoCorrigir', label: 'Escolha os Campos a Serem Corrigidos', type: 'select', required: true, options: ['Selecione uma Opção', 'Histórico / Descrição dos serviços', 'Pedido de Compra (PO)'], group: 'Informações', w: '760px' },
      { key: 'textoCorrigido', label: 'Retificações a Serem Consideradas', type: 'textarea', required: true, group: 'Informações', w: '680px' }
    ]
  },
  {
    id: 11,
    nome: '11. Encerramento de Projetos',
    caminhoNome: 'Encerramento de Projeto Cobrável',
    produto: 'BS Finanças',
    processo: 'Projeto Cobrável',
    modulo: 'Encerramento',
    modalTitulo: 'BS FIN - Encerramento de Projeto Cobrável',
    pricing: false,
    fields: [
      { key: 'elementoCustoPep', label: 'Elemento de Custo PEP', type: 'lookup', required: true },
      { key: 'socioPep', label: 'Sócio do PEP', type: 'lookup', required: true },
      { key: 'gerente', label: 'Gerente Responsável', type: 'lookup', required: true },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'emailNotificacao', label: 'E-mail para Notificação', type: 'text', required: true },
      { key: 'chkSemPendenciaFinanceira', label: 'Sem pendência financeira / trabalho completo', type: 'checkbox', required: true },
      { key: 'chkSemHorasDespesas', label: 'Sem horas/despesas a lançar', type: 'checkbox', required: true },
      { key: 'chkSemFaturamentos', label: 'Sem faturamentos/ND/WO pendentes', type: 'checkbox', required: true }
    ],
    instrucao: 'Necessária aprovação do sócio. Suporte a arquivo .txt para encerramento em lote.'
  },
  {
    id: 12,
    nome: '12. Reabertura de Projetos',
    caminhoNome: 'Reabertura de Projeto Cobrável',
    produto: 'BS Finanças',
    processo: 'Projeto Cobrável',
    modulo: 'Reabertura',
    modalTitulo: 'BS FIN - Reabertura de Projeto Cobrável',
    pricing: false,
    fields: [
      // Campos de texto simples (sem tamborzinho), como no print do portal.
      { key: 'codigoElementoPep', label: 'Código do elemento PEP', type: 'text', required: true, group: 'Informações do Projeto', w: '410px' },
      { key: 'gerente', label: 'Nome do Gerente', type: 'text', required: true, group: 'Informações do Projeto', w: '410px' },
      { key: 'socio', label: 'Nome do Sócio', type: 'text', required: true, group: 'Informações do Projeto', w: '410px' },
      { key: 'los', label: 'LoS', type: 'select', required: true, options: ['Selecione uma Opção', 'Assurance', 'Tax', 'Advisory', 'IFS'], group: 'Informações do Projeto', w: '210px' },
      { key: 'motivoReabertura', label: 'Motivo da reabertura', type: 'textarea', required: true, group: 'Informações do Projeto', w: '685px' },
      { key: 'infoReab', type: 'info', plain: true, group: 'Informações Complementares', html: 'Necessário aprovação do sócio(a) do projeto.' },
      { key: 'infoReabSla', type: 'info', plain: true, group: 'Informações Complementares', html: 'Sla de atendimento: até 3 dias úteis.' }
    ]
  },
  {
    id: 13,
    nome: '13. Atualização Cadastral',
    caminhoNome: 'BR - EMS - Manutenção de Cadastro',
    produto: 'BS Finanças',
    processo: 'Clientes',
    modulo: 'Cadastro de Entidades',
    modalTitulo: 'BR - EMS - Formulário para manutenção do cadastro',
    pricing: false,
    fields: [
      { key: 'pridPrincipal', label: 'PRID da entidade principal', type: 'lookup', required: true },
      { key: 'solicitante', label: 'Nome do solicitante', type: 'text', required: true },
      { key: 'quantidadeEntidades', label: 'Quantidade de entidades', type: 'number', required: true },
      { key: 'tipoSolicitacao', label: 'Tipo de solicitação', type: 'select', required: true, options: ['Target', 'Relacionamentos (Hierarquia)', 'Verification Complete', 'Cadastro SAP Clientes (BP)', 'Outros'] },
      { key: 'socio', label: 'Nome do sócio responsável', type: 'lookup', required: true },
      { key: 'gerente', label: 'Nome do gerente responsável', type: 'lookup', required: true },
      { key: 'nomeEntidade', label: 'Nome da entidade principal', type: 'lookup', required: true },
      { key: 'motivoPrioridade', label: 'Motivo da prioridade', type: 'select', required: true, options: ['Abertura de oportunidade no Salesforce', 'Abertura de projeto cobrável', 'Etapas do processo de risk', 'Faturamento', 'Outros'] },
      { key: 'documentoEntidade', label: 'Documento da entidade principal', type: 'text', required: true },
      { key: 'prazoLimite', label: 'Prazo limite da entrega (YYYY-MM-DD)', type: 'date', required: true },
      { key: 'chkCesTemplate', label: 'Confirmo inclusão do CES Template', type: 'checkbox', required: true }
    ]
  },
  {
    id: 14,
    nome: '14. PwC no Cliente',
    caminhoNome: 'PwC no Cliente',
    produto: 'PMO / Apoio Administrativo',
    processo: 'Propostas e Documentação',
    modulo: 'Homologação',
    modalTitulo: 'PwC no Cliente - Homologação',
    pricing: false,
    fields: [
      { key: 'solicitante', label: 'Solicitante (Gerente/Sócio)', type: 'lookup', required: true },
      { key: 'cliente', label: 'Nome do Cliente Solicitante', type: 'lookup', required: true },
      { key: 'cnpj', label: 'CNPJ do Cliente', type: 'text', required: true },
      { key: 'finalidade', label: 'Finalidade', type: 'select', required: true, options: ['Cadastro de Fornecedor', 'Homologação'] },
      { key: 'prazoLimite', label: 'Prazo Limite', type: 'date', required: true },
      { key: 'chkContratoSocial', label: 'Contrato Social', type: 'checkbox' },
      { key: 'chkExtratos', label: 'Extratos Bancários', type: 'checkbox' },
      { key: 'chkCertidoes', label: 'Certidões Negativas', type: 'checkbox' },
      { key: 'chkComprovanteCnpj', label: 'Comprovante CNPJ/Endereço', type: 'checkbox' },
      { key: 'chkOutros', label: 'Outros', type: 'checkbox' }
    ]
  },

  // ---- Caminhos adicionais da árvore oficial da Central (BS Finanças). IDs 15+ NÃO têm
  // regra especial em demands/conclude (fluxo genérico de abertura de chamado), por isso não
  // afetam as 14 regras por ID já consolidadas. ----
  {
    id: 15,
    nome: '15. Alteração de PEP Rateável',
    caminhoNome: 'Alteração de PEP Rateável',
    produto: 'BS Finanças', processo: 'Projeto Cobrável', modulo: 'Alterações/Atualizações',
    modalTitulo: 'BS FIN - Alteração de PEP Rateável', pricing: false,
    fields: [
      { key: 'numeroProjeto', label: 'Número do Projeto', type: 'lookup', required: true },
      { key: 'pep', label: 'PEP Rateável', type: 'lookup', required: true },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'gerente', label: 'Gerente Responsável', type: 'lookup', required: true },
      { key: 'novoRateio', label: 'Novo rateio (% por entidade/PEP)', type: 'textarea', required: true },
      { key: 'justificativa', label: 'Justificativa', type: 'textarea', required: true }
    ],
    alerta: 'Atenção: durante o Fechamento Fiscal o sistema fica fechado para alterações (reabre por volta do 5º dia útil).'
  },
  {
    id: 16,
    nome: '16. Particularidades de Clientes',
    caminhoNome: 'Particularidades de clientes',
    produto: 'BS Finanças', processo: 'Faturamento', modulo: 'Honorários (NF)',
    modalTitulo: 'BS FIN - Particularidades de Clientes', pricing: false,
    fields: [
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'numeroProjeto', label: 'Número do Projeto', type: 'lookup' },
      { key: 'particularidade', label: 'Particularidade de faturamento', type: 'textarea', required: true },
      { key: 'emailContato', label: 'E-mail de contato', type: 'text', required: true }
    ]
  },
  {
    id: 17,
    nome: '17. Pré Notas Fiscais',
    caminhoNome: 'Pré Notas Fiscais',
    produto: 'BS Finanças', processo: 'Faturamento', modulo: 'Honorários (NF)',
    modalTitulo: 'BS FIN - Pré Notas Fiscais', pricing: false,
    fields: [
      { key: 'numeroProjeto', label: 'Número do Projeto', type: 'lookup', required: true },
      { key: 'codigoPep', label: 'PEP', type: 'lookup', required: true },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'valorBruto', label: 'Valor Bruto estimado', type: 'money', required: true },
      { key: 'dataPrevista', label: 'Data prevista de emissão', type: 'date', required: true },
      { key: 'historico', label: 'Histórico / Observações', type: 'textarea', required: true }
    ]
  },
  {
    id: 18,
    nome: '18. Solicitação de Nota de Crédito (NC)',
    caminhoNome: 'Solicitação de nota de crédito (NC)',
    produto: 'BS Finanças', processo: 'Faturamento', modulo: 'Honorários (NF)',
    modalTitulo: 'BS FIN - Solicitação de Nota de Crédito (NC)', pricing: false,
    fields: [
      { key: 'numeroNf', label: 'Nº da NF de referência', type: 'lookup', required: true },
      { key: 'numeroProjeto', label: 'Número do Projeto', type: 'lookup', required: true },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'valorCredito', label: 'Valor do crédito', type: 'money', required: true },
      { key: 'motivo', label: 'Motivo da nota de crédito', type: 'textarea', required: true }
    ]
  },
  {
    id: 19,
    nome: '19. Substituição de Notas Fiscais',
    caminhoNome: 'Substituição de Notas Fiscais',
    produto: 'BS Finanças', processo: 'Faturamento', modulo: 'Honorários (NF)',
    modalTitulo: 'BS FIN - Substituição de Notas Fiscais', pricing: false,
    fields: [
      { key: 'numeroNf', label: 'Nº da NF a substituir', type: 'lookup', required: true },
      { key: 'numeroProjeto', label: 'Número do Projeto', type: 'lookup', required: true },
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'campoCorrigir', label: 'O que deve mudar na substituição', type: 'text', required: true },
      { key: 'motivo', label: 'Motivo da substituição', type: 'textarea', required: true }
    ]
  },
  {
    id: 20,
    nome: '20. Confirmação de Informações',
    caminhoNome: 'Confirmação de Informações',
    produto: 'BS Finanças', processo: 'Faturamento', modulo: 'Outros',
    modalTitulo: 'BS FIN - Confirmação de Informações', pricing: false,
    fields: [
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'numeroProjeto', label: 'Número do Projeto', type: 'lookup' },
      { key: 'informacao', label: 'Informação a confirmar', type: 'textarea', required: true },
      { key: 'emailContato', label: 'E-mail de contato', type: 'text', required: true }
    ]
  },
  {
    id: 21,
    nome: '21. Sucumbência, Precatório e Processo Judicial',
    caminhoNome: 'Sucumbência, Precatório e Processo Judicial',
    produto: 'BS Finanças', processo: 'Faturamento', modulo: 'Outros',
    modalTitulo: 'BS FIN - Sucumbência, Precatório e Processo Judicial', pricing: false,
    fields: [
      { key: 'cliente', label: 'Nome do Cliente', type: 'lookup', required: true },
      { key: 'numeroProjeto', label: 'Número do Projeto', type: 'lookup' },
      { key: 'numeroProcesso', label: 'Número do processo judicial', type: 'text', required: true },
      { key: 'tipo', label: 'Tipo', type: 'select', required: true, options: ['Sucumbência', 'Precatório', 'Processo Judicial'] },
      { key: 'valor', label: 'Valor envolvido', type: 'money', required: true },
      { key: 'detalhes', label: 'Detalhes / Instruções', type: 'textarea', required: true }
    ]
  }
];

export function getService(id) {
  return SERVICES.find(s => s.id === Number(id));
}

// Monta a árvore hierárquica Produto > Processo > Módulo > Caminho (sem números na frente).
export function buildTree(filter = {}) {
  const tree = {};
  for (const s of SERVICES) {
    if (filter.produto && s.produto !== filter.produto) continue;
    if (filter.processo && s.processo !== filter.processo) continue;
    if (filter.modulo && s.modulo !== filter.modulo) continue;
    tree[s.produto] = tree[s.produto] || {};
    tree[s.produto][s.processo] = tree[s.produto][s.processo] || {};
    tree[s.produto][s.processo][s.modulo] = tree[s.produto][s.processo][s.modulo] || [];
    tree[s.produto][s.processo][s.modulo].push({ id: s.id, caminho: s.caminhoNome });
  }
  return tree;
}

// Listas distintas para os selects superiores (Produto/Processo/Módulo).
export function distinctSelectors() {
  const produtos = [...new Set(SERVICES.map(s => s.produto))];
  const byProduto = {};
  const byProcesso = {};
  for (const s of SERVICES) {
    byProduto[s.produto] = byProduto[s.produto] || new Set();
    byProduto[s.produto].add(s.processo);
    const key = s.produto + '||' + s.processo;
    byProcesso[key] = byProcesso[key] || new Set();
    byProcesso[key].add(s.modulo);
  }
  return {
    produtos,
    processosPorProduto: Object.fromEntries(Object.entries(byProduto).map(([k, v]) => [k, [...v]])),
    modulosPorProcesso: Object.fromEntries(Object.entries(byProcesso).map(([k, v]) => [k, [...v]]))
  };
}
