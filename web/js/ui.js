// Helpers de UI: elementos, modais, toasts, tabs, campos lookup com tamborzinho+borracha.
function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) e.setAttribute(k, v);
  }
  (Array.isArray(children) ? children : [children]).forEach(c => {
    if (c == null) return;
    e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  });
  return e;
}

// Tamborzinho clássico: cilindro de banco de dados cinza com raio amarelo.
function icoDrum() {
  return '<svg viewBox="0 0 18 18" width="17" height="17" aria-hidden="true">'
    + '<ellipse cx="7" cy="4" rx="5.5" ry="2.2" fill="#E4E7EB" stroke="#7D8590"/>'
    + '<path d="M1.5 4 V13 C1.5 14.3 4 15.3 7 15.3 C10 15.3 12.5 14.3 12.5 13 V4" fill="#C9CED5" stroke="#7D8590"/>'
    + '<path d="M1.5 7 C1.5 8.3 4 9.2 7 9.2 C10 9.2 12.5 8.3 12.5 7 M1.5 10 C1.5 11.3 4 12.2 7 12.2 C10 12.2 12.5 11.3 12.5 10" fill="none" stroke="#9AA1AA"/>'
    + '<path d="M13.5 6.5 L10.5 11.5 H13 L11.5 16.5 L16.5 10 H13.8 L15.5 6.5 Z" fill="#F7C325" stroke="#B58600" stroke-width="0.7"/></svg>';
}
// Borracha escolar rosa/azul inclinada.
function icoEraser() {
  return '<svg viewBox="0 0 18 18" width="17" height="17" aria-hidden="true">'
    + '<path d="M6.5 15 L2 10.5 L9.5 3 L15.5 9 L9.5 15 Z" fill="#E9506E" stroke="#9E2C45" stroke-width="0.8"/>'
    + '<path d="M2 10.5 L5.3 7.2 L11.3 13.2 L9.5 15 L6.5 15 Z" fill="#8FA9E3" stroke="#3E5AA6" stroke-width="0.8"/>'
    + '<line x1="6.5" y1="15" x2="16" y2="15" stroke="#7a7a7a" stroke-width="0.8"/></svg>';
}
// Clipe de anexo (botão "Anexos" dos formulários).
function icoClip() {
  return '<svg class="ico" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M10.5 4 L5 9.5 C4 10.5 5.5 12 6.5 11 L12 5.5 C13.6 3.9 11.1 1.4 9.5 3 L3.8 8.7 C1.4 11.1 4.9 14.6 7.3 12.2 L12 7.5" fill="none" stroke="#666" stroke-width="1.3" stroke-linecap="round"/></svg>';
}
// Funil azul do "Pesquisar ▾" das janelas de busca.
function icoFunnel() {
  return '<svg viewBox="0 0 14 14" width="13" height="13" aria-hidden="true" style="vertical-align:-2px;margin-right:3px"><path d="M1 1.5 H13 L8.3 7 V12.5 L5.7 11 V7 Z" fill="#9CC9EF" stroke="#3B7FBF" stroke-width="0.9"/></svg>';
}

// Ícones SVG clássicos: check verde grosso (✔️) e X vermelho grosso (❌), para os botões clássicos.
function icoCheck() {
  return '<svg class="ico" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">'
    + '<path d="M2 8.5 L6 12.5 L14 3.5" fill="none" stroke="#1E8E3E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function icoX() {
  return '<svg class="ico" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">'
    + '<path d="M3.5 3.5 L12.5 12.5 M12.5 3.5 L3.5 12.5" fill="none" stroke="#C5221F" stroke-width="3" stroke-linecap="round"/></svg>';
}

function toast(msg, type = '') {
  const t = el('div', { class: 'toast ' + type, text: msg });
  document.getElementById('toast-root').appendChild(t);
  setTimeout(() => t.remove(), 5000);
}

function overlay(show) {
  document.getElementById('overlay').classList.toggle('hidden', !show);
}

