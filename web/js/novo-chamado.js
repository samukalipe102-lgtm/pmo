// Novo Chamado: 4 painéis colapsáveis + abertura do modal específico.
(function () {
  const { el, toast } = UI;

  function panel(title, bodyChildren, collapsed) {
    const body = el('div', { class: 'panel-body' }, bodyChildren);
    const arrow = el('span', { class: 'arrow', text: collapsed ? '▸' : '▾' });
    const head = el('div', { class: 'panel-head' }, [el('span', { text: title }), arrow]);
    const p = el('div', { class: 'panel' + (collapsed ? ' collapsed' : '') }, [head, body]);
    head.addEventListener('click', () => {
      p.classList.toggle('collapsed');
      arrow.textContent = p.classList.contains('collapsed') ? '▸' : '▾';
    });
    return p;
  }

  function reqStar() { return el('span', { class: 'req', text: '*' }); }

  async function render(root) {
    root.innerHTML = '';

    const state = { serviceId: null, caminho: '' };

    // Protocolo
    let proto = '';
    try { proto = (await API.nextProtocolo()).protocolo; } catch (e) { /* ignore */ }
    root.appendChild(el('div', { class: 'proto', text: 'Chamado: ' + proto }));

    // Seletores
    let sel = { produtos: [], processosPorProduto: {}, modulosPorProcesso: {} };
    try { sel = await API.selectors(); } catch (e) { toast('Erro ao carregar seletores: ' + e.message, 'err'); }

    // ---- Painel 1: Produto/Processo/Módulo ----
    const prodSel = el('select', { style: 'min-width:200px;' });
    const procSel = el('select', { style: 'min-width:200px;' });
    const modSel = el('select', { style: 'min-width:200px;' });

    function fillSelect(s, arr) {
      s.innerHTML = '';
      s.appendChild(el('option', { value: '', text: '-- selecione --' }));
      (arr || []).forEach(o => s.appendChild(el('option', { value: o, text: o })));
    }
    fillSelect(prodSel, sel.produtos);
    fillSelect(procSel, []);
    fillSelect(modSel, []);

    prodSel.addEventListener('change', () => {
      fillSelect(procSel, sel.processosPorProduto[prodSel.value] || []);
      fillSelect(modSel, []);
    });
    procSel.addEventListener('change', () => {
      fillSelect(modSel, sel.modulosPorProcesso[prodSel.value + '||' + procSel.value] || []);
    });

    const fld = (labelTxt, control) => el('div', { class: 'field' }, [
      el('label', {}, [document.createTextNode(labelTxt + ' '), reqStar()]), control
    ]);

    const panel1 = panel('* Produto / Processo / Módulo', [
      el('div', { class: 'row' }, [fld('Produto', prodSel), fld('Processo', procSel), fld('Módulo', modSel)])
    ]);

    // ---- Painel 2: Caminho/Natureza/Severidade/Vencimento/Versão ----
    const caminhoLF = UI.lookupField({
      placeholder: 'Selecione o caminho', width: '420px',
      extraBtns: [
        { icon: '🔍', title: 'Pesquisar caminho (árvore)', onclick: () => openTree() },
        { icon: '📄', title: 'Abrir formulário do caminho', onclick: () => openServiceForm() }
      ]
    });
    // caminhoLF já inclui a borracha (eraser). Limpa também o state.
    caminhoLF.input.readOnly = true;

    function openTree() {
      Modals.openTree({ produto: prodSel.value, processo: procSel.value, modulo: modSel.value }, (serviceId, caminhoNome) => {
        state.serviceId = serviceId;
        state.caminho = caminhoNome;
        caminhoLF.input.value = caminhoNome;
        tituloInput.value = caminhoNome;
        openServiceForm();
      });
    }

    const natSel = el('select', {}, [
      el('option', { value: 'Solicitação', text: 'Solicitação' }),
      el('option', { value: 'Dúvida', text: 'Dúvida' })
    ]);
    const sevSel = el('select', {}, ['Baixa', 'Média', 'Alta', 'Crítica'].map(o => el('option', { value: o, text: o })));
    sevSel.value = 'Média';

    const vencInput = el('input', { type: 'text', disabled: 'true', style: 'width:150px;' });
    const venc = new Date(Date.now() + 10 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    vencInput.value = `${pad(venc.getDate())}/${pad(venc.getMonth() + 1)}/${venc.getFullYear()} ${pad(venc.getHours())}:${pad(venc.getMinutes())}`;

    const versaoSel = el('select', {}, ['v1.0', 'v2.0', 'v3.0'].map(o => el('option', { value: o, text: o })));

    const panel2 = panel('* Caminho / Natureza / Severidade / Vencimento / Versão', [
      el('div', { class: 'row' }, [el('div', { class: 'field' }, [
        el('label', {}, [document.createTextNode('Caminho '), reqStar()]), caminhoLF.group
      ])]),
      el('div', { class: 'row' }, [fld('Natureza', natSel), fld('Severidade', sevSel)]),
      el('div', { class: 'row' }, [
        el('div', { class: 'field' }, [el('label', { text: 'Vencimento' }), vencInput]),
        fld('Versão de Origem', versaoSel)
      ])
    ]);

    // ---- Painel 3: Título/Descrição ----
    const tituloInput = el('input', { type: 'text', style: 'width:500px;' });
    const descDiv = el('div', {
      contenteditable: 'true',
      style: 'height:150px; background:#fff; border:1px solid #A8A8A8; padding:6px; overflow:auto;'
    });

    function cmd(c, v) { descDiv.focus(); document.execCommand(c, false, v || null); }
    const tbBtn = (label, title, onclick) => el('button', { class: 'btn', title, text: label, style: 'padding:2px 6px; min-width:24px;', onclick: (e) => { e.preventDefault(); onclick(); } });
    const toolbar = el('div', { class: 'row', style: 'gap:2px; margin-bottom:4px;' }, [
      tbBtn('B', 'Negrito', () => cmd('bold')),
      tbBtn('I', 'Itálico', () => cmd('italic')),
      tbBtn('U', 'Sublinhado', () => cmd('underline')),
      tbBtn('A▲', 'Aumentar fonte', () => cmd('fontSize', '5')),
      tbBtn('A▼', 'Diminuir fonte', () => cmd('fontSize', '2')),
      (function () { const i = el('input', { type: 'color', title: 'Cor do texto', style: 'width:24px; height:22px; padding:0;' }); i.addEventListener('input', () => cmd('foreColor', i.value)); return i; })(),
      (function () { const i = el('input', { type: 'color', title: 'Realce', value: '#ffff00', style: 'width:24px; height:22px; padding:0;' }); i.addEventListener('input', () => cmd('hiliteColor', i.value)); return i; })(),
      tbBtn('⯇', 'Alinhar à esquerda', () => cmd('justifyLeft')),
      tbBtn('≡', 'Centralizar', () => cmd('justifyCenter')),
      tbBtn('⯈', 'Alinhar à direita', () => cmd('justifyRight')),
      tbBtn('• ', 'Lista', () => cmd('insertUnorderedList')),
      tbBtn('1.', 'Lista numerada', () => cmd('insertOrderedList')),
      tbBtn('🔗', 'Link', () => { const u = prompt('URL do link:'); if (u) cmd('createLink', u); }),
      tbBtn('🅴', 'Inserir tabela (Excel)', () => cmd('insertHTML', '<table border="1"><tr><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></table>'))
    ]);

    const panel3 = panel('* Título / Descrição', [
      el('div', { class: 'row' }, [el('div', { class: 'field' }, [
        el('label', {}, [document.createTextNode('Título '), reqStar()]), tituloInput
      ])]),
      el('div', { style: 'margin-bottom:4px;' }, [el('label', { text: 'Descrição' })]),
      toolbar,
      descDiv,
      el('div', { style: 'font-size:10px; color:#777; margin-top:4px;', text: 'Para facilitar os trabalhos posteriores, registre um Chamado para cada solicitação.' })
    ]);

    // ---- Painel 4: Anexos (colapsado) + botões ----
    const panel4 = panel('Anexos', [
      el('div', { style: 'color:#666;', text: 'Nenhum anexo adicionado.' })
    ], true);

    // ---- Submeter: abre/solicita o modal do serviço ----
    function buildExtra() {
      return {
        natureza: natSel.value,
        severidade: sevSel.value,
        versaoOrigem: versaoSel.value,
        titulo: tituloInput.value || state.caminho,
        descricao: descDiv.innerHTML
      };
    }

    function openServiceForm() {
      if (!state.serviceId) { toast('Selecione um Caminho primeiro (🔍).', 'err'); return; }
      Modals.openService(state.serviceId, {
        protocolo: proto,
        onConfirm: async (formData) => {
          const extra = buildExtra();
          const res = await API.criarChamado({
            servicoId: state.serviceId,
            natureza: extra.natureza,
            severidade: extra.severidade,
            versaoOrigem: extra.versaoOrigem,
            titulo: extra.titulo,
            descricao: extra.descricao,
            formData,
            solicitanteEmail: '',
            solicitanteNome: '',
            gmailThreadId: '',
            gmailSubject: ''
          });
          toast('Chamado aberto! Protocolo ' + res.protocolo, 'ok');
          UI.confirmModal('Chamado criado', 'Protocolo ' + res.protocolo + ' aberto com sucesso. Deseja abrir o chamado?', () => {
            if (window.Lista && Lista.openChamado) Lista.openChamado(res.protocolo);
          });
        }
      });
    }

    const confirmar = el('button', { class: 'btn-flat ok', text: '✔ Confirmar', onclick: openServiceForm });
    const cancelar = el('button', { class: 'btn-flat cancel', text: '✖ Cancelar', onclick: () => App.navigate('portal') });
    const footRow = el('div', { class: 'btn-row' }, [confirmar, cancelar]);

    root.appendChild(panel1);
    root.appendChild(panel2);
    root.appendChild(panel3);
    root.appendChild(panel4);
    root.appendChild(footRow);
  }

  window.NovoChamado = { render };
})();
