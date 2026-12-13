// Despesas a Faturar (SDC-BSFFT007_SAP): consulta de despesas/ND/WO/transferido/a faturar por PEP,
// com aging e diagnóstico automático (ND x Write-Off). Mesma governança do Controle de WIP: o PMO não
// emite ND nem baixa despesas por conta própria — notifica Sócio/Gerente no Teams e recebe a demanda
// formal por e-mail. Reaproveita o CSS .sap-*.
(function () {
  const { el, toast } = UI;
  const fmtBRL = n => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let dados = { linhas: [], kpis: {} };
  let refrescar = null;
  const BADGE = { nd: 'nd', wo: 'bad', concluido: 'liq' };

  async function render(root) {
    root.innerHTML = '';
    const wrap = el('div', { class: 'sap-wrap' });
    root.appendChild(wrap);
    wrap.appendChild(el('div', { class: 'sap-title', text: '💰 Despesas a Faturar (SDC-BSFFT007_SAP)' }));
    wrap.appendChild(el('div', { class: 'sap-sub', text: 'Consulta e governança: despesas, ND, baixado (WO), transferido, a faturar e aging por PEP/Cliente. ND (07) e Write-Off (08) só são abertos a partir da solicitação formal do Sócio/Gerente.' }));
    const kpisBox = el('div', { class: 'sap-kpis' });
    const filtrosBox = el('div', { class: 'sap-filtros' });
    const gridWrap = el('div', { class: 'sap-grid-wrap' });
    wrap.appendChild(kpisBox); wrap.appendChild(filtrosBox); wrap.appendChild(gridWrap);
    try { dados = await API.despesasFaturar(); }
    catch (e) { gridWrap.appendChild(el('div', { class: 'sap-empty', text: 'Erro ao carregar: ' + e.message })); return; }
    renderKpis(kpisBox, dados.kpis);
    renderFiltros(filtrosBox, gridWrap);
    renderGrid(gridWrap, dados.linhas);
    refrescar = async () => {
      if (!document.body.contains(wrap)) return;
      try { dados = await API.despesasFaturar(); renderKpis(kpisBox, dados.kpis); filtrosBox.dispatchEvent(new Event('aplicar')); } catch (_) {}
    };
  }

  function renderKpis(box, k) {
    box.innerHTML = '';
    [
      ['PEPs com Despesas', k.totalPeps || 0, ''],
      ['Total de Despesas', fmtBRL(k.totalDespesas), 'brl'],
      ['Total ND', fmtBRL(k.totalNd), 'brl'],
      ['Total Baixado (W.O)', fmtBRL(k.totalWo), 'alerta'],
      ['Total a Faturar', fmtBRL(k.totalAFaturar), 'ok'],
      ['Aging > 180 dias', k.aging180 || 0, 'alerta']
    ].forEach(([lbl, val, cls]) => box.appendChild(el('div', { class: 'sap-kpi ' + cls }, [
      el('div', { class: 'k-label', text: lbl }), el('div', { class: 'k-value', text: String(val) })
    ])));
  }

  function renderFiltros(box, gridWrap) {
    box.innerHTML = '';
    const busca = el('input', { class: 'busca', type: 'text', placeholder: '🔎 Buscar por PEP, Projeto Pai, Cliente (BP/Razão), Sócio ou Gerente...' });
    const selEnt = el('select', {}, [el('option', { value: '', text: 'Entidade: todas' })].concat(['PWCSC', 'PWCAI', 'PWCAC', 'PWCRV', 'PWCCP'].map(p => el('option', { value: p, text: p }))));
    const soAging = el('label', { style: 'display:flex; gap:4px; align-items:center; font-size:12px; color:#374151;' }, [(function () { const c = el('input', { type: 'checkbox' }); c.id = 'df-aging'; return c; })(), document.createTextNode('Só aging > 180d')]);
    function aplicar() {
      const q = busca.value.trim().toLowerCase(), ent = selEnt.value, aging = box.querySelector('#df-aging').checked;
      const filtradas = dados.linhas.filter(x => {
        if (ent && x.prefixo !== ent) return false;
        if (aging && !x.aging180) return false;
        if (q) { const alvo = [x.codigo, x.projetoPai, x.cliente, x.bp, x.socio, x.gerente].join(' ').toLowerCase(); if (!alvo.includes(q)) return false; }
        return true;
      });
      renderGrid(gridWrap, filtradas);
    }
    busca.addEventListener('input', aplicar); selEnt.addEventListener('change', aplicar); box.addEventListener('aplicar', aplicar);
    box.querySelector; soAging.querySelector('input').addEventListener('change', aplicar);
    box.appendChild(busca); box.appendChild(selEnt); box.appendChild(soAging);
  }

  const COLS = ['Código PEP', 'Projeto Pai', 'Cliente (BP, Razão Social)', 'Empresa / Escritório', 'Sócio / Gerente', 'Total de Despesas', 'Total ND', 'Total Baixado (W.O)', 'Total Transferido', 'Total a Faturar', 'Aging (dias)', 'Ação Necessária', 'Notificação', 'Ações'];
  function bpNome(x) { const n = String(x.bp || '').replace(/\D/g, '').slice(-5); return n ? `(${n}, ${x.cliente})` : x.cliente; }
  const badge = (g) => el('span', { class: 'wip-badge ' + (BADGE[g.acao] || 'none'), title: g.motivo, text: g.rotulo });
  const statusNot = (n) => !n ? '' : n.status === 'Demanda recebida' ? '✉ Demanda recebida por e-mail (' + (n.respondido_em || '') + ')' : n.status === 'Erro' ? '⚠ Erro: ' + (n.erro || '') : '💬 Notificado no Teams (' + n.notificado_em + ') — aguardando resposta';
  function celNotif(x) {
    const hs = (x.historico || []).slice(-3).reverse().map(h => el('div', { class: 'wip-hist', text: '✔ ' + h.texto + (h.data ? ' em ' + String(h.data).slice(0, 10) : '') }));
    const st = x.totalAFaturar > 0 || !hs.length ? statusNot(x.notificacao) : '';
    const out = [].concat(st ? [el('div', { text: st })] : [], hs);
    return out.length ? out : [document.createTextNode('—')];
  }

  function notificar(x) {
    const g = x.diagnostico;
    const m = UI.makeModal({ title: 'Notificar Sócio e Gerente via Teams — ' + x.codigo, width: 600 });
    const txt = el('textarea', { 'data-k': 'mensagem', style: 'width:100%; height:120px;' });
    m.body.appendChild(el('div', { html: '<b>Para:</b> ' + (x.gerente || x.socio) + ' (Gerente do PEP)' + (x.socio && x.socio !== x.gerente ? ' • <b>Sócio:</b> ' + x.socio : '') }));
    m.body.appendChild(el('div', { style: 'margin:8px 0 2px; font-weight:bold;', text: 'Ação necessária (diagnóstico automático):' }));
    m.body.appendChild(el('div', {}, [badge(g), el('span', { class: 'wip-motivo', text: ' ' + g.motivo })]));
    m.body.appendChild(el('div', { style: 'margin:8px 0 2px; font-weight:bold;', text: 'Mensagem no Teams:' })); m.body.appendChild(txt);
    txt.value = 'Carregando...';
    API.get('/api/sap/despesas-faturar/' + encodeURIComponent(x.codigo) + '/texto').then(t => { txt.value = t.texto; }).catch(() => { txt.value = ''; });
    m.body.appendChild(el('div', { style: 'margin-top:6px; color:#555;', text: 'O Gerente responde no chat e envia a demanda formal (' + (g.acao === 'wo' ? '08. Baixa de Despesas / Write-Off' : '07. Nota de Débito (Despesas)') + ') por e-mail para a sua caixa; o chamado é aberto a partir desse e-mail.' }));
    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn btn-classic', 'data-act': 'enviar-teams', html: UI.icoCheck() + 'Enviar no Teams', onclick: async () => {
        try {
          const out = await API.post('/api/sap/despesas-faturar/' + encodeURIComponent(x.codigo) + '/notificar', { mensagem: txt.value });
          m.close(); toast('Notificação enviada a ' + out.destinatario + (out.socio ? ' e ' + out.socio : '') + ' no Teams.', 'ok');
          setTimeout(() => refrescar && refrescar(), 300); setTimeout(() => refrescar && refrescar(), 6000);
        } catch (e) { toast('Erro: ' + e.message, 'err'); }
      } }),
      el('button', { class: 'btn btn-classic', html: UI.icoX() + 'Cancelar', onclick: () => m.close() })
    ]));
  }

  function renderGrid(gridWrap, linhas) {
    gridWrap.innerHTML = '';
    if (!linhas.length) { gridWrap.appendChild(el('div', { class: 'sap-empty', text: 'Nenhuma despesa encontrada para os filtros.' })); return; }
    const table = el('table', { class: 'sap-grid df-grid' });
    table.appendChild(el('thead', {}, [el('tr', {}, COLS.map(h => el('th', { text: h })))]));
    const tbody = el('tbody');
    linhas.forEach(x => {
      const g = x.diagnostico || { acao: 'concluido', rotulo: '—', motivo: '' };
      const agingCell = el('td', {}, [el('span', { class: 'sap-alerta ' + (x.agingAlerta ? 'warn' : ''), title: x.agingAlerta ? 'Aging acima de 120 dias (limite aceito pelo cliente para reembolso)' : '', text: x.agingDias + 'd' + (x.agingAlerta ? ' ⚠' : '') })]);
      const semSaldo = !(x.totalAFaturar > 0);
      const bNot = el('button', { class: 'sap-apontar', 'data-act': 'notificar', text: '💬 Notificar Sócio e Gerente via Teams', title: semSaldo ? 'Sem saldo a faturar — nada a notificar.' : 'Enviar o diagnóstico no Teams', onclick: () => { if (!semSaldo) notificar(x); } });
      if (semSaldo) bNot.disabled = true;
      const bChat = el('button', { class: 'sap-apontar', 'data-act': 'ver-teams', text: 'Abrir chat', title: x.notificacao ? 'Abrir a conversa no Teams' : 'Ainda não há conversa no Teams para este PEP', onclick: () => { if (x.notificacao) App.navigate('teams', { chatId: x.notificacao.chat_id }); } });
      if (!x.notificacao) bChat.disabled = true;
      tbody.appendChild(el('tr', { class: semSaldo ? 'df-liq' : '', 'data-pep': x.codigo }, [
        el('td', { text: x.codigo }), el('td', { text: x.projetoPai }), el('td', { text: bpNome(x) }),
        el('td', { text: [x.empresa, x.escritorio].filter(Boolean).join(' / ') || '—' }),
        el('td', { text: [x.socio, x.gerente].filter(Boolean).join(' / ') || '—' }),
        el('td', { text: fmtBRL(x.totalDespesas) }), el('td', { text: fmtBRL(x.totalNd) }),
        el('td', { text: fmtBRL(x.totalBaixadoWo) }), el('td', { text: fmtBRL(x.totalTransferido) }),
        el('td', { class: 'b', text: fmtBRL(x.totalAFaturar) }), agingCell,
        el('td', { class: 'acao', 'data-k': 'acao', 'data-acao': g.acao }, [badge(g), el('div', { class: 'wip-motivo', text: g.motivo })]),
        el('td', { class: 'notif', 'data-k': 'notif' }, celNotif(x)),
        el('td', { class: 'df-acoes' }, [bNot, bChat])
      ]));
    });
    table.appendChild(tbody);
    gridWrap.appendChild(table);
  }

  window.DespesasFaturar = { render };
})();