// Caixinha central "[⚙️] Carregando..." exibida por `ms` (padrão 800ms). Retorna Promise.
function loadingBox(texto = 'Carregando...', ms = 800) {
  const box = el('div', { class: 'loading-box' }, [
    el('span', { class: 'lb-gear', text: '⚙️' }),
    el('span', { class: 'lb-txt', text: texto })
  ]);
  const wrap = el('div', { class: 'loading-wrap' }, [box]);
  document.body.appendChild(wrap);
  return new Promise(res => setTimeout(() => { wrap.remove(); res(); }, ms));
}

// Overlay clássico "Aguarde... / <texto>" com barra de progresso estilo Windows.
// Retorna uma função async done() que mantém a barra por ~1.2s e então fecha.
function progressOverlay(titulo = 'Aguarde...', texto = 'Salvando Formulário') {
  const bar = el('div', { class: 'cpb-fill' });
  const box = el('div', { class: 'classic-progress' }, [
    el('div', { class: 'cp-title', text: titulo }),
    el('div', { class: 'cp-text', text: texto }),
    el('div', { class: 'cpb-track' }, [bar])
  ]);
  const wrap = el('div', { class: 'classic-progress-overlay' }, [box]);
  document.body.appendChild(wrap);
  const inicio = Date.now();
  return async function done() {
    const restante = Math.max(0, 1200 - (Date.now() - inicio));
    await new Promise(r => setTimeout(r, restante));
    wrap.remove();
  };
}

// Cria um modal clássico arrastável. Retorna {root, body, foot, close}.
function makeModal({ title, width = 520, maxHeight = '85vh' }) {
  overlay(true);
  const body = el('div', { class: 'm-body' });
  const foot = el('div', { class: 'm-foot' });
  const head = el('div', { class: 'm-head' }, [
    el('span', { text: title }),
    el('div', { class: 'm-btns' }, [
      el('span', { class: 'mb-restore', title: 'Restaurar/Maximizar', html: '<svg viewBox="0 0 10 10" width="10" height="10"><rect x="3" y="1" width="6" height="5" fill="none" stroke="#333" stroke-width="1"/><line x1="3" y1="1.6" x2="9" y2="1.6" stroke="#333" stroke-width="1.2"/><rect x="1" y="4" width="6" height="5" fill="#EFEFEF" stroke="#333" stroke-width="1"/><line x1="1" y1="4.6" x2="7" y2="4.6" stroke="#333" stroke-width="1.2"/></svg>', onclick: () => root.classList.toggle('m-max') }),
      el('span', { class: 'mb-close', title: 'Fechar', html: '<svg viewBox="0 0 10 10" width="10" height="10"><path d="M2 2 L8 8 M8 2 L2 8" stroke="#333" stroke-width="1.4"/></svg>', onclick: () => close() })
    ])
  ]);
  const root = el('div', { class: 'modal' }, [head, body, foot]);
  root.style.width = width + 'px';
  root.style.maxHeight = maxHeight;
  document.getElementById('modal-root').appendChild(root);
  dragify(root, head);
  function close() { root.remove(); if (!document.querySelector('.modal')) overlay(false); }
  return { root, body, foot, head, close };
}

function dragify(modal, handle) {
  let sx, sy, ox, oy, dragging = false;
  handle.addEventListener('mousedown', (e) => {
    if (e.target.closest('.m-btns')) return;
    dragging = true;
    const r = modal.getBoundingClientRect();
    modal.style.transform = 'none'; modal.style.left = r.left + 'px'; modal.style.top = r.top + 'px';
    sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top;
    e.preventDefault();
  });
  document.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    modal.style.left = (ox + e.clientX - sx) + 'px';
    modal.style.top = (oy + e.clientY - sy) + 'px';
  });
  document.addEventListener('mouseup', () => dragging = false);
}

