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

    // Natureza/Severidade/Vencimento/Versão começam DESABILITADAS (cinza) até o Caminho ser escolhido.
    const natSel = el('select', { disabled: 'true' }, [
      el('option', { value: '', text: 'Selecione uma Natureza' })
    ]);
    const sevSel = el('select', { disabled: 'true' }, [
      el('option', { value: '', text: 'Selecione uma Severidade' }),
      ...['Baixa', 'Média', 'Alta', 'Crítica'].map(o => el('option', { value: o, text: o }))
    ]);
    // Vencimento começa VAZIO (sem data/hora) e desabilitado; só o sistema calcula ao registrar.
    const vencInput = el('input', { type: 'text', disabled: 'true', title: 'Calculado pelo sistema ao registrar' });
    vencInput.value = '';
    const versaoSel = el('select', { disabled: 'true' }, [el('option', { value: '', text: 'Selecione uma Versão' }), el('option', { value: 'v1.0', text: 'v1.0' })]);
    natSel.style.width = '220px'; sevSel.style.width = '220px'; versaoSel.style.width = '220px';

    // Estado inicial em 2 linhas (tudo desabilitado): [Natureza | Severidade] e [Vencimento | Versão].
    // Após confirmar o Caminho, Severidade/Vencimento/Versão somem e só a Natureza fica habilitada.
    const natField = fld('Natureza', natSel);
    const sevField = fld('Severidade', sevSel);
    const vencField = el('div', { class: 'field' }, [el('label', { text: 'Vencimento:' }), vencInput]);
    const versaoField = fld('Versão de Origem', versaoSel);
    const linhaNatSev = el('div', { class: 'row' }, [natField, sevField]);
    const linhaVencVersao = el('div', { class: 'row' }, [vencField, versaoField]);

    // Caminho confirmado: preenche Caminho/Título, OCULTA Sev/Venc/Versão e HABILITA a Natureza.
    // NÃO abre o modal BS FIN ainda — só ao escolher a Natureza.
    function confirmarCaminho(serviceId, caminhoNome) {
      state.serviceId = serviceId;
      state.caminho = caminhoNome;
      state.lastFormData = null;
      caminhoLF.input.value = caminhoNome;
      tituloInput.value = caminhoNome;
      // Remove Severidade e a linha Vencimento/Versão; Natureza fica sozinha e habilitada.
      sevField.style.display = 'none';
      linhaVencVersao.style.display = 'none';
      natSel.innerHTML = '';
      natSel.appendChild(el('option', { value: '', text: 'Selecione uma Natureza' }));
      natSel.appendChild(el('option', { value: 'Dúvida', text: 'Dúvida' }));
      natSel.appendChild(el('option', { value: 'Solicitação', text: 'Solicitação' }));
      natSel.disabled = false;
      natSel.value = '';
      // Resolve o título real do formulário (modal) e guarda para a seção Formulários (exibida só após a Natureza).
      API.service(serviceId).then(s => { state.modalTitulo = s.modalTitulo || caminhoNome; }).catch(() => { state.modalTitulo = caminhoNome; });
    }

    // Volta ao estado inicial (ao limpar o Caminho): 2 linhas cinza + Natureza desabilitada + Formulários oculto.
    function resetFluxoCaminho() {
      sevField.style.display = '';
      linhaVencVersao.style.display = '';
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

    // Caminho ocupa 100% da largura, com o par [✖ | 🔍] colado à direita e o * logo após.
    const panel2 = panel({ req: true, html: 'Caminho/Natureza/Severidade/Vencimento/Versão' }, [
      el('div', { class: 'row' }, [el('div', { class: 'field field-full' }, [
        el('label', { text: 'Caminho:' }), caminhoLF.group, el('span', { class: 'req req-after', text: '*' })
      ])]),
      linhaNatSev,
      linhaVencVersao
    ]);

    // ---- Painel 3: Título/Descrição ----
    const tituloInput = el('input', { type: 'text', class: 'ff' });
    const descDiv = el('div', {
      contenteditable: 'true',
      style: 'height:150px; background:#fff; border:1px solid #A8A8A8; padding:6px; overflow:auto;'
    });

    function cmd(c, v) { descDiv.focus(); document.execCommand(c, false, v || null); }
    // Ícones limpos (sem borda de botão) sobre a barra cinza do editor.
    const tbBtn = (label, title, onclick) => el('span', { class: 'tb-ico', title, text: label, onclick: (e) => { e.preventDefault(); onclick(); } });
    // Select de fonte GEORGIA à esquerda.
    const fonteSel = el('select', { class: 'tb-font', title: 'Fonte' }, ['Georgia', 'Arial', 'Tahoma', 'Times New Roman', 'Verdana'].map(f => el('option', { value: f, text: f.toUpperCase() })));
    fonteSel.value = 'Georgia';
    fonteSel.addEventListener('change', () => cmd('fontName', fonteSel.value));
    const sep = () => el('span', { class: 'tb-sep' });
    const corTexto = (function () { const i = el('input', { type: 'color', class: 'tb-color tb-color-a', title: 'Cor do texto' }); i.addEventListener('input', () => cmd('foreColor', i.value)); return i; })();
    const corRealce = (function () { const i = el('input', { type: 'color', class: 'tb-color tb-color-ab', title: 'Realce (marca-texto)', value: '#ffff00' }); i.addEventListener('input', () => cmd('hiliteColor', i.value)); return i; })();
    // Ícone clássico de planilha Excel (X verde) no final da toolbar.
    const excelIco = el('span', { class: 'tb-ico tb-excel', title: 'Inserir tabela (Excel)', html:
      '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1" y="2" width="14" height="12" rx="1" fill="#1D6F42"/><path d="M4.5 5 L7.5 11 M7.5 5 L4.5 11" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><rect x="9" y="4.5" width="5" height="7" fill="none" stroke="#fff" stroke-width="0.8"/></svg>',
      onclick: (e) => { e.preventDefault(); cmd('insertHTML', '<table border="1"><tr><td>&nbsp;</td><td>&nbsp;</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td></tr></table>'); } });
    const toolbar = el('div', { class: 'desc-toolbar' }, [
      fonteSel, sep(),
      tbBtn('B', 'Negrito', () => cmd('bold')),
      tbBtn('I', 'Itálico', () => cmd('italic')),
      tbBtn('U', 'Sublinhado', () => cmd('underline')), sep(),
      tbBtn('A▲', 'Aumentar fonte', () => cmd('fontSize', '5')),
      tbBtn('A▼', 'Diminuir fonte', () => cmd('fontSize', '2')), sep(),
      corTexto, corRealce, sep(),
      tbBtn('⯇', 'Alinhar à esquerda', () => cmd('justifyLeft')),
      tbBtn('≡', 'Centralizar', () => cmd('justifyCenter')),
      tbBtn('⯈', 'Alinhar à direita', () => cmd('justifyRight')), sep(),
      tbBtn('🌐', 'Link', () => { const u = prompt('URL do link:'); if (u) cmd('createLink', u); }), sep(),
      tbBtn('1.', 'Lista numerada', () => cmd('insertOrderedList')),
      tbBtn('•', 'Lista com marcadores', () => cmd('insertUnorderedList')), sep(),
      excelIco
    ]);

    const panel3 = panel({ req: true, html: 'Título/Descrição' }, [
      el('div', { class: 'row' }, [el('div', { class: 'field field-full' }, [
        el('label', { text: 'Título:' }), tituloInput, el('span', { class: 'req req-after', text: '*' })
      ])]),
      el('div', { style: 'margin-bottom:4px;' }, [el('label', { text: 'Descrição:' })]),
      toolbar,
      descDiv,
      el('div', { style: 'font-size:10px; color:#777; margin-top:4px;', text: 'Para facilitar os trabalhos posteriores, registre um Chamado para cada solicitação.' })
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
