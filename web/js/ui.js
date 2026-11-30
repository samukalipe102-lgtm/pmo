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

function toast(msg, type = '') {
  const t = el('div', { class: 'toast ' + type, text: msg });
  document.getElementById('toast-root').appendChild(t);
  setTimeout(() => t.remove(), 5000);
}

function overlay(show) {
  document.getElementById('overlay').classList.toggle('hidden', !show);
}

// Cria um modal clássico arrastável. Retorna {root, body, foot, close}.
function makeModal({ title, width = 520, maxHeight = '85vh' }) {
  overlay(true);
  const body = el('div', { class: 'm-body' });
  const foot = el('div', { class: 'm-foot' });
  const head = el('div', { class: 'm-head' }, [
    el('span', { text: title }),
    el('div', { class: 'm-btns' }, [
      el('span', { text: '□' }),
      el('span', { text: '×', onclick: () => close() })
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

// Campo de input com tamborzinho (consulta) + borracha (limpar).
// opts: { value, placeholder, lookupTipo, onPick, extraBtns:[{icon,title,onclick}] }
function lookupField(opts = {}) {
  const input = el('input', { type: 'text', value: opts.value || '', placeholder: opts.placeholder || '' });
  if (opts.width) input.style.width = opts.width;
  const group = el('div', { class: 'input-group' }, [input]);
  (opts.extraBtns || []).forEach(b => {
    group.appendChild(el('div', { class: 'ibtn', title: b.title, text: b.icon, onclick: () => b.onclick(input) }));
  });
  if (opts.lookupTipo) {
    group.appendChild(el('div', {
      class: 'ibtn drum', title: 'Consultar / Pesquisar registro', text: '🛢',
      onclick: (ev) => openLookupPop(ev.target, opts.lookupTipo, (item) => {
        input.value = item.__display || item.codigo || item.nome || item.protocolo || '';
        if (opts.onPick) opts.onPick(item, input);
      })
    }));
  }
  group.appendChild(el('div', { class: 'ibtn eraser', title: 'Limpar campo', text: '▱', onclick: () => { input.value = ''; if (opts.onClear) opts.onClear(input); } }));
  return { group, input };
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
    el('button', { class: 'btn primary', text: '✔ Confirmar', onclick: () => { m.close(); onYes(); } }),
    el('button', { class: 'btn', text: '✖ Cancelar', onclick: () => m.close() })
  ]));
}

window.UI = { el, toast, overlay, makeModal, lookupField, openLookupPop, confirmModal };
