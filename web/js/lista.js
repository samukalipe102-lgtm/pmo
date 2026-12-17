// Lista de Chamados + Detalhes / Conclusão do Chamado (padrão Central de Solicitações 0800 – PMO).
(function () {
  const { el, toast } = UI;
  const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const STATUS = ['Aberto', 'Em Andamento', 'Concluído', 'Cancelado'];
  const ABERTOS = ['Aberto', 'Em Andamento'];
  // "28/11/2026, 03:51" (aceita ISO ou texto pt-BR já formatado).
  function dataHora(v) {
    if (!v) return '';
    const m = String(v).match(/^(\d{2}\/\d{2}\/\d{4})[,\s]+(\d{2}:\d{2})/);
    if (m) return m[1] + ', ' + m[2];
    const d = new Date(v);
    if (isNaN(d)) return String(v);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  const SEV = { 'Baixa': 'baixa', 'Média': 'media', 'Media': 'media', 'Alta': 'alta', 'Crítica': 'critica', 'Critica': 'critica' };
  const badgeSev = (s) => el('span', { class: 'lc-badge sev-' + (SEV[s] || 'media'), text: s || 'Média' });
  const badgeSla = (sla) => el('span', { class: 'lc-badge sla-' + ((sla && sla.codigo) || 'na'), text: (sla && sla.rotulo) || '—' });
  const badgeSt = (s) => el('span', { class: 'lc-badge st-' + String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-'), text: s || '' });
  const ico = {
    doc: '<svg viewBox="0 0 12 12" width="11" height="11"><path d="M2 1h5l3 3v7H2z" fill="#FFF" stroke="#4A5A6A"/><path d="M7 1v3h3" fill="none" stroke="#4A5A6A"/></svg>',
    clip: '<svg viewBox="0 0 12 12" width="11" height="11"><path d="M8 3.5L4.2 7.3a1 1 0 001.4 1.4L9.5 4.8a2 2 0 00-2.8-2.8L2.8 5.9a3 3 0 004.2 4.2L10 7" fill="none" stroke="#4A5A6A" stroke-width="1.1"/></svg>',
    mail: '<svg viewBox="0 0 12 12" width="11" height="11"><rect x="1" y="2.5" width="10" height="7" fill="#FFF" stroke="#4A5A6A"/><path d="M1 3l5 3.5L11 3" fill="none" stroke="#4A5A6A"/></svg>',
    form: '<svg viewBox="0 0 12 12" width="11" height="11"><rect x="1.5" y="1" width="9" height="10" fill="#FFF" stroke="#4A5A6A"/><path d="M3.5 4h5M3.5 6h5M3.5 8h3" stroke="#4A5A6A"/></svg>',
    calc: '<svg viewBox="0 0 12 12" width="11" height="11"><rect x="2" y="1" width="8" height="10" fill="#FFF" stroke="#4A5A6A"/><rect x="3.5" y="2.5" width="5" height="2" fill="#9FB3C8"/><path d="M4 6.5h1M7 6.5h1M4 8.5h1M7 8.5h1" stroke="#4A5A6A"/></svg>',
    ok: '<svg viewBox="0 0 12 12" width="11" height="11"><circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor"/><path d="M3.8 6.2l1.5 1.5 3-3.1" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
    reload: '<svg viewBox="0 0 12 12" width="11" height="11"><path d="M10 6a4 4 0 11-1.2-2.9" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M9.6 1.2v2.4H7.2" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
    x: '<svg viewBox="0 0 12 12" width="11" height="11"><circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor"/><path d="M4.2 4.2l3.6 3.6M7.8 4.2L4.2 7.8" stroke="currentColor" stroke-width="1.1"/></svg>'
  };

  // ======================= LISTA DE CHAMADOS =======================
  const F = { status: 'Todos', q: '' };
  async function render(root) {
    root.innerHTML = '';
    const painel = el('div', { class: 'lc-panel' });
    const corpo = el('div', { class: 'lc-body' });
    const tgL = controleQuadrado(corpo, true);
    painel.appendChild(el('div', { class: 'lc-head', onclick: () => { corpo.classList.toggle('closed'); tgL.sync(); } }, [el('span', { text: 'Lista de Chamados' }), tgL]));
    painel.appendChild(corpo);
    root.appendChild(el('div', { class: 'lc-wrap' }, [painel]));

    const selSt = el('select', { class: 'lc-sel', 'data-k': 'filtro-status' }, ['Todos'].concat(STATUS).map(s => el('option', { value: s, text: s })));
    selSt.value = F.status;
    const busca = el('input', { type: 'text', class: 'lc-busca', 'data-k': 'filtro-busca', placeholder: 'Protocolo, título ou serviço', value: F.q });
    const btnAt = el('button', { class: 'lc-btn', 'data-act': 'atualizar', html: ico.reload + ' Atualizar' });
    const btnNovo = el('button', { class: 'lc-btn lc-btn-novo', 'data-act': 'novo-chamado', text: '+ Novo Chamado', onclick: () => App.navigate('novo') });
    corpo.appendChild(el('div', { class: 'lc-filtros' }, [
      el('label', { class: 'lc-lbl' }, [document.createTextNode('Status:'), selSt]),
      el('label', { class: 'lc-lbl' }, [document.createTextNode('Busca:'), busca]),
      btnAt, el('div', { class: 'lc-spacer' }), btnNovo
    ]));
    const kpis = el('div', { class: 'lc-kpis' });
    corpo.appendChild(kpis);
    const area = el('div', { class: 'lc-area' });
    corpo.appendChild(area);

    let rows = [];
    async function carregar() {
      try { rows = await API.chamados(); } catch (e) { toast('Erro: ' + e.message, 'err'); rows = []; }
      kpis.innerHTML = '';
      STATUS.forEach(s => kpis.appendChild(el('div', { class: 'lc-kpi', 'data-kpi': s }, [
        el('div', { class: 'lc-kpi-l', text: s.toUpperCase() }), el('div', { class: 'lc-kpi-v', text: String(rows.filter(r => r.status === s).length) })])));
      pintar();
    }
    function pintar() {
      F.status = selSt.value; F.q = busca.value;
      const q = F.q.trim().toLowerCase();
      const vis = rows.filter(r => (F.status === 'Todos' || r.status === F.status) &&
        (!q || [r.protocolo, r.titulo, r.servico_nome, r.caminho, r.meta && r.meta.servicoRotulo, r.meta && r.meta.trilha].some(v => String(v || '').toLowerCase().includes(q))));
      area.innerHTML = '';
      const t = el('table', { class: 'lc-grid' });
      t.appendChild(el('thead', {}, [el('tr', {}, ['Protocolo', 'Abertura', 'Serviço', 'Solicitante', 'Severidade', 'SLA', 'Status'].map(h => el('th', { text: h })))]));
      const tb = el('tbody');
      if (!vis.length) tb.appendChild(el('tr', {}, [el('td', { colspan: '7', class: 'lc-vazio', text: 'Nenhum chamado encontrado para os filtros.' })]));
      vis.forEach(r => {
        const m = r.meta || {};
        tb.appendChild(el('tr', { 'data-protocolo': r.protocolo }, [
          el('td', {}, [el('a', { href: '#', class: 'lc-link', 'data-act': 'abrir', text: r.protocolo, onclick: (e) => { e.preventDefault(); openChamado(r.protocolo); } })]),
          el('td', { class: 'lc-nw', text: dataHora(r.criado_em) }),
          el('td', {}, [el('div', { class: 'lc-serv', text: m.servicoRotulo || r.servico_nome }), el('div', { class: 'lc-trilha', text: m.trilha || r.caminho || '' })]),
          el('td', { text: r.solicitante_nome || 'Samuel Filipe' }),
          el('td', {}, [badgeSev(r.severidade)]),
          el('td', {}, [badgeSla(m.sla)]),
          el('td', {}, [badgeSt(r.status)])
        ]));
      });
      t.appendChild(tb);
      area.appendChild(t);
    }
    selSt.addEventListener('change', pintar);
    busca.addEventListener('input', pintar);
    btnAt.addEventListener('click', carregar);
    await carregar();
  }

  // ======================= DETALHES / CONCLUSÃO =======================
  function openChamado(protocolo) {
    App.openChamadoTab(protocolo, (root) => renderDetail(root, protocolo));
  }
  // Controle quadrado ▲ / ▼ no canto direito dos cabeçalhos (recolhe/expande o painel).
  const TRI_UP = '<svg viewBox="0 0 8 8" width="7" height="7"><path d="M4 1.5L7 6H1z" fill="#1F4E78"/></svg>';
  const TRI_DN = '<svg viewBox="0 0 8 8" width="7" height="7"><path d="M4 6.5L7 2H1z" fill="#1F4E78"/></svg>';
  function controleQuadrado(corpo, aberto) {
    const b = el('span', { class: 'ct-tog', 'data-act': 'recolher', title: aberto ? 'Recolher' : 'Expandir', html: aberto ? TRI_UP : TRI_DN });
    b.sync = () => { const ab = !corpo.classList.contains('closed'); b.innerHTML = ab ? TRI_UP : TRI_DN; b.title = ab ? 'Recolher' : 'Expandir'; };
    return b;
  }
  // Bloco sanfonado com cabeçalho cinza-azulado.
  function accordion(titulo, icone, corpo, { aberto = true, k } = {}) {
    const b = el('div', { class: 'ct-body' + (aberto ? '' : ' closed') }, corpo);
    const car = controleQuadrado(b, aberto);
    const h = el('div', { class: 'ct-sec-h', 'data-sec': k || titulo, onclick: () => { b.classList.toggle('closed'); car.sync(); } },
      [el('span', { class: 'ct-sec-t', html: (icone || '') + ' ' + esc(titulo) }), car]);
    return el('div', { class: 'ct-sec', 'data-k': k || '' }, [h, b]);
  }
  function painelLateral(titulo, corpo, k) {
    const b = el('div', { class: 'ct-side-b' }, corpo);
    const tg = controleQuadrado(b, true);
    return el('div', { class: 'ct-side-p', 'data-k': k || '' }, [el('div', { class: 'ct-side-h', onclick: () => { b.classList.toggle('closed'); tg.sync(); } }, [el('span', { text: titulo }), tg]), b]);
  }
  const linkArquivo = (a) => a.caminho_rel ? el('a', { class: 'ct-link', target: '_blank', href: '/api/pdf/' + a.caminho_rel, text: a.nome }) : el('span', { text: a.nome });

  async function renderDetail(root, protocolo) {
    root.innerHTML = '';
    root.appendChild(el('div', { class: 'ct-loading', text: 'Carregando chamado ' + protocolo + '...' }));
    let ch;
    try { ch = await API.chamado(protocolo); } catch (e) { root.innerHTML = ''; root.appendChild(el('div', { class: 'ct-loading', text: 'Chamado ' + protocolo + ' não encontrado.' })); return; }
    root.innerHTML = '';
    const m = ch.meta || {}, rs = ch.resumo || {}, op = ch.operador || { nome: 'Samuel Filipe', email: '' };
    const aberto = ABERTOS.includes(ch.status);
    const wrap = el('div', { class: 'ct-wrap' });
    root.appendChild(wrap);

    // ---- Cabeçalho do protocolo ----
    wrap.appendChild(el('div', { class: 'ct-top' }, [
      el('span', { class: 'ct-top-l', text: 'Chamado:' }), el('span', { class: 'ct-prot', 'data-k': 'protocolo', text: ch.protocolo }),
      badgeSt(ch.status), m.sla && !['na', 'cancelado'].includes(m.sla.codigo) ? badgeSla(m.sla) : null, el('div', { class: 'lc-spacer' }),
      el('a', { href: '#', class: 'ct-link', 'data-act': 'voltar-lista', html: '<svg viewBox="0 0 10 10" width="9" height="9" style="vertical-align:-1px"><path d="M9 5H1.5M4.5 1.8L1.3 5l3.2 3.2" fill="none" stroke="currentColor" stroke-width="1.3"/></svg> Lista de chamados', onclick: (e) => { e.preventDefault(); App.navigate('lista'); } })
    ]));
    const col = el('div', { class: 'ct-main' }), side = el('div', { class: 'ct-side' });
    wrap.appendChild(el('div', { class: 'ct-cols' }, [col, side]));

    // ---- 1. Dados do Chamado ----
    const td = (t, cls) => el('td', { class: cls, text: t == null || t === '' ? '' : String(t) });
    const grade = el('table', { class: 'ct-grid' }, [
      el('tr', {}, [td('Produto', 'k'), td(ch.produto, 'v'), td('Processo', 'k'), td(ch.processo, 'v')]),
      el('tr', {}, [td('Módulo', 'k'), td(ch.modulo, 'v'), td('Serviço', 'k'), td(m.servicoRotulo, 'v')]),
      el('tr', {}, [td('Caminho', 'k'), el('td', { class: 'v', colspan: '3', text: m.trilha || ch.caminho || '' })]),
      el('tr', {}, [td('Natureza', 'k'), td(ch.natureza || 'Solicitação', 'v'), td('Severidade', 'k'), td(ch.severidade || 'Média', 'v')]),
      el('tr', {}, [td('Abertura', 'k'), td(dataHora(ch.criado_em), 'v'), td('Vencimento', 'k'), td(dataHora(ch.vencimento_em), 'v')]),
      el('tr', {}, [td('Versão de origem', 'k'), td(ch.versao_origem || '2026.1', 'v'), td('Aberto por', 'k'), td(op.nome, 'v')]),
      el('tr', {}, [td('Solicitante', 'k'), td(ch.solicitante_nome || (rs.solicitante && rs.solicitante.nome) || op.nome, 'v'), td('E-mail', 'k'), td(ch.solicitante_email || (rs.solicitante && rs.solicitante.email) || op.email, 'v')])
    ]);
    const campos = rs.campos || [];
    // Descrição: o texto da abertura; sem descrição, monta a partir dos campos registrados no formulário.
    const doForm = campos.filter(c => c.grupo !== 'Dados complementares');
    // Descrição em tópicos: o texto da abertura + os dados registrados no formulário do serviço.
    const base = (doForm.length ? doForm : campos);
    const topicos = base.length ? '<ul class="ct-topicos">' + base.map(c => '<li><b>' + esc(c.rotulo) + ':</b> ' + esc(c.valor) + '</li>').join('') + '</ul>' : '<p>Nenhum campo registrado no formulário.</p>';
    const descHtml = String(ch.descricao || '').trim()
      ? ch.descricao + (base.length ? '<p class="ct-desc-sub">Dados registrados no formulário:</p>' + topicos : '')
      : '<p>Prezados, segue solicitação de <b>' + esc(m.titulo || ch.servico_nome) + '</b> conforme dados registrados no formulário:</p>' + topicos + '<p>Atenciosamente, PMO.</p>';
    col.appendChild(accordion('Dados do Chamado', ico.doc, [
      grade,
      el('div', { class: 'ct-lbl', text: 'Título' }), el('div', { class: 'ct-box', 'data-k': 'titulo', text: ch.titulo || m.titulo || ch.servico_nome }),
      el('div', { class: 'ct-lbl', text: 'Descrição' }), el('div', { class: 'ct-box ct-desc', 'data-k': 'descricao', html: descHtml })
    ], { k: 'dados' }));

    // ---- 2. Formulário do serviço ----
    const tf = el('table', { class: 'ct-form' });
    let grupoAnt = null;
    const variosGrupos = new Set(campos.map(c => c.grupo)).size > 1;
    campos.forEach(c => {
      if (variosGrupos && c.grupo !== grupoAnt) { tf.appendChild(el('tr', { class: 'ct-grp' }, [el('td', { colspan: '2', text: c.grupo })])); grupoAnt = c.grupo; }
      tf.appendChild(el('tr', { 'data-campo': c.chave }, [td(c.rotulo, 'k'), el('td', { class: 'v', text: c.valor })]));
    });
    col.appendChild(accordion('Formulário do serviço ' + Number(ch.servico_id), ico.form,
      campos.length ? [tf] : [el('div', { class: 'ct-vazio', text: 'Nenhum campo do formulário foi registrado neste chamado.' })], { k: 'formulario' }));

    // ---- 3. Pricing vinculado ----
    const pr = ch.pricing;
    const brl = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    col.appendChild(accordion('Pricing vinculado', ico.calc, pr ? [
      el('table', { class: 'ct-form' }, [
        el('tr', {}, [td('Pricing Tool', 'k'), el('td', { class: 'v' }, [el('a', { href: '#', class: 'ct-link', 'data-act': 'abrir-pricing', text: '#' + pr.id + ' — ' + (pr.status || ''), onclick: async (e) => {
          e.preventDefault(); try { const full = await API.getPricing(pr.id); App.navigate('pricing', { loaded: full, protocolo: ch.protocolo }); } catch (er) { toast('Pricing não encontrada: ' + er.message, 'err'); } } })])]),
        el('tr', {}, [td('Cliente', 'k'), td(pr.cliente, 'v')]),
        el('tr', {}, [td('Valor da proposta', 'k'), td(brl(pr.valorProposta), 'v')]),
        el('tr', {}, [td('Margem de engajamento', 'k'), td(pr.margem != null ? pr.margem.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%' : '', 'v')]),
        el('tr', {}, [td('Sócio / Gerente', 'k'), td([pr.socio, pr.gerente].filter(Boolean).join(' / '), 'v')]),
        el('tr', {}, [td('Opportunity Unique ID', 'k'), td(pr.opportunityId, 'v')])
      ])] : [el('div', { class: 'ct-vazio', text: 'Nenhum pricing vinculado a este protocolo.' })], { k: 'pricing' }));

    // ---- 4. Anexos ----
    const anexos = ch.anexos || [];
    const ORIG = { gerado: 'Documento oficial', ri: 'Aprovação R&I', overrun: 'Comprovante de aditivo', proposta: 'Proposta / Pricing', aprovacao: 'Aprovação Sócio/Gerente', upload: 'Abertura' };
    const ta = el('table', { class: 'ct-form' });
    anexos.forEach(a => ta.appendChild(el('tr', {}, [el('td', { class: 'v' }, [linkArquivo(a), a.caminho_rel ? null : el('span', { class: 'ct-mut', text: ' (registrado na abertura, sem arquivo)' })]), el('td', { class: 'v ct-mut', text: (ORIG[a.origem] || a.origem) + ' • ' + (a.criado_em || '') })])));
    col.appendChild(accordion('Anexos', ico.clip, anexos.length ? [ta] : [el('div', { class: 'ct-vazio', text: 'Nenhum anexo neste protocolo.' })], { aberto: false, k: 'anexos' }));

    // ---- 5. Linha do tempo de e-mails ----
    const emails = (ch.emails || []).slice().sort((a, b) => b.id - a.id);
    const caixas = emails.map(e => {
      const env = e.direcao === 'enviado';
      const texto = String(e.corpo || '').replace(/\s+/g, ' ').trim();
      const curto = texto.length > 420;
      const corpo = el('div', { class: 'ct-mail-b', text: curto ? texto.slice(0, 420) + '…' : texto });
      const mais = curto ? el('a', { href: '#', class: 'ct-link', text: 'ver mensagem completa', onclick: (ev) => { ev.preventDefault(); corpo.textContent = e.corpo; corpo.classList.add('full'); mais.remove(); } }) : null;
      const anx = (() => { try { return JSON.parse(e.anexos || '[]'); } catch (_) { return []; } })();
      return el('div', { class: 'ct-mail', 'data-mail': e.direcao }, [
        el('div', { class: 'ct-mail-h' }, [el('span', { class: 'lc-badge ' + (env ? 'mail-env' : 'mail-rec'), text: env ? 'enviada' : 'recebida' }), el('b', { class: 'ct-mail-ass', text: e.assunto || '(sem assunto)' }), el('div', { class: 'lc-spacer' }), el('span', { class: 'ct-mut', text: dataHora(e.ts) })]),
        el('div', { class: 'ct-mail-meta', text: 'De: ' + (e.de || op.email) + ' · Para: ' + (e.para || '') + (e.cc ? ' · Cc: ' + e.cc : '') }),
        corpo, mais,
        anx.length ? el('div', { class: 'ct-mail-meta', text: 'Anexos: ' + anx.join(', ') }) : null,
        el('div', { class: 'ct-mail-id', text: 'gmail_message_id: ' + (e.gmail_message_id || '— (Gmail desconectado: mensagem salva como .eml)') })
      ]);
    });
    col.appendChild(accordion('Linha do tempo de e-mails', ico.mail, caixas.length ? caixas : [el('div', { class: 'ct-vazio', text: 'Nenhum e-mail registrado para este protocolo.' })], { k: 'emails' }));

    // ---- Coluna lateral: Ações do protocolo ----
    const bConcluir = el('button', { class: 'ct-act ct-act-ok', 'data-act': 'concluir-chamado', html: ico.ok + ' Concluir chamado', onclick: () => { if (!bConcluir.disabled) openConcluirModal(ch, root, protocolo); } });
    const bResp = el('button', { class: 'ct-act', 'data-act': 'responder', html: ico.mail + ' Responder Solicitante via Gmail', onclick: () => openResponderModal(ch, root, protocolo) });
    const pessoas = { gerente: rs.gerente, socio: rs.socio };
    const bTeams = el('button', { class: 'ct-act', 'data-act': 'notificar-teams', html: ico.mail + ' Notificar via Teams', onclick: () => { if (!bTeams.disabled) notificarTeams(protocolo, null, () => renderDetail(root, protocolo)); } });
    if (!aberto) bTeams.disabled = true;
    const bAtual = el('button', { class: 'ct-act', 'data-act': 'atualizar', html: ico.reload + ' Atualizar', onclick: async () => {
      try { const r = await API.post('/api/chamados/' + protocolo + '/sync-gmail', {}); toast(r.modo === 'gmail' ? (r.novos ? r.novos + ' nova(s) mensagem(ns) do Gmail.' : 'Nenhuma resposta nova no Gmail.') : 'Protocolo atualizado (Gmail desconectado: sem sincronização).', 'ok'); }
      catch (e) { toast('Erro ao sincronizar o Gmail: ' + e.message, 'err'); }
      renderDetail(root, protocolo);
    } });
    const bCanc = el('button', { class: 'ct-act ct-act-canc', 'data-act': 'cancelar-chamado', html: ico.x + ' Cancelar chamado', onclick: () => { if (!bCanc.disabled) openCancelarModal(ch, root, protocolo); } });
    if (!aberto) { bConcluir.disabled = true; bCanc.disabled = true; bConcluir.title = 'Chamado ' + String(ch.status).toLowerCase() + '.'; }
    side.appendChild(painelLateral('Ações do protocolo', [bConcluir, bResp, bTeams, bAtual, bCanc,
      el('div', { class: 'ct-nota', text: 'A conclusão valida o checklist obrigatório, registra o resultado no protocolo, gera os documentos oficiais, atualiza os saldos (SAP, WIP e Despesas a Faturar) e envia o e-mail de conclusão com o PDF anexado. Respostas adicionais ao solicitante são redigidas e enviadas manualmente pelo operador.' })], 'acoes'));

    // Checklist de compliance (trava o Concluir enquanto houver pendência).
    if (aberto) {
      const ck = el('div', { class: 'cd-checklist', 'data-k': 'checklist' }, [el('div', { class: 'cd-ck-h', text: 'Carregando...' })]);
      side.appendChild(painelLateral('Checklist de compliance', [ck], 'checklist-p'));
      let assinatura = null, timer = null;
      const aplicar = (cmp) => {
        const sig = JSON.stringify((cmp.teams || []).map(r => [r.id, r.status]));
        // Resposta chegou pelo Teams (opção aplicada no chamado): recarrega a tela inteira (status, descrição, formulário).
        if (assinatura !== null && sig !== assinatura) { clearInterval(timer); renderDetail(root, protocolo); return; }
        assinatura = sig;
        pintarChecklist(ck, cmp, protocolo, () => renderDetail(root, protocolo), pessoas);
        const trav = cmp.bloqueios.length > 0;
        bTeams.disabled = !trav;
        bTeams.title = trav ? 'Enviar as pendências do checklist ao Gerente/Sócio no Teams' : 'Checklist sem pendências';
        if (!timer && (cmp.teams || []).some(r => r.status === 'Aguardando resposta')) timer = setInterval(() => {
          if (!document.body.contains(ck)) { clearInterval(timer); return; }
          API.get('/api/chamados/' + protocolo + '/compliance').then(aplicar).catch(() => {});
        }, 4000);
        bConcluir.disabled = trav;
        bConcluir.title = trav ? 'Bloqueado: ' + cmp.bloqueios.length + ' pendência(s) no checklist de compliance' : 'Concluir chamado';
      };
      bConcluir.disabled = true;
      API.get('/api/chamados/' + protocolo + '/compliance').then(aplicar).catch(() => { bConcluir.disabled = false; ck.innerHTML = ''; });
    }

    // Documentos fiscais (PDFs oficiais emitidos).
    const docs = anexos.filter(a => a.origem === 'gerado');
    side.appendChild(painelLateral('Documentos fiscais', docs.length
      ? [el('ul', { class: 'ct-docs' }, docs.map(a => el('li', {}, [el('span', { html: ico.doc }), linkArquivo(a)])))]
      : [el('div', { class: 'ct-mut', text: 'Nenhum documento emitido.' })], 'docs'));
  }

  // ---------- Responder Solicitante via Gmail ----------
  function openResponderModal(ch, root, protocolo) {
    const m = UI.makeModal({ title: 'Responder Solicitante via Gmail — ' + ch.protocolo, width: 620 });
    m.root.classList.add('cd-modal');
    const rs = ch.resumo || {};
    const para = el('input', { type: 'text', 'data-k': 'para', style: 'width:100%;', value: ch.solicitante_email || (rs.solicitante && rs.solicitante.email) || '' });
    const cc = el('input', { type: 'text', 'data-k': 'cc', style: 'width:100%;', placeholder: 'cc@exemplo.com' });
    const ultimo = (ch.emails || []).slice().sort((a, b) => b.id - a.id)[0];
    const assunto = el('input', { type: 'text', 'data-k': 'assunto', style: 'width:100%;', value: 'Re: ' + ((ultimo && ultimo.assunto) || ch.gmail_subject || ('[BS Finanças | Chamado #' + ch.protocolo + '] ' + ch.servico_nome)).replace(/^(Re:\s*)+/i, '') });
    const nome = String((rs.solicitante && rs.solicitante.nome) || '').split(' ')[0];
    const corpo = el('textarea', { 'data-k': 'corpo', style: 'width:100%; height:150px;' });
    corpo.value = (nome ? 'Olá, ' + nome + ',' : 'Olá,') + '\n\nSobre o chamado #' + ch.protocolo + ' (' + ch.servico_nome + '): \n\nAtenciosamente,\n' + ((ch.operador && ch.operador.nome) || 'Samuel Filipe') + '\nBS Finanças / PMO — Central de Solicitações 0800 – PMO';
    const fld = (lbl, ctrl) => el('div', { class: 'row', style: 'margin:3px 0;' }, [el('div', { class: 'field', style: 'width:100%;' }, [el('label', { text: lbl, style: 'min-width:70px;' }), ctrl])]);
    m.body.appendChild(fld('Para:', para)); m.body.appendChild(fld('Cc:', cc)); m.body.appendChild(fld('Assunto:', assunto));
    m.body.appendChild(corpo);
    const gerados = (ch.anexos || []).filter(a => a.origem === 'gerado' && a.caminho_rel);
    const checks = gerados.map(a => { const c = el('input', { type: 'checkbox', 'data-rel': a.caminho_rel }); m.body.appendChild(el('label', { style: 'display:flex; gap:6px; align-items:center;' }, [c, document.createTextNode('Anexar ' + a.nome)])); return c; });
    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn btn-classic', 'data-act': 'enviar-resposta', html: UI.icoCheck() + 'Enviar via Gmail', onclick: async () => {
        if (!para.value.trim()) { toast('Informe o destinatário.', 'err'); return; }
        if (!corpo.value.trim()) { toast('Escreva a mensagem.', 'err'); return; }
        try {
          const out = await API.responder(protocolo, { para: para.value.trim(), cc: cc.value.trim(), assunto: assunto.value.trim(), corpo: corpo.value, anexosSelecionados: checks.filter(c => c.checked).map(c => c.dataset.rel) });
          m.close(); toast(out.mode === 'gmail' ? 'Resposta enviada pelo Gmail.' : 'Gmail desconectado: resposta salva como .eml.', 'ok'); renderDetail(root, protocolo);
        } catch (e) { toast('Erro ao enviar: ' + e.message, 'err'); }
      } }),
      el('button', { class: 'btn btn-classic', html: UI.icoX() + 'Cancelar', onclick: () => m.close() })
    ]));
  }

  // ---------- Cancelar chamado ----------
  function openCancelarModal(ch, root, protocolo) {
    const m = UI.makeModal({ title: 'Cancelar chamado ' + ch.protocolo, width: 520 });
    m.root.classList.add('cd-modal');
    m.body.appendChild(el('div', { style: 'margin-bottom:4px;', text: 'O protocolo será encerrado como Cancelado, sem gerar documentos oficiais. Informe o motivo:' }));
    const mot = el('textarea', { 'data-k': 'motivo', style: 'width:100%; height:70px;' });
    m.body.appendChild(mot);
    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn btn-classic', 'data-act': 'confirmar-cancelamento', html: UI.icoCheck() + 'Confirmar cancelamento', onclick: async () => {
        try { await API.post('/api/chamados/' + protocolo + '/cancelar', { motivo: mot.value }); m.close(); toast('Chamado cancelado.', 'ok'); renderDetail(root, protocolo); }
        catch (e) { toast('Erro: ' + e.message, 'err'); }
      } }),
      el('button', { class: 'btn btn-classic', html: UI.icoX() + 'Voltar', onclick: () => m.close() })
    ]));
  }

  // Checklist de Validação & Compliance: itens ✔/⛔ com ações (anexar comprovante / confirmar parcela).
  const lerArquivo = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(f); });
  // Teams: notificar o Gerente/Sócio sobre a pendência e abrir a conversa.
  async function notificarTeams(protocolo, item, recarregar) {
    try {
      const r = await API.post('/api/chamados/' + protocolo + '/teams-notificar', item ? { item } : {});
      toast('Pendência enviada no Teams para ' + [r.gerente, r.socio].filter(Boolean).join(' e ') + '. Aguardando a resposta.', 'ok');
      recarregar && recarregar();
    } catch (e) { toast('Erro: ' + e.message, 'err'); }
  }
  async function abrirChatTeams(nome) {
    if (!nome) { toast('Gerente/Sócio do PEP não identificado.', 'err'); return; }
    try { const c = await API.post('/api/teams/chats', { nome }); App.navigate('teams', { chatId: c.id }); } catch (e) { toast('Erro: ' + e.message, 'err'); }
  }
  function registroTeamsDoItem(cmp, id) {
    return (cmp.teams || []).find(r => ['Aguardando resposta', 'Resolvido'].includes(r.status) && (r.itens || []).some(i => i.id === id));
  }
  function pintarChecklist(box, cmp, protocolo, recarregar, pessoas = {}) {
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
      const reg = registroTeamsDoItem(cmp, i.id);
      if (reg) acoes.push(el('div', { class: 'cd-ck-teams ' + (reg.status === 'Resolvido' ? 'ok' : 'wait'), 'data-k': 'ck-teams' }, [document.createTextNode(reg.status === 'Resolvido'
        ? '✓ Resposta do Teams: ' + reg.respondidoPor + ' escolheu "' + ((reg.opcoes || []).find(o => o.id === reg.opcao) || {}).rotulo + '" em ' + reg.respondidoEm
        : '💬 Notificado no Teams em ' + reg.notificadoEm + ' — aguardando resposta de ' + [reg.gerente, reg.socio].filter(Boolean).join(' / '))]));
      if (!i.ok && cmp.aberto !== false) {
        const chatDe = (reg && (reg.gerente || reg.socio)) || pessoas.gerente || pessoas.socio;
        acoes.push(el('div', { class: 'cd-ck-tbts' }, [
          el('button', { type: 'button', class: 'btn btn-classic', 'data-act': 'ck-teams-notificar', text: 'Notificar Sócio/Gerente via Teams', onclick: () => notificarTeams(protocolo, i.id, recarregar) }),
          el('button', { type: 'button', class: 'btn btn-classic', 'data-act': 'ck-teams-chat', text: 'Abrir chat', onclick: () => abrirChatTeams(chatDe) })
        ]));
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
      pintarChecklist(ck, cmp, protocolo, carregarCompliance, { gerente: ch.resumo && ch.resumo.gerente, socio: ch.resumo && ch.resumo.socio });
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

  window.Lista = { render, openChamado };
})();
