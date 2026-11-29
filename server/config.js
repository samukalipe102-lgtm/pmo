// Configuração sensível (OAuth Gmail, chave Gemini) fica em userData/config.json,
// FORA do binário .exe. Nunca versionada, nunca embutida.
import fs from 'node:fs';
import path from 'node:path';

let configPath = null;
let cache = null;

export function initConfig(userDataPath) {
  const dir = userDataPath || path.join(process.cwd(), 'data');
  fs.mkdirSync(dir, { recursive: true });
  configPath = path.join(dir, 'config.json');   // caminho de GRAVAÇÃO (userData, fora do .exe)

  // LEITURA: procura um config.json já existente em TODOS os caminhos possíveis, na ordem.
  // Resolve o caso do .exe empacotado em que o usuário deixou o config.json ao lado do executável.
  const candidatos = [
    configPath,
    path.join(path.dirname(process.execPath || ''), 'config.json'),
    path.join(process.cwd(), 'config.json')
  ].filter(Boolean);
  let encontrado = null;
  for (const p of candidatos) { try { if (fs.existsSync(p)) { encontrado = p; break; } } catch (_) {} }

  if (encontrado) {
    cache = JSON.parse(fs.readFileSync(encontrado, 'utf8'));
  } else {
    cache = defaultConfig();
    fs.writeFileSync(configPath, JSON.stringify(cache, null, 2));
  }
  // A chave pode vir também do ambiente (GEMINI_API_KEY) quando o config.json não a tiver.
  if ((!cache.gemini || !cache.gemini.apiKey) && process.env.GEMINI_API_KEY) {
    cache.gemini = { ...(cache.gemini || {}), apiKey: String(process.env.GEMINI_API_KEY).trim() };
  }
  return cache;
}

function defaultConfig() {
  return {
    operador: { nome: 'Samuel Filipe', email: 'samuelfilipesouzas@gmail.com' },
    gmail: {
      // Preenchidos pelo usuário na tela "Status Gmail (OAuth)".
      clientId: '',
      clientSecret: '',
      redirectUri: 'http://127.0.0.1:53682/oauth2callback',
      refreshToken: '',
      connectedEmail: ''
    },
    gemini: {
      apiKey: ''  // GEMINI_API_KEY (nível gratuito). Vazio = modo offline (gera demandas por template local).
    }
  };
}

export function getConfig() {
  if (!cache) throw new Error('Config not initialized');
  return cache;
}

export function saveConfig(patch) {
  cache = deepMerge(cache, patch);
  fs.writeFileSync(configPath, JSON.stringify(cache, null, 2));
  return cache;
}

function deepMerge(base, patch) {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = deepMerge(base[k] || {}, v);
    } else {
      out[k] = v;
    }
  }
  return out;
}
