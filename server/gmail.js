// Integração real com Gmail via OAuth 2.0 (googleapis).
// NUNCA pede senha. O usuário autoriza com suas próprias credenciais OAuth
// (Client ID/Secret criados no Google Cloud) na tela "Status Gmail (OAuth)".
// Sem conexão configurada, grava o e-mail como .eml + anexos no disco (modo auditável offline).
import { google } from 'googleapis';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { getConfig, saveConfig } from './config.js';

let dataDir = null;
export function initGmail(userDataPath) {
  dataDir = userDataPath || path.join(process.cwd(), 'data');
  fs.mkdirSync(path.join(dataDir, 'emails-eml'), { recursive: true });
}

function oauthClient() {
  const { gmail } = getConfig();
  if (!gmail.clientId || !gmail.clientSecret) return null;
  const c = new google.auth.OAuth2(gmail.clientId, gmail.clientSecret, gmail.redirectUri);
  if (gmail.refreshToken) c.setCredentials({ refresh_token: gmail.refreshToken });
  return c;
}

export function isConnected() {
  const { gmail } = getConfig();
  return Boolean(gmail.clientId && gmail.clientSecret && gmail.refreshToken);
}

export function getAuthUrl() {
  const c = oauthClient();
  if (!c) throw new Error('Configure Client ID e Client Secret do Google primeiro.');
  return c.generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: OAUTH_SCOPES });
}

// Escopos: enviar e-mail, modificar (threads/labels) e ler o e-mail da conta conectada.
// O userinfo.email é necessário para o userinfo.get() funcionar (senão o Google retorna
// "Request is missing required authentication credential").
const OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/userinfo.email',
  'openid'
];

// Descobre o e-mail da conta de forma tolerante: tenta userinfo; se falhar, usa o
// perfil do Gmail (getProfile) — nunca derruba a conexão por causa disso.
async function descobrirEmail(client) {
  try {
    const oauth2 = google.oauth2({ version: 'v2', auth: client });
    const me = await oauth2.userinfo.get();
    if (me?.data?.email) return me.data.email;
  } catch (_) {}
  try {
    const gmail = google.gmail({ version: 'v1', auth: client });
    const prof = await gmail.users.getProfile({ userId: 'me' });
    if (prof?.data?.emailAddress) return prof.data.emailAddress;
  } catch (_) {}
  return '';
}

export async function exchangeCode(code) {
  const c = oauthClient();
  if (!c) throw new Error('Configure Client ID e Client Secret primeiro.');
  const { tokens } = await c.getToken(code);
  c.setCredentials(tokens);
  const email = await descobrirEmail(c);
  saveConfig({ gmail: { refreshToken: tokens.refresh_token, connectedEmail: email } });
  return { email };
}

// Fluxo AUTOMÁTICO (loopback): sobe um listener local, abre o navegador no Google,
// e captura o 'code' do redirect sem o usuário copiar/colar nada.
// Porta fixa 53682 — precisa bater com o redirect do config (http://127.0.0.1:53682/oauth2callback).
const LOOPBACK_PORT = 53682;
let pendingServer = null;