// Campo de input com o PAR CLÁSSICO: Tamborzinho com raio (⚡, abre a busca) + Borracha (🧽, limpa
// o campo e os vinculados). opts: { value, placeholder, lookupTipo, onPick, onClear, extraBtns }
function lookupField(opts = {}) {
  const input = el('input', { type: 'text', value: opts.value || '', placeholder: opts.placeholder || '' });
  if (opts.width) input.style.width = opts.width;
  const group = el('div', { class: 'input-group lf' }, [input]);
  (opts.extraBtns || []).forEach(b => {
    group.appendChild(el('div', { class: 'ibtn', title: b.title, text: b.icon, onclick: () => b.onclick(input) }));
  });
  if (opts.lookupTipo) {
    group.appendChild(el('div', {
      class: 'ibtn drum', title: 'Pesquisar registro (abre a janela de busca)', html: icoDrum(),
      onclick: () => openScriptModal(opts.lookupTipo, (item) => {
        input.value = item.__display || item.codigo || item.nome || item.protocolo || '';
        if (opts.onPick) opts.onPick(item, input);
      })
    }));
  }
  group.appendChild(el('div', { class: 'ibtn eraser', title: 'Limpar o campo e os campos vinculados', html: icoEraser(), onclick: () => { input.value = ''; if (opts.onClear) opts.onClear(input); } }));
  return { group, input };
}

// Nome do "script" exibido no título do modal clássico de busca, por tipo de campo.
function scriptNameFor(tipo) {
  const m = { socios: 'Busca_socio', gerentes: 'Busca_gerente', clientes: 'busca_clientes', projetos: 'busca_jobs', peps: 'busca_jobs', chamados: 'busca_chamados', centrosCusto: 'busca_centro_custo', escritorios: 'busca_escritorios', empresas: 'busca_empresas', codigosServico: 'busca_servicos', notasFiscais: 'busca_notas_fiscais', losCombo: 'busca_los' };
  return m[tipo] || ('busca_' + tipo);
}

// ---- Formatação dos campos do script busca_jobs (replica o extrato real do portal) ----
// Hash estável para derivar valores determinísticos a partir do código.
function _hashCode(s) { let h = 0; s = String(s || ''); for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; } return Math.abs(h); }
// NUMERO_PROJETO no formato real "PC0080003635 000" (sem pontos; PC + 3 díg empresa + 7 díg + " 000").
function fmtJobProjeto(codigo) {
  const base = String(codigo || '').split(/-[BI]\./)[0];
  const m = base.match(/^(PC|PI)\.?(\d{3})\.?(\d+)/i);
  if (!m) return base;
  const emp = m[2];
  const num = m[3].padStart(7, '0').slice(-7);
  return `${m[1].toUpperCase()}${emp}${num} 000`;
}
// JOB_NO no formato real "PC0080003635B0.." (raiz + sufixo B/I colado, sem pontos).
function fmtJobNo(codigo) {
  const cod = String(codigo || '');
  const proj = fmtJobProjeto(cod).replace(/ 000$/, '');
  const suf = cod.match(/-([BI])\.?(\d+)/i);
  if (!suf) return proj + ' 000';
  return `${proj}${suf[1].toUpperCase()}${String(suf[2]).padStart(2, '0')}`;
}
// TIPOSERVICO real: código "T783"/"T780" derivado estável do PEP.
function tipoServicoJob(r) {
  if (r.tipo_servico) return r.tipo_servico;
  const cods = ['T783', 'T780', 'T781', 'T784', 'T720', 'T651'];
  return cods[_hashCode(r.codigo) % cods.length];
}
// FY (ano fiscal) real: 2024/2025, derivado de vigência ou hash estável.
function fyJob(r) {
  if (r.fy) return String(r.fy);
  if (r.vigencia_inicio) { const y = String(r.vigencia_inicio).slice(0, 4); if (/^\d{4}$/.test(y)) return y; }
  return String(2024 + (_hashCode(r.codigo) % 2));
}
// ID_CLIENTE no padrão SAP: 10 dígitos com zeros à esquerda (ex.: "0000056205").
// A exibição padrão "(5 dígitos, Razão Social)" nos demais formulários/Pricing é mantida.
function idClienteSap(bp) {
  const n = String(bp == null ? '' : bp).replace(/\D/g, '');
  if (!n) return '';
  return n.padStart(10, '0').slice(-10);
}
// JOBNAME / NOME_PROJETO quando não houver nome salvo: padrão "CLIENTE_SubLos_FYxx".
function jobNameJob(r) {
  const cli = String(r.cliente || 'PROJETO').split(/\s+/)[0].toUpperCase();
  const sl = String(r.sub_los || r.los || 'TRC').replace(/\s+/g, '');
  const fy = fyJob(r).slice(-2);
  return `${cli}_${sl}_FY${fy}`;
}

