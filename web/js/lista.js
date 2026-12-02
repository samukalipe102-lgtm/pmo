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

  async function render(root) {
    root.innerHTML = '';
    let rows = [];
    try { rows = await API.chamados(); } catch (e) { toast('Erro: ' + e.message, 'err'); }

    const layout = el('div', { class: 'cl-layout' });

    // ----- Painel esquerdo: Menu de Opções -----
    const side = el('div', { class: 'cl-side' });
    // Bloco "Ir para o Chamado"
    const buscaInput = el('input', { type: 'text', placeholder: 'Nº (7 dígitos)', style: 'width:120px;' });
    const irBloco = el('div', { class: 'cl-sidebox' }, [
      el('div', { class: 'cl-sidebox-title', text: 'Ir para o Chamado' }),
      el('div', { class: 'cl-sidebox-body' }, [
        buscaInput,
        el('button', { class: 'btn', text: 'Ir', onclick: () => { const p = buscaInput.value.trim(); if (p) openChamado(p); } })
      ])
    ]);
    side.appendChild(irBloco);
    // Bloco "Sinalizadores" com contadores
    const abertos = rows.filter(r => r.status === 'Aberto').length;
    const concl = rows.filter(r => r.status === 'Concluído').length;
    const canc = rows.filter(r => r.status === 'Cancelado').length;
    const sinal = [
      ['Tramites Não Lidos', abertos], ['Indicados como Sugestão', 0],
      ['Dependendo de minha Aprovação', 0], ['Dependendo de Aprovação', abertos],
      ['Minhas Aprovações', concl], ['Chamados reprovados', canc]
    ];
    const sinalBloco = el('div', { class: 'cl-sidebox' }, [
      el('div', { class: 'cl-sidebox-title', text: 'Sinalizadores' }),
      el('div', { class: 'cl-sidebox-body' }, sinal.map(([lbl, n]) =>
        el('div', { class: 'cl-sinal' }, [el('span', { text: lbl }), el('span', { class: 'cl-sinal-badge', text: String(n) })])
      ))
    ]);
    side.appendChild(sinalBloco);
    layout.appendChild(side);

    // ----- Área principal -----
    const main = el('div', { class: 'cl-main' });
    // Barra de menus clássicos
    const menubar = el('div', { class: 'cl-menubar' }, [
      el('span', { class: 'cl-menu', html: 'Visão: <b>Visão Padrão</b> ▾' }),
      el('span', { class: 'cl-menu', html: 'Filtros: <b>Nenhum Filtro</b> ▾' }),
      el('span', { class: 'cl-menu', html: 'Status ▾' }),
      el('span', { class: 'cl-menu', html: 'Ações ▾' })
    ]);
    main.appendChild(menubar);

    const table = el('table', { class: 'grid cl-grid' });
    const cols = ['Título', 'Motivo Alteração Status', 'Número do Chamado', 'Status', 'Produto', 'Caminho', 'Data Abertura', 'Data de Fechamento', 'Anexos'];
    table.appendChild(el('thead', {}, [el('tr', {}, cols.map(h => el('th', { text: h })))]));
    const tbody = el('tbody');
    table.appendChild(tbody);

    if (!rows.length) tbody.appendChild(el('tr', {}, [el('td', { colspan: String(cols.length), text: '(nenhum chamado registrado ainda)' })]));

    rows.forEach(r => {
      const statusBadge = el('span', { class: 'status-badge status-' + (r.status || '').replace(/\s/g, ''), text: r.status || '' });
      const motivo = r.status === 'Cancelado' ? 'Cancelamento' : (r.status === 'Concluído' ? 'Conclusão' : '');
      const nAnexos = (r.anexos_count != null ? r.anexos_count : '');
      const tr = el('tr', {}, [
        el('td', { text: r.titulo || '-' }),
        el('td', { text: motivo }),
        el('td', { text: r.protocolo }),
        el('td', {}, [statusBadge]),
        el('td', { text: r.produto || '' }),
        el('td', { text: r.caminho || '' }),
        el('td', { text: fmtDateTime(r.criado_em) }),
        el('td', { text: r.concluido_em ? (fmtDateTime(r.concluido_em.includes('T') ? r.concluido_em : '') || r.concluido_em) : '-' }),
        el('td', { text: '📎' })
      ]);
      tr.style.cursor = 'pointer';
      tr.addEventListener('click', () => openChamado(r.protocolo));
      tbody.appendChild(tr);
    });
    main.appendChild(table);
    // paginação inferior
    main.appendChild(el('div', { class: 'cl-footer' }, [
      el('span', { text: 'Página 1 de 1' }),
      el('span', { class: 'cl-menu', html: 'Pesquisar ▾' })
    ]));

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
    const side = el('div', { class: 'cd-side' }, [
      el('div', { class: 'cd-side-head' }, [el('span', { text: 'Menu de Opções' }), el('span', { class: 'cd-side-tog', text: '«' })]),
      el('div', { class: 'cd-side-item' }, [el('span', { html: '▶ Ir para o Chamado' }), el('span', { class: 'cd-side-tog', text: '+' })]),
      el('div', { class: 'cd-side-item cd-side-grp' }, [el('span', { html: '🗂️ Sinalizadores' }), el('span', { class: 'cd-side-tog', text: '-' })]),
      el('div', { class: 'cd-side-list' }, ['Tramites Não Lidos', 'Indicados como Sugestão', 'Representado sem Distribuidor', 'Dependendo de minha Aprovação', 'Dependendo de Aprovação', 'Minhas Aprovações', 'Chamados reprovados']
        .map(t => el('div', { class: 'cd-side-sinal', text: t })))
    ]);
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
    const itemConcluir = aberto ? [{ html: '✔️ Concluir Chamado', onclick: concluir }] : [];

    main.appendChild(el('div', { class: 'cd-toprow' }, [
      el('div', { class: 'cd-breadcrumb', html: 'Lista de Chamados ▶ ' + esc(ch.protocolo) }),
      el('div', { class: 'cd-topmenus' }, [
        aberto ? el('span', { class: 'cd-menu cd-menu-ok', html: '✔️ Concluir Chamado', onclick: concluir }) : null,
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

    // ===== Trâmites: 1 = abertura (descrição + anexos); demais = timeline; último = conclusão oficial =====
    const linkAnexo = (a) => '<a class="cd-anexo-link" target="_blank" href="' + (a.caminho_rel ? '/api/pdf/' + esc(a.caminho_rel) : '#') + '">' + esc(a.nome) + '</a>';
    const anexosAbertura = (ch.anexos || []).filter(a => a.origem !== 'gerado');
    const anexosGerados = (ch.anexos || []).filter(a => a.origem === 'gerado');
    const tramites = [];
    tramites.push({
      data: fmtDateTimeSeg(ch.criado_em), gerador: operador,
      html: (ch.descricao || esc(ch.titulo || ch.servico_nome || '')) +
        (anexosAbertura.length ? '<p class="cd-anexos-p">Anexos: ' + anexosAbertura.map(linkAnexo).join(' &nbsp; ') + '</p>' : '')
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
          (anexosGerados.length ? '<p class="cd-anexos-p">Documentos gerados: ' + anexosGerados.map(linkAnexo).join(' &nbsp; ') + '</p>' : '')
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

    const chkEmail = el('input', { type: 'checkbox' });
    const emailBox = el('div', { class: 'cd-email-box', style: 'display:none;' });
    const paraInp = el('input', { type: 'text', value: ch.solicitante_email || '', style: 'width:100%;' });
    const ccInp = el('input', { type: 'text', placeholder: 'cc@exemplo.com', style: 'width:100%;' });
    const assInp = el('input', { type: 'text', value: 'Re: ' + (ch.gmail_subject || ch.servico_nome || ('Chamado ' + ch.protocolo)), style: 'width:100%;' });
    const fldE = (lbl, ctrl) => el('div', { class: 'row', style: 'margin:3px 0;' }, [el('div', { class: 'field', style: 'width:100%;' }, [el('label', { text: lbl, style: 'min-width:60px;' }), ctrl])]);
    emailBox.appendChild(fldE('Para', paraInp));
    emailBox.appendChild(fldE('CC', ccInp));
    emailBox.appendChild(fldE('Assunto', assInp));
    chkEmail.addEventListener('change', () => { emailBox.style.display = chkEmail.checked ? '' : 'none'; });
    m.body.appendChild(el('label', { class: 'cd-chk', style: 'display:flex; gap:6px; align-items:center; margin-top:8px;' }, [
      chkEmail, document.createTextNode('Enviar resposta de conclusão por e-mail ao solicitante (Gmail)')
    ]));
    m.body.appendChild(emailBox);

    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [
      el('button', {
        class: 'btn btn-classic', html: UI.icoCheck() + 'Concluir', onclick: async () => {
          const done = UI.progressOverlay('Aguarde...', 'Concluindo chamado...');
          try {
            await API.concluir(protocolo, { parecer: parecer.value });
            if (chkEmail.checked) { try { await API.responder(protocolo, { para: paraInp.value, cc: ccInp.value, assunto: assInp.value, corpo: parecer.value, anexosSelecionados: [] }); } catch (_) {} }
            await done(); m.close(); toast('Chamado concluído.', 'ok'); renderDetail(root, protocolo);
          } catch (e) { await done(); toast('Erro ao concluir: ' + e.message, 'err'); }
        }
      }),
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
