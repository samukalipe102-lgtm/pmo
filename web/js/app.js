// Router + barra de abas inferior (estilo ERP desktop).
(function () {
  const { el } = UI;

  const tabbar = () => document.getElementById('tabbar');
  const content = () => document.getElementById('content');

  // Abas abertas: id -> { label, render(root), closable }
  const tabs = new Map();
  let active = null;

  function mount(renderFn) {
    const root = content();
    root.innerHTML = '';
    root.classList.remove('novo-chamado'); // limpa a classe herdada de versões anteriores
    try {
      if (typeof renderFn === 'function') renderFn(root);
    } catch (e) {
      console.error(e);
      root.appendChild(el('div', { class: 'toast err', text: 'Erro ao renderizar: ' + e.message }));
      UI.toast('Erro: ' + e.message, 'err');
    }
  }

  function renderTabbar() {
    const bar = tabbar();
    bar.innerHTML = '';
    for (const [id, t] of tabs) {
      const tab = el('div', { class: 'tab' + (id === active ? ' active' : ''), 'data-tab': id });
      tab.appendChild(el('span', { text: t.label, onclick: () => activate(id) }));
      if (t.closable) {
        tab.appendChild(el('span', { class: 'x', text: '⊗', onclick: (e) => { e.stopPropagation(); closeTab(id); } }));
      }
      tab.addEventListener('click', () => activate(id));
      bar.appendChild(tab);
    }
  }

  function activate(id) {
    if (!tabs.has(id)) return;
    active = id;
    renderTabbar();
    mount(tabs.get(id).render);
  }

  function openTab(id, label, renderFn, closable) {
    tabs.set(id, { label, render: renderFn, closable: !!closable });
    activate(id);
  }

  function closeTab(id) {
    if (!tabs.has(id)) return;
    const wasActive = id === active;
    tabs.delete(id);
    if (wasActive) {
      active = tabs.size ? [...tabs.keys()][tabs.size - 1] : null;
    }
    renderTabbar();
    if (active) mount(tabs.get(active).render);
  }

  // Dispatcher: devolve a função de render do módulo da view.
  function renderFor(view, params) {
    switch (view) {
      case 'portal': return (root) => Portal.render(root);
      case 'kb': return (root) => KB.render(root);
      case 'novo': return (root) => NovoChamado.render(root);
      case 'lista': return (root) => Lista.render(root);
      case 'pricing': return (root) => Pricing.render(root, params || {});
      case 'gmail': return (root) => Gmail.render(root);
      case 'consultaSap': return (root) => ConsultaSap.render(root);
      case 'despesasFaturar': return (root) => DespesasFaturar.render(root);
      case 'dashPeps': return (root) => Dashboards.renderPeps(root);
      case 'dashClientes': return (root) => Dashboards.renderClientes(root);
      case 'wip': return (root) => Wip.render(root);
      case 'salesforce': return (root) => Salesforce.render(root);
      case 'teams': return (root) => Teams.render(root, params || {});
      default: return (root) => Portal.render(root);
    }
  }

  // Navegação a partir do menu / links internos.
  function navigate(view, params) {
    params = params || {};
    if (view === 'demanda') { Demanda.open(); return; }
    if (view === 'portal') { activate('portal'); return; }
    if (view === 'kb') { openTab('kb', 'Base de Conhecimento', renderFor('kb'), true); return; }
    if (view === 'lista') { openTab('lista', 'Lista de Chamados', renderFor('lista'), true); return; }
    if (view === 'gmail') { openTab('gmail', 'Status Gmail', renderFor('gmail'), true); return; }
    if (view === 'novo') { openTab('novo', 'Novo Chamado', renderFor('novo'), true); return; }
    if (view === 'consultaSap') { openTab('consultaSap', 'Consulta SAP (PEPs)', renderFor('consultaSap'), true); return; }
    if (view === 'despesasFaturar') { openTab('despesasFaturar', 'Despesas a Faturar', renderFor('despesasFaturar'), true); return; }
    if (view === 'dashPeps') { openTab('dashPeps', 'CAD-FIN-CADASTRODEPEPS', renderFor('dashPeps'), true); return; }
    if (view === 'dashClientes') { openTab('dashClientes', 'CAD-FIN-CADASTRODECLIENTES', renderFor('dashClientes'), true); return; }
    if (view === 'wip') { openTab('wip', 'Controle de WIP & Aging', renderFor('wip'), true); return; }
    if (view === 'salesforce') { openTab('salesforce', 'Salesforce (Approvals)', renderFor('salesforce'), true); return; }
    if (view === 'teams') { openTab('teams', 'Microsoft Teams', (root) => Teams.render(root, params), true); return; }
    if (view === 'pricing') {
      const key = params.protocolo ? 'pricing:' + params.protocolo : 'pricing';
      openTab(key, 'Pricing Tool', (root) => Pricing.render(root, params), true);
      return;
    }
    // fallback
    openTab(view, view, renderFor(view, params), true);
  }

  // Abre a aba de um chamado específico (usado pela Lista).
  function openChamadoTab(protocolo, renderFn) {
    openTab('chamado:' + protocolo, 'Chamado ' + protocolo, renderFn, true);
  }

  function wireMenu() {
    document.querySelectorAll('#menubar [data-nav]').forEach(a => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        navigate(a.getAttribute('data-nav'));
      });
    });
  }

  window.App = { navigate, openTab, closeTab, activate, openChamadoTab, render: renderFor };

  let started = false;
  function init() {
    if (started) return;
    started = true;
    wireMenu();
    // aba permanente Portal Corporativo
    tabs.set('portal', { label: 'Portal Corporativo', render: renderFor('portal'), closable: false });
    active = 'portal';
    renderTabbar();
    mount(tabs.get('portal').render);
  }

  document.addEventListener('DOMContentLoaded', init);
  if (document.readyState !== 'loading') init();
})();
