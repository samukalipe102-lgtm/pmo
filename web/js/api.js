// Cliente HTTP simples para a API local.
const API = {
  async get(path) {
    const r = await fetch(path);
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
    return r.json();
  },
  async post(path, body) {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || r.statusText);
    return j;
  },
  services: () => API.get('/api/services'),
  service: (id) => API.get('/api/service/' + id),
  selectors: () => API.get('/api/selectors'),
  tree: (f = {}) => API.get('/api/tree?' + new URLSearchParams(Object.fromEntries(Object.entries(f).filter(([, v]) => v)))),
  nextProtocolo: () => API.get('/api/next-protocolo'),
  lookup: (tipo, q = '') => API.get('/api/lookup/' + tipo + (q ? '?q=' + encodeURIComponent(q) : '')),
  projetoOrigem: (codigo) => API.get('/api/projeto-origem/' + encodeURIComponent(String(codigo).trim())),
  criarChamado: (b) => API.post('/api/chamados', b),
  chamados: () => API.get('/api/chamados'),
  chamado: (p) => API.get('/api/chamados/' + p),
  resumoChamado: (p) => API.get('/api/chamados/' + p + '/resumo'),
  concluir: (p) => API.post('/api/chamados/' + p + '/concluir', {}),
  responder: (p, b) => API.post('/api/chamados/' + p + '/responder', b),
  savePricing: (b) => API.post('/api/pricing', b),
  getPricing: (id) => API.get('/api/pricing/' + id),
  listPricing: () => API.get('/api/pricing'),
  deletePricing: (id) => fetch('/api/pricing/' + id, { method: 'DELETE' }).then(r => r.json()),
  aprovarPricing: (id) => API.post('/api/pricing/' + id + '/aprovar', {}),
  gmailStatus: () => API.get('/api/gmail/status'),
  gmailCreds: (b) => API.post('/api/gmail/creds', b),
  geminiStatus: () => API.get('/api/gemini/status'),
  geminiKey: (apiKey) => API.post('/api/gemini/key', { apiKey }),
  teamsConfig: (apiKey) => API.post('/api/teams/config', { apiKey }),
  gmailAuthUrl: () => API.get('/api/gmail/auth-url'),
  gmailExchange: (code) => API.post('/api/gmail/exchange', { code }),
  gmailConnectUrl: () => API.post('/api/gmail/connect-url', {}),
  gmailConnectWait: () => API.post('/api/gmail/connect-wait', {}),
  demanda: (servicoId) => API.post('/api/demanda', { servicoId }),
  kb: (q = '') => API.get('/api/kb' + (q ? '?q=' + encodeURIComponent(q) : '')),
  chatParceiros: () => API.get('/api/chat/parceiros'),
  chatHistorico: (parceiro) => API.get('/api/chat/historico?parceiro=' + encodeURIComponent(parceiro)),
  chatEnviar: (b) => API.post('/api/chat/enviar', b),
  chatEspontanea: (parceiro, papel, force) => API.get('/api/chat/espontanea?' + new URLSearchParams(Object.fromEntries(Object.entries({ parceiro: parceiro || '', papel: papel || '', force: force ? '1' : '' }).filter(([, v]) => v)))),
  notificacoes: () => API.get('/api/notificacoes'),
  notificacoesLer: (parceiro) => API.post('/api/notificacoes/ler', parceiro ? { parceiro } : {}),
  kbArtigo: (slug) => API.get('/api/kb/' + slug)
};
window.API = API;
