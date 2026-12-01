// Despesas a Faturar (SDC-BSFFT007_SAP): consulta de despesas/ND/WO/transferido/a faturar por PEP,
// com aging (>180 dias) e KPIs — apoio ao Write Off (serviço 08). Reaproveita o CSS .sap-*.
(function () {
  const { el, toast } = UI;
  const fmtBRL = n => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let dados = { linhas: [], kpis: {} };

  async function render(root) {
    root.innerHTML = '';
    const wrap = el('div', { class: 'sap-wrap' });
    root.appendChild(wrap);
    wrap.appendChild(el('div', { class: 'sap-title', text: '💰 Despesas a Faturar (SDC-BSFFT007_SAP)' }));
    wrap.appendChild(el('div', { class: 'sap-sub', text: 'Apoio ao Write Off (08): despesas, ND, baixado (WO), transferido, a faturar e aging por PEP/Cliente.' }));
    const kpisBox = el('div', { class: 'sap-kpis' });
    const filtrosBox = el('div', { class: 'sap-filtros' });
    const gridWrap = el('div', { class: 'sap-grid-wrap' });
    wrap.appendChild(kpisBox); wrap.appendChild(filtrosBox); wrap.appendChild(gridWrap);
    try { dados = await API.despesasFaturar(); }
    catch (e) { gridWrap.appendChild(el('div', { class: 'sap-empty', text: 'Erro ao carregar: ' + e.message })); return; }
    renderKpis(kpisBox, dados.kpis);
    renderFiltros(filtrosBox, gridWrap);
    renderGrid(gridWrap, dados.linhas);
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
    busca.addEventListener('input', aplicar); selEnt.addEventListener('change', aplicar);
    box.querySelector; soAging.querySelector('input').addEventListener('change', aplicar);
    box.appendChild(busca); box.appendChild(selEnt); box.appendChild(soAging);
  }

  const COLS = ['Código PEP', 'Projeto Pai', 'Cliente (BP, Razão Social)', 'Empresa / Escritório', 'Sócio / Gerente', 'Total de Despesas', 'Total ND', 'Total Baixado (W.O)', 'Total Transferido', 'Total a Faturar', 'Aging (dias)', 'Ação'];
  function bpNome(x) { const n = String(x.bp || '').replace(/\D/g, '').slice(-5); return n ? `(${n}, ${x.cliente})` : x.cliente; }

  function renderGrid(gridWrap, linhas) {
    gridWrap.innerHTML = '';
    if (!linhas.length) { gridWrap.appendChild(el('div', { class: 'sap-empty', text: 'Nenhuma despesa encontrada para os filtros.' })); return; }
    const table = el('table', { class: 'sap-grid' });
    table.appendChild(el('thead', {}, [el('tr', {}, COLS.map(h => el('th', { text: h })))]));
    const tbody = el('tbody');
    linhas.forEach(x => {
      const agingCell = el('td', {}, [el('span', { class: 'sap-alerta ' + (x.aging180 ? 'warn' : ''), text: x.agingDias + 'd' + (x.aging180 ? ' ⚠' : '') })]);
      const acao = el('button', { class: 'sap-apontar', title: 'Abrir Write Off (08) com o valor a faturar', text: '→ Write Off (WO)',
        onclick: () => { try { if (window.App) App.navigate('novo'); toast('Abra o caminho "Baixa de Despesas (Write Off)" — Total a Faturar do PEP ' + x.codigo + ': ' + fmtBRL(x.totalAFaturar), 'ok'); } catch (e) {} } });
      tbody.appendChild(el('tr', {}, [
        el('td', { text: x.codigo }), el('td', { text: x.projetoPai }), el('td', { text: bpNome(x) }),
        el('td', { text: [x.empresa, x.escritorio].filter(Boolean).join(' / ') || '—' }),
        el('td', { text: [x.socio, x.gerente].filter(Boolean).join(' / ') || '—' }),
        el('td', { text: fmtBRL(x.totalDespesas) }), el('td', { text: fmtBRL(x.totalNd) }),
        el('td', { text: fmtBRL(x.totalBaixadoWo) }), el('td', { text: fmtBRL(x.totalTransferido) }),
        el('td', { text: fmtBRL(x.totalAFaturar) }), agingCell, el('td', {}, [acao])
      ]));
    });
    table.appendChild(tbody);
    gridWrap.appendChild(table);
  }

  window.DespesasFaturar = { render };
})();
