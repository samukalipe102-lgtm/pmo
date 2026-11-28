// Geração do corpo das demandas (e-mail do Gerente/Sócio ao PMO).
// Com chave Gemini: redige com IA. Sem chave: template local profissional.
import { getConfig } from './config.js';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent';

const NOMES_GERENTES = ['Ana Beatriz Moraes', 'Carlos Henrique Dias', 'Fernanda Rocha', 'Rafael Antunes', 'Juliana Prado'];
const NOMES_SOCIOS = ['Roberto Nogueira', 'Patrícia Villela', 'Marcelo Tavares', 'Letícia Camargo'];
const CLIENTES = ['Alfa Participações S.A.', 'Beta Indústria Ltda', 'Gama Logística S.A.', 'Delta Agronegócio Ltda', 'Ômega Energia S.A.', 'Sigma Varejo Ltda'];

export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

export function randomActors() {
  const ehSocio = Math.random() > 0.5;
  return {
    gerente: pick(NOMES_GERENTES),
    socio: pick(NOMES_SOCIOS),
    cliente: pick(CLIENTES),
    assinatura: ehSocio ? 'Sócio Responsável • Área Técnica' : 'Gerente de Projetos • Consultoria & Operações'
  };
}

// Frase de abertura/contexto específica por serviço — deixa o e-mail natural, não um dump de campos.
function contextoServico(id) {
  const m = {
    1: 'Precisamos de apoio do PMO para a elaboração de uma proposta comercial. Já vinculei a Pricing Tool e seguem os insumos de escopo e honorários.',
    2: 'Solicito a abertura de um projeto cobrável. A oportunidade no Salesforce está concluída e o processo de Risk/Acceptance Summary foi aprovado. Seguem os documentos.',
    3: 'Solicito a abertura de um PEP Apoio vinculado ao projeto principal informado, conforme a divisão de escopo aprovada entre os sócios.',
    4: 'Solicito a abertura de um PEP Espelho para correção cadastral do PEP original indicado. Não há alteração de escopo ou valores.',
    5: 'Solicito a alteração cadastral do projeto/PEP conforme os dados abaixo. Segue a aprovação formal e o espelho atual do SAP.',
    6: 'Solicito a emissão da Nota de Honorários conforme a programação de faturamento abaixo. Seguem a autorização e o pedido de compra do cliente.',
    7: 'Solicito a emissão de Nota de Débito referente às despesas reembolsáveis do projeto, conforme relatório e comprovantes em anexo.',
    8: 'Solicito a baixa (Write Off) da despesa indicada abaixo, com a devida justificativa e aprovação de exceção em anexo.',
    9: 'Solicito o cancelamento da Nota Fiscal indicada abaixo. Seguem a NF original e a aprovação formal do cancelamento.',
    10: 'Solicito a emissão de Carta de Correção para a Nota Fiscal indicada. A correção não altera valores nem tributos.',
    11: 'Solicito o encerramento do projeto/PEP abaixo. O checklist financeiro está zerado e segue a aprovação formal do sócio.',
    12: 'Solicito a reabertura do PEP indicado para lançamentos remanescentes, conforme justificativa e aprovação do sócio em anexo.',
    13: 'Solicito a atualização cadastral da entidade abaixo. Segue o CES Template preenchido e o cartão CNPJ.',
    14: 'Solicito o apoio para homologação/cadastro da PwC junto ao cliente abaixo, com a documentação exigida em anexo.'
  };
  return m[id] || 'Solicito o atendimento do processo abaixo conforme os dados e documentos em anexo.';
}

export async function gerarCorpoDemanda({ servico, dadosBase, actors, anexos = [] }) {
  const cfg = getConfig();
  if (cfg.gemini && cfg.gemini.apiKey) {
    try {
      const res = await fetch(`${GEMINI_URL}?key=${cfg.gemini.apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: montarPrompt(servico, dadosBase, actors, anexos) }] }] })
      });
      if (res.ok) {
        const j = await res.json();
        const text = j?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return text.trim();
      }
    } catch (_) { /* cai no offline */ }
  }
  return corpoProfissional(servico, dadosBase, actors, anexos);
}

function montarPrompt(servico, d, a, anexos) {
  return [
    'Escreva um e-mail corporativo profissional e conciso solicitando ao PMO a abertura de um chamado.',
    `Serviço: ${servico.nome}.`,
    `Contexto: ${contextoServico(servico.id)}`,
    `Remetente: ${a.gerente}, cargo "${a.assinatura}". NÃO mencione "PwC" na assinatura.`,
    'Estruture assim: saudação "Prezada equipe do PMO,"; um parágrafo curto de contexto; a seção "Dados para abertura do chamado:" com os campos em lista "Campo: valor"; a seção "Documentos anexos:" listando os arquivos; e um encerramento cordial com a assinatura.',
    'Dados (use exatamente estes valores): ' + JSON.stringify(d, null, 2),
    'Anexos: ' + (anexos.length ? anexos.join(', ') : 'nenhum'),
    'Tom: formal, direto, sem floreios. Não inclua nenhuma nota de rodapé automática nem menção a "treinamento" ou "sistema".'
  ].join('\n');
}

function corpoProfissional(servico, d, a, anexos) {
  const linhas = Object.entries(d).map(([k, v]) => `  • ${k}: ${v}`).join('\n');
  const listaAnexos = anexos.length
    ? anexos.map(n => `  • ${n}`).join('\n')
    : '  • (sem anexos)';
  return [
    `Prezada equipe do PMO,`,
    ``,
    contextoServico(servico.id),
    ``,
    `Dados para abertura do chamado:`,
    linhas,
    ``,
    `Documentos anexos:`,
    listaAnexos,
    ``,
    `Peço gentileza de dar andamento e me retornar com a confirmação. Permaneço à disposição para qualquer esclarecimento.`,
    ``,
    `Atenciosamente,`,
    `${a.gerente}`,
    a.assinatura
  ].join('\n');
}
