// Portal Corporativo: barra dourada + hero com ilustração minimalista.
(function () {
  const { el } = UI;

  function render(root) {
    root.innerHTML = '';

    const goldbar = el('div', { class: 'goldbar' }, [
      el('span', { class: 'label', text: 'Últimos Caminhos' }),
      el('span', { class: 'label', text: 'Caminhos Favoritos' }),
      el('div', { class: 'search' }, [
        el('span', { title: 'Configurações', text: '⚙', style: 'cursor:pointer;' }),
        el('input', { type: 'text', placeholder: 'O que deseja pesquisar?' }),
        el('span', { title: 'Pesquisar', text: '🔍', style: 'cursor:pointer;' })
      ]),
      el('div', { class: 'right' }, [
        el('a', { href: '#', text: 'NOVO CHAMADO', onclick: (e) => { e.preventDefault(); App.navigate('novo'); } }),
        el('a', { href: '#', text: 'MEUS CHAMADOS', onclick: (e) => { e.preventDefault(); App.navigate('lista'); } }),
        el('a', { href: '#', text: 'PERGUNTAS FREQUENTES', onclick: (e) => { e.preventDefault(); App.navigate('kb'); } })
      ])
    ]);

    const hero = el('div', { class: 'portal-hero' }, [
      el('div', { class: 'illus' }, [
        el('div', { class: 'big', text: '🏢' }),
        el('div', { html: '<strong>Central de Solicitações 0800 - PMO</strong>' }),
        el('div', { text: 'Portal corporativo de atendimento — PwC Brasil' })
      ])
    ]);

    root.appendChild(goldbar);
    root.appendChild(hero);
  }

  window.Portal = { render };
})();
