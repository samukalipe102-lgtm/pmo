// Dashboards cadastrais (estilo relatório corporativo PwC):
//  - CAD-FIN-CADASTRODEPEPS     -> /api/dashboards/peps
//  - CAD-FIN-CADASTRODECLIENTES -> /api/dashboards/clientes
// Dados 100% do banco SQLite. Campos sem valor na base aparecem como "--" (nunca inventados).
(function () {
  const { el, toast } = UI;
  const V = (v) => (v == null || String(v).trim() === '' ? '--' : String(v));
  const fmtBRL = (v) => (v == null || v === '' ? '--' : 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  function fmtData(s) {
    const v = String(s || '');
    let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    m = v.match(/^(\d{2}\/\d{2}\/\d{4})/); if (m) return m[1];
    return v ? v : '';
  }
  const agora = () => new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const AVISO = 'As informações contidas neste dashboard são para uso interno e confidenciais e não devem, sob nenhuma hipótese, ser compartilhadas ou divulgadas sem a aprovação expressa do responsável.';
  const LOGO = '<svg viewBox="0 0 120 60" width="64" height="32" aria-label="pwc"><rect x="62" y="2" width="16" height="16" fill="#FFB600"/><rect x="80" y="6" width="22" height="14" fill="#EB8C00"/><rect x="70" y="14" width="26" height="10" fill="#D04A02" opacity=".9"/><text x="2" y="54" font-family="Georgia, serif" font-size="34" font-weight="bold" fill="#2D2D2D">pwc</text></svg>';

  // ---------- CSV (⬇) ----------
  function baixarCsv(nome, cols, rows) {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = '\uFEFF' + [cols.map(c => q(c[0])).join(';')].concat(rows.map(r => cols.map(c => q(c[2] ? c[2](r) : r[c[1]])).join(';'))).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = nome + '_' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- Moldura comum: barra "Dashboards / NOME", aviso, cabeçalho, painel Filtros ----------
  function moldura(root, cfg) {
    root.innerHTML = '';
    const wrap = el('div', { class: 'db-root' });
    const painel = el('div', { class: 'db-fpanel' });
    const corpo = el('div', { class: 'db-page' });
    const barra = el('div', { class: 'db-bar' }, [
      el('span', { class: 'db-crumb', html: '<span class="db-crumb-a">Dashboards</span> / <b>' + cfg.codigo + '</b>' }),
      el('span', { class: 'db-bar-acts' }, [
        el('button', { class: 'db-ico', title: 'Atualizar dados', 'data-act': 'refresh', text: '↻', onclick: cfg.onRefresh }),
        el('button', { class: 'db-ico', title: 'Tela cheia', 'data-act': 'full', text: '⛶', onclick: () => wrap.classList.toggle('db-full') }),
        el('button', { class: 'db-ico', title: 'Salvar/restaurar filtros (indicador)', 'data-act': 'bookmark', text: '🔖', onclick: cfg.onBookmark }),
        el('button', { class: 'db-ico', title: 'Exportar dados (CSV)', 'data-act': 'export', text: '⬇', onclick: cfg.onExport }),
        el('button', { class: 'db-close', 'data-act': 'close', text: '✕ CLOSE', onclick: () => App.closeTab(cfg.tabId) })
      ])
    ]);
    const dataAtu = el('span', { class: 'db-upd-v', text: agora() });
    const head = el('div', { class: 'db-head' }, [
      el('div', { class: 'db-logo', html: LOGO }),
      el('div', { class: 'db-title' }, [el('span', { text: cfg.titulo })]),
      el('div', { class: 'db-upd' }, [el('span', { class: 'db-upd-l', text: 'Data Atualização' }), dataAtu])
    ]);
    const trilha = el('div', { class: 'db-trail', text: 'IFS> Cadastros > ' + cfg.titulo });
    corpo.appendChild(head); corpo.appendChild(trilha);
    const aviso = el('div', { class: 'db-conf' }, [el('span', { class: 'db-conf-i', text: 'ⓘ' }), el('span', { text: AVISO })]);
    const toggle = el('button', { class: 'db-ftoggle', 'data-act': 'filtros', title: 'Mostrar/ocultar filtros', text: '❯' });
    const pHead = el('div', { class: 'db-fp-head' }, [el('b', { text: 'Filtros' }), toggle]);
    const pBody = el('div', { class: 'db-fp-body' });
    painel.appendChild(pHead); painel.appendChild(pBody);
    toggle.addEventListener('click', () => { painel.classList.toggle('closed'); toggle.textContent = painel.classList.contains('closed') ? '❮' : '❯'; });
    wrap.appendChild(barra); wrap.appendChild(aviso);
    wrap.appendChild(el('div', { class: 'db-main' }, [el('div', { class: 'db-scroll' }, [corpo]), painel]));
    root.appendChild(wrap);
    return { wrap, corpo, pBody, setUpd: () => { dataAtu.textContent = agora(); } };
  }

  // Painel lateral "Filtros": lista os filtros ativos com ✕ individual.
  function renderPainel(pBody, ativos, onLimpar) {
    pBody.innerHTML = '';
    pBody.appendChild(el('div', { class: 'db-fp-sec', text: 'Filtros nesta página' }));
    if (!ativos.length) pBody.appendChild(el('div', { class: 'db-fp-none', text: 'Nenhum filtro aplicado.' }));
    ativos.forEach(a => pBody.appendChild(el('div', { class: 'db-fp-card' }, [
      el('div', { class: 'db-fp-k' }, [el('span', { text: a.label }), el('span', { class: 'db-fp-x', title: 'Remover filtro', text: '✕', onclick: a.limpar })]),
      el('div', { class: 'db-fp-v', text: a.valor })
    ])));
    if (ativos.length) pBody.appendChild(el('button', { class: 'db-btn-clear', text: 'Limpar todos', onclick: onLimpar }));
  }

  // Dropdown com busca e (opcionalmente) seleção múltipla com checkboxes.
  function dropdown(label, opcoes, valores, onChange, opts) {
    opts = opts || {};
    const multi = !!opts.multi;
    const box = el('div', { class: 'db-dd' + (opts.cls ? ' ' + opts.cls : '') });
    const lb = el('div', { class: 'db-dd-l', text: label });
    const btn = el('div', { class: 'db-dd-b', tabindex: '0' });
    const pop = el('div', { class: 'db-dd-pop hidden' });
    const resumo = () => (!valores.length ? 'Todos' : valores.length === 1 ? valores[0] : 'Seleções múltiplas (' + valores.length + ')');
    btn.appendChild(el('span', { class: 'db-dd-t', text: resumo() }));
    btn.appendChild(el('span', { class: 'db-dd-c', text: '⌄' }));
    const busca = el('input', { type: 'text', class: 'db-dd-s', placeholder: 'Pesquisar' });
    const lista = el('div', { class: 'db-dd-list' });
    function pintar() {
      lista.innerHTML = '';
      const q = busca.value.trim().toLowerCase();
      const ops = opcoes.filter(o => !q || o.toLowerCase().includes(q));
      if (!q) {
        const todos = el('label', { class: 'db-dd-o' + (!valores.length ? ' sel' : '') }, [
          multi ? el('input', { type: 'checkbox' }) : null, el('span', { text: 'Todos' })
        ]);
        if (multi) todos.querySelector('input').checked = !valores.length;
        todos.addEventListener('click', (e) => { e.preventDefault(); onChange([]); });
        lista.appendChild(todos);
      }
      ops.forEach(o => {
        const on = valores.includes(o);
        const it = el('label', { class: 'db-dd-o' + (on ? ' sel' : ''), title: o }, [multi ? el('input', { type: 'checkbox' }) : null, el('span', { text: o })]);
        if (multi) it.querySelector('input').checked = on;
        it.addEventListener('click', (e) => {
          e.preventDefault();
          if (multi) onChange(on ? valores.filter(v => v !== o) : valores.concat([o]));
          else onChange(on ? [] : [o]);
        });
        lista.appendChild(it);
      });
      if (!ops.length && q) lista.appendChild(el('div', { class: 'db-dd-none', text: 'Nenhum valor' }));
      if (!opcoes.length && !q) lista.appendChild(el('div', { class: 'db-dd-none', text: 'Sem valores na base' }));
    }
    busca.addEventListener('input', pintar);
    pop.appendChild(busca); pop.appendChild(lista);
    btn.addEventListener('click', () => {
      const abrir = pop.classList.contains('hidden');
      document.querySelectorAll('.db-dd-pop').forEach(p => p.classList.add('hidden'));
      if (abrir) { pop.classList.remove('hidden'); pintar(); busca.focus(); }
    });
    box.appendChild(lb); box.appendChild(btn); box.appendChild(pop);
    return box;
  }
  document.addEventListener('mousedown', (e) => { if (!e.target.closest || !e.target.closest('.db-dd')) document.querySelectorAll('.db-dd-pop').forEach(p => p.classList.add('hidden')); });

  function tabela(cols, rows, opts) {
    opts = opts || {};
    const wrap = el('div', { class: 'db-tbl-wrap' });
    const t = el('table', { class: 'db-tbl' });
    t.appendChild(el('thead', {}, [el('tr', {}, cols.map(c => el('th', { text: c[0] })))]));
    const tb = el('tbody');
    if (!rows.length) tb.appendChild(el('tr', {}, [el('td', { colspan: String(cols.length), class: 'db-vazio', text: opts.vazio || 'Nenhum registro para os filtros selecionados.' })]));
    rows.forEach(r => {
      const tr = el('tr');
      cols.forEach(c => {
        const v = c[2] ? c[2](r) : r[c[1]];
        if (v instanceof Node) tr.appendChild(el('td', {}, [v]));
        else tr.appendChild(el('td', { text: V(v), class: c[3] || '' }));
      });
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    wrap.appendChild(t);
    if (opts.total !== false) wrap.appendChild(el('div', { class: 'db-tbl-foot', text: rows.length + ' registro(s)' }));
    return wrap;
  }
  const linkChamado = (p) => p ? el('a', { href: '#', class: 'db-link', text: p, onclick: (e) => { e.preventDefault(); Lista.openChamado(String(p)); } }) : '--';

  // Bookmark: salva/restaura filtros no localStorage (por dashboard).
  function bookmark(chave, estado, aplicar) {
    const k = 'pmo.dash.' + chave;
    const salvo = localStorage.getItem(k);
    const ativo = JSON.stringify(estado);
    if (salvo && salvo !== ativo && confirm('Restaurar os filtros salvos neste indicador?\n\nOK = restaurar  •  Cancelar = salvar os filtros atuais')) {
      aplicar(JSON.parse(salvo)); toast('Filtros restaurados do indicador.', 'ok'); return;
    }
    localStorage.setItem(k, ativo); toast('Filtros atuais salvos no indicador 🔖.', 'ok');
  }

  // =====================================================================================
  // Dashboard 1 — CAD-FIN-CADASTRODEPEPS (Consulta Cadastral de Projetos)
  // =====================================================================================
  const FILTROS_PEPS = [
    ['projElem', 'PROJETO | ELEMENTO PEP', r => r.elementoPep ? r.projeto + ' | ' + r.elementoPep : ''],
    ['statusPep', 'STATUS PEP', r => r.statusPep],
    ['tipoSub', 'TIPO PEP | SUB TIPO', r => r.tipoPep + ' | ' + r.subTipo],
    ['tipoRec', 'TIPO RECONHECIMENTO RECEITA', r => r.tipoReconhecimento],
    ['empresa', 'EMPRESA', r => r.empresa],
    ['owner', 'PROJECT OWNER', r => r.projectOwner],
    ['manager', 'PROJECT MANAGER', r => r.projectManager],
    ['socio', 'SÓCIO PEP', r => r.socioPep],
    ['diretor', 'DIRETOR PEP', r => r.diretorPep],
    ['gerente', 'GERENTE PEP', r => r.gerentePep],
    ['opp', 'OPPORTUNITY ID SALESF...', r => r.opportunityId],
    ['clcc', 'CL | CC PROJ', r => r.clCcProj],
    ['los', 'LOS', r => r.los],
    ['work', 'WORK', r => r.work],
    ['produto', 'PRODUTO LOCAL | GLOBAL', r => r.produto],
    ['nPtool', 'Nº PTOOL', r => r.nPtool ? String(r.nPtool) : ''],
    ['abertura', 'DATA ABERTURA AJUSTADA', r => fmtData(r.dataAbertura)],
    ['fim', 'DATA FIM PREVISTA', r => fmtData(r.dataFimPrevista)]
  ];
  const COLS_PEPS = [
    ['Projeto', 'projeto'], ['Elemento PEP', 'elementoPep'], ['Nome do Projeto', 'nomeProjeto'], ['Cliente', 'cliente'], ['BP', 'bp'],
    ['Status PEP', 'statusPep'], ['Situação', 'situacao'], ['Tipo PEP', 'tipoPep'], ['Sub Tipo', 'subTipo'],
    ['Tipo Reconhecimento Receita', 'tipoReconhecimento'], ['Empresa', 'empresa'], ['Project Owner', 'projectOwner'],
    ['Project Manager', 'projectManager'], ['Sócio PEP', 'socioPep'], ['Diretor PEP', 'diretorPep'], ['Gerente PEP', 'gerentePep'],
    ['Opportunity ID', 'opportunityId'], ['CL | CC Proj', 'clCcProj'], ['LoS', 'los'], ['Work', 'work'], ['Produto', 'produto'],
    ['Nº PTool', 'nPtool'], ['Valor Bruto', 'valorBruto', r => fmtBRL(r.valorBruto), 'num'],
    ['Data Abertura', 'dataAbertura', r => fmtData(r.dataAbertura)], ['Data Fim Prevista', 'dataFimPrevista', r => fmtData(r.dataFimPrevista)],
    ['Chamado', 'protocolo', r => linkChamado(r.protocolo)]
  ];

  const ESTADO = {};
  async function renderPeps(root) {
    const st = ESTADO.peps || (ESTADO.peps = { f: {}, rows: [] });
    let ui;
    const filtrados = (exceto) => st.rows.filter(r => FILTROS_PEPS.every(([k, , fn]) => k === exceto || !(st.f[k] || []).length || st.f[k].includes(fn(r))));
    async function carregar() {
      try { st.rows = await API.dashPeps(); ui && ui.setUpd(); } catch (e) { toast('Erro ao carregar PEPs: ' + e.message, 'err'); st.rows = []; }
    }
    ui = moldura(root, {
      tabId: 'dashPeps', codigo: 'CAD-FIN-CADASTRODEPEPS', titulo: 'Consulta Cadastral de Projetos',
      onRefresh: async () => { await carregar(); pintar(); toast('Dados atualizados.', 'ok'); },
      onExport: () => baixarCsv('CAD-FIN-CADASTRODEPEPS', COLS_PEPS.map(c => [c[0], c[1], c[1] === 'protocolo' ? (r => r.protocolo) : c[2]]), filtrados()),
      onBookmark: () => bookmark('peps', st.f, (f) => { st.f = f; pintar(); })
    });
    const grade = el('div', { class: 'db-fgrid' });
    const banner = el('div', { class: 'db-status' }, [
      el('div', { class: 'db-status-h', text: 'STATUS ATUAL REPORT' }),
      el('div', { class: 'db-status-b' }, [el('span', { class: 'db-ok', text: '✅' }), el('span', { text: 'Sem incidentes registrados.' })])
    ]);
    const abas = el('div', { class: 'db-tabs-u' }, [el('span', { class: 'db-tab-u on', text: 'DADOS CADASTRAIS' })]);
    const area = el('div', { class: 'db-area' });
    ui.corpo.appendChild(grade); ui.corpo.appendChild(banner); ui.corpo.appendChild(abas); ui.corpo.appendChild(area);

    function pintar() {
      grade.innerHTML = '';
      FILTROS_PEPS.forEach(([k, label, fn]) => {
        const ops = [...new Set(filtrados(k).map(fn).filter(v => v && String(v).trim()))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
        grade.appendChild(dropdown(label, ops, st.f[k] || [], (vals) => { st.f[k] = vals; pintar(); }, { multi: true }));
      });
      area.innerHTML = '';
      area.appendChild(tabela(COLS_PEPS, filtrados()));
      renderPainel(ui.pBody, FILTROS_PEPS.filter(([k]) => (st.f[k] || []).length).map(([k, label]) => ({
        label, valor: st.f[k].join(', '), limpar: () => { st.f[k] = []; pintar(); }
      })), () => { st.f = {}; pintar(); });
    }
    await carregar();
    pintar();
  }

  // =====================================================================================
  // Dashboard 2 — CAD-FIN-CADASTRODECLIENTES (Clientes e Produtos de Venda)
  // =====================================================================================
  const ABAS_CLI = ['ONE PAGE', 'DADOS GERAIS DOS CLIENTES', 'DADOS GERAIS DE PRODUTOS DE VENDA', 'DADOS GERAIS DE PRODUTOS DE VENDA AMPLIADO', 'DADOS GERAIS DE CLIENTES AMPLIADO'];
  const parceiro = (c) => (c.bp ? c.bp + ' - ' : '') + c.nome;
  const COLS_CLI = [
    ['Nome', 'nome'], ['CNPJ', 'cnpj'], ['Código BP', 'bp'], ['Tipo de BP', 'tipoBp'], ['Situação BP', 'situacaoBp'],
    ['Código Grupo Econômico', 'codigoGrupo'], ['Descrição Grupo Econômico', 'grupo'], ['Indústria', 'industria'], ['Município', 'municipio'], ['Endereço', 'endereco'], ['CEP', 'cep']
  ];
  const COLS_CLI_AMP = COLS_CLI.concat([
    ['NIF', 'nif'], ['PRID Entidade', 'prid'], ['DUNS', 'duns'], ['Party ID', 'partyId'], ['Governo', 'governo'],
    ['Cliente Network', 'clienteNetwork'], ['Sócio', 'socio'], ['Gerente', 'gerente'], ['LoS', 'los'], ['Escritório', 'escritorio'],
    ['Contato', 'contato'], ['E-mail do contato', 'contatoEmail'], ['Responsável Financeiro', 'apNome'], ['Independence', 'independence'], ['Exige PO', 'exigePo', r => r.exigePo ? 'Sim' : 'Não'], ['PO padrão', 'numeroPoPadrao'], ['E-mail Contas a Pagar', 'apEmail'], ['Telefone Contas a Pagar', 'apTelefone'],
    ['Qtd. Produtos', 'produtos', r => String(r.produtos.length)]
  ]);
  const COLS_PROD = [
    ['Cliente', 'cliente'], ['Código BP', 'bp'], ['Produto (Projeto/PEP)', 'codigo'], ['Nome do Projeto', 'nome'], ['Tipo', 'tipo'],
    ['LoS', 'los'], ['Status', 'status'], ['Valor Bruto', 'valor', r => fmtBRL(r.valor), 'num']
  ];
  const COLS_PROD_AMP = COLS_PROD.concat([
    ['Empresa', 'empresa'], ['Escritório', 'escritorio'], ['Opportunity ID', 'opportunityId'],
    ['Início', 'inicio', r => fmtData(r.inicio)], ['Fim', 'fim', r => fmtData(r.fim)], ['Sócio', 'socio'], ['Gerente', 'gerente']
  ]);

  async function renderClientes(root) {
    const st = ESTADO.clientes || (ESTADO.clientes = { busca: '', cliente: [], prid: [], cnpj: [], parceiro: [], aba: 0, sel: null, rows: [] });
    let ui;
    const filtrados = (exceto) => st.rows.filter(c =>
      (exceto === 'busca' || !st.busca || c.nome.toLowerCase().includes(st.busca.toLowerCase())) &&
      (exceto === 'cliente' || !st.cliente.length || st.cliente.includes(c.nome)) &&
      (exceto === 'prid' || !st.prid.length || st.prid.includes(c.prid)) &&
      (exceto === 'cnpj' || !st.cnpj.length || st.cnpj.includes(c.cnpj)) &&
      (exceto === 'parceiro' || !st.parceiro.length || st.parceiro.includes(parceiro(c))));
    const produtos = (lista) => lista.flatMap(c => c.produtos.map(p => ({ ...p, cliente: c.nome, bp: c.bp })));
    async function carregar() {
      try { st.rows = await API.dashClientes(); ui && ui.setUpd(); } catch (e) { toast('Erro ao carregar clientes: ' + e.message, 'err'); st.rows = []; }
    }
    function colsDaAba() { return [null, COLS_CLI, COLS_PROD, COLS_PROD_AMP, COLS_CLI_AMP][st.aba] || COLS_CLI_AMP; }
    function linhasDaAba() { const f = filtrados(); return st.aba === 2 || st.aba === 3 ? produtos(f) : f; }
    ui = moldura(root, {
      tabId: 'dashClientes', codigo: 'CAD-FIN-CADASTRODECLIENTES', titulo: 'Consulta Cadastral de Clientes e Produtos de Venda',
      onRefresh: async () => { await carregar(); pintar(); toast('Dados atualizados.', 'ok'); },
      onExport: () => baixarCsv('CAD-FIN-CADASTRODECLIENTES_' + ABAS_CLI[st.aba].replace(/\W+/g, '_'), colsDaAba(), linhasDaAba()),
      onBookmark: () => bookmark('clientes', { busca: st.busca, cliente: st.cliente, prid: st.prid, cnpj: st.cnpj, parceiro: st.parceiro, aba: st.aba }, (f) => { Object.assign(st, f); pintar(); })
    });
    const barraF = el('div', { class: 'db-cbar' });
    const abas = el('div', { class: 'db-pills' });
    const area = el('div', { class: 'db-area' });
    ui.corpo.appendChild(barraF); ui.corpo.appendChild(abas); ui.corpo.appendChild(area);

    const buscaIn = el('input', { type: 'text', class: 'db-search-in', placeholder: 'DIGITE O NOME DO CLIENTE' });
    let tBusca = null;
    buscaIn.addEventListener('input', () => { clearTimeout(tBusca); tBusca = setTimeout(() => { st.busca = buscaIn.value.trim(); st.sel = null; pintar(true); }, 200); });

    function pintar(manterBusca) {
      if (!manterBusca) buscaIn.value = st.busca;
      barraF.innerHTML = '';
      barraF.appendChild(el('div', { class: 'db-search' }, [el('span', { class: 'db-search-ico', text: '🔍' }), buscaIn]));
      const ops = (k, fn) => [...new Set(filtrados(k).map(fn).filter(v => v && String(v).trim()))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
      const set = (k) => (vals) => { st[k] = vals; st.sel = null; pintar(); };
      barraF.appendChild(dropdown('CLIENTE', ops('cliente', c => c.nome), st.cliente, set('cliente'), { multi: true }));
      barraF.appendChild(dropdown('PRID ENTIDADE', ops('prid', c => c.prid), st.prid, set('prid'), { multi: true }));
      barraF.appendChild(dropdown('CNPJ', ops('cnpj', c => c.cnpj), st.cnpj, set('cnpj'), { multi: true }));
      barraF.appendChild(dropdown('PARCEIRO DE NEGÓCIO', ops('parceiro', parceiro), st.parceiro, set('parceiro'), { multi: true }));
      barraF.appendChild(el('button', { class: 'db-btn-limpar', 'data-act': 'limpar', text: 'Limpar filtros', onclick: limparTudo }));

      abas.innerHTML = '';
      ABAS_CLI.forEach((nome, i) => abas.appendChild(el('button', { class: 'db-pill' + (st.aba === i ? ' on' : ''), 'data-aba': String(i), text: nome, onclick: () => { st.aba = i; pintar(); } })));

      area.innerHTML = '';
      if (st.aba === 0) onePage(); else area.appendChild(tabela(colsDaAba(), linhasDaAba()));

      const ativos = [];
      if (st.busca) ativos.push({ label: 'Nome do cliente contém', valor: st.busca, limpar: () => { st.busca = ''; pintar(); } });
      [['cliente', 'CLIENTE'], ['prid', 'PRID ENTIDADE'], ['cnpj', 'CNPJ'], ['parceiro', 'PARCEIRO DE NEGÓCIO']].forEach(([k, l]) => {
        if (st[k].length) ativos.push({ label: l, valor: st[k].join(', '), limpar: () => { st[k] = []; pintar(); } });
      });
      renderPainel(ui.pBody, ativos, limparTudo);
    }
    function limparTudo() { st.busca = ''; st.cliente = []; st.prid = []; st.cnpj = []; st.parceiro = []; st.sel = null; pintar(); }

    function onePage() {
      const lista = filtrados();
      let c = lista.find(x => x.nome === st.sel) || lista[0] || null;
      if (lista.length > 1) {
        const sel = el('select', { class: 'db-op-sel', 'data-act': 'op-cliente' });
        lista.forEach(x => sel.appendChild(el('option', { value: x.nome, text: parceiro(x) })));
        sel.value = c.nome;
        sel.addEventListener('change', () => { st.sel = sel.value; pintar(); });
        area.appendChild(el('div', { class: 'db-op-info' }, [el('span', { text: lista.length + ' clientes correspondem aos filtros. Exibindo: ' }), sel]));
      }
      if (!c) { area.appendChild(el('div', { class: 'db-op-info', text: 'Nenhum cliente encontrado para os filtros selecionados.' })); c = {}; }
      const kv = (k, v, cls) => el('div', { class: 'db-kv' }, [el('div', { class: 'db-k', text: k }), el('div', { class: 'db-v' + (cls ? ' ' + cls : ''), text: V(v) })]);
      const esq = el('div', { class: 'db-card' }, [
        el('div', { class: 'db-card-h', text: 'RESUMO PARCEIRO DE NEGÓCIO' }),
        kv('Nome', c.nome), kv('CNPJ', c.cnpj), kv('NIF', c.nif), kv('Tipo de BP', c.tipoBp), kv('Código BP', c.bp),
        kv('Situação BP', c.situacaoBp, 'db-red'),
        el('div', { class: 'db-card-sub', text: 'ENDERECO' }),
        kv('Logradouro', c.endereco), kv('Município / UF', c.municipio ? String(c.municipio).toUpperCase() : ''), kv('CEP', c.cep), kv('Inscrição Municipal', c.inscricaoMunicipal), kv('País', c.cnpj ? 'BRASIL' : '')
      ]);
      const dir = el('div', { class: 'db-card' }, [
        el('div', { class: 'db-card-h', text: 'DADOS GLOBAL' }),
        kv('PRID Entidade', c.prid), kv('DUNS', c.duns), kv('Party ID', c.partyId),
        el('div', { class: 'db-card-sub', text: 'MARKET' }),
        kv('Código Grupo Econômico', c.codigoGrupo), kv('Descrição Grupo Econômico', c.grupo), kv('Governo', c.governo)
      ]);
      area.appendChild(el('div', { class: 'db-onepage' }, [esq, dir]));
      if (c.id) {
        const ind = el('select', { 'data-k': 'independence' }, ['Unrestricted', 'Restricted - Audit Client', 'SEC Restricted'].map(v => el('option', { value: v, text: v })));
        ind.value = c.independence || 'Unrestricted';
        const po = el('select', { 'data-k': 'exigePo' }, [el('option', { value: '0', text: 'Não' }), el('option', { value: '1', text: 'Sim' })]);
        po.value = c.exigePo ? '1' : '0';
        const poNum = el('input', { type: 'text', 'data-k': 'numeroPoPadrao', value: c.numeroPoPadrao || '', placeholder: 'Nº PO padrão' });
        const kvE = (k, ctl) => el('div', { class: 'db-kv' }, [el('div', { class: 'db-k', text: k }), el('div', { class: 'db-v' }, [ctl])]);
        area.appendChild(el('div', { class: 'db-card db-gov' }, [
          el('div', { class: 'db-card-h', text: 'GOVERNANÇA & FATURAMENTO' }),
          kvE('Independence Restriction Status (R&I)', ind),
          kvE('Exige Pedido de Compra / PO para Faturar?', po),
          kvE('Número do PO padrão', poNum),
          kvE('Contato Principal', el('span', { text: [c.contato, c.contatoEmail].filter(Boolean).join(' • ') || '--' })),
          kvE('Responsável Financeiro (Contas a Pagar)', el('span', { text: [c.apNome, c.apEmail, c.apTelefone].filter(Boolean).join(' • ') || '--' })),
          el('div', { style: 'padding:6px 12px' }, [el('button', { class: 'db-btn-limpar', 'data-act': 'salvar-gov', text: 'Salvar governança', onclick: async () => {
            try {
              await API.post('/api/clientes/' + c.id + '/governanca', { independence: ind.value, exigePo: po.value === '1', numeroPoPadrao: poNum.value });
              Object.assign(c, { independence: ind.value, exigePo: po.value === '1', numeroPoPadrao: poNum.value });
              toast('Governança do cliente salva.', 'ok');
            } catch (e) { toast(e.message, 'err'); }
          } })])
        ]));
      }
      if (c.produtos && c.produtos.length) {
        area.appendChild(el('div', { class: 'db-card-h db-card-h-solo', text: 'PRODUTOS DE VENDA DO PARCEIRO (' + c.produtos.length + ')' }));
        area.appendChild(tabela(COLS_PROD.filter(x => x[1] !== 'cliente' && x[1] !== 'bp'), c.produtos, { total: false }));
      }
    }
    await carregar();
    pintar();
  }

  window.Dashboards = { renderPeps, renderClientes };
})();
