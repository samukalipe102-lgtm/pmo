// Catálogo de DADOS OBRIGATÓRIOS por processo PMO (numeração REAL do catalog.js do app).
// Usado para: (a) instruir a LLM do Teams sobre o que cada formalização precisa conter;
// (b) montar o bloco de dados completo no corpo do e-mail e no PDF de formalização.
//
// IDs reais: 01 Propostas · 02 Abertura Projeto Cobrável · 03 PEP Apoio · 04 PEP Espelho
// 05 Alteração · 06 Emissão NF · 07 Nota de Débito · 08 Write Off (inclui Transferência)
// 09 Cancelamento NF · 10 Carta de Correção · 11 Encerramento · 12 Reabertura
// 13 Atualização Cadastral · 14 PwC no Cliente.

// Rótulos amigáveis e os PDFs anexos obrigatórios por processo.
export const PROCESSOS = {
  '01': { nome: 'Elaboração de Propostas', arquivo: 'Formalizacao_Proposta.pdf' },
  '02': { nome: 'Abertura de Projeto Cobrável', arquivo: 'Formalizacao_Abertura_Projeto.pdf' },
  '03': { nome: 'Abertura de PEP Apoio', arquivo: 'Formalizacao_PEP_Apoio.pdf' },
  '04': { nome: 'Abertura de PEP Espelho', arquivo: 'Formalizacao_PEP_Espelho.pdf' },
  '05': { nome: 'Alteração de Projeto/PEP', arquivo: 'Formalizacao_Alteracao_PEP.pdf' },
  '06': { nome: 'Emissão de Honorários (NF)', arquivo: 'Formalizacao_Emissao_Honorarios.pdf' },
  '07': { nome: 'Nota de Débito (Despesas)', arquivo: 'Formalizacao_Nota_Debito.pdf' },
  '08': { nome: 'Write Off / Transferência', arquivos: ['Aprovacao_Socio_WriteOff.pdf', 'Extrato_WIP_Horas_Despesas.pdf'] },
  '09': { nome: 'Cancelamento de Nota Fiscal', arquivo: 'Aprovacao_Cancelamento_Tax_Controller.pdf' },
  '10': { nome: 'Carta de Correção (CC-e)', arquivo: 'Formalizacao_Carta_Correcao.pdf' },
  '11': { nome: 'Encerramento de Projeto/PEP', arquivo: 'Formalizacao_Encerramento.pdf' },
  '12': { nome: 'Reabertura de Projeto/PEP', arquivos: ['Espelho_Status_Encerrado_SAP.pdf', 'Autorizacao_Excepcional_Socio_Reabertura.pdf'] },
  '13': { nome: 'Atualização Cadastral (BP)', arquivo: 'Formalizacao_Atualizacao_Cadastral.pdf' },
  '14': { nome: 'PwC no Cliente (Homologação)', arquivo: 'Formalizacao_PwC_no_Cliente.pdf' }
};

// Campos obrigatórios (rótulo -> chave no ctx) por processo. A IA e o builder usam isto.
export const CAMPOS_OBRIGATORIOS = {
  '01': ['Cliente', 'BP', 'CNPJ', 'Empresa', 'Escritório', 'LoS/Sub-LoS', 'Opportunity ID', 'OPP Line Item', 'Valor da Proposta', 'Moeda', 'Prazo de Entrega', 'Sócio', 'Gerente', 'Contato', 'Financeiro'],
  '02': ['Cliente', 'BP', 'CNPJ', 'Empresa', 'Escritório', 'LoS/Sub-LoS', 'Opportunity ID', 'OPP Line Item', 'Valor da Proposta', 'Honorário Bruto', 'ID Pricing Tool', 'Parcelas', 'Centro de Custo', 'Tipo de Projeto', 'Sócio', 'Gerente'],
  '03': ['Projeto Principal', 'Cliente', 'BP', 'Empresa/Filial', 'Centro de Custo', 'Sócio', 'Gerente', 'Justificativa'],
  '04': ['Projeto/PEP Original', 'Cliente', 'BP', 'Empresa/Filial Correta', 'Centro de Custo', 'Motivo da Substituição', 'Sócio', 'Gerente'],
  '05': ['Projeto', 'PEP', 'Cliente', 'BP', 'Tipo de Alteração', 'De', 'Para', 'Justificativa', 'Sócio', 'Gerente'],
  '06': ['Projeto', 'PEP', 'Cliente', 'BP', 'CNPJ', 'Empresa/Filial Emissora', 'Código de Serviço (LC 116)', 'Número da Parcela', 'Valor Bruto', 'Retenções', 'Número do PO', 'Data de Vencimento', 'Contato', 'Financeiro'],
  '07': ['Projeto', 'PEP', 'Cliente', 'BP', 'CNPJ', 'Período das Despesas', 'Discriminação', 'Valor Total', 'Data de Vencimento', 'Financeiro'],
  '08': ['Projeto', 'PEP', 'Cliente', 'BP', 'Tipo de Baixa', 'Período de Referência', 'Quantidade de Horas', 'Valor Total do Write Off', 'Centro de Custo', 'Justificativa', 'Sócio'],
  '09': ['Número da NF', 'Série', 'Data de Emissão', 'Valor Bruto da NF', 'Projeto', 'PEP', 'Cliente', 'BP', 'CNPJ', 'Motivo do Cancelamento', 'Justificativa', 'Aprovador'],
  '10': ['Número da NF', 'Série', 'Data de Emissão', 'Projeto', 'PEP', 'Cliente', 'BP', 'Campo a Corrigir', 'De', 'Para'],
  '11': ['Projeto', 'PEP', 'Cliente', 'BP', 'Data de Conclusão', 'Saldo WIP', 'Motivo do Encerramento', 'Sócio'],
  '12': ['Projeto', 'PEP', 'Cliente', 'BP', 'Status', 'Motivo da Reabertura', 'Nova Data Limite', 'Sócio'],
  '13': ['Cliente', 'BP', 'CNPJ', 'Campo Atualizado', 'De', 'Para'],
  '14': ['Cliente', 'BP', 'CNPJ', 'Finalidade', 'Documentos', 'Prazo Limite']
};

// Normaliza um "processo_id" vindo da LLM (aceita '7', '07', 'wo', 'writeoff', 'write off', etc.).
const ALIAS = {
  proposta: '01', propostas: '01', abertura: '02', projeto: '02', cobravel: '02',
  apoio: '03', espelho: '04', alteracao: '05', alteração: '05',
  emissao: '06', emissão: '06', honorarios: '06', honorários: '06', nf: '06', fatura: '06', faturamento: '06',
  nd: '07', notadebito: '07', 'nota de débito': '07', debito: '07', 'débito': '07',
  wo: '08', writeoff: '08', 'write off': '08', 'write-off': '08', baixa: '08', transferencia: '08', 'transferência': '08',
  cancelamento: '09', cancelar: '09', cce: '10', 'carta de correção': '10', correcao: '10', 'correção': '10',
  encerramento: '11', encerrar: '11', reabertura: '12', reabrir: '12',
  cadastral: '13', cadastro: '13', homologacao: '14', 'homologação': '14'
};
export function normalizarProcesso(id) {
  if (id == null) return null;
  let s = String(id).trim().toLowerCase();
  if (/^\d{1,2}$/.test(s)) return s.padStart(2, '0');
  if (ALIAS[s]) return ALIAS[s];
  for (const [k, v] of Object.entries(ALIAS)) if (s.includes(k)) return v;
  return null;
}
