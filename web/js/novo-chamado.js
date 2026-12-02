// Novo Chamado: 4 painéis colapsáveis + abertura do modal específico.
(function () {
  const { el, toast } = UI;

  // Ícone clássico de "mini-formulário" (14x14) azul/branco, antes do título da seção.
  function secIcon() {
    return el('span', { class: 'sec-ico', html:
      '<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">'
      + '<rect x="1" y="1" width="12" height="12" rx="1" fill="#fff" stroke="#2f6fb0" stroke-width="1"/>'
      + '<rect x="1" y="1" width="12" height="3" fill="#2f6fb0"/>'
      + '<line x1="3" y1="6.5" x2="11" y2="6.5" stroke="#8fb3d6" stroke-width="1"/>'
      + '<line x1="3" y1="9" x2="11" y2="9" stroke="#8fb3d6" stroke-width="1"/>'
      + '<line x1="3" y1="11" x2="8" y2="11" stroke="#8fb3d6" stroke-width="1"/></svg>' });
  }

  // title: {req:true, html:'Produto/Processo/Módulo'} — monta "[🗔] * título" com ícone + asterisco.
  // extraBtns: botões quadrados à direita (além do [▲] de colapsar), ex.: ['□'].
  function panel(title, bodyChildren, collapsed, extraBtns) {
    const body = el('div', { class: 'panel-body' }, bodyChildren);
    const req = (typeof title === 'object' && title.req);
    const titleHtml = (typeof title === 'object') ? title.html : title;
    const titleSpan = el('span', { class: 'sec-title' }, [
      secIcon(),
      req ? el('span', { class: 'req', text: '*' }) : null,
      el('span', { class: 'sec-name', text: titleHtml })
    ]);
    const collapseBtn = el('span', { class: 'sec-btn', text: '▲', title: 'Recolher/Expandir' });
    const rightBtns = el('div', { class: 'sec-btns' }, [collapseBtn].concat(
      (extraBtns || []).map(t => el('span', { class: 'sec-btn', text: t }))
    ));
    const head = el('div', { class: 'panel-head' }, [titleSpan, rightBtns]);
    const p = el('div', { class: 'panel' + (collapsed ? ' collapsed' : '') }, [head, body]);
    const toggle = () => { p.classList.toggle('collapsed'); collapseBtn.textContent = p.classList.contains('collapsed') ? '▼' : '▲'; };
    head.addEventListener('click', (e) => { if (e.target.closest('.sec-btns') && !e.target.classList.contains('sec-btn')) return; toggle(); });
    collapseBtn.textContent = collapsed ? '▼' : '▲';
    return p;
  }

  function reqStar() { return el('span', { class: 'req', text: '*' }); }

  async function render(host) {
    // A tela vive num contêiner PRÓPRIO dentro de #content: as regras "#content .novo-chamado ..."
    // (Georgia) só casam com um descendente — antes a classe ia no próprio #content e não casava.
    host.innerHTML = '';
    host.classList.remove('novo-chamado');
    const root = el('div', { class: 'novo-chamado' });
    host.appendChild(root);

    const state = { serviceId: null, caminho: '' };

    // Protocolo
    let proto = '';
    try { proto = (await API.nextProtocolo()).protocolo; } catch (e) { /* ignore */ }
    root.appendChild(el('div', { class: 'proto', text: 'Chamado: ' + proto }));

    // Seletores
    let sel = { produtos: [], processosPorProduto: {}, modulosPorProcesso: {} };
    try { sel = await API.selectors(); } catch (e) { toast('Erro ao carregar seletores: ' + e.message, 'err'); }

    // ---- Painel 1: Produto/Processo/Módulo ----
    const prodSel = el('select', { class: 'ff' });
    const procSel = el('select', { class: 'ff' });
    const modSel = el('select', { class: 'ff' });

    // Placeholders EXATOS do portal real por campo.
    function fillSelect(s, arr, placeholder) {
      s.innerHTML = '';
      s.appendChild(el('option', { value: '', text: placeholder || 'Selecione uma Opção' }));
      (arr || []).forEach(o => s.appendChild(el('option', { value: o, text: o })));
    }
    // Lista OFICIAL de Produtos do portal (inclui produtos sem processo cadastrado aqui).
    const PRODUTOS_OFICIAIS = ['Advisory Risk & Quality', 'ARMS', 'BS Finanças', 'BS Risk Management', 'CF&R Apoio a Auditoria', 'Facilities', 'Joblist', 'Jurídico', 'Recursos Humanos', 'Resource Management', 'Treasury Risk'];
    const produtosMerge = [...new Set(PRODUTOS_OFICIAIS.concat(sel.produtos || []))];
    fillSelect(prodSel, produtosMerge, 'Selecione um Produto');
    fillSelect(procSel, [], 'Selecione um Processo');
    fillSelect(modSel, [], 'Selecione um Módulo');

    prodSel.addEventListener('change', () => {
      fillSelect(procSel, sel.processosPorProduto[prodSel.value] || [], 'Selecione um Processo');
      fillSelect(modSel, [], 'Selecione um Módulo');
    });
    procSel.addEventListener('change', () => {
      fillSelect(modSel, sel.modulosPorProcesso[prodSel.value + '||' + procSel.value] || [], 'Selecione um Módulo');
    });

    // Label à direita + controle + asterisco APÓS o campo (não entre label e campo).
    const fld = (labelTxt, control) => el('div', { class: 'field' }, [
      el('label', { text: labelTxt + ':' }), control, el('span', { class: 'req req-after', text: '*' })
    ]);

    const panel1 = panel({ req: true, html: 'Produto/Processo/Módulo' }, [
      el('div', { class: 'row row-full' }, [fld('Produto', prodSel), fld('Processo', procSel), fld('Módulo', modSel)])
    ]);

    // ---- Painel 2: Caminho/Natureza/Severidade/Vencimento/Versão ----
    // Campo "Caminho" com o PAR CLÁSSICO do portal: [✖] limpar + [🔍] abrir a árvore "Caminhos".
    const caminhoInput = el('input', { type: 'text', class: 'caminho-input', placeholder: 'Selecione um Caminho', readonly: 'true' });
    const caminhoGroup = el('div', { class: 'input-group caminho-group' }, [
      caminhoInput,
      el('div', { class: 'ibtn clear-x', title: 'Limpar o caminho', text: '✖', onclick: () => { caminhoInput.value = ''; state.serviceId = null; state.caminho = ''; state.lastFormData = null; if (typeof resetFluxoCaminho === 'function') resetFluxoCaminho(); } }),
      el('div', { class: 'ibtn find-search', title: 'Pesquisar caminho (árvore Caminhos)', text: '🔍', onclick: () => openTree() })
    ]);
    const caminhoLF = { group: caminhoGroup, input: caminhoInput };

    function openTree() {
      Modals.openTree({ produto: prodSel.value, processo: procSel.value, modulo: modSel.value }, (serviceId, caminhoNome) => {
        confirmarCaminho(serviceId, caminhoNome);
      });
    }

    // Apenas NATUREZA (Severidade/Vencimento/Versão foram REMOVIDOS da tela). Começa desabilitada
    // (cinza) até o Caminho ser selecionado. Largura 45% da tela.
    const natSel = el('select', { class: 'nat-sel', disabled: 'true' }, [
      el('option', { value: '', text: 'Selecione uma Natureza' })
    ]);
    const natField = fld('Natureza', natSel);

    // Caminho confirmado: preenche Caminho/Título e HABILITA a Natureza (NÃO abre o modal ainda).
    function confirmarCaminho(serviceId, caminhoNome) {
      state.serviceId = serviceId;
      state.caminho = caminhoNome;
      state.lastFormData = null;
      caminhoLF.input.value = caminhoNome;
      tituloInput.value = caminhoNome;
      natSel.innerHTML = '';
      natSel.appendChild(el('option', { value: '', text: 'Selecione uma Natureza' }));
      natSel.appendChild(el('option', { value: 'Dúvida', text: 'Dúvida' }));
      natSel.appendChild(el('option', { value: 'Solicitação', text: 'Solicitação' }));
      natSel.disabled = false;
      natSel.value = '';
      // Resolve o título real do formulário (modal) p/ a seção Formulários (exibida só após a Natureza).
      API.service(serviceId).then(s => { state.modalTitulo = s.modalTitulo || caminhoNome; }).catch(() => { state.modalTitulo = caminhoNome; });
    }

    // Volta ao estado inicial (ao limpar o Caminho): Natureza desabilitada + Formulários oculto.
    function resetFluxoCaminho() {
      natSel.innerHTML = '';
      natSel.appendChild(el('option', { value: '', text: 'Selecione uma Natureza' }));
      natSel.disabled = true;
      tituloInput.value = '';
      state.modalTitulo = null;
      panel5.style.display = 'none';   // esconde a seção Formulários
    }

    // Ao escolher a Natureza: overlay "Carregando..." 0.8s, revela a seção Formulários e abre o modal.
    natSel.addEventListener('change', () => {
      if (!natSel.value || !state.serviceId) return;
      panel5.style.display = '';                       // Formulários só aparece após Caminho + Natureza
      setFormularioNome(state.modalTitulo || state.caminho);
      UI.loadingBox('Carregando...', 800).then(() => openServiceForm());
    });

    // Linha 1: Caminho (100% com par [✖ | 🔍]); Linha 2: apenas Natureza (45% da tela).
    const panel2 = panel({ req: true, html: 'Caminho/Natureza/Severidade/Vencimento/Versão' }, [
      el('div', { class: 'row' }, [el('div', { class: 'field field-full' }, [
        el('label', { text: 'Caminho:' }), caminhoLF.group, el('span', { class: 'req req-after', text: '*' })
      ])]),
      el('div', { class: 'row' }, [natField])
    ]);

    // ---- Painel 3: Título/Descrição ----
    const tituloInput = el('input', { type: 'text', class: 'ff' });
    const descDiv = el('div', { class: 'desc-editor', contenteditable: 'true' });

    // ===== Barra de edição clássica do editor legado =====
    // Guarda a seleção do editor para os botões (o clique na barra tira o foco do texto).
    let selSalva = null;
    const salvarSel = () => { const s = window.getSelection(); if (s && s.rangeCount && descDiv.contains(s.anchorNode)) selSalva = s.getRangeAt(0).cloneRange(); };
    descDiv.addEventListener('keyup', salvarSel); descDiv.addEventListener('mouseup', salvarSel); descDiv.addEventListener('blur', salvarSel);
    function cmd(c, v) {
      descDiv.focus();
      if (selSalva) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(selSalva); }
      document.execCommand(c, false, v == null ? null : v);
      salvarSel();
    }
    const SVG = (w, body) => '<svg viewBox="0 0 16 16" width="' + w + '" height="16" aria-hidden="true">' + body + '</svg>';
    const ICO = {
      bold: SVG(16, '<text x="3.5" y="12.5" font-family="Georgia,serif" font-weight="bold" font-size="12" fill="#222">B</text>'),
      italic: SVG(16, '<text x="5" y="12.5" font-family="Georgia,serif" font-style="italic" font-weight="bold" font-size="12" fill="#222">I</text>'),
      underline: SVG(16, '<text x="3.5" y="11.5" font-family="Georgia,serif" font-weight="bold" font-size="11" fill="#222">U</text><line x1="3" y1="13.8" x2="12.5" y2="13.8" stroke="#222" stroke-width="1.2"/>'),
      sup: SVG(16, '<text x="1.5" y="13" font-family="Georgia,serif" font-weight="bold" font-size="11" fill="#222">A</text><text x="10" y="7" font-family="Arial" font-weight="bold" font-size="7" fill="#222">2</text>'),
      sub: SVG(16, '<text x="1.5" y="11" font-family="Georgia,serif" font-weight="bold" font-size="11" fill="#222">A</text><text x="10" y="15" font-family="Arial" font-weight="bold" font-size="7" fill="#222">2</text>'),
      fore: SVG(16, '<text x="3.5" y="11" font-family="Georgia,serif" font-weight="bold" font-size="11" fill="#222">A</text><rect x="2" y="12.5" width="12" height="3" fill="#E00000"/>'),
      hilite: SVG(16, '<text x="0.5" y="10" font-family="Arial" font-weight="bold" font-size="8" fill="#222">ab</text><path d="M10 11 L14.5 3 L15.5 4 L11 11.5 Z" fill="#6A6A6A"/><rect x="1" y="12.5" width="14" height="3" fill="#FFF200" stroke="#C8B400" stroke-width="0.4"/>'),
      left: SVG(16, '<g fill="#333"><rect x="2" y="3" width="12" height="1.4"/><rect x="2" y="6" width="8" height="1.4"/><rect x="2" y="9" width="12" height="1.4"/><rect x="2" y="12" width="8" height="1.4"/></g>'),
      center: SVG(16, '<g fill="#333"><rect x="2" y="3" width="12" height="1.4"/><rect x="4" y="6" width="8" height="1.4"/><rect x="2" y="9" width="12" height="1.4"/><rect x="4" y="12" width="8" height="1.4"/></g>'),
      right: SVG(16, '<g fill="#333"><rect x="2" y="3" width="12" height="1.4"/><rect x="6" y="6" width="8" height="1.4"/><rect x="2" y="9" width="12" height="1.4"/><rect x="6" y="12" width="8" height="1.4"/></g>'),
      justify: SVG(16, '<g fill="#333"><rect x="2" y="3" width="12" height="1.4"/><rect x="2" y="6" width="12" height="1.4"/><rect x="2" y="9" width="12" height="1.4"/><rect x="2" y="12" width="12" height="1.4"/></g>'),
      link: SVG(16, '<circle cx="8" cy="8" r="6.3" fill="#5B9BD5" stroke="#2E6DA4" stroke-width="0.8"/><path d="M4 5.5 C5.5 4.5 6.5 6.5 8 6 C9 5.7 8.5 3.5 10.5 4.2 C11.5 4.6 12 6 13 6.3 M5 10 C6.5 9 7.5 11.5 9 11 C10.5 10.5 10 12.8 11.5 12.5" fill="none" stroke="#8BC34A" stroke-width="1.6"/><circle cx="8" cy="8" r="6.3" fill="none" stroke="#2E6DA4" stroke-width="0.8"/>'),
      ol: SVG(16, '<g fill="#333" font-family="Arial" font-size="4.8" font-weight="bold"><text x="0.8" y="5.2">1</text><text x="0.8" y="10">2</text><text x="0.8" y="14.8">3</text></g><g fill="#333"><rect x="5" y="3" width="10" height="1.4"/><rect x="5" y="7.8" width="10" height="1.4"/><rect x="5" y="12.6" width="10" height="1.4"/></g>'),
      ul: SVG(16, '<g fill="#333"><circle cx="2.5" cy="3.7" r="1.3"/><circle cx="2.5" cy="8.5" r="1.3"/><circle cx="2.5" cy="13.3" r="1.3"/><rect x="5" y="3" width="10" height="1.4"/><rect x="5" y="7.8" width="10" height="1.4"/><rect x="5" y="12.6" width="10" height="1.4"/></g>'),
      paste: SVG(16, '<rect x="2" y="2.5" width="9" height="12" fill="#C89B5A" stroke="#8A6429" stroke-width="0.8"/><rect x="4.5" y="1.3" width="4" height="2.4" fill="#BDBDBD" stroke="#777" stroke-width="0.6"/><rect x="6.5" y="6" width="8" height="9" fill="#FFFFFF" stroke="#7A7A7A" stroke-width="0.8"/><g fill="#9A9A9A"><rect x="8" y="8" width="5" height="0.9"/><rect x="8" y="10" width="5" height="0.9"/><rect x="8" y="12" width="3.5" height="0.9"/></g>'),
      excel: SVG(16, '<rect x="5" y="1.5" width="10" height="13" fill="#FFFFFF" stroke="#1D6F42" stroke-width="0.9"/><g fill="#9FCEB3"><rect x="9" y="4" width="4.5" height="1.3"/><rect x="9" y="7" width="4.5" height="1.3"/><rect x="9" y="10" width="4.5" height="1.3"/></g><rect x="1" y="3.5" width="8.5" height="9" fill="#1D6F42"/><path d="M3 5.5 L7.5 10.5 M7.5 5.5 L3 10.5" stroke="#FFFFFF" stroke-width="1.5"/>')
    };
    const tbBtn = (ico, title, fn) => el('span', { class: 'tb-ico', title, html: ICO[ico], onmousedown: (e) => e.preventDefault(), onclick: (e) => { e.preventDefault(); fn(); } });
    const sep = () => el('span', { class: 'tb-sep' });

    // Fonte: select clássico [GEORGIA ▾]
    const fonteSel = el('select', { class: 'tb-font', title: 'Fonte' }, ['Georgia', 'Arial', 'Tahoma', 'Times New Roman', 'Verdana', 'Courier New'].map(f => el('option', { value: f, text: f.toUpperCase() })));
    fonteSel.value = 'Georgia';
    fonteSel.addEventListener('change', () => cmd('fontName', fonteSel.value));

    // Cores: botão principal aplica a última cor; a setinha ▾ abre a paleta clássica.
    const PALETA = ['#000000', '#7F7F7F', '#880015', '#ED1C24', '#FF7F27', '#FFF200', '#22B14C', '#00A2E8', '#3F48CC', '#A349A4',
      '#FFFFFF', '#C3C3C3', '#B97A57', '#FFAEC9', '#FFC90E', '#EFE4B0', '#B5E61D', '#99D9EA', '#7092BE', '#C8BFE7'];
    function botaoCor(ico, title, comando, corInicial) {
      let cor = corInicial;
      const barra = () => wrap.querySelector('rect:last-of-type');
      const aplicar = () => cmd(comando, cor);
      const main = el('span', { class: 'tb-ico tb-color-main', title, html: ICO[ico], onmousedown: (e) => e.preventDefault(), onclick: (e) => { e.preventDefault(); aplicar(); } });
      const pal = el('div', { class: 'tb-palette' }, PALETA.map(c => el('span', { class: 'tb-swatch', style: 'background:' + c, title: c, onmousedown: (e) => e.preventDefault(),
        onclick: (e) => { e.preventDefault(); e.stopPropagation(); cor = c; const r = barra(); if (r) r.setAttribute('fill', c); pal.classList.remove('open'); aplicar(); } })));
      const seta = el('span', { class: 'tb-ico tb-arrow', title: title + ' (escolher cor)', text: '▾', onmousedown: (e) => e.preventDefault(),
        onclick: (e) => { e.preventDefault(); e.stopPropagation(); document.querySelectorAll('.tb-palette.open').forEach(x => { if (x !== pal) x.classList.remove('open'); }); pal.classList.toggle('open'); } });
      const wrap = el('span', { class: 'tb-colorgrp' }, [main, seta, pal]);
      return wrap;
    }
    document.addEventListener('click', () => document.querySelectorAll('.tb-palette.open').forEach(x => x.classList.remove('open')));

    // Colar texto simples e Colar do Excel (TSV -> tabela).
    const escHtml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    async function lerClipboard() {
      try { if (navigator.clipboard && navigator.clipboard.readText) return await navigator.clipboard.readText(); } catch (_) {}
      return prompt('Cole aqui o conteúdo (Ctrl+V) e confirme:') || '';
    }
    async function colar() { const t = await lerClipboard(); if (t) cmd('insertText', t); }
    async function colarExcel() {
      const t = await lerClipboard();
      if (!t) return;
      const linhas = t.replace(/\r/g, '').split('\n').filter((l, i, arr) => l !== '' || i < arr.length - 1);
      const html = '<table class="desc-xls" border="1" cellspacing="0" cellpadding="3">' +
        linhas.map(l => '<tr>' + l.split('\t').map(c => '<td>' + (escHtml(c) || '&nbsp;') + '</td>').join('') + '</tr>').join('') + '</table><p></p>';
      cmd('insertHTML', html);
    }

    const toolbar = el('div', { class: 'desc-toolbar' }, [
      fonteSel, sep(),
      tbBtn('bold', 'Negrito', () => cmd('bold')),
      tbBtn('italic', 'Itálico', () => cmd('italic')),
      tbBtn('underline', 'Sublinhado', () => cmd('underline')), sep(),
      tbBtn('sup', 'Sobrescrito', () => cmd('superscript')),
      tbBtn('sub', 'Subscrito', () => cmd('subscript')), sep(),
      botaoCor('fore', 'Cor da fonte', 'foreColor', '#E00000'),
      botaoCor('hilite', 'Realce (marca-texto)', 'hiliteColor', '#FFF200'), sep(),
      tbBtn('left', 'Alinhar à esquerda', () => cmd('justifyLeft')),
      tbBtn('center', 'Centralizar', () => cmd('justifyCenter')),
      tbBtn('right', 'Alinhar à direita', () => cmd('justifyRight')),
      tbBtn('justify', 'Justificar', () => cmd('justifyFull')), sep(),
      tbBtn('link', 'Inserir/Editar Link', () => { const u = prompt('Endereço do link (URL):', 'https://'); if (u && u !== 'https://') cmd('createLink', u); }), sep(),
      tbBtn('ol', 'Lista numerada', () => cmd('insertOrderedList')),
      tbBtn('ul', 'Lista com marcadores', () => cmd('insertUnorderedList')), sep(),
      tbBtn('paste', 'Colar', colar),
      tbBtn('excel', 'Colar do Excel', colarExcel)
    ]);

    const panel3 = panel({ req: true, html: 'Título/Descrição' }, [
      el('div', { class: 'row' }, [el('div', { class: 'field field-full' }, [
        el('label', { text: 'Título:' }), tituloInput, el('span', { class: 'req req-after', text: '*' })
      ])]),
      el('div', { style: 'margin-bottom:4px;' }, [el('label', { text: 'Descrição:' })]),
      toolbar,
      descDiv,
      el('div', { class: 'desc-hint', text: 'Para facilitar os trabalhos posteriores, registre um Chamado para cada solicitação.' })
    ], false, ['□']);

    // ---- Painel 4: Anexos (ABERTO por padrão) + upload + lista sincronizada com o modal ----
    const anexos = []; // { nome, tamanho, origem }
    const anexosLista = el('div', { style: 'margin-top:6px;' });

    function fmtTam(b) {
      if (!b && b !== 0) return '';
      if (b < 1024) return b + ' B';
      if (b < 1048576) return (b / 1024).toFixed(0) + ' KB';
      return (b / 1048576).toFixed(1) + ' MB';
    }
    function renderAnexos() {
      anexosLista.innerHTML = '';
      if (!anexos.length) { anexosLista.appendChild(el('div', { style: 'color:#666;', text: 'Nenhum anexo adicionado.' })); return; }
      anexos.forEach((a, i) => {
        const row = el('div', { class: 'row', style: 'gap:8px; margin-bottom:2px; align-items:center;' }, [
          el('span', { text: '📄' }),
          el('span', { style: 'min-width:260px;', text: a.nome }),
          el('span', { style: 'color:#777; min-width:60px;', text: fmtTam(a.tamanho) }),
          el('span', { style: 'color:#1a3d6e; cursor:pointer;', text: 'visualizar', onclick: () => toast('Pré-visualização disponível após abrir o chamado.', 'ok') }),
          el('span', { style: 'color:#b00; cursor:pointer; font-weight:bold;', title: 'Remover', text: '✖', onclick: () => { anexos.splice(i, 1); renderAnexos(); } })
        ]);
        anexosLista.appendChild(row);
      });
    }
    const uploadInput = el('input', { type: 'file', multiple: 'true', accept: '.pdf,.xlsx,.docx,.png,.jpg,.jpeg', style: 'display:none;' });
    uploadInput.addEventListener('change', () => {
      [...uploadInput.files].forEach(f => anexos.push({ nome: f.name, tamanho: f.size, origem: 'upload' }));
      renderAnexos();
    });
    const uploadBtn = el('button', { class: 'btn', text: '+ Adicionar Anexo / Escolher Arquivo', onclick: (e) => { e.preventDefault(); uploadInput.click(); } });
    renderAnexos();
    // Anexos COLAPSADO por padrão (como no portal real).
    const panel4 = panel('Anexos', [uploadBtn, uploadInput, anexosLista], true);

    // ---- Painel 5: Formulários (Responder Formulários) ----
    const formNomeCell = el('td');
    const formRespCell = el('td', { style: 'text-align:center;' });
    const formNomeLink = el('a', { href: '#', class: 'form-link', text: '—', onclick: (e) => { e.preventDefault(); if (state.serviceId) openServiceForm(); } });
    formNomeCell.appendChild(formNomeLink);
    const formTable = el('table', { class: 'grid form-grid' }, [
      el('thead', {}, [el('tr', {}, [el('th', { text: 'Nome do Formulário' }), el('th', { style: 'width:90px; text-align:center;', text: 'Respondido' })])]),
      el('tbody', {}, [el('tr', {}, [formNomeCell, formRespCell])])
    ]);
    const panel5 = panel('Formulários', [
      el('div', { style: 'font-weight:bold; color:#333; margin-bottom:6px;', text: 'Responder Formulários' }),
      formTable
    ], false);
    panel5.style.display = 'none';   // só aparece após selecionar Caminho + Natureza

    // Nome do formulário do caminho atual (link azul) + ícone 🚫/✔️ na coluna Respondido.
    function setFormularioNome(caminhoNome) {
      if (!caminhoNome) { formNomeLink.textContent = '—'; formNomeLink.classList.remove('active'); setFormularioRespondido(false); return; }
      // Título do modal BS FIN do serviço (quando houver), senão o nome do caminho.
      const titulo = (state.modalTitulo || caminhoNome);
      formNomeLink.textContent = titulo;
      formNomeLink.classList.add('active');
      setFormularioRespondido(false);
    }
    function setFormularioRespondido(ok) {
      formRespCell.innerHTML = '';
      formRespCell.appendChild(ok
        ? el('span', { class: 'form-ok', title: 'Formulário respondido', html: UI.icoCheck() })
        : el('span', { class: 'form-no', title: 'Formulário ainda não respondido', text: '🚫' }));
    }
    setFormularioRespondido(false);

    // Recebe os anexos vindos do formulário modal e lista aqui.
    function syncAnexosDoModal(lista) {
      (lista || []).forEach(a => { if (!anexos.some(x => x.nome === a.nome)) anexos.push({ nome: a.nome, tamanho: a.tamanho, origem: 'modal' }); });
      renderAnexos();
    }

    // Preenche a Descrição com o resumo estruturado do modal.
    function preencherDescricao(caminhoNome, resumo) {
      const linhas = (resumo || []).map(r => `<li><b>${r.label}:</b> ${escapeHtml(r.valor)}</li>`).join('');
      descDiv.innerHTML =
        `<p>Prezados, segue solicitação de <b>${escapeHtml(caminhoNome)}</b> conforme dados registrados no formulário:</p>` +
        `<ul>${linhas}</ul>` +
        `<p>Documentação obrigatória e evidências anexadas ao chamado. Atenciosamente, PMO.</p>`;
    }
    function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

    // ---- Submeter: abre/solicita o modal do serviço ----
    function buildExtra() {
      return {
        natureza: natSel.value,
        // Severidade/Versão foram removidos da tela: o sistema usa padrões no backend.
        severidade: 'Média',
        versaoOrigem: 'v1.0',
        titulo: tituloInput.value || state.caminho,
        descricao: descDiv.innerHTML
      };
    }

    function openServiceForm() {
      if (!state.serviceId) { toast('Selecione um Caminho primeiro (🔍).', 'err'); return; }
      Modals.openService(state.serviceId, {
        protocolo: proto,
        // 1ª etapa: o modal confirma -> preenche Descrição + sincroniza anexos (NÃO cria ainda).
        onConfirm: async (formData, meta) => {
          state.lastFormData = formData;
          if (meta.modalTitulo) { state.modalTitulo = meta.modalTitulo; formNomeLink.textContent = meta.modalTitulo; formNomeLink.classList.add('active'); }
          preencherDescricao(meta.caminhoNome, meta.resumo);
          syncAnexosDoModal(meta.anexos);
          setFormularioRespondido(true);   // 🚫 -> ✔️ após confirmar o modal
          panel4.classList.remove('collapsed');
          toast('Formulário respondido. Revise e clique em ✔ Confirmar para registrar o chamado.', 'ok');
        }
      });
    }

    // Criação efetiva do chamado (abertura direta, sem modal de confirmação nem toast verde).
    async function criarChamadoDireto() {
      if (!state.serviceId) { toast('Selecione um Caminho primeiro (🔍).', 'err'); return; }
      if (!natSel.value) { toast('Selecione uma Natureza.', 'err'); natSel.focus(); return; }
      if (!state.lastFormData) { openServiceForm(); return; }
      const extra = buildExtra();
      // Overlay clássico "Registrando Chamado..." enquanto grava.
      const done = UI.progressOverlay('Aguarde...', 'Registrando Chamado...');
      let res;
      try {
        res = await API.criarChamado({
          servicoId: state.serviceId,
          natureza: extra.natureza,
          severidade: extra.severidade,
          versaoOrigem: extra.versaoOrigem,
          titulo: extra.titulo,
          descricao: extra.descricao,
          formData: state.lastFormData,
          anexos: anexos.map(a => ({ nome: a.nome, tamanho: a.tamanho, origem: a.origem })),
          solicitanteEmail: '', solicitanteNome: '', gmailThreadId: '', gmailSubject: ''
        });
      } finally {
        await done();   // mantém a barra por ~1.2s e fecha
      }
      // Abre e FOCA a aba do chamado (renderiza o detalhe). Sem modal, sem toast flutuante.
      if (window.Lista && Lista.openChamado) Lista.openChamado(res.protocolo);
      else if (window.App && App.openChamadoTab) App.openChamadoTab(res.protocolo, (root) => { root.textContent = 'Chamado ' + res.protocolo; });
    }

    // Rodapé da PÁGINA (não-modal): botões PLANOS (ícone + texto, sem caixa), como a Central real.
    const confirmar = el('button', { class: 'btn-flat ok', html: UI.icoCheck() + 'Confirmar', onclick: criarChamadoDireto });
    const cancelar = el('button', { class: 'btn-flat cancel', html: UI.icoX() + 'Cancelar', onclick: () => App.navigate('portal') });
    const footRow = el('div', { class: 'btn-row page-foot' }, [confirmar, cancelar]);

    root.appendChild(panel1);
    root.appendChild(panel2);
    root.appendChild(panel3);
    root.appendChild(panel4);
    root.appendChild(panel5);
    root.appendChild(footRow);
  }

  window.NovoChamado = { render };
})();
