// Lista de Chamados + detalhe + painel de resposta manual via Gmail.
(function () {
  const { el, toast } = UI;

  function fmtDateTime(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function slaInfo(vencIso) {
    if (!vencIso) return { cls: 'green', text: '-' };
    const rem = new Date(vencIso).getTime() - Date.now();
    const mins = rem / 60000;
    let cls = 'green';
    if (rem <= 0) cls = 'red';
    else if (mins <= 3) cls = 'yellow';
    const absMin = Math.floor(Math.abs(rem) / 60000);
    const absSec = Math.floor((Math.abs(rem) % 60000) / 1000);
    const txt = (rem <= 0 ? '-' : '') + String(absMin).padStart(2, '0') + ':' + String(absSec).padStart(2, '0');
    return { cls, text: txt };
  }

  // ---------- Ícones clássicos dos Sinalizadores (SVG 16px) ----------
  const ICO_SINAL = {
    'Tramites Não Lidos': '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M3 2 V15" stroke="#7A4A2A" stroke-width="1.4"/><path d="M3.5 2.5 C6 1 8 4 11 2.5 L13 2 L11.5 6 L13 9.5 C10 11 8 8 3.5 9.5 Z" fill="#E2453C" stroke="#A42A22" stroke-width="0.7"/></svg>',
    'Indicados como Sugestão': '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M2 9 L5 9 L5 15 L2 15 Z" fill="#C98A2B"/><path d="M5 9 L8 3 C9.5 3 9.5 4.5 9 6 L13.5 6 C14.5 6 14.8 7.3 14 8 C14.8 8.6 14.6 9.8 13.6 10 C14.2 10.8 13.8 11.8 12.8 12 C13.2 12.8 12.6 14 11.5 14 L5 14 Z" fill="#F2C24E" stroke="#B88415" stroke-width="0.7"/></svg>',
    'Representado sem Distribuidor': '<svg viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="5" r="3" fill="#F0B07A" stroke="#A86A3A" stroke-width="0.6"/><path d="M4.5 4.5 C5 1.5 11 1.5 11.5 4.5 C10 3.5 6 3.5 4.5 4.5 Z" fill="#8A5A2B"/><path d="M2 15 C2 10.5 4.5 9 8 9 C11.5 9 14 10.5 14 15 Z" fill="#3A6FB8"/></svg>',
    'Dependendo de minha Aprovação': '<svg viewBox="0 0 16 16" width="16" height="16"><circle cx="5" cy="6" r="3.8" fill="#F5C842" stroke="#B08A10" stroke-width="0.8"/><circle cx="4" cy="5" r="1.2" fill="#FFF6C8"/><path d="M8 7.5 L15 14 L13.5 15 L12.5 14 L11.5 15 L10 13.5 L11 12.5 L7 9 Z" fill="#E8B530" stroke="#B08A10" stroke-width="0.6"/></svg>',
    'Dependendo de Aprovação': '<svg viewBox="0 0 16 16" width="16" height="16"><circle cx="5" cy="6" r="3.8" fill="#C9C9C9" stroke="#7F7F7F" stroke-width="0.8"/><circle cx="4" cy="5" r="1.2" fill="#F2F2F2"/><path d="M8 7.5 L15 14 L13.5 15 L12.5 14 L11.5 15 L10 13.5 L11 12.5 L7 9 Z" fill="#B5B5B5" stroke="#7F7F7F" stroke-width="0.6"/></svg>',
    'Minhas Aprovações': '<svg viewBox="0 0 16 16" width="16" height="16"><circle cx="5" cy="6" r="3.8" fill="#F5C842" stroke="#B08A10" stroke-width="0.8"/><path d="M8 7.5 L15 14 L13.5 15 L12.5 14 L11.5 15 L10 13.5 L11 12.5 L7 9 Z" fill="#E8B530" stroke="#B08A10" stroke-width="0.6"/><path d="M9 3 L11 5.2 L15 1" fill="none" stroke="#2E9E3E" stroke-width="1.8"/></svg>',
    'Chamados reprovados': '<svg viewBox="0 0 16 16" width="16" height="16"><circle cx="5" cy="6" r="3.8" fill="#F5C842" stroke="#B08A10" stroke-width="0.8"/><path d="M8 7.5 L15 14 L13.5 15 L12.5 14 L11.5 15 L10 13.5 L11 12.5 L7 9 Z" fill="#E8B530" stroke="#B08A10" stroke-width="0.6"/><path d="M9.5 1.5 L14.5 6.5 M14.5 1.5 L9.5 6.5" stroke="#D62A1E" stroke-width="1.8"/></svg>'
  };
  const ICO_IR = '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M4 2 L13 8 L4 14 Z" fill="#F2B530" stroke="#B5800F" stroke-width="0.8"/></svg>';
  const ICO_SINALIZADORES = '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M1 4 H6 L7.5 5.5 H15 V14 H1 Z" fill="#6FA8DC" stroke="#2E6DA4" stroke-width="0.8"/><path d="M3 6 H10 L13 8 L10 10 H3 Z" fill="#E2453C"/></svg>';

  // Contadores dos Sinalizadores a partir dos chamados do banco.
  function contadores(rows) {
    const abertos = rows.filter(r => r.status === 'Aberto').length;
    const concl = rows.filter(r => r.status === 'Concluído').length;
    const canc = rows.filter(r => r.status === 'Cancelado').length;
    return {
      'Tramites Não Lidos': abertos, 'Indicados como Sugestão': 0, 'Representado sem Distribuidor': 0,
      'Dependendo de minha Aprovação': 0, 'Dependendo de Aprovação': 0, 'Minhas Aprovações': concl, 'Chamados reprovados': canc
    };
  }

  // Menu lateral clássico (Menu de Opções) — usado na Lista e no Chamado Aberto.
  function menuLateral(rows, onIr) {
    const cont = contadores(rows || []);
    const irInput = el('input', { type: 'text', class: 'ms-ir-input', placeholder: 'Nº do chamado' });
    const irBox = el('div', { class: 'ms-ir-box', style: 'display:none;' }, [
      irInput, el('button', { class: 'btn btn-classic', text: 'Ir', onclick: () => { const p = irInput.value.trim(); if (p) onIr(p); } })
    ]);
    irInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && irInput.value.trim()) onIr(irInput.value.trim()); });
    const togIr = el('span', { class: 'ms-tog', text: '+' });
    const itemIr = el('div', { class: 'ms-item' }, [el('span', { class: 'ms-lbl', html: ICO_IR + 'Ir para o Chamado' }), togIr]);
    itemIr.addEventListener('click', () => { const ab = irBox.style.display === 'none'; irBox.style.display = ab ? '' : 'none'; togIr.textContent = ab ? '-' : '+'; if (ab) irInput.focus(); });
    const lista = el('div', { class: 'ms-list' }, Object.keys(ICO_SINAL).map(k =>
      el('div', { class: 'ms-sinal', html: ICO_SINAL[k] + '<span>' + k + ' (' + cont[k] + ')</span>' })));
    const togS = el('span', { class: 'ms-tog', text: '-' });
    const itemS = el('div', { class: 'ms-item' }, [el('span', { class: 'ms-lbl', html: ICO_SINALIZADORES + 'Sinalizadores' }), togS]);
    itemS.addEventListener('click', () => { const ab = lista.style.display === 'none'; lista.style.display = ab ? '' : 'none'; togS.textContent = ab ? '-' : '+'; });
    return el('div', { class: 'ms-side' }, [
      el('div', { class: 'ms-head' }, [el('span', { text: 'Menu de Opções' }), el('span', { class: 'ms-tog', text: '«' })]),
      itemIr, irBox, itemS, lista
    ]);
  }

  // Data curta da grid: DD/MM/AA HH:MM
  function dataCurta(v) {
    if (!v) return '-';
    const d = new Date(v);
    if (isNaN(d)) return String(v);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${String(d.getFullYear()).slice(-2)} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  async function render(root) {
    root.innerHTML = '';
    let rows = [];
    try { rows = await API.chamados(); } catch (e) { toast('Erro: ' + e.message, 'err'); }

    const layout = el('div', { class: 'cl-layout' });
    layout.appendChild(menuLateral(rows, openChamado));

    const main = el('div', { class: 'cl-main' });
    // Aba superior + barra de ferramentas
    const ico = (svg) => '<span class="cl-tico">' + svg + '</span>';
    main.appendChild(el('div', { class: 'cl-tabstrip' }, [el('span', { class: 'cl-tab', text: 'Lista de Chamados' })]));
    main.appendChild(el('div', { class: 'cl-toolbar' }, [
      el('span', { class: 'cl-tb-title', text: 'Lista de Chamados' }),
      el('div', { class: 'cl-tb-right' }, [
        el('span', { class: 'cl-tb-item', html: ico('<svg viewBox="0 0 16 16" width="16" height="16"><rect x="1" y="3" width="11" height="9" fill="#DDEBF7" stroke="#4A7EBB"/><rect x="4" y="6" width="11" height="9" fill="#BCD6F0" stroke="#4A7EBB"/></svg>') + 'Visão: <i>Visão Padrão</i>▾' }),
        el('span', { class: 'cl-tb-item', html: ico('<svg viewBox="0 0 16 16" width="16" height="16"><path d="M1 2 H15 L9.5 8 V14 L6.5 12.5 V8 Z" fill="#9CC9EF" stroke="#3B7FBF" stroke-width="0.9"/></svg>') + 'Filtros: <i>Nenhum Filtro</i>▾' }),
        el('span', { class: 'cl-tb-item', html: ico('<svg viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="6" fill="#F2F2F2" stroke="#777"/><path d="M8 4 V8 L11 10" stroke="#333" stroke-width="1.3" fill="none"/></svg>') + 'Status▾' }),
        el('span', { class: 'cl-tb-item', html: ico('<svg viewBox="0 0 16 16" width="16" height="16"><path d="M9 1 L3 9 H7.5 L6 15 L13 6 H8.5 Z" fill="#F7C325" stroke="#B58600" stroke-width="0.7"/></svg>') + 'Ações▾' })
      ])
    ]));

    // Grid clássica
    const cols = ['Título', 'Motivo Alteração Status', 'Número do Chamado', 'Status', 'Produto', 'Caminho', 'Data Abertura', 'Data de Fechamento', ''];
    const table = el('table', { class: 'cl-grid' });
    table.appendChild(el('thead', {}, [el('tr', {}, cols.map((h, i) => el('th', { class: i === 8 ? 'cl-col-clip' : '', html: i === 8 ? UI.icoClip() : h })))]));
    const tbody = el('tbody');
    table.appendChild(tbody);
    const wrap = el('div', { class: 'cl-gridwrap' }, [table]);
    main.appendChild(wrap);

    const pagInput = el('input', { type: 'text', class: 'cl-pg-input', value: '1' });
    const infoReg = el('span', { class: 'cl-reg' });
    const busca = el('input', { type: 'text', class: 'cl-busca' });
    const pgBtn = (t, title) => el('span', { class: 'pg-btn', text: t, title });
    main.appendChild(el('div', { class: 'cl-footer' }, [
      el('div', { class: 'cl-ft-left' }, [pgBtn('|◀', 'Primeira'), pgBtn('◀', 'Anterior'), el('span', { class: 'cl-sep' }),
        document.createTextNode('Página '), pagInput, document.createTextNode(' de 1'), el('span', { class: 'cl-sep' }),
        pgBtn('▶', 'Próxima'), pgBtn('▶|', 'Última'), el('span', { class: 'cl-sep' }),
        el('span', { class: 'pg-btn', title: 'Atualizar', text: '🔄', onclick: () => render(root) })]),
      el('div', { class: 'cl-ft-right' }, [infoReg,
        el('span', { class: 'cl-pesq', html: '<svg viewBox="0 0 14 14" width="13" height="13" style="vertical-align:-2px;margin-right:3px"><path d="M1 1.5 H13 L8.3 7 V12.5 L5.7 11 V7 Z" fill="#9CC9EF" stroke="#3B7FBF" stroke-width="0.9"/></svg>Pesquisar▾' }),
        busca,
        el('span', { class: 'pg-btn', text: '×', title: 'Limpar', onclick: () => { busca.value = ''; desenhar(); } }),
        el('span', { class: 'pg-btn', title: 'Pesquisar', html: '<svg viewBox="0 0 14 14" width="11" height="11"><circle cx="8.5" cy="5.5" r="3.8" fill="none" stroke="#333" stroke-width="1.6"/><line x1="5.8" y1="8.2" x2="1.8" y2="12.2" stroke="#333" stroke-width="2"/></svg>', onclick: () => desenhar() })])
    ]));
    busca.addEventListener('keydown', (e) => { if (e.key === 'Enter') desenhar(); });

    function desenhar() {
      tbody.innerHTML = '';
      const q = busca.value.trim().toLowerCase();
      const vis = rows.filter(r => !q || JSON.stringify([r.titulo, r.protocolo, r.caminho, r.status, r.produto]).toLowerCase().includes(q));
      vis.forEach(r => {
        const f = r.form_data || {};
        const pep = (r.conclusao && (r.conclusao.codigoPepGerado || r.conclusao.codigoPep)) || f.codigoPep || f.numeroPep || f.pep || f.codigoElementoPep || '';
        const titulo = (r.titulo || r.caminho || '-') + (pep ? '/' + pep : '');
        const motivo = r.status === 'Cancelado' ? 'Cancelamento' : (r.status === 'Concluído' ? 'Conclusão' : '-');
        const tr = el('tr', {}, [
          el('td', { text: titulo, title: titulo }), el('td', { class: 'c', text: motivo }), el('td', { text: r.protocolo }),
          el('td', { text: r.status || '' }), el('td', { text: r.produto || '' }), el('td', { text: r.caminho || '' }),
          el('td', { text: dataCurta(r.criado_em) }), el('td', { class: 'c', text: r.concluido_em ? dataCurta(r.concluido_em) : '-' }),
          el('td', { class: 'cl-col-clip', html: UI.icoClip() })
        ]);
        tr.addEventListener('click', () => { tbody.querySelectorAll('tr.sel').forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); openChamado(r.protocolo); });
        tbody.appendChild(tr);
      });
      if (!vis.length) tbody.appendChild(el('tr', {}, [el('td', { colspan: String(cols.length), class: 'cl-vazio', text: 'Nenhum registro encontrado.' })]));
      infoReg.textContent = vis.length ? `1 à ${vis.length} de ${vis.length} registro(s)` : '0 registro(s)';
    }
    desenhar();

    layout.appendChild(main);
    root.appendChild(layout);
  }

  // Humaniza uma chave camelCase/técnica em rótulo PT-BR (fallback quando não há no catálogo).
  function humanizeKey(k) {
    const dic = {
      cliente: 'Nome do Cliente', cnpj: 'CNPJ', socio: 'Sócio Responsável', gerente: 'Gerente Responsável',
      los: 'LoS', subLos: 'Sub-LoS', businessUnit: 'Business Unit', escritorio: 'Escritório',
      escritorioGerente: 'Escritório do Gerente Responsável', escritorioFaturamento: 'Escritório de Faturamento / Empresa',
      numeroProjeto: 'Número do Projeto', numeroPep: 'Número do PEP', codigoPep: 'Código do PEP',
      projetoPrincipal: 'Projeto/PEP Principal', projetoOriginal: 'Projeto/PEP Original',
      elementoCustoPep: 'Elemento de Custo PEP', codigoElementoPep: 'Código do Elemento PEP',
      emailNotificacao: 'E-mail de Notificação', emailDestinatario: 'E-mail do Destinatário/Solicitante',
      emailCliente: 'E-mail do Cliente', emailGerente: 'E-mail do Gerente', emailCc: 'E-mail C.C',
      motivoReabertura: 'Motivo da Reabertura', motivoCancelamento: 'Motivo do Cancelamento', motivo: 'Motivo',
      justificativa: 'Justificativa', valorBruto: 'Valor BRUTO', valorBrutoNf: 'Valor Bruto da NF',
      valorDespesa: 'Valor da Despesa', valorBaixar: 'Valor Exato da Despesa a Baixar', valorTransferido: 'Valor a ser Transferido',
      numeroNf: 'Número da Nota Fiscal', numeroCliente: 'Número do Cliente (BP)', centroCusto: 'Centro de Custo',
      codigoServicos: 'Código de Serviços', moeda: 'Moeda', emissao: 'Emissão', vencimento: 'Vencimento',
      dataEmissao: 'Data de Emissão', dataVencimento: 'Data de Vencimento', dataEmissaoNf: 'Data de Emissão da NF',
      historico: 'Histórico', entity: 'Entity', empresaEmissora: 'Empresa Emissora', escritorioEmissor: 'Escritório / Filial Emissora',
      numeroProjeto_: 'Número do Projeto', aprovador: 'Aprovador Responsável', nomeAprovador: 'Nome do Aprovador',
      dataAprovacao: 'Data da Aprovação', contatoNome: 'Nome do Contato', contatoEmail: 'E-mail do Contato',
      servicoId: 'Serviço / Caminho', numeroNfse: 'Número da NFS-e', codigoPepGerado: 'Código do PEP Criado'
    };
    if (dic[k]) return dic[k];
    // genérico: camelCase -> "Camel Case"
    return k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase()).replace(/\bpep\b/i, 'PEP').replace(/\bnf\b/i, 'NF');
  }

  let labelMapCache = {};
  async function labelMapFor(servicoId) {
    if (labelMapCache[servicoId]) return labelMapCache[servicoId];
    const map = {};
    try {
      const svc = await API.service(servicoId);
      (svc.fields || []).forEach(f => { map[f.key] = f.label; });
    } catch (_) { /* usa só o humanizador */ }
    labelMapCache[servicoId] = map;
    return map;
  }

  // ---------- Detalhe do chamado ----------
  function openChamado(protocolo) {
    App.openChamadoTab(protocolo, (root) => renderDetail(root, protocolo));
  }

  async function renderDetail(root, protocolo) {
    root.innerHTML = '';
    root.appendChild(el('div', { class: 'cd-loading', text: 'Carregando...' }));
    let ch;
    try { ch = await API.chamado(protocolo); } catch (e) { root.innerHTML = ''; toast('Erro: ' + e.message, 'err'); return; }
    root.innerHTML = '';

    const labelMap = await labelMapFor(ch.servico_id);
    const rotulo = (k) => labelMap[k] || humanizeKey(k);
    const fmtVal = (k, v) => {
      if (v === true) return 'Sim';
      if (v === false) return 'Não';
      if (v == null || v === '') return '-';
      if (/valor|honorario|bruto|despesa/i.test(k) && typeof v === 'number') return 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
      return String(v);
    };
    const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const pep = (ch.conclusao && (ch.conclusao.codigoPepGerado || ch.conclusao.codigoPep)) || (ch.form_data && (ch.form_data.codigoPep || ch.form_data.numeroPep || ch.form_data.pep)) || '';
    const aberto = ch.status === 'Aberto';
    const operador = 'Samuel Filipe';

    // ===== Layout: menu lateral único (205px) + área principal =====
    const layout = el('div', { class: 'cd-layout' });
    let todos = []; try { todos = await API.chamados(); } catch (_) {}
    const side = menuLateral(todos, openChamado);
    const main = el('div', { class: 'cd-main' });
    layout.appendChild(side);
    layout.appendChild(main);
    root.appendChild(layout);

    // ===== Linha superior: breadcrumb + menus planos =====
    const dd = (label, itens) => {
      const menu = el('div', { class: 'cd-dd-menu' }, itens.map(i => el('div', { class: 'cd-dd-item', html: i.html || i, onclick: i.onclick || null })));
      const wrap = el('span', { class: 'cd-dd' }, [el('span', { class: 'cd-menu', html: label }), menu]);
      wrap.addEventListener('click', (e) => { e.stopPropagation(); document.querySelectorAll('.cd-dd.open').forEach(x => { if (x !== wrap) x.classList.remove('open'); }); wrap.classList.toggle('open'); });
      return wrap;
    };
    document.addEventListener('click', () => document.querySelectorAll('.cd-dd.open').forEach(x => x.classList.remove('open')));
    const concluir = () => openConcluirModal(ch, root, protocolo);
    const novoTramite = () => openTramiteModal(ch, root, protocolo);
    const abrirFormulario = () => { if (window.Modals && Modals.openService) Modals.openService(ch.servico_id, { protocolo, readonly: true, prefill: ch.form_data || {} }); };
    const itemConcluir = aberto ? [{ html: '✔️ Concluir / Encerrar Chamado', onclick: () => { if (!btnTopo || !btnTopo.classList.contains('cd-travado')) concluir(); } }] : [];
    let btnTopo = null;

    main.appendChild(el('div', { class: 'cd-toprow' }, [
      el('div', { class: 'cd-breadcrumb', html: 'Lista de Chamados ▶ ' + esc(ch.protocolo) }),
      el('div', { class: 'cd-topmenus' }, [
        aberto ? el('span', { class: 'cd-menu cd-menu-ok', 'data-act': 'concluir-chamado', html: '✔️ Concluir / Encerrar Chamado', onclick: () => { if (!btnTopo || !btnTopo.classList.contains('cd-travado')) concluir(); else toast('Conclua o Checklist de Validação & Compliance antes de encerrar o chamado.', 'err'); } }) : null,
        el('span', { class: 'cd-menu', html: '📝 Registrar novo Trâmite', onclick: novoTramite }),
        dd('📋 Chamado ▾', ['Detalhes', 'Visualizar Chamado', 'Iniciar Chat', 'Copiar solicitação', 'Equipamentos', 'Traduzir texto', 'Log de chamados', { html: 'Formulários', onclick: abrirFormulario }]),
        dd('💬 Trâmites ▾', [{ html: 'Registrar novo Trâmite', onclick: novoTramite }, 'Exibir Trâmites', 'Trâmites não lidos']),
        dd('⚡ Ações ▾', itemConcluir.concat([{ html: 'Registrar novo Trâmite', onclick: novoTramite }, 'Visualizar Anexos', 'Chamado ▶', 'Trâmites ▶']))
      ])
    ]));

    // ===== Cabeçalho do chamado =====
    const selRO = (v) => { const s = el('select', { class: 'cd-hsel', disabled: 'true' }, [el('option', { text: v || ' ' })]); return s; };
    main.appendChild(el('div', { class: 'cd-header' }, [
      el('div', { class: 'cd-header-left' }, [
        el('div', { class: 'cd-title', text: ch.protocolo + ' - ' + (ch.caminho || ch.servico_nome || '') + (pep ? '/' + pep : (ch.titulo && ch.titulo !== ch.caminho ? '/' + ch.titulo : '')) }),
        el('div', { class: 'cd-subtitle', text: 'Aberto por ' + operador + ' em ' + fmtDateTimeSeg(ch.criado_em) + ' 📎' })
      ]),
      el('div', { class: 'cd-header-right' }, [
        el('div', { class: 'cd-hfield' }, [el('label', { text: 'Solicitante:' }), selRO(ch.solicitante_nome || ch.solicitante_email || operador)]),
        el('div', { class: 'cd-hfield' }, [el('label', { text: 'Versão de Origem:' }), selRO(ch.versao_origem || 'v1.0')])
      ])
    ]));

    // ===== Informações do Chamado (3 colunas, status em texto simples) =====
    const par = (k, v) => el('div', { class: 'cd-info-item' }, [el('span', { class: 'cd-info-k', text: k + ':' }), el('span', { class: 'cd-info-v', text: v == null || v === '' ? '' : String(v) })]);
    main.appendChild(el('div', { class: 'cd-info-box' }, [
      el('div', { class: 'cd-info-col' }, [par('Produto', ch.produto || 'BS Finanças'), par('Responsável', operador), par('LoS', (ch.form_data && ch.form_data.los) || '')]),
      el('div', { class: 'cd-info-col' }, [par('Caminho', ch.caminho || ch.servico_nome || ''), par('Status', ch.status || ''), par('Versão de Liberação', ch.versao_origem || 'v1.0')]),
      el('div', { class: 'cd-info-col' }, [par('Natureza', ch.natureza || ''), par('Prioridade', ch.severidade || 'Média')])
    ]));

    btnTopo = main.querySelector('[data-act=concluir-chamado]');
    // ===== Checklist de Validação & Compliance (trava o Concluir / Encerrar) =====
    if (aberto) {
      const ckBox = el('div', { class: 'cd-checklist', 'data-k': 'checklist' }, [el('div', { class: 'cd-ck-h', text: 'Checklist de Validação & Compliance — carregando...' })]);
      main.appendChild(ckBox);
      const atualizar = (cmp) => {
        pintarChecklist(ckBox, cmp, protocolo, () => API.get('/api/chamados/' + protocolo + '/compliance').then(atualizar));
        const travado = cmp.bloqueios.length > 0;
        if (btnTopo) { btnTopo.classList.toggle('cd-travado', travado); btnTopo.title = travado ? 'Bloqueado: ' + cmp.bloqueios.length + ' pendência(s) no checklist' : 'Concluir / Encerrar Chamado'; }
      };
      API.get('/api/chamados/' + protocolo + '/compliance').then(atualizar).catch(() => { ckBox.innerHTML = ''; });
    }

    // ===== Trâmites: 1 = abertura (descrição + anexos); demais = timeline; último = conclusão oficial =====
    const linkAnexo = (a) => '<a class="cd-anexo-link" target="_blank" href="' + (a.caminho_rel ? '/api/pdf/' + esc(a.caminho_rel) : '#') + '">' + esc(a.nome) + '</a>';
    const anexosAbertura = (ch.anexos || []).filter(a => a.origem !== 'gerado');
    const anexosGerados = (ch.anexos || []).filter(a => a.origem === 'gerado');
    const tramites = [];
    // Trâmite 1: blocos estruturados (Cliente, PEP/Oportunidade, Solicitante, Valores, Anexos) + TODOS os
    // campos preenchidos no formulário (renderização universal: nunca abre em branco).
    const rs = ch.resumo || {};
    const linhaKv = (k, v) => '<tr><th>' + esc(k) + '</th><td>' + esc(v == null || v === '' ? 'Não informado' : v).replace(/\n/g, '<br>') + '</td></tr>';
    const bloco = (t, linhas) => '<div class="cd-bloco"><div class="cd-bloco-h">' + esc(t) + '</div><table class="cd-kv">' + linhas.join('') + '</table></div>';
    const blocos = [];
    blocos.push(bloco('Cliente', [linhaKv('Cliente (BP - Razão Social)', rs.cliente && rs.cliente.rotulo), linhaKv('CNPJ', rs.cliente && rs.cliente.cnpj)]));
    blocos.push(bloco('PEP / Oportunidade', [linhaKv('Número do Projeto', rs.projeto), linhaKv('Código PEP', rs.pep || (ch.servico_id === 2 ? 'Gerado na conclusão' : '')), linhaKv('Opportunity Unique ID', rs.oportunidade)]));
    blocos.push(bloco('Solicitante', [linhaKv('Solicitante', [rs.solicitante && rs.solicitante.nome, rs.solicitante && rs.solicitante.email].filter(Boolean).join(' — ')), linhaKv('Gerente', rs.gerente), linhaKv('Sócio', rs.socio)]));
    blocos.push(bloco('Valores', (rs.valores && rs.valores.length ? rs.valores.map(v => linhaKv(v.rotulo, v.valor)) : [linhaKv('Valor', 'Não se aplica')]).concat(rs.parcela ? [linhaKv('Parcela / Evento', rs.parcela)] : [])));
    const grupos = {};
    (rs.campos || []).forEach(c => { (grupos[c.grupo] = grupos[c.grupo] || []).push(linhaKv(c.rotulo, c.valor)); });
    const htmlCampos = Object.keys(grupos).length ? Object.entries(grupos).map(([g, ls]) => bloco(g, ls)).join('')
      : '<div class="cd-bloco"><div class="cd-bloco-h">Formulário</div><p class="cd-vazio">Nenhum campo do formulário foi registrado neste chamado. Os dados acima vêm do PEP/Cliente vinculado.</p></div>';
    tramites.push({
      data: fmtDateTimeSeg(ch.criado_em), gerador: operador,
      html: '<div class="cd-resumo">' +
        (ch.descricao ? '<div class="cd-desc">' + ch.descricao + '</div>' : '<p><b>' + esc(ch.titulo || ch.servico_nome || '') + '</b></p>') +
        '<div class="cd-blocos">' + blocos.join('') + '</div>' +
        '<div class="cd-sec-t">Dados preenchidos no formulário — ' + esc(ch.servico_nome || '') + '</div><div class="cd-blocos">' + htmlCampos + '</div>' +
        '<p class="cd-anexos-p">Anexos: ' + (anexosAbertura.length ? anexosAbertura.map(linkAnexo).join(' &nbsp; ') : 'nenhum anexo na abertura') + '</p></div>'
    });
    (ch.timeline || []).filter(t => t.tipo !== 'criacao').forEach(t => {
      tramites.push({ data: t.ts || '', gerador: operador, html: '<p><b>' + esc(t.tipo) + ':</b> ' + esc(t.descricao) + '</p>' });
    });
    if (!aberto && ch.conclusao && Object.keys(ch.conclusao).length) {
      const linhas = Object.entries(ch.conclusao).filter(([k]) => k !== 'servicoId')
        .map(([k, v]) => '<p><b>' + esc(rotulo(k)) + ':</b> ' + esc(fmtVal(k, v)) + '</p>').join('');
      tramites.push({
        data: fmtDateTimeSeg(ch.concluido_em), gerador: operador,
        html: '<p><b>Chamado concluído.</b></p>' + linhas +
          (anexosGerados.length ? '<p class="cd-anexos-p">Documentos gerados: ' + anexosGerados.map(linkAnexo).join(' &nbsp; ') +
            ' &nbsp; <button type="button" class="btn btn-classic cd-enviar-pdf" data-act="enviar-pdf">✉️ Enviar PDF por E-mail</button></p>' : '')
      });
    }

    const conteudo = el('div', { class: 'cd-content' });
    const tramInput = el('input', { type: 'text', class: 'cd-tram-input', value: '1' });
    const tramTotal = el('span', { text: String(tramites.length) });
    const tramData = el('b');
    const tramGer = el('b');
    let atual = 0;
    function mostrar(i) {
      atual = Math.max(0, Math.min(tramites.length - 1, i));
      const t = tramites[atual];
      conteudo.innerHTML = t.html;
      // Destaque amarelo em linhas iniciadas por "OBS:".
      conteudo.querySelectorAll('p, li, div, span').forEach(n => { if (/^\s*OBS:/i.test(n.textContent || '') && !n.querySelector('p,li,div')) n.classList.add('cd-obs'); });
      const bEnv = conteudo.querySelector('.cd-enviar-pdf');
      if (bEnv) bEnv.addEventListener('click', () => openEnviarPdfModal(ch, root, protocolo, anexosGerados));
      tramInput.value = String(atual + 1);
      tramData.textContent = t.data;
      tramGer.textContent = t.gerador;
    }
    tramInput.addEventListener('change', () => mostrar(Number(tramInput.value) - 1));
    const pgBtn = (txt, fn, title) => el('span', { class: 'pg-btn', text: txt, title, onclick: fn });
    main.appendChild(conteudo);
    main.appendChild(el('div', { class: 'cd-tram-pager' }, [
      pgBtn('|◀', () => mostrar(0), 'Primeiro'), pgBtn('◀', () => mostrar(atual - 1), 'Anterior'),
      el('span', { class: 'pg-info' }, [document.createTextNode('Trâmite '), tramInput, document.createTextNode(' de '), tramTotal]),
      pgBtn('▶', () => mostrar(atual + 1), 'Próximo'), pgBtn('▶|', () => mostrar(tramites.length - 1), 'Último'),
      el('span', { class: 'cd-tram-meta' }, [document.createTextNode('Data: '), tramData, document.createTextNode('  Gerador: '), tramGer]),
      el('span', { class: 'cd-menu cd-tram-exibir', html: '🗂️ Exibir Trâmites ▾' })
    ]));
    mostrar(0);

    // Log de trâmites/chat abaixo da barra: "[DD/MM/AAAA HH:MM:SS] ..." em azul #003399.
    const log = el('div', { class: 'cd-log' });
    const linhaLog = (ts, txt) => log.appendChild(el('div', { class: 'cd-log-row', text: '[' + ts + '] ' + txt }));
    linhaLog(fmtDateTimeSeg(ch.criado_em), operador + ' abriu o chamado');
    (ch.timeline || []).filter(t => t.tipo !== 'criacao').forEach(t => linhaLog(String(t.ts || '').replace(',', ''), t.descricao || t.tipo));
    if (!aberto && ch.concluido_em) linhaLog(fmtDateTimeSeg(ch.concluido_em), 'Chamado concluído por ' + operador);
    main.appendChild(log);
  }

  // Checklist de Validação & Compliance: itens ✔/⛔ com ações (anexar comprovante / confirmar parcela).
  const lerArquivo = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(f); });
  function pintarChecklist(box, cmp, protocolo, recarregar) {
    box.innerHTML = '';
    const itens = cmp.checklist || [];
    const pend = cmp.bloqueios.length;
    box.classList.toggle('ok', !pend);
    box.appendChild(el('div', { class: 'cd-ck-h' }, [
      el('span', { text: 'Checklist de Validação & Compliance' }),
      el('span', { class: 'cd-ck-st ' + (pend ? 'bad' : 'ok'), 'data-k': 'ck-status', text: pend ? '⛔ ' + pend + ' pendência(s) — Concluir / Encerrar bloqueado' : '✔ Todos os requisitos atendidos — chamado liberado para conclusão' })
    ]));
    if (!itens.length && !pend) box.appendChild(el('div', { class: 'cd-ck-vazio', text: 'Este serviço não tem requisitos de compliance adicionais além dos campos obrigatórios do formulário.' }));
    const ul = el('ul', { class: 'cd-ck-list' });
    itens.forEach(i => {
      const acoes = [];
      if (!i.ok && i.upload) {
        const fi = el('input', { type: 'file', accept: '.pdf,.docx,.doc,.msg,.eml', multiple: 'multiple', 'data-act': 'ck-upload', 'data-origem': i.upload });
        fi.addEventListener('change', async () => {
          for (const f of Array.from(fi.files || [])) {
            try { await API.post('/api/chamados/' + protocolo + '/anexos', { nome: f.name, base64: await lerArquivo(f), origem: i.upload }); } catch (e) { toast('Erro: ' + e.message, 'err'); return; }
          }
          toast('Comprovante anexado.', 'ok'); recarregar();
        });
        acoes.push(el('label', { class: 'cd-ck-up' }, [document.createTextNode('📎 Anexar '), fi]));
      }
      if (i.confirmar) {
        const inp = el('input', { type: 'text', class: 'cd-ck-inp', 'data-k': 'ck-' + i.confirmar, value: i.ok ? String(i.detalhe || '').replace(/^Confirmado: /, '') : (cmp.parcelaSugerida || '') });
        const b = el('button', { type: 'button', class: 'btn btn-classic', 'data-act': 'ck-confirmar', text: i.ok ? 'Atualizar' : '✔ Confirmar', onclick: async () => {
          try { await API.post('/api/chamados/' + protocolo + '/checklist', { campo: i.confirmar, valor: inp.value }); toast('Parcela / evento confirmado.', 'ok'); recarregar(); } catch (e) { toast('Erro: ' + e.message, 'err'); }
        } });
        acoes.push(el('span', { class: 'cd-ck-conf' }, [inp, b]));
      }
      ul.appendChild(el('li', { class: 'cd-ck-item ' + (i.ok ? 'ok' : 'bad'), 'data-ck': i.id }, [
        el('span', { class: 'cd-ck-ico', text: i.ok ? '✔' : '⛔' }),
        el('div', { class: 'cd-ck-b' }, [el('div', { class: 'cd-ck-t', text: i.texto + (i.obrigatorio ? ' *' : '') }), el('div', { class: 'cd-ck-d', text: i.detalhe || '' })].concat(acoes))
      ]));
    });
    const extras = cmp.bloqueios.filter(b => !itens.some(i => b.startsWith(i.texto)));
    extras.forEach(t => ul.appendChild(el('li', { class: 'cd-ck-item bad' }, [el('span', { class: 'cd-ck-ico', text: '⛔' }), el('div', { class: 'cd-ck-b' }, [el('div', { class: 'cd-ck-t', text: t })])])));
    (cmp.alertas || []).forEach(t => ul.appendChild(el('li', { class: 'cd-ck-item warn' }, [el('span', { class: 'cd-ck-ico', text: '⚠' }), el('div', { class: 'cd-ck-b' }, [el('div', { class: 'cd-ck-t', text: t })])])));
    box.appendChild(ul);
  }

  // Data/hora com segundos: DD/MM/AAAA HH:MM:SS (aceita ISO ou texto pt-BR já formatado).
  function fmtDateTimeSeg(v) {
    if (!v) return '';
    const d = new Date(v);
    if (isNaN(d)) return String(v).replace(',', '');
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  // ---------- Modal clássico "Concluir Chamado" ----------
  function openConcluirModal(ch, root, protocolo) {
    const m = UI.makeModal({ title: 'Concluir Chamado ' + ch.protocolo, width: 560 });
    m.root.classList.add('cd-modal');
    m.body.appendChild(el('div', { class: 'cd-modal-resumo', html:
      '<b>Protocolo:</b> ' + ch.protocolo + '<br><b>Caminho:</b> ' + (ch.caminho || ch.servico_nome || '') +
      '<br><b>Cliente:</b> ' + ((ch.form_data && ch.form_data.cliente) || '—') }));
    m.body.appendChild(el('div', { style: 'margin:8px 0 2px; font-weight:bold;', text: 'Parecer de conclusão:' }));
    const parecer = el('textarea', { style: 'width:100%; height:70px;' });
    parecer.value = 'Chamado atendido e concluído conforme a solicitação.';
    m.body.appendChild(parecer);

    const pepConhecido = (ch.conclusao && (ch.conclusao.codigoPepGerado || ch.conclusao.codigoPep)) || (ch.form_data && (ch.form_data.codigoPep || ch.form_data.numeroPep || ch.form_data.pep)) || '';
    const PEP_PEND = '(gerado na conclusão)';
    // ---- Compliance / governança do chamado ----
    const govBox = el('div', { class: 'cd-gov' });
    m.body.insertBefore(govBox, m.body.firstChild.nextSibling);
    const extra = { numeroPO: null, justificativa: null };
    let cmp = { bloqueios: [], alertas: [] };
    const btnOk = el('button', { class: 'btn btn-classic', 'data-act': 'confirmar-conclusao', html: UI.icoCheck() + 'Concluir / Encerrar Chamado' });
    async function carregarCompliance() {
      try { cmp = await API.get('/api/chamados/' + protocolo + '/compliance'); } catch (_) { return; }
      govBox.innerHTML = '';
      const ck = el('div', { class: 'cd-checklist' });
      govBox.appendChild(ck);
      pintarChecklist(ck, cmp, protocolo, carregarCompliance);
      if (cmp.servicoId === 6 && cmp.exigePo) {
        const po = el('input', { type: 'text', 'data-k': 'numeroPO', value: cmp.po || cmp.poPadrao || '', style: 'width:220px;' });
        extra.numeroPO = po;
        govBox.appendChild(el('div', { class: 'cd-gov-warn' }, [el('b', { text: 'Cliente exige Pedido de Compra (PO). Número do PO *: ' }), po]));
      }
      if (cmp.servicoId === 9 && cmp.prazo && cmp.prazo.expirado) {
        const ta = el('textarea', { 'data-k': 'justificativa', style: 'width:100%; height:50px;', placeholder: 'Justificativa formal da Substituição / Nota de Crédito' });
        extra.justificativa = ta;
        govBox.appendChild(el('div', { class: 'cd-gov-warn' }, [el('b', { text: 'Justificativa formal obrigatória *' }), ta]));
      }
      const travado = cmp.bloqueios.length > 0;
      btnOk.disabled = travado; btnOk.title = travado ? 'Resolva as pendências de governança para concluir.' : '';

    }
    const emailBox = el('div', { class: 'cd-email-box' });
    const paraInp = el('input', { type: 'text', value: (ch.resumo && ch.resumo.solicitante && ch.resumo.solicitante.email) || ch.solicitante_email || '', style: 'width:100%;', placeholder: 'email1@pwc.com, email2@pwc.com', 'data-k': 'para' });
    destinatarioPadrao(ch).then(v => { if (v && !paraInp.value) paraInp.value = v; });
    const rsm = ch.resumo || {};
    const assPrev = '[BS Finanças | Chamado #' + ch.protocolo + '] Solicitação Concluída — ' + (ch.servico_nome || '') + ' (' + ([rsm.cliente && rsm.cliente.nome, rsm.pep || pepConhecido].filter(Boolean).join(' / ') || 'sem cliente/PEP') + ')';
    const fldE = (lbl, ctrl) => el('div', { class: 'row', style: 'margin:3px 0;' }, [el('div', { class: 'field', style: 'width:100%;' }, [el('label', { text: lbl, style: 'min-width:90px;' }), ctrl])]);
    emailBox.appendChild(el('div', { style: 'font-weight:bold; margin-top:8px;', text: '✉ E-mail automático de conclusão (Gmail) com o PDF oficial anexado' }));
    emailBox.appendChild(fldE('Para (E-mail):', paraInp));
    emailBox.appendChild(el('div', { class: 'cd-email-ass', 'data-k': 'assunto', text: 'Assunto: ' + assPrev }));
    m.body.appendChild(emailBox);
    carregarCompliance();

    btnOk.addEventListener('click', async () => {
      if (btnOk.disabled) return;
      if (extra.numeroPO && !extra.numeroPO.value.trim()) { toast('Informe o Número do PO.', 'err'); extra.numeroPO.focus(); return; }
      if (extra.justificativa && !extra.justificativa.value.trim()) { toast('Informe a justificativa formal.', 'err'); extra.justificativa.focus(); return; }
      const done = UI.progressOverlay('Aguarde...', 'Concluindo chamado e enviando o e-mail de conclusão...');
      let out;
      try {
        out = await API.concluir(protocolo, { parecer: parecer.value, emailPara: paraInp.value.trim() || undefined, numeroPO: extra.numeroPO ? extra.numeroPO.value.trim() : undefined, justificativaSubstituicao: extra.justificativa ? extra.justificativa.value.trim() : undefined });
      } catch (e) { await done(); toast('Conclusão bloqueada: ' + e.message, 'err'); carregarCompliance(); return; }
      const em = (out && out.email) || {};
      const msgEmail = em.erro ? ' Falha ao enviar o e-mail de conclusão: ' + em.erro
        : (em.mode === 'gmail' ? ' E-mail de conclusão enviado para ' + (em.para || []).join(', ') : ' Gmail desconectado: e-mail de conclusão salvo como .eml') + (em.anexos && em.anexos.length ? ' com ' + em.anexos.join(', ') + '.' : '.');
      await done(); m.close(); toast('Chamado concluído.' + msgEmail, em.erro ? 'err' : 'ok'); renderDetail(root, protocolo);
    });
    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [btnOk, el('button', { class: 'btn btn-classic', html: UI.icoX() + 'Cancelar', onclick: () => m.close() })]));
  }

  // Destinatário padrão: e-mail do solicitante; senão o e-mail do gerente do chamado (base oficial).
  async function destinatarioPadrao(ch) {
    if (ch.solicitante_email) return ch.solicitante_email;
    const f = ch.form_data || {};
    try {
      const nomes = [f.gerente, f.gerenteResponsavel, f.socio].filter(Boolean);
      if (!nomes.length) return '';
      const [ger, soc] = await Promise.all([API.lookup('gerentes'), API.lookup('socios')]);
      const p = ger.concat(soc).find(x => nomes.includes(x.nome));
      return p && p.email ? p.email : '';
    } catch (_) { return ''; }
  }

  // ---------- Modal "Enviar PDF por E-mail" (chamado já concluído) ----------
  async function openEnviarPdfModal(ch, root, protocolo, gerados) {
    const m = UI.makeModal({ title: 'Enviar PDF por E-mail — ' + ch.protocolo, width: 560 });
    m.root.classList.add('cd-modal');
    const pep = (ch.conclusao && (ch.conclusao.codigoPepGerado || ch.conclusao.codigoPep)) || '';
    const para = el('input', { type: 'text', style: 'width:100%;', placeholder: 'email1@pwc.com, email2@pwc.com', 'data-k': 'para' });
    para.value = await destinatarioPadrao(ch);
    const assunto = el('input', { type: 'text', style: 'width:100%;', 'data-k': 'assunto', value: '[Central BS Finanças] Conclusão do Chamado #' + ch.protocolo + ' - ' + (ch.caminho || ch.servico_nome || '') + (pep ? ' / PEP ' + pep : '') });
    const msg = el('textarea', { style: 'width:100%; height:80px;', 'data-k': 'mensagem' });
    msg.value = 'Olá,\n\nSegue em anexo o documento de conclusão do chamado #' + ch.protocolo + (pep ? ' (PEP ' + pep + ')' : '') + '.\n\nAtenciosamente,\nSamuel Filipe\nBS Finanças — Central de Solicitações 0800 PMO';
    const fld = (lbl, ctrl) => el('div', { class: 'row', style: 'margin:3px 0;' }, [el('div', { class: 'field', style: 'width:100%;' }, [el('label', { text: lbl, style: 'min-width:90px;' }), ctrl])]);
    m.body.appendChild(fld('Destinatário:', para));
    m.body.appendChild(fld('Assunto:', assunto));
    m.body.appendChild(el('div', { style: 'margin:6px 0 2px; font-weight:bold;', text: 'Mensagem:' }));
    m.body.appendChild(msg);
    m.body.appendChild(el('div', { style: 'margin:8px 0 2px; font-weight:bold;', text: 'Anexos:' }));
    const checks = gerados.map(a => { const c = el('input', { type: 'checkbox', 'data-rel': a.caminho_rel }); c.checked = true; m.body.appendChild(el('label', { style: 'display:flex; gap:6px; align-items:center;' }, [c, document.createTextNode(a.nome)])); return c; });
    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn btn-classic', 'data-act': 'enviar-pdf-confirmar', html: UI.icoCheck() + 'Enviar', onclick: async () => {
        const anexos = checks.filter(c => c.checked).map(c => c.dataset.rel);
        if (!para.value.trim()) { toast('Informe o destinatário.', 'err'); return; }
        if (!anexos.length) { toast('Selecione ao menos um anexo.', 'err'); return; }
        const done = UI.progressOverlay('Aguarde...', 'Enviando e-mail...');
        try {
          const env = await API.enviarPdfChamado(protocolo, { para: para.value, assunto: assunto.value, mensagem: msg.value, anexos });
          await done(); m.close();
          toast(env.mode === 'gmail' ? 'PDF enviado por e-mail para ' + env.para.join(', ') + '.' : 'Gmail desconectado: e-mail salvo como .eml.', 'ok');
          renderDetail(root, protocolo);
        } catch (e) { await done(); toast('Erro ao enviar: ' + e.message, 'err'); }
      } }),
      el('button', { class: 'btn btn-classic', html: UI.icoX() + 'Cancelar', onclick: () => m.close() })
    ]));
  }

  // ---------- Modal clássico "Registrar novo Trâmite" ----------
  function openTramiteModal(ch, root, protocolo) {
    const m = UI.makeModal({ title: 'Registrar novo Trâmite — ' + ch.protocolo, width: 560 });
    m.root.classList.add('cd-modal');
    const tipoSel = el('select', { style: 'width:220px;' }, [
      el('option', { value: 'tramite', text: 'Trâmite interno' }),
      el('option', { value: 'duvida', text: 'Dúvida ao solicitante' })
    ]);
    m.body.appendChild(el('div', { class: 'row', style: 'margin-bottom:6px;' }, [el('div', { class: 'field' }, [el('label', { text: 'Tipo:', style: 'min-width:60px;' }), tipoSel])]));
    const texto = el('textarea', { style: 'width:100%; height:80px;', placeholder: 'Descreva o trâmite...' });
    m.body.appendChild(texto);
    const chkEmail = el('input', { type: 'checkbox' });
    m.body.appendChild(el('label', { style: 'display:flex; gap:6px; align-items:center; margin-top:8px;' }, [chkEmail, document.createTextNode('Enviar por e-mail ao solicitante (Gmail)')]));
    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [
      el('button', {
        class: 'btn btn-classic', html: UI.icoCheck() + 'Registrar', onclick: async () => {
          if (!texto.value.trim()) { toast('Descreva o trâmite.', 'err'); return; }
          const done = UI.progressOverlay('Aguarde...', 'Registrando trâmite...');
          try {
            if (API.registrarTramite) await API.registrarTramite(protocolo, { tipo: tipoSel.value, texto: texto.value, email: chkEmail.checked });
            else if (chkEmail.checked) await API.responder(protocolo, { para: ch.solicitante_email || '', assunto: 'Trâmite — ' + ch.protocolo, corpo: texto.value, anexosSelecionados: [] });
            await done(); m.close(); toast('Trâmite registrado.', 'ok'); renderDetail(root, protocolo);
          } catch (e) { await done(); toast('Erro: ' + e.message, 'err'); }
        }
      }),
      el('button', { class: 'btn btn-classic', html: UI.icoX() + 'Cancelar', onclick: () => m.close() })
    ]));
  }

  // ---------- Painel de resposta manual via Gmail ----------
  function buildReplyPanel(ch, root, protocolo) {
    const fs = el('fieldset', {}, [el('legend', { text: 'Comunicação / Responder Solicitante via Gmail' })]);

    fs.appendChild(el('div', { style: 'color:#555; margin-bottom:6px;' }, [
      el('div', { text: 'Thread: ' + (ch.gmail_subject || '(sem assunto)') + ' [' + (ch.gmail_thread_id || 'offline') + ']' })
    ]));

    const paraInput = el('input', { type: 'text', value: ch.solicitante_email || '', style: 'width:320px;' });
    const ccInput = el('input', { type: 'text', placeholder: 'cc@exemplo.com', style: 'width:320px;' });
    const assuntoInput = el('input', { type: 'text', value: 'Re: ' + (ch.gmail_subject || ch.servico_nome || ''), style: 'width:500px;' });

    const templates = {
      'Conclusão de Atendimento': 'Prezado(a),\n\nInformamos que o seu chamado foi concluído com sucesso. Seguem em anexo os documentos gerados.\n\nAtenciosamente,\nSamuel Filipe • PMO',
      'Solicitação de Documento Faltante': 'Prezado(a),\n\nPara darmos andamento ao seu chamado, solicitamos o envio do(s) documento(s) faltante(s).\n\nAtenciosamente,\nSamuel Filipe • PMO',
      'Confirmação de Emissão/Cancelamento': 'Prezado(a),\n\nConfirmamos a emissão/cancelamento solicitado. Segue em anexo o comprovante.\n\nAtenciosamente,\nSamuel Filipe • PMO'
    };
    const tmplSel = el('select', {}, [el('option', { value: '', text: 'Inserir texto padrão:' })].concat(
      Object.keys(templates).map(k => el('option', { value: k, text: k }))
    ));
    const corpo = el('textarea', { style: 'width:100%; height:140px;' });
    tmplSel.addEventListener('change', () => { if (tmplSel.value) corpo.value = templates[tmplSel.value]; });

    const fld = (lbl, ctrl) => el('div', { class: 'row' }, [el('div', { class: 'field' }, [el('label', { text: lbl, style: 'min-width:60px;' }), ctrl])]);
    fs.appendChild(fld('Para', paraInput));
    fs.appendChild(fld('CC', ccInput));
    fs.appendChild(fld('Assunto', assuntoInput));
    fs.appendChild(el('div', { class: 'row' }, [tmplSel]));
    fs.appendChild(corpo);

    // Checklist de PDFs gerados
    const gerados = (ch.anexos || []).filter(a => a.origem === 'gerado');
    const anexoChecks = [];
    if (gerados.length) {
      fs.appendChild(el('div', { style: 'margin-top:6px; font-weight:bold;', text: 'Anexos a enviar:' }));
      gerados.forEach(a => {
        const cb = el('input', { type: 'checkbox' });
        cb.checked = true;
        anexoChecks.push({ cb, rel: a.caminho_rel });
        fs.appendChild(el('label', { style: 'display:flex; gap:6px; align-items:center;' }, [cb, document.createTextNode(iconeAnexo(a.nome) + ' ' + a.nome)]));
      });
    }

    // Anexar arquivo do computador
    const fileInput = el('input', { type: 'file', multiple: 'true', style: 'display:none;' });
    const fileBtn = el('button', { class: 'btn', text: '+ Anexar arquivo do computador', onclick: () => fileInput.click() });
    fileInput.addEventListener('change', () => { if (fileInput.files.length) fileBtn.textContent = `+ Anexar arquivo (${fileInput.files.length} selecionado(s))`; });
    fs.appendChild(el('div', { style: 'margin-top:6px;' }, [fileBtn, fileInput]));

    fs.appendChild(el('div', { class: 'btn-row' }, [
      el('button', {
        class: 'btn primary', text: '✉ Enviar Resposta via Gmail', onclick: async () => {
          try {
            const anexosSelecionados = anexoChecks.filter(x => x.cb.checked).map(x => x.rel);
            const out = await API.responder(protocolo, {
              para: paraInput.value, cc: ccInput.value, assunto: assuntoInput.value,
              corpo: corpo.value, anexosSelecionados
            });
            toast('Resposta enviada (' + (out.mode === 'gmail' ? 'Gmail real' : 'offline .eml') + ').', 'ok');
            renderDetail(root, protocolo);
          } catch (e) { toast('Erro ao enviar: ' + e.message, 'err'); }
        }
      })
    ]));

    return fs;
  }

  // Ícone por tipo de anexo (planilha de redistribuição vs. PDF).
  function iconeAnexo(nome) {
    const ext = String(nome || '').toLowerCase().split('.').pop();
    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') return '📊';
    return '📄';
  }

  window.Lista = { render, openChamado };
})();
