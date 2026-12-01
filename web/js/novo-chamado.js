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

    // Placeholders EXATOS do portal real por campo.
    function fillSelect(s, arr, placeholder) {
      s.innerHTML = '';
      s.appendChild(el('option', { value: '', text: placeholder || 'Selecione uma Opção' }));
      (arr || []).forEach(o => s.appendChild(el('option', { value: o, text: o })));
    }
    fillSelect(prodSel, sel.produtos, 'Selecione um Produto');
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

    const panel1 = panel('* Produto / Processo / Módulo', [
      el('div', { class: 'row' }, [fld('Produto', prodSel), fld('Processo', procSel), fld('Módulo', modSel)])
    ]);

    // ---- Painel 2: Caminho/Natureza/Severidade/Vencimento/Versão ----
    // Campo "Caminho" com o PAR CLÁSSICO do portal: [✖] limpar + [🔍] abrir a árvore "Caminhos".
    const caminhoInput = el('input', { type: 'text', placeholder: 'Selecione um Caminho', style: 'width:420px;', readonly: 'true' });
    const caminhoGroup = el('div', { class: 'input-group' }, [
      caminhoInput,
      el('div', { class: 'ibtn clear-x', title: 'Limpar o caminho', text: '✖', onclick: () => { caminhoInput.value = ''; state.serviceId = null; state.caminho = ''; } }),
      el('div', { class: 'ibtn find-search', title: 'Pesquisar caminho (árvore Caminhos)', text: '🔍', onclick: () => openTree() })
    ]);
    const caminhoLF = { group: caminhoGroup, input: caminhoInput };

    function openTree() {
      Modals.openTree({ produto: prodSel.value, processo: procSel.value, modulo: modSel.value }, (serviceId, caminhoNome) => {
        state.serviceId = serviceId;
        state.caminho = caminhoNome;
        caminhoLF.input.value = caminhoNome;
        tituloInput.value = caminhoNome;
        openServiceForm();
      });
    }

    // Natureza começa EM BRANCO ("Selecione uma Natureza"); Severidade/Vencimento/Versão só aparecem
    // depois que uma Natureza é escolhida (igual ao portal real).
    const natSel = el('select', {}, [
      el('option', { value: '', text: 'Selecione uma Natureza' }),
      el('option', { value: 'Solicitação', text: 'Solicitação' }),
      el('option', { value: 'Dúvida', text: 'Dúvida' })
    ]);
    const sevSel = el('select', {}, ['Baixa', 'Média', 'Alta', 'Crítica'].map(o => el('option', { value: o, text: o })));
    sevSel.value = 'Média'; // pré-selecionado em Média assim que aparece

    const vencInput = el('input', { type: 'text', disabled: 'true', style: 'width:150px;', title: 'O vencimento será calculado pelo sistema' });
    const venc = new Date(Date.now() + 10 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    vencInput.value = `${pad(venc.getDate())}/${pad(venc.getMonth() + 1)}/${venc.getFullYear()} ${pad(venc.getHours())}:${pad(venc.getMinutes())}`;

    const versaoSel = el('select', {}, ['v1.0', 'v2.0', 'v3.0'].map(o => el('option', { value: o, text: o })));

    // Wrappers condicionais: Severidade (na mesma linha, à direita de Natureza) + linha Vencimento/Versão.
    const sevField = fld('Severidade', sevSel);
    const linhaVencVersao = el('div', { class: 'row' }, [
      el('div', { class: 'field' }, [el('label', { text: 'Vencimento:' }), vencInput]),
      fld('Versão de Origem', versaoSel)
    ]);
    function aplicarNatureza() {
      const tem = !!natSel.value;
      sevField.style.display = tem ? '' : 'none';
      linhaVencVersao.style.display = tem ? '' : 'none';
      if (tem && !sevSel.value) sevSel.value = 'Média';
    }
    natSel.addEventListener('change', aplicarNatureza);

    const panel2 = panel('* Caminho / Natureza / Severidade / Vencimento / Versão', [
      el('div', { class: 'row' }, [el('div', { class: 'field' }, [
        el('label', { text: 'Caminho:' }), caminhoLF.group, el('span', { class: 'req req-after', text: '*' })
      ])]),
      el('div', { class: 'row' }, [fld('Natureza', natSel), sevField]),
      linhaVencVersao
    ]);
    aplicarNatureza(); // estado inicial: Severidade/Vencimento/Versão ocultos

    // ---- Painel 3: Título/Descrição ----
    const tituloInput = el('input', { type: 'text', style: 'width:500px;' });
    const descDiv = el('div', {
      contenteditable: 'true',
      style: 'height:150px; background:#fff; border:1px solid #A8A8A8; padding:6px; overflow:auto;'
    });

    function cmd(c, v) { descDiv.focus(); document.execCommand(c, false, v || null); }
    // Ícones limpos (sem borda de botão) sobre a barra cinza do editor.
    const tbBtn = (label, title, onclick) => el('span', { class: 'tb-ico', title, text: label, onclick: (e) => { e.preventDefault(); onclick(); } });
    // Select de fonte GEORGIA à esquerda.
    const fonteSel = el('select', { class: 'tb-font', title: 'Fonte' }, ['Georgia', 'Arial', 'Tahoma', 'Times New Roman', 'Verdana'].map(f => el('option', { value: f, text: f })));
    fonteSel.value = 'Georgia';
    fonteSel.addEventListener('change', () => cmd('fontName', fonteSel.value));
    const toolbar = el('div', { class: 'desc-toolbar' }, [
      fonteSel,
      tbBtn('B', 'Negrito', () => cmd('bold')),
      tbBtn('I', 'Itálico', () => cmd('italic')),
      tbBtn('U', 'Sublinhado', () => cmd('underline')),
      tbBtn('A▲', 'Aumentar fonte', () => cmd('fontSize', '5')),
      tbBtn('A▼', 'Diminuir fonte', () => cmd('fontSize', '2')),
      (function () { const i = el('input', { type: 'color', class: 'tb-color', title: 'Cor do texto' }); i.addEventListener('input', () => cmd('foreColor', i.value)); return i; })(),
      (function () { const i = el('input', { type: 'color', class: 'tb-color', title: 'Realce', value: '#ffff00' }); i.addEventListener('input', () => cmd('hiliteColor', i.value)); return i; })(),
      tbBtn('⯇', 'Alinhar à esquerda', () => cmd('justifyLeft')),
      tbBtn('≡', 'Centralizar', () => cmd('justifyCenter')),
      tbBtn('⯈', 'Alinhar à direita', () => cmd('justifyRight')),
      tbBtn('•', 'Lista', () => cmd('insertUnorderedList')),
      tbBtn('1.', 'Lista numerada', () => cmd('insertOrderedList')),
      tbBtn('🌐', 'Link', () => { const u = prompt('URL do link:'); if (u) cmd('createLink', u); }),
      tbBtn('📊', 'Inserir tabela (Excel)', () => cmd('insertHTML', '<table border="1"><tr><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></table>'))
    ]);

    const panel3 = panel('* Título / Descrição', [
      el('div', { class: 'row' }, [el('div', { class: 'field' }, [
        el('label', { text: 'Título:' }), tituloInput, el('span', { class: 'req req-after', text: '*' })
      ])]),
      el('div', { style: 'margin-bottom:4px;' }, [el('label', { text: 'Descrição:' })]),
      toolbar,
      descDiv,
      el('div', { style: 'font-size:10px; color:#777; margin-top:4px;', text: 'Para facilitar os trabalhos posteriores, registre um Chamado para cada solicitação.' })
    ]);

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
    const panel4 = panel('Anexos', [uploadBtn, uploadInput, anexosLista], false);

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
        // 1ª etapa: o modal confirma -> preenche Descrição + sincroniza anexos (NÃO cria ainda).
        onConfirm: async (formData, meta) => {
          state.lastFormData = formData;
          preencherDescricao(meta.caminhoNome, meta.resumo);
          syncAnexosDoModal(meta.anexos);
          // garante o painel Anexos aberto
          panel4.classList.remove('collapsed');
          toast('Dados carregados. Revise e clique em ✔ Confirmar para abrir o chamado.', 'ok');
        }
      });
    }

    // Criação efetiva do chamado (abertura direta, sem modal de confirmação nem toast verde).
    async function criarChamadoDireto() {
      if (!state.serviceId) { toast('Selecione um Caminho primeiro (🔍).', 'err'); return; }
      if (!natSel.value) { toast('Selecione uma Natureza.', 'err'); natSel.focus(); return; }
      if (!state.lastFormData) { openServiceForm(); return; }
      const extra = buildExtra();
      const res = await API.criarChamado({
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
      // Abre e FOCA a aba do chamado (renderiza o detalhe). Sem modal, sem toast flutuante.
      if (window.Lista && Lista.openChamado) Lista.openChamado(res.protocolo);
      else if (window.App && App.openChamadoTab) App.openChamadoTab(res.protocolo, (root) => { root.textContent = 'Chamado ' + res.protocolo; });
    }

    const confirmar = el('button', { class: 'btn btn-classic', html: UI.icoCheck() + 'Confirmar', onclick: criarChamadoDireto });
    const cancelar = el('button', { class: 'btn btn-classic', html: UI.icoX() + 'Cancelar', onclick: () => App.navigate('portal') });
    const footRow = el('div', { class: 'btn-row' }, [confirmar, cancelar]);

    root.appendChild(panel1);
    root.appendChild(panel2);
    root.appendChild(panel3);
    root.appendChild(panel4);
    root.appendChild(footRow);
  }

  window.NovoChamado = { render };
})();
