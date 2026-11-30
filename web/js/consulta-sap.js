// Consulta SAP Executiva (CJ20N / CN43N): dashboard de KPIs + grade analítica de 20 colunas com
// hierarquia Pai/Filho, barra de burn de horas, filtros/busca, edição de status SAP e export .xlsx.
(function () {
  const { el, toast } = UI;
  const fmtBRL = n => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const STATUS_SAP = ['LIB / ABER', 'BLQ / REL', 'ENTE', 'ENCE'];

  let dados = { linhas: [], kpis: {}, entidades: [] };

  async function render(root) {
    root.innerHTML = '';
    const wrap = el('div', { class: 'sap-wrap' });
    root.appendChild(wrap);
    wrap.appendChild(el('div', { class: 'sap-title', text: '📊 Consulta SAP PS (CJ20N / CN43N) — Portfólio de PEPs' }));
    wrap.appendChild(el('div', { class: 'sap-sub', text: 'Dashboard executivo, burn de horas e governança — dados do banco (projetos/PEPs + Pricing Tool).' }));

    const kpisBox = el('div', { class: 'sap-kpis' });
    const filtrosBox = el('div', { class: 'sap-filtros' });
    const gridWrap = el('div', { class: 'sap-grid-wrap' });
    wrap.appendChild(kpisBox); wrap.appendChild(filtrosBox); wrap.appendChild(gridWrap);

    try { dados = await API.sapPeps(); }
    catch (e) { gridWrap.appendChild(el('div', { class: 'sap-empty', text: 'Erro ao carregar: ' + e.message })); return; }

    renderKpis(kpisBox, dados.kpis);
    renderFiltros(filtrosBox, gridWrap);
    renderGrid(gridWrap, dados.linhas);
  }

  function renderKpis(box, k) {
    box.innerHTML = '';
    const cards = [
      ['Total de PEPs no Portfólio', k.totalPeps || 0, ''],
      ['PEPs Ativos (LIB / ABER)', k.pepsAtivos || 0, 'ok'],
      ['PEPs Bloqueados (BLQ / REL)', k.pepsBloqueados || 0, 'alerta'],
      ['Orçamento Ativo Contratado', fmtBRL(k.orcamentoAtivo), 'brl'],
      ['Saldo a Faturar (PEPs Ativos)', fmtBRL(k.saldoAtivo), 'brl']
    ];
    cards.forEach(([lbl, val, cls]) => {
      box.appendChild(el('div', { class: 'sap-kpi ' + cls }, [
        el('div', { class: 'k-label', text: lbl }),
        el('div', { class: 'k-value', text: String(val) })
      ]));
    });
  }

  function renderFiltros(box, gridWrap) {
    box.innerHTML = '';
    const busca = el('input', { class: 'busca', type: 'text', placeholder: '🔎 Buscar por Código PEP, Projeto Pai, Cliente (BP/Razão), Sócio ou Gerente...' });
    const selEnt = el('select', {}, [el('option', { value: '', text: 'Entidade: todas' })].concat(
      ['PWCSC', 'PWCAI', 'PWCAC', 'PWCRV', 'PWCCP'].map(p => el('option', { value: p, text: p }))));
    const selSit = el('select', {}, [el('option', { value: '', text: 'Situação: todas' })].concat(
      ['ATIVO', 'BLOQUEADO', 'ENCERRADO'].map(s => el('option', { value: s, text: s }))));
    const selResp = el('select', {}, [el('option', { value: '', text: 'Sócio/Gerente: todos' })].concat(
      [...new Set(dados.linhas.flatMap(x => [x.socio, x.gerente]).filter(Boolean))].sort().map(n => el('option', { value: n, text: n }))));

    function aplicar() {
      const q = busca.value.trim().toLowerCase();
      const ent = selEnt.value, sit = selSit.value, resp = selResp.value;
      const filtradas = dados.linhas.filter(x => {
        if (ent && x.prefixo !== ent) return false;
        if (sit && x.situacaoPmo !== sit) return false;
        if (resp && x.socio !== resp && x.gerente !== resp) return false;
        if (q) {
          const alvo = [x.codigo, x.projetoPai, x.cliente, x.bp, x.cnpj, x.escritorio, x.socio, x.gerente, x.nomeProjeto].join(' ').toLowerCase();
          if (!alvo.includes(q)) return false;
        }
        return true;
      });
      renderGrid(gridWrap, filtradas);
    }
    busca.addEventListener('input', aplicar);
    [selEnt, selSit, selResp].forEach(s => s.addEventListener('change', aplicar));
    const limpar = el('button', { class: 'sap-btn limpar', text: 'Limpar', onclick: () => { busca.value = ''; selEnt.value = ''; selSit.value = ''; selResp.value = ''; aplicar(); } });
    const exportBtn = el('button', { class: 'sap-btn export', text: '⬇ Exportar Consulta SAP (.xlsx)', onclick: () => { window.open('/api/sap/export.xlsx', '_blank'); toast('Gerando a planilha executiva (.xlsx)...', 'ok'); } });
    box.appendChild(busca); box.appendChild(selEnt); box.appendChild(selSit); box.appendChild(selResp); box.appendChild(limpar); box.appendChild(exportBtn);
  }

  const COLS = ['Código PEP', 'Tipo PEP', 'Projeto Pai (Raiz)', 'Status SAP', 'Situação PMO', 'Apontamento', 'Faturamento', 'Cliente (BP, Razão Social)', 'CNPJ', 'Empresa / Escritório', 'LoS / Sub-LoS', 'Centro de Custo', 'Orçamento Total', 'Faturado Acum.', 'Saldo a Faturar', 'Horas Realiz.', 'Horas Orçadas', '% Burn Horas', 'Sócio / Gerente', 'Alerta Vigência / SLA'];

  function burnCell(x, gridWrap) {
    const pct = x.pctBurn;
    const cls = pct > 100 ? 'hi' : (pct >= 90 ? 'hi' : (pct >= 70 ? 'med' : ''));
    const fill = el('div', { class: 'burn-fill ' + cls, style: 'width:' + Math.min(100, pct) + '%' });
    const pctSpan = el('span', { class: 'burn-pct' + (pct > 100 ? ' over' : ''), text: pct + '%' });
    const cell = el('div', { class: 'burn' }, [
      el('div', { class: 'burn-bar' }, [fill]),
      pctSpan
    ]);
    // Botão "+ Apontar Horas" (só para PEP ativo/bloqueado — não encerrado).
    if (x.situacaoPmo !== 'ENCERRADO') {
      cell.appendChild(el('button', {
        class: 'sap-apontar', title: 'Registrar apontamento / simular consumo de horas', text: '+ Apontar',
        onclick: (ev) => abrirApontamento(ev.target, x, gridWrap)
      }));
    }
    return cell;
  }

  // Popover simples para lançar horas reais ou simular 50% / 92% / 100% das horas orçadas.
  function abrirApontamento(anchor, x, gridWrap) {
    document.querySelectorAll('.sap-apontar-pop').forEach(p => p.remove());
    const pop = el('div', { class: 'sap-apontar-pop' });
    const rect = anchor.getBoundingClientRect();
    pop.style.left = Math.min(rect.left, window.innerWidth - 240) + 'px';
    pop.style.top = (rect.bottom + 4) + 'px';
    pop.appendChild(el('div', { class: 'ap-tit', text: 'Apontar horas — ' + x.codigo }));
    pop.appendChild(el('div', { class: 'ap-sub', text: 'Orçadas: ' + x.horasOrcadas + 'h • Realizadas: ' + x.horasRealiz + 'h (' + x.pctBurn + '%)' }));
    async function aplicar(body, label) {
      try {
        const r = await API.apontarPep(x.codigo, body);
        if (r && r.ok) {
          toast('Apontamento em ' + x.codigo + ': ' + r.horasRealiz + 'h (' + r.pctBurn + '%)' + (r.pctBurn > 90 ? ' ⚠ ' + r.alerta : ''), r.pctBurn > 90 ? 'err' : 'ok');
          dados = await API.sapPeps();
          const wrap = gridWrap.closest('.sap-wrap');
          renderKpis(wrap.querySelector('.sap-kpis'), dados.kpis);
          renderGrid(gridWrap, dados.linhas);
        } else toast('Erro ao apontar.', 'err');
      } catch (e) { toast('Erro: ' + e.message, 'err'); }
      pop.remove();
    }
    const inp = el('input', { type: 'number', min: '0', placeholder: 'Horas reais', class: 'ap-inp' });
    pop.appendChild(el('div', { class: 'ap-row' }, [
      inp,
      el('button', { class: 'ap-btn', text: 'Lançar', onclick: () => { const h = Number(inp.value); if (!(h >= 0)) { toast('Informe as horas.', 'err'); return; } aplicar({ horasRealizadas: h }); } })
    ]));
    pop.appendChild(el('div', { class: 'ap-sim' }, [
      el('span', { text: 'Simular consumo:' }),
      el('button', { class: 'ap-chip', text: '50%', onclick: () => aplicar({ simularPct: 50 }) }),
      el('button', { class: 'ap-chip', text: '92%', onclick: () => aplicar({ simularPct: 92 }) }),
      el('button', { class: 'ap-chip', text: '100%', onclick: () => aplicar({ simularPct: 100 }) })
    ]));
    document.body.appendChild(pop);
    setTimeout(() => { const away = (e) => { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('mousedown', away); } }; document.addEventListener('mousedown', away); }, 50);
  }
  function bpNome(x) { const n = String(x.bp || '').replace(/\D/g, '').slice(-5); return n ? `(${n}, ${x.cliente})` : x.cliente; }

  function renderGrid(gridWrap, linhas) {
    gridWrap.innerHTML = '';
    if (!linhas.length) { gridWrap.appendChild(el('div', { class: 'sap-empty', text: 'Nenhum PEP encontrado para os filtros.' })); return; }
    // Agrupa por Projeto Pai (raiz), com o Principal/-B.001 primeiro.
    const grupos = {};
    linhas.forEach(x => { (grupos[x.projetoPai] = grupos[x.projetoPai] || []).push(x); });
    const table = el('table', { class: 'sap-grid' });
    table.appendChild(el('thead', {}, [el('tr', {}, COLS.map(h => el('th', { text: h })))]));
    const tbody = el('tbody');
    Object.keys(grupos).sort().forEach(pai => {
      const itens = grupos[pai].sort((a, b) => a.codigo.localeCompare(b.codigo));
      itens.forEach((x, idx) => {
        const ehPai = /-B\.001$/.test(x.codigo) || idx === 0;
        tbody.appendChild(linhaTr(x, ehPai && itens.length > 1, gridWrap, linhas));
      });
    });
    table.appendChild(tbody);
    gridWrap.appendChild(table);
  }

  function linhaTr(x, ehPai, gridWrap, linhasAtuais) {
    const sit = el('span', { class: 'sap-badge ' + x.situacaoPmo, text: x.situacaoPmo });

    // Status SAP editável (reflete nos tamborzinhos: ENCE some das consultas de operação ativa).
    const statusSel = el('select', { class: 'sap-status-sel' }, STATUS_SAP.map(s => el('option', { value: s, text: s, selected: s === x.statusSap })));
    statusSel.value = x.statusSap;
    statusSel.addEventListener('change', async () => {
      try {
        const r = await API.patchPepStatus(x.codigo, { statusSap: statusSel.value });
        if (r && r.ok) {
          const casc = r.emCascata ? ` + ${r.cascata.length - 1} PEP(s) filho(s) em cascata` : '';
          toast('Status de ' + x.codigo + ' → ' + statusSel.value + casc + (/^ENCE/.test(statusSel.value) ? ' (removido dos tamborzinhos ativos)' : ''), 'ok');
          // recarrega os dados e a grade/KPIs para refletir o novo status
          dados = await API.sapPeps();
          const wrap = gridWrap.closest('.sap-wrap');
          renderKpis(wrap.querySelector('.sap-kpis'), dados.kpis);
          renderGrid(gridWrap, dados.linhas);
        } else { toast('Erro ao atualizar status.', 'err'); statusSel.value = x.statusSap; }
      } catch (e) { toast('Erro: ' + e.message, 'err'); statusSel.value = x.statusSap; }
    });

    const alertaCls = /90%|< 15/.test(x.alerta) ? 'warn' : (x.alerta === 'Encerrado' ? 'enc' : '');
    const tds = [
      el('td', { text: x.codigo }),
      el('td', { text: x.tipoPep }),
      el('td', { text: x.projetoPai }),
      el('td', {}, [statusSel]),
      el('td', {}, [sit]),
      el('td', { text: x.apontamento }),
      el('td', { text: x.faturamento }),
      el('td', { text: bpNome(x) }),
      el('td', { text: x.cnpj || '—' }),
      el('td', { text: [x.empresa, x.escritorio].filter(Boolean).join(' / ') || '—' }),
      el('td', { text: x.losSubLos || '—' }),
      el('td', { text: x.centroCusto || '—' }),
      el('td', { text: fmtBRL(x.orcamento) }),
      el('td', { text: fmtBRL(x.faturado) }),
      el('td', { text: fmtBRL(x.saldo) }),
      el('td', { text: String(x.horasRealiz) }),
      el('td', { text: String(x.horasOrcadas) }),
      el('td', {}, [burnCell(x, gridWrap)]),
      el('td', { text: [x.socio, x.gerente].filter(Boolean).join(' / ') || '—' }),
      el('td', {}, [el('span', { class: 'sap-alerta ' + alertaCls, text: x.alerta })])
    ];
    const tr = el('tr', { class: ehPai ? 'pai' : 'filho' }, tds);
    return tr;
  }

  window.ConsultaSap = { render };
})();
