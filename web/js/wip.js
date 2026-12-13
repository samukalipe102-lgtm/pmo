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
    const BADGE = { faturar: 'ok', wo: 'bad', parcial: 'warn', liquidado: 'liq' };
    const badge = (g) => el('span', { class: 'wip-badge ' + (BADGE[g.acao] || 'none'), title: g.motivo, text: g.rotulo });
    function notificar(r) {
      const g = r.diagnostico;
      const m = UI.makeModal({ title: 'Notificar Sócio e Gerente via Teams — ' + r.codigo, width: 600 });
      const txt = el('textarea', { 'data-k': 'mensagem', style: 'width:100%; height:110px;' });
      m.body.appendChild(el('div', { html: '<b>Para:</b> ' + (r.gerente || r.socio) + ' (Gerente do PEP)' + (r.socio && r.socio !== r.gerente ? ' • <b>Sócio:</b> ' + r.socio : '') }));
      m.body.appendChild(el('div', { style: 'margin:8px 0 2px; font-weight:bold;', text: 'Ação necessária (diagnóstico automático):' }));
      m.body.appendChild(el('div', {}, [badge(g), el('span', { class: 'wip-motivo', text: ' ' + g.motivo })]));
      m.body.appendChild(el('div', { style: 'margin:8px 0 2px; font-weight:bold;', text: 'Mensagem no Teams:' })); m.body.appendChild(txt);
      txt.value = 'Carregando...';
      API.get('/api/governanca/wip/' + encodeURIComponent(r.codigo) + '/texto').then(t => { txt.value = t.texto; }).catch(() => { txt.value = ''; });
      m.body.appendChild(el('div', { style: 'margin-top:6px; color:#555;', text: 'O Gerente responde no chat e envia a demanda formal (' + (g.servicos.map(x => x === 6 ? '06. Faturamento' : '08. Write-Off').join(' + ')) + ') por e-mail para a sua caixa; o chamado é aberto a partir desse e-mail.' }));
      m.foot.appendChild(el('div'));
      m.foot.appendChild(el('div', { class: 'btn-row' }, [
        el('button', { class: 'btn btn-classic', 'data-act': 'enviar-teams', html: UI.icoCheck() + 'Enviar no Teams', onclick: async () => {
          try {
            const out = await API.post('/api/governanca/wip/' + encodeURIComponent(r.codigo) + '/notificar', { mensagem: txt.value });
            m.close(); toast('Notificação enviada a ' + out.destinatario + (out.socio ? ' e ' + out.socio : '') + ' no Teams.', 'ok');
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
    const statusNot = (n) => !n ? '' : n.status === 'Demanda recebida' ? '✉ Demanda recebida por e-mail (' + (n.respondido_em || '') + ')' : n.status === 'Erro' ? '⚠ Erro: ' + (n.erro || '') : '💬 Notificado no Teams (' + n.notificado_em + ') — aguardando resposta';
    // Histórico real (NFS-e / Write-Off concluídos) + status da notificação no Teams.
    function celNotif(r) {
      const hs = (r.historico || []).slice(-3).reverse().map(h => el('div', { class: 'wip-hist', text: '✔ ' + h.texto + (h.data ? ' em ' + String(h.data).slice(0, 10) : '') }));
      const st = r.saldoWip > 0 || !hs.length ? statusNot(r.notificacao) : '';
      const out = [].concat(st ? [el('div', { text: st })] : [], hs);
      return out.length ? out : [document.createTextNode('—')];
    }
    function pintar() {
      kpis.querySelectorAll('.wip-kpi').forEach(k => k.classList.toggle('on', k.dataset.faixa === S.faixa));
      const q = S.q.trim().toLowerCase();
      const f = rows.filter(r => (!S.soWip || r.saldoWip > 0) && (!S.faixa || r.faixa === S.faixa) && (!q || [r.codigo, r.cliente, r.socio, r.gerente].some(v => String(v || '').toLowerCase().includes(q))))
        .sort((a, b) => b.agingDias - a.agingDias);
      area.innerHTML = '';
      const t = el('table', { class: 'grid wip-grid' });
      t.appendChild(el('tr', {}, ['Código PEP', 'Cliente', 'Sócio / Gerente', 'Valor Contrato', 'Já Faturado', 'Saldo a Faturar', 'Saldo WIP Acumulado', 'Aging (dias)', 'Ação Necessária', 'Notificação', 'Ações'].map(h => el('th', { text: h }))));
      if (!f.length) t.appendChild(el('tr', {}, [el('td', { colspan: '11', text: 'Nenhum PEP para os filtros.' })]));
      f.forEach(r => t.appendChild(el('tr', { class: r.critico ? 'wip-crit' : (r.saldoWip > 0 ? '' : 'wip-liq'), 'data-pep': r.codigo }, [
        el('td', { text: r.codigo + (r.preProjeto ? ' (Pré-Projeto)' : '') }), el('td', { text: r.cliente }), el('td', { text: r.socio + ' / ' + r.gerente }),
        el('td', { class: 'num', text: brl(r.valorContrato) }), el('td', { class: 'num', text: brl(r.faturado) }),
        el('td', { class: 'num' + (r.saldoFaturar <= 0 ? ' neg' : ''), text: brl(r.saldoFaturar) }),
        el('td', { class: 'num b', title: r.horasApontadas + 'h apontadas' + (r.fonteHoras === 'estimado' ? ' (estimado)' : '') + ' × ' + brl(r.taxaMedia) + (r.woWip ? ' − WO ' + brl(r.woWip) : ''), text: brl(r.saldoWip) }),
        el('td', { class: 'num faixa', title: r.faixa, text: r.saldoWip > 0 ? String(r.agingDias) : '—' }),
        el('td', { class: 'acao', 'data-k': 'acao', 'data-acao': r.diagnostico.acao }, [badge(r.diagnostico), el('div', { class: 'wip-motivo', text: r.diagnostico.motivo })]),
        el('td', { class: 'notif', 'data-k': 'notif' }, celNotif(r)),
        el('td', {}, [
          (function () {
            const b = el('button', { class: 'btn', 'data-act': 'notificar', text: '💬 Notificar Sócio e Gerente via Teams', title: r.saldoWip > 0 ? '' : 'Saldo de WIP já faturado / baixado — nada a notificar.', onclick: () => { if (r.saldoWip > 0) notificar(r); } });
            if (!(r.saldoWip > 0)) b.disabled = true;
            return b;
          })(),
          r.notificacao ? el('button', { class: 'btn', 'data-act': 'ver-teams', text: 'Abrir chat', onclick: () => App.navigate('teams', { chatId: r.notificacao.chat_id }) }) : null
        ])
      ])));
      area.appendChild(t);
      area.appendChild(el('div', { class: 'wip-sub', text: f.length + ' PEP(s). * horas estimadas (sem apontamento real no Workforce).' }));
    }
    pintar();
  }
  window.Wip = { render };
})();