// Colunas da grade do modal clássico, por tipo (replica o extrato real do portal).
function colsForScript(tipo) {
  if (tipo === 'projetos' || tipo === 'peps') return [
    { k: 'numeroProjeto', t: 'NUMERO_PROJETO', f: r => fmtJobProjeto(r.codigo) },
    { k: 'jobNo', t: 'JOB_NO', f: r => fmtJobNo(r.codigo) },
    { k: 'tiposervico', t: 'TIPOSERVICO', f: r => tipoServicoJob(r) },
    { k: 'gerenteJob', t: 'Gerente_do_Job', f: r => r.gerente || '' },
    { k: 'socioJob', t: 'Socio_do_job', f: r => r.socio || '' },
    { k: 'gerente', t: 'GERENTE_PROJETO', f: r => r.gerente || '' },
    { k: 'socio', t: 'SOCIO_PROJETO', f: r => r.socio || '' },
    { k: 'fy', t: 'FY', f: r => fyJob(r) },
    { k: 'idcli', t: 'ID_CLIENTE', f: r => idClienteSap(r.bp) },
    { k: 'nomecli', t: 'NOME_CLIENTE', f: r => r.cliente || '' },
    { k: 'nomeproj', t: 'NOME_PROJETO', f: r => r.nome_projeto || jobNameJob(r) },
    { k: 'jobname', t: 'JOBNAME', f: r => r.jobname || jobNameJob(r) },
    { k: 'secondOwner', t: 'SECOND_OWNER', f: r => r.second_owner || 'N/A' }
  ];
  if (tipo === 'socios' || tipo === 'gerentes') return [
    { k: 'nome', t: 'Nome', f: r => r.nome },
    { k: 'los', t: 'Los', f: r => r.los || '-' },
    { k: 'sublos', t: 'SubLos', f: r => r.sub_los || '-' },
    { k: 'function', t: 'Function', f: r => r.funcao || '-' },
    { k: 'escr', t: 'Escritório', f: r => r.escritorio || '-' }
  ];
  if (tipo === 'clientes') return [
    { k: 'nome', t: 'NOME_CLIENTE', f: r => r.nome }, { k: 'cnpj', t: 'CNPJ', f: r => r.cnpj || '' },
    { k: 'grupo', t: 'GRUPO_ECONOMICO', f: r => r.grupo_economico || '' }, { k: 'escr', t: 'ESCRITÓRIO', f: r => r.escritorio || '' }
  ];
  if (tipo === 'chamados') return [
    { k: 'protocolo', t: 'CHAMADO', f: r => r.protocolo }, { k: 'servico', t: 'SERVIÇO', f: r => r.servico_nome || '' }, { k: 'cliente', t: 'CLIENTE', f: r => r.cliente || '' }
  ];
  if (tipo === 'notasFiscais') return [
    { k: 'numero', t: 'NÚMERO', f: r => r.numero }, { k: 'serie', t: 'SÉRIE', f: r => r.serie || 'E' }, { k: 'cliente', t: 'CLIENTE', f: r => r.cliente || '' }, { k: 'status', t: 'STATUS', f: r => r.status || '' }
  ];
  // genérico (centrosCusto, escritorios, empresas, codigosServico, losCombo)
  return [{ k: 'nome', t: 'DESCRIÇÃO', f: r => r.__display || r.nome || r.valor }];
}

