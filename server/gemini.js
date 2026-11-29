// Cliente único do Gemini (Teams + geração de e-mails). Suporta os DOIS formatos de chave do
// Google AI Studio: a antiga (AIza...) e a nova (AQ.Ab8...). Tenta o endpoint AI Studio (header
// x-goog-api-key) e, se a chave for do Vertex Express, cai no endpoint do Vertex AI — memorizando
// qual modo funcionou em config.json (geminiEndpointMode) para reusar no chat.
import { getConfig, saveConfig } from './config.js';

const AISTUDIO_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const VERTEX_BASE = 'https://aiplatform.googleapis.com/v1/publishers/google/models';
// Ordem de tentativa: 3.8-flash (atual) -> 2.5-flash (fallback) -> flash-latest (segue o atual do Google).
// O 2.0-flash foi descontinuado pela API; mantido 'gemini-flash-latest' como rede de segurança final.
const MODELOS = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-flash-latest'];
let modeloOk = null;   // memoriza o modelo que funcionou nesta execução

// Lê a chave de TODAS as fontes possíveis (config.json em qualquer caminho + env). SEM validar prefixo:
// aceita tanto "AIza..." quanto "AQ.Ab8..." (novo formato do Google AI Studio).
export function geminiApiKey() {
  const cfg = getConfig();
  const doCfg = cfg && cfg.gemini && cfg.gemini.apiKey;
  return (doCfg && String(doCfg).trim()) || (process.env.GEMINI_API_KEY && String(process.env.GEMINI_API_KEY).trim()) || '';
}
export function geminiConfigurado() { return !!geminiApiKey(); }

function endpointModeSalvo() {
  const cfg = getConfig();
  return (cfg && cfg.gemini && cfg.gemini.geminiEndpointMode) || null;
}
function salvarEndpointMode(mode) {
  try { saveConfig({ gemini: { geminiEndpointMode: mode } }); } catch (_) {}
}

// Faz UMA chamada generateContent a um modelo, tentando os modos de endpoint na ordem certa.
// Prefere o modo já memorizado; senão tenta aistudio -> vertex. Retorna:
//   { ok:true, json, mode } | { ok:false, status, msg } (msg = error.message real do Google).
async function chamarModelo(modelo, body, timeoutMs) {
  const key = geminiApiKey();
  const prefer = endpointModeSalvo();
  const modos = prefer ? [prefer, prefer === 'vertex' ? 'aistudio' : 'vertex'] : ['aistudio', 'vertex'];
  let ultimo = { ok: false, status: 0, msg: 'sem tentativa' };
  for (const mode of modos) {
    const url = mode === 'vertex'
      ? `${VERTEX_BASE}/${modelo}:generateContent?key=${encodeURIComponent(key)}`
      : `${AISTUDIO_BASE}/${modelo}:generateContent`;
    const headers = { 'Content-Type': 'application/json' };
    if (mode === 'aistudio') headers['x-goog-api-key'] = key;   // padrão atual (chaves AQ. e AIza)
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) { const json = await res.json(); if (prefer !== mode) salvarEndpointMode(mode); return { ok: true, json, mode }; }
      // extrai a mensagem REAL do Google (error.message) para exibir na tela.
      let msg = `HTTP ${res.status}`;
      try { const j = await res.json(); msg = (j && j.error && j.error.message) ? j.error.message : (JSON.stringify(j).slice(0, 180)); }
      catch (_) { try { msg = (await res.text()).slice(0, 180); } catch (__) {} }
      console.error(`[Gemini:${mode}] ${modelo}: HTTP ${res.status} — ${msg}`);
      ultimo = { ok: false, status: res.status, msg };
      // 404 = modelo inexistente nesse endpoint -> deixa trocar de modelo (fora). 401/403/400 -> tenta o outro modo.
      if (res.status === 404) return ultimo;
      // segue para o próximo modo (aistudio -> vertex) em 400/401/403; outros, para.
      if (![400, 401, 403].includes(res.status)) return ultimo;
    } catch (e) { clearTimeout(timer); console.error(`[Gemini:${mode}] ${modelo}: rede — ${e.message}`); ultimo = { ok: false, status: 0, msg: e.message }; }
  }
  return ultimo;
}

