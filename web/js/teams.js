// Chat corporativo estilo Microsoft Teams (operador PMO <-> Gerentes/Sócios).
(function () {
  const { el, toast } = UI;

  function render(root) {
    root.innerHTML = '';
    const state = { parceiro: null, papel: null };

    const wrap = el('div', { class: 'tm-wrap' });

    // ----- Barra lateral (lista de conversas) -----
    const side = el('div', { class: 'tm-side' });
    side.appendChild(el('div', { class: 'tm-side-head', text: 'Chat' }));
    const lista = el('div', { class: 'tm-conversas' });
    side.appendChild(lista);
    wrap.appendChild(side);

    // ----- Área central (mensagens) -----
    const center = el('div', { class: 'tm-center' });
    const headerTxt = el('span', { class: 'tm-header-txt', text: 'Selecione uma conversa' });
    // Indicador real do motor de IA (Gemini Ativo / Offline) + colar chave na hora.
    const iaStatus = el('span', { class: 'tm-ia-status', title: 'Status do motor de IA do Teams', text: 'IA Teams: verificando…' });
    iaStatus.addEventListener('click', async () => {
      const atual = prompt('Cole aqui a sua GEMINI_API_KEY (nível gratuito do Google AI Studio):', '');
      if (atual === null) return;
      try { await API.geminiKey(atual.trim()); toast('Chave Gemini salva. Testando…', 'ok'); atualizarIA(); }
      catch (e) { toast('Erro ao salvar chave: ' + e.message, 'err'); }
    });
    async function atualizarIA() {
      iaStatus.textContent = 'IA Teams: verificando…'; iaStatus.className = 'tm-ia-status';
      // Timeout curto (5s): nunca deixa o selo preso em "verificando…".
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000));
      try {
        const r = await Promise.race([API.geminiStatus(), timeout]);
        if (r && r.ativo) { iaStatus.textContent = 'IA Teams: Gemini Online'; iaStatus.className = 'tm-ia-status ok'; }
        else { iaStatus.textContent = 'IA Teams: Offline (clique p/ configurar chave Gemini)'; iaStatus.className = 'tm-ia-status off'; }
      } catch (_) { iaStatus.textContent = 'IA Teams: Offline (clique p/ configurar chave Gemini)'; iaStatus.className = 'tm-ia-status off'; }
    }
    const header = el('div', { class: 'tm-header' }, [headerTxt, iaStatus]);
    atualizarIA();
    const msgs = el('div', { class: 'tm-msgs' });
    const inputBox = el('textarea', { class: 'tm-input', placeholder: 'Digite uma mensagem...', disabled: 'true' });
    const fileBtn = el('button', { class: 'tm-attach', title: 'Anexar arquivo', text: '📎', disabled: 'true' });
    const sendBtn = el('button', { class: 'tm-send', text: 'Enviar', disabled: 'true' });
    const footer = el('div', { class: 'tm-footer' }, [fileBtn, inputBox, sendBtn]);
    center.appendChild(header); center.appendChild(msgs); center.appendChild(footer);
    wrap.appendChild(center);
    root.appendChild(wrap);

    function addMsg(de, texto, ts) {
      if (de === 'sistema') {
        msgs.appendChild(el('div', { class: 'tm-sysmsg', text: texto }));
        msgs.scrollTop = msgs.scrollHeight;
        return;
      }
      const b = el('div', { class: 'tm-balloon ' + (de === 'operador' ? 'me' : 'them') }, [
        el('div', { class: 'tm-balloon-txt', text: texto }),
        el('div', { class: 'tm-balloon-ts', text: ts || '' })
      ]);
      msgs.appendChild(b);
      msgs.scrollTop = msgs.scrollHeight;
    }

    const itensPorParceiro = {}; // nome -> elemento da lista (para marcar/desmarcar não lidas)

    async function abrir(parceiro, papel, elItem) {
      state.parceiro = parceiro; state.papel = papel;
      [...lista.querySelectorAll('.tm-conversa')].forEach(x => x.classList.remove('sel'));
      const item = elItem || itensPorParceiro[parceiro];
      if (item) item.classList.add('sel');
      headerTxt.textContent = parceiro + '  •  ' + papel;
      msgs.innerHTML = '';
      inputBox.disabled = false; sendBtn.disabled = false; fileBtn.disabled = false;
      try {
        const hist = await API.chatHistorico(parceiro); // o servidor já marca as mensagens como lidas
        if (!hist.length) addMsg('them', 'Oi Samuel! Tô por aqui, qualquer coisa nos chamados é só chamar. 😉', '');
        else hist.forEach(m => addMsg(m.de, m.texto, m.ts));
        try { Notificacoes.marcarLidas(parceiro); } catch (_) {}
        marcarItemLido(parceiro);
      } catch (e) { toast('Erro: ' + e.message, 'err'); }
    }

    function marcarItemLido(parceiro) {
      const item = itensPorParceiro[parceiro];
      if (!item) return;
      item.classList.remove('naolida');
      const c = item.querySelector('.tm-conta'); if (c) c.remove();
    }
    function aplicarNaoLidas(mapa) {
      Object.entries(itensPorParceiro).forEach(([nome, item]) => {
        const n = (mapa && mapa[nome]) || 0;
        let c = item.querySelector('.tm-conta');
        if (n > 0 && nome !== state.parceiro) {
          item.classList.add('naolida');
          if (!c) { c = el('span', { class: 'tm-conta' }); item.appendChild(c); }
          c.textContent = n > 9 ? '9+' : String(n);
        } else {
          item.classList.remove('naolida');
          if (c) c.remove();
        }
      });
    }

    async function enviar() {
      const txt = inputBox.value.trim();
      if (!txt || !state.parceiro) return;
      addMsg('operador', txt, '');
      inputBox.value = '';
      sendBtn.disabled = true;
      try {
        const out = await API.chatEnviar({ parceiro: state.parceiro, papel: state.papel, texto: txt });
        setTimeout(() => {
          addMsg('parceiro', out.resposta, out.ts);
          // Se houve formalização automática por e-mail, mostra um aviso/sistema no chat.
          if (out.formalizado && !out.formalizado.erro) {
            const modo = out.formalizado.mode === 'gmail' ? 'enviado no Gmail' : 'gerado (.eml offline)';
            addMsg('sistema', `📧 Formalização ${modo}: ${out.formalizado.arquivo}${out.formalizado.protocolo ? ' (Chamado ' + out.formalizado.protocolo + ')' : ''}. Disponível para anexar ao chamado.`, out.ts);
          }
        }, 500);
      } catch (e) { toast('Erro: ' + e.message, 'err'); }
      sendBtn.disabled = false;
    }
    sendBtn.addEventListener('click', enviar);
    inputBox.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } });
    fileBtn.addEventListener('click', () => toast('Anexo é só para troca rápida; documentos formais vão pelo Gmail.', ''));

    const papelPorParceiro = {};
    // carrega parceiros
    (async () => {
      try {
        const { gerentes, socios } = await API.chatParceiros();
        const grupo = (titulo, arr, papel) => {
          lista.appendChild(el('div', { class: 'tm-grupo', text: titulo }));
          arr.forEach(p => {
            const status = Math.random() > 0.4 ? 'online' : 'ausente';
            const item = el('div', { class: 'tm-conversa' }, [
              el('span', { class: 'tm-avatar', text: p.nome.split(' ').map(x => x[0]).slice(0, 2).join('') }),
              el('span', { class: 'tm-status ' + status }),
              el('span', { class: 'tm-nome', text: p.nome })
            ]);
            item.addEventListener('click', () => abrir(p.nome, papel, item));
            itensPorParceiro[p.nome] = item;
            papelPorParceiro[p.nome] = papel;
            lista.appendChild(item);
          });
        };
        grupo('Gerentes', gerentes, 'Gerente');
        grupo('Sócios', socios, 'Sócio');
        // Reflete as não lidas atuais e reage a futuras atualizações do badge.
        try {
          Notificacoes.onBadge((mapa) => aplicarNaoLidas(mapa));
          Notificacoes.atualizar();
        } catch (_) {}
        // Permite abrir uma conversa a partir do toast de notificação.
        api.abrir = (nome, papel) => abrir(nome, papel || papelPorParceiro[nome] || 'Gerente', itensPorParceiro[nome]);
      } catch (e) { toast('Erro ao carregar contatos: ' + e.message, 'err'); }
    })();
  }

  // 'abrirConversa' é religado a cada render (aponta para a instância ativa da tela Teams).
  const api = { render, abrir: null };
  window.Teams = { render: (root) => { api.abrir = null; return render(root); }, abrirConversa: (nome, papel) => { if (api.abrir) api.abrir(nome, papel); } };
})();
