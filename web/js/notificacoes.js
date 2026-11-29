// Notificações estilo Microsoft Teams: toast flutuante (canto inferior direito),
// badge de não lidas no menu, som discreto (Web Audio) e polling de mensagens proativas.
(function () {
  const { el } = window.UI;
  const vistas = new Set();          // ids de notificação já exibidas como toast
  let somLiberado = false;           // áudio só toca após 1ª interação do usuário
  let listeners = [];                // callbacks quando o badge muda (ex.: Teams abrir conversa)

  // ---- Som suave de notificação (dois tons curtos), sem arquivos externos ----
  function tocarSom() {
    if (!somLiberado) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const tocar = (freq, t0, dur) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = freq;
        o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.0001, ctx.currentTime + t0);
        g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t0 + dur);
        o.start(ctx.currentTime + t0); o.stop(ctx.currentTime + t0 + dur + 0.02);
      };
      tocar(880, 0, 0.14);
      tocar(1174, 0.12, 0.18);
      setTimeout(() => ctx.close(), 600);
    } catch (_) { /* silencioso */ }
  }
  // Libera o áudio no 1º clique/tecla (política de autoplay dos navegadores).
  function liberarSom() { somLiberado = true; window.removeEventListener('click', liberarSom); window.removeEventListener('keydown', liberarSom); }
  window.addEventListener('click', liberarSom);
  window.addEventListener('keydown', liberarSom);

  function raiz() {
    let r = document.getElementById('teams-toast-root');
    if (!r) { r = el('div', { id: 'teams-toast-root' }); document.body.appendChild(r); }
    return r;
  }
  function iniciais(nome) { return String(nome || '?').split(' ').map(x => x[0]).slice(0, 2).join('').toUpperCase(); }

  // ---- Card toast estilo Teams ----
  function mostrarToast(n) {
    const card = el('div', { class: 'tm-toast' }, [
      el('div', { class: 'tm-toast-top' }, [
        el('span', { class: 'tm-toast-ava' }, [
          el('span', { text: iniciais(n.parceiro) }),
          el('span', { class: 'tm-toast-on' })
        ]),
        el('div', { class: 'tm-toast-id' }, [
          el('div', { class: 'tm-toast-nome', text: (n.parceiro || '') + '  •  ' + (n.papel || '') }),
          el('div', { class: 'tm-toast-sub', text: n.formalizado && !n.formalizado.erro ? '📧 Formalizou por e-mail' : 'Nova mensagem no Teams' })
        ]),
        el('span', { class: 'tm-toast-x', text: '✕', onclick: () => card.remove() })
      ]),
      el('div', { class: 'tm-toast-msg', text: n.texto }),
      el('div', { class: 'tm-toast-acts' }, [
        el('button', { class: 'tm-toast-btn', text: 'Responder no Teams', onclick: () => { card.remove(); abrirNoTeams(n.parceiro, n.papel); } })
      ])
    ]);
    raiz().appendChild(card);
    tocarSom();
    setTimeout(() => card.classList.add('show'), 20);
    setTimeout(() => { card.classList.remove('show'); setTimeout(() => card.remove(), 300); }, 12000);
  }

  function abrirNoTeams(parceiro, papel) {
    // Abre/ativa a aba Teams e pede para abrir a conversa daquele parceiro.
    try { App.navigate('teams'); } catch (_) {}
    setTimeout(() => { if (window.Teams && Teams.abrirConversa) Teams.abrirConversa(parceiro, papel); }, 120);
  }

  // ---- Badge de não lidas no menu "Teams" ----
  function atualizarBadge(total) {
    const link = document.querySelector('#menubar [data-nav="teams"]');
    if (!link) return;
    let b = link.querySelector('.tm-badge');
    if (total > 0) {
      if (!b) { b = el('span', { class: 'tm-badge' }); link.appendChild(b); }
      b.textContent = total > 99 ? '99+' : String(total);
    } else if (b) { b.remove(); }
  }

  let porParceiro = {};
  function naoLidasDe(parceiro) { return porParceiro[parceiro] || 0; }
  function onBadge(cb) { listeners.push(cb); }
  function notificar() { listeners.forEach(cb => { try { cb(porParceiro); } catch (_) {} }); }

  async function atualizar() {
    try {
      const r = await API.notificacoes();
      porParceiro = {};
      (r.porParceiro || []).forEach(x => { porParceiro[x.parceiro] = x.n; });
      atualizarBadge(r.total || 0);
      notificar();
      // Exibe toast para as não lidas ainda não mostradas.
      (r.naoLidas || []).forEach(n => { if (!vistas.has(n.id)) { vistas.add(n.id); mostrarToast(n); } });
    } catch (_) { /* servidor ocupado — tenta de novo no próximo ciclo */ }
  }

  // Marca como lidas (ao abrir a conversa daquele parceiro) e atualiza badge.
  async function marcarLidas(parceiro) {
    try { await API.notificacoesLer(parceiro); } catch (_) {}
    atualizar();
  }

  let timer = null;
  // Intervalo aleatório entre 10 e 15 minutos para a próxima mensagem proativa.
  function proximoIntervalo() { return (10 * 60 + Math.floor(Math.random() * 5 * 60 + 1)) * 1000; }
  function agendarProxima() {
    timer = setTimeout(async () => {
      try { await API.chatEspontanea('', '', true); } catch (_) {}
      await atualizar();
      agendarProxima();
    }, proximoIntervalo());
  }
  function iniciar() {
    if (timer) return;
    atualizar();          // relê badge/toasts pendentes ao abrir o app
    agendarProxima();     // próxima mensagem proativa em 10–15 min
  }

  window.Notificacoes = { iniciar, atualizar, marcarLidas, naoLidasDe, onBadge };
})();
