// Chat corporativo estilo Teams: operador (Samuel) <-> 20 Gerentes / 20 Sócios (IA humanizada).
// REGRA DE ESCOPO: Gerentes/Sócios NUNCA abrem chamado formal pelo Teams — isso é só pelo Gmail.
// O Teams é para comunicação ágil do dia a dia, ciente dos chamados/PEPs do banco.
import { getConfig } from './config.js';
import { getDb } from './db.js';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent';
const nowBR = () => new Date().toLocaleString('pt-BR');

// Contexto do banco: chamados abertos recentes (para a IA responder sabendo do protocolo/cliente).
function contextoBanco() {
  const db = getDb();
  const chamados = db.prepare("SELECT protocolo, servico_nome, status, form_data FROM chamados ORDER BY protocolo DESC LIMIT 15").all()
    .map(c => { let f = {}; try { f = JSON.parse(c.form_data || '{}'); } catch (_) {} return { protocolo: c.protocolo, servico: c.servico_nome, status: c.status, cliente: f.cliente || '', valor: f.valorBruto || f.valorBrutoNf || '' }; });
  return chamados;
}

// Localiza um protocolo citado na mensagem para dar contexto preciso.
function acharProtocolo(texto, chamados) {
  const m = String(texto).match(/\b(25\d{5})\b/);
  if (m) return chamados.find(c => c.protocolo === m[1]) || { protocolo: m[1] };
  return null;
}

function primeiroNome(nome) { return String(nome || '').split(' ')[0]; }

// Resposta por template (offline, sem Gemini) — humanizada, curta, natural.
function respostaOffline({ mensagem, parceiro, papel, chamados }) {
  const nome = primeiroNome(parceiro);
  const msg = String(mensagem).toLowerCase();
  const ch = acharProtocolo(mensagem, chamados);
  // Se o operador pedir para "abrir chamado" pelo Teams -> recusa natural (escopo Gmail).
  if (/abre|abrir|registrar|solicita|solicitar|formaliz/.test(msg) && /chamado|pep|projeto|nf|faturamento/.test(msg)) {
    return `Oi Samuel! Opa, pelo Teams eu não consigo formalizar não — já te mandei (ou já já te mando) o pedido certinho por e-mail no Gmail com os documentos anexados, tá? Qualquer coisa me chama aqui pra agilizar.`;
  }
  if (ch) {
    const extra = ch.cliente ? ` (${ch.cliente})` : '';
    if (/pronto|conclu|emiti|enviou|enviei|finaliz/.test(msg)) return `Show, muito obrigado pela agilidade no ${ch.protocolo}${extra}! Já vi aqui, perfeito. 🙌`;
    if (/urg|priorid|hoje|rápido|rapido/.test(msg)) return `Oi Samuel, tudo certo? Se der, prioriza o ${ch.protocolo}${extra} — o cliente tá cobrando. Valeu demais!`;
    if (/document|po|aceite|aprova/.test(msg)) return `Opa, sobre o ${ch.protocolo}${extra}: já subo o documento que falta e te aviso por e-mail. 👍`;
    return `Sobre o ${ch.protocolo}${extra}, tô à disposição — me fala o que precisa que eu resolvo.`;
  }
  if (/obrigad|valeu|agradeç/.test(msg)) return `Imagina, ${nome ? '' : ''}disponível sempre! 😄`;
  if (/bom dia|boa tarde|boa noite|tudo bem|tudo certo|oi|olá|ola/.test(msg)) return `Oi Samuel, tudo certo por aí? Precisa de alguma coisa em algum chamado?`;
  return `Beleza, Samuel! Pode deixar comigo. Se for algo formal (abertura/faturamento/PEP) eu te mando por e-mail, tá? 😉`;
}

export async function responderChat({ mensagem, parceiro, papel }) {
  const cfg = getConfig();
  const chamados = contextoBanco();
  if (cfg.gemini && cfg.gemini.apiKey) {
    try {
      const prompt = [
        `Você é ${parceiro}, ${papel} em uma consultoria, conversando no chat corporativo (estilo Teams) com o Samuel, operador do PMO.`,
        'Responda como um colega brasileiro real: curto, direto, educado e natural (ex.: "Oi Samuel, tudo certo?", "Beleza, já te mando no e-mail", "Show, obrigado pela agilidade!"). NADA de bullet points nem linguagem de e-mail formal.',
        'REGRA: você NUNCA abre/solicita chamado formal pelo Teams. Se o Samuel pedir, explique gentilmente que vai formalizar por e-mail no Gmail com os documentos.',
        'Você conhece os chamados abertos abaixo (protocolo, serviço, status, cliente, valor). Se o Samuel citar um protocolo ou cliente, responda sabendo exatamente qual é.',
        'Chamados: ' + JSON.stringify(chamados),
        'Mensagem do Samuel: "' + mensagem + '"',
        'Responda em 1-3 frases, em português do Brasil.'
      ].join('\n');
      const res = await fetch(`${GEMINI_URL}?key=${cfg.gemini.apiKey}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      if (res.ok) {
        const j = await res.json();
        const t = j?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (t) return t.trim();
      }
    } catch (_) { /* cai no offline */ }
  }
  return respostaOffline({ mensagem, parceiro, papel, chamados });
}

// Mensagem espontânea de um Gerente/Sócio (ex.: pedir urgência num chamado aberto).
export function mensagemEspontanea({ parceiro, papel }) {
  const chamados = contextoBanco().filter(c => c.status === 'Aberto');
  if (!chamados.length) return null;
  const ch = chamados[Math.floor(Math.random() * chamados.length)];
  const extra = ch.cliente ? ` da ${ch.cliente}` : '';
  const opcoes = [
    `Oi Samuel, tudo bem? Consegue priorizar o chamado ${ch.protocolo}${extra}? O cliente precisa ainda hoje. 🙏`,
    `Opa Samuel! Acabei de subir o documento que faltava no ${ch.protocolo}${extra}, pode seguir. Valeu!`,
    `Samuel, bom dia! Como tá o andamento do ${ch.protocolo}${extra}? Qualquer pendência me avisa.`,
    `Fala Samuel! Muito obrigado pela agilidade no ${ch.protocolo}${extra}, ajudou demais! 🙌`
  ];
  return opcoes[Math.floor(Math.random() * opcoes.length)];
}
