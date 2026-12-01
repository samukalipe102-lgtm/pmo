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
    root.appendChild(el('div', { text: '⏳ Carregando chamado...' }));
    let ch;
    try { ch = await API.chamado(protocolo); } catch (e) { root.innerHTML = ''; toast('Erro: ' + e.message, 'err'); return; }
    root.innerHTML = '';

    const pep = (ch.conclusao && (ch.conclusao.codigoPepGerado || ch.conclusao.codigoPep)) || (ch.form_data && (ch.form_data.codigoPep || ch.form_data.numeroPep || ch.form_data.pep)) || '';

    // ---- Layout com menu lateral (Menu de Opções) + área principal ----
    const layout = el('div', { class: 'cd-layout' });

    // Menu lateral esquerdo
    const side = el('div', { class: 'cd-side' });
    side.appendChild(el('div', { class: 'cd-sidebox' }, [
      el('div', { class: 'cd-sidebox-title', text: 'Menu de Opções' }),
      el('div', { class: 'cd-sidebox-body' }, [
        el('a', { href: '#', class: 'cd-sidelink', text: 'Ir para o Chamado', onclick: (e) => { e.preventDefault(); root.scrollIntoView({ behavior: 'smooth' }); } })
      ])
    ]));
    const sinalizadores = ['Tramites Não Lidos', 'Indicados como Sugestão', 'Representado sem Distribuidor', 'Dependendo de minha Aprovação', 'Dependendo de Aprovação', 'Minhas Aprovações', 'Chamados reprovados'];
    side.appendChild(el('div', { class: 'cd-sidebox' }, [
      el('div', { class: 'cd-sidebox-title', text: 'Sinalizadores' }),
      el('div', { class: 'cd-sidebox-body' }, sinalizadores.map(s => el('div', { class: 'cd-sinal', text: s })))
    ]));
    layout.appendChild(side);

    const main = el('div', { class: 'cd-main' });
    layout.appendChild(main);
    root.appendChild(layout);

    // Breadcrumb + título
    main.appendChild(el('div', { class: 'cd-breadcrumb', html: 'Lista de Chamados ▶ <b>' + ch.protocolo + '</b>' }));
    main.appendChild(el('div', { class: 'cd-title', html: '<b>' + ch.protocolo + '</b> - ' + (ch.caminho || ch.servico_nome || '') + (pep ? ' / ' + pep : '') }));
    main.appendChild(el('div', { class: 'cd-subhead' }, [
      el('span', { html: 'Aberto por <b>Samuel Filipe</b> em ' + fmtDateTime(ch.criado_em) + ' 📎' }),
      el('span', { class: 'cd-subhead-right', html: 'Solicitante: <b>' + (ch.solicitante_nome || ch.solicitante_email || '—') + '</b> &nbsp;|&nbsp; Versão de Origem: <b>' + (ch.versao_origem || 'v1.0') + '</b>' })
    ]));

    // Barra de menus superiores: Registrar novo Trâmite | Chamado ▾ | Trâmites ▾ | Ações ▾
    const dd = (label, itens) => {
      const menu = el('div', { class: 'cd-dd-menu' }, itens.map(i => el('div', { class: 'cd-dd-item', text: i })));
      const wrap = el('span', { class: 'cd-dd' }, [el('span', { class: 'cd-menu', text: label }), menu]);
      wrap.addEventListener('click', (e) => { e.stopPropagation(); document.querySelectorAll('.cd-dd.open').forEach(x => { if (x !== wrap) x.classList.remove('open'); }); wrap.classList.toggle('open'); });
      return wrap;
    };
    document.addEventListener('click', () => document.querySelectorAll('.cd-dd.open').forEach(x => x.classList.remove('open')));
    main.appendChild(el('div', { class: 'cd-actionbar' }, [
      el('span', { class: 'cd-menu cd-menu-strong', text: 'Registrar novo Trâmite' }),
      dd('Chamado ▾', ['Detalhes', 'Visualizar Chamado', 'Iniciar Chat', 'Copiar solicitação', 'Equipamentos', 'Traduzir texto', 'Log de chamados', 'Formulários']),
      dd('Trâmites ▾', ['Exibir Trâmites', 'Registrar novo Trâmite', 'Trâmites não lidos']),
      dd('Ações ▾', ['Registrar novo Trâmite', 'Visualizar Anexos', 'Chamado ▶', 'Trâmites ▶'])
    ]));

    // Bloco "Informações do Chamado" em 3 colunas.
    const statusBadge = el('span', { class: 'status-badge status-' + (ch.status || '').replace(/\s/g, ''), text: ch.status || '' });
    const infoFs = el('fieldset', { class: 'cd-info' }, [el('legend', { text: 'Informações do Chamado' })]);
    const isNode = (v) => v && typeof v === 'object' && typeof v.nodeType === 'number';
    const col = (pares) => el('div', { class: 'cd-info-col' }, pares.map(([k, v]) => el('div', { class: 'cd-info-item' }, [el('span', { class: 'cd-info-k', text: k + ':' }), (isNode(v) ? v : el('span', { class: 'cd-info-v', text: v == null || v === '' ? '—' : String(v) }))])));
    infoFs.appendChild(el('div', { class: 'cd-info-cols' }, [
      col([['Produto', ch.produto || 'BS Finanças'], ['Responsável', 'Samuel Filipe'], ['LoS', (ch.form_data && ch.form_data.los) || '—']]),
      col([['Caminho', ch.caminho || ch.servico_nome || '—'], ['Status', statusBadge], ['Versão de Liberação', ch.versao_origem || 'v1.0']]),
      col([['Natureza', ch.natureza || '—'], ['Prioridade', ch.severidade || 'Média']])
    ]));
    main.appendChild(infoFs);

    // Barra de paginação de trâmites.
    const nTram = (ch.timeline || []).length || 1;
    main.appendChild(el('div', { class: 'cd-tram-pager' }, [
      el('span', { class: 'pg-btn', text: '◀◀' }), el('span', { class: 'pg-btn', text: '◀' }),
      el('span', { class: 'pg-info', text: 'Trâmite 1 de ' + nTram }),
      el('span', { class: 'pg-btn', text: '▶' }), el('span', { class: 'pg-btn', text: '▶▶' }),
      el('span', { style: 'margin-left:10px;', html: 'Data: <b>' + fmtDateTime(ch.criado_em) + '</b> &nbsp; Gerador: <b>Samuel Filipe</b>' }),
      el('span', { class: 'cd-menu', style: 'margin-left:auto;', text: 'Exibir Trâmites ▾' })
    ]));

    // Daqui em diante, os blocos de conteúdo continuam dentro de `main` (reatribui root->main abaixo).
    root = main;

    // Mapa de rótulos (catálogo do serviço + humanizador).
    const labelMap = await labelMapFor(ch.servico_id);
    const rotulo = (k) => labelMap[k] || humanizeKey(k);
    const fmtVal = (k, v) => {
      if (v === true) return 'Sim';
      if (v === false) return 'Não';
      if (v == null || v === '') return '-';
      if (/valor|honorario|bruto|despesa/i.test(k) && typeof v === 'number') return 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
      return String(v);
    };

    // Dados do formulário (read-only) — rótulos formais, tabela de duas colunas.
    const fs1 = el('fieldset', {}, [el('legend', { text: 'Dados do Chamado' })]);
    const grid = el('table', { class: 'grid' });
    grid.appendChild(el('tr', {}, [el('th', { text: 'Campo' }), el('th', { text: 'Valor' })]));
    grid.appendChild(el('tr', {}, [el('td', { text: 'Serviço / Caminho' }), el('td', { text: ch.servico_nome || '' })]));
    grid.appendChild(el('tr', {}, [el('td', { text: 'Título' }), el('td', { text: ch.titulo || '' })]));
    grid.appendChild(el('tr', {}, [el('td', { text: 'Natureza' }), el('td', { text: ch.natureza || '' })]));
    grid.appendChild(el('tr', {}, [el('td', { text: 'Severidade' }), el('td', { text: ch.severidade || '' })]));
    Object.entries(ch.form_data || {}).forEach(([k, v]) => {
      if (v === '' || v == null || v === false) return; // oculta vazios/checkbox não marcado
      grid.appendChild(el('tr', {}, [el('td', { text: rotulo(k) }), el('td', { text: fmtVal(k, v) })]));
    });
    fs1.appendChild(grid);
    root.appendChild(fs1);

    // Resultado da conclusão — rótulos formais.
    if (ch.conclusao && Object.keys(ch.conclusao).length) {
      const fsc = el('fieldset', {}, [el('legend', { text: 'Resultado da Conclusão' })]);
      const gc = el('table', { class: 'grid' });
      gc.appendChild(el('tr', {}, [el('th', { text: 'Campo' }), el('th', { text: 'Valor' })]));
      Object.entries(ch.conclusao).forEach(([k, v]) => {
        if (k === 'servicoId') return; // não expõe id técnico
        gc.appendChild(el('tr', {}, [el('td', { text: rotulo(k) }), el('td', { text: fmtVal(k, v) })]));
      });
      fsc.appendChild(gc);
      root.appendChild(fsc);
    }

    // Timeline
    const fs2 = el('fieldset', {}, [el('legend', { text: 'Histórico / Timeline' })]);
    const tt = el('table', { class: 'grid' });
    tt.appendChild(el('tr', {}, [el('th', { text: 'Data' }), el('th', { text: 'Tipo' }), el('th', { text: 'Descrição' })]));
    (ch.timeline || []).forEach(t => tt.appendChild(el('tr', {}, [el('td', { text: t.ts }), el('td', { text: t.tipo }), el('td', { text: t.descricao })])));
    fs2.appendChild(tt);
    root.appendChild(fs2);

    // Anexos gerados
    const fs3 = el('fieldset', {}, [el('legend', { text: 'Anexos' })]);
    if (!(ch.anexos || []).length) fs3.appendChild(el('div', { text: '(sem anexos)' }));
    (ch.anexos || []).forEach(a => {
      fs3.appendChild(el('div', {}, [
        el('a', { href: '/api/pdf/' + a.caminho_rel, target: '_blank', text: iconeAnexo(a.nome) + ' ' + a.nome + ' (' + (a.origem || '') + ')' })
      ]));
    });
    root.appendChild(fs3);

    // Emails
    const fs4 = el('fieldset', {}, [el('legend', { text: 'E-mails' })]);
    if (!(ch.emails || []).length) fs4.appendChild(el('div', { text: '(sem e-mails)' }));
    (ch.emails || []).forEach(e => {
      fs4.appendChild(el('div', { style: 'border-bottom:1px solid #eee; padding:3px 0;' }, [
        el('div', { html: `<strong>[${e.direcao}]</strong> ${e.assunto || ''} — <em>${e.ts || ''}</em>` }),
        el('div', { style: 'color:#555;', text: 'Para: ' + (e.para || '') + (e.cc ? ' | CC: ' + e.cc : '') })
      ]));
    });
    root.appendChild(fs4);

    // Painel de resposta / conclusão
    const actionWrap = el('div', { style: 'margin-top:8px;' });
    root.appendChild(actionWrap);

    // Serviço 05 — Redistribuição de Horas: geração dos comprovantes DENTRO do app (operador).
    const ehRedistribuicao = ch.servico_id === 5 && /redistribui/i.test(JSON.stringify(ch.form_data || {}));
    if (ehRedistribuicao) {
      const box = el('fieldset', {}, [el('legend', { text: 'Redistribuição de Horas — Evidências' })]);
      box.appendChild(el('div', { style: 'color:#555; margin-bottom:6px; font-size:12px;', text: 'Gere a planilha oficial (.xlsx) e o PDF da Pricing Tool atualizada com as novas horas. Os arquivos ficam disponíveis para download e já entram no envio da resposta.' }));
      async function gerar(msg) {
        try {
          const out = await API.gerarEvidencias(protocolo, { atualizarPricing: true });
          const nomes = (out.anexos || []).map(a => a.filename);
          toast(msg + ' ' + (out.pricingAtualizada ? '(Pricing Tool atualizada)' : '(Pricing não localizada)'), 'ok');
          (out.anexos || []).forEach(a => { if (a.caminho_rel) window.open('/api/pdf/' + a.caminho_rel, '_blank'); });
          renderDetail(root, protocolo); // anexos 'gerado' aparecem no checklist de resposta
        } catch (e) { toast('Erro ao gerar evidências: ' + e.message, 'err'); }
      }
      box.appendChild(el('div', { class: 'btn-row' }, [
        el('button', { class: 'btn primary', text: '📊 Gerar Planilha de Redistribuição (.xlsx)', onclick: () => gerar('Planilha gerada.') }),
        el('button', { class: 'btn', text: '📄 Gerar Pricing Tool Atualizada (.pdf)', onclick: () => gerar('Pricing Tool atualizada gerada.') })
      ]));
      actionWrap.appendChild(box);
    }

    if (ch.status === 'Aberto') {
      actionWrap.appendChild(el('button', {
        class: 'btn primary', text: '✔ Confirmar Conclusão', onclick: async () => {
          try {
            const out = await API.concluir(protocolo);
            toast('Chamado concluído.', 'ok');
            const r = out.resultado || {};
            const msg = Object.entries(r).map(([k, v]) => k + ': ' + v).join('\n');
            if (msg) toast('Resultado: ' + msg, 'ok');
            // recarrega detalhe (status concluído -> painel de resposta aparece)
            renderDetail(root, protocolo);
          } catch (e) { toast('Erro ao concluir: ' + e.message, 'err'); }
        }
      }));
      let replyShown = false;
      actionWrap.appendChild(el('div', { style: 'margin-top:6px;' }, [
        el('button', {
          class: 'btn', text: '✉ Responder Solicitante', onclick: (e) => {
            if (replyShown) return; replyShown = true; e.target.disabled = true;
            root.appendChild(buildReplyPanel(ch, root, protocolo));
          }
        })
      ]));
    } else {
      // já concluído: mostra painel de resposta manual
      actionWrap.appendChild(buildReplyPanel(ch, root, protocolo));
    }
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