// Núcleo: tenta a cascata de modelos para um 'body' já montado. Retorna { texto, modelo } ou { erro }.
async function executar(body, { timeoutMs = 15000, maxModelos = MODELOS.length } = {}) {
  if (!geminiApiKey()) return { erro: 'Sem chave Gemini (config.json/GEMINI_API_KEY).' };
  const ordem = (modeloOk ? [modeloOk, ...MODELOS.filter(m => m !== modeloOk)] : MODELOS).slice(0, maxModelos);
  let ultimoErro = 'desconhecido';
  for (const modelo of ordem) {
    const r = await chamarModelo(modelo, body, timeoutMs);
    if (r.ok) {
      const t = r.json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (t && t.trim()) { modeloOk = modelo; return { texto: t.trim(), modelo }; }
      ultimoErro = `${modelo}: 200 sem texto (${r.json?.candidates?.[0]?.finishReason || 'vazio'})`;
    } else {
      ultimoErro = r.msg || `HTTP ${r.status}`;
      // Problema de MODELO (404, ou mensagens tipo "no longer available"/"not found"/"not supported"
      // /"deprecated") -> tenta o PRÓXIMO modelo. Erro de chave/credencial -> para (trocar de modelo não ajuda).
      const problemaDeModelo = r.status === 404 || /no longer available|not found|not supported|deprecat|does not exist|update your code/i.test(r.msg || '');
      if (!problemaDeModelo) break;
    }
  }
  return { erro: ultimoErro };
}

// Gera texto simples (geração de e-mails de demanda). Retorna string ou null.
export async function gerarTextoGemini(prompt, { temperature = 0.7, timeoutMs = 12000, maxModelos = MODELOS.length } = {}) {
  const r = await executar({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature } }, { timeoutMs, maxModelos });
  return r.texto || null;
}

// Chat estruturado (formato OFICIAL): systemInstruction + contents com roles. Retorna { texto } ou { erro }.
export async function gerarRespostaTeams({ systemPrompt, historico = [], mensagem, temperature = 0.7, timeoutMs = 15000 }) {
  if (!geminiApiKey()) return { erro: 'Sem chave Gemini (config.json/GEMINI_API_KEY).' };
  const turns = [];
  for (const m of (historico || [])) {
    if (!m || !m.texto) continue;
    turns.push({ role: m.de === 'operador' ? 'user' : 'model', parts: [{ text: String(m.texto) }] });
  }
  turns.push({ role: 'user', parts: [{ text: String(mensagem) }] });
  if (turns.length && turns[0].role === 'model') turns.unshift({ role: 'user', parts: [{ text: '(início da conversa no Teams)' }] });
  const merged = [];
  for (const t of turns) {
    const last = merged[merged.length - 1];
    if (last && last.role === t.role) last.parts[0].text += '\n' + t.parts[0].text;
    else merged.push({ role: t.role, parts: [{ text: t.parts[0].text }] });
  }
  const body = { systemInstruction: { parts: [{ text: systemPrompt }] }, contents: merged, generationConfig: { temperature } };
  const r = await executar(body, { timeoutMs });
  return r.texto ? { texto: r.texto, modelo: r.modelo } : { erro: r.erro };
}

// Testa a chave de fato (indicador "IA Teams" + modal). Retorna { ativo, modelo } ou { ativo:false, motivo, erro }.
export async function testarGemini() {
  if (!geminiApiKey()) return { ativo: false, motivo: 'sem_chave' };
  const r = await executar({ contents: [{ parts: [{ text: 'Responda apenas: OK' }] }], generationConfig: { temperature: 0 } }, { timeoutMs: 6000, maxModelos: 2 });
  if (r.texto) return { ativo: true, modelo: modeloOk, mode: endpointModeSalvo() || 'aistudio' };
  return { ativo: false, motivo: 'erro_api', erro: r.erro };   // 'erro' = mensagem REAL do Google
}