export function connectInteractive() {
  const cfg = getConfig();
  if (!cfg.gmail.clientId || !cfg.gmail.clientSecret) {
    throw new Error('Configure Client ID e Client Secret do Google primeiro.');
  }
  // Encerra qualquer tentativa anterior pendente.
  if (pendingServer) { try { pendingServer.close(); } catch (_) {} pendingServer = null; }

  const redirectUri = `http://127.0.0.1:${LOOPBACK_PORT}/oauth2callback`;
  const client = new google.auth.OAuth2(cfg.gmail.clientId, cfg.gmail.clientSecret, redirectUri);
  const authUrl = client.generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: OAUTH_SCOPES });

  const done = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Tempo esgotado aguardando a autorização no navegador (5 min).'));
    }, 5 * 60 * 1000);

    function cleanup() {
      clearTimeout(timeout);
      if (pendingServer) { try { pendingServer.close(); } catch (_) {} pendingServer = null; }
    }

    pendingServer = http.createServer(async (req, res) => {
      try {
        const u = new URL(req.url, redirectUri);
        if (!u.pathname.startsWith('/oauth2callback')) { res.writeHead(404); return res.end(); }
        const err = u.searchParams.get('error');
        const code = u.searchParams.get('code');
        if (err) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(htmlPage('Autorização cancelada', 'Você pode fechar esta aba e tentar novamente no aplicativo.'));
          cleanup();
          return reject(new Error('Autorização negada/cancelada: ' + err));
        }
        if (!code) { res.writeHead(400); return res.end('missing code'); }

        const { tokens } = await client.getToken(code);
        client.setCredentials(tokens);
        const email = await descobrirEmail(client);
        saveConfig({ gmail: { redirectUri, refreshToken: tokens.refresh_token, connectedEmail: email } });

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(htmlPage('Gmail conectado com sucesso ✅', `Conta: ${email || '(conectada)'}. Pode fechar esta aba e voltar ao aplicativo.`));
        cleanup();
        resolve({ email });
      } catch (e) {
        try { res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(htmlPage('Erro ao conectar', String(e.message || e))); } catch (_) {}
        cleanup();
        reject(e);
      }
    });
    pendingServer.on('error', (e) => { cleanup(); reject(new Error('Não foi possível abrir a porta ' + LOOPBACK_PORT + ': ' + e.message)); });
    pendingServer.listen(LOOPBACK_PORT, '127.0.0.1');
  });

  return { authUrl, done };
}