// MODAL CLÁSSICO de busca: "Registros retornados pelo script [nome]" com filtro, grade numerada,
// duplo clique/seleção e rodapé ✔ Selecionar / ✖ Fechar — idêntico ao portal real.
async function openScriptModal(tipo, onPick) {
  const script = scriptNameFor(tipo);
  const cols = colsForScript(tipo);
  const m = makeModal({ title: 'Registros retornados pelo script ' + script, width: Math.max(720, Math.min(1000, (cols.length * 140) + 120)) });
  m.root.classList.add('script-modal');
  m.root.style.maxWidth = '92vw';

  // Barra de filtro: Pesquisar ▾ + campo + X + 🔍
  const campoBusca = el('input', { type: 'text', class: 'sm-search', placeholder: 'Informe um argumento de pesquisa' });
  const bar = el('div', { class: 'sm-filterbar' }, [
    el('span', { class: 'sm-lbl', html: icoFunnel() + 'Pesquisar<span class="sm-caret">▾</span>' }),
    campoBusca,
    el('span', { class: 'sm-x', title: 'Limpar', text: '✖', onclick: () => { campoBusca.value = ''; load(''); } }),
    el('span', { class: 'sm-find', title: 'Filtrar', html: '<svg viewBox="0 0 14 14" width="12" height="12"><circle cx="8.5" cy="5.5" r="3.8" fill="none" stroke="#333" stroke-width="1.6"/><line x1="5.8" y1="8.2" x2="1.8" y2="12.2" stroke="#333" stroke-width="2"/></svg>', onclick: () => load(campoBusca.value) })
  ]);
  m.body.appendChild(bar);

  const tableWrap = el('div', { class: 'sm-tablewrap' });
  m.body.appendChild(tableWrap);
  let selecionado = null;

  function escolher(r) { r.__display = primaryForLookup(tipo, r); onPick(r); m.close(); }

  async function load(q) {
    // Estado "Carregando..." (spinner) idêntico ao portal real enquanto o script retorna.
    tableWrap.innerHTML = '';
    tableWrap.appendChild(el('div', { class: 'sm-loading' }, [
      el('span', { class: 'sm-loading-box' }, [el('span', { class: 'sm-spinner' }), document.createTextNode('Carregando...')])
    ]));
    let rows = [];
    try { rows = await API.lookup(tipo, q); } catch (e) { /* ignore */ }
    tableWrap.innerHTML = '';
    const table = el('table', { class: 'sm-grid' });
    const headTr = el('tr', {}, [el('th', { text: '#' })].concat(cols.map(c => el('th', { text: c.t }))));
    table.appendChild(el('thead', {}, [headTr]));
    const tbody = el('tbody');
    if (!rows.length) tbody.appendChild(el('tr', {}, [el('td', { colspan: String(cols.length + 1), text: '(nenhum registro retornado)' })]));
    rows.forEach((r, i) => {
      const tr = el('tr', {}, [el('td', { class: 'sm-num', text: String(i + 1) })].concat(cols.map(c => el('td', { text: String(c.f(r) ?? '') }))));
      tr.addEventListener('click', () => { [...tbody.querySelectorAll('tr')].forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); selecionado = r; });
      tr.addEventListener('dblclick', () => escolher(r));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    selecionado = null;
  }
  campoBusca.addEventListener('input', () => load(campoBusca.value));
  load('');

  // Rodapé com a instrução oficial + botões.
  m.foot.appendChild(el('div', { class: 'sm-hint', text: 'Para selecionar um registro, dê um duplo clique sobre a linha desejada ou, clique na linha e clique no botão selecionar.' }));
  m.foot.appendChild(el('div', { class: 'btn-row' }, [
    el('button', { class: 'btn btn-classic', html: icoCheck() + 'Selecionar', onclick: () => { if (!selecionado) { toast('Selecione uma linha.', 'err'); return; } escolher(selecionado); } }),
    el('button', { class: 'btn btn-classic', html: icoX() + 'Fechar', onclick: () => m.close() })
  ]));
}

// Popup de consulta rápida (tamborzinho) com registros reais.
async function openLookupPop(anchor, tipo, onPick) {
  document.querySelectorAll('.lookup-pop').forEach(p => p.remove());
  const pop = el('div', { class: 'lookup-pop' });
  const rect = anchor.getBoundingClientRect();
  pop.style.left = Math.min(rect.left, window.innerWidth - 370) + 'px';
  pop.style.top = (rect.bottom + 2) + 'px';
  pop.appendChild(el('div', { class: 'lhead', text: 'Consultar: ' + tipo }));
  const search = el('input', { type: 'text', placeholder: 'Pesquisar...' });
  pop.appendChild(el('div', { class: 'lsearch' }, [search]));
  const listWrap = el('div');
  pop.appendChild(listWrap);
  document.body.appendChild(pop);

  async function load(q) {
    listWrap.innerHTML = '';
    let rows = [];
    try { rows = await API.lookup(tipo, q); } catch (e) { /* ignore */ }
    if (!rows.length) { listWrap.appendChild(el('div', { class: 'lrow', text: '(nenhum registro cadastrado ainda)' })); return; }
    rows.forEach(r => {
      const label = labelForLookup(tipo, r);
      listWrap.appendChild(el('div', { class: 'lrow', text: label, onclick: () => { r.__display = primaryForLookup(tipo, r); onPick(r); pop.remove(); } }));
    });
  }
  search.addEventListener('input', () => load(search.value));
  load('');
  setTimeout(() => {
    const away = (e) => { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('mousedown', away); } };
    document.addEventListener('mousedown', away);
  }, 50);
}

