// Portal Corporativo: barra laranja secundária + hero com ilustração e coluna de blocos laranjas.
(function () {
  const { el, toast } = UI;

  const BLOCOS = [
    'Advisory Risk & Quality', 'ARMS', 'BS Finanças', 'BS Risk Management',
    'CF&R Apoio a Auditoria', 'Facilities', 'Joblist', 'Jurídico', 'Recursos Humanos'
  ];

  function render(root) {
    root.innerHTML = '';

    // ----- Barra laranja secundária -----
    const busca = el('input', { type: 'text', class: 'pc-busca', placeholder: 'O que deseja pesquisar?' });
    async function pesquisar() {
      const q = busca.value.trim().toLowerCase();
      if (!q) return;
      try {
        const servicos = await API.services();
        const achou = servicos.find(s => (s.nome + ' ' + s.caminhoNome + ' ' + s.produto).toLowerCase().includes(q));
        if (achou) { App.navigate('novo'); toast('Caminho encontrado: ' + achou.caminhoNome + '. Abra pela árvore 🔍.', 'ok'); }
        else toast('Nenhum caminho encontrado para "' + busca.value + '".', 'err');
      } catch (e) { toast('Erro: ' + e.message, 'err'); }
    }
    busca.addEventListener('keydown', (e) => { if (e.key === 'Enter') pesquisar(); });

    const orangeBar = el('div', { class: 'pc-orangebar' }, [
      el('div', { class: 'pc-ob-left' }, [
        el('button', { class: 'pc-ob-btn', text: 'ÚLTIMOS CAMINHOS' }),
        el('button', { class: 'pc-ob-btn', text: 'CAMINHOS FAVORITOS' })
      ]),
      el('div', { class: 'pc-ob-search' }, [
        el('span', { class: 'pc-ob-gear', title: 'Configurações', html: '<svg viewBox="0 0 16 16" width="14" height="14"><path fill="#FFFFFF" d="M8 5.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zm6.4 3.6V7.2l-1.8-.4a4.9 4.9 0 0 0-.5-1.2l1-1.6-1.1-1.1-1.6 1a4.9 4.9 0 0 0-1.2-.5L8.8 1.6H7.2l-.4 1.8a4.9 4.9 0 0 0-1.2.5l-1.6-1-1.1 1.1 1 1.6c-.2.4-.4.8-.5 1.2l-1.8.4v1.6l1.8.4c.1.4.3.8.5 1.2l-1 1.6 1.1 1.1 1.6-1c.4.2.8.4 1.2.5l.4 1.8h1.6l.4-1.8c.4-.1.8-.3 1.2-.5l1.6 1 1.1-1.1-1-1.6c.2-.4.4-.8.5-1.2z"/></svg>' }),
        busca,
        el('span', { class: 'pc-ob-lupa', title: 'Pesquisar', html: '<svg viewBox="0 0 16 16" width="15" height="15"><circle cx="6.5" cy="6.5" r="4.3" fill="none" stroke="#2E5C8A" stroke-width="1.8"/><line x1="9.6" y1="9.6" x2="14.5" y2="14.5" stroke="#2E5C8A" stroke-width="2.2"/></svg>', onclick: pesquisar })
      ]),
      el('div', { class: 'pc-ob-right' }, [
        el('button', { class: 'pc-ob-btn', text: 'NOVO CHAMADO', onclick: () => App.navigate('novo') }),
        el('button', { class: 'pc-ob-btn', text: 'MEUS CHAMADOS', onclick: () => App.navigate('lista') }),
        el('button', { class: 'pc-ob-btn', text: 'PERGUNTAS FREQUENTES', onclick: () => App.navigate('kb') })
      ])
    ]);
    root.appendChild(orangeBar);

    // ----- Área central: hero + coluna de blocos -----
    const area = el('div', { class: 'pc-area' });
    const hero = el('div', { class: 'pc-hero' }, [
      el('div', { class: 'pc-illus' }, [
        el('div', { class: 'pc-illus-big', text: '🏢' }),
        el('div', { class: 'pc-illus-t1', text: 'Central de Solicitações 0800 — PMO' }),
        el('div', { class: 'pc-illus-t2', text: 'Portal corporativo de atendimento' })
      ])
    ]);
    const blocos = el('div', { class: 'pc-blocos' });
    BLOCOS.forEach(nome => {
      blocos.appendChild(el('div', {
        class: 'pc-bloco', text: nome,
        onclick: () => { if (nome === 'BS Finanças') App.navigate('novo'); else toast(nome + ': módulo externo (fora do escopo da Central PMO).', ''); }
      }));
    });
    blocos.appendChild(el('div', { class: 'pc-pag', html: '&lt;  <b>1</b>  2  &gt;' }));
    area.appendChild(hero);
    area.appendChild(blocos);
    root.appendChild(area);
  }

  window.Portal = { render };
})();
