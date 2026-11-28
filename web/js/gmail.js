// Status Gmail (OAuth) + credenciais + fluxo de conexão.
(function () {
  const { el, toast } = UI;

  async function render(root) {
    root.innerHTML = '';
    root.appendChild(el('h2', { class: 'page-title', text: 'Status Gmail (OAuth)' }));

    let st = {};
    try { st = await API.gmailStatus(); } catch (e) { toast('Erro: ' + e.message, 'err'); }

    const statusBox = el('fieldset', {}, [el('legend', { text: 'Status Atual' })]);
    statusBox.appendChild(el('div', { html: 'Conectado: <strong>' + (st.connected ? 'SIM' : 'NÃO') + '</strong>' }));
    statusBox.appendChild(el('div', { text: 'E-mail conectado: ' + (st.email || '—') }));
    statusBox.appendChild(el('div', { text: 'Credenciais salvas: ' + (st.hasCreds ? 'sim' : 'não') + ' | Gemini API: ' + (st.hasGemini ? 'sim' : 'não') }));
    root.appendChild(statusBox);

    // Credenciais
    const clientId = el('input', { type: 'text', style: 'width:420px;', placeholder: 'Google OAuth Client ID' });
    const clientSecret = el('input', { type: 'text', style: 'width:420px;', placeholder: 'Google OAuth Client Secret' });
    const geminiKey = el('input', { type: 'text', style: 'width:420px;', placeholder: 'Gemini API Key' });

    const fld = (lbl, ctrl) => el('div', { class: 'row' }, [el('div', { class: 'field' }, [el('label', { text: lbl, style: 'min-width:140px;' }), ctrl])]);
    const credBox = el('fieldset', {}, [el('legend', { text: 'Credenciais (armazenadas localmente)' })]);
    credBox.appendChild(fld('Client ID', clientId));
    credBox.appendChild(fld('Client Secret', clientSecret));
    credBox.appendChild(fld('Gemini API Key', geminiKey));
    credBox.appendChild(el('div', { class: 'btn-row' }, [
      el('button', {
        class: 'btn primary', text: 'Salvar Credenciais', onclick: async () => {
          try {
            await API.gmailCreds({ clientId: clientId.value, clientSecret: clientSecret.value, geminiKey: geminiKey.value });
            toast('Credenciais salvas.', 'ok');
            render(root);
          } catch (e) { toast('Erro: ' + e.message, 'err'); }
        }
      })
    ]));
    root.appendChild(credBox);

    // Conexão OAuth — fluxo AUTOMÁTICO (abre o navegador e captura o login sozinho)
    const connBox = el('fieldset', {}, [el('legend', { text: 'Conexão OAuth' })]);
    const statusLine = el('div', { style: 'margin:4px 0; color:#333;' });
    connBox.appendChild(statusLine);

    const connectBtn = el('button', {
      class: 'btn primary', text: '🔗 Conectar Gmail (abre o navegador)', onclick: async () => {
        connectBtn.disabled = true;
        statusLine.textContent = 'Abrindo o navegador para autorização...';
        try {
          const { url } = await API.gmailConnectUrl();          // inicia o loopback e devolve a URL
          window.open(url, '_blank');                            // abre a tela de login do Google
          statusLine.textContent = 'Aguardando você entrar na conta e autorizar no navegador...';
          const out = await API.gmailConnectWait();              // segura até o Google redirecionar
          toast('Gmail conectado: ' + (out.email || 'OK'), 'ok');
          render(root);
        } catch (e) {
          statusLine.textContent = '';
          toast('Erro: ' + e.message, 'err');
          connectBtn.disabled = false;
        }
      }
    });
    connBox.appendChild(el('div', { class: 'btn-row', style: 'justify-content:flex-start;' }, [connectBtn]));
    connBox.appendChild(el('div', { style: 'font-size:10px;color:#777;margin-top:4px;', text: 'Vai abrir uma aba do navegador. Entre com a conta samuelfilipesouzas@gmail.com, autorize o acesso e volte — a conexão é capturada automaticamente, sem copiar código.' }));

    // Fallback manual (colar código) — só aparece se precisar
    const manual = el('div', { style: 'display:none; margin-top:10px; border-top:1px dashed #ccc; padding-top:8px;' });
    const codeInput = el('input', { type: 'text', style: 'width:420px;', placeholder: 'Cole aqui o código retornado (modo manual)' });
    manual.appendChild(fld('Código', codeInput));
    manual.appendChild(el('div', { class: 'btn-row', style: 'justify-content:flex-start;' }, [
      el('button', {
        class: 'btn', text: 'Trocar Código por Token', onclick: async () => {
          try { const out = await API.gmailExchange(codeInput.value); toast('Conectado: ' + (out.email || 'OK'), 'ok'); render(root); }
          catch (e) { toast('Erro: ' + e.message, 'err'); }
        }
      })
    ]));
    const toggleManual = el('a', { href: '#', style: 'font-size:10px;color:#2f6fb0;', text: 'usar modo manual (colar código)', onclick: (ev) => { ev.preventDefault(); manual.style.display = manual.style.display === 'none' ? 'block' : 'none'; } });
    connBox.appendChild(el('div', { style: 'margin-top:6px;' }, [toggleManual]));
    connBox.appendChild(manual);
    root.appendChild(connBox);

    root.appendChild(el('div', { style: 'font-size:10px; color:#777; margin-top:8px; max-width:640px;', text: 'Sem a conexão OAuth o aplicativo continua funcionando: os e-mails são salvos como arquivos .eml na pasta de dados do app (modo offline). As credenciais ficam armazenadas localmente em userData/config.json e nunca no binário.' }));
  }

  window.Gmail = { render };
})();
