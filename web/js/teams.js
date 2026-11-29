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
    const header = el('div', { class: 'tm-header', text: 'Selecione uma conversa' });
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

    async function abrir(parceiro, papel, elItem) {
      state.parceiro = parceiro; state.papel = papel;
      [...lista.querySelectorAll('.tm-conversa')].forEach(x => x.classList.remove('sel'));
      if (elItem) elItem.classList.add('sel');
      header.textContent = parceiro + '  •  ' + papel;
      msgs.innerHTML = '';
      inputBox.disabled = false; sendBtn.disabled = false; fileBtn.disabled = false;
      try {
        const hist = await API.chatHistorico(parceiro);
        if (!hist.length) addMsg('them', 'Oi Samuel! Tô por aqui, qualquer coisa nos chamados é só chamar. 😉', '');
        else hist.forEach(m => addMsg(m.de, m.texto, m.ts));
      } catch (e) { toast('Erro: ' + e.message, 'err'); }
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
            lista.appendChild(item);
          });
        };
        grupo('Gerentes', gerentes, 'Gerente');
        grupo('Sócios', socios, 'Sócio');
      } catch (e) { toast('Erro ao carregar contatos: ' + e.message, 'err'); }
    })();
  }

  window.Teams = { render };
})();
