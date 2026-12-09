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
    wrap.appendChild(el('div', { class: 'wip-sub', text: 'Tela de consulta e governança: faturamento e Write-Off só são abertos a partir da solicitação formal do Sócio/Gerente.' }));

    // Consulta + governança: o PMO não abre chamado por conta própria — notifica o Gerente no Teams.
    function notificar(r) {
      const sug = r.agingDias > 90 ? 'wo' : 'faturar';
      const m = UI.makeModal({ title: 'Notificar via Teams — ' + r.codigo, width: 560 });
      const acao = el('select', { 'data-k': 'acao' }, [el('option', { value: 'faturar', text: 'Faturamento do residual (06)' }), el('option', { value: 'wo', text: 'Write-Off de WIP (08)' })]);
      acao.value = sug;
      const txt = el('textarea', { 'data-k': 'mensagem', style: 'width:100%; height:90px;' });
      const montarTexto = () => { txt.value = `Olá ${String(r.gerente || '').split(' ')[0]}, o PEP ${r.codigo} (${r.cliente}) tem ${brl(r.saldoWip)} de WIP não faturado há ${r.agingDias} dias (${r.faixa}). Sugestão do PMO: ${acao.options[acao.selectedIndex].text}. Pode me enviar a solicitação formal por e-mail para eu abrir o chamado?`; };
      acao.addEventListener('change', montarTexto); montarTexto();
      m.body.appendChild(el('div', { html: '<b>Para:</b> ' + (r.gerente || r.socio) + ' (Gerente do PEP) • <b>Sócio:</b> ' + (r.socio || '—') }));
      m.body.appendChild(el('div', { style: 'margin:8px 0 2px; font-weight:bold;', text: 'Ação sugerida:' })); m.body.appendChild(acao);
      m.body.appendChild(el('div', { style: 'margin:8px 0 2px; font-weight:bold;', text: 'Mensagem no Teams:' })); m.body.appendChild(txt);
      m.body.appendChild(el('div', { style: 'margin-top:6px; color:#555;', text: 'O Gerente responde no chat do Teams e envia a demanda formal por e-mail para a sua caixa; o chamado é aberto a partir desse e-mail.' }));
      m.foot.appendChild(el('div'));
      m.foot.appendChild(el('div', { class: 'btn-row' }, [
        el('button', { class: 'btn btn-classic', 'data-act': 'enviar-teams', html: UI.icoCheck() + 'Enviar no Teams', onclick: async () => {
          try {
            const out = await API.post('/api/governanca/wip/' + encodeURIComponent(r.codigo) + '/notificar', { acao: acao.value, mensagem: txt.value });
            m.close(); toast('Notificação enviada a ' + out.destinatario + ' no Teams.', 'ok');
            setTimeout(recarregar, 300); setTimeout(recarregar, 6000);
          } catch (e) { toast('Erro: ' + e.message, 'err'); }
        } }),
        el('button', { class: 'btn btn-classic', html: UI.icoX() + 'Cancelar', onclick: () => m.close() })
      ]));
    }
    async function recarregar() {
      if (!document.body.contains(wrap)) return;
      try { rows = await API.get('/api/governanca/wip'); pintar(); } catch (_) {}
    }
    const statusNot = (n) => !n ? '—' : n.status === 'Demanda recebida' ? '✉ Demanda recebida por e-mail (' + (n.respondido_em || '') + ')' : n.status === 'Erro' ? '⚠ Erro: ' + (n.erro || '') : '💬 Notificado no Teams (' + n.notificado_em + ') — aguardando resposta';

    function pintar() {
      kpis.querySelectorAll('.wip-kpi').forEach(k => k.classList.toggle('on', k.dataset.faixa === S.faixa));
      const q = S.q.trim().toLowerCase();
      const f = rows.filter(r => (!S.soWip || r.saldoWip > 0) && (!S.faixa || r.faixa === S.faixa) && (!q || [r.codigo, r.cliente, r.socio, r.gerente].some(v => String(v || '').toLowerCase().includes(q))))
        .sort((a, b) => b.agingDias - a.agingDias);
      area.innerHTML = '';
      const t = el('table', { class: 'grid wip-grid' });
      t.appendChild(el('tr', {}, ['PEP', 'Cliente', 'Sócio / Gerente', 'Horas apontadas', 'Taxa média', 'Valor apontado', 'Faturado', 'WO WIP', 'Saldo WIP', 'Aging', 'Faixa', 'Notificação', 'Ações'].map(h => el('th', { text: h }))));
      if (!f.length) t.appendChild(el('tr', {}, [el('td', { colspan: '13', text: 'Nenhum PEP para os filtros.' })]));
      f.forEach(r => t.appendChild(el('tr', { class: r.critico ? 'wip-crit' : '', 'data-pep': r.codigo }, [
        el('td', { text: r.codigo + (r.preProjeto ? ' (Pré-Projeto)' : '') }), el('td', { text: r.cliente }), el('td', { text: r.socio + ' / ' + r.gerente }),
        el('td', { class: 'num', text: String(r.horasApontadas) + (r.fonteHoras === 'estimado' ? '*' : '') }), el('td', { class: 'num', text: brl(r.taxaMedia) }),
        el('td', { class: 'num', text: brl(r.valorApontado) }), el('td', { class: 'num', text: brl(r.faturado) }), el('td', { class: 'num', text: brl(r.woWip) }),
        el('td', { class: 'num b', text: brl(r.saldoWip) }), el('td', { class: 'num', text: r.saldoWip > 0 ? r.agingDias + ' d' : '—' }), el('td', { class: 'faixa', text: r.faixa }),
        el('td', { class: 'notif', 'data-k': 'notif', text: statusNot(r.notificacao) }),
        el('td', {}, r.saldoWip > 0 ? [
          el('button', { class: 'btn', 'data-act': 'notificar', text: '💬 Notificar via Teams', onclick: () => notificar(r) }),
          r.notificacao ? el('button', { class: 'btn', 'data-act': 'ver-teams', text: 'Abrir chat', onclick: () => App.navigate('teams', { chatId: r.notificacao.chat_id }) }) : null
        ] : [])
      ])));
      area.appendChild(t);
      area.appendChild(el('div', { class: 'wip-sub', text: f.length + ' PEP(s). * horas estimadas (sem apontamento real no Workforce).' }));
    }
    pintar();
  }
  window.Wip = { render };
})();
