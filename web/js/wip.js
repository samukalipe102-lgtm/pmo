// Controle de WIP & Aging — PEPs ativos com horas apontadas (Workforce) x taxa, saldo não faturado e aging.
(function () {
  const { el, toast } = UI;
  const brl = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const FAIXAS = ['0-30 dias', '31-60 dias', '61-90 dias', '> 90 dias'];
  const S = { faixa: '', q: '', soWip: true };

  async function render(root) {
    root.innerHTML = '';
    const wrap = el('div', { class: 'wip-root' });
    root.appendChild(wrap);
    wrap.appendChild(el('div', { class: 'wip-title', text: 'Controle de WIP & Aging' }));
    wrap.appendChild(el('div', { class: 'wip-sub', text: 'WIP = horas apontadas no Workforce × taxa média do PEP − faturado − Write-Off de WIP. Aging contado desde o último faturamento (ou início da vigência).' }));
    let rows = [];
    try { rows = await API.get('/api/governanca/wip'); } catch (e) { wrap.appendChild(el('div', { text: 'Erro: ' + e.message })); return; }
    const kpis = el('div', { class: 'wip-kpis' }); wrap.appendChild(kpis);
    const tot = (f) => rows.filter(f).reduce((a, r) => a + r.saldoWip, 0);
    [['Saldo WIP total', tot(() => true), ''], ...FAIXAS.map(fx => [fx, tot(r => r.faixa === fx), fx === '> 90 dias' ? 'crit' : ''])].forEach(([l, v, c]) => kpis.appendChild(el('div', { class: 'wip-kpi ' + c, 'data-faixa': l, onclick: () => { S.faixa = FAIXAS.includes(l) && S.faixa !== l ? l : ''; pintar(); } }, [el('div', { class: 'wip-kpi-l', text: l }), el('div', { class: 'wip-kpi-v', text: brl(v) })])));
    const busca = el('input', { type: 'text', placeholder: 'Filtrar por PEP, cliente, sócio ou gerente', value: S.q, style: 'width:320px' });
    const chk = el('input', { type: 'checkbox' }); chk.checked = S.soWip;
    busca.addEventListener('input', () => { S.q = busca.value; pintar(); });
    chk.addEventListener('change', () => { S.soWip = chk.checked; pintar(); });
    wrap.appendChild(el('div', { class: 'wip-bar' }, [busca, el('label', {}, [chk, document.createTextNode(' Somente PEPs com saldo de WIP')])]));
    const area = el('div'); wrap.appendChild(area);

    async function abrir(servicoId, r) {
      const formData = servicoId === 6
        ? { cliente: r.cliente, numeroCliente: r.bp, numeroPep: r.codigo, numeroProjeto: r.projetoPai, valorBruto: r.saldoWip, gerente: r.gerente, socio: r.socio, historico: 'Faturamento do WIP acumulado do PEP ' + r.codigo + '.' }
        : { cliente: r.cliente, codigoPep: r.codigo, numeroProjeto: r.projetoPai, gerente: r.gerente, socio: r.socio, valorBaixar: r.saldoWip, tipoBaixa: 'WIP', motivoBaixa: 'Outro', justificativa: `Write-Off de WIP não faturável do PEP ${r.codigo} (aging ${r.agingDias} dias).` };
      try {
        const out = await API.post('/api/chamados', { servicoId, titulo: (servicoId === 6 ? 'Faturamento de WIP ' : 'Write-Off de WIP ') + r.codigo, formData });
        toast('Chamado #' + out.protocolo + ' aberto.', 'ok');
        Lista.openChamado(out.protocolo);
      } catch (e) { toast('Erro: ' + e.message, 'err'); }
    }

    function pintar() {
      kpis.querySelectorAll('.wip-kpi').forEach(k => k.classList.toggle('on', k.dataset.faixa === S.faixa));
      const q = S.q.trim().toLowerCase();
      const f = rows.filter(r => (!S.soWip || r.saldoWip > 0) && (!S.faixa || r.faixa === S.faixa) && (!q || [r.codigo, r.cliente, r.socio, r.gerente].some(v => String(v || '').toLowerCase().includes(q))))
        .sort((a, b) => b.agingDias - a.agingDias);
      area.innerHTML = '';
      const t = el('table', { class: 'grid wip-grid' });
      t.appendChild(el('tr', {}, ['PEP', 'Cliente', 'Sócio / Gerente', 'Horas apontadas', 'Taxa média', 'Valor apontado', 'Faturado', 'WO WIP', 'Saldo WIP', 'Aging', 'Faixa', 'Ações'].map(h => el('th', { text: h }))));
      if (!f.length) t.appendChild(el('tr', {}, [el('td', { colspan: '12', text: 'Nenhum PEP para os filtros.' })]));
      f.forEach(r => t.appendChild(el('tr', { class: r.critico ? 'wip-crit' : '', 'data-pep': r.codigo }, [
        el('td', { text: r.codigo + (r.preProjeto ? ' (Pré-Projeto)' : '') }), el('td', { text: r.cliente }), el('td', { text: r.socio + ' / ' + r.gerente }),
        el('td', { class: 'num', text: String(r.horasApontadas) + (r.fonteHoras === 'estimado' ? '*' : '') }), el('td', { class: 'num', text: brl(r.taxaMedia) }),
        el('td', { class: 'num', text: brl(r.valorApontado) }), el('td', { class: 'num', text: brl(r.faturado) }), el('td', { class: 'num', text: brl(r.woWip) }),
        el('td', { class: 'num b', text: brl(r.saldoWip) }), el('td', { class: 'num', text: r.saldoWip > 0 ? r.agingDias + ' d' : '—' }), el('td', { class: 'faixa', text: r.faixa }),
        el('td', {}, r.saldoWip > 0 ? [
          el('button', { class: 'btn', 'data-act': 'faturar', text: 'Abrir Chamado de Faturamento', disabled: r.preProjeto ? 'disabled' : null, title: r.preProjeto ? 'Pré-Projeto: faturamento bloqueado' : '', onclick: () => abrir(6, r) }),
          el('button', { class: 'btn', 'data-act': 'wo', text: 'Solicitar Write-Off (WO)', onclick: () => abrir(8, r) })
        ] : [])
      ])));
      area.appendChild(t);
      area.appendChild(el('div', { class: 'wip-sub', text: f.length + ' PEP(s). * horas estimadas (sem apontamento real no Workforce).' }));
    }
    pintar();
  }
  window.Wip = { render };
})();
