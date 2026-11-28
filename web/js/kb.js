// Base de Conhecimento: busca + leitura de artigos (HTML renderizado).
(function () {
  const { el, toast } = UI;

  async function render(root) {
    root.innerHTML = '';
    root.appendChild(el('h2', { class: 'page-title', text: 'Base de Conhecimento' }));

    const search = el('input', { type: 'text', placeholder: 'Pesquisar por palavra-chave...', style: 'width:360px;' });
    root.appendChild(el('div', { class: 'row' }, [search, el('button', { class: 'btn', text: '🔍 Pesquisar', onclick: () => load(search.value) })]));

    const layout = el('div', { style: 'display:flex; gap:10px; align-items:flex-start;' });
    const listPanel = el('div', { style: 'width:280px; border:1px solid #ccc; background:#fff; max-height:70vh; overflow:auto;' });
    const contentPanel = el('div', { style: 'flex:1; border:1px solid #ccc; background:#fff; padding:12px; max-height:70vh; overflow:auto;' });
    contentPanel.appendChild(el('div', { style: 'color:#888;', text: 'Selecione um artigo à esquerda.' }));
    layout.appendChild(listPanel);
    layout.appendChild(contentPanel);
    root.appendChild(layout);

    search.addEventListener('keydown', (e) => { if (e.key === 'Enter') load(search.value); });

    async function load(q) {
      listPanel.innerHTML = '';
      let arts = [];
      try { arts = await API.kb(q || ''); } catch (e) { toast('Erro: ' + e.message, 'err'); }
      if (!arts.length) { listPanel.appendChild(el('div', { style: 'padding:8px; color:#888;', text: '(nenhum artigo encontrado)' })); return; }
      arts.forEach(a => {
        const item = el('div', { style: 'padding:6px 8px; cursor:pointer; border-bottom:1px solid #eee; color:#1a3d6e;', text: a.titulo });
        item.addEventListener('click', async () => {
          contentPanel.innerHTML = '⏳ Carregando...';
          try {
            const full = await API.kbArtigo(a.slug);
            contentPanel.innerHTML = full.conteudo || '(sem conteúdo)';
          } catch (e) { contentPanel.innerHTML = ''; toast('Erro: ' + e.message, 'err'); }
        });
        listPanel.appendChild(item);
      });
    }
    load('');
  }

  window.KB = { render };
})();
