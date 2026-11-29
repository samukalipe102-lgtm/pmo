// Cliente único do Gemini (Teams + geração de e-mails). Resolve o bug do 404 do modelo
// descontinuado (gemini-1.5-flash) tentando uma CASCATA de modelos atuais e logando o status HTTP.
import { getConfig } from './config.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
// Ordem de preferência: o 1º que responder 200 é usado e memorizado para a sessão.
const MODELOS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest', 'gemini-1.5-flash'];
let modeloOk = null;   // memoriza o modelo que funcionou nesta execução

// Lê a chave de TODAS as fontes possíveis (config.json em qualquer caminho + env).
export function geminiApiKey() {
  const cfg = getConfig();
  const doCfg = cfg && cfg.gemini && cfg.gemini.apiKey;
  return (doCfg && String(doCfg).trim()) || (process.env.GEMINI_API_KEY && String(process.env.GEMINI_API_KEY).trim()) || '';
}
export function geminiConfigurado() { return !!geminiApiKey(); }

// Gera texto com o Gemini. Retorna string ou null (e loga o erro — nunca falha às cegas).
export async function gerarTextoGemini(prompt, { temperature = 0.7, timeoutMs = 12000, maxModelos = MODELOS.length } = {}) {
  const key = geminiApiKey();
  if (!key) { console.error('[Gemini] sem chave (config.json/GEMINI_API_KEY) — usando fallback offline.'); return null; }
  const ordem = (modeloOk ? [modeloOk, ...MODELOS.filter(m => m !== modeloOk)] : MODELOS).slice(0, maxModelos);
  for (const modelo of ordem) {
    try {
      // Timeout por tentativa — nunca trava o chat/healthcheck esperando a rede.
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      let res;
      try {
        res = await fetch(`${BASE}/${modelo}:generateContent?key=${key}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature } }),
          signal: ctrl.signal
        });
      } finally { clearTimeout(timer); }
      if (res.ok) {
        const j = await res.json();
        const t = j?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (t) { modeloOk = modelo; return t.trim(); }
        console.error(`[Gemini] ${modelo}: 200 sem texto (resposta vazia).`);
      } else {
        const corpo = await res.text().catch(() => '');
        console.error(`[Gemini] ${modelo}: HTTP ${res.status} ${res.statusText} ${corpo.slice(0, 200)}`);
        // 404 = modelo inexistente -> tenta o próximo. 400/403/429 -> não adianta trocar de modelo.
        if (res.status !== 404) break;
      }
    } catch (e) { console.error(`[Gemini] ${modelo}: falha de rede — ${e.message}`); }
  }
  return null;
}

// Chat estruturado (formato OFICIAL da API Gemini): systemInstruction + contents com roles.
// historico = [{ de:'operador'|'parceiro', texto }] (cronológico); mensagem = turno atual do Samuel.
// Retorna { texto } em caso de sucesso, ou { erro } com o motivo técnico real (nunca mascara).
export async function gerarRespostaTeams({ systemPrompt, historico = [], mensagem, temperature = 0.7, timeoutMs = 15000 }) {
  const key = geminiApiKey();
  if (!key) return { erro: 'Sem chave Gemini (config.json/GEMINI_API_KEY).' };

  // Monta os contents com roles: Samuel = 'user', Sócio/Gerente (modelo) = 'model'.
  // Garante que a ÚLTIMA entrada seja a mensagem atual do Samuel e que comece com 'user'.
  const turns = [];
  for (const m of (historico || [])) {
    if (!m || !m.texto) continue;
    turns.push({ role: m.de === 'operador' ? 'user' : 'model', parts: [{ text: String(m.texto) }] });
  }
  turns.push({ role: 'user', parts: [{ text: String(mensagem) }] });
  // A API exige que o 1º turn seja 'user'. Se a conversa começa com uma msg PROATIVA (model),
  // NÃO a descartamos (ela é o contexto!) — prefixamos um turn 'user' curto para preservá-la.
  if (turns.length && turns[0].role === 'model') {
    turns.unshift({ role: 'user', parts: [{ text: '(início da conversa no Teams)' }] });
  }
  // Mescla turns consecutivos do mesmo role (a API não aceita 'model' seguido de 'model' etc.).
  const merged = [];
  for (const t of turns) {
    const last = merged[merged.length - 1];
    if (last && last.role === t.role) last.parts[0].text += '\n' + t.parts[0].text;
    else merged.push({ role: t.role, parts: [{ text: t.parts[0].text }] });
  }
  turns.length = 0; turns.push(...merged);

  const body = {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: turns,
    generationConfig: { temperature }
  };

  const ordem = modeloOk ? [modeloOk, ...MODELOS.filter(m => m !== modeloOk)] : MODELOS;
  let ultimoErro = 'desconhecido';
  for (const modelo of ordem) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      let res;
      try {
        res = await fetch(`${BASE}/${modelo}:generateContent?key=${key}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal
        });
      } finally { clearTimeout(timer); }
      if (res.ok) {
        const j = await res.json();
        const t = j?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (t && t.trim()) { modeloOk = modelo; return { texto: t.trim(), modelo }; }
        // 200 sem texto: pode ser bloqueio de segurança ou finishReason — reporta.
        const fr = j?.candidates?.[0]?.finishReason || 'resposta vazia';
        ultimoErro = `${modelo}: 200 sem texto (${fr})`;
        console.error('[Gemini chat] ' + ultimoErro);
      } else {
        const corpo = await res.text().catch(() => '');
        ultimoErro = `HTTP ${res.status} ${res.statusText} ${corpo.slice(0, 160)}`;
        console.error(`[Gemini chat] ${modelo}: ${ultimoErro}`);
        if (res.status !== 404) break; // 400/403/429 não adianta trocar de modelo
      }
    } catch (e) { ultimoErro = 'rede: ' + e.message; console.error(`[Gemini chat] ${modelo}: ${ultimoErro}`); }
  }
  return { erro: ultimoErro };
}

// Testa a chave de fato (usado pelo indicador "IA Teams: Gemini Ativo/Offline" na UI).
export async function testarGemini() {
  if (!geminiApiKey()) return { ativo: false, motivo: 'sem_chave' };
  // Healthcheck: no máx. 2 modelos (2.5/2.0), timeout curto — nunca segura a UI em "verificando".
  const t = await gerarTextoGemini('Responda apenas: OK', { temperature: 0, timeoutMs: 3500, maxModelos: 2 });
  return t ? { ativo: true, modelo: modeloOk } : { ativo: false, motivo: 'erro_api' };
}
