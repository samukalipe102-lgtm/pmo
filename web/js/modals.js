// Modais: árvore de caminhos + formulário específico do serviço.
(function () {
  const { el, makeModal, lookupField, toast } = UI;

  function fmtBRL(n) {
    const v = Number(n) || 0;
    return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function parseBRL(s) {
    if (typeof s === 'number') return s;
    if (!s) return 0;
    const clean = String(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
    return parseFloat(clean) || 0;
  }

  // ---------- Árvore de caminhos ----------
  async function openTree(filter, onConfirm) {
    const m = makeModal({ title: 'Caminhos', width: 480 });
    const search = el('input', { type: 'text', placeholder: 'Informe um argumento de pesquisa', style: 'width:100%; margin-bottom:6px;' });
    const treeWrap = el('div', { class: 'tree' });
    m.body.appendChild(search);
    m.body.appendChild(treeWrap);

    let selected = null; // {id, caminho}

    let data = {};
    try { data = await API.tree(filter || {}); } catch (e) { toast('Erro ao carregar árvore: ' + e.message, 'err'); }

    function draw(q) {
      treeWrap.innerHTML = '';
      q = (q || '').toLowerCase();
      const produtos = Object.keys(data);
      if (!produtos.length) { treeWrap.appendChild(el('div', { text: '(nenhum caminho para os filtros selecionados)' })); return; }
      produtos.forEach(prod => {
        treeWrap.appendChild(el('div', { class: 'node lvl1', text: prod }));
        const processos = data[prod];
        Object.keys(processos).forEach(proc => {
          treeWrap.appendChild(el('div', { class: 'node lvl2', text: proc }));
          const modulos = processos[proc];
          Object.keys(modulos).forEach(mod => {
            treeWrap.appendChild(el('div', { class: 'node lvl3', text: mod }));
            modulos[mod].forEach(leaf => {
              if (q && !leaf.caminho.toLowerCase().includes(q)) return;
              const node = el('div', { class: 'node leaf', text: leaf.caminho });
              node.addEventListener('click', () => {
                treeWrap.querySelectorAll('.leaf.selected').forEach(x => x.classList.remove('selected'));
                node.classList.add('selected');
                selected = leaf;
              });
              treeWrap.appendChild(node);
            });
          });
        });
      });
    }
    search.addEventListener('input', () => draw(search.value));
    draw('');

    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [
      el('button', {
        class: 'btn primary', text: '✔ Confirmar', onclick: () => {
          if (!selected) { toast('Selecione um caminho.', 'err'); return; }
          m.close();
          onConfirm(selected.id, selected.caminho);
        }
      }),
      el('button', { class: 'btn', text: '✖ Cancelar', onclick: () => m.close() })
    ]));
  }

  // keys que devem usar tamborzinho (lookup) e o tipo correspondente.
  function lookupTipoFor(key, fieldType) {
    const k = key.toLowerCase();
    if (/cliente|entidade|bp|prid|numerocliente/.test(k)) return 'clientes';
    if (/^pep|codigopep|elementocustopep|codigoelementopep|^numeropep/.test(k)) return 'peps';
    if (/socio/.test(k)) return 'socios';
    if (/gerente/.test(k)) return 'gerentes';
    if (/centrocusto/.test(k)) return 'centrosCusto';
    if (/projeto|^pep|principal|original/.test(k)) return 'projetos';
    if (/codigoservicos/.test(k)) return 'projetos';
    if (fieldType === 'lookup') return 'projetos';
    return null;
  }

  // Preenche campos vinculados quando um projeto/pep/cliente é escolhido.
  function autofillLinked(item, inputs) {
    if (!item) return;
    const set = (key, val) => { if (val != null && val !== '' && inputs[key]) inputs[key].value = val; };
    if (item.cliente) set('cliente', item.cliente);
    if (item.socio) { set('socio', item.socio); set('socioPrincipal', item.socio); set('socioPep', item.socio); set('socioPepApoio', item.socio); }
    if (item.gerente) { set('gerente', item.gerente); set('gerentePrincipal', item.gerente); set('gerentePepApoio', item.gerente); }
    if (item.centro_custo) set('centroCusto', item.centro_custo);
  }

  // ---------- Formulário específico do serviço ----------
  async function openService(serviceId, opts) {
    opts = opts || {};
    const m = makeModal({ title: 'Carregando...', width: 820, maxHeight: '85vh' });
    m.body.appendChild(el('div', { text: '⏳ Carregando...' }));

    let service;
    try { service = await API.service(serviceId); }
    catch (e) { toast('Erro ao carregar serviço: ' + e.message, 'err'); m.close(); return; }

    m.head.querySelector('span').textContent = service.modalTitulo || service.nome;
    m.body.innerHTML = '';

    // Boxes de instrução / alerta
    if (service.instrucao) {
      m.body.appendChild(el('div', { style: 'background:#E8F0FE; border:1px solid #9fc0f0; padding:6px 8px; margin-bottom:8px; color:#1a3d6e;', text: 'ℹ ' + service.instrucao }));
    }
    if (service.alerta) {
      m.body.appendChild(el('div', { style: 'background:#FFF4E5; border:1px solid #F0B37E; padding:6px 8px; margin-bottom:8px; color:#8a4b00;', text: '⚠ ' + service.alerta }));
    }

    const inputs = {};       // key -> input/select/checkbox element
    const moneyVals = {};    // key -> numeric value for money fields

    // Agrupa por group
    const groups = {};
    const order = [];
    (service.fields || []).forEach(f => {
      const g = f.group || '__default';
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(f);
    });

    order.forEach(gName => {
      const fs = el('fieldset');
      fs.appendChild(el('legend', { text: gName === '__default' ? (service.modalTitulo || 'Dados') : gName }));
      const wrap = el('div', { class: 'row', style: 'flex-direction:column; align-items:stretch; gap:8px;' });
      groups[gName].forEach(f => wrap.appendChild(renderField(f)));
      fs.appendChild(wrap);
      m.body.appendChild(fs);
    });

    // Serviços de pricing: botão vincular Pricing Tool
    if (service.pricing) {
      m.body.appendChild(el('div', { style: 'margin:6px 0;' }, [
        el('button', { class: 'btn', text: '🔗 Vincular Pricing Tool', onclick: () => App.navigate('pricing', { protocolo: opts.protocolo }) })
      ]));
    }

    // Alerta ISS dinâmico (serviço 9)
    let issAlert = null;
    if (service.id === 9 && inputs.dataEmissaoNf) {
      issAlert = el('div', { class: 'hidden', style: 'background:#FDE8E8; border:1px solid #E57373; color:#b00; padding:6px 8px; margin:6px 0; font-weight:bold;' });
      m.body.appendChild(issAlert);
      const checkIss = () => {
        const v = inputs.dataEmissaoNf.value;
        if (!v) { issAlert.classList.add('hidden'); return; }
        const d = new Date(v);
        const now = new Date();
        const beforeMonth = d.getFullYear() < now.getFullYear() || (d.getFullYear() === now.getFullYear() && d.getMonth() < now.getMonth());
        if (beforeMonth) {
          issAlert.textContent = 'ATENÇÃO: Nota fiscal fora do mês de emissão. O cancelamento exigirá processo administrativo para restituição de ISS.';
          issAlert.classList.remove('hidden');
        } else issAlert.classList.add('hidden');
      };
      inputs.dataEmissaoNf.addEventListener('change', checkIss);
    }

    // Prefill
    if (opts.prefill) {
      for (const [k, v] of Object.entries(opts.prefill)) {
        if (inputs[k]) {
          if (inputs[k].type === 'checkbox') inputs[k].checked = !!v;
          else inputs[k].value = v;
        }
      }
    }

    // ---- Renderização de campo ----
    function renderField(f) {
      const line = el('div', { class: 'field', style: 'align-items:flex-start;' });
      const lbl = el('label', { style: 'min-width:220px;' }, [
        document.createTextNode(f.label + ' '),
        f.required ? el('span', { class: 'req', text: '*' }) : null
      ]);

      let control;
      const type = f.type;
      const lt = lookupTipoFor(f.key, type);

      if (type === 'checkbox') {
        control = el('input', { type: 'checkbox' });
        inputs[f.key] = control;
        const cbWrap = el('label', { style: 'min-width:auto; text-align:left; display:flex; align-items:center; gap:6px;' }, [
          control, document.createTextNode(f.label + (f.required ? ' *' : ''))
        ]);
        line.appendChild(cbWrap);
        return line;
      }

      if (type === 'lookup' || lt) {
        const lf = lookupField({
          value: '', placeholder: f.placeholder || '', lookupTipo: lt || 'projetos', width: '260px',
          onPick: (item, input) => { autofillLinked(item, inputs); }
        });
        control = lf.input;
        inputs[f.key] = control;
        line.appendChild(lbl);
        line.appendChild(lf.group);
      } else if (type === 'textarea') {
        control = el('textarea', { style: 'width:420px; height:54px;' });
        inputs[f.key] = control;
        line.appendChild(lbl);
        line.appendChild(control);
      } else if (type === 'select') {
        control = el('select', { style: 'min-width:220px;' });
        (f.options || []).forEach(o => control.appendChild(el('option', { value: o, text: o })));
        inputs[f.key] = control;
        line.appendChild(lbl);
        line.appendChild(control);
      } else if (type === 'money') {
        control = el('input', { type: 'text', placeholder: 'R$ 0,00', style: 'width:160px;' });
        control.addEventListener('blur', () => {
          moneyVals[f.key] = parseBRL(control.value);
          control.value = control.value ? fmtBRL(moneyVals[f.key]) : '';
        });
        inputs[f.key] = control;
        line.appendChild(lbl);
        line.appendChild(control);
      } else if (type === 'number') {
        control = el('input', { type: 'number', style: 'width:120px;' });
        inputs[f.key] = control;
        line.appendChild(lbl);
        line.appendChild(control);
      } else if (type === 'date') {
        control = el('input', { type: 'date', style: 'width:160px;' });
        inputs[f.key] = control;
        line.appendChild(lbl);
        line.appendChild(control);
      } else { // text
        control = el('input', { type: 'text', placeholder: f.placeholder || '', style: 'width:260px;' });
        inputs[f.key] = control;
        line.appendChild(lbl);
        line.appendChild(control);
      }

      if (f.nota) {
        const col = el('div', { style: 'display:flex; flex-direction:column;' });
        // rebuild: wrap control line + nota
        return el('div', { class: 'field', style: 'align-items:flex-start;' }, [
          lbl,
          el('div', {}, [
            control.parentElement && control.parentElement.classList.contains('input-group') ? control.parentElement : control,
            el('div', { style: 'font-size:10px; color:#777; margin-top:2px;', text: f.nota })
          ])
        ]);
      }
      return line;
    }

    // ---- Anexos ----
    let anexoCount = 0;
    const fileInput = el('input', { type: 'file', multiple: 'true', style: 'display:none;' });
    fileInput.addEventListener('change', () => {
      anexoCount += fileInput.files.length;
      anexoBtn.textContent = `📎 Anexos (${anexoCount})`;
    });
    m.body.appendChild(fileInput);
    const anexoBtn = el('button', { class: 'btn', text: '📎 Anexos (0)', onclick: () => fileInput.click() });

    // ---- Footer ----
    m.foot.appendChild(anexoBtn);
    m.foot.appendChild(el('div', { class: 'btn-row', style: 'margin-top:0;' }, [
      el('button', { class: 'btn primary', text: '✔ Confirmar', onclick: submit }),
      el('button', { class: 'btn', text: '✖ Cancelar', onclick: () => m.close() })
    ]));

    function collect() {
      const data = {};
      (service.fields || []).forEach(f => {
        const inp = inputs[f.key];
        if (!inp) return;
        if (f.type === 'checkbox') data[f.key] = !!inp.checked;
        else if (f.type === 'money') data[f.key] = moneyVals[f.key] != null ? moneyVals[f.key] : parseBRL(inp.value);
        else data[f.key] = inp.value;
      });
      return data;
    }

    function submit() {
      const missing = [];
      (service.fields || []).forEach(f => {
        if (!f.required) return;
        const inp = inputs[f.key];
        if (!inp) return;
        if (f.type === 'checkbox') { if (!inp.checked) missing.push(f.label); }
        else if (!String(inp.value || '').trim()) missing.push(f.label);
      });
      // Serviço 9: grupo Aprovação Obrigatória bloqueia submit
      if (service.id === 9) {
        ['aprovador', 'nomeAprovador', 'dataAprovacao'].forEach(k => {
          if (inputs[k] && !String(inputs[k].value || '').trim()) {
            const fld = service.fields.find(x => x.key === k);
            if (fld && !missing.includes(fld.label)) missing.push(fld.label);
          }
        });
      }
      if (missing.length) {
        toast('Preencha os campos obrigatórios: ' + missing.join(', '), 'err');
        return;
      }
      const formData = collect();
      Promise.resolve(opts.onConfirm ? opts.onConfirm(formData) : null)
        .then(() => m.close())
        .catch(e => toast('Erro: ' + e.message, 'err'));
    }

    return { close: m.close, inputs };
  }

  window.Modals = { openTree, openService, fmtBRL, parseBRL };
})();
