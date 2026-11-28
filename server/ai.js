// Geração de conteúdo das demandas por IA (Google Gemini, nível gratuito).
// Sem chave => modo offline com templates locais. O conteúdo é explicitamente
// material de treinamento gerado pelo sistema (não se passa por pessoa física real).
import { getConfig } from './config.js';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent';

const NOMES_GERENTES = ['Ana Beatriz Moraes', 'Carlos Henrique Dias', 'Fernanda Rocha', 'Rafael Antunes', 'Juliana Prado'];
const NOMES_SOCIOS = ['Roberto Nogueira', 'Patrícia Villela', 'Marcelo Tavares', 'Letícia Camargo'];
const CLIENTES = ['Alfa Participações S.A.', 'Beta Indústria Ltda', 'Gama Logística S.A.', 'Delta Agronegócio Ltda', 'Ômega Energia S.A.', 'Sigma Varejo Ltda'];

export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

export function randomActors() {
  return {
    gerente: pick(NOMES_GERENTES),
    socio: pick(NOMES_SOCIOS),
    cliente: pick(CLIENTES),
    assinatura: Math.random() > 0.5 ? 'Gerente de Projetos • Consultoria & Operações' : 'Sócio Responsável • Área Técnica'
  };
}

// Pede ao Gemini para redigir o corpo do e-mail de demanda com TODOS os dados estruturados.
// dadosBase: objeto com os campos que o operador precisa (cliente, projeto, pep, etc).
export async function gerarCorpoDemanda({ servico, dadosBase, actors }) {
  const cfg = getConfig();
  const prompt = montarPrompt(servico, dadosBase, actors);

  if (cfg.gemini && cfg.gemini.apiKey) {
    try {
      const res = await fetch(`${GEMINI_URL}?key=${cfg.gemini.apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      if (res.ok) {
        const j = await res.json();
        const text = j?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return text.trim();
      }
    } catch (_) { /* cai no offline */ }
  }
  return corpoOffline(servico, dadosBase, actors);
}

function montarPrompt(servico, d, a) {
  return [
    'Você redige um e-mail corporativo interno de SOLICITAÇÃO ao PMO (material de treinamento gerado por sistema).',
    `Serviço solicitado: ${servico.nome}.`,
    `Remetente: ${a.gerente} (${a.assinatura}). Não mencione "PwC" na assinatura.`,
    'O e-mail deve conter TODOS os dados estruturados abaixo, prontos para o operador abrir o chamado sem adivinhar nada:',
    JSON.stringify(d, null, 2),
    'Escreva em português formal, direto, com os dados em formato de lista "Campo: valor". Assine com o nome e o cargo genérico. Não invente que é mensagem de pessoa física real; é demanda de treinamento.'
  ].join('\n');
}

function corpoOffline(servico, d, a) {
  const linhas = Object.entries(d).map(([k, v]) => `${k}: ${v}`).join('\n');
  return [
    `Prezado PMO,`,
    ``,
    `Solicito a abertura do processo "${servico.nome}" conforme os dados abaixo:`,
    ``,
    linhas,
    ``,
    `Seguem anexos os documentos comprobatórios exigidos para este serviço.`,
    `Fico à disposição.`,
    ``,
    `${a.gerente}`,
    a.assinatura,
    ``,
    `[Mensagem de treinamento gerada pela Central de Solicitações 0800 - PMO]`
  ].join('\n');
}
