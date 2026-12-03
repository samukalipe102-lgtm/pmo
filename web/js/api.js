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
  estruturaEscritorios: () => API.get('/api/estrutura-escritorios'),
  projetoOrigem: (codigo) => API.get('/api/projeto-origem/' + encodeURIComponent(String(codigo).trim())),
  clienteProjetoAtivo: (nome) => API.get('/api/cliente-projeto-ativo?nome=' + encodeURIComponent(String(nome || '').trim())),
  criarChamado: (b) => API.post('/api/chamados', b),
  chamados: () => API.get('/api/chamados'),
  chamado: (p) => API.get('/api/chamados/' + p),
  resumoChamado: (p) => API.get('/api/chamados/' + p + '/resumo'),
  concluir: (p, b) => API.post('/api/chamados/' + p + '/concluir', b || {}),
  responder: (p, b) => API.post('/api/chamados/' + p + '/responder', b),
  enviarPdfChamado: (p, b) => API.post('/api/chamados/' + p + '/enviar-pdf', b || {}),
  registrarTramite: (p, b) => API.post('/api/chamados/' + p + '/tramite', b || {}),
  savePricing: (b) => API.post('/api/pricing', b),
  getPricing: (id) => API.get('/api/pricing/' + id),
  listPricing: () => API.get('/api/pricing'),
  deletePricing: (id) => fetch('/api/pricing/' + id, { method: 'DELETE' }).then(r => r.json()),
  aprovarPricing: (id) => API.post('/api/pricing/' + id + '/aprovar', {}),
  redistribuirPricing: (id, b) => API.post('/api/pricing/' + id + '/redistribuir', b),
  redistribuicaoChamado: (p) => API.get('/api/chamados/' + p + '/redistribuicao'),
  gerarEvidencias: (p, b) => API.post('/api/chamados/' + p + '/gerar-evidencias', b || {}),
  sapPeps: () => API.get('/api/sap/peps'),
  patchPepStatus: (codigo, b) => fetch('/api/peps/' + encodeURIComponent(codigo) + '/status', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }).then(r => r.json()),
  apontarPep: (codigo, b) => fetch('/api/peps/' + encodeURIComponent(codigo) + '/apontamento', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }).then(r => r.json()),
  despesasFaturar: () => API.get('/api/sap/despesas-faturar'),
  gmailStatus: () => API.get('/api/gmail/status'),
  gmailCreds: (b) => API.post('/api/gmail/creds', b),
  gmailAuthUrl: () => API.get('/api/gmail/auth-url'),
  gmailExchange: (code) => API.post('/api/gmail/exchange', { code }),
  gmailConnectUrl: () => API.post('/api/gmail/connect-url', {}),
  gmailConnectWait: () => API.post('/api/gmail/connect-wait', {}),
  demanda: (servicoId) => API.post('/api/demanda', { servicoId }),
  // Novo Microsoft Teams
  teamsPresenca: () => API.get('/api/teams/presenca'),
  teamsSetPresenca: (status) => API.post('/api/teams/presenca', { status }),
  teamsContatos: (q = '') => API.get('/api/teams/contatos' + (q ? '?q=' + encodeURIComponent(q) : '')),
  teamsChats: () => API.get('/api/teams/chats'),
  teamsChat: (id) => API.get('/api/teams/chats/' + id),
  teamsAbrirChat: (nome) => API.post('/api/teams/chats', { nome }),
  teamsCanais: () => API.get('/api/teams/canais'),
  teamsMensagens: (id, marcar = true) => API.get('/api/teams/chats/' + id + '/mensagens' + (marcar ? '' : '?marcar=0')),
  teamsEnviar: (id, b) => API.post('/api/teams/chats/' + id + '/mensagens', b),
  teamsFixar: (id, fixado) => API.post('/api/teams/chats/' + id + '/fixar', { fixado }),
  teamsArquivosChat: (id) => API.get('/api/teams/chats/' + id + '/arquivos'),
  teamsEmail: (id, b) => API.post('/api/teams/chats/' + id + '/email', b),
  teamsArquivos: () => API.get('/api/teams/arquivos'),
  teamsBusca: (q) => API.get('/api/teams/busca?q=' + encodeURIComponent(q || '')),
  teamsChamados: (q = '') => API.get('/api/teams/chamados' + (q ? '?q=' + encodeURIComponent(q) : '')),
  teamsAtividade: () => API.get('/api/teams/atividade'),
  teamsCalendario: () => API.get('/api/teams/calendario'),
  dashPeps: () => API.get('/api/dashboards/peps'),
  dashClientes: () => API.get('/api/dashboards/clientes'),
  kb: (q = '') => API.get('/api/kb' + (q ? '?q=' + encodeURIComponent(q) : '')),
  kbArtigo: (slug) => API.get('/api/kb/' + slug)
};
window.API = API;
