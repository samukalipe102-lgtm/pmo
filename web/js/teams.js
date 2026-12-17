// Novo Microsoft Teams integrado à Central de Solicitações.
// Dados 100% do backend (SQLite): contatos de colaboradores_lideranca, canais das equipes,
// mensagens persistidas e Cards de Notificação dos chamados reais. Sem chamadas simuladas.
(function () {
  const { el, toast } = UI;

  // ---------------- utilidades ----------------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // **negrito**, *itálico*, quebras de linha e #protocolo (7 dígitos) clicável.
  function formatar(txt) {
    let h = esc(txt);
    h = h.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    h = h.replace(/(^|\s)#(\d{7})\b/g, '$1<a href="#" class="tm-proto" data-proto="$2">#$2</a>');
    return h.replace(/\n/g, '<br>');
  }
  const iniciais = (n) => String(n || '?').trim().split(/\s+/).filter(Boolean).map(p => p[0]).slice(0, 2).join('').toUpperCase() || '?';
  const CORES = ['#5B5FC7', '#C4314B', '#0F7B6C', '#CA5010', '#8764B8', '#038387', '#4F6BED', '#986F0B', '#B146C2', '#2F7D32'];
  const corDe = (n) => { let h = 0; String(n || '').split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) | 0; }); return CORES[Math.abs(h) % CORES.length]; };
  function avatar(nome, tam, presenca) {
    const a = el('div', { class: 'tm-av', style: `width:${tam || 32}px;height:${tam || 32}px;background:${corDe(nome)};font-size:${Math.round((tam || 32) * 0.38)}px`, text: iniciais(nome) });
    if (presenca) a.appendChild(el('span', { class: 'tm-pres ' + presClasse(presenca), title: presenca }));
    return a;
  }
  const presClasse = (s) => ({ 'Disponível': 'ok', 'Ocupado': 'busy', 'Não incomodar': 'dnd', 'Volto logo': 'away' })[s] || 'ok';
  function hora(iso) {
    if (!iso) return '';
    const d = new Date(iso); if (isNaN(d)) return '';
    const hoje = new Date();
    if (d.toDateString() === hoje.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  }
  const dataHora = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  const fmtBRL = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tamanho = (b) => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((b || 0) / 1024)) + ' KB';
  const ICON = {
    atividade: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 3a6 6 0 0 0-6 6v3.6L4.3 16a1 1 0 0 0 .9 1.5h13.6a1 1 0 0 0 .9-1.5L18 12.6V9a6 6 0 0 0-6-6Zm-2.5 16a2.5 2.5 0 0 0 5 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    chat: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A2.5 2.5 0 0 1 4 13.5Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    equipes: '<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="9" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="17" cy="9" r="2.3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5M14.5 14.6c.7-.4 1.6-.6 2.5-.6 2.2 0 4 1.5 4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    calendario: '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="3.5" y="5" width="17" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 9.5h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    arquivos: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3.5 7A2 2 0 0 1 5.5 5h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>'
  };

  // ---------------- estado (sobrevive à troca de abas do portal) ----------------
  const S = {
    view: 'chat', filtro: 'todos', ativo: null, aba: 'chat', novoChat: false,
    chats: [], canais: [], presenca: null, prioridade: 'Padrão',
    anexos: [], vinculo: null, ultimoMsgId: 0, timer: null, root: null
  };

  async function carregarListas() {
    const [chats, canais] = await Promise.all([API.teamsChats(), API.teamsCanais()]);
    S.chats = chats; S.canais = canais;
  }

  // ---------------- render principal ----------------
  async function render(root, params) {
    params = params || {};
    root.innerHTML = '';
    const r = el('div', { class: 'tm-root' });
    root.appendChild(r);
    S.root = r;
    try {
      const [pres] = await Promise.all([API.teamsPresenca(), carregarListas()]);
      S.presenca = pres;
    } catch (e) { r.appendChild(el('div', { class: 'tm-erro', text: 'Erro ao carregar o Teams: ' + e.message })); return; }
    if (params.chatId) { S.view = 'chat'; S.ativo = params.chatId; S.novoChat = false; }
    montar();
    iniciarPolling();
  }

  function montar() {
    const r = S.root; r.innerHTML = '';
    r.appendChild(topo());
    const corpo = el('div', { class: 'tm-body' });
    corpo.appendChild(rail());
    if (S.view === 'chat' || S.view === 'equipes' || S.view === 'atividade') corpo.appendChild(painelLista());
    const main = el('div', { class: 'tm-main' });
    corpo.appendChild(main);
    r.appendChild(corpo);
    if (S.view === 'calendario') renderCalendario(main);
    else if (S.view === 'arquivos') renderArquivosGeral(main);
    else if (S.novoChat) renderNovoChat(main);
    else if (S.ativo) renderConversa(main);
    else renderVazio(main);
  }

  // ---------------- barra superior ----------------
  function topo() {
    const bar = el('div', { class: 'tm-top' });
    bar.appendChild(el('div', { class: 'tm-brand' }, [
      el('span', { class: 'tm-logo', html: '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="2" y="5" width="13" height="14" rx="2" fill="#5B5FC7"/><path d="M5.5 9h6M8.5 9v7" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="18.5" cy="7.5" r="2.5" fill="#7B83EB"/><rect x="15.5" y="11" width="6.5" height="7" rx="2" fill="#7B83EB"/></svg>' }),
      el('span', { text: 'Microsoft Teams' })
    ]));
    // Pesquisa (Ctrl+E): pessoas, chats e chamados (número/PEP)
    const box = el('div', { class: 'tm-search' });
    const inp = el('input', { type: 'text', class: 'tm-search-in', placeholder: 'Pesquisar (Ctrl+E)', autocomplete: 'off' });
    const res = el('div', { class: 'tm-search-res hidden' });
    let t = null;
    inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => pesquisar(inp.value, res), 200); });
    inp.addEventListener('focus', () => { if (inp.value.trim()) pesquisar(inp.value, res); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Escape') { inp.value = ''; res.classList.add('hidden'); inp.blur(); } });
    box.appendChild(el('span', { class: 'tm-search-ico', html: '<svg viewBox="0 0 20 20" width="15" height="15"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="#616161" stroke-width="1.6"/><path d="M13 13l4.5 4.5" stroke="#616161" stroke-width="1.6" stroke-linecap="round"/></svg>' }));
    box.appendChild(inp); box.appendChild(res);
    bar.appendChild(box);
    // Avatar + seletor de status
    const p = S.presenca || { nome: 'Samuel Filipe', status: 'Disponível', opcoes: [] };
    const me = el('div', { class: 'tm-me', title: p.nome + ' — ' + p.status });
    me.appendChild(el('span', { class: 'tm-me-st', text: p.status }));
    me.appendChild(avatar(p.nome, 32, p.status));
    const menu = el('div', { class: 'tm-pres-menu hidden' });
    menu.appendChild(el('div', { class: 'tm-pm-head' }, [avatar(p.nome, 40, p.status), el('div', {}, [el('b', { text: p.nome }), el('div', { class: 'tm-sub', text: p.email || '' })])]));
    (p.opcoes || []).forEach(op => menu.appendChild(el('div', {
      class: 'tm-pm-item' + (op === p.status ? ' sel' : ''), onclick: async (e) => {
        e.stopPropagation();
        try { S.presenca = await API.teamsSetPresenca(op); menu.classList.add('hidden'); montar(); } catch (er) { toast(er.message, 'err'); }
      }
    }, [el('span', { class: 'tm-pres ' + presClasse(op) }), el('span', { text: op })])));
    me.addEventListener('click', () => menu.classList.toggle('hidden'));
    bar.appendChild(el('div', { class: 'tm-me-wrap' }, [me, menu]));
    return bar;
  }

  async function pesquisar(q, res) {
    q = String(q || '').trim();
    if (!q) { res.classList.add('hidden'); return; }
    let out;
    try { out = await API.teamsBusca(q); } catch (e) { return; }
    res.innerHTML = '';
    const sec = (t) => res.appendChild(el('div', { class: 'tm-sr-sec', text: t }));
    if (out.pessoas.length) {
      sec('Pessoas');
      out.pessoas.slice(0, 8).forEach(p => res.appendChild(el('div', { class: 'tm-sr-item', onclick: () => { res.classList.add('hidden'); abrirComPessoa(p.nome); } }, [
        avatar(p.nome, 28), el('div', {}, [el('div', { class: 'tm-sr-t', text: p.nome }), el('div', { class: 'tm-sub', text: [p.cargo, p.email, p.los].filter(Boolean).join(' • ') })])
      ])));
    }
    if (out.chats.length) {
      sec('Chats e canais');
      out.chats.slice(0, 8).forEach(c => res.appendChild(el('div', { class: 'tm-sr-item', onclick: () => { res.classList.add('hidden'); abrirChat(c.id); } }, [
        c.tipo === 'canal' ? el('div', { class: 'tm-av tm-av-canal', text: '#' }) : avatar(c.nome, 28),
        el('div', {}, [el('div', { class: 'tm-sr-t', text: c.tipo === 'canal' ? c.equipe + ' › ' + c.nome : c.nome }), el('div', { class: 'tm-sub', text: c.ultima ? c.ultima.texto : '' })])
      ])));
    }
    if (out.chamados.length) {
      sec('Chamados');
      out.chamados.slice(0, 8).forEach(c => res.appendChild(el('div', { class: 'tm-sr-item', onclick: () => { res.classList.add('hidden'); abrirChamadoCentral(c.protocolo); } }, [
        el('div', { class: 'tm-av tm-av-card', text: '📋' }),
        el('div', {}, [el('div', { class: 'tm-sr-t', text: '#' + c.protocolo + ' — ' + c.servico }), el('div', { class: 'tm-sub', text: [c.status, c.pep && 'PEP ' + c.pep, c.cliente].filter(Boolean).join(' • ') })])
      ])));
    }
    if (!res.children.length) res.appendChild(el('div', { class: 'tm-sr-vazio', text: 'Nenhum resultado para "' + q + '".' }));
    res.classList.remove('hidden');
  }

  // ---------------- barra lateral estreita ----------------
  function rail() {
    const naoLidasChat = S.chats.filter(c => c.tipo === 'chat').reduce((a, c) => a + c.naoLidas, 0);
    const naoLidasCanais = S.chats.filter(c => c.tipo === 'canal').reduce((a, c) => a + c.naoLidas, 0);
    const itens = [
      ['atividade', 'Atividade', naoLidasCanais], ['chat', 'Chat', naoLidasChat], ['equipes', 'Equipes', naoLidasCanais],
      ['calendario', 'Calendário', 0], ['arquivos', 'Arquivos', 0]
    ];
    const r = el('div', { class: 'tm-rail' });
    itens.forEach(([id, label, n]) => {
      const b = el('div', { class: 'tm-rail-it' + (S.view === id ? ' on' : ''), 'data-view': id, title: label, onclick: () => { S.view = id; S.novoChat = false; if (id !== 'chat' && id !== 'equipes' && id !== 'atividade') S.ativo = null; montar(); } }, [
        el('span', { class: 'tm-rail-ico', html: ICON[id] }), el('span', { class: 'tm-rail-lb', text: label })
      ]);
      if (n) b.appendChild(el('span', { class: 'tm-rail-badge', text: n > 99 ? '99+' : String(n) }));
      r.appendChild(b);
    });
    return r;
  }

  // ---------------- painel de lista (Chat / Equipes / Atividade) ----------------
  function painelLista() {
    const p = el('div', { class: 'tm-list' });
    if (S.view === 'chat') {
      p.appendChild(el('div', { class: 'tm-list-head' }, [
        el('span', { class: 'tm-list-title', text: 'Chat' }),
        el('button', { class: 'tm-ibtn', title: 'Novo chat', 'data-act': 'novo-chat', text: '✏️', onclick: () => { S.novoChat = true; S.ativo = null; montar(); } })
      ]));
      const chips = el('div', { class: 'tm-chips' });
      [['naoLidas', 'Não lidas'], ['chats', 'Chats'], ['canais', 'Canais']].forEach(([id, lb]) => chips.appendChild(el('button', {
        class: 'tm-chip' + (S.filtro === id ? ' on' : ''), 'data-filtro': id, text: lb,
        onclick: () => { S.filtro = S.filtro === id ? 'todos' : id; montar(); }
      })));
      p.appendChild(chips);
      let itens = S.chats.slice();
      if (S.filtro === 'chats') itens = itens.filter(c => c.tipo === 'chat');
      else if (S.filtro === 'canais') itens = itens.filter(c => c.tipo === 'canal');
      else itens = itens.filter(c => c.tipo === 'chat' || c.ultima); // canais aparecem quando têm atividade
      if (S.filtro === 'naoLidas') itens = itens.filter(c => c.naoLidas > 0);
      const fix = itens.filter(c => c.fixado), rec = itens.filter(c => !c.fixado);
      const lista = el('div', { class: 'tm-list-scroll' });
      if (fix.length) { lista.appendChild(secao('Fixados')); fix.forEach(c => lista.appendChild(itemChat(c))); }
      lista.appendChild(secao('Recentes'));
      if (!rec.length) lista.appendChild(el('div', { class: 'tm-list-vazio', text: S.filtro === 'naoLidas' ? 'Nenhuma conversa não lida.' : 'Nenhuma conversa ainda. Clique em ✏️ para iniciar um chat.' }));
      rec.forEach(c => lista.appendChild(itemChat(c)));
      p.appendChild(lista);
    } else if (S.view === 'equipes') {
      p.appendChild(el('div', { class: 'tm-list-head' }, [el('span', { class: 'tm-list-title', text: 'Equipes' })]));
      const lista = el('div', { class: 'tm-list-scroll' });
      S.canais.forEach(eq => {
        lista.appendChild(el('div', { class: 'tm-team' }, [el('div', { class: 'tm-av tm-av-team', style: `background:${corDe(eq.equipe)}`, text: iniciais(eq.equipe) }), el('b', { text: eq.equipe })]));
        eq.canais.forEach(c => lista.appendChild(el('div', {
          class: 'tm-canal' + (S.ativo === c.id ? ' sel' : '') + (c.naoLidas ? ' unread' : ''), 'data-chat': c.id,
          onclick: () => abrirChat(c.id)
        }, [el('span', { text: c.nome }), c.naoLidas ? el('span', { class: 'tm-badge', text: String(c.naoLidas) }) : null])));
      });
      p.appendChild(lista);
    } else {
      p.appendChild(el('div', { class: 'tm-list-head' }, [el('span', { class: 'tm-list-title', text: 'Atividade' })]));
      const lista = el('div', { class: 'tm-list-scroll' });
      lista.appendChild(el('div', { class: 'tm-list-vazio', text: 'Carregando...' }));
      p.appendChild(lista);
      API.teamsAtividade().then(rows => {
        lista.innerHTML = '';
        if (!rows.length) { lista.appendChild(el('div', { class: 'tm-list-vazio', text: 'Sem atividades. Os cards aparecem quando chamados são abertos, tramitados ou concluídos.' })); return; }
        rows.forEach(m => lista.appendChild(el('div', { class: 'tm-act' + (S.ativo === m.chatId ? ' sel' : ''), onclick: () => abrirChat(m.chatId) }, [
          el('div', { class: 'tm-av tm-av-card', text: m.card && m.card.tipo === 'pricing' ? '💲' : '📋' }),
          el('div', { class: 'tm-act-tx' }, [
            el('div', { class: 'tm-act-t', text: m.texto }),
            el('div', { class: 'tm-sub', text: m.card ? (m.card.tipo === 'pricing' ? 'Pricing #' + (m.card.idExibicao || m.card.id) + ' • ' + (m.card.cliente || '') : '#' + m.card.protocolo + ' • ' + (m.card.servico || '')) : '' }),
            el('div', { class: 'tm-sub', text: m.equipe + ' › ' + m.chat })
          ]),
          el('span', { class: 'tm-time', text: hora(m.ts) })
        ])));
      }).catch(e => { lista.innerHTML = ''; lista.appendChild(el('div', { class: 'tm-list-vazio', text: 'Erro: ' + e.message })); });
    }
    return p;
  }
  const secao = (t) => el('div', { class: 'tm-sec', text: t });

  function itemChat(c) {
    const titulo = c.tipo === 'canal' ? c.nome : c.nome;
    const sub = c.tipo === 'canal' ? c.equipe : [c.cargo, c.los].filter(Boolean).join(' • ');
    return el('div', { class: 'tm-item' + (S.ativo === c.id ? ' sel' : '') + (c.naoLidas ? ' unread' : ''), 'data-chat': c.id, onclick: () => abrirChat(c.id) }, [
      c.tipo === 'canal' ? el('div', { class: 'tm-av tm-av-canal', style: `background:${corDe(c.equipe)}`, text: '#' }) : avatar(c.nome, 36),
      el('div', { class: 'tm-item-tx' }, [
        el('div', { class: 'tm-item-row' }, [el('span', { class: 'tm-item-n', text: titulo }), el('span', { class: 'tm-time', text: c.ultima ? hora(c.ultima.ts) : '' })]),
        el('div', { class: 'tm-sub tm-ell', text: sub }),
        el('div', { class: 'tm-item-row' }, [
          el('span', { class: 'tm-prev tm-ell', text: c.ultima ? (c.ultima.origem === 'operador' ? 'Você: ' : '') + c.ultima.texto : 'Sem mensagens' }),
          c.naoLidas ? el('span', { class: 'tm-badge', text: String(c.naoLidas) }) : null
        ])
      ])
    ]);
  }

  // ---------------- ações de navegação ----------------
  function abrirChat(id) {
    const c = S.chats.find(x => x.id === id);
    S.ativo = id; S.novoChat = false; S.aba = 'chat'; S.vinculo = null; S.anexos = [];
    if (S.view !== 'equipes' && S.view !== 'atividade') S.view = 'chat';
    if (c && c.tipo === 'canal' && S.view === 'chat' && S.filtro === 'chats') S.filtro = 'todos';
    montar();
  }
  async function abrirComPessoa(nome) {
    try {
      const c = await API.teamsAbrirChat(nome);
      await carregarListas();
      S.view = 'chat'; abrirChat(c.id);
    } catch (e) { toast('Erro: ' + e.message, 'err'); }
  }
  function abrirChamadoCentral(protocolo) {
    if (window.Lista && Lista.openChamado) Lista.openChamado(String(protocolo));
    else App.navigate('lista');
  }

  function renderVazio(main) {
    main.appendChild(el('div', { class: 'tm-empty' }, [
      el('div', { class: 'tm-empty-ico', html: ICON[S.view === 'equipes' ? 'equipes' : 'chat'].replace(/22/g, '64') }),
      el('div', { class: 'tm-empty-t', text: S.view === 'equipes' ? 'Selecione um canal da equipe' : 'Selecione uma conversa' }),
      el('div', { class: 'tm-sub', text: 'Contatos carregados da base colaboradores_lideranca. As mensagens ficam salvas no banco da Central.' }),
      S.view === 'chat' ? el('button', { class: 'tm-btn-pri', text: '✏️ Novo chat', onclick: () => { S.novoChat = true; montar(); } }) : null
    ]));
  }

  // ---------------- Novo chat ----------------
  function renderNovoChat(main) {
    main.appendChild(el('div', { class: 'tm-chat-head' }, [el('div', { class: 'tm-ch-title', text: 'Novo chat' })]));
    const wrap = el('div', { class: 'tm-novo' });
    const inp = el('input', { type: 'text', class: 'tm-novo-in', placeholder: 'Digite o nome, e-mail ou LoS do colaborador', autocomplete: 'off' });
    const lista = el('div', { class: 'tm-novo-lista' });
    wrap.appendChild(el('div', { class: 'tm-novo-para' }, [el('span', { text: 'Para:' }), inp]));
    wrap.appendChild(lista);
    main.appendChild(wrap);
    let t = null;
    async function filtrar() {
      let rows = [];
      try { rows = await API.teamsContatos(inp.value); } catch (e) { toast(e.message, 'err'); }
      lista.innerHTML = '';
      lista.appendChild(el('div', { class: 'tm-sec', text: rows.length + ' colaborador(es) — Base_Contatos_Socios_e_Gerentes_PMO (SOC-01..18 / GER-01..19)' }));
      rows.forEach(p => lista.appendChild(el('div', { class: 'tm-novo-it', 'data-nome': p.nome, onclick: () => abrirComPessoa(p.nome) }, [
        avatar(p.nome, 32),
        el('div', { class: 'tm-item-tx' }, [
          el('div', { class: 'tm-item-n', text: p.nome }),
          el('div', { class: 'tm-sub', text: [p.codigo, p.cargo, p.email].filter(Boolean).join(' • ') }),
          el('div', { class: 'tm-sub', text: [p.los, p.sub_los, p.escritorio].filter(Boolean).join(' • ') })
        ])
      ])));
    }
    inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(filtrar, 150); });
    filtrar();
    setTimeout(() => inp.focus(), 0);
  }

  // ---------------- Conversa ----------------
  async function renderConversa(main) {
    let chat = S.chats.find(c => c.id === S.ativo);
    if (!chat) { try { chat = await API.teamsChat(S.ativo); } catch (e) { renderVazio(main); return; } }
    const titulo = chat.tipo === 'canal' ? chat.nome : chat.nome;
    const sub = chat.tipo === 'canal' ? chat.equipe : [chat.cargo, chat.los, chat.subLos, chat.escritorio].filter(Boolean).join(' • ');
    const head = el('div', { class: 'tm-chat-head' }, [
      chat.tipo === 'canal' ? el('div', { class: 'tm-av tm-av-canal', style: `background:${corDe(chat.equipe)}`, text: '#' }) : avatar(chat.nome, 32),
      el('div', { class: 'tm-ch-id' }, [el('div', { class: 'tm-ch-title', text: titulo }), el('div', { class: 'tm-sub', text: sub })]),
      el('div', { class: 'tm-tabs' }, [
        el('button', { class: 'tm-tab' + (S.aba === 'chat' ? ' on' : ''), 'data-aba': 'chat', text: chat.tipo === 'canal' ? 'Postagens' : 'Chat', onclick: () => { S.aba = 'chat'; montar(); } }),
        el('button', { class: 'tm-tab' + (S.aba === 'arquivos' ? ' on' : ''), 'data-aba': 'arquivos', text: 'Arquivos', onclick: () => { S.aba = 'arquivos'; montar(); } })
      ]),
      el('div', { class: 'tm-ch-acts' }, [
        el('button', { class: 'tm-btn-sec', 'data-act': 'email', text: '✉️ Enviar Resumo por E-mail', onclick: () => modalEmail(chat) }),
        el('button', { class: 'tm-ibtn' + (chat.fixado ? ' on' : ''), 'data-act': 'fixar', title: chat.fixado ? 'Desafixar' : 'Fixar', text: '📌', onclick: async () => {
          try { await API.teamsFixar(chat.id, !chat.fixado); await carregarListas(); montar(); } catch (e) { toast(e.message, 'err'); }
        } })
      ])
    ]);
    main.appendChild(head);
    if (S.aba === 'arquivos') { renderArquivosChat(main, chat); return; }

    const feed = el('div', { class: 'tm-feed' });
    main.appendChild(feed);
    main.appendChild(composer(chat, feed));
    await carregarFeed(chat, feed);
  }

  async function carregarFeed(chat, feed) {
    let msgs = [];
    try { msgs = await API.teamsMensagens(chat.id); } catch (e) { feed.appendChild(el('div', { class: 'tm-erro', text: e.message })); return; }
    feed.innerHTML = '';
    if (!msgs.length) {
      feed.appendChild(el('div', { class: 'tm-feed-vazio' }, [
        chat.tipo === 'canal' ? el('div', { class: 'tm-av tm-av-canal tm-av-xl', style: `background:${corDe(chat.equipe)}`, text: '#' }) : avatar(chat.nome, 72),
        el('div', { class: 'tm-empty-t', text: chat.tipo === 'canal' ? 'Bem-vindo ao canal ' + chat.nome : 'Você está iniciando uma conversa com ' + chat.nome }),
        el('div', { class: 'tm-sub', text: chat.tipo === 'canal' ? 'Os cards de chamados desta área são publicados aqui automaticamente.' : (chat.email || '') })
      ]));
    }
    let diaAnterior = '';
    msgs.forEach(m => {
      const dia = new Date(m.ts).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
      if (dia !== diaAnterior) { feed.appendChild(el('div', { class: 'tm-dia' }, [el('span', { text: dia })])); diaAnterior = dia; }
      feed.appendChild(mensagem(m));
    });
    S.ultimoMsgId = msgs.length ? msgs[msgs.length - 1].id : 0;
    feed.scrollTop = feed.scrollHeight;
    // contador de não lidas zerado no servidor ao ler -> atualiza lista/rail sem remontar a conversa
    const c = S.chats.find(x => x.id === chat.id);
    if (c && c.naoLidas) { c.naoLidas = 0; atualizarLateral(); }
  }

  function mensagem(m) {
    const minha = m.origem === 'operador';
    const linha = el('div', { class: 'tm-msg ' + (minha ? 'me' : 'other'), 'data-msg': m.id });
    if (!minha) linha.appendChild(m.origem === 'sistema' ? el('div', { class: 'tm-av tm-av-card', text: '🏢' }) : avatar(m.autor, 32));
    const bolha = el('div', { class: 'tm-bubble' + (m.prioridade === 'Urgente' ? ' urg' : m.prioridade === 'Importante' ? ' imp' : '') });
    bolha.appendChild(el('div', { class: 'tm-meta' }, [
      !minha ? el('b', { text: m.autor || '' }) : null,
      el('span', { text: dataHora(m.ts) }),
      m.prioridade === 'Urgente' ? el('span', { class: 'tm-prio urg', text: '‼ URGENTE' }) : null,
      m.prioridade === 'Importante' ? el('span', { class: 'tm-prio imp', text: '! IMPORTANTE' }) : null
    ]));
    if (m.texto) {
      const tx = el('div', { class: 'tm-text', html: formatar(m.texto) });
      tx.querySelectorAll('a.tm-proto').forEach(a => a.addEventListener('click', (e) => { e.preventDefault(); abrirChamadoCentral(a.dataset.proto); }));
      bolha.appendChild(tx);
    }
    if (m.card) bolha.appendChild(cardAdaptativo(m.card));
    if (m.anexos && m.anexos.length) bolha.appendChild(el('div', { class: 'tm-anexos' }, m.anexos.map(chipArquivo)));
    linha.appendChild(bolha);
    return linha;
  }

  function chipArquivo(a) {
    return el('a', { class: 'tm-file', href: '/api/pdf/' + a.caminho_rel, target: '_blank', title: 'Abrir ' + a.nome }, [
      el('span', { class: 'tm-file-ico', text: /pdf$/i.test(a.nome) ? '📕' : /xlsx?$/i.test(a.nome) ? '📗' : /docx?$/i.test(a.nome) ? '📘' : '📄' }),
      el('span', { class: 'tm-file-n', text: a.nome }),
      a.tamanho ? el('span', { class: 'tm-sub', text: tamanho(a.tamanho) }) : null
    ]);
  }

  const EVENTO_LB = { criado: 'Chamado aberto', tramitado: 'Novo trâmite', concluido: 'Chamado concluído', vinculado: 'Chamado vinculado', aprovada: 'Pricing aprovada', alerta: 'Alerta de WIP', alertaDespesas: 'Alerta de Despesas', pendencia: 'Pendência de compliance' };
  // Respostas rápidas do Gerente/Sócio para destravar o checklist do chamado.
  function respostasRapidas(c) {
    const box = el('div', { class: 'tm-qr', 'data-k': 'respostas-rapidas' });
    if (c.status === 'Resolvido') {
      box.appendChild(el('div', { class: 'tm-qr-ok', text: '✓ ' + (c.respondidoPor || '') + ' respondeu: ' + (c.opcaoEscolhida || '') + (c.respondidoEm ? ' (' + c.respondidoEm + ')' : '') }));
      return box;
    }
    if (c.status && c.status !== 'Aguardando resposta') { box.appendChild(el('div', { class: 'tm-sub', text: 'Notificação ' + c.status.toLowerCase() + '.' })); return box; }
    box.appendChild(el('div', { class: 'tm-qr-t', text: 'Resposta de ' + (c.responsavel || 'Gerente/Sócio') + ':' }));
    const obs = el('input', { type: 'text', class: 'tm-qr-obs', 'data-k': 'qr-obs', placeholder: 'Justificativa / motivo (opcional)' });
    box.appendChild(obs);
    const bts = el('div', { class: 'tm-qr-bts' });
    (c.opcoes || []).forEach(o => bts.appendChild(el('button', { class: o.id === 'cancelar' ? 'tm-btn-sec' : 'tm-btn-pri', 'data-act': 'qr-' + o.id, text: o.rotulo, onclick: async (e) => {
      bts.querySelectorAll('button').forEach(b => { b.disabled = true; });
      try {
        const r = await API.post('/api/compliance-teams/' + c.ctId + '/responder', { opcao: o.id, motivo: obs.value, por: c.responsavel });
        toast(r.statusChamado === 'Cancelado' ? 'Chamado #' + c.protocolo + ' cancelado.' : (r.checklistOk ? 'Checklist do chamado #' + c.protocolo + ' liberado para conclusão.' : 'Resposta registrada no chamado #' + c.protocolo + '.'), 'ok');
        const ativo = S.chats.find(x => x.id === S.ativo); const feed = S.root && S.root.querySelector('.tm-feed');
        if (ativo && feed) await carregarFeed(ativo, feed);
      } catch (er) { toast('Erro: ' + er.message, 'err'); bts.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
    } })));
    box.appendChild(bts);
    return box;
  }
  function cardAdaptativo(c) {
    const card = el('div', { class: 'tm-card', 'data-card': c.protocolo || c.id });
    card.appendChild(el('div', { class: 'tm-card-top' }, [
      el('span', { class: 'tm-card-app', text: 'Central de Solicitações 0800 – PMO' }),
      el('span', { class: 'tm-card-ev ev-' + (c.evento || ''), text: EVENTO_LB[c.evento] || c.evento || '' })
    ]));
    const linhas = c.tipo === 'compliance'
      ? [['Número do Chamado', '#' + c.protocolo], ['Serviço', c.servico], ['Cliente', c.cliente], ['Código PEP', c.pep]]
        .concat(c.saldo != null ? [['Valor do contrato', fmtBRL(c.contrato)], ['Saldo a faturar atual', fmtBRL(c.saldo)], ['Valor solicitado na NF', fmtBRL(c.valor)], ['Excedente (Overrun)', fmtBRL(c.excedente)]] : [])
        .concat([['Pendências', (c.pendencias || []).join(' | ')]])
      : c.tipo === 'despesas'
      ? [['PEP', c.pep], ['Cliente', c.cliente], ['Total de despesas', fmtBRL(c.totalDespesas)], ['Total ND', fmtBRL(c.totalNd)], ['Total baixado (W.O)', fmtBRL(c.totalWo)], ['Total a faturar', fmtBRL(c.totalAFaturar)], ['Aging', c.aging + ' dias'], ['Ação necessária', c.acao], ['Diagnóstico', c.motivo || '']]
      : c.tipo === 'wip'
      ? [['PEP', c.pep], ['Cliente', c.cliente], ['Saldo WIP', c.saldoFmt], ['Aging', c.aging + ' dias (' + c.faixa + ')'], ['Valor contrato', c.contrato != null ? fmtBRL(c.contrato) : ''], ['Já faturado', fmtBRL(c.faturado)], ['Saldo a faturar', c.saldoFaturar != null ? fmtBRL(c.saldoFaturar) : ''], ['Ação necessária', c.acao], ['Diagnóstico', c.motivo || '']]
      : c.tipo === 'pricing'
      ? [['Pricing Tool', '#' + (c.idExibicao || c.id)], ['Cliente', c.cliente], ['Projeto', c.projeto], ['Valor da proposta', fmtBRL(c.valor)], ['Sócio', c.socio], ['Gerente', c.gerente], ['Chamado', c.protocolo ? '#' + c.protocolo : ''], ['Status', c.status]]
      : [['Número do Chamado', '#' + c.protocolo], ['Título', c.titulo], ['PEP', c.pep], ['Solicitante', c.solicitante], ['Status', c.statusAtual || c.status]];
    card.appendChild(el('div', { class: 'tm-card-title', text: c.tipo === 'compliance' ? 'Checklist de compliance — chamado bloqueado' : c.tipo === 'despesas' ? 'Despesas a Faturar — saldo pendente' : c.tipo === 'wip' ? 'Controle de WIP & Aging — saldo não faturado' : c.tipo === 'pricing' ? 'Pricing Tool aprovada' : (c.servico || c.titulo || '') }));
    const tb = el('div', { class: 'tm-card-facts' });
    linhas.forEach(([k, v]) => { tb.appendChild(el('div', { class: 'tm-fk', text: k })); tb.appendChild(el('div', { class: 'tm-fv' + (k === 'Status' ? ' st' : ''), text: v || '—' })); });
    card.appendChild(tb);
    if (c.tramite) card.appendChild(el('div', { class: 'tm-card-note', text: '“' + c.tramite + '”' }));
    if (c.anexos && c.anexos.length) card.appendChild(el('div', { class: 'tm-anexos' }, c.anexos.map(chipArquivo)));
    if (c.tipo === 'compliance') card.appendChild(respostasRapidas(c));
    const acts = el('div', { class: 'tm-card-acts' });
    if (c.protocolo) acts.appendChild(el('button', { class: 'tm-btn-pri', 'data-act': 'abrir-chamado', text: 'Abrir Chamado na Central', onclick: () => abrirChamadoCentral(c.protocolo) }));
    if (c.tipo === 'wip') acts.appendChild(el('button', { class: 'tm-btn-sec', text: 'Abrir Controle de WIP', onclick: () => App.navigate('wip') }));
    if (c.tipo === 'despesas') acts.appendChild(el('button', { class: 'tm-btn-sec', text: 'Abrir Despesas a Faturar', onclick: () => App.navigate('despesasFaturar') }));
    if (c.tipo === 'pricing') acts.appendChild(el('button', { class: 'tm-btn-sec', text: 'Abrir Pricing Tool', onclick: async () => {
      try { const full = await API.getPricing(c.id); App.navigate('pricing', { loaded: full, protocolo: full.protocolo || undefined }); } catch (e) { toast('Pricing não encontrada: ' + e.message, 'err'); }
    } }));
    card.appendChild(acts);
    return card;
  }

  // ---------------- Caixa de composição ----------------
  function composer(chat, feed) {
    const wrap = el('div', { class: 'tm-compose' });
    const chipsBar = el('div', { class: 'tm-pend' });
    const ta = el('textarea', { class: 'tm-ta', rows: '2', placeholder: chat.tipo === 'canal' ? 'Publicar no canal ' + chat.nome + ' (digite # para vincular um chamado)' : 'Digite uma mensagem (# para vincular um chamado)' });
    const prio = el('select', { class: 'tm-prio-sel', title: 'Prioridade da mensagem' });
    ['Padrão', 'Importante', 'Urgente'].forEach(p => prio.appendChild(el('option', { value: p, text: p === 'Padrão' ? 'Prioridade: Padrão' : p })));
    prio.value = S.prioridade;
    prio.addEventListener('change', () => { S.prioridade = prio.value; });
    const file = el('input', { type: 'file', multiple: 'multiple', style: 'display:none' });
    file.addEventListener('change', () => lerArquivos(file.files, chipsBar));

    function envolver(marca) {
      const a = ta.selectionStart, b = ta.selectionEnd;
      const sel = ta.value.slice(a, b) || 'texto';
      ta.value = ta.value.slice(0, a) + marca + sel + marca + ta.value.slice(b);
      ta.focus(); ta.setSelectionRange(a + marca.length, a + marca.length + sel.length);
    }
    const tools = el('div', { class: 'tm-tools' }, [
      el('button', { class: 'tm-tool', title: 'Negrito (Ctrl+B)', 'data-act': 'bold', html: '<b>B</b>', onclick: () => envolver('**') }),
      el('button', { class: 'tm-tool', title: 'Itálico (Ctrl+I)', 'data-act': 'italic', html: '<i>I</i>', onclick: () => envolver('*') }),
      el('span', { class: 'tm-sep' }),
      prio,
      el('button', { class: 'tm-tool', title: 'Anexar arquivo', 'data-act': 'anexar', text: '📎', onclick: () => file.click() }),
      el('button', { class: 'tm-tool tm-tool-txt', title: 'Vincular chamado', 'data-act': 'vincular', text: '📋 Vincular Chamado', onclick: () => seletorChamados('', chipsBar, ta) }),
      file
    ]);
    const enviarBtn = el('button', { class: 'tm-send', title: 'Enviar (Enter)', 'data-act': 'enviar', html: '<svg viewBox="0 0 20 20" width="18" height="18"><path d="M2.5 3.2 18 10 2.5 16.8l2.2-6.8L2.5 3.2Zm2.2 6.8H11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>' });

    async function enviar() {
      const texto = ta.value;
      if (!texto.trim() && !S.anexos.length && !S.vinculo) return;
      enviarBtn.disabled = true;
      try {
        await API.teamsEnviar(chat.id, { texto, prioridade: S.prioridade, protocolo: S.vinculo ? S.vinculo.protocolo : undefined, anexos: S.anexos });
        ta.value = ''; S.anexos = []; S.vinculo = null; S.prioridade = 'Padrão'; prio.value = 'Padrão';
        renderPendentes(chipsBar);
        await carregarFeed(chat, feed);
        await carregarListas(); atualizarLateral();
      } catch (e) { toast('Erro ao enviar: ' + e.message, 'err'); }
      finally { enviarBtn.disabled = false; ta.focus(); }
    }
    enviarBtn.addEventListener('click', enviar);
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); return; }
      if (e.ctrlKey && (e.key === 'b' || e.key === 'B')) { e.preventDefault(); envolver('**'); }
      if (e.ctrlKey && (e.key === 'i' || e.key === 'I')) { e.preventDefault(); envolver('*'); }
    });
    // "#" abre o seletor de chamados com o termo digitado após o #
    ta.addEventListener('input', () => {
      const ate = ta.value.slice(0, ta.selectionStart);
      const m = ate.match(/(^|\s)#(\d{0,7})$/);
      if (m) seletorChamados(m[2], chipsBar, ta, true);
      else fecharSeletor();
    });
    renderPendentes(chipsBar);
    wrap.appendChild(chipsBar);
    wrap.appendChild(el('div', { class: 'tm-box' }, [tools, el('div', { class: 'tm-box-row' }, [ta, enviarBtn])]));
    return wrap;
  }

  function renderPendentes(bar) {
    bar.innerHTML = '';
    if (S.vinculo) bar.appendChild(el('span', { class: 'tm-pchip' }, [
      el('span', { text: '📋 #' + S.vinculo.protocolo + ' — ' + S.vinculo.servico }),
      el('span', { class: 'x', title: 'Remover vínculo', text: '✕', onclick: () => { S.vinculo = null; renderPendentes(bar); } })
    ]));
    S.anexos.forEach((a, i) => bar.appendChild(el('span', { class: 'tm-pchip' }, [
      el('span', { text: '📎 ' + a.nome + ' (' + tamanho(a.tamanho) + ')' }),
      el('span', { class: 'x', title: 'Remover anexo', text: '✕', onclick: () => { S.anexos.splice(i, 1); renderPendentes(bar); } })
    ])));
  }

  function lerArquivos(files, bar) {
    Array.from(files || []).forEach(f => {
      if (f.size > 20 * 1024 * 1024) { toast('Arquivo acima de 20 MB: ' + f.name, 'err'); return; }
      const rd = new FileReader();
      rd.onload = () => {
        const b64 = String(rd.result).split(',')[1] || '';
        S.anexos.push({ nome: f.name, mime: f.type || 'application/octet-stream', tamanho: f.size, base64: b64 });
        renderPendentes(bar);
      };
      rd.readAsDataURL(f);
    });
  }

  // Seletor de chamados reais (📋 Vincular Chamado / #)
  let seletorEl = null;
  function fecharSeletor() { if (seletorEl) { seletorEl.remove(); seletorEl = null; } }
  async function seletorChamados(q, bar, ta, viaHash) {
    fecharSeletor();
    const pop = el('div', { class: 'tm-picker' });
    seletorEl = pop;
    const inp = el('input', { type: 'text', class: 'tm-picker-in', placeholder: 'Buscar chamado por número, PEP, cliente ou serviço', value: q || '' });
    const lista = el('div', { class: 'tm-picker-list' });
    pop.appendChild(el('div', { class: 'tm-picker-head' }, [el('b', { text: 'Vincular chamado da Central' }), el('span', { class: 'x', text: '✕', onclick: fecharSeletor })]));
    if (!viaHash) pop.appendChild(inp);
    pop.appendChild(lista);
    S.root.querySelector('.tm-compose').appendChild(pop);
    async function carregar(termo) {
      let rows = [];
      try { rows = await API.teamsChamados(termo); } catch (e) { toast(e.message, 'err'); }
      if (seletorEl !== pop) return;
      lista.innerHTML = '';
      if (!rows.length) { lista.appendChild(el('div', { class: 'tm-list-vazio', text: 'Nenhum chamado encontrado no banco.' })); return; }
      rows.forEach(c => lista.appendChild(el('div', { class: 'tm-picker-it', 'data-proto': c.protocolo, onclick: () => {
        S.vinculo = c;
        if (viaHash) ta.value = ta.value.slice(0, ta.selectionStart).replace(/(^|\s)#\d{0,7}$/, '$1') + ta.value.slice(ta.selectionStart);
        fecharSeletor(); renderPendentes(bar); ta.focus();
      } }, [
        el('div', { class: 'tm-item-row' }, [el('b', { text: '#' + c.protocolo }), el('span', { class: 'tm-st', text: c.status })]),
        el('div', { class: 'tm-sub', text: c.servico }),
        el('div', { class: 'tm-sub', text: [c.pep && 'PEP ' + c.pep, c.cliente, c.solicitante].filter(Boolean).join(' • ') })
      ])));
    }
    let t = null;
    inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => carregar(inp.value), 150); });
    await carregar(q || '');
    if (!viaHash) inp.focus();
  }

  // ---------------- Enviar resumo por e-mail (Gmail) ----------------
  async function modalEmail(chat) {
    const ov = el('div', { class: 'tm-dlg-ov' });
    const dlg = el('div', { class: 'tm-dlg' });
    ov.appendChild(dlg);
    const para = el('input', { type: 'email', class: 'tm-in', value: chat.email || '', placeholder: 'destinatario@pwc.com' });
    const cc = el('input', { type: 'text', class: 'tm-in', placeholder: 'opcional' });
    const sel = el('select', { class: 'tm-in' }, [el('option', { value: '', text: 'Somente a conversa (sem chamado)' })]);
    const incl = el('input', { type: 'checkbox' }); incl.checked = true;
    // Chamados vinculados nesta conversa primeiro; depois os demais do banco.
    let msgs = [];
    try { msgs = await API.teamsMensagens(chat.id, false); } catch (_) {}
    const daConversa = [...new Set(msgs.filter(m => m.protocolo).map(m => m.protocolo))].reverse();
    let todos = [];
    try { todos = await API.teamsChamados(''); } catch (_) {}
    daConversa.forEach(p => { const c = todos.find(x => x.protocolo === p); sel.appendChild(el('option', { value: p, text: '#' + p + (c ? ' — ' + c.servico : '') + ' (nesta conversa)' })); });
    todos.filter(c => !daConversa.includes(c.protocolo)).forEach(c => sel.appendChild(el('option', { value: c.protocolo, text: '#' + c.protocolo + ' — ' + c.servico })));
    if (daConversa.length) sel.value = daConversa[0];
    const status = el('div', { class: 'tm-sub' });
    const btn = el('button', { class: 'tm-btn-pri', 'data-act': 'confirmar-email', text: 'Enviar', onclick: async () => {
      btn.disabled = true; status.textContent = 'Enviando...';
      try {
        const out = await API.teamsEmail(chat.id, { para: para.value.trim(), cc: cc.value.trim(), protocolo: sel.value || undefined, incluirConversa: incl.checked });
        toast(out.mode === 'gmail' ? 'Resumo enviado pelo Gmail para ' + out.para : 'Gmail desconectado: e-mail salvo como .eml (' + (out.file || '') + ')', out.mode === 'gmail' ? 'ok' : '');
        ov.remove(); await carregarListas(); montar();
      } catch (e) { status.textContent = 'Erro: ' + e.message; btn.disabled = false; }
    } });
    dlg.appendChild(el('div', { class: 'tm-dlg-head' }, [el('b', { text: '✉️ Enviar Resumo por E-mail' }), el('span', { class: 'x', text: '✕', onclick: () => ov.remove() })]));
    dlg.appendChild(el('div', { class: 'tm-dlg-body' }, [
      el('label', { text: 'Para' }), para,
      el('label', { text: 'Cc' }), cc,
      el('label', { text: 'Status do chamado' }), sel,
      el('label', { class: 'tm-chk' }, [incl, el('span', { text: 'Incluir as últimas 30 mensagens da conversa' })]),
      el('div', { class: 'tm-sub', text: 'O envio usa a integração Gmail configurada em "Status Gmail". Com chamado selecionado, o e-mail também é registrado no histórico do chamado.' }),
      status
    ]));
    dlg.appendChild(el('div', { class: 'tm-dlg-foot' }, [el('button', { class: 'tm-btn-sec', text: 'Cancelar', onclick: () => ov.remove() }), btn]));
    S.root.appendChild(ov);
    para.focus();
  }

  // ---------------- Arquivos ----------------
  function tabelaArquivos(rows, comConversa) {
    if (!rows.length) return el('div', { class: 'tm-empty' }, [el('div', { class: 'tm-empty-t', text: 'Nenhum arquivo compartilhado ainda.' }), el('div', { class: 'tm-sub', text: 'Anexos enviados no chat e PDFs dos chamados concluídos aparecem aqui.' })]);
    const t = el('table', { class: 'tm-tbl' });
    t.appendChild(el('tr', {}, ['Nome', comConversa ? 'Conversa' : null, 'Compartilhado por', 'Data', 'Chamado'].filter(Boolean).map(h => el('th', { text: h }))));
    rows.forEach(a => t.appendChild(el('tr', {}, [
      el('td', {}, [chipArquivo(a)]), comConversa ? el('td', { text: a.chat || '' }) : null,
      el('td', { text: a.autor || '' }), el('td', { text: dataHora(a.ts) }),
      el('td', {}, [a.protocolo ? el('a', { href: '#', text: '#' + a.protocolo, onclick: (e) => { e.preventDefault(); abrirChamadoCentral(a.protocolo); } }) : el('span', { text: '—' })])
    ].filter(Boolean))));
    return t;
  }
  async function renderArquivosChat(main, chat) {
    const box = el('div', { class: 'tm-pane' });
    main.appendChild(box);
    try { box.appendChild(tabelaArquivos(await API.teamsArquivosChat(chat.id), false)); } catch (e) { box.appendChild(el('div', { class: 'tm-erro', text: e.message })); }
  }
  async function renderArquivosGeral(main) {
    main.appendChild(el('div', { class: 'tm-chat-head' }, [el('div', { class: 'tm-ch-title', text: 'Arquivos' }), el('div', { class: 'tm-sub', text: 'Todos os arquivos trocados nos chats e canais' })]));
    const box = el('div', { class: 'tm-pane' });
    main.appendChild(box);
    try { box.appendChild(tabelaArquivos(await API.teamsArquivos(), true)); } catch (e) { box.appendChild(el('div', { class: 'tm-erro', text: e.message })); }
  }

  // ---------------- Calendário (vencimentos reais) ----------------
  async function renderCalendario(main) {
    main.appendChild(el('div', { class: 'tm-chat-head' }, [el('div', { class: 'tm-ch-title', text: 'Calendário' }), el('div', { class: 'tm-sub', text: 'Vencimentos de chamados em aberto e fim de vigência de PEPs ativos (dados da Central)' })]));
    const box = el('div', { class: 'tm-pane' });
    main.appendChild(box);
    let ev = [];
    try { ev = await API.teamsCalendario(); } catch (e) { box.appendChild(el('div', { class: 'tm-erro', text: e.message })); return; }
    if (!ev.length) { box.appendChild(el('div', { class: 'tm-empty' }, [el('div', { class: 'tm-empty-t', text: 'Nenhum compromisso.' }), el('div', { class: 'tm-sub', text: 'Não há chamados em aberto nem PEPs com fim de vigência cadastrado.' })])); return; }
    const hoje = new Date().toISOString().slice(0, 10);
    let dia = '';
    ev.forEach(e => {
      if (e.dataIso !== dia) {
        dia = e.dataIso;
        const [y, m, d] = dia.split('-');
        box.appendChild(el('div', { class: 'tm-cal-dia' + (dia < hoje ? ' passado' : dia === hoje ? ' hoje' : '') }, [
          el('span', { class: 'tm-cal-num', text: d }),
          el('span', { text: new Date(+y, +m - 1, +d).toLocaleDateString('pt-BR', { weekday: 'long', month: 'long', year: 'numeric' }) + (dia < hoje ? ' — atrasado' : dia === hoje ? ' — hoje' : '') })
        ]));
      }
      box.appendChild(el('div', { class: 'tm-cal-ev ' + e.tipo, onclick: e.protocolo ? () => abrirChamadoCentral(e.protocolo) : null }, [
        el('div', { class: 'tm-cal-bar' }),
        el('div', {}, [el('div', { class: 'tm-item-n', text: e.titulo }), el('div', { class: 'tm-sub', text: e.detalhe })]),
        e.tipo === 'chamado' && /T\d/.test(e.data) ? el('span', { class: 'tm-time', text: new Date(e.data).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }) : null
      ]));
    });
  }

  // ---------------- atualização periódica (cards publicados pela Central) ----------------
  function atualizarLateral() {
    if (!S.root || !document.body.contains(S.root)) return;
    const body = S.root.querySelector('.tm-body');
    const oldRail = body && body.querySelector('.tm-rail');
    if (oldRail) oldRail.replaceWith(rail());
    const oldList = body && body.querySelector('.tm-list');
    if (oldList && S.view !== 'atividade') {
      const sc = oldList.querySelector('.tm-list-scroll'); const top = sc ? sc.scrollTop : 0;
      const nova = painelLista(); oldList.replaceWith(nova);
      const sc2 = nova.querySelector('.tm-list-scroll'); if (sc2) sc2.scrollTop = top;
    }
  }
  function iniciarPolling() {
    if (S.timer) clearInterval(S.timer);
    S.timer = setInterval(async () => {
      if (!S.root || !document.body.contains(S.root)) { clearInterval(S.timer); S.timer = null; return; }
      try {
        const antes = JSON.stringify(S.chats.map(c => [c.id, c.naoLidas, c.ultima && c.ultima.ts]));
        await carregarListas();
        const depois = JSON.stringify(S.chats.map(c => [c.id, c.naoLidas, c.ultima && c.ultima.ts]));
        const ativo = S.chats.find(c => c.id === S.ativo);
        const feed = S.root.querySelector('.tm-feed');
        if (ativo && feed && S.aba === 'chat' && ativo.naoLidas > 0) await carregarFeed(ativo, feed);
        if (antes !== depois) atualizarLateral();
      } catch (_) { /* servidor ocupado: tenta no próximo ciclo */ }
    }, 5000);
  }

  // Fecha resultados da pesquisa / menu de status ao clicar fora (listener único).
  document.addEventListener('mousedown', (e) => {
    if (!S.root || !document.body.contains(S.root)) return;
    const box = S.root.querySelector('.tm-search');
    if (box && !box.contains(e.target)) { const r = box.querySelector('.tm-search-res'); if (r) r.classList.add('hidden'); }
    const mw = S.root.querySelector('.tm-me-wrap');
    if (mw && !mw.contains(e.target)) { const m = mw.querySelector('.tm-pres-menu'); if (m) m.classList.add('hidden'); }
  });

  // Ctrl+E foca a pesquisa quando o Teams está aberto
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && (e.key === 'e' || e.key === 'E') && S.root && document.body.contains(S.root)) {
      e.preventDefault();
      const i = S.root.querySelector('.tm-search-in'); if (i) i.focus();
    }
  });

  window.Teams = { render, abrirChat };
})();
