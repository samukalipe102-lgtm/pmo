// Configuração sensível (OAuth Gmail, chave Gemini) fica em userData/config.json,
// FORA do binário .exe. Nunca versionada, nunca embutida.
import fs from 'node:fs';
import path from 'node:path';

let configPath = null;
let cache = null;

export function initConfig(userDataPath) {
  const dir = userDataPath || path.join(process.cwd(), 'data');
  fs.mkdirSync(dir, { recursive: true });
  configPath = path.join(dir, 'config.json');
  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, JSON.stringify(defaultConfig(), null, 2));
  }
  cache = JSON.parse(fs.readFileSync(configPath, 'utf8'));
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