function primaryForLookup(tipo, r) {
  if (tipo === 'chamados') return r.protocolo;
  if (tipo === 'projetos' || tipo === 'peps') return r.codigo;
  if (tipo === 'notasFiscais') return r.numero || r.valor;
  return r.__display || r.nome || r.valor;
}
function labelForLookup(tipo, r) {
  // BP sempre no formato (XXXXX, Nome): 5 dígitos + razão social.
  const fmtBP = (bp, nome) => { const n = String(bp == null ? '' : bp).replace(/\D/g, ''); const c = n ? (n.length >= 5 ? n.slice(-5) : n.padStart(5, '0')) : ''; return (c && nome) ? `(${c}, ${nome})` : (c || nome || ''); };
  if (tipo === 'chamados') return `#${r.protocolo} — ${r.cliente || ''} (${r.servico_nome || ''})`;
  if (tipo === 'projetos' || tipo === 'peps') return `${r.codigo} — ${r.bp ? fmtBP(r.bp, r.cliente) : (r.cliente || '')} [${r.empresa || ''}${r.escritorio ? '/' + r.escritorio : ''}]`;
  if (tipo === 'clientes') return `${r.nome}${r.cnpj ? ' — ' + r.cnpj : ''}${r.grupo_economico ? ' — ' + r.grupo_economico : ''}`;
  if (tipo === 'socios' || tipo === 'gerentes') return `${r.nome}${r.email ? ' — ' + r.email : ''}${r.escritorio ? ' — ' + r.escritorio : ''}`;
  if (tipo === 'centrosCusto') return `${r.nome}${r.descricao ? ' — ' + r.descricao : ''}`;
  if (tipo === 'escritorios') return `${r.escritorio || r.nome}${r.empresa ? ' — ' + r.empresa : ''}${r.cidadeUf ? ' — ' + r.cidadeUf : ''}`;
  if (tipo === 'empresas') return r.nome;
  if (tipo === 'codigosServico') return r.nome;
  if (tipo === 'notasFiscais') return `${r.numero} - Série ${r.serie} — ${r.cliente || ''} — ${r.status || ''}`;
  return r.nome || JSON.stringify(r);
}

// Confirm clássico
function confirmModal(title, message, onYes) {
  const m = makeModal({ title, width: 420 });
  m.body.appendChild(el('div', { text: message }));
  m.foot.appendChild(el('div'));
  m.foot.appendChild(el('div', { class: 'btn-row' }, [
    el('button', { class: 'btn btn-classic', html: icoCheck() + 'Confirmar', onclick: () => { m.close(); onYes(); } }),
    el('button', { class: 'btn btn-classic', html: icoX() + 'Cancelar', onclick: () => m.close() })
  ]));
}

window.UI = { el, toast, overlay, makeModal, lookupField, openLookupPop, openScriptModal, confirmModal, icoCheck, icoX, icoClip, icoDrum, icoEraser, loadingBox, progressOverlay };
