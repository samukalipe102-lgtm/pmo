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
    root.appendChild(el('h2', { class: 'page-title', text: 'Lista de Chamados' }));

    let rows = [];
    try { rows = await API.chamados(); } catch (e) { toast('Erro: ' + e.message, 'err'); }

    const table = el('table', { class: 'grid' });
    const thead = el('thead', {}, [el('tr', {}, ['Protocolo', 'Serviço', 'Cliente', 'Status', 'Abertura', 'Vencimento/SLA', 'Ações'].map(h => el('th', { text: h })))]);
    const tbody = el('tbody');
    table.appendChild(thead);
    table.appendChild(tbody);

    const slaCells = []; // {td, venc, status}

    if (!rows.length) {
      tbody.appendChild(el('tr', {}, [el('td', { colspan: '7', text: '(nenhum chamado registrado ainda)' })]));
    }

    rows.forEach(r => {
      const cliente = (r.form_data && r.form_data.cliente) || '-';
      const statusBadge = el('span', { class: 'status-badge status-' + (r.status || '').replace(/\s/g, ''), text: r.status || '' });
      const slaTd = el('td');
      const tr = el('tr', {}, [
        el('td', { text: r.protocolo }),
        el('td', { text: r.servico_nome || '' }),
        el('td', { text: cliente }),
        el('td', {}, [statusBadge]),
        el('td', { text: fmtDateTime(r.criado_em) }),
        slaTd,
        el('td', {}, [el('button', { class: 'btn', text: 'Abrir', onclick: (e) => { e.stopPropagation(); openChamado(r.protocolo); } })])
      ]);
      tr.style.cursor = 'pointer';
      tr.addEventListener('click', () => openChamado(r.protocolo));
      tbody.appendChild(tr);

      const active = r.status === 'Aberto';
      slaCells.push({ td: slaTd, venc: r.vencimento_em, active });
    });

    root.appendChild(table);

    function paint() {
      slaCells.forEach(c => {
        if (!c.active) { c.td.innerHTML = ''; c.td.appendChild(el('span', { text: '—' })); return; }
        const s = slaInfo(c.venc);
        c.td.innerHTML = '';
        c.td.appendChild(el('span', { class: 'sla ' + s.cls, text: s.text }));
      });
    }
    paint();
    const timer = setInterval(() => {
      if (!document.body.contains(table)) { clearInterval(timer); return; }
      paint();
    }, 1000);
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

    const statusBadge = el('span', { class: 'status-badge status-' + (ch.status || '').replace(/\s/g, ''), text: ch.status || '' });
    root.appendChild(el('div', { class: 'row' }, [
      el('span', { class: 'proto', text: 'Chamado ' + ch.protocolo }),
      statusBadge,
      el('span', { text: ch.servico_nome || '' })
    ]));

    // Dados do formulário (read-only)
    const fs1 = el('fieldset', {}, [el('legend', { text: 'Dados do Chamado' })]);
    const grid = el('table', { class: 'grid' });
    grid.appendChild(el('tr', {}, [el('th', { text: 'Campo' }), el('th', { text: 'Valor' })]));
    grid.appendChild(el('tr', {}, [el('td', { text: 'Título' }), el('td', { text: ch.titulo || '' })]));
    grid.appendChild(el('tr', {}, [el('td', { text: 'Natureza' }), el('td', { text: ch.natureza || '' })]));
    grid.appendChild(el('tr', {}, [el('td', { text: 'Severidade' }), el('td', { text: ch.severidade || '' })]));
    Object.entries(ch.form_data || {}).forEach(([k, v]) => {
      grid.appendChild(el('tr', {}, [el('td', { text: k }), el('td', { text: String(v) })]));
    });
    fs1.appendChild(grid);
    root.appendChild(fs1);

    // Resultado da conclusão
    if (ch.conclusao && Object.keys(ch.conclusao).length) {
      const fsc = el('fieldset', {}, [el('legend', { text: 'Resultado da Conclusão' })]);
      Object.entries(ch.conclusao).forEach(([k, v]) => fsc.appendChild(el('div', { text: k + ': ' + v })));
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
        el('a', { href: '/api/pdf/' + a.caminho_rel, target: '_blank', text: '📄 ' + a.nome + ' (' + (a.origem || '') + ')' })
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
        fs.appendChild(el('label', { style: 'display:flex; gap:6px; align-items:center;' }, [cb, document.createTextNode('📄 ' + a.nome)]));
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

  window.Lista = { render, openChamado };
})();
