// Engagement Pricing Tool — formulário completo com cálculo de horas e parcelas.
(function () {
  const { el, lookupField, toast } = UI;

  function fmtBRL(n) {
    const v = Number(n) || 0;
    return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function parseBRL(s) {
    if (typeof s === 'number') return s;
    if (!s) return 0;
    return parseFloat(String(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) || 0;
  }
  const SN = ['Sim', 'Não'];

  // Categorias da distribuição de horas: [custo, venda]
  const CATEGORIAS = [
    ['Partner', 2330.16, 6256.80],
    ['Associate Partner', 675.21, 1813.02],
    ['Director 2', 598.93, 1608.20],
    ['Director 1', 598.93, 1608.20],
    ['Senior Manager 2', 460.38, 1236.19],
    ['Senior Manager 1', 388.89, 1044.22],
    ['Manager 2', 288.18, 773.81],
    ['Manager 1', 231.29, 621.04],
    ['Senior Associate 2', 125.41, 336.73],
    ['Senior Associate 1', 101.62, 272.86],
    ['Associate 2', 71.02, 190.69],
    ['Associate 1', 66.49, 178.54],
    ['Administrativo/Specialist', 74.78, 200.79],
    ['Intern/Aprendiz', 31.94, 85.77]
  ];

  // ---- Estrutura OFICIAL de escritórios por entidade legal (fonte única: /api/estrutura-escritorios).
  // Prefixo da Empresa Contratada + Filial/UF => "PWCRV SP", "PWCAI PR", "PWCSC Campinas".
  // Mantém um espelho estático (fallback) para o formulário nunca renderizar vazio.
  const ENTIDADES_FB = [
    { prefixo: 'PWCSC', codigo: '0008', nome: 'PricewaterhouseCoopers Serviços Profissionais Ltda.' },
    { prefixo: 'PWCAI', codigo: '0001', nome: 'PwC Auditores Independentes Ltda.' },
    { prefixo: 'PWCAC', codigo: '0005', nome: 'PricewaterhouseCoopers Assessoria e Consultoria Ltda.' },
    { prefixo: 'PWCRV', codigo: '0010', nome: 'PricewaterhouseCoopers Corporate Finance & Recovery Ltda.' },
    { prefixo: 'PWCCP', codigo: '0002', nome: 'PricewaterhouseCoopers Contadores Públicos Ltda.' }
  ];
  const SIGLAS_FB = ['SP', 'RJ', 'PR', 'MG', 'RS', 'DF', 'PE', 'BA', 'Campinas', 'Ribeirão Preto', 'Sorocaba', 'SJC', 'Maringá', 'GO', 'SC'];
  // Estrutura viva (preenchida pela API; começa com o fallback).
  const ESTRUTURA = {
    entidades: ENTIDADES_FB.map(e => ({ ...e, empresa: `${e.codigo} - ${e.nome}` })),
    empresas: ENTIDADES_FB.map(e => `${e.codigo} - ${e.nome}`),
    siglas: SIGLAS_FB.slice(),
    escritorios: ENTIDADES_FB.flatMap(e => SIGLAS_FB.map(s => ({
      escritorio: `${e.prefixo} ${s}`, prefixo: e.prefixo, sigla: s,
      empresaCodigo: e.codigo, empresaRotulo: `${e.codigo} - ${e.nome}`
    })))
  };
  // Atualiza a estrutura a partir do backend (assíncrono, não bloqueante).
  API.estruturaEscritorios().then(est => {
    if (est && est.escritorios && est.escritorios.length) {
      ESTRUTURA.entidades = est.entidades || ESTRUTURA.entidades;
      ESTRUTURA.empresas = est.empresas || ESTRUTURA.empresas;
      ESTRUTURA.siglas = est.siglas || ESTRUTURA.siglas;
      ESTRUTURA.escritorios = est.escritorios;
    }
  }).catch(() => { /* usa fallback */ });

  // Helpers de cruzamento Empresa <-> Escritório.
  const prefixoDaEmpresa = (empresa) => {
    const ent = ESTRUTURA.entidades.find(e => e.empresa === empresa || (empresa || '').includes(e.codigo));
    return ent ? ent.prefixo : null;
  };
  const empresaDoPrefixo = (prefixo) => {
    const ent = ESTRUTURA.entidades.find(e => e.prefixo === prefixo);
    return ent ? ent.empresa : null;
  };
  const prefixoDoEscritorio = (esc) => { const m = String(esc || '').match(/^(PWCSC|PWCAI|PWCAC|PWCRV|PWCCP)\b/i); return m ? m[1].toUpperCase() : null; };
  const escritoriosDaEmpresa = (empresa) => {
    const pref = prefixoDaEmpresa(empresa);
    const lista = pref ? ESTRUTURA.escritorios.filter(e => e.prefixo === pref) : ESTRUTURA.escritorios;
    return lista.map(e => e.escritorio);
  };
  const EMPRESAS_PWC = ESTRUTURA.empresas;
  const ESCRITORIOS_PWC = ESTRUTURA.escritorios.map(e => e.escritorio);
  const CIDADES_PWC = [
    'São Paulo - SP', 'Rio de Janeiro - RJ', 'Campinas - SP', 'Curitiba - PR', 'Belo Horizonte - MG',
    'Porto Alegre - RS', 'Brasília - DF', 'Recife - PE', 'Salvador - BA', 'Ribeirão Preto - SP',
    'Sorocaba - SP', 'São José dos Campos - SP', 'Maringá - PR', 'Goiânia - GO', 'Florianópolis - SC'
  ];

  // Entrada pública: sub-nav clássica (Nova Pricing Tool / Minhas Pricing Tools) + conteúdo.
  function render(root, params) {
    params = params || {};
    root.innerHTML = '';
    const subnav = el('div', { class: 'pt-subnav' });
    const area = el('div', { class: 'pt-area' });
    const btnNova = el('button', { class: 'pt-tab', text: '+ Nova Pricing Tool' });
    const btnLista = el('button', { class: 'pt-tab', text: '📋 Minhas Pricing Tools (Rascunhos / Salvas)' });
    subnav.appendChild(btnNova); subnav.appendChild(btnLista);
    root.appendChild(subnav); root.appendChild(area);

    function marcar(b) { [btnNova, btnLista].forEach(x => x.classList.remove('active')); b.classList.add('active'); }
    btnNova.addEventListener('click', () => { marcar(btnNova); renderForm(area, params); });
    btnLista.addEventListener('click', () => { marcar(btnLista); renderLista(area); });

    // Abre direto no formulário (ex.: quando vindo com protocolo) ou na lista.
    if (params.openList) { marcar(btnLista); renderLista(area); }
    else { marcar(btnNova); renderForm(area, params); }

    // Permite reabrir uma Pricing salva para edição.
    render._openForm = (p) => { marcar(btnNova); renderForm(area, p || {}); };
  }

  // Sub-visão: lista/histórico de Pricing Tools salvas.
  async function renderLista(root) {
    root.innerHTML = '';
    root.appendChild(el('h2', { class: 'pt-title', text: 'Minhas Pricing Tools' }));
    let rows = [];
    try { rows = await API.listPricing(); } catch (e) { toast('Erro: ' + e.message, 'err'); }
    if (!rows.length) { root.appendChild(el('div', { style: 'color:#666; padding:8px;', text: 'Nenhuma Pricing Tool salva ainda.' })); return; }
    const table = el('table', { class: 'grid' });
    table.appendChild(el('tr', {}, ['ID / Código', 'Cliente', 'Projeto / PEP', 'Chamado', 'Valor Bruto', 'Status', 'Última Atualização', 'Ações'].map(h => el('th', { text: h }))));
    rows.forEach(r => {
      const acoes = el('td', {}, [
        el('button', { class: 'btn', style: 'margin-right:4px;', text: 'Abrir / Editar', onclick: async () => {
          try { const full = await API.getPricing(r.id); render._openForm({ loaded: full }); }
          catch (e) { toast('Erro: ' + e.message, 'err'); }
        } }),
        el('button', { class: 'btn', style: 'margin-right:4px;', text: 'Ver PDF', onclick: () => window.open('/api/pricing/' + r.id + '/pdf', '_blank') }),
        el('button', { class: 'btn danger', text: 'Excluir', onclick: () => {
          UI.confirmModal('Excluir Pricing Tool', 'Confirma excluir a Pricing Tool #' + r.id + '?', async () => {
            await API.deletePricing(r.id); renderLista(root);
          });
        } })
      ]);
      const badge = el('span', { class: 'status-badge status-' + String(r.status).replace(/\s/g, ''), text: r.status });
      table.appendChild(el('tr', {}, [
        el('td', { text: '#' + r.id }), el('td', { text: r.cliente || '-' }),
        el('td', { text: r.projetoPep || '-' }), el('td', { text: r.protocolo || '-' }),
        el('td', { text: r.valorBruto ? fmtBRL(r.valorBruto) : '-' }),
        el('td', {}, [badge]), el('td', { text: r.atualizado_em || '-' }), acoes
      ]));
    });
    root.appendChild(table);
  }

  function renderForm(root, params) {
    params = params || {};
    root.innerHTML = '';
    const loaded = params.loaded || null;

    const state = {
      id: loaded ? loaded.id : null,
      protocolo: (loaded && loaded.protocolo) || params.protocolo || null,
      status: loaded ? loaded.status : 'Rascunho',
      inputs: {},        // key -> element
      required: [],      // {key, label}
      horas: {},         // categoria -> horas
      totalHoras: 0,
      honorarioBruto: 0,
      taxaMedia: 0,
      parcelas: [],      // row objects
      pepCount: 1
    };

    const wrap = el('div', { class: 'pricing-root' });
    const sidebar = el('div', { class: 'pt-sidebar' }, [
      el('div', { class: 'pt-ico', title: 'Visão geral', text: '📊' }),
      el('div', { class: 'pt-ico sel', title: 'Pricing', text: '＄' })
    ]);
    const main = el('div', { class: 'pt-main' });
    wrap.appendChild(sidebar);
    wrap.appendChild(main);
    root.appendChild(wrap);

    // Topo com título e badge de status
    const statusBadge = el('span', { class: 'pt-status-badge Rascunho', text: 'Rascunho' });
    main.appendChild(el('div', { style: 'display:flex; align-items:center; gap:12px;' }, [
      el('h2', { class: 'pt-title', text: 'Engagement Pricing Tool' }),
      statusBadge,
      state.protocolo ? el('span', { style: 'color:#6B7280;', text: 'Chamado: ' + state.protocolo }) : null
    ]));

    // Linha discreta de status de salvamento (ex.: "Rascunho salvo em ...").
    const savedLine = el('div', { class: 'pt-saved-line', style: 'color:#6B7280; font-size:11px; margin:2px 0 6px;' });
    main.appendChild(savedLine);
    function setSavedLine(txt) { savedLine.textContent = txt || ''; }

    // Aviso (apenas para projeto JÁ EXISTENTE): "Dados carregados do projeto ativo existente: [PEP]".
    const bannerProjeto = el('div', { style: 'display:none; background:#E6F4EA; border:1px solid #93c7a5; color:#1E6B34; padding:6px 10px; border-radius:4px; font-size:12px; margin:2px 0 8px;' });
    main.appendChild(bannerProjeto);
    function setBannerProjeto(codigoPep) {
      if (codigoPep) { bannerProjeto.textContent = '✔ Dados carregados do projeto ativo existente: ' + codigoPep; bannerProjeto.style.display = 'block'; }
      else { bannerProjeto.textContent = ''; bannerProjeto.style.display = 'none'; }
    }

    function setStatus(s) {
      state.status = s;
      statusBadge.textContent = s;
      statusBadge.className = 'pt-status-badge ' + (s === 'Aprovada' ? 'Aprovada' : (s === 'Rascunho' ? 'Rascunho' : 'Revisao'));
    }
    if (state.status && state.status !== 'Rascunho') setStatus(state.status);

    // ----- Helpers de campo -----
    function reg(key, elm, required, label) {
      state.inputs[key] = elm;
      if (required) state.required.push({ key, label: label || key });
      return elm;
    }

    // field: {key,label,type,options,required,locked,ph,cap,help}
    function field(f) {
      const col = el('div', { class: 'pt-field' + (f.locked ? ' locked' : '') });
      const lbl = el('label', {}, [document.createTextNode(f.label + ' ')]);
      if (f.required) lbl.appendChild(el('span', { class: 'req', text: '*' }));
      if (f.help) lbl.appendChild(el('span', { class: 'help-q', 'data-tip': f.help, text: '?' }));
      col.appendChild(lbl);

      let control;
      if (f.type === 'select') {
        control = el('select', {});
        (f.options || []).forEach(o => control.appendChild(el('option', { value: o, text: o })));
        if (f.locked) control.disabled = true;
      } else if (f.type === 'date') {
        control = el('input', { type: 'date' });
        if (f.locked) control.disabled = true;
      } else if (f.type === 'number') {
        control = el('input', { type: 'number', placeholder: f.ph || '' });
        if (f.locked) control.disabled = true;
      } else if (f.type === 'money') {
        control = el('input', { type: 'text', placeholder: f.ph || 'R$ 0,00' });
        control.addEventListener('blur', () => { const v = parseBRL(control.value); control.dataset.val = v; control.value = control.value ? fmtBRL(v) : ''; recalcParcelasTotal(); });
      } else {
        control = el('input', { type: 'text', placeholder: f.ph || '' });
        if (f.locked) control.disabled = true;
      }
      if (f.onChange) control.addEventListener('change', () => f.onChange(control));
      reg(f.key, control, f.required, f.label);
      col.appendChild(control);
      if (f.cap) col.appendChild(el('div', { class: 'cap' + (f.capCls ? ' ' + f.capCls : ''), text: f.cap }));
      if (f.after) col.appendChild(f.after);
      return col;
    }

    // Campo com lookup (tamborzinho)
    function lookupFieldCol(f) {
      const col = el('div', { class: 'pt-field' });
      const lbl = el('label', {}, [document.createTextNode(f.label + ' ')]);
      if (f.required) lbl.appendChild(el('span', { class: 'req', text: '*' }));
      if (f.help) lbl.appendChild(el('span', { class: 'help-q', 'data-tip': f.help, text: '?' }));
      col.appendChild(lbl);
      const lf = lookupField({ lookupTipo: f.lookupTipo, placeholder: f.ph || '', onPick: f.onPick });
      reg(f.key, lf.input, f.required, f.label);
      // datalist opcional: além do tamborzinho, oferece dropdown filtrável sem bloquear digitação.
      if (f.datalistTipo) attachDatalist(lf.input, f.datalistTipo, f.datalistField);
      col.appendChild(lf.group);
      if (f.after) col.appendChild(f.after);
      return col;
    }

    // Combobox híbrido: input de texto livre + <datalist> (escolher da lista OU digitar) + tamborzinho.
    // Não bloqueia validação nem envio: aceita qualquer valor digitado.
    function comboField(f) {
      const col = el('div', { class: 'pt-field' });
      const lbl = el('label', {}, [document.createTextNode(f.label + ' ')]);
      if (f.required) lbl.appendChild(el('span', { class: 'req', text: '*' }));
      if (f.help) lbl.appendChild(el('span', { class: 'help-q', 'data-tip': f.help, text: '?' }));
      col.appendChild(lbl);

      const input = el('input', { type: 'text', placeholder: f.ph || 'Selecione ou digite...', autocomplete: 'off' });
      const listId = 'dl_' + f.key + '_' + Math.random().toString(36).slice(2, 7);
      const datalist = el('datalist', { id: listId });
      input.setAttribute('list', listId);
      // opções estáticas (ex.: sócios/gerentes do seed)
      (f.options || []).forEach(o => datalist.appendChild(el('option', { value: o })));

      // tamborzinho para abrir a consulta clássica
      const group = el('div', { class: 'input-group' }, [input]);
      if (f.lookupTipo) {
        group.appendChild(el('div', {
          class: 'ibtn drum', title: 'Pesquisar registro (abre a janela de busca)', html: UI.icoDrum(),
          onclick: () => UI.openScriptModal(f.lookupTipo, (item) => {
            input.value = item.__display || item.nome || item.codigo || item.valor || '';
            if (f.onPick) f.onPick(item, input);
          })
        }));
      }
      group.appendChild(datalist);
      reg(f.key, input, f.required, f.label);
      col.appendChild(group);

      // popular o datalist também com registros reais da base (autocomplete dinâmico)
      if (f.datalistTipo) attachDatalist(input, f.datalistTipo, f.datalistField, datalist);
      return col;
    }

    // Preenche um datalist com registros reais vindos do lookup da API.
    async function attachDatalist(input, tipo, campo, datalistEl) {
      try {
        const rows = await API.lookup(tipo, '');
        let dl = datalistEl;
        if (!dl) {
          const listId = 'dl_auto_' + Math.random().toString(36).slice(2, 7);
          dl = el('datalist', { id: listId });
          input.setAttribute('list', listId);
          input.parentElement.appendChild(dl);
        }
        const vistos = new Set([...dl.querySelectorAll('option')].map(o => o.value));
        rows.forEach(r => {
          const v = (campo && r[campo]) || r.nome || r.codigo || r.valor || r.socio || r.gerente;
          if (v && !vistos.has(v)) { vistos.add(v); dl.appendChild(el('option', { value: v })); }
        });
      } catch (_) { /* silencioso */ }
    }

    function section(title) { main.appendChild(el('h3', { class: 'pt-section', text: title })); }
    function gridRow(cols) { main.appendChild(el('div', { class: 'pt-grid5' }, cols)); }

    // =========================================================
    // Seção 1 — Dados da PwC
    // =========================================================
    // Ao escolher a LoS, preenche Sub-LoS e Business Unit coerentes (combinação corporativa).
    function cascataLos(los) {
      const mapa = {
        'TAX': ['TAX TAXES', 'Tax Consulting'],
        'ASSURANCE': ['ASR AUDIT', 'Assurance Services'],
        'ADVISORY': ['ADV DEALS', 'Advisory Deals'],
        'IFS': ['TAX TLS', 'Internal Firm Services']
      };
      const c = mapa[los];
      if (!c) return;
      if (state.inputs.subLos) state.inputs.subLos.value = c[0];
      if (state.inputs.businessUnit) state.inputs.businessUnit.value = c[1];
    }

    section('1. Dados da PwC');

    // Campo select COM tamborzinho (lupa/seletor rápido) + cross-fill opcional.
    // f: {key,label,options,required,lookupTipo,onPick}
    function selectDrumField(f) {
      const col = el('div', { class: 'pt-field' });
      const lbl = el('label', {}, [document.createTextNode(f.label + ' ')]);
      if (f.required) lbl.appendChild(el('span', { class: 'req', text: '*' }));
      if (f.help) lbl.appendChild(el('span', { class: 'help-q', 'data-tip': f.help, text: '?' }));
      col.appendChild(lbl);
      const select = el('select', {});
      (f.options || []).forEach(o => select.appendChild(el('option', { value: o, text: o })));
      if (f.onChange) select.addEventListener('change', () => f.onChange(select));
      const group = el('div', { class: 'input-group' }, [select]);
      if (f.lookupTipo) {
        group.appendChild(el('div', {
          class: 'ibtn drum', title: 'Pesquisar registro (abre a janela de busca)', html: UI.icoDrum(),
          onclick: () => UI.openScriptModal(f.lookupTipo, (item) => { if (f.onPick) f.onPick(item, select); })
        }));
      }
      reg(f.key, select, f.required, f.label);
      col.appendChild(group);
      return col;
    }

    // --- Cross-fill Empresa <-> Escritório -------------------------------------------------
    // Preenche o select de Escritório com os escritórios do prefixo da Empresa escolhida,
    // preservando a seleção atual quando possível.
    function popularEscritorios(empresaValor, escritorioDesejado) {
      const sel = state.inputs.escritorioContratado;
      if (!sel) return;
      const atual = escritorioDesejado || sel.value;
      const lista = escritoriosDaEmpresa(empresaValor);
      sel.innerHTML = '';
      lista.forEach(o => sel.appendChild(el('option', { value: o, text: o })));
      if (atual && lista.includes(atual)) sel.value = atual;
      else if (atual && prefixoDoEscritorio(atual)) {
        // mantém a sigla ao trocar de empresa (ex.: "PWCAI SP" -> "PWCRV SP")
        const sigla = atual.replace(/^(PWCSC|PWCAI|PWCAC|PWCRV|PWCCP)\s+/i, '');
        const pref = prefixoDaEmpresa(empresaValor);
        const equivalente = pref ? pref + ' ' + sigla : null;
        if (equivalente && lista.includes(equivalente)) sel.value = equivalente;
      }
    }
    // Ao escolher a Empresa: filtra os escritórios para o prefixo correspondente.
    function onEmpresaChange(sel) { popularEscritorios(sel.value); }
    // Ao escolher o Escritório (com prefixo): seleciona a Empresa Contratada correspondente.
    function onEscritorioChange(sel) {
      const pref = prefixoDoEscritorio(sel.value);
      if (!pref) return;
      const emp = empresaDoPrefixo(pref);
      const empSel = state.inputs.empresaContratada;
      if (emp && empSel && empSel.value !== emp) { setSelectTolerante(empSel, emp); }
    }

    gridRow([
      field({ key: 'los', label: 'LoS', type: 'select', required: true, options: ['TAX', 'ASSURANCE', 'ADVISORY', 'IFS'], onChange: (c) => cascataLos(c.value) }),
      field({ key: 'subLos', label: 'SubLoS', type: 'select', required: true, options: ['TAX TAXES', 'TAX TLS', 'ASR AUDIT', 'ADV DEALS'] }),
      field({ key: 'businessUnit', label: 'Business Unit', type: 'select', required: true, options: ['Tax Consulting', 'Transfer Pricing', 'Assurance Services', 'Advisory Deals', 'Internal Firm Services'] }),
      selectDrumField({
        key: 'empresaContratada', label: 'Empresa Contratada', required: true, options: EMPRESAS_PWC,
        lookupTipo: 'empresas', onChange: onEmpresaChange,
        help: 'Ao escolher a empresa, o Escritório Contratado é filtrado pelo prefixo correspondente.',
        onPick: (item, sel) => { const v = item.empresa || item.__display || item.nome; if (v) { setSelectTolerante(sel, v); popularEscritorios(sel.value); } }
      }),
      selectDrumField({
        key: 'escritorioContratado', label: 'Escritório Contratado', required: true, options: escritoriosDaEmpresa(EMPRESAS_PWC[0]),
        lookupTipo: 'escritorios', onChange: onEscritorioChange,
        help: 'Prefixo (entidade legal) + filial/UF. Escolher aqui já preenche a Empresa Contratada.',
        onPick: (item, sel) => {
          const esc = item.escritorio || item.__display || item.nome;
          const emp = item.empresa;
          const empSel = state.inputs.empresaContratada;
          if (emp && empSel) { setSelectTolerante(empSel, emp); popularEscritorios(emp, esc); }
          else { setSelectTolerante(sel, esc); onEscritorioChange(sel); }
        }
      })
    ]);
    // Inicializa o filtro de escritórios conforme a empresa pré-selecionada.
    popularEscritorios(state.inputs.empresaContratada.value);

    // =========================================================
    // Seção 2 — Dados do Cliente (3 linhas x 5)
    // =========================================================
    section('2. Dados do Cliente');

    // Preenche DE VERDADE os campos "Automático" a partir do cliente selecionado/digitado.
    // Nunca deixa o texto literal "Automático" nem vazio; usa fallback coerente.
    function setVal(key, val) {
      const elm = state.inputs[key];
      if (!elm) return;
      elm.value = val;
      elm.classList && elm.classList.remove('vazio');
    }
    // MODO MANUAL: só preenche se o campo estiver vazio/placeholder (nunca sobrescreve o que foi digitado),
    // salvo quando force=true (ex.: o próprio nome do cliente escolhido no tamborzinho).
    function setValSoftOuForce(key, val, force) {
      const elm = state.inputs[key];
      if (!elm) return;
      const atual = String(elm.value || '').trim();
      if (force || !atual || atual === 'Selecione' || atual === 'Automático') { if (elm.tagName === 'SELECT') setSelectTolerante(elm, val); else elm.value = val; elm.classList && elm.classList.remove('vazio'); }
    }
    // Seleciona a opção do <select> de forma TOLERANTE: reconhece "Curitiba - PR" ↔ "Curitiba",
    // ou qualquer opção que comece pela cidade informada — nunca deixa em branco quando há correspondência.
    function setSelectTolerante(sel, valor) {
      const v = String(valor == null ? '' : valor).trim();
      if (!v) return;
      const opts = Array.from(sel.options).map(o => o.value);
      let achou = opts.find(o => o === v);
      if (!achou) { const base = v.split(' - ')[0].trim().toLowerCase(); achou = opts.find(o => o.toLowerCase() === base || o.toLowerCase().split(' - ')[0] === base || o.toLowerCase().startsWith(base)); }
      sel.value = achou || v;
    }
    function municipioDoCliente(item) {
      // Deriva o município/UF a partir do escritório cadastrado do cliente (formato oficial "PWCSC SP").
      const esc = item && item.escritorio;
      if (esc) {
        const o = ESTRUTURA.escritorios.find(x => x.escritorio === esc);
        if (o && o.cidadeUf) return o.cidadeUf;
        if (/-\s*[A-Z]{2}$/.test(esc)) return esc;
      }
      return 'São Paulo - SP';
    }
    // REGRA ESTRITA DO AUTOPREENCHIMENTO EM CASCATA:
    // - PROJETO NOVO (nenhum Projeto/PEP ativo no banco para o cliente): só registra o NOME do
    //   cliente; TODOS os demais campos ficam em branco para preenchimento manual (dados do e-mail).
    // - PROJETO JÁ EXISTENTE/ATIVO: carrega em cascata os dados cadastrais do projeto ativo e
    //   exibe o aviso "Dados carregados do projeto ativo existente: [PEP]".
    // fromPick=true => o operador escolheu no tamborzinho (pode trocar o nome do cliente).
    async function preencherAutoCliente(item, fromPick) {
      if (!item) return;
      const nome = item.nome || item.__display || '';
      if (nome) setValSoftOuForce('clientePwcBrasil', nome, !!fromPick);
      if (!nome) return;
      // Só autopreenche em cascata quando JÁ EXISTE projeto/PEP ativo no banco para este cliente.
      let ativo = null;
      try { ativo = await API.clienteProjetoAtivo(nome); } catch (_) { ativo = null; }
      if (!ativo || !ativo.found) { setBannerProjeto(null); return; } // projeto NOVO -> formulário limpo
      // Projeto existente/ativo: carrega os dados cadastrais vinculados.
      setBannerProjeto(ativo.codigoPep);
      setValSoftOuForce('clienteNetworkMesmo', 'Sim');
      if (ativo.escritorio) setValSoftOuForce('municipioClientePagador', municipioDoCliente({ escritorio: ativo.escritorio }));
      if (ativo.grupoEconomico) {
        setValSoftOuForce('grupoEconomico', ativo.grupoEconomico);
        setValSoftOuForce('numeroGrupoEconomico', 'GE-' + String(Math.abs(hashStr(ativo.grupoEconomico)) % 100000).padStart(5, '0'));
      }
      setValSoftOuForce('clienteInterTerritory', 'Não');
      if (ativo.numeroGrupoEconomico) setValSoftOuForce('numeroGrupoEconomico', ativo.numeroGrupoEconomico);
      if (ativo.industriaCod) setValSoftOuForce('codigoIndustria', ativo.industriaCod);
      if (ativo.industriaDesc) setValSoftOuForce('descIndustria', ativo.industriaDesc);
      if (ativo.municipioPagador) setValSoftOuForce('municipioClientePagador', ativo.municipioPagador);
      if (ativo.contatoNome) setValSoftOuForce('contatoNome', ativo.contatoNome);
      if (ativo.contatoEmail) setValSoftOuForce('contatoEmail', ativo.contatoEmail);
      if (ativo.apEmail) setValSoftOuForce('emailContasPagar', ativo.apEmail);
      if (ativo.apTelefone) setValSoftOuForce('telContasPagar', ativo.apTelefone);
      if (ativo.opportunityId) setValSoftOuForce('opportunityId', ativo.opportunityId);
      if (ativo.empresa && state.inputs.empresaContratada) { setSelectTolerante(state.inputs.empresaContratada, ativo.empresa); popularEscritorios(state.inputs.empresaContratada.value, ativo.escritorioRotulo || ativo.escritorio); }
      else if (ativo.escritorio && state.inputs.escritorioContratado) { setSelectTolerante(state.inputs.escritorioContratado, ativo.escritorioRotulo || ativo.escritorio); onEscritorioChange(state.inputs.escritorioContratado); }
      if (ativo.los && state.inputs.los) { setSelectTolerante(state.inputs.los, ativo.los); cascataLos(ativo.los); }
      if (state.inputs.socioProjeto && ativo.socio) setValSoftOuForce('socioProjeto', ativo.socio);
      if (state.inputs.gerenteProjeto && ativo.gerente) setValSoftOuForce('gerenteProjeto', ativo.gerente);
      if (state.inputs.nomeProjetoPrincipal && ativo.nomeProjeto) setValSoftOuForce('nomeProjetoPrincipal', ativo.nomeProjeto);
      if (state.inputs.clientePagador) setValSoftOuForce('clientePagador', nome);
      try { recalcHoras(); } catch (_) {}
    }
    function hashStr(s) { let h = 0; for (let i = 0; i < String(s).length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; } return h; }

    // Ao escolher Sócio/Gerente no tamborzinho, puxa o Centro de Custo oficial da base
    // colaboradores_lideranca (campo continua editável — só preenche onde estiver vazio).
    // O Centro de Custo é um campo por Elemento PEP (pepN_centroCusto) na Pricing Tool.
    function aplicarCentroCustoLideranca(item) {
      if (!item) return;
      const cc = item.centro_custo || item.centroCusto;
      if (cc) {
        if (state.inputs.centroCusto) setValSoftOuForce('centroCusto', cc);
        Object.keys(state.inputs).forEach(k => { if (/_centroCusto$/.test(k) && state.inputs[k]) setValSoftOuForce(k, cc); });
      }
      // LoS/Sub-LoS coerentes da liderança (também só se vazios).
      if (item.los && state.inputs.los) setValSoftOuForce('los', item.los);
      if (item.sub_los && state.inputs.subLos) setValSoftOuForce('subLos', item.sub_los);
    }

    gridRow([
      // Cliente PwC Brasil: DIGITAÇÃO LIVRE (o tamborzinho é só busca opcional de cliente recorrente).
      lookupFieldCol({ key: 'clientePwcBrasil', label: 'Cliente PwC Brasil', type: 'lookup', required: true, lookupTipo: 'clientes', datalistTipo: 'clientes', datalistField: 'nome', ph: 'Digite o nome do cliente', onPick: (item) => preencherAutoCliente(item, true) }),
      // BP: digitação livre (5 dígitos). Nunca bloqueado — em nova abertura o operador informa o BP da nova OPP.
      field({ key: 'bpCliente', label: 'BP', type: 'text', ph: '5 dígitos (ex: 56205)' }),
      field({ key: 'clienteNetwork', label: 'Cliente Network (BP, Nome)', type: 'text', required: true }),
      field({ key: 'clienteNetworkMesmo', label: 'Cliente Network é o mesmo do Cliente PwC Brasil?', type: 'select', required: true, options: ['Sim', 'Não'], onChange: () => aplicarClienteNetworkMesmo() }),
      field({ key: 'municipioClientePagador', label: 'Município do Cliente Pagador', type: 'text', required: true })
    ]);
    gridRow([
      field({ key: 'clienteInterTerritory', label: 'Cliente inter-territory PwC?', type: 'select', required: true, options: SN, help: 'Indica se o cliente é de outro território PwC (inter-territory).' })
    ]);
    // Campo condicional: "Cliente Network é o mesmo do Cliente PwC Brasil?".
    // Sim -> copia o Cliente PwC Brasil para o Cliente Network e BLOQUEIA a edição; Não -> libera.
    function aplicarClienteNetworkMesmo() {
      const mesmo = String(state.inputs.clienteNetworkMesmo && state.inputs.clienteNetworkMesmo.value || '');
      const net = state.inputs.clienteNetwork;
      if (!net) return;
      if (mesmo === 'Sim') {
        net.value = String(state.inputs.clientePwcBrasil && state.inputs.clientePwcBrasil.value || '');
        net.disabled = true; net.classList && net.classList.add('locked');
      } else {
        net.disabled = false; net.classList && net.classList.remove('locked');
      }
    }

    // Ao digitar o cliente e sair do campo: decide (via banco) se há projeto ativo.
    // A cascata só dispara para projeto JÁ EXISTENTE; projeto novo mantém o formulário em branco.
    if (state.inputs.clientePwcBrasil) {
      state.inputs.clientePwcBrasil.addEventListener('blur', async () => {
        const nome = String(state.inputs.clientePwcBrasil.value || '').trim();
        if (!nome) { setBannerProjeto(null); return; }
        preencherAutoCliente({ nome });
        aplicarClienteNetworkMesmo(); // reflete o nome no Cliente Network quando for "Sim"
      });
    }
    aplicarClienteNetworkMesmo(); // estado inicial
    gridRow([
      lookupFieldCol({ key: 'grupoEconomico', label: 'Grupo Econômico', type: 'lookup', required: true, lookupTipo: 'clientes', datalistTipo: 'clientes', datalistField: 'grupo_economico', onPick: (item) => { if (item && item.grupo_economico) setVal('grupoEconomico', item.grupo_economico); } }),
      field({ key: 'numeroGrupoEconomico', label: 'Número do Grupo Econômico', type: 'text', required: true }),
      field({ key: 'idCluster', label: 'ID Cluster', type: 'text', ph: 'Digite aqui' }),
      field({ key: 'descCluster', label: 'Descrição Cluster', type: 'text', ph: 'Digite aqui' }),
      lookupFieldCol({ key: 'codigoIndustria', label: 'Código da Indústria', type: 'lookup', required: true, lookupTipo: 'clientes' })
    ]);
    gridRow([
      field({ key: 'descIndustria', label: 'Descrição da Indústria', type: 'text', required: true }),
      field({ key: 'contatoNome', label: 'Nome do contato', type: 'text', required: true }),
      field({ key: 'contatoEmail', label: 'E-mail do contato', type: 'text', required: true }),
      field({ key: 'emailContasPagar', label: 'Email Contas a Pagar', type: 'text', required: true }),
      field({ key: 'telContasPagar', label: 'Telefone do Contas a Pagar', type: 'text', required: true })
    ]);

    // =========================================================
    // Seção 3 — Dados do Projeto
    // =========================================================
    section('3. Dados do Projeto');

    // Código do projeto principal: tamborzinho que lista PEPs PRINCIPAIS ATIVOS do banco.
    // Só é habilitado quando "PEP apoio negociado posterior ao principal ativo? = Sim".
    const codProjPrincipal = lookupFieldCol({ key: 'codigoProjetoPrincipal', label: 'Código do projeto principal', type: 'lookup', lookupTipo: 'projetos', datalistTipo: 'projetos', datalistField: 'codigo', ph: 'Ex: PC.001.000XXXX-B.001' });
    function setCodProjPrincipalHabilitado(on) {
      const inp = codProjPrincipal.querySelector('input'); if (inp) inp.disabled = !on;
      const drum = codProjPrincipal.querySelector('.ibtn.drum'); if (drum) drum.style.pointerEvents = on ? 'auto' : 'none';
      codProjPrincipal.classList.toggle('locked', !on);
      if (!on && inp) inp.value = '';
    }
    const pepPosteriorSel = field({
      key: 'pepPosteriorAtivo', label: 'PEP apoio negociado posterior ao principal ativo?', type: 'select', required: true, options: SN,
      onChange: (c) => setCodProjPrincipalHabilitado(c.value === 'Sim')
    });
    gridRow([
      pepPosteriorSel,
      codProjPrincipal,
      // Nome do projeto vem EM BRANCO (o solicitante não o envia); operador preenche no padrão
      // corporativo. Botão discreto "Sugerir Padrão PwC" monta NOMECLIENTE_Escopo_FYxx.
      field({ key: 'nomeProjetoPrincipal', label: 'Nome do projeto principal', type: 'text', required: true, ph: 'Ex: NOMECLIENTE_Escopo_FY26', after: el('button', {
        class: 'pt-btn-gray', style: 'margin-top:3px; font-size:10px;', text: '✨ Sugerir Padrão PwC',
        onclick: () => {
          const cli = String(state.inputs.clientePwcBrasil && state.inputs.clientePwcBrasil.value || 'CLIENTE').trim();
          const base = cli.toUpperCase().normalize('NFD').replace(/[^A-Z0-9]+/g, '').slice(0, 14) || 'CLIENTE';
          const sub = String(state.inputs.subLos && state.inputs.subLos.value || 'Escopo').replace(/\s+/g, '');
          const fy = 'FY' + String((new Date().getFullYear() + 1)).slice(-2);
          if (state.inputs.nomeProjetoPrincipal) state.inputs.nomeProjetoPrincipal.value = `${base}_${sub}_${fy}`;
        }
      }) }),
      field({ key: 'recorrente', label: 'Recorrente', type: 'select', required: true, options: SN }),
      field({ key: 'codProjFyAnterior', label: 'Código do Projeto FY Anterior', type: 'text', locked: true })
    ]);
    setCodProjPrincipalHabilitado(false); // inicia bloqueado (habilita só quando pepPosterior=Sim)

    // Opportunity ID com contador 18
    const oppCap = el('div', { class: 'cap', text: '✓ 0/18 caracteres' });
    const oppField = field({
      key: 'opportunityId', label: 'Opportunity ID', type: 'text', required: true,
      onChange: () => { }
    });
    oppField.appendChild(oppCap);
    const oppInput = oppField.querySelector('input');
    oppInput.addEventListener('input', () => {
      const n = oppInput.value.length;
      oppCap.textContent = (n === 18 ? '✓ ' : '✗ ') + n + '/18 caracteres';
      oppCap.className = 'cap ' + (n === 18 ? 'ok' : 'err');
    });

    // Chamado BS Finanças (campo-chave)
    const bsSeal = el('div', { class: 'pt-seal hidden' });
    const bsCol = lookupFieldCol({
      key: 'chamadoBsFinancas', label: 'Chamado BS Finanças', type: 'lookup', lookupTipo: 'chamados', ph: '7 dígitos',
      onPick: (item, input) => { input.value = item.protocolo; validarChamado(item.protocolo); },
      after: bsSeal
    });
    const bsInput = state.inputs.chamadoBsFinancas;
    async function validarChamado(val) {
      const p = String(val || '').trim();
      bsInput.value = p;
      if (!p) { bsSeal.classList.add('hidden'); state.protocolo = null; return; }
      try {
        const r = await API.resumoChamado(p);
        if (r.found) {
          state.protocolo = r.protocolo;
          bsSeal.textContent = `✔ Chamado #${r.protocolo} localizado e vinculado (${r.cliente || '—'} - ${r.servico || '—'})`;
          bsSeal.className = 'pt-seal';
        } else {
          state.protocolo = null;
          bsSeal.textContent = '✗ Chamado não localizado.';
          bsSeal.className = 'pt-seal err';
        }
      } catch (e) { bsSeal.classList.add('hidden'); }
    }
    bsInput.addEventListener('blur', () => validarChamado(bsInput.value));
    if (state.protocolo) { bsInput.value = state.protocolo; validarChamado(state.protocolo); }

    gridRow([
      field({ key: 'codProjFyAtual', label: 'Código Do Projeto FY Atual', type: 'text', locked: true }),
      oppField,
      field({ key: 'sigiloso', label: 'Sigiloso', type: 'select', required: true, options: SN }),
      bsCol,
      field({ key: 'possuiAceiteCliente', label: 'Possui aceite do cliente?', type: 'select', required: true, options: SN })
    ]);
    gridRow([
      field({ key: 'aberturaPreProjeto', label: 'Abertura de pré-projeto?', type: 'select', required: true, options: SN }),
      comboField({ key: 'socioProjeto', label: 'Sócio do projeto', required: true, lookupTipo: 'socios', datalistTipo: 'socios', datalistField: 'socio', help: 'Escolha da lista/tamborzinho ou digite um novo nome.', onPick: aplicarCentroCustoLideranca }),
      comboField({ key: 'gerenteProjeto', label: 'Gerente do projeto', required: true, lookupTipo: 'gerentes', datalistTipo: 'gerentes', datalistField: 'gerente', help: 'Escolha da lista/tamborzinho ou digite um novo nome.', onPick: aplicarCentroCustoLideranca }),
      field({ key: 'dadosNotaFiscal', label: 'Dados da nota fiscal', type: 'text', required: true }),
      field({ key: 'despesasIncluidas', label: 'Despesas incluídas?', type: 'select', required: true, options: SN })
    ]);
    gridRow([
      field({ key: 'desativarBitributacao', label: 'Desativar bitributação', type: 'select', locked: true, options: ['Não', 'Sim'], cap: 'Bloqueado (somente Admin e status permitido)' }),
      field({ key: 'overrun', label: 'Overrun', type: 'select', required: true, options: ['N/A', 'Sim', 'Não'], help: 'Indica se o projeto está em overrun (estouro de orçamento).' }),
      field({ key: 'atualizacaoBsaOverrun', label: 'Atualização BSA/Overrun?', type: 'select', required: true, options: SN, help: 'Atualização do Budget Spending Authorization / Overrun.' }),
      field({ key: 'perfilProjeto', label: 'Perfil do projeto - PC ou PI', type: 'select', required: true, options: ['PC', 'PI'], help: 'PC = Projeto Cobrável; PI = Projeto Interno.' }),
      field({ key: 'localPrestacao', label: 'Local prestação de serviço', type: 'select', required: true, options: CIDADES_PWC })
    ]);
    const duracaoField = field({ key: 'duracaoTotal', label: 'Duração total do projeto', type: 'text', locked: true, cap: 'meses (automático)' });
    const inicioField = field({ key: 'expectativaInicio', label: 'Expectativa início do projeto', type: 'date', required: true, onChange: calcDuracao });
    const terminoField = field({ key: 'expectativaTermino', label: 'Expectativa término do projeto', type: 'date', required: true, onChange: calcDuracao });
    function calcDuracao() {
      const ini = state.inputs.expectativaInicio.value, fim = state.inputs.expectativaTermino.value;
      if (ini && fim) {
        const d1 = new Date(ini), d2 = new Date(fim);
        const m = Math.max(0, (d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth()));
        const dias = Math.max(0, Math.round((d2 - d1) / 86400000));
        state.inputs.duracaoTotal.value = `${m} ${m === 1 ? 'mês' : 'meses'} (${dias} dias)`;
      }
    }
    gridRow([
      inicioField, terminoField, duracaoField,
      field({ key: 'chargeCode', label: 'Charge Code', type: 'text' }),
      field({ key: 'modContratacaoImpostos', label: 'Mod. de contratação impostos incluídos?', type: 'select', required: true, options: SN })
    ]);
    const valorPropField = field({ key: 'valorProposta', label: 'Valor da proposta', type: 'money', required: true, ph: 'R$ 0,00' });
    gridRow([valorPropField, el('div'), el('div'), el('div'), el('div')]);

    // =========================================================
    // Seção 4 — Dados do Elemento PEP (repetível)
    // =========================================================
    section('4. Dados do Elemento PEP');
    const pepContainer = el('div');
    main.appendChild(pepContainer);
    const addPepBtn = el('button', { class: 'pt-add-pep', text: '+ Adicionar um elemento PEP', onclick: () => addPep() });
    main.appendChild(addPepBtn);

    function addPep() {
      const idx = state.pepCount;
      state.pepCount++;
      const block = el('div', { class: 'pt-pep-block' });
      block.appendChild(el('div', { class: 'pt-pep-head', text: 'Elemento PEP ' + idx }));
      const pre = 'pep' + idx + '_';
      const pepField = (f) => { f.key = pre + f.key; return field(f); };
      const pepLookup = (f) => { f.key = pre + f.key; return lookupFieldCol(f); };
      const kEmp = pre + 'empresa', kEsc = pre + 'escritorio';

      // Cross-fill Empresa <-> Escritório dentro deste PEP (mesma estrutura oficial).
      function pepPopularEscritorios(empresaValor, escritorioDesejado) {
        const sel = state.inputs[kEsc]; if (!sel) return;
        const atual = escritorioDesejado || sel.value;
        const lista = escritoriosDaEmpresa(empresaValor);
        sel.innerHTML = '';
        lista.forEach(o => sel.appendChild(el('option', { value: o, text: o })));
        if (atual && lista.includes(atual)) sel.value = atual;
        else if (atual && prefixoDoEscritorio(atual)) {
          const sigla = atual.replace(/^(PWCSC|PWCAI|PWCAC|PWCRV|PWCCP)\s+/i, '');
          const pref = prefixoDaEmpresa(empresaValor);
          const equiv = pref ? pref + ' ' + sigla : null;
          if (equiv && lista.includes(equiv)) sel.value = equiv;
        }
      }
      function pepOnEscritorioChange(sel) {
        const pref = prefixoDoEscritorio(sel.value); if (!pref) return;
        const emp = empresaDoPrefixo(pref), empSel = state.inputs[kEmp];
        if (emp && empSel && empSel.value !== emp) setSelectTolerante(empSel, emp);
      }

      block.appendChild(el('div', { class: 'pt-grid5' }, [
        pepField({ key: 'los', label: 'LoS', type: 'select', options: ['TAX', 'ASSURANCE', 'ADVISORY'] }),
        pepField({ key: 'subLos', label: 'SubLoS', type: 'select', options: ['TAX TAXES', 'TAX TLS'] }),
        pepField({ key: 'bu', label: 'BU', type: 'select', options: ['Tax Consulting', 'Audit'] }),
        selectDrumField({
          key: kEmp, label: 'Empresa', options: EMPRESAS_PWC, lookupTipo: 'empresas',
          onChange: (sel) => pepPopularEscritorios(sel.value),
          onPick: (item, sel) => { const v = item.empresa || item.__display || item.nome; if (v) { setSelectTolerante(sel, v); pepPopularEscritorios(sel.value); } }
        }),
        selectDrumField({
          key: kEsc, label: 'Escritório', options: escritoriosDaEmpresa(EMPRESAS_PWC[0]), lookupTipo: 'escritorios',
          onChange: pepOnEscritorioChange,
          onPick: (item, sel) => {
            const esc = item.escritorio || item.__display || item.nome, emp = item.empresa, empSel = state.inputs[kEmp];
            if (emp && empSel) { setSelectTolerante(empSel, emp); pepPopularEscritorios(emp, esc); }
            else { setSelectTolerante(sel, esc); pepOnEscritorioChange(sel); }
          }
        })
      ]));
      // inicializa o filtro deste PEP
      setTimeout(() => pepPopularEscritorios(state.inputs[kEmp] ? state.inputs[kEmp].value : ''), 0);
      block.appendChild(el('div', { class: 'pt-grid5' }, [
        pepField({ key: 'despesasIncluidas', label: 'Despesas Incluídas', type: 'select', options: SN }),
        pepLookup({ key: 'socioPep', label: 'Sócio PEP', type: 'lookup', lookupTipo: 'socios' }),
        pepLookup({ key: 'gerentePep', label: 'Gerente PEP', type: 'lookup', lookupTipo: 'gerentes' }),
        pepField({ key: 'secondOwner', label: 'Second Owner', type: 'text' }),
        pepField({ key: 'fiscalYear', label: 'Fiscal Year', type: 'text', cap: '✓ Ano válido', capCls: 'ok' })
      ]));
      block.appendChild(el('div', { class: 'pt-grid5' }, [
        pepField({ key: 'codPepFyAtual', label: 'Código PEP FY Atual', type: 'text', locked: true }),
        pepField({ key: 'servicoReferido', label: 'Serviço Referido?', type: 'select', options: SN }),
        pepField({ key: 'entidadeRefere', label: 'Entidade que refere', type: 'text' }),
        pepLookup({ key: 'centroCusto', label: 'Centro de custo', type: 'lookup', lookupTipo: 'centrosCusto', datalistTipo: 'centrosCusto', datalistField: 'nome' }),
        pepField({ key: 'nomePep', label: 'Nome do PEP', type: 'text' })
      ]));
      const proBonoField = pepField({ key: 'percentualProBono', label: 'Percentual pro bono', type: 'number', ph: '1-100', cap: 'N/A (apenas se Sub type job = Pro Bono)' });
      const proBonoInput = proBonoField.querySelector('input');
      proBonoInput.disabled = true; proBonoInput.min = '1'; proBonoInput.max = '100'; // só habilita quando Sub type job = Pro Bono
      block.appendChild(el('div', { class: 'pt-grid5' }, [
        pepField({ key: 'produto', label: 'Produto', type: 'text' }),
        pepField({
          key: 'subTypeJob', label: 'Sub type job', type: 'select', options: ['Standard', 'Pro Bono', 'Fixed Fee'],
          onChange: (c) => { const pb = c.value === 'Pro Bono'; proBonoInput.disabled = !pb; if (!pb) proBonoInput.value = ''; }
        }),
        proBonoField,
        pepField({ key: 'cpi', label: 'É trabalho de CP&I?', type: 'select', options: SN }),
        pepField({ key: 'receitaBruta', label: 'Receita Bruta', type: 'text', locked: true, cap: 'calculado' })
      ]));
      block.appendChild(el('div', { class: 'pt-grid5' }, [
        pepField({ key: 'oppLineItem', label: 'OPP Line Item', type: 'text', cap: '✓ OK', capCls: 'ok', help: 'Linha de item da oportunidade no Salesforce.' }),
        el('div'), el('div'), el('div'), el('div')
      ]));
      if (idx > 1) {
        block.appendChild(el('button', { class: 'pt-btn-white', text: '🗑 Remover Elemento PEP ' + idx, onclick: () => block.remove() }));
      }
      pepContainer.appendChild(block);
    }
    addPep(); // PEP 1

    // =========================================================
    // Seção 5 — Distribuição de Horas
    // =========================================================
    section('5. Distribuição de Horas');

    // Barra de atalho: importar as horas "Para" de um chamado de Redistribuição do PEP.
    const importBar = el('div', { class: 'pt-auto-bar', style: 'margin:2px 0 8px;' }, [
      el('span', { style: 'color:#6B7280; font-size:12px;', text: 'Redistribuição:' }),
      el('input', { type: 'text', id: 'pt-import-chamado', placeholder: 'Protocolo do chamado 05 (7 dígitos)', style: 'height:30px; border:1px solid #D1D5DB; border-radius:4px; padding:0 8px; width:240px;' }),
      el('button', { class: 'pt-btn-gray', text: '📥 Importar Horas de Chamado / Redistribuição', onclick: () => importarHorasChamado() })
    ]);
    main.appendChild(importBar);

    // Importa a coluna "Para" (14 níveis) do chamado de Redistribuição e recalcula na hora.
    async function importarHorasChamado() {
      const inp = importBar.querySelector('#pt-import-chamado');
      const prot = String((inp && inp.value || state.protocolo || '').toString()).trim();
      if (!prot) { toast('Informe o protocolo do chamado de Redistribuição.', 'err'); return; }
      try {
        const plano = await API.redistribuicaoChamado(prot);
        if (!plano || !Array.isArray(plano.linhas)) { toast('Chamado sem plano de redistribuição.', 'err'); return; }
        let aplicadas = 0;
        plano.linhas.forEach(l => {
          const row = (state.hoursRows || []).find(r => r.cat === l.categoria);
          if (row && l.para != null) { row.horasInput.value = l.para; aplicadas++; }
        });
        recalcHoras();
        toast(`Horas importadas do chamado #${prot} (${aplicadas} categorias). Revise e clique em Salvar.`, 'ok');
      } catch (e) { toast('Erro ao importar: ' + e.message, 'err'); }
    }

    const hoursTable = el('table', { class: 'pt-hours' });
    hoursTable.appendChild(el('thead', {}, [el('tr', {}, ['Categoria do profissional', 'Horas', 'Taxa de custo', 'Taxa de venda', 'Custo CEM (R$)', 'Preço sugerido (R$)'].map(h => el('th', { text: h })))]));
    const hoursBody = el('tbody');
    const hoursRows = [];
    state.hoursRows = hoursRows;   // exposto para salvar/hidratar (horas_json)
    CATEGORIAS.forEach(([cat, custo, venda]) => {
      const horasInput = el('input', { type: 'number', value: '0', min: '0' });
      const custoCem = el('td', { text: fmtBRL(0) });
      const precoSug = el('td', { text: fmtBRL(0) });
      horasInput.addEventListener('input', recalcHoras);
      const tr = el('tr', {}, [
        el('td', { text: cat }),
        el('td', {}, [horasInput]),
        el('td', { text: fmtBRL(custo) }),
        el('td', { text: fmtBRL(venda) }),
        custoCem, precoSug
      ]);
      hoursRows.push({ cat, custo, venda, horasInput, custoCem, precoSug });
      hoursBody.appendChild(tr);
    });
    hoursTable.appendChild(hoursBody);
    const footHoras = el('td', { text: '0' });
    const footCusto = el('td', { text: fmtBRL(0) });
    const footPreco = el('td', { text: fmtBRL(0) });
    hoursTable.appendChild(el('tfoot', {}, [el('tr', {}, [
      el('td', { text: 'TOTAL' }), footHoras, el('td', { text: '' }), el('td', { text: '' }), footCusto, footPreco
    ])]));
    main.appendChild(hoursTable);
    const resumoHoras = el('div', { style: 'margin-top:6px; font-weight:700;' });
    main.appendChild(resumoHoras);

    function recalcHoras() {
      let totH = 0, totC = 0, totP = 0;
      hoursRows.forEach(r => {
        const h = Number(r.horasInput.value) || 0;
        const c = h * r.custo, p = h * r.venda;
        r.custoCem.textContent = fmtBRL(c);
        r.precoSug.textContent = fmtBRL(p);
        totH += h; totC += c; totP += p;
      });
      footHoras.textContent = totH;
      footCusto.textContent = fmtBRL(totC);
      footPreco.textContent = fmtBRL(totP);
      state.totalHoras = totH;
      state.honorarioBruto = totP;
      state.taxaMedia = totH > 0 ? totP / totH : 0;
      resumoHoras.textContent = `Honorário Bruto: ${fmtBRL(totP)} | Total de Horas: ${totH} | Taxa média: ${fmtBRL(state.taxaMedia)}`;
      // reflete em seção 6
      if (state.inputs.honorarioBrutoFat) state.inputs.honorarioBrutoFat.value = fmtBRL(totP);
      if (state.inputs.qtdTotalHoras) state.inputs.qtdTotalHoras.value = totH;
      if (state.inputs.taxaMediaProjeto) state.inputs.taxaMediaProjeto.value = fmtBRL(state.taxaMedia);
      // Receita Bruta (por elemento PEP) em TEMPO REAL = total do Preço sugerido das 14 categorias.
      Object.keys(state.inputs).forEach(k => { if (/_receitaBruta$/.test(k) && state.inputs[k]) state.inputs[k].value = fmtBRL(totP); });
      recalcParcelasTotal();
    }

    // =========================================================
    // Seção 6 — Faturamento e Recebimento
    // =========================================================
    section('6. Faturamento e Recebimento');
    gridRow([
      field({ key: 'prazoPagamentoDias', label: 'Prazo do pagamento (dias)', type: 'number', onChange: () => recalcParcelas() }),
      field({ key: 'ultimaParcelaEntrega', label: 'Última parcela atrelada à entrega?', type: 'select', options: SN }),
      field({ key: 'operacaoRiscoSacado', label: 'Operação risco sacado?', type: 'select', options: SN, help: 'Antecipação de recebíveis / risco sacado.' }),
      field({ key: 'taxaRiscoSacado', label: 'Taxa Risco Sacado', type: 'text', ph: 'Ex: 0,50%' }),
      field({ key: 'honorarioBrutoFat', label: 'Honorário Bruto', type: 'text', locked: true })
    ]);
    gridRow([
      field({ key: 'clientePagador', label: 'Cliente pagador', type: 'text' }),
      field({ key: 'moedaFaturamento', label: 'Moeda faturamento', type: 'select', required: true, options: ['BRL', 'USD', 'EUR'] }),
      field({ key: 'taxaCambio', label: 'Taxa (obrigatório)', type: 'text', ph: 'câmbio' }),
      field({ key: 'honorarioMoedaEstrangeira', label: 'Honorário Bruto em moeda estrangeira', type: 'text', locked: true, cap: 'calculado' }),
      field({ key: 'faturamentoMoedaEstrangeira', label: 'Faturamento em Moeda Estrangeira', type: 'select', options: SN })
    ]);
    gridRow([
      field({ key: 'dataInicioProjeto', label: 'Data de início do projeto', type: 'date', onChange: () => recalcParcelas() }),
      field({ key: 'dataFimProjeto', label: 'Data de fim do projeto', type: 'date', onChange: () => recalcParcelas() }),
      field({ key: 'qtdTotalHoras', label: 'Quantidade total de horas', type: 'text', locked: true }),
      field({ key: 'taxaMediaProjeto', label: 'Taxa média do projeto', type: 'text', locked: true, cap: 'calculado' }),
      el('div')
    ]);

    // Barra de automação de parcelas
    const qtdParcelasSel = el('select', { style: 'height:34px; border:1px solid #D1D5DB; border-radius:4px;' });
    for (let i = 1; i <= 24; i++) qtdParcelasSel.appendChild(el('option', { value: String(i), text: String(i) }));
    main.appendChild(el('div', { class: 'pt-auto-bar' }, [
      el('span', { text: 'Quantidade de Parcelas:' }),
      qtdParcelasSel,
      el('button', { class: 'pt-btn-orange', text: '⚡ Gerar Parcelas Automaticamente', onclick: () => gerarParcelas(Number(qtdParcelasSel.value)) }),
      el('button', { class: 'pt-btn-gray', text: '+ Adicionar Parcela', onclick: () => addParcela() })
    ]));

    // Tabela de parcelas (cabeçalho laranja)
    const parcCols = ['Parcela', 'Já faturada', 'Emissão', 'Vencimento', 'Prazo pgto (meses)', 'Vlr líq. ACCA', 'Valor Bruto', 'Recebimento', 'Prev. WIP', 'Horas x Mês', 'Saldo/WP cov.', 'Custo fin.', 'Saldo Total', '% (fat)', 'Total unc.', 'Time unc.', 'Ação'];
    const parcTable = el('table', { class: 'pt-parcelas' });
    parcTable.appendChild(el('thead', {}, [el('tr', {}, parcCols.map(h => el('th', { text: h })))]));
    const parcBody = el('tbody');
    parcTable.appendChild(parcBody);
    main.appendChild(parcTable);

    const parcTotalBar = el('div', { class: 'pt-parcel-total' });
    main.appendChild(parcTotalBar);

    function taxaRiscoNum() {
      const op = state.inputs.operacaoRiscoSacado.value;
      if (op !== 'Sim') return 0;
      return (parseFloat(String(state.inputs.taxaRiscoSacado.value).replace('%', '').replace(',', '.')) || 0) / 100;
    }

    // Representação de uma parcela como objeto + linha de UI
    function makeParcelaRow(p) {
      const jaFat = el('input', { type: 'checkbox' }); jaFat.checked = !!p.jaFaturada;
      const emissao = el('input', { type: 'date', value: p.emissao || '' });
      const vencimento = el('input', { type: 'date', value: p.vencimento || '' });
      const prazoMeses = el('td', { text: String(p.prazoMeses || 0) });
      const acca = el('input', { type: 'text', value: fmtBRL(p.acca || 0) });
      const valorBruto = el('input', { type: 'text', value: fmtBRL(p.valorBruto || 0) });
      const recebimento = el('input', { type: 'date', value: p.recebimento || '' });
      const prevWip = el('td', { text: fmtBRL(p.prevWip || 0) });
      const horasMes = el('td', { text: (p.horasMes || 0).toFixed(1) });
      const saldoWp = el('td', { text: fmtBRL(p.saldoWp || 0) });
      const custoFin = el('td', { text: fmtBRL(p.custoFin || 0) });
      const saldoTotal = el('td', { text: fmtBRL(p.saldoTotal || 0) });
      const pct = el('input', { type: 'text', value: (p.pct || 0).toFixed(2) });
      const totalUnc = el('td', { text: fmtBRL(p.totalUnc || 0) });
      const timeUnc = el('td', { text: fmtBRL(p.timeUnc || 0) });

      p._ui = { jaFat, emissao, vencimento, prazoMeses, acca, valorBruto, recebimento, prevWip, horasMes, saldoWp, custoFin, saldoTotal, pct, totalUnc, timeUnc };

      const prazoDias = Number(state.inputs.prazoPagamentoDias.value) || 0;
      emissao.addEventListener('change', () => { p.emissao = emissao.value; applyPrazo(p, prazoDias); recalcParcelasTotal(); syncRow(p); });
      pct.addEventListener('input', () => { p.pct = parseFloat(pct.value.replace(',', '.')) || 0; p.valorBruto = state.honorarioBruto * p.pct / 100; p.acca = p.valorBruto * 0.8585; syncRow(p); recalcParcelasTotal(); });
      valorBruto.addEventListener('blur', () => { p.valorBruto = parseBRL(valorBruto.value); p.pct = state.honorarioBruto ? (p.valorBruto / state.honorarioBruto) * 100 : 0; p.acca = p.valorBruto * 0.8585; syncRow(p); recalcParcelasTotal(); });
      acca.addEventListener('blur', () => { p.acca = parseBRL(acca.value); syncRow(p); });
      jaFat.addEventListener('change', () => { p.jaFaturada = jaFat.checked; recalcParcelasTotal(); });

      const trash = el('span', { class: 'trash', title: 'Remover parcela', text: '🗑', onclick: () => { const i = state.parcelas.indexOf(p); if (i >= 0) state.parcelas.splice(i, 1); renderParcelas(); } });

      return el('tr', {}, [
        el('td', { text: String(p.numero) }),
        el('td', {}, [jaFat]),
        el('td', {}, [emissao]),
        el('td', {}, [vencimento]),
        prazoMeses,
        el('td', {}, [acca]),
        el('td', {}, [valorBruto]),
        el('td', {}, [recebimento]),
        prevWip, horasMes, saldoWp, custoFin, saldoTotal,
        el('td', {}, [pct]),
        totalUnc, timeUnc,
        el('td', {}, [trash])
      ]);
    }

    function syncRow(p) {
      if (!p._ui) return;
      p._ui.acca.value = fmtBRL(p.acca || 0);
      p._ui.valorBruto.value = fmtBRL(p.valorBruto || 0);
      p._ui.vencimento.value = p.vencimento || '';
      p._ui.recebimento.value = p.recebimento || '';
      p._ui.prazoMeses.textContent = String(p.prazoMeses || 0);
      p._ui.prevWip.textContent = fmtBRL(p.prevWip || 0);
      p._ui.horasMes.textContent = (p.horasMes || 0).toFixed(1);
      p._ui.saldoWp.textContent = fmtBRL(p.saldoWp || 0);
      p._ui.custoFin.textContent = fmtBRL(p.custoFin || 0);
      p._ui.saldoTotal.textContent = fmtBRL(p.saldoTotal || 0);
      p._ui.pct.value = (p.pct || 0).toFixed(2);
      p._ui.totalUnc.textContent = fmtBRL(p.totalUnc || 0);
      p._ui.timeUnc.textContent = fmtBRL(p.timeUnc || 0);
    }

    function applyPrazo(p, dias) {
      if (!p.emissao) return;
      const base = new Date(p.emissao);
      const venc = new Date(base.getTime()); venc.setDate(venc.getDate() + dias);
      p.vencimento = venc.toISOString().slice(0, 10);
      p.recebimento = p.vencimento;
      p.prazoMeses = Math.round(dias / 30);
    }

    function addMonths(dateStr, m) {
      const d = new Date(dateStr); d.setMonth(d.getMonth() + m); return d.toISOString().slice(0, 10);
    }

    function gerarParcelas(n) {
      n = n || 1;
      state.parcelas = [];
      const ini = state.inputs.dataInicioProjeto.value || state.inputs.expectativaInicio.value;
      const fim = state.inputs.dataFimProjeto.value || state.inputs.expectativaTermino.value;
      const ultimaEntrega = state.inputs.ultimaParcelaEntrega.value === 'Sim';
      const dias = Number(state.inputs.prazoPagamentoDias.value) || 0;
      const hb = state.honorarioBruto;
      const totH = state.totalHoras;
      const taxaRisco = taxaRiscoNum();

      let acumuladoPct = 0, acumuladoBruto = 0, acumuladoRealizado = 0;
      for (let i = 1; i <= n; i++) {
        const p = { numero: i, jaFaturada: false };
        // Emissão
        if (!ini) p.emissao = '';
        else if (n === 1) p.emissao = (ultimaEntrega && fim) ? fim : ini;
        else {
          // distribui mensalmente entre início e fim
          if (i === n && ultimaEntrega && fim) p.emissao = fim;
          else p.emissao = addMonths(ini, i - 1);
        }
        applyPrazo(p, dias);
        // percentual
        let pct = 100 / n;
        if (i === n) pct = 100 - acumuladoPct; // ajusta última
        pct = Math.round(pct * 100) / 100;
        acumuladoPct += pct;
        p.pct = pct;
        // valor bruto
        let vb = Math.round(hb * pct / 100 * 100) / 100;
        if (i === n) vb = Math.round((hb - acumuladoBruto) * 100) / 100;
        acumuladoBruto += vb;
        p.valorBruto = vb;
        p.acca = Math.round(vb * 0.8585 * 100) / 100;
        p.horasMes = totH / n;
        // acumulados faturado vs realizado
        const realizado = hb / n; // realização linear estimada
        acumuladoRealizado += realizado;
        p.prevWip = Math.round((acumuladoRealizado - acumuladoBruto) * 100) / 100;
        p.saldoWp = Math.round((hb - acumuladoBruto) * 100) / 100;
        p.custoFin = Math.round(vb * taxaRisco * 100) / 100;
        p.saldoTotal = Math.round((p.saldoWp - p.custoFin) * 100) / 100;
        p.totalUnc = Math.round((hb - acumuladoBruto) * 100) / 100;
        p.timeUnc = Math.round((p.totalUnc) * (totH ? 1 : 0) * 100) / 100;
        state.parcelas.push(p);
      }
      renderParcelas();
    }

    function addParcela() {
      const num = state.parcelas.length + 1;
      const p = { numero: num, jaFaturada: false, pct: 0, valorBruto: 0, acca: 0, emissao: '', vencimento: '', recebimento: '', prazoMeses: 0, horasMes: 0, prevWip: 0, saldoWp: 0, custoFin: 0, saldoTotal: 0, totalUnc: 0, timeUnc: 0 };
      state.parcelas.push(p);
      renderParcelas();
    }

    function renderParcelas() {
      parcBody.innerHTML = '';
      state.parcelas.forEach((p, i) => { p.numero = i + 1; parcBody.appendChild(makeParcelaRow(p)); });
      recalcParcelasTotal();
    }

    function recalcParcelasTotal() {
      let somaPct = 0, somaBruto = 0;
      state.parcelas.forEach(p => { somaPct += (p.pct || 0); somaBruto += (p.valorBruto || 0); });
      somaPct = Math.round(somaPct * 100) / 100;
      state.somaPercentual = somaPct;
      if (Math.abs(somaPct - 100) < 0.001 || state.parcelas.length === 0) {
        parcTotalBar.className = 'pt-parcel-total ok';
        parcTotalBar.textContent = `✔ Total das Parcelas: ${somaPct.toFixed(2)}% | ${fmtBRL(somaBruto)}`;
      } else {
        parcTotalBar.className = 'pt-parcel-total err';
        parcTotalBar.textContent = `⚠ Total das Parcelas: ${somaPct.toFixed(2)}% | diferença de ${(100 - somaPct).toFixed(2)}% | ${fmtBRL(somaBruto)}`;
      }
    }
    recalcParcelasTotal();

    // =========================================================
    // Rodapé — Resumo do Projeto + ações
    // =========================================================
    section('Resumo do Projeto');

    function collectData() {
      const data = {};
      for (const [k, elm] of Object.entries(state.inputs)) {
        if (!elm) continue;
        if (elm.type === 'checkbox') data[k] = elm.checked;
        else if (elm.dataset && elm.dataset.val != null && elm.type === 'text' && /R\$/.test(elm.value)) data[k] = Number(elm.dataset.val);
        else data[k] = elm.value;
      }
      data.valorProposta = parseBRL(state.inputs.valorProposta.value);
      data.totalHoras = state.totalHoras;
      data.honorarioBruto = state.honorarioBruto;
      data.taxaMedia = state.taxaMedia;
      data.somaPercentual = state.somaPercentual || 0;
      // Grade de esforço COMPLETA (persistida e re-hidratada): categoria, horas, rates e totais por linha.
      data.horas_json = (state.hoursRows || []).map(r => ({
        categoria: r.cat,
        horas: Number(r.horasInput.value) || 0,
        rate_custo: r.custo,
        rate_venda: r.venda,
        custo_total: (Number(r.horasInput.value) || 0) * r.custo,
        honorario_linha: (Number(r.horasInput.value) || 0) * r.venda
      }));
      data.parcelas = state.parcelas.map(p => ({
        numero: p.numero, jaFaturada: p.jaFaturada, emissao: p.emissao, vencimento: p.vencimento,
        recebimento: p.recebimento, prazoMeses: p.prazoMeses, pct: p.pct, valorBruto: p.valorBruto,
        acca: p.acca, horasMes: p.horasMes, prevWip: p.prevWip, saldoWp: p.saldoWp, custoFin: p.custoFin,
        saldoTotal: p.saldoTotal, totalUnc: p.totalUnc, timeUnc: p.timeUnc
      }));
      return data;
    }

    async function salvarRascunho(silent) {
      try {
        const out = await API.savePricing({ id: state.id || undefined, protocolo: state.protocolo || null, status: state.status === 'Aprovada' ? 'Aprovada' : 'Rascunho', data: collectData() });
        if (out.id) state.id = out.id;
        if (state.status !== 'Aprovada') setStatus('Rascunho');
        setSavedLine('Rascunho salvo em ' + new Date().toLocaleString('pt-BR') + ' (#' + state.id + ').');
        if (!silent) toast('Rascunho salvo (#' + state.id + ').', 'ok');
        return out.id;
      } catch (e) { toast('Erro ao salvar: ' + e.message, 'err'); throw e; }
    }

    // Campos AUTOMÁTICOS / somente leitura — nunca entram na validação que barra o usuário.
    const CAMPOS_AUTOMATICOS = new Set([
      'clienteNetworkMesmo', 'municipioClientePagador', 'codProjFyAnterior', 'codProjFyAtual',
      'duracaoTotal', 'desativarBitributacao', 'honorarioBruto', 'honorarioBrutoMoedaEstr',
      'quantidadeTotalHoras', 'taxaMediaProjeto', 'receitaBruta', 'clientePagador'
    ]);
    function ehAutomatico(key, elm) {
      if (CAMPOS_AUTOMATICOS.has(key)) return true;
      if (!elm) return false;
      return elm.disabled === true || elm.readOnly === true ||
        (elm.closest && elm.closest('.pt-field.locked'));
    }

    // Autopreenche silenciosamente qualquer dependente ainda vazio (nunca barra o fluxo).
    function autoPreencherPendentes() {
      const nome = String(state.inputs.clientePwcBrasil && state.inputs.clientePwcBrasil.value || '').trim();
      const def = (key, val) => { const e = state.inputs[key]; if (e && (!e.value || e.value === 'Automático' || e.value === 'Selecione')) e.value = val; };
      if (nome) {
        def('clienteNetworkMesmo', 'Sim');
        def('municipioClientePagador', 'São Paulo - SP');
        def('clienteInterTerritory', 'Não');
        def('grupoEconomico', 'Grupo ' + nome.split(' ')[0]);
        def('numeroGrupoEconomico', 'GE-00001');
        def('descIndustria', 'Serviços Profissionais');
        def('codigoIndustria', 'IND-001');
        def('clientePagador', nome);
      }
      try { recalcHoras(); } catch (_) {}
    }

    function missingRequired() {
      const miss = [];
      state.required.forEach(r => {
        const elm = state.inputs[r.key];
        if (!elm) return;
        if (ehAutomatico(r.key, elm)) return; // ignora automáticos/somente leitura
        const v = String(elm.value || '').trim();
        if (!v || v === 'Selecione' || v === 'Automático') miss.push(r.label);
      });
      return miss;
    }

    async function enviarAprovacao() {
      // 0) autopreenche os automáticos pendentes ANTES de validar/salvar
      autoPreencherPendentes();
      // 1) salva primeiro
      try { await salvarRascunho(true); } catch (e) { return; }
      // 2) valida APENAS campos editáveis pelo operador
      const miss = missingRequired();
      if (miss.length) { alert('Preencha os campos obrigatórios:\n\n- ' + miss.join('\n- ')); toast('Campos obrigatórios pendentes.', 'err'); return; }
      // 3) exige chamado válido
      if (!state.protocolo) { alert('Vincule um Chamado BS Finanças válido antes de enviar para aprovação.'); toast('Chamado BS Finanças não vinculado.', 'err'); return; }
      try {
        await API.savePricing({ id: state.id, protocolo: state.protocolo, status: 'Em revisão', data: collectData() });
        setStatus('Em revisão');
        await API.aprovarPricing(state.id);
        setStatus('Aprovada');
        await exibirPepFyAtual();
        toast('Pricing Tool aprovada', 'ok');
      } catch (e) { toast('Erro ao aprovar: ' + e.message, 'err'); }
    }

    // Exibe o "Código PEP FY Atual" (PC.[COD].000XXXX-B.001) após salvar/aprovar:
    // usa o PEP REAL do chamado vinculado (se já concluído) ou gera um preview coerente com a
    // Empresa Contratada selecionada. Preenche o campo do projeto e dos elementos PEP.
    async function exibirPepFyAtual() {
      let pep = null;
      // 1) PEP real do projeto ativo deste cliente (gravado na abertura do chamado 02).
      try {
        const nome = String(state.inputs.clientePwcBrasil && state.inputs.clientePwcBrasil.value || '').trim();
        if (nome) { const a = await API.clienteProjetoAtivo(nome); if (a && a.found && a.codigoPep) pep = a.codigoPep; }
      } catch (_) {}
      // 2) preview coerente com a Empresa Contratada (prefixo do código) quando ainda não há PEP real.
      if (!pep) {
        const emp = String(state.inputs.empresaContratada && state.inputs.empresaContratada.value || '');
        const cod = (emp.match(/\b(\d{4})\b/) || [])[1] || '0008';
        const pref = cod.replace(/^0+/, '').padStart(3, '0').slice(-3);
        const perfil = /PI/i.test(String(state.inputs.perfilProjeto && state.inputs.perfilProjeto.value || 'PC')) ? 'PI' : 'PC';
        const rand = 1000 + Math.floor(Math.random() * 9000);
        pep = `${perfil}.${pref}.000${rand}-B.001`;
      }
      if (state.inputs.codProjFyAtual) state.inputs.codProjFyAtual.value = pep;
      Object.keys(state.inputs).forEach(k => { if (/_codPepFyAtual$/.test(k) && state.inputs[k]) state.inputs[k].value = pep; });
      return pep;
    }

    // Salva + Aprova direto no banco (status 'Aprovada'), SEM exigir chamado nem cliente pré-existente.
    // Cliente/projeto novo digitado na mão salva normalmente; a Pricing fica vinculada para o serviço 02.
    async function salvarAprovar() {
      autoPreencherPendentes();
      const miss = missingRequired();
      if (miss.length) { alert('Preencha os campos obrigatórios:\n\n- ' + miss.join('\n- ')); toast('Campos obrigatórios pendentes.', 'err'); return; }
      try {
        const out = await API.savePricing({ id: state.id || undefined, protocolo: state.protocolo || null, status: 'Aprovada', data: collectData() });
        if (out.id) state.id = out.id;
        setStatus('Aprovada');
        const pepFy = await exibirPepFyAtual();
        setSavedLine('Pricing Tool salva e APROVADA em ' + new Date().toLocaleString('pt-BR') + ' (#' + state.id + ')' + (pepFy ? ' — Código PEP FY Atual: ' + pepFy : '') + '.');
        toast('Pricing Tool salva e aprovada! (#' + state.id + ')' + (pepFy ? ' PEP FY: ' + pepFy : ''), 'ok');
      } catch (e) { toast('Erro ao salvar: ' + e.message, 'err'); }
    }

    async function excluir() {
      UI.confirmModal('Excluir', 'Deseja descartar esta Pricing Tool?', async () => {
        try { if (state.id) await API.deletePricing(state.id); } catch (_) {}
        renderForm(root, {}); // limpa o formulário
        toast('Pricing Tool descartada.', 'ok');
      });
    }

    // Salva as horas atuais (mesmo com a Pricing APROVADA) e gera os 2 comprovantes atualizados
    // (.xlsx de redistribuição + PDF espelho da Pricing). Registra a revisão sem travar a edição.
    async function salvarAlteracoesHoras() {
      try {
        // 1) persiste a Pricing com o horas_json atual (preserva o status, inclusive Aprovada).
        const id = await salvarRascunho(true);
        if (!id) { toast('Não foi possível salvar a Pricing Tool.', 'err'); return; }
        // 2) gera os 2 comprovantes a partir das horas salvas (horas "Para" = horas na tela).
        const horasPara = {};
        (state.hoursRows || []).forEach(r => { horasPara[r.cat] = Number(r.horasInput.value) || 0; });
        const out = await API.redistribuirPricing(id, { horasPara, protocolo: state.protocolo || null });
        await exibirPepFyAtual();
        setSavedLine('Horas atualizadas e comprovantes gerados em ' + new Date().toLocaleString('pt-BR') + ' (#' + id + ').');
        const nomes = (out.anexos || []).map(a => a.filename).join(' e ');
        toast('Horas salvas. Comprovantes gerados: ' + (nomes || '2 arquivos') + '.', 'ok');
        // 3) oferece download imediato dos arquivos gerados.
        (out.anexos || []).forEach(a => { if (a.caminho_rel) window.open('/api/pdf/' + a.caminho_rel, '_blank'); });
      } catch (e) { toast('Erro ao salvar alterações: ' + e.message, 'err'); }
    }

    main.appendChild(el('div', { class: 'pt-auto-bar' }, [
      el('button', { class: 'pt-btn-gray', text: 'Salvar Rascunho', onclick: () => salvarRascunho(false) }),
      el('button', { class: 'pt-btn-orange', text: '💾 Salvar Alterações / Atualizar Horas', onclick: salvarAlteracoesHoras }),
      el('button', { class: 'pt-btn-orange', text: 'Salvar / Aprovar Pricing Tool', onclick: salvarAprovar }),
      el('button', { class: 'pt-btn-orange pt-btn-send', text: 'Enviar para aprovação (e-mail)', onclick: enviarAprovacao }),
      el('button', { class: 'pt-btn-white', text: 'Excluir', onclick: excluir })
    ]));

    // inicializa cálculos
    recalcHoras();

    // Carrega dados de uma Pricing Tool salva (Abrir/Editar) de volta no formulário.
    if (loaded && loaded.data) {
      const d = loaded.data;
      for (const [k, v] of Object.entries(d)) {
        const elm = state.inputs[k];
        if (!elm) continue;
        if (elm.type === 'checkbox') { elm.checked = !!v; continue; }
        const vv = (typeof v === 'number' && /valor|honorario/i.test(k)) ? fmtBRL(v) : v;
        if (k === 'escritorioContratado') continue; // tratado após o cross-filter
        if (elm.tagName === 'SELECT') setSelectTolerante(elm, vv); else elm.value = vv;
      }
      // Reconstrói o filtro Empresa -> Escritório com os valores salvos (ordem-independente).
      if (d.empresaContratada && state.inputs.empresaContratada) setSelectTolerante(state.inputs.empresaContratada, d.empresaContratada);
      if (state.inputs.escritorioContratado) popularEscritorios(state.inputs.empresaContratada ? state.inputs.empresaContratada.value : '', d.escritorioContratado);
      if (d.valorProposta != null && state.inputs.valorProposta) state.inputs.valorProposta.value = fmtBRL(d.valorProposta);
      // Re-hidrata a grade de horas por categoria (cada linha volta exatamente como foi digitada).
      if (Array.isArray(d.horas_json) && state.hoursRows) {
        d.horas_json.forEach(h => {
          const row = state.hoursRows.find(r => r.cat === h.categoria);
          if (row) row.horasInput.value = (h.horas != null ? h.horas : 0);
        });
      }
      setSavedLine('Editando Pricing Tool #' + state.id + ' — última atualização ' + (loaded.atualizado_em || '-') + '.');
      try { recalcHoras(); } catch (_) {}
      if (state.status) setStatus(state.status);
    }
  }

  window.Pricing = { render };
})();