function htmlPage(title, msg) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<style>body{font-family:Segoe UI,Arial,sans-serif;background:#EAEAEA;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}
.card{background:#fff;border:1px solid #ccc;border-radius:8px;padding:28px 36px;box-shadow:0 4px 20px rgba(0,0,0,.15);max-width:460px;text-align:center}
h1{color:#D04A02;font-size:18px;margin:0 0 8px}p{color:#333;font-size:13px}</style></head>
<body><div class="card"><h1>${title}</h1><p>${msg}</p></div></body></html>`;
}

// Converte HTML em texto puro simples (fallback do corpo text/plain).
function htmlParaTexto(html) {
  return String(html || '')
    .replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|h[1-6]|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n').trim();
}

// Monta o payload MIME multipart/mixed com anexos PDF em Base64. Suporta bodyHtml (visual corporativo).
function buildMime({ from, to, cc, subject, bodyText, bodyHtml, attachments, inReplyTo, references }) {
  const boundary = 'pmo_' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const lines = [];
  lines.push(`From: ${from}`);
  lines.push(`To: ${to}`);
  if (cc) lines.push(`Cc: ${cc}`);
  lines.push(`Subject: ${encodeHeader(subject)}`);
  if (inReplyTo) lines.push(`In-Reply-To: ${inReplyTo}`);
  if (references) lines.push(`References: ${references}`);
  lines.push('MIME-Version: 1.0');
  lines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
  lines.push('');
  if (bodyHtml) {
    // Parte alternativa: texto puro (fallback) + HTML (visual corporativo) dentro de multipart/alternative.
    const altB = 'alt_' + boundary;
    lines.push(`--${boundary}`);
    lines.push(`Content-Type: multipart/alternative; boundary="${altB}"`);
    lines.push('');
    lines.push(`--${altB}`);
    lines.push('Content-Type: text/plain; charset="UTF-8"');
    lines.push('Content-Transfer-Encoding: 8bit');
    lines.push('');
    lines.push(bodyText || htmlParaTexto(bodyHtml));
    lines.push('');
    lines.push(`--${altB}`);
    lines.push('Content-Type: text/html; charset="UTF-8"');
    lines.push('Content-Transfer-Encoding: 8bit');
    lines.push('');
    lines.push(bodyHtml);
    lines.push('');
    lines.push(`--${altB}--`);
    lines.push('');
  } else {
    lines.push(`--${boundary}`);
    lines.push('Content-Type: text/plain; charset="UTF-8"');
    lines.push('Content-Transfer-Encoding: 8bit');
    lines.push('');
    lines.push(bodyText);
    lines.push('');
  }
  for (const att of attachments || []) {
    const b64 = Buffer.isBuffer(att.content) ? att.content.toString('base64') : att.content;
    lines.push(`--${boundary}`);
    lines.push(`Content-Type: ${att.mime || 'application/pdf'}; name="${att.filename}"`);
    lines.push('Content-Transfer-Encoding: base64');
    lines.push(`Content-Disposition: attachment; filename="${att.filename}"`);
    lines.push('');
    lines.push(b64.replace(/(.{76})/g, '$1\n'));
    lines.push('');
  }
  lines.push(`--${boundary}--`);
  return lines.join('\r\n');
}

function encodeHeader(str) {
  // RFC 2047 para assuntos com acento.
  if (/^[\x00-\x7F]*$/.test(str)) return str;
  return `=?UTF-8?B?${Buffer.from(str, 'utf8').toString('base64')}?=`;
}

// Envia de verdade (se conectado) ou grava .eml em disco (fallback).
export async function sendEmail(msg) {
  const cfg = getConfig();
  const from = msg.from || `${cfg.operador.nome} <${cfg.gmail.connectedEmail || cfg.operador.email}>`;
  const mime = buildMime({ ...msg, from });

  if (isConnected()) {
    const c = oauthClient();
    const gmail = google.gmail({ version: 'v1', auth: c });
    const raw = Buffer.from(mime).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
    const res = await gmail.users.messages.send({
      userId: 'me',
      requestBody: { raw, threadId: msg.threadId || undefined }
    });
    return {
      mode: 'gmail',
      gmail_message_id: res.data.id,
      gmail_thread_id: res.data.threadId
    };
  }

  // Fallback offline: grava .eml para o usuário inspecionar/importar.
  const fname = `${Date.now()}_${(msg.subject || 'email').replace(/[^a-z0-9]+/gi, '_').slice(0, 40)}.eml`;
  const full = path.join(dataDir, 'emails-eml', fname);
  fs.writeFileSync(full, mime);
  return { mode: 'eml', file: path.join('emails-eml', fname), gmail_message_id: null, gmail_thread_id: null };
}

// Lê as mensagens de uma thread do Gmail (para sincronizar respostas na linha do tempo do chamado).
// Sem conexão OAuth devolve null (modo offline).
export async function lerThread(threadId) {
  if (!isConnected() || !threadId) return null;
  const gmail = google.gmail({ version: 'v1', auth: oauthClient() });
  const r = await gmail.users.threads.get({ userId: 'me', id: threadId, format: 'full' });
  const dec = (s) => Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  const corpo = (p) => {
    if (!p) return '';
    if (p.mimeType === 'text/plain' && p.body && p.body.data) return dec(p.body.data);
    for (const x of p.parts || []) { const t = corpo(x); if (t) return t; }
    if (p.mimeType === 'text/html' && p.body && p.body.data) return htmlParaTexto(dec(p.body.data));
    return '';
  };
  return (r.data.messages || []).map(m => {
    const h = Object.fromEntries((m.payload.headers || []).map(x => [x.name.toLowerCase(), x.value]));
    return { id: m.id, threadId: m.threadId, de: h.from || '', para: h.to || '', cc: h.cc || '', assunto: h.subject || '',
      data: m.internalDate ? new Date(Number(m.internalDate)).toLocaleString('pt-BR') : (h.date || ''), corpo: corpo(m.payload).trim() };
  });
}
export const emailConectado = () => getConfig().gmail.connectedEmail || '';
