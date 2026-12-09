// Salesforce (Approvals) — ambiente de CONSULTA e cadastro de oportunidades/contas (SQLite).
// Independente da Pricing Tool: nenhum botão preenche a Pricing automaticamente; o analista copia os dados.
(function () {
  const { el, toast } = UI;
  const brl = (v) => 'BRL ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dt = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : (s || ''); };
  const V = (v) => (v == null || String(v).trim() === '' ? '' : String(v));
  const LOGO = '<svg viewBox="0 0 120 60" width="54" height="27" aria-label="pwc"><rect x="62" y="2" width="16" height="16" fill="#FFB600"/><rect x="80" y="6" width="22" height="14" fill="#EB8C00"/><rect x="70" y="14" width="26" height="10" fill="#D04A02" opacity=".9"/><text x="2" y="54" font-family="Georgia, serif" font-size="34" font-weight="bold" fill="#2D2D2D">pwc</text></svg>';
  const S = { tab: 'home', view: null, id: null, q: '', root: null, op: null };

  async function render(root) {
    S.root = root;
    if (!S.op) { try { S.op = await API.get('/api/sf/opcoes'); } catch (e) { root.textContent = 'Erro: ' + e.message; return; } }
    montar();
  }
  function ir(tab, view, id) { S.tab = tab; S.view = view || null; S.id = id || null; montar(); }

  function montar() {
    const root = S.root; root.innerHTML = '';
    const w = el('div', { class: 'sf-root' });
    // cabeçalho global
    const busca = el('input', { type: 'text', class: 'sf-search', placeholder: 'Search...', value: S.q, 'data-act': 'sf-search' });
    busca.addEventListener('keydown', (e) => { if (e.key === 'Enter') { S.q = busca.value.trim(); ir('search'); } });
    w.appendChild(el('div', { class: 'sf-global' }, [
      el('div', { class: 'sf-logo', html: LOGO }),
      el('div', { class: 'sf-search-box' }, [el('span', { class: 'sf-search-ico', text: '🔍' }), busca]),
      el('div', { class: 'sf-help', title: 'Ajuda', text: '?' })
    ]));
    // barra do app
    const tabs = [['home', 'Approvals Home'], ['opps', 'Opportunities'], ['accounts', 'Accounts']];
    w.appendChild(el('div', { class: 'sf-appbar' }, [
      el('div', { class: 'sf-launcher', title: 'App Launcher', html: '<svg viewBox="0 0 18 18" width="18" height="18">' + [0, 1, 2].map(r => [0, 1, 2].map(c => `<circle cx="${3 + c * 6}" cy="${3 + r * 6}" r="1.7" fill="#5C5C5C"/>`).join('')).join('') + '</svg>' }),
      el('div', { class: 'sf-appname', text: 'Approvals' }),
      el('div', { class: 'sf-tabs' }, tabs.map(([k, t]) => el('div', { class: 'sf-tab' + (S.tab === k ? ' on' : ''), 'data-tab': k, onclick: () => ir(k) }, [el('span', { text: t }), k !== 'home' ? el('span', { class: 'sf-caret', text: '⌄' }) : null])))
    ]));
    const main = el('div', { class: 'sf-main' });
    w.appendChild(main);
    root.appendChild(w);
    if (S.tab === 'opps' && S.view === 'detail') opportunityDetail(main, S.id);
    else if (S.tab === 'accounts' && S.view === 'detail') accountDetail(main, S.id);
    else if (S.view === 'user') userDetail(main, S.id);
    else if (S.tab === 'opps') opportunityList(main);
    else if (S.tab === 'accounts') accountList(main);
    else if (S.tab === 'search') searchView(main);
    else home(main);
  }

  const badgeAcc = (s) => el('span', { class: 'sf-badge ' + (s === 'Approved' ? 'ok' : 'pend'), text: s || 'Pending' });
  const linkOpp = (o) => el('a', { href: '#', class: 'sf-link', text: o.name, onclick: (e) => { e.preventDefault(); ir('opps', 'detail', o.id); } });
  const linkUser = (nome) => nome ? el('a', { href: '#', class: 'sf-link', 'data-user': nome, text: nome, onclick: (e) => { e.preventDefault(); ir(S.tab === 'search' ? 'opps' : S.tab, 'user', nome); } }) : '';
  const linkAcc = (id, nome) => el('a', { href: '#', class: 'sf-link', text: nome, onclick: (e) => { e.preventDefault(); ir('accounts', 'detail', id); } });
  function copiar(txt) {
    const fallback = () => { const t = el('textarea', { style: 'position:fixed;left:-999px' }); t.value = txt; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (_) {} t.remove(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(fallback); else fallback();
    toast('Copiado: ' + txt, 'ok');
  }
  const btnCopiar = (txt) => el('button', { class: 'sf-copy', title: 'Copiar', 'data-act': 'copiar', text: '⧉', onclick: (e) => { e.stopPropagation(); copiar(txt); } });

  function tabelaOpps(rows) {
    const t = el('table', { class: 'sf-tbl' });
    t.appendChild(el('thead', {}, [el('tr', {}, ['Opportunity Name', 'Account Name', 'Opportunity Unique ID', 'Amount', 'Stage', 'Close Date', 'Acceptance Summary Status', 'Opportunity Lead'].map(h => el('th', { text: h })))]));
    const tb = el('tbody');
    if (!rows.length) tb.appendChild(el('tr', {}, [el('td', { colspan: '8', class: 'sf-vazio', text: 'No items to display.' })]));
    rows.forEach(o => tb.appendChild(el('tr', { 'data-id': String(o.id) }, [
      el('td', {}, [linkOpp(o)]), el('td', {}, [linkAcc(o.account_id, o.account_name)]),
      el('td', { class: 'sf-mono' }, [document.createTextNode(o.opp_uid + ' '), btnCopiar(o.opp_uid)]),
      el('td', { class: 'num', text: brl(o.amount) }), el('td', { text: o.stage }), el('td', { text: dt(o.close_date) }),
      el('td', {}, [badgeAcc(o.acceptance_status)]), el('td', {}, o.lead ? [linkUser(o.lead)] : [])
    ])));
    t.appendChild(tb);
    return el('div', { class: 'sf-tbl-wrap' }, [t]);
  }

  // ---------------- Home ----------------
  async function home(main) {
    let opps = [];
    try { opps = await API.get('/api/sf/opportunities'); } catch (e) { toast(e.message, 'err'); }
    const pend = opps.filter(o => o.acceptance_status !== 'Approved');
    main.appendChild(el('div', { class: 'sf-home' }, [
      el('div', { class: 'sf-card' }, [el('div', { class: 'sf-card-h', text: 'Acceptance Summary — Pending (' + pend.length + ')' }), tabelaOpps(pend.slice(0, 10))]),
      el('div', { class: 'sf-card' }, [
        el('div', { class: 'sf-card-h', text: 'Opportunities by Stage' }),
        el('div', { class: 'sf-stages' }, ['Identify', 'Assess', 'Propose', 'Interact', 'Won'].map(st => {
          const n = opps.filter(o => o.stage === st).length;
          return el('div', { class: 'sf-stage-kpi' }, [el('div', { class: 'sf-stage-n', text: String(n) }), el('div', { class: 'sf-stage-l', text: st })]);
        }))
      ]),
      el('div', { class: 'sf-card' }, [el('div', { class: 'sf-card-h', text: 'Recently Viewed Opportunities' }), tabelaOpps(opps.slice(0, 8))])
    ]));
  }

  // ---------------- Opportunities ----------------
  async function opportunityList(main) {
    const filtro = el('input', { type: 'text', class: 'sf-list-search', placeholder: 'Search this list...' });
    const area = el('div');
    main.appendChild(el('div', { class: 'sf-listhead' }, [
      el('div', {}, [el('div', { class: 'sf-objlabel', text: 'Opportunities' }), el('div', { class: 'sf-listname', text: 'All Opportunities ⌄' })]),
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

  const STAGES = ['Identify', 'Assess', 'Propose', 'Interact', 'Won'];
  async function opportunityDetail(main, id) {
    let o;
    try { o = await API.get('/api/sf/opportunities/' + id); } catch (e) { main.appendChild(el('div', { class: 'sf-vazio', text: 'Opportunity not found.' })); return; }
    // destaque
    const hl = (k, v) => el('div', { class: 'sf-hl-f' }, [el('div', { class: 'sf-hl-k', text: k }), v instanceof Node ? v : el('div', { class: 'sf-hl-v', text: V(v) })]);
    main.appendChild(el('div', { class: 'sf-highlight' }, [
      el('div', { class: 'sf-hl-top' }, [
        el('div', { class: 'sf-obj-ico', text: '👑' }),
        el('div', {}, [el('div', { class: 'sf-objlabel', text: 'Opportunity' }), el('div', { class: 'sf-hl-title', text: o.name })]),
        el('div', { class: 'sf-hl-acts' }, [el('button', { class: 'sf-btn', 'data-act': 'edit-opp', text: 'Edit', onclick: () => modalOpp(o) })])
      ]),
      el('div', { class: 'sf-hl-fields' }, [
        hl('Account Name', linkAcc(o.account_id, o.account_name)), hl('Amount (BRL)', brl(o.amount)), hl('Stage', o.stage),
        hl('Close Date', dt(o.close_date)), hl('AFS Status', o.afs_status), hl('Acceptance Summary Status', badgeAcc(o.acceptance_status))
      ])
    ]));
    // sales path + completeness
    const idx = STAGES.indexOf(o.stage);
    const pct = Math.round(o.completeness / o.completeness_total * 100);
    main.appendChild(el('div', { class: 'sf-pathbox' }, [
      el('div', { class: 'sf-path' }, STAGES.map((s, i) => el('div', { class: 'sf-step' + (i < idx ? ' done' : i === idx ? ' cur' : '') }, [el('span', { text: i < idx ? '✓' : s })]))),
      el('div', { class: 'sf-complete' }, [
        el('div', { class: 'sf-ring', style: `background: conic-gradient(#2E844A ${pct * 3.6}deg, #E5E5E5 0)` }, [el('div', { class: 'sf-ring-in', text: String(o.completeness) })]),
        el('div', {}, [el('div', { class: 'sf-hl-k', text: 'Opportunity Completeness' }), el('div', { class: 'sf-hl-v', text: o.completeness + ' completed' })])
      ])
    ]));
    // corpo: detalhes + painel lateral
    const campo = (k, v, extra) => el('div', { class: 'sf-field' }, [el('div', { class: 'sf-f-k', text: k }), el('div', { class: 'sf-f-v' }, [v instanceof Node ? v : document.createTextNode(V(v))].concat(extra || []))]);
    const secao = (t, campos) => el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '⌄ ' + t }), el('div', { class: 'sf-grid2' }, campos)]);
    const left = el('div', { class: 'sf-card sf-detail' }, [
      el('div', { class: 'sf-subtabs' }, [el('span', { class: 'on', text: 'Details' }), el('span', { text: 'Related' })]),
      secao('Opportunity Information', [
        campo('Opportunity Name', o.name), campo('Account Name', linkAcc(o.account_id, o.account_name)),
        campo('Opportunity Lead', o.lead ? linkUser(o.lead) : ''), campo('Confidential', o.confidential),
        campo('Strategic Opportunity', o.strategic), campo('Line of Service (Opportunity)', o.los),
        campo('Amount', brl(o.amount)), campo('Stage', o.stage),
        campo('Outcome Reason', o.outcome_reason), campo('Win Probability', o.win_probability != null ? o.win_probability + '%' : ''),
        campo('Close Date', dt(o.close_date)), campo('Territory', o.territory),
        campo('Delivery Start Date', dt(o.delivery_start)), campo('Delivery End Date', dt(o.delivery_end)),
        campo('Opportunity Unique ID', el('span', { class: 'sf-mono', 'data-k': 'opp-uid', text: o.opp_uid }), [btnCopiar(o.opp_uid)])
      ]),
      secao('System Information', [
        campo('Opportunity Owner', o.owner ? linkUser(o.owner) : ''), campo('Opportunity Record Type', o.record_type),
        campo('Original Account', o.original_account || o.account_name), campo('Contracting Legal Entity', o.contracting_account_id ? el('a', { href: '#', class: 'sf-link', 'data-act': 'contracting', text: o.contracting_entity, onclick: (e) => { e.preventDefault(); ir('accounts', 'detail', o.contracting_account_id); } }) : o.contracting_entity),
        campo('Created', o.criado_em), campo('Last Modified', o.atualizado_em)
      ])
    ]);
    const right = el('div', { class: 'sf-side' }, [
      el('div', { class: 'sf-card' }, [el('div', { class: 'sf-card-h', text: '📦 Products (' + o.products.length + ')' })].concat(
        o.products.length ? o.products.map(p => el('div', { class: 'sf-rel' }, [el('div', { class: 'sf-link', text: p.name }),
          el('div', { class: 'sf-rel-f', text: 'Product Code: ' + V(p.code) }), el('div', { class: 'sf-rel-f', text: 'Product Line Amount: ' + brl(p.amount) })]))
          : [el('div', { class: 'sf-vazio', text: 'No products.' })])),
      el('div', { class: 'sf-card' }, [el('div', { class: 'sf-card-h', text: '👥 Opportunity Team (' + o.team.length + ')' })].concat(
        o.team.length ? o.team.map(t => el('div', { class: 'sf-rel' }, [el('div', {}, [linkUser(t.member)]), el('div', { class: 'sf-rel-f', text: 'Member Role: ' + V(t.role) })]))
          : [el('div', { class: 'sf-vazio', text: 'No team members.' })]))
    ]);
    main.appendChild(el('div', { class: 'sf-body' }, [left, right]));
  }

  // ---------------- Modal Edit / New Opportunity ----------------
  function modalOpp(o) {
    const op = S.op;
    const m = UI.makeModal({ title: o ? 'Edit ' + o.name : 'New Opportunity', width: 860 });
    m.root.classList.add('sf-modal');
    const v = o ? { ...o } : { stage: 'Identify', territory: 'Brazil', confidential: 'No', strategic: 'No', acceptance_status: 'Pending', afs_status: 'No associated AFS' };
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
    // produtos e time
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
          S.op = await API.get('/api/sf/opcoes');
          ir('opps', 'detail', r.id);
        } catch (e) { msg.textContent = 'Review the errors on this page. ' + e.message; }
      } })
    ]));
  }

  // ---------------- Accounts ----------------
  async function accountList(main) {
    const filtro = el('input', { type: 'text', class: 'sf-list-search', placeholder: 'Search this list...' });
    const area = el('div');
    main.appendChild(el('div', { class: 'sf-listhead' }, [
      el('div', {}, [el('div', { class: 'sf-objlabel', text: 'Accounts' }), el('div', { class: 'sf-listname', text: 'All Accounts ⌄' })]),
      el('div', { class: 'sf-listacts' }, [filtro])
    ]));
    main.appendChild(area);
    let rows = [];
    try { rows = await API.get('/api/sf/accounts'); } catch (e) { toast(e.message, 'err'); }
    const pintar = () => {
      const q = filtro.value.trim().toLowerCase();
      const f = rows.filter(a => !q || [a.name, a.ultimate_parent, a.sector, a.cnpj].some(v => String(v || '').toLowerCase().includes(q)));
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

  async function accountDetail(main, id) {
    let a;
    try { a = await API.get('/api/sf/accounts/' + id); } catch (e) { main.appendChild(el('div', { class: 'sf-vazio', text: 'Account not found.' })); return; }
    if (a.party_type === 'PwC Organisation') return firmaDetail(main, a);
    const hl = (k, v) => el('div', { class: 'sf-hl-f' }, [el('div', { class: 'sf-hl-k', text: k }), el('div', { class: 'sf-hl-v', text: V(v) })]);
    main.appendChild(el('div', { class: 'sf-highlight' }, [
      el('div', { class: 'sf-hl-top' }, [el('div', { class: 'sf-obj-ico acc', text: '🏢' }), el('div', {}, [el('div', { class: 'sf-objlabel', text: 'Account' }), el('div', { class: 'sf-hl-title', text: a.name })])]),
      el('div', { class: 'sf-hl-fields' }, [hl('Ultimate Parent', a.ultimate_parent), hl('Sector', a.sector), hl('Party Type', a.party_type), hl('Independence Restriction Status', a.independence)])
    ]));
    const campo = (k, v) => el('div', { class: 'sf-field' }, [el('div', { class: 'sf-f-k', text: k }), el('div', { class: 'sf-f-v', text: V(v) })]);
    main.appendChild(el('div', { class: 'sf-body' }, [
      el('div', { class: 'sf-card sf-detail' }, [
        el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '⌄ Account Information' }), el('div', { class: 'sf-grid2' }, [
          campo('Account Name', a.name), campo('Ultimate Parent', a.ultimate_parent), campo('Sector', a.sector), campo('Party Type', a.party_type),
          campo('Independence Restriction Status', a.independence), campo('CNPJ', a.cnpj)
        ])]),
        el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '⌄ Operating Address' }), el('div', { class: 'sf-addr' }, [
          el('div', { text: V(a.street) || '—' }), el('div', { text: [a.city_state, a.cep].filter(Boolean).join('  ') || '—' }), el('div', { text: V(a.country) })
        ])])
      ]),
      el('div', { class: 'sf-side sf-side-wide' }, [el('div', { class: 'sf-card' }, [el('div', { class: 'sf-card-h', text: '👑 Opportunities (' + a.opportunities.length + ')' }), tabelaOpps(a.opportunities)])])
    ]));
  }

  // Ficha da firma PwC (Contracting Legal Entity): painel lateral escuro + endereço + R&I.
  function firmaDetail(main, a) {
    const campo = (k, v) => el('div', { class: 'sf-field' }, [el('div', { class: 'sf-f-k', text: k }), el('div', { class: 'sf-f-v', text: V(v) })]);
    const endereco = [a.street, a.city_state, a.cep, a.country].filter(Boolean).join(', ');
    const dark = (k, v) => el('div', { class: 'sf-dark-f' }, [el('div', { class: 'sf-dark-k', text: k }), el('div', { class: 'sf-dark-v', text: V(v) })]);
    main.appendChild(el('div', { class: 'sf-body sf-firma' }, [
      el('div', { class: 'sf-dark', 'data-k': 'firma-panel' }, [
        el('div', { class: 'sf-dark-top' }, [el('div', { class: 'sf-obj-ico acc', text: '🏛' }), el('div', {}, [el('div', { class: 'sf-dark-k', text: 'Account' }), el('div', { class: 'sf-dark-title', text: a.name })])]),
        dark('Account Name', a.name), dark('Ultimate Parent', a.ultimate_parent), dark('Party Type', a.party_type), dark('Independence Restriction Status', a.independence)
      ]),
      el('div', {}, [
        el('div', { class: 'sf-card sf-detail' }, [
          el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '⌄ Account Information' }), el('div', { class: 'sf-grid2' }, [
            campo('Account Name', a.name), campo('CNPJ', a.cnpj), campo('Party Type', a.party_type), campo('Sector', a.sector), campo('Ultimate Parent', a.ultimate_parent), campo('Territory', a.country)
          ])]),
          el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '⌄ Address Information' }), el('div', { class: 'sf-grid2' }, [
            campo('Operating Address', endereco), campo('Billing Address', endereco)
          ])]),
          el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '⌄ Risk and Independence Information' }), el('div', { class: 'sf-grid2' }, [
            campo('Independence Restriction Status', a.independence), campo('Restriction Reason', 'Not applicable — PwC member firm'),
            campo('Entity Type', 'PwC Organisation (Contracting Legal Entity)'), campo('Last Review', a.criado_em)
          ])])
        ]),
        el('div', { class: 'sf-card' }, [el('div', { class: 'sf-card-h', text: '👑 Opportunities contracted by this entity (' + a.opportunities.length + ')' }), tabelaOpps(a.opportunities)])
      ])
    ]));
  }

  // Perfil do usuário (membro do Opportunity Team / Lead / Owner).
  async function userDetail(main, nome) {
    let u;
    try { u = await API.get('/api/sf/users/' + encodeURIComponent(nome)); } catch (e) { main.appendChild(el('div', { class: 'sf-vazio', text: 'User not found.' })); return; }
    const hl = (k, v) => el('div', { class: 'sf-hl-f' }, [el('div', { class: 'sf-hl-k', text: k }), el('div', { class: 'sf-hl-v', text: V(v) })]);
    const ini = u.nome.split(' ').map(p => p[0]).slice(0, 2).join('');
    main.appendChild(el('div', { class: 'sf-highlight', 'data-k': 'user' }, [
      el('div', { class: 'sf-hl-top' }, [el('div', { class: 'sf-user-av', text: ini }), el('div', {}, [el('div', { class: 'sf-objlabel', text: 'User' }), el('div', { class: 'sf-hl-title', text: u.nome })])]),
      el('div', { class: 'sf-hl-fields' }, [hl('Title', u.title), hl('Member Role', u.member_role), hl('Line of Service', u.los), hl('Territory', u.territorio), hl('Email', u.email)])
    ]));
    const campo = (k, v) => el('div', { class: 'sf-field' }, [el('div', { class: 'sf-f-k', text: k }), el('div', { class: 'sf-f-v', text: V(v) })]);
    const t = el('table', { class: 'sf-tbl' });
    t.appendChild(el('thead', {}, [el('tr', {}, ['Opportunity Name', 'Account Name', 'Stage', 'Amount', 'Member Role'].map(h => el('th', { text: h })))]));
    t.appendChild(el('tbody', {}, u.opportunities.length ? u.opportunities.map(o => el('tr', {}, [
      el('td', {}, [linkOpp(o)]), el('td', { text: o.account_name }), el('td', { text: o.stage }), el('td', { class: 'num', text: brl(o.amount) }), el('td', { text: o.member_role })
    ])) : [el('tr', {}, [el('td', { colspan: '5', class: 'sf-vazio', text: 'No opportunities.' })])]));
    main.appendChild(el('div', { class: 'sf-body' }, [
      el('div', { class: 'sf-card sf-detail' }, [el('div', { class: 'sf-section' }, [el('div', { class: 'sf-sec-h', text: '⌄ User Detail' }), el('div', { class: 'sf-grid2' }, [
        campo('Full Name', u.nome), campo('Title', u.title), campo('Member Role', u.member_role), campo('Line of Service', u.los),
        campo('Sub-LoS', u.subLos), campo('Office', u.escritorio), campo('Territory', u.territorio), campo('Email (PwC)', u.email),
        campo('Cost Center', u.centroCusto), campo('Employee Code', u.codigo)
      ])])]),
      el('div', { class: 'sf-card' }, [el('div', { class: 'sf-card-h', text: '👑 Related Opportunities (' + u.opportunities.length + ')' }), el('div', { class: 'sf-tbl-wrap' }, [t])])
    ]));
  }

  // ---------------- Busca global ----------------
  async function searchView(main) {
    const q = S.q;
    let opps = [], accs = [];
    try { [opps, accs] = await Promise.all([API.get('/api/sf/opportunities?q=' + encodeURIComponent(q)), API.get('/api/sf/accounts?q=' + encodeURIComponent(q))]); } catch (e) { toast(e.message, 'err'); }
    main.appendChild(el('div', { class: 'sf-card' }, [el('div', { class: 'sf-card-h', text: `Opportunities (${opps.length}) — "${q}"` }), tabelaOpps(opps)]));
    main.appendChild(el('div', { class: 'sf-card' }, [el('div', { class: 'sf-card-h', text: `Accounts (${accs.length})` }),
      el('div', { class: 'sf-rel-list' }, accs.length ? accs.map(a => el('div', { class: 'sf-rel' }, [linkAcc(a.id, a.name), el('span', { class: 'sf-rel-f', text: ' • ' + V(a.sector) })])) : [el('div', { class: 'sf-vazio', text: 'No results.' })])]));
  }

  window.Salesforce = { render };
})();
