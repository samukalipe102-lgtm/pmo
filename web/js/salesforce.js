// Salesforce (Approvals) — Lightning Console: header global (busca, favoritos, ações rápidas, setup,
// notificações, avatar), barra de navegação com Console Tabs fecháveis + sub-abas, Approvals Home em
// 2 colunas e fichas de Opportunity / Account / User. Dados: SQLite (sf_*). Ambiente de CONSULTA:
// nenhum botão preenche a Pricing Tool; o analista copia os dados.
(function () {
  const { el, toast } = UI;
  const brl = (v) => 'BRL ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const brlK = (v) => { const n = Number(v) || 0; return 'BRL ' + (n >= 1e6 ? (n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + 'M' : n >= 1e3 ? Math.round(n / 1e3).toLocaleString('pt-BR') + 'K' : n.toLocaleString('pt-BR')); };
  const dt = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : (s || ''); };
  const V = (v) => (v == null || String(v).trim() === '' ? '' : String(v));
  const STAGES = ['Identify', 'Assess', 'Propose', 'Interact', 'Won'];
  const COR_STAGE = { Identify: '#0B5CAB', Assess: '#1B96FF', Propose: '#9050E9', Interact: '#FE9339', Won: '#2E844A' };
  // Logo PwC como imagem (o CSS global do módulo não deforma o conteúdo de um <img>).
  const LOGO_SRC = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60"><rect x="62" y="2" width="16" height="16" fill="#FFB600"/><rect x="80" y="6" width="22" height="14" fill="#EB8C00"/><rect x="70" y="14" width="26" height="10" fill="#D04A02" opacity=".92"/><text x="2" y="54" font-family="Georgia, \'Times New Roman\', serif" font-size="36" font-weight="bold" fill="#2D2D2D">pwc</text></svg>');
  const ICO = {
    search: '<svg viewBox="0 0 20 20" width="14" height="14"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="#747474" stroke-width="2"/><path d="M13 13 L18 18" stroke="#747474" stroke-width="2.2" stroke-linecap="round"/></svg>',
    star: '<svg viewBox="0 0 20 20" width="18" height="18"><path d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.8 4.9 17.4l1-5.6-4.1-4 5.7-.8z" fill="currentColor"/></svg>',
    plus: '<svg viewBox="0 0 20 20" width="18" height="18"><rect x="1" y="1" width="18" height="18" rx="4" fill="currentColor"/><path d="M10 5v10M5 10h10" stroke="#FFF" stroke-width="2.2" stroke-linecap="round"/></svg>',
    gear: '<svg viewBox="0 0 20 20" width="18" height="18"><path fill="currentColor" d="M11.3 1l.4 2.3c.6.2 1.1.5 1.6.9l2.2-.8 1.3 2.2-1.8 1.5c.1.6.1 1.2 0 1.8l1.8 1.5-1.3 2.2-2.2-.8c-.5.4-1 .7-1.6.9l-.4 2.3H8.7l-.4-2.3c-.6-.2-1.1-.5-1.6-.9l-2.2.8-1.3-2.2 1.8-1.5c-.1-.6-.1-1.2 0-1.8L3.2 5.6l1.3-2.2 2.2.8c.5-.4 1-.7 1.6-.9L8.7 1zM10 6.6a3.4 3.4 0 100 6.8 3.4 3.4 0 000-6.8z" transform="translate(0 1.5)"/></svg>',
    bell: '<svg viewBox="0 0 20 20" width="18" height="18"><path fill="currentColor" d="M10 2a5 5 0 015 5v3.6l1.6 2.6c.3.5 0 1.1-.6 1.1H4c-.6 0-.9-.6-.6-1.1L5 10.6V7a5 5 0 015-5zm-2 14h4a2 2 0 01-4 0z"/></svg>',
    launcher: '<svg viewBox="0 0 18 18" width="18" height="18">' + [0, 1, 2].map(r => [0, 1, 2].map(c => `<circle cx="${3 + c * 6}" cy="${3 + r * 6}" r="1.8" fill="#5C5C5C"/>`).join('')).join('') + '</svg>',
    opp: '<svg viewBox="0 0 20 20" width="16" height="16"><path fill="#FFF" d="M3 6l3.5 3L10 3l3.5 6L17 6l-1.6 9H4.6z"/></svg>',
    acc: '<svg viewBox="0 0 20 20" width="16" height="16"><path fill="#FFF" d="M4 3h8v14H4zM13 8h3v9h-3zM6 5h2v2H6zm3 0h2v2H9zM6 9h2v2H6zm3 0h2v2H9zm-3 4h2v2H6zm3 0h2v2H9z"/></svg>',
    user: '<svg viewBox="0 0 20 20" width="16" height="16"><circle cx="10" cy="7" r="3.5" fill="#FFF"/><path fill="#FFF" d="M3.5 17c.6-3.4 3.2-5.3 6.5-5.3s5.9 1.9 6.5 5.3z"/></svg>',
    home: '<svg viewBox="0 0 20 20" width="16" height="16"><path fill="#FFF" d="M10 3l7 6h-2v8h-4v-5H9v5H5V9H3z"/></svg>',
    search2: '<svg viewBox="0 0 20 20" width="16" height="16"><circle cx="8.5" cy="8.5" r="5" fill="none" stroke="#FFF" stroke-width="2"/><path d="M12.5 12.5L17 17" stroke="#FFF" stroke-width="2.2"/></svg>'
  };
  const COR_OBJ = { opp: '#FF5D2D', acc: '#5867E8', user: '#0176D3', home: '#D04A02', approvals: '#D04A02', opps: '#FF5D2D', accounts: '#5867E8', search: '#747474' };
  const ico = (tipo) => el('span', { class: 'sf-oico', style: 'background:' + (COR_OBJ[tipo] || '#747474'), html: ICO[{ opps: 'opp', accounts: 'acc', approvals: 'home', search: 'search2' }[tipo] || tipo] || ICO.opp });

  // Navegação fixa do console + abas de registro (workspace tabs) com sub-abas.
  const NAV = [['approvals', 'Approvals Home', false], ['home', 'Home', false], ['opps', 'Opportunities', true], ['accounts', 'Accounts', true]];
  const S = { root: null, op: null, prefs: { follow: [], fav: [], recent: [], done: [] }, ativo: 'approvals', ws: [], filtroStage: '', menu: null };
  const chaveDe = (tipo, id) => tipo + ':' + id;

  async function render(root) {
    S.root = root;
    try {
      if (!S.op) S.op = await API.get('/api/sf/opcoes');
      S.prefs = await API.get('/api/sf/prefs');
    } catch (e) { root.textContent = 'Erro: ' + e.message; return; }
    montar();
  }

  // ---------------- Abas do console ----------------
  function wsAtivo() { return S.ws.find(w => w.key === S.ativo) || null; }
  // Abre um registro: dentro de uma aba de registro vira SUB-ABA; a partir de Home/listas vira nova aba.
  function abrir(tipo, id, titulo, { sub = false } = {}) {
    const key = chaveDe(tipo, id);
    const pai = sub ? wsAtivo() : null;
    if (pai && pai.key !== key) {
      if (!pai.subs.some(s => s.key === key)) pai.subs.push({ key, tipo, id, titulo: titulo || key });
      pai.sub = key;
    } else {
      let w = S.ws.find(x => x.key === key);
      if (!w) { w = { key, tipo, id, titulo: titulo || key, subs: [], sub: key }; S.ws.push(w); }
      S.ativo = key;
      w.sub = key;
    }
    montar();
  }
  function navegar(k) { S.ativo = k; montar(); }
  function fecharWs(key) {
    const i = S.ws.findIndex(w => w.key === key);
    if (i < 0) return;
    S.ws.splice(i, 1);
    if (S.ativo === key) S.ativo = S.ws[i] ? S.ws[i].key : (S.ws[i - 1] ? S.ws[i - 1].key : 'approvals');
    montar();
  }
  function fecharSub(w, key) { w.subs = w.subs.filter(s => s.key !== key); if (w.sub === key) w.sub = w.key; montar(); }
  function tituloAba(key, titulo) {
    S.ws.forEach(w => { if (w.key === key) w.titulo = titulo; w.subs.forEach(s => { if (s.key === key) s.titulo = titulo; }); });
    S.root.querySelectorAll('[data-tabkey="' + key + '"] .sf-ctab-t').forEach(n => { n.textContent = titulo; n.title = titulo; });
  }
  async function marcarRecente(tipo, id, titulo) {
    try { S.prefs = await API.post('/api/sf/prefs', { tipo: 'recent', chave: chaveDe(tipo, id), valor: { tipo, id, titulo } }); } catch (_) {}
  }
  const temPref = (tipo, chave) => (S.prefs[tipo] || []).some(p => p.chave === chave);
  async function alternarPref(tipo, chave, valor) {
    const on = !temPref(tipo, chave);
    S.prefs = await API.post('/api/sf/prefs', { tipo, chave, on, valor });
    return on;
  }

  // ---------------- Montagem ----------------
  function fecharMenus() { if (S.menu) { S.menu.remove(); S.menu = null; } }
  function popMenu(ancora, itens, { largura = 260, classe = '' } = {}) {
    fecharMenus();
    const r = ancora.getBoundingClientRect(), base = S.root.querySelector('.sf-root').getBoundingClientRect();
    const m = el('div', { class: 'sf-pop ' + classe, style: `top:${r.bottom - base.top + 4}px; left:${Math.max(4, Math.min(r.left - base.left, base.width - largura - 8))}px; width:${largura}px` }, itens);
    m.addEventListener('mousedown', (e) => e.stopPropagation());
    S.root.querySelector('.sf-root').appendChild(m);
    S.menu = m;
    return m;
  }
  const itemMenu = (txt, fn, extra) => el('div', { class: 'sf-pop-i' + (extra ? ' ' + extra : ''), onclick: () => { fecharMenus(); fn && fn(); } }, [txt instanceof Node ? txt : document.createTextNode(txt)]);
  const tituloMenu = (t) => el('div', { class: 'sf-pop-h', text: t });

  function montar() {
    fecharMenus();
    const root = S.root; root.innerHTML = '';
    const w = el('div', { class: 'sf-root' });
    w.addEventListener('mousedown', () => { fecharMenus(); fecharBusca(); });
    w.appendChild(header());
    w.appendChild(barraConsole());
    const atual = wsAtivo();
    if (atual && atual.subs.length) w.appendChild(barraSubabas(atual));
    const main = el('div', { class: 'sf-main' });
    w.appendChild(main);
    root.appendChild(w);
    const alvo = atual ? (atual.subs.find(s => s.key === atual.sub) || atual) : null;
    if (!alvo) {
      if (S.ativo === 'home') homePadrao(main);
      else if (S.ativo === 'opps') opportunityList(main);
      else if (S.ativo === 'accounts') accountList(main);
      else approvalsHome(main);
    } else if (alvo.tipo === 'opp') opportunityDetail(main, alvo.id);
    else if (alvo.tipo === 'acc') accountDetail(main, alvo.id);
    else if (alvo.tipo === 'user') userDetail(main, alvo.id);
    else if (alvo.tipo === 'search') searchView(main, alvo.id);
  }

  // Header global: logo PwC + ajuda | busca | ★ + ⚙ 🔔 avatar
  let buscaTimer = null, buscaPop = null;
  function fecharBusca() { if (buscaPop) { buscaPop.remove(); buscaPop = null; } }
  function header() {
    const busca = el('input', { type: 'text', class: 'sf-search', placeholder: 'Search...', 'data-act': 'sf-search', autocomplete: 'off' });
    const box = el('div', { class: 'sf-search-box' }, [el('span', { class: 'sf-search-ico', html: ICO.search }), busca]);
    box.addEventListener('mousedown', (e) => e.stopPropagation());
    busca.addEventListener('input', () => { clearTimeout(buscaTimer); buscaTimer = setTimeout(() => sugerir(box, busca.value), 140); });
    busca.addEventListener('focus', () => { if (busca.value.trim().length >= 2) sugerir(box, busca.value); });
    busca.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { fecharBusca(); busca.blur(); }
      if (e.key === 'Enter' && busca.value.trim()) { fecharBusca(); abrir('search', busca.value.trim(), 'Search: ' + busca.value.trim()); }
    });
    const pendentes = (S.notif || 0);
    const util = (k, html, titulo, fn) => el('button', { class: 'sf-util sf-util-' + k, 'data-act': 'util-' + k, title: titulo, html, onclick: (e) => { e.stopPropagation(); fn(e.currentTarget); } });
    const sino = util('bell', ICO.bell + (pendentes ? `<span class="sf-bell-n">${pendentes}</span>` : ''), 'Notifications', menuNotificacoes);
    const ini = String((S.op && S.op.operador && S.op.operador.nome) || 'Samuel Filipe').split(' ').map(p => p[0]).slice(0, 2).join('');
    const h = el('div', { class: 'sf-global' }, [
      el('div', { class: 'sf-brand' }, [
        el('img', { class: 'sf-logo-img', src: LOGO_SRC, alt: 'PwC', width: '58', height: '29' }),
        el('button', { class: 'sf-help', 'data-act': 'help', title: 'Help', text: '?', onclick: (e) => { e.stopPropagation(); menuAjuda(e.currentTarget); } })
      ]),
      box,
      el('div', { class: 'sf-utils' }, [
        util('fav', ICO.star, 'Favorites', menuFavoritos),
        util('quick', ICO.plus, 'Global Actions', menuAcoesRapidas),
        util('setup', ICO.gear, 'Setup', menuSetup),
        sino,
        el('button', { class: 'sf-avatar', 'data-act': 'avatar', title: 'View profile', text: ini, onclick: (e) => { e.stopPropagation(); menuAvatar(e.currentTarget); } })
      ])
    ]);
    if (S.notif == null) API.get('/api/sf/tasks').then(t => { S.notif = t.filter(x => !x.concluida && (x.atrasada || x.hoje || x.tipo === 'Acceptance Summary')).length; const n = S.root.querySelector('.sf-util-bell'); if (n && S.notif) n.innerHTML = ICO.bell + `<span class="sf-bell-n">${S.notif}</span>`; }).catch(() => {});
    return h;
  }

  async function sugerir(box, termo) {
    const q = String(termo || '').trim();
    if (q.length < 2) { fecharBusca(); return; }
    let r;
    try { r = await API.get('/api/sf/search?q=' + encodeURIComponent(q)); } catch (e) { return; }
    fecharBusca();
    const grupo = (titulo, itens, fn) => itens.length ? [el('div', { class: 'sf-sg-h', text: titulo })].concat(itens.map(fn)) : [];
    const linha = (tipo, t, sub, onclick) => el('div', { class: 'sf-sg-i', 'data-sg': tipo, onclick: () => { fecharBusca(); onclick(); } }, [ico(tipo), el('div', { class: 'sf-sg-txt' }, [el('div', { class: 'sf-sg-t', text: t }), el('div', { class: 'sf-sg-s', text: sub })])]);
    const conteudo = [].concat(
      grupo('Opportunities', r.opportunities, o => linha('opp', o.name, ['Opportunity', o.account_name, o.opp_uid, o.stage].filter(Boolean).join(' • '), () => abrir('opp', o.id, o.name))),
      grupo('Accounts', r.accounts, a => linha('acc', a.name, ['Account', a.party_type, a.bp ? 'BP ' + a.bp : '', a.city_state].filter(Boolean).join(' • '), () => abrir('acc', a.id, a.name))),
      grupo('People', r.people, p => linha('user', p.nome, ['User', p.cargo, p.los, p.escritorio].filter(Boolean).join(' • '), () => abrir('user', p.nome, p.nome)))
    );
    if (!conteudo.length) conteudo.push(el('div', { class: 'sf-sg-vazio', text: 'No results for "' + q + '"' }));
    conteudo.push(el('div', { class: 'sf-sg-all', 'data-act': 'search-all', text: '🔍 Show more results for "' + q + '"', onclick: () => { fecharBusca(); abrir('search', q, 'Search: ' + q); } }));
    buscaPop = el('div', { class: 'sf-sg' }, conteudo);
    buscaPop.addEventListener('mousedown', (e) => e.stopPropagation());
    box.appendChild(buscaPop);
  }

  function menuAjuda(a) {
    popMenu(a, [tituloMenu('Help & Training'),
      el('div', { class: 'sf-pop-txt', text: 'Approvals (Lightning Console) — consulta de Oportunidades, Contas e Usuários do Salesforce PwC Brasil.' }),
      el('div', { class: 'sf-pop-txt', text: 'Busca global: cliente, projeto, Opportunity Unique ID (18), código BP, sócio/gerente ou filial PwC.' }),
      el('div', { class: 'sf-pop-txt', text: 'Registros abertos viram abas do console; links dentro de um registro abrem sub-abas.' })], { largura: 320 });
  }
  function menuFavoritos(a) {
    const atual = wsAtivo();
    const alvo = atual ? (atual.subs.find(s => s.key === atual.sub) || atual) : null;
    const itens = [];
    if (alvo && alvo.tipo !== 'search') {
      const fav = temPref('fav', alvo.key);
      itens.push(itemMenu((fav ? '★ Remove from Favorites: ' : '☆ Add to Favorites: ') + alvo.titulo, async () => { await alternarPref('fav', alvo.key, { tipo: alvo.tipo, id: alvo.id, titulo: alvo.titulo }); toast(fav ? 'Removed from Favorites.' : 'Added to Favorites.', 'ok'); montar(); }, 'sf-pop-add'));
    }
    itens.push(tituloMenu('Favorites'));
    const favs = S.prefs.fav || [];
    if (!favs.length) itens.push(el('div', { class: 'sf-pop-txt', text: 'No favorites yet. Open a record and click ★ to add it.' }));
    favs.forEach(f => itens.push(itemMenu(el('span', {}, [ico(f.valor.tipo), document.createTextNode(' ' + f.valor.titulo)]), () => abrir(f.valor.tipo, f.valor.id, f.valor.titulo))));
    popMenu(a, itens, { largura: 320 });
  }
  function menuAcoesRapidas(a) {
    popMenu(a, [tituloMenu('Global Actions'),
      itemMenu('New Opportunity', () => modalOpp(null)),
      itemMenu('Open My Approvals queue', () => navegar('approvals')),
      itemMenu('All Opportunities', () => navegar('opps')),
      itemMenu('All Accounts', () => navegar('accounts'))]);
  }
  function menuSetup(a) {
    popMenu(a, [tituloMenu('Setup'),
      el('div', { class: 'sf-pop-txt', text: 'Org: PwC Brasil • App: Approvals (Lightning Console)' }),
      el('div', { class: 'sf-pop-txt', text: `Users (base oficial): ${(S.op.socios || []).length + (S.op.gerentes || []).length} • Contracting Entities: ${(S.op.entidades || []).length}` }),
      itemMenu('Refresh data', async () => { S.op = await API.get('/api/sf/opcoes'); S.notif = null; montar(); toast('Data refreshed.', 'ok'); })]);
  }
  async function menuNotificacoes(a) {
    const m = popMenu(a, [tituloMenu('Notifications'), el('div', { class: 'sf-pop-txt', text: 'Loading...' })], { largura: 340 });
    let t = [];
    try { t = await API.get('/api/sf/tasks'); } catch (_) {}
    const pend = t.filter(x => !x.concluida && (x.atrasada || x.hoje || x.tipo === 'Acceptance Summary')).slice(0, 8);
    m.innerHTML = '';
    m.appendChild(tituloMenu('Notifications'));
    if (!pend.length) m.appendChild(el('div', { class: 'sf-pop-txt', text: "You're all caught up." }));
    pend.forEach(x => m.appendChild(itemMenu(el('div', {}, [el('div', { class: 'sf-n-t', text: x.titulo + ' — ' + x.opp }), el('div', { class: 'sf-n-s', text: (x.atrasada ? 'Overdue • ' : x.hoje ? 'Due today • ' : '') + (x.prazo ? 'Due ' + dt(x.prazo) : 'No due date') })]), () => abrir('opp', x.opp_id, x.opp))));
  }
  function menuAvatar(a) {
    const nome = (S.op.operador && S.op.operador.nome) || 'Samuel Filipe', email = (S.op.operador && S.op.operador.email) || '';
    popMenu(a, [el('div', { class: 'sf-av-card' }, [el('div', { class: 'sf-avatar big', text: nome.split(' ').map(p => p[0]).slice(0, 2).join('') }), el('div', {}, [el('div', { class: 'sf-n-t', text: nome }), el('div', { class: 'sf-n-s', text: email }), el('div', { class: 'sf-n-s', text: 'Analista PMO • BS Finanças' })])]),
      itemMenu('Following (' + (S.prefs.follow || []).length + ')', () => menuSeguindo(a))], { largura: 300 });
  }
  function menuSeguindo(a) {
    const it = [tituloMenu('Following')];
    (S.prefs.follow || []).forEach(f => it.push(itemMenu(el('span', {}, [ico(f.valor.tipo), document.createTextNode(' ' + f.valor.titulo)]), () => abrir(f.valor.tipo, f.valor.id, f.valor.titulo))));
    if (it.length === 1) it.push(el('div', { class: 'sf-pop-txt', text: 'You are not following any records.' }));
    popMenu(a, it, { largura: 300 });
  }

  // Barra do console: App Launcher + "Approvals" + navegação + abas fecháveis
  function barraConsole() {
    const tabs = el('div', { class: 'sf-ctabs' });
    NAV.forEach(([k, t, menu]) => {
      const on = S.ativo === k;
      const tab = el('div', { class: 'sf-nav' + (on ? ' on' : ''), 'data-tab': k, onclick: () => navegar(k) }, [el('span', { text: t })]);
      if (menu) tab.appendChild(el('button', { class: 'sf-caret', 'data-act': 'menu-' + k, title: t + ' menu', html: '<svg viewBox="0 0 10 10" width="10" height="10"><path d="M1.5 3.2L5 6.8l3.5-3.6" fill="none" stroke="#5C5C5C" stroke-width="1.6"/></svg>', onclick: (e) => { e.stopPropagation(); menuObjeto(k, e.currentTarget); } }));
      tabs.appendChild(tab);
    });
    S.ws.forEach(w => {
      const on = S.ativo === w.key;
      tabs.appendChild(el('div', { class: 'sf-ctab' + (on ? ' on' : ''), 'data-tabkey': w.key, title: w.titulo, onclick: () => navegar(w.key) }, [
        ico(w.tipo), el('span', { class: 'sf-ctab-t', text: w.titulo }),
        el('button', { class: 'sf-ctab-x', 'data-act': 'close-tab', title: 'Close ' + w.titulo, html: '<svg viewBox="0 0 10 10" width="9" height="9"><path d="M2 2l6 6M8 2L2 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>', onclick: (e) => { e.stopPropagation(); fecharWs(w.key); } })
      ]));
    });
    return el('div', { class: 'sf-appbar' }, [
      el('button', { class: 'sf-launcher', 'data-act': 'launcher', title: 'App Launcher', html: ICO.launcher, onclick: (e) => { e.stopPropagation(); appLauncher(); } }),
      el('div', { class: 'sf-appname', text: 'Approvals' }),
      tabs
    ]);
  }
  function barraSubabas(w) {
    const lista = [{ key: w.key, tipo: w.tipo, titulo: w.titulo, principal: true }].concat(w.subs);
    return el('div', { class: 'sf-subbar' }, lista.map(s => el('div', { class: 'sf-subtab' + (w.sub === s.key ? ' on' : ''), 'data-tabkey': s.key, onclick: () => { w.sub = s.key; montar(); } }, [
      ico(s.tipo), el('span', { class: 'sf-ctab-t', text: s.titulo }),
      s.principal ? null : el('button', { class: 'sf-ctab-x', 'data-act': 'close-subtab', title: 'Close ' + s.titulo, html: '<svg viewBox="0 0 10 10" width="9" height="9"><path d="M2 2l6 6M8 2L2 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>', onclick: (e) => { e.stopPropagation(); fecharSub(w, s.key); } })
    ])));
  }
  function menuObjeto(k, a) {
    const tipo = k === 'opps' ? 'opp' : 'acc';
    const recentes = (S.prefs.recent || []).filter(r => r.valor && r.valor.tipo === tipo).slice(0, 6);
    const it = [itemMenu(k === 'opps' ? 'All Opportunities' : 'All Accounts', () => navegar(k))];
    if (k === 'opps') it.push(itemMenu('+ New Opportunity', () => modalOpp(null)));
    it.push(tituloMenu('Recent records'));
    if (!recentes.length) it.push(el('div', { class: 'sf-pop-txt', text: 'No recent records.' }));
    recentes.forEach(r => it.push(itemMenu(el('span', {}, [ico(tipo), document.createTextNode(' ' + r.valor.titulo)]), () => abrir(tipo, r.valor.id, r.valor.titulo))));
    popMenu(a, it, { largura: 300 });
  }
  function appLauncher() {
    const m = UI.makeModal({ title: 'App Launcher', width: 620 });
    m.root.classList.add('sf-modal');
    const apps = [['Approvals', 'Acceptance Summary, R&I Review e oportunidades', () => navegar('approvals')], ['Sales', 'Oportunidades e pipeline', () => navegar('opps')], ['Accounts', 'Clientes e firmas PwC', () => navegar('accounts')]];
    m.body.appendChild(el('div', { class: 'sf-sec-h', text: 'Apps' }));
    m.body.appendChild(el('div', { class: 'sf-launch-grid' }, apps.map(([n, d, fn]) => el('div', { class: 'sf-launch-app', onclick: () => { m.close(); fn(); } }, [el('div', { class: 'sf-launch-ico', text: n[0] }), el('div', {}, [el('div', { class: 'sf-n-t', text: n }), el('div', { class: 'sf-n-s', text: d })])]))));
    m.body.appendChild(el('div', { class: 'sf-sec-h', text: 'Items' }));
    m.body.appendChild(el('div', { class: 'sf-launch-items' }, [['Opportunities', 'opps'], ['Accounts', 'accounts'], ['Home', 'home']].map(([n, k]) => el('a', { href: '#', class: 'sf-link', text: n, onclick: (e) => { e.preventDefault(); m.close(); navegar(k); } }))));
    m.foot.appendChild(el('div')); m.foot.appendChild(el('button', { class: 'sf-btn', text: 'Close', onclick: () => m.close() }));
  }

  // ---------------- Componentes ----------------
  const badgeAcc = (s) => el('span', { class: 'sf-badge ' + (s === 'Approved' ? 'ok' : 'pend'), text: s || 'Pending' });
  // sub=true: link dentro de um registro (abre como sub-aba do registro atual).
  const linkOpp = (o, sub) => el('a', { href: '#', class: 'sf-link', 'data-link': 'opp', text: o.name, onclick: (e) => { e.preventDefault(); abrir('opp', o.id, o.name, { sub }); } });
  const linkUser = (nome, sub) => nome ? el('a', { href: '#', class: 'sf-link', 'data-user': nome, text: nome, onclick: (e) => { e.preventDefault(); abrir('user', nome, nome, { sub }); } }) : document.createTextNode('');
  const linkAcc = (id, nome, sub) => id ? el('a', { href: '#', class: 'sf-link', 'data-link': 'acc', text: nome, onclick: (e) => { e.preventDefault(); abrir('acc', id, nome, { sub }); } }) : document.createTextNode(V(nome));
  function copiar(txt) {
    const fallback = () => { const t = el('textarea', { style: 'position:fixed;left:-999px' }); t.value = txt; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (_) {} t.remove(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(fallback); else fallback();
    toast('Copiado: ' + txt, 'ok');
  }
  const btnCopiar = (txt) => el('button', { class: 'sf-copy', title: 'Copy', 'data-act': 'copiar', html: '<svg viewBox="0 0 14 14" width="12" height="12"><rect x="4.5" y="1.5" width="8" height="8" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="1.5" y="4.5" width="8" height="8" rx="1.2" fill="#FFF" stroke="currentColor" stroke-width="1.3"/></svg>', onclick: (e) => { e.stopPropagation(); copiar(txt); } });
  const card = (titulo, tipo, corpo, acoes) => el('article', { class: 'sf-card' }, [
    el('header', { class: 'sf-card-head' }, [tipo ? ico(tipo) : null, el('h2', { class: 'sf-card-h', text: titulo }), acoes ? el('div', { class: 'sf-card-acts' }, acoes) : null]),
    el('div', { class: 'sf-card-body' }, corpo)
  ]);

  function tabelaOpps(rows, { sub = false, cols = 'full', vazio = 'No items to display.' } = {}) {
    const t = el('table', { class: 'sf-tbl' });
    const heads = cols === 'recent' ? ['Opportunity Name', 'Account Name', 'Opportunity Unique ID', 'Opportunity Lead', 'Stage']
      : ['Opportunity Name', 'Account Name', 'Opportunity Unique ID', 'Amount', 'Stage', 'Close Date', 'Acceptance Summary Status', 'Opportunity Lead'];
    t.appendChild(el('thead', {}, [el('tr', {}, heads.map(h => el('th', { text: h })))]));
    const tb = el('tbody');
    if (!rows.length) tb.appendChild(el('tr', {}, [el('td', { colspan: String(heads.length), class: 'sf-vazio', text: vazio })]));
    rows.forEach(o => {
      const uid = el('td', { class: 'sf-mono' }, [document.createTextNode(o.opp_uid + ' '), btnCopiar(o.opp_uid)]);
      const lead = el('td', {}, o.lead ? [linkUser(o.lead, sub)] : []);
      tb.appendChild(el('tr', { 'data-id': String(o.id) }, cols === 'recent'
        ? [el('td', {}, [linkOpp(o, sub)]), el('td', {}, [linkAcc(o.account_id, o.account_name, sub)]), uid, lead, el('td', {}, [stagePill(o.stage)])]
        : [el('td', {}, [linkOpp(o, sub)]), el('td', {}, [linkAcc(o.account_id, o.account_name, sub)]), uid,
          el('td', { class: 'num', text: brl(o.amount) }), el('td', {}, [stagePill(o.stage)]), el('td', { text: dt(o.close_date) }),
          el('td', {}, [badgeAcc(o.acceptance_status)]), lead]));
    });
    t.appendChild(tb);
    return el('div', { class: 'sf-tbl-wrap' }, [t]);
  }
  const stagePill = (st) => el('span', { class: 'sf-stage-pill', style: 'border-color:' + (COR_STAGE[st] || '#747474') + '; color:' + (COR_STAGE[st] || '#444') }, [el('i', { style: 'background:' + (COR_STAGE[st] || '#747474') }), document.createTextNode(V(st))]);

  // ---------------- Approvals Home (2 colunas: ~65% / ~35%) ----------------
  async function approvalsHome(main) {
    let opps = [], tarefas = [], chave = { clientes: [], regioes: [] };
    try { [opps, tarefas, chave] = await Promise.all([API.get('/api/sf/opportunities'), API.get('/api/sf/tasks'), API.get('/api/sf/key-accounts')]); } catch (e) { toast(e.message, 'err'); }
    const pend = opps.filter(o => o.acceptance_status !== 'Approved');
    const col1 = el('div', { class: 'sf-col-main' }), col2 = el('div', { class: 'sf-col-side' });
    main.appendChild(el('div', { class: 'sf-home2' }, [col1, col2]));

    // Acceptance Summary — Pending
    const tp = el('table', { class: 'sf-tbl sf-tbl-wrapnames' });
    tp.appendChild(el('thead', {}, [el('tr', {}, ['Opportunity Name', 'Account Name', 'Amount', 'Stage', 'Close Date', 'Acceptance Summary Status', ''].map(h => el('th', { text: h })))]));
    const tbp = el('tbody');
    if (!pend.length) tbp.appendChild(el('tr', {}, [el('td', { colspan: '7', class: 'sf-vazio', text: 'No pending Acceptance Summaries.' })]));
    pend.forEach(o => tbp.appendChild(el('tr', { 'data-id': String(o.id) }, [
      el('td', {}, [linkOpp(o)]), el('td', {}, [linkAcc(o.account_id, o.account_name)]), el('td', { class: 'num', text: brl(o.amount) }),
      el('td', {}, [stagePill(o.stage)]), el('td', { text: dt(o.close_date) }), el('td', {}, [badgeAcc(o.acceptance_status)]),
      el('td', { class: 'sf-rowact' }, [el('button', { class: 'sf-btn sf-btn-xs', 'data-act': 'row-menu', title: 'Show actions', html: '<svg viewBox="0 0 10 10" width="10" height="10"><path d="M1.5 3.2L5 6.8l3.5-3.6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>', onclick: (e) => { e.stopPropagation(); menuLinhaOpp(o, e.currentTarget); } })])
    ])));
    tp.appendChild(tbp);
    col1.appendChild(card('Acceptance Summary — Pending (' + pend.length + ')', 'approvals', [el('div', { class: 'sf-tbl-wrap' }, [tp])], [el('button', { class: 'sf-btn sf-btn-sm', text: 'View All', onclick: () => navegar('opps') })]));

    // Pipeline by Stage — funil interativo
    const max = Math.max(1, ...STAGES.map(st => opps.filter(o => o.stage === st).length));
    const listaStage = el('div', { class: 'sf-stage-list' });
    const funil = el('div', { class: 'sf-funnel' });
    const pintarStage = () => {
      funil.querySelectorAll('.sf-fun-row').forEach(r => r.classList.toggle('on', r.dataset.stage === S.filtroStage));
      listaStage.innerHTML = '';
      const f = S.filtroStage ? opps.filter(o => o.stage === S.filtroStage) : [];
      if (!S.filtroStage) { listaStage.appendChild(el('div', { class: 'sf-hint', text: 'Click a stage to filter the opportunity list.' })); return; }
      listaStage.appendChild(el('div', { class: 'sf-filter-h' }, [el('span', { text: `Opportunities in ${S.filtroStage} (${f.length})` }), el('a', { href: '#', class: 'sf-link', 'data-act': 'clear-stage', text: 'Clear filter', onclick: (e) => { e.preventDefault(); S.filtroStage = ''; pintarStage(); } })]));
      listaStage.appendChild(tabelaOpps(f, { vazio: 'No opportunities in this stage.' }));
    };
    STAGES.forEach(st => {
      const rows = opps.filter(o => o.stage === st), soma = rows.reduce((a, o) => a + (Number(o.amount) || 0), 0);
      const largura = 30 + 70 * (rows.length / max);
      funil.appendChild(el('div', { class: 'sf-fun-row', 'data-stage': st, title: `${st}: ${rows.length} • ${brl(soma)}`, onclick: () => { S.filtroStage = S.filtroStage === st ? '' : st; pintarStage(); } }, [
        el('div', { class: 'sf-fun-lb', text: st }),
        el('div', { class: 'sf-fun-track' }, [el('div', { class: 'sf-fun-bar', style: `width:${largura}%; background:${COR_STAGE[st]}` }, [el('span', { text: String(rows.length) })])]),
        el('div', { class: 'sf-fun-v', text: brlK(soma) })
      ]));
    });
    const legenda = el('div', { class: 'sf-fun-legend' }, STAGES.map(st => el('span', {}, [el('i', { style: 'background:' + COR_STAGE[st] }), document.createTextNode(st)])));
    col1.appendChild(card('Pipeline by Stage (Opportunities by Stage)', 'opps', [funil, legenda, listaStage]));
    pintarStage();

    // Recently Viewed Opportunities
    const vistos = (S.prefs.recent || []).filter(r => r.valor && r.valor.tipo === 'opp').map(r => opps.find(o => String(o.id) === String(r.valor.id))).filter(Boolean);
    const recentes = (vistos.length ? vistos : opps).slice(0, 8);
    col1.appendChild(card('Recently Viewed Opportunities', 'opps', [tabelaOpps(recentes, { cols: 'recent' })]));

    // My Approvals & Today's Tasks
    const pendT = tarefas.filter(t => !t.concluida).length;
    const lista = el('ul', { class: 'sf-tasks' });
    tarefas.slice(0, 12).forEach(t => {
      const chk = el('input', { type: 'checkbox', 'data-task': t.chave, title: 'Mark complete' });
      chk.checked = !!t.concluida;
      chk.addEventListener('change', async () => {
        try { S.prefs = await API.post('/api/sf/prefs', { tipo: 'done', chave: t.chave, on: chk.checked }); t.concluida = chk.checked; li.classList.toggle('done', chk.checked); S.notif = null; toast(chk.checked ? 'Task completed.' : 'Task reopened.', 'ok'); } catch (e) { chk.checked = !chk.checked; toast(e.message, 'err'); }
      });
      const li = el('li', { class: 'sf-task' + (t.concluida ? ' done' : '') + (t.atrasada && !t.concluida ? ' late' : '') }, [
        chk,
        el('div', { class: 'sf-task-b' }, [
          el('a', { href: '#', class: 'sf-link sf-task-t', text: t.titulo + ' — ' + t.opp, onclick: (e) => { e.preventDefault(); abrir('opp', t.opp_id, t.opp); } }),
          el('div', { class: 'sf-task-s' }, [el('span', { class: 'sf-task-tipo ' + (t.tipo === 'Acceptance Summary' ? 'acc' : 'ri'), text: t.tipo }), document.createTextNode(' • ' + (t.prazo ? (t.atrasada ? 'Overdue ' : t.hoje ? 'Today ' : 'Due ') + dt(t.prazo) : 'No due date') + ' • ' + t.status)])
        ])
      ]);
      lista.appendChild(li);
    });
    if (!tarefas.length) lista.appendChild(el('li', { class: 'sf-vazio', text: 'Nothing due today.' }));
    col2.appendChild(card("My Approvals & Today's Tasks (" + pendT + ')', 'approvals', [lista]));

    // Key Accounts & PwC Contracting Entities
    const corpoKa = el('div');
    corpoKa.appendChild(el('div', { class: 'sf-ka-h', text: 'Key Accounts' }));
    corpoKa.appendChild(el('ul', { class: 'sf-ka' }, chave.clientes.map(a => el('li', {}, [ico('acc'), el('div', {}, [linkAcc(a.id, a.name), el('div', { class: 'sf-task-s', text: `${a.n_opps} opp • ${brlK(a.total)}${a.city_state ? ' • ' + a.city_state : ''}` })])]))));
    corpoKa.appendChild(el('div', { class: 'sf-ka-h', text: 'PwC Contracting Entities' }));
    const chips = el('div', { class: 'sf-chips' });
    const ents = el('ul', { class: 'sf-ka' });
    let reg = S.regiao || 'SP';
    const pintarReg = () => {
      chips.querySelectorAll('.sf-chip').forEach(c => c.classList.toggle('on', c.dataset.reg === reg));
      ents.innerHTML = '';
      const r = chave.regioes.find(x => x.sigla === reg);
      (r ? r.entidades : []).forEach(a => ents.appendChild(el('li', {}, [ico('acc'), el('div', {}, [linkAcc(a.id, a.name), el('div', { class: 'sf-task-s', text: `CNPJ ${V(a.cnpj)} • ${a.n_opps} opp contracted` })])])));
      if (!ents.children.length) ents.appendChild(el('li', { class: 'sf-vazio', text: 'No entities in this region.' }));
    };
    chave.regioes.forEach(r => chips.appendChild(el('button', { class: 'sf-chip', 'data-reg': r.sigla, title: r.cidade + (r.uf ? ' - ' + r.uf : ''), text: r.sigla, onclick: () => { reg = r.sigla; S.regiao = reg; pintarReg(); } })));
    corpoKa.appendChild(chips); corpoKa.appendChild(ents);
    col2.appendChild(card('Key Accounts & PwC Contracting Entities', 'accounts', [corpoKa]));
    pintarReg();
  }

  function menuLinhaOpp(o, a) {
    popMenu(a, [
      itemMenu('View', () => abrir('opp', o.id, o.name)),
      itemMenu('Edit', async () => { try { modalOpp(await API.get('/api/sf/opportunities/' + o.id)); } catch (e) { toast(e.message, 'err'); } }),
      itemMenu('Change Owner', () => modalOwner(o)),
      o.acceptance_status !== 'Approved' ? itemMenu('Approve Acceptance Summary', () => aprovar(o)) : null
    ].filter(Boolean), { largura: 220 });
  }
  async function aprovar(o) {
    if (!confirm('Approve the Acceptance Summary of "' + o.name + '"?')) return;
    try { await API.post('/api/sf/opportunities/' + o.id + '/approve', {}); toast('Acceptance Summary approved.', 'ok'); S.notif = null; montar(); } catch (e) { toast(e.message, 'err'); }
  }

  // ---------------- Home (padrão Lightning) ----------------
  async function homePadrao(main) {
    let opps = [];
    try { opps = await API.get('/api/sf/opportunities'); } catch (e) { toast(e.message, 'err'); }
    const won = opps.filter(o => o.stage === 'Won'), abertas = opps.filter(o => o.stage !== 'Won');
    const soma = (l) => l.reduce((a, o) => a + (Number(o.amount) || 0), 0);
    const tot = Math.max(1, soma(won) + soma(abertas));
    const perf = el('div', { class: 'sf-perf' }, [
      el('div', { class: 'sf-perf-k' }, [el('div', { class: 'sf-hl-k', text: 'Closed (Won)' }), el('div', { class: 'sf-perf-v', text: brlK(soma(won)) })]),
      el('div', { class: 'sf-perf-k' }, [el('div', { class: 'sf-hl-k', text: 'Open (pipeline)' }), el('div', { class: 'sf-perf-v', text: brlK(soma(abertas)) })]),
      el('div', { class: 'sf-perf-bar' }, [el('div', { class: 'won', style: `width:${soma(won) / tot * 100}%` }), el('div', { class: 'open', style: `width:${soma(abertas) / tot * 100}%` })])
    ]);
    const recentes = (S.prefs.recent || []).slice(0, 10);
    main.appendChild(el('div', { class: 'sf-home2' }, [
      el('div', { class: 'sf-col-main' }, [
        card('Quarterly Performance', 'home', [perf]),
        card('Key Deals — Recent Opportunities', 'opps', [tabelaOpps(abertas.slice().sort((a, b) => (b.amount || 0) - (a.amount || 0)).slice(0, 6))])
      ]),
      el('div', { class: 'sf-col-side' }, [
        card('Recent Records', null, [el('ul', { class: 'sf-ka' }, recentes.length ? recentes.map(r => el('li', {}, [ico(r.valor.tipo), el('a', { href: '#', class: 'sf-link', text: r.valor.titulo, onclick: (e) => { e.preventDefault(); abrir(r.valor.tipo, r.valor.id, r.valor.titulo); } })])) : [el('li', { class: 'sf-vazio', text: 'No recent records.' })])])
      ])
    ]));
  }

  // ---------------- Listas ----------------
  async function opportunityList(main) {
    const filtro = el('input', { type: 'text', class: 'sf-list-search', placeholder: 'Search this list...' });
    const area = el('div');
    main.appendChild(el('div', { class: 'sf-listhead' }, [
      el('div', { class: 'sf-lh-l' }, [ico('opps'), el('div', {}, [el('div', { class: 'sf-objlabel', text: 'Opportunities' }), el('div', { class: 'sf-listname', text: 'All Opportunities ▾' })])]),
      el('div', { class: 'sf-listacts' }, [filtro, el('button', { class: 'sf-btn', 'data-act': 'new-opp', text: 'New', onclick: () => modalOpp(null) })])
    ]));
    main.appendChild(area);
    let rows = [];
    try { rows = await API.get('/api/sf/opportunities'); } catch (e) { toast(e.message, 'err'); }
    const pintar = () => {
      const q = filtro.value.trim().toLowerCase();
      const f = rows.filter(o => !q || [o.name, o.account_name, o.opp_uid, o.lead, o.owner, o.stage].some(v => String(v || '').toLowerCase().includes(q)));
      area.innerHTML = '';
      area.appendChild(el('div', { class: 'sf-count', text: f.length + ' items • Sorted by Created Date' }));
      area.appendChild(tabelaOpps(f));
    };
    filtro.addEventListener('input', pintar);
    pintar();
  }
  async function accountList(main) {
    const filtro = el('input', { type: 'text', class: 'sf-list-search', placeholder: 'Search this list...' });
    const area = el('div');
    main.appendChild(el('div', { class: 'sf-listhead' }, [
      el('div', { class: 'sf-lh-l' }, [ico('accounts'), el('div', {}, [el('div', { class: 'sf-objlabel', text: 'Accounts' }), el('div', { class: 'sf-listname', text: 'All Accounts ▾' })])]),
      el('div', { class: 'sf-listacts' }, [filtro])
    ]));
    main.appendChild(area);
    let rows = [];
    try { rows = await API.get('/api/sf/accounts'); } catch (e) { toast(e.message, 'err'); }
    const pintar = () => {
      const q = filtro.value.trim().toLowerCase();
      const f = rows.filter(a => !q || [a.name, a.ultimate_parent, a.sector, a.cnpj, a.city_state].some(v => String(v || '').toLowerCase().includes(q)));
      area.innerHTML = '';
      area.appendChild(el('div', { class: 'sf-count', text: f.length + ' items' }));
      const t = el('table', { class: 'sf-tbl' });
      t.appendChild(el('thead', {}, [el('tr', {}, ['Account Name', 'Ultimate Parent', 'Sector', 'Party Type', 'Operating Address', 'Opportunities'].map(h => el('th', { text: h })))]));
      t.appendChild(el('tbody', {}, f.map(a => el('tr', { 'data-id': String(a.id) }, [
        el('td', {}, [linkAcc(a.id, a.name)]), el('td', { text: V(a.ultimate_parent) }), el('td', { text: V(a.sector) }), el('td', { text: V(a.party_type) }),
        el('td', { text: [a.city_state, a.country].filter(Boolean).join(', ') }), el('td', { class: 'num', text: String(a.n_opps) })
      ]))));
      area.appendChild(el('div', { class: 'sf-tbl-wrap' }, [t]));
    };
    filtro.addEventListener('input', pintar);
    pintar();
  }

  // ---------------- Ações de registro ----------------
  function botaoFollow(tipo, id, titulo) {
    const chave = chaveDe(tipo, id);
    const b = el('button', { class: 'sf-btn sf-follow', 'data-act': 'follow' });
    const pintar = () => { const on = temPref('follow', chave); b.textContent = on ? '✓ Following' : '+ Follow'; b.classList.toggle('on', on); };
    b.addEventListener('click', async () => { try { const on = await alternarPref('follow', chave, { tipo, id, titulo }); pintar(); toast(on ? 'You are now following ' + titulo + '.' : 'You stopped following ' + titulo + '.', 'ok'); } catch (e) { toast(e.message, 'err'); } });
    pintar();
    return b;
  }
  function modalOwner(o) {
    const m = UI.makeModal({ title: 'Change Opportunity Owner', width: 520 });
    m.root.classList.add('sf-modal');
    const s = el('select', { 'data-k': 'owner' }, S.op.gerentes.concat(S.op.socios).map(x => el('option', { value: x, text: x })));
    s.value = o.owner || '';
    m.body.appendChild(el('div', { class: 'sf-mf' }, [el('label', { text: 'Select User' }), s]));
    m.body.appendChild(el('div', { class: 'sf-pop-txt', text: 'Current owner: ' + (o.owner || '—') + '. The new owner must be a Partner/Manager in the official contact list.' }));
    const msg = el('div', { class: 'sf-err' }); m.body.appendChild(msg);
    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [
      el('button', { class: 'sf-btn', text: 'Cancel', onclick: () => m.close() }),
      el('button', { class: 'sf-btn sf-btn-pri', 'data-act': 'save-owner', text: 'Change Owner', onclick: async () => {
        try { await API.post('/api/sf/opportunities/' + o.id + '/owner', { owner: s.value }); m.close(); toast('Owner changed to ' + s.value + '.', 'ok'); montar(); }
        catch (e) { msg.textContent = e.message; }
      } })
    ]));
  }

  // ---------------- Opportunity ----------------
  async function opportunityDetail(main, id) {
    let o;
    try { o = await API.get('/api/sf/opportunities/' + id); } catch (e) { main.appendChild(el('div', { class: 'sf-vazio', text: 'Opportunity not found.' })); return; }
    tituloAba(chaveDe('opp', id), o.name); marcarRecente('opp', id, o.name);
    const hl = (k, v) => el('div', { class: 'sf-hl-f' }, [el('div', { class: 'sf-hl-k', text: k }), v instanceof Node ? v : el('div', { class: 'sf-hl-v', text: V(v) })]);
    main.appendChild(el('div', { class: 'sf-highlight' }, [
      el('div', { class: 'sf-hl-top' }, [
        el('div', { class: 'sf-obj-ico', html: ICO.opp }),
        el('div', {}, [el('div', { class: 'sf-objlabel', text: 'Opportunity' }), el('div', { class: 'sf-hl-title', text: o.name })]),
        el('div', { class: 'sf-hl-acts' }, [
          botaoFollow('opp', id, o.name),
          el('button', { class: 'sf-btn', 'data-act': 'edit-opp', text: 'Edit', onclick: () => modalOpp(o) }),
          el('button', { class: 'sf-btn', 'data-act': 'change-owner', text: 'Change Owner', onclick: () => modalOwner(o) }),
          el('button', { class: 'sf-btn sf-btn-ic', 'data-act': 'more', title: 'Show more actions', html: '<svg viewBox="0 0 10 10" width="10" height="10"><path d="M1.5 3.2L5 6.8l3.5-3.6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>', onclick: (e) => { e.stopPropagation(); popMenu(e.currentTarget, [
            itemMenu('New Opportunity', () => modalOpp(null)), itemMenu('Copy Opportunity Unique ID', () => copiar(o.opp_uid)),
            o.acceptance_status !== 'Approved' ? itemMenu('Approve Acceptance Summary', () => aprovar(o)) : null].filter(Boolean), { largura: 240 }); } })
        ])
      ]),
      el('div', { class: 'sf-hl-fields' }, [
        hl('Account Name', linkAcc(o.account_id, o.account_name, true)), hl('Amount (BRL)', brl(o.amount)), hl('Stage', o.stage),
        hl('Close Date', dt(o.close_date)), hl('Opportunity Owner', o.owner ? linkUser(o.owner, true) : ''), hl('Acceptance Summary Status', badgeAcc(o.acceptance_status))
      ])
    ]));
    const idx = STAGES.indexOf(o.stage);
    const pct = Math.round(o.completeness / o.completeness_total * 100);
    main.appendChild(el('div', { class: 'sf-pathbox' }, [
      el('div', { class: 'sf-path' }, STAGES.map((s, i) => el('div', { class: 'sf-step' + (i < idx ? ' done' : i === idx ? ' cur' : ''), title: s }, [i < idx ? el('span', { html: '<svg viewBox="0 0 12 12" width="13" height="13"><path d="M2 6.5l2.6 2.6L10 3.5" fill="none" stroke="#FFF" stroke-width="2" stroke-linecap="round"/></svg>' }) : el('span', { text: s })]))),
      el('div', { class: 'sf-complete' }, [
        el('div', { class: 'sf-ring', style: `background: conic-gradient(#2E844A ${pct * 3.6}deg, #E5E5E5 0)` }, [el('div', { class: 'sf-ring-in', text: String(o.completeness) })]),
        el('div', {}, [el('div', { class: 'sf-hl-k', text: 'Opportunity Completeness' }), el('div', { class: 'sf-hl-v', text: o.completeness + ' of ' + o.completeness_total + ' completed' })])
      ])
    ]));
    const campo = (k, v, extra) => el('div', { class: 'sf-field' }, [el('div', { class: 'sf-f-k', text: k }), el('div', { class: 'sf-f-v' }, [v instanceof Node ? v : document.createTextNode(V(v))].concat(extra || []))]);
    const secao = (t, campos) => el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '▾ ' + t }), el('div', { class: 'sf-grid2' }, campos)]);
    const detalhes = el('div', {}, [
      secao('Opportunity Information', [
        campo('Opportunity Name', o.name), campo('Account Name', linkAcc(o.account_id, o.account_name, true)),
        campo('Opportunity Lead', o.lead ? linkUser(o.lead, true) : ''), campo('Confidential', o.confidential),
        campo('Strategic Opportunity', o.strategic), campo('Line of Service (Opportunity)', o.los),
        campo('Amount', brl(o.amount)), campo('Stage', o.stage),
        campo('Outcome Reason', o.outcome_reason), campo('Win Probability', o.win_probability != null ? o.win_probability + '%' : ''),
        campo('Close Date', dt(o.close_date)), campo('Territory', o.territory),
        campo('Delivery Start Date', dt(o.delivery_start)), campo('Delivery End Date', dt(o.delivery_end)),
        campo('Opportunity Unique ID', el('span', { class: 'sf-mono', 'data-k': 'opp-uid', text: o.opp_uid }), [btnCopiar(o.opp_uid)])
      ]),
      secao('System Information', [
        campo('Opportunity Owner', o.owner ? linkUser(o.owner, true) : ''), campo('Opportunity Record Type', o.record_type),
        campo('Original Account', o.original_account || o.account_name), campo('Contracting Legal Entity', o.contracting_account_id ? linkAcc(o.contracting_account_id, o.contracting_entity, true) : o.contracting_entity),
        campo('Created', o.criado_em), campo('Last Modified', o.atualizado_em)
      ])
    ]);
    const relacionado = el('div', { style: 'display:none' }, [
      card('Products (' + o.products.length + ')', 'opps', o.products.length ? o.products.map(p => el('div', { class: 'sf-rel' }, [el('div', { class: 'sf-rel-t', text: p.name }), el('div', { class: 'sf-rel-f', text: 'Product Code: ' + V(p.code) + ' • Product Line Amount: ' + brl(p.amount) })])) : [el('div', { class: 'sf-vazio', text: 'No products.' })]),
      card('Opportunity Team (' + o.team.length + ')', 'user', o.team.length ? o.team.map(t => el('div', { class: 'sf-rel' }, [linkUser(t.member, true), el('div', { class: 'sf-rel-f', text: 'Member Role: ' + V(t.role) })])) : [el('div', { class: 'sf-vazio', text: 'No team members.' })])
    ]);
    const st = el('div', { class: 'sf-subtabs' });
    [['Details', detalhes], ['Related', relacionado]].forEach(([n, painel], i) => st.appendChild(el('span', { class: i === 0 ? 'on' : '', 'data-st': n, onclick: () => { st.querySelectorAll('span').forEach(x => x.classList.toggle('on', x.dataset.st === n)); detalhes.style.display = n === 'Details' ? '' : 'none'; relacionado.style.display = n === 'Related' ? '' : 'none'; } }, [document.createTextNode(n)])));
    const right = el('div', { class: 'sf-side' }, [
      card('Products (' + o.products.length + ')', 'opps', o.products.length ? o.products.map(p => el('div', { class: 'sf-rel' }, [el('div', { class: 'sf-rel-t', text: p.name }),
        el('div', { class: 'sf-rel-f', text: 'Product Code: ' + V(p.code) }), el('div', { class: 'sf-rel-f', text: 'Product Line Amount: ' + brl(p.amount) })])) : [el('div', { class: 'sf-vazio', text: 'No products.' })]),
      card('Opportunity Team (' + o.team.length + ')', 'user', o.team.length ? o.team.map(t => el('div', { class: 'sf-rel' }, [el('div', {}, [linkUser(t.member, true)]), el('div', { class: 'sf-rel-f', text: 'Member Role: ' + V(t.role) })])) : [el('div', { class: 'sf-vazio', text: 'No team members.' })])
    ]);
    main.appendChild(el('div', { class: 'sf-body' }, [el('div', { class: 'sf-card sf-detail' }, [st, detalhes, relacionado]), right]));
  }

  // ---------------- Modal Edit / New Opportunity ----------------
  function modalOpp(o, preset) {
    const op = S.op;
    const m = UI.makeModal({ title: o ? 'Edit ' + o.name : 'New Opportunity', width: 860 });
    m.root.classList.add('sf-modal');
    const v = o ? { ...o } : { stage: 'Identify', territory: 'Brazil', confidential: 'No', strategic: 'No', acceptance_status: 'Pending', afs_status: 'No associated AFS', ...(preset || {}) };
    const ctl = {};
    const sel = (k, ops, vazio) => { const s = el('select', { 'data-k': k }, [vazio ? el('option', { value: '', text: '--None--' }) : null].concat(ops.map(x => el('option', { value: x, text: x })))); s.value = v[k] == null ? '' : v[k]; ctl[k] = s; return s; };
    const inp = (k, type) => { const i = el('input', { type: type || 'text', 'data-k': k, value: v[k] == null ? '' : v[k] }); ctl[k] = i; return i; };
    const accSel = el('select', { 'data-k': 'account_id' }, [el('option', { value: '', text: '--Select an Account--' })].concat(op.contas.map(a => el('option', { value: String(a.id), text: a.name }))));
    accSel.value = v.account_id ? String(v.account_id) : '';
    const linha = (k, c, req) => el('div', { class: 'sf-mf' }, [el('label', {}, [req ? el('span', { class: 'sf-req', text: '*' }) : null, document.createTextNode(k)]), c]);
    m.body.appendChild(el('div', { class: 'sf-sec-h', text: 'Opportunity Information' }));
    m.body.appendChild(el('div', { class: 'sf-grid2' }, [
      linha('Opportunity Name', inp('name'), true), linha('Account Name', accSel, true),
      linha('Opportunity Lead', sel('lead', op.socios.concat(op.gerentes), true)), linha('Confidential', sel('confidential', ['No', 'Yes'])),
      linha('Strategic Opportunity', sel('strategic', ['No', 'Yes'])), linha('Line of Service (Opportunity)', sel('los', op.los, true)),
      linha('Amount (BRL)', inp('amount', 'number')), linha('Stage', sel('stage', op.stages), true),
      linha('Outcome Reason', sel('outcome_reason', op.outcomes, true)), linha('Win Probability (%)', inp('win_probability', 'number')),
      linha('Close Date', inp('close_date', 'date')), linha('Territory', inp('territory')),
      linha('Delivery Start Date', inp('delivery_start', 'date')), linha('Delivery End Date', inp('delivery_end', 'date')),
      linha('Opportunity Unique ID (18)', inp('opp_uid')), linha('Acceptance Summary Status', sel('acceptance_status', ['Pending', 'Approved']))
    ]));
    m.body.appendChild(el('div', { class: 'sf-sec-h', text: 'System Information' }));
    m.body.appendChild(el('div', { class: 'sf-grid2' }, [
      linha('Opportunity Owner', sel('owner', op.gerentes.concat(op.socios), true)), linha('Contracting Legal Entity', sel('contracting_entity', op.entidades, true)),
      linha('Original Account', inp('original_account')), linha('AFS Status', inp('afs_status'))
    ]));
    if (!o) ctl.opp_uid.placeholder = 'Em branco = gerado automaticamente';
    const prods = (o && o.products ? o.products : []).map(p => ({ ...p }));
    const team = (o && o.team ? o.team : []).map(t => ({ ...t }));
    const boxP = el('div'), boxT = el('div');
    const pintarP = () => {
      boxP.innerHTML = '';
      prods.forEach((p, i) => {
        const n = el('input', { type: 'text', value: p.name || '', placeholder: 'Product name', class: 'sf-pn' }); n.addEventListener('input', () => { p.name = n.value; });
        const c = el('input', { type: 'text', value: p.code || '', placeholder: 'Code', class: 'sf-pc' }); c.addEventListener('input', () => { p.code = c.value; });
        const a = el('input', { type: 'number', value: p.amount || '', placeholder: 'Amount', class: 'sf-pa' }); a.addEventListener('input', () => { p.amount = a.value; });
        boxP.appendChild(el('div', { class: 'sf-prow' }, [n, c, a, el('button', { class: 'sf-x', text: '✕', onclick: () => { prods.splice(i, 1); pintarP(); } })]));
      });
      boxP.appendChild(el('button', { class: 'sf-btn sf-btn-sm', text: '+ Add Product', onclick: () => { prods.push({ name: '', code: '', amount: 0 }); pintarP(); } }));
    };
    const pintarT = () => {
      boxT.innerHTML = '';
      team.forEach((t, i) => {
        const s = el('select', {}, op.socios.concat(op.gerentes).map(x => el('option', { value: x, text: x }))); s.value = t.member || ''; s.addEventListener('change', () => { t.member = s.value; });
        const r = el('select', {}, ['Engagement Team Member', 'Opportunity Lead', 'Engagement Partner'].map(x => el('option', { value: x, text: x }))); r.value = t.role || 'Engagement Team Member'; r.addEventListener('change', () => { t.role = r.value; });
        boxT.appendChild(el('div', { class: 'sf-prow' }, [s, r, el('button', { class: 'sf-x', text: '✕', onclick: () => { team.splice(i, 1); pintarT(); } })]));
      });
      boxT.appendChild(el('button', { class: 'sf-btn sf-btn-sm', text: '+ Add Team Member', onclick: () => { team.push({ member: op.gerentes[0], role: 'Engagement Team Member' }); pintarT(); } }));
    };
    pintarP(); pintarT();
    m.body.appendChild(el('div', { class: 'sf-sec-h', text: 'Products' })); m.body.appendChild(boxP);
    m.body.appendChild(el('div', { class: 'sf-sec-h', text: 'Opportunity Team' })); m.body.appendChild(boxT);
    const msg = el('div', { class: 'sf-err' });
    m.body.appendChild(msg);
    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [
      el('button', { class: 'sf-btn', text: 'Cancel', onclick: () => m.close() }),
      el('button', { class: 'sf-btn sf-btn-pri', 'data-act': 'save-opp', text: 'Save', onclick: async () => {
        const b = { id: o ? o.id : undefined, account_id: accSel.value, products: prods, team };
        Object.keys(ctl).forEach(k => { b[k] = ctl[k].value; });
        try {
          const r = await API.post('/api/sf/opportunities', b);
          m.close(); toast('Opportunity "' + r.name + '" was saved.', 'ok');
          S.op = await API.get('/api/sf/opcoes'); S.notif = null;
          tituloAba(chaveDe('opp', r.id), r.name);
          abrir('opp', r.id, r.name);
        } catch (e) { msg.textContent = 'Review the errors on this page. ' + e.message; }
      } })
    ]));
  }

  // ---------------- Account (painel lateral escuro) ----------------
  async function accountDetail(main, id) {
    let a;
    try { a = await API.get('/api/sf/accounts/' + id); } catch (e) { main.appendChild(el('div', { class: 'sf-vazio', text: 'Account not found.' })); return; }
    tituloAba(chaveDe('acc', id), a.name); marcarRecente('acc', id, a.name);
    const firma = a.party_type === 'PwC Organisation';
    const endereco = [a.street, a.city_state, a.cep, a.country].filter(Boolean).join(', ');
    const dark = (k, v) => el('div', { class: 'sf-dark-f' }, [el('div', { class: 'sf-dark-k', text: k }), el('div', { class: 'sf-dark-v', text: V(v) || '—' })]);
    const campo = (k, v) => el('div', { class: 'sf-field' }, [el('div', { class: 'sf-f-k', text: k }), el('div', { class: 'sf-f-v', text: V(v) })]);
    const tituloOpps = firma ? 'Opportunities contracted by this entity' : 'Opportunities';
    main.appendChild(el('div', { class: 'sf-body sf-firma' }, [
      el('aside', { class: 'sf-dark', 'data-k': 'account-panel' }, [
        el('div', { class: 'sf-dark-top' }, [el('div', { class: 'sf-obj-ico acc', html: ICO.acc }), el('div', {}, [el('div', { class: 'sf-dark-k', text: 'Account' }), el('div', { class: 'sf-dark-title', text: a.name })])]),
        el('div', { class: 'sf-dark-acts' }, [botaoFollow('acc', id, a.name), el('button', { class: 'sf-btn', 'data-act': 'new-opp-acc', text: 'New Opportunity', onclick: () => modalOpp(null, firma ? { contracting_entity: a.name } : { account_id: a.id }) })]),
        dark('Account Name', a.name), dark('Ultimate Parent', a.ultimate_parent), dark('Party Type', a.party_type),
        dark('Independence Restriction Status', a.independence || 'Unrestricted'), dark('CNPJ', a.cnpj),
        dark('Operating Address', endereco), dark('Billing Address', endereco),
        dark(tituloOpps, String(a.opportunities.length))
      ]),
      el('div', {}, [
        el('div', { class: 'sf-card sf-detail' }, [
          el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '▾ Account Information' }), el('div', { class: 'sf-grid2' }, [
            campo('Account Name', a.name), campo('CNPJ', a.cnpj), campo('Party Type', a.party_type), campo('Sector', a.sector), campo('Ultimate Parent', a.ultimate_parent), campo('Territory', a.country)
          ])]),
          el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '▾ Address Information' }), el('div', { class: 'sf-grid2' }, [
            campo('Operating Address', endereco), campo('Billing Address', endereco)
          ])]),
          el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '▾ Risk and Independence Information' }), el('div', { class: 'sf-grid2' }, [
            campo('Independence Restriction Status', a.independence || 'Unrestricted'),
            campo('Entity Type', firma ? 'PwC Organisation (Contracting Legal Entity)' : (a.party_type || 'Client')),
            campo('Created', a.criado_em)
          ])])
        ]),
        card(tituloOpps + ' (' + a.opportunities.length + ')', 'opps', [tabelaOpps(a.opportunities, { sub: true })])
      ])
    ]));
  }

  // ---------------- User ----------------
  async function userDetail(main, nome) {
    let u;
    try { u = await API.get('/api/sf/users/' + encodeURIComponent(nome)); } catch (e) { main.appendChild(el('div', { class: 'sf-vazio', text: 'User not found.' })); return; }
    marcarRecente('user', nome, u.nome);
    const hl = (k, v) => el('div', { class: 'sf-hl-f' }, [el('div', { class: 'sf-hl-k', text: k }), el('div', { class: 'sf-hl-v', text: V(v) })]);
    const ini = u.nome.split(' ').map(p => p[0]).slice(0, 2).join('');
    main.appendChild(el('div', { class: 'sf-highlight', 'data-k': 'user' }, [
      el('div', { class: 'sf-hl-top' }, [el('div', { class: 'sf-user-av', text: ini }), el('div', {}, [el('div', { class: 'sf-objlabel', text: 'User' }), el('div', { class: 'sf-hl-title', text: u.nome })]),
        el('div', { class: 'sf-hl-acts' }, [botaoFollow('user', nome, u.nome)])]),
      el('div', { class: 'sf-hl-fields' }, [hl('Title', u.title), hl('Member Role', u.member_role), hl('Line of Service', u.los), hl('Territory', u.territorio), hl('Email', u.email)])
    ]));
    const campo = (k, v) => el('div', { class: 'sf-field' }, [el('div', { class: 'sf-f-k', text: k }), el('div', { class: 'sf-f-v', text: V(v) })]);
    const t = el('table', { class: 'sf-tbl' });
    t.appendChild(el('thead', {}, [el('tr', {}, ['Opportunity Name', 'Account Name', 'Stage', 'Amount', 'Member Role'].map(h => el('th', { text: h })))]));
    t.appendChild(el('tbody', {}, u.opportunities.length ? u.opportunities.map(o => el('tr', {}, [
      el('td', {}, [linkOpp(o, true)]), el('td', {}, [linkAcc(o.account_id, o.account_name, true)]), el('td', {}, [stagePill(o.stage)]), el('td', { class: 'num', text: brl(o.amount) }), el('td', { text: o.member_role })
    ])) : [el('tr', {}, [el('td', { colspan: '5', class: 'sf-vazio', text: 'No opportunities.' })])]));
    main.appendChild(el('div', { class: 'sf-body' }, [
      el('div', { class: 'sf-card sf-detail' }, [el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '▾ User Detail' }), el('div', { class: 'sf-grid2' }, [
        campo('Full Name', u.nome), campo('Title', u.title), campo('Member Role', u.member_role), campo('Line of Service', u.los),
        campo('Sub-LoS', u.subLos), campo('Office', u.escritorio), campo('Territory', u.territorio), campo('Email (PwC)', u.email),
        campo('Cost Center', u.centroCusto), campo('Employee Code', u.codigo)
      ])])]),
      card('Related Opportunities (' + u.opportunities.length + ')', 'opps', [el('div', { class: 'sf-tbl-wrap' }, [t])])
    ]));
  }

  // ---------------- Resultado da busca global ----------------
  async function searchView(main, q) {
    let r = { opportunities: [], accounts: [], people: [], total: {} };
    try { r = await API.get('/api/sf/search?limit=200&q=' + encodeURIComponent(q)); } catch (e) { toast(e.message, 'err'); }
    let opps = [];
    try { const todas = await API.get('/api/sf/opportunities'); const ids = new Set(r.opportunities.map(o => o.id)); opps = todas.filter(o => ids.has(o.id)); } catch (_) {}
    main.appendChild(el('div', { class: 'sf-listhead' }, [el('div', { class: 'sf-lh-l' }, [ico('search'), el('div', {}, [el('div', { class: 'sf-objlabel', text: 'Search Results' }), el('div', { class: 'sf-listname', text: '"' + q + '"' })])])]));
    main.appendChild(card('Opportunities (' + opps.length + ')', 'opps', [tabelaOpps(opps, { sub: true, vazio: 'No opportunities.' })]));
    main.appendChild(card('Accounts (' + r.accounts.length + ')', 'accounts', [el('ul', { class: 'sf-ka' }, r.accounts.length ? r.accounts.map(a => el('li', {}, [ico('acc'), el('div', {}, [linkAcc(a.id, a.name, true), el('div', { class: 'sf-task-s', text: [a.party_type, a.bp ? 'BP ' + a.bp : '', a.city_state].filter(Boolean).join(' • ') })])])) : [el('li', { class: 'sf-vazio', text: 'No accounts.' })])]));
    main.appendChild(card('People (' + r.people.length + ')', 'user', [el('ul', { class: 'sf-ka' }, r.people.length ? r.people.map(p => el('li', {}, [ico('user'), el('div', {}, [linkUser(p.nome, true), el('div', { class: 'sf-task-s', text: [p.cargo, p.los, p.escritorio].filter(Boolean).join(' • ') })])])) : [el('li', { class: 'sf-vazio', text: 'No people.' })])]));
  }

  window.Salesforce = { render, _estado: S };
})();
