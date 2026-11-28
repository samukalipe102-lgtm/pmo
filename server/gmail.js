// Integração real com Gmail via OAuth 2.0 (googleapis).
// NUNCA pede senha. O usuário autoriza com suas próprias credenciais OAuth
// (Client ID/Secret criados no Google Cloud) na tela "Status Gmail (OAuth)".
// Sem conexão configurada, grava o e-mail como .eml + anexos no disco (modo auditável offline).
import { google } from 'googleapis';
import fs from 'node:fs';
import path from 'node:path';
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
  return c.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: ['https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/gmail.modify']
  });
}

export async function exchangeCode(code) {
  const c = oauthClient();
  if (!c) throw new Error('Configure Client ID e Client Secret primeiro.');
  const { tokens } = await c.getToken(code);
  c.setCredentials(tokens);
  const oauth2 = google.oauth2({ version: 'v2', auth: c });
  const me = await oauth2.userinfo.get();
  saveConfig({ gmail: { refreshToken: tokens.refresh_token, connectedEmail: me.data.email } });
  return { email: me.data.email };
}

// Monta o payload MIME multipart/mixed com anexos PDF em Base64.
function buildMime({ from, to, cc, subject, bodyText, attachments, inReplyTo, references }) {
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
  lines.push(`--${boundary}`);
  lines.push('Content-Type: text/plain; charset="UTF-8"');
  lines.push('Content-Transfer-Encoding: 8bit');
  lines.push('');
  lines.push(bodyText);
  lines.push('');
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
