// Receber Demanda de Gerente/Sócio (Gmail): modal com lista de 14 processos + aleatório.
(function () {
  const { el, makeModal, toast } = UI;

  async function open() {
    const m = makeModal({ title: 'Receber Demanda de Gerente / Sócio (Gmail)', width: 520 });
    m.body.appendChild(el('div', { style: 'margin-bottom:8px;', text: 'Selecione o processo PMO que deseja receber por e-mail com os dados e documentos anexos:' }));

    const listWrap = el('div', { style: 'max-height:320px; overflow:auto; border:1px solid #ccc; background:#fff; padding:6px;' });
    m.body.appendChild(listWrap);
    m.body.appendChild(el('div', { text: '⏳ Carregando serviços...' }));

    let services = [];
    try { services = await API.services(); } catch (e) { toast('Erro: ' + e.message, 'err'); }
    m.body.lastChild.remove();

    let chosen = 0; // 0 = aleatório

    function row(value, label) {
      const radio = el('input', { type: 'radio', name: 'demanda-proc', value: String(value) });
      if (value === 0) radio.checked = true;
      radio.addEventListener('change', () => { chosen = value; });
      const lab = el('label', { style: 'display:flex; gap:6px; align-items:center; padding:3px 2px; cursor:pointer;' }, [radio, document.createTextNode(label)]);
      lab.addEventListener('click', () => { radio.checked = true; chosen = value; });
      return lab;
    }

    listWrap.appendChild(row(0, '🎲 Aleatório (Qualquer um dos 14 serviços)'));
    services.forEach(s => {
      // nome já vem como "01. Apoio na elaboração..." -> mantém o rótulo limpo
      listWrap.appendChild(row(s.id, s.nome));
    });

    const status = el('div', { style: 'margin-top:8px; color:#1a3d6e;' });
    m.body.appendChild(status);

    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [
      el('button', {
        class: 'btn primary', text: '✔ Enviar Demanda para o Gmail', onclick: async () => {
          status.textContent = '⏳ Enviando solicitação e anexos PDF para samuelfilipesouzas@gmail.com...';
          try {
            const out = await API.demanda(chosen);
            const modeTxt = out.mode === 'gmail' ? 'Envio real via Gmail' : 'Salvo offline (.eml)';
            toast(`${modeTxt}: ${out.subject}`, 'ok');
            toast('Anexos: ' + (out.anexos || []).join(', '), 'ok');
            m.close();
          } catch (e) {
            status.textContent = '';
            toast('Erro ao enviar demanda: ' + e.message, 'err');
          }
        }
      }),
      el('button', { class: 'btn', text: '✖ Cancelar', onclick: () => m.close() })
    ]));
  }

  window.Demanda = { open };
})();
