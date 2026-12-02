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
  function hashCode(s) { let h = 0; for (let i = 0; i < String(s).length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; } return h; }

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
        class: 'btn btn-classic', html: UI.icoCheck() + 'Confirmar', onclick: () => {
          if (!selected) { toast('Selecione um caminho.', 'err'); return; }
          m.close();
          onConfirm(selected.id, selected.caminho);
        }
      }),
      el('button', { class: 'btn btn-classic', html: UI.icoX() + 'Cancelar', onclick: () => m.close() })
    ]));
  }

  // Mapeia cada campo ao seu tamborzinho ESPECÍFICO (ordem importa: do mais específico ao genérico).
  function lookupTipoFor(key, fieldType) {
    const k = String(key).toLowerCase();
    // Campos que NÃO são lookup embora o nome contenha "projeto"/"cliente" (selects/textos puros).
    if (/^tipoprojeto$|^tiposervico$|^tipocobranca$|^tipofatura$|^tipodespesa$/.test(k)) return null;
    // 1. Escritório / Filial
    if (/escritorio|filial/.test(k)) return 'escritorios';
    // 6. Empresa / Entity (antes de "cliente" para não confundir)
    if (/empresa|^entity$/.test(k)) return 'empresas';
    // 8. Código de serviços / impostos
    if (/codigoservico|codservico|codigodeservico/.test(k)) return 'codigosServico';
    // 7. Centro de custo
    if (/centrocusto/.test(k)) return 'centrosCusto';
    // 3. Sócio
    if (/socio/.test(k)) return 'socios';
    // 4. Gerente
    if (/gerente/.test(k)) return 'gerentes';
    // 9. Nota Fiscal
    if (/numeronf|^nf$|notafiscal|^numeronota/.test(k)) return 'notasFiscais';
    // LoS / Sub-LoS (combinação corporativa)
    if (/^los$|sublos/.test(k)) return 'losCombo';
    // PRID / entidade (identificador de cliente) — antes de "principal" para não cair em projeto
    if (/prid|entidade/.test(k)) return 'clientes';
    // 5. Projeto / Elemento PEP (inclui original/principal/origem/destino)
    if (/^pep|codigopep|elementocustopep|codigoelementopep|numeropep|pepdestino|peporigem/.test(k)) return 'peps';
    if (/projeto|principal|original|peporigem|pepdestino/.test(k)) return 'projetos';
    // 2. Cliente / BP / PRID / entidade
    if (/cliente|entidade|^bp$|prid|numerocliente/.test(k)) return 'clientes';
    if (fieldType === 'lookup') return 'clientes';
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
    const m = makeModal({ title: 'Carregando...', width: Math.min(1180, Math.round(window.innerWidth * 0.92)), maxHeight: '88vh' });
    m.root.classList.add('bsfin-modal');
    m.body.classList.add('modal-bsfin-body', 'modal-bsfin-content');
    m.body.appendChild(el('div', { text: 'Carregando...' }));

    let service;
    try { service = await API.service(serviceId); }
    catch (e) { toast('Erro ao carregar serviço: ' + e.message, 'err'); m.close(); return; }

    m.head.querySelector('span').textContent = service.modalTitulo || service.nome;
    m.body.innerHTML = '';

    // Instrução/alerta como TEXTO SIMPLES (igual ao portal real), não como caixas coloridas:
    // - "Informativo: ..."              -> fieldset "Informativo" no TOPO (ex.: Cancelamento de NF);
    // - "Informações Complementares: ..."-> texto dentro do fieldset "Informações Complementares" no fim;
    // - demais instruções / alertas      -> parágrafo no fim do formulário (alerta em negrito).
    const textoFinal = [];   // [{ txt, strong }] anexados ao fim (dentro de "Informações Complementares" se existir)
    const paras = (txt) => String(txt).split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/).map(p => el('p', { class: 'bsfin-text', text: p }));
    if (service.instrucao) {
      const t = String(service.instrucao);
      if (/^Informativo:/i.test(t)) {
        m.body.appendChild(el('fieldset', { class: 'bsfin-fs' }, [el('legend', { text: 'Informativo' })].concat(paras(t.replace(/^Informativo:\s*/i, '')))));
      } else {
        textoFinal.push({ txt: t.replace(/^Informações Complementares:\s*/i, ''), strong: false, compl: /^Informações Complementares:/i.test(t) });
      }
    }
    if (service.alerta) textoFinal.push({ txt: service.alerta, strong: true });

    const inputs = {};       // key -> input/select/checkbox element
    const moneyVals = {};    // key -> numeric value for money fields
    const fieldLines = {};   // key -> { line, field } (para reveal condicional de campos "Novo valor")

    // Agrupa por group
    const groups = {};
    const order = [];
    (service.fields || []).forEach(f => {
      const g = f.group || '__default';
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(f);
    });

    const fieldsets = {};
    order.forEach(gName => {
      const fs = el('fieldset', { class: 'bsfin-fs' });
      fs.appendChild(el('legend', { text: gName === '__default' ? (service.modalTitulo || 'Dados') : gName }));
      // Grupos com todos os campos "inline" (Programação, Contatos) ficam lado a lado, como no portal.
      const inline = groups[gName].every(f => f.inline);
      const wrap = el('div', { class: inline ? 'bsfin-row' : 'bsfin-col' });
      groups[gName].forEach(f => wrap.appendChild(renderField(f)));
      fs.appendChild(wrap);
      fieldsets[gName] = fs;
      m.body.appendChild(fs);
    });

    // Textos finais (SLA, Atenção do Fechamento Fiscal, Informações Complementares) — texto simples.
    if (textoFinal.length) {
      let destino = fieldsets['Informações Complementares'];
      if (!destino) {
        destino = el('fieldset', { class: 'bsfin-fs' }, [el('legend', { text: 'Informações Complementares' })]);
        m.body.appendChild(destino);
      }
      // Não repete um texto que o formulário já mostra num campo informativo (ex.: "Anexar ao chamado..." no Cadastro).
      const norm = (x) => String(x || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
      const jaExibidos = (service.fields || []).filter(f => f.type === 'info').map(f => norm(f.html));
      textoFinal.filter(t => !jaExibidos.includes(norm(t.txt))).forEach(t => {
        const alvo = destino || m.body;   // nenhum texto fica solto fora de Informações Complementares
        paras(t.txt).forEach(p => { if (t.strong) p.classList.add('strong'); alvo.appendChild(p); });
      });
    }

    // Serviços de pricing: botão vincular Pricing Tool
    if (service.pricing) {
      // Fica DENTRO de "Informações Complementares" (junto do texto de anexos), quando existir.
      (fieldsets['Informações Complementares'] || m.body).appendChild(el('div', { style: 'margin:6px 0 0;' }, [
        el('button', { class: 'btn', text: '🔗 Vincular Pricing Tool', onclick: () => App.navigate('pricing', { protocolo: opts.protocolo }) })
      ]));
    }

    // ---- Serviço 06: herança obrigatória da Empresa + Escritório emissor ----
    let origemEmissor = null; // { empresa, escritorio, empresaRotulo, escritorioRotulo }
    let travaBox = null;
    if (service.id === 6) {
      travaBox = el('div', { class: 'hidden', style: 'background:#FDE8E8; border:1px solid #E57373; color:#b00; padding:6px 8px; margin:6px 0; font-weight:bold;' });
      m.body.appendChild(travaBox);
    }
    // Cascata geral de auto-preenchimento ao escolher um Projeto/PEP (qualquer modal).
    async function cascataProjeto(codigo) {
      if (!codigo) return;
      try {
        const o = await API.projetoOrigem(codigo);
        if (!o.found) return;
        const set = (keys, val) => { if (val == null || val === '') return; (Array.isArray(keys) ? keys : [keys]).forEach(k => { if (inputs[k] && !inputs[k].value) inputs[k].value = val; }); };
        set(['cliente', 'nomeCliente'], o.cliente);
        set(['numeroCliente', 'bp'], o.bp);
        set(['socio', 'socioPrincipal', 'socioPep', 'socioPepApoio'], o.socio);
        set(['gerente', 'gerentePrincipal', 'gerentePepApoio'], o.gerente);
        set(['emailGerente', 'email'], o.emailGerente);
        set(['nomeProjeto', 'nomeProjetoPrincipal'], o.nomeProjeto);
        set(['empresaEmissora', 'entity'], o.empresaRotulo || o.empresa);
        set(['escritorioEmissor', 'escritorio', 'escritorioGerente'], o.escritorioRotulo || o.escritorio);
      } catch (_) { /* silencioso */ }
    }

    async function herdarEmissor(codigo) {
      if (!codigo) return;
      try {
        const o = await API.projetoOrigem(codigo);
        if (!o.found) {
          if (travaBox) {
            travaBox.textContent = 'Projeto/PEP "' + codigo + '" não localizado na base. Abra o Projeto/PEP antes de faturar.';
            travaBox.classList.remove('hidden');
          }
          origemEmissor = null;
          if (inputs.empresaEmissora) inputs.empresaEmissora.value = '';
          if (inputs.escritorioEmissor) inputs.escritorioEmissor.value = '';
          return;
        }
        origemEmissor = { empresa: o.empresa, escritorio: o.escritorio, empresaRotulo: o.empresaRotulo, escritorioRotulo: o.escritorioRotulo };
        if (inputs.empresaEmissora) inputs.empresaEmissora.value = o.empresaRotulo || o.empresa;
        if (inputs.escritorioEmissor) inputs.escritorioEmissor.value = o.escritorioRotulo || o.escritorio;
        // Sincroniza o "Escritório de Faturamento / Empresa" com a filial REAL (substitui "Jacareí - SP").
        const filialReal = `${o.empresa} - ${o.escritorioRotulo || o.escritorio}`;
        if (inputs.escritorioFaturamento) {
          const selEF = inputs.escritorioFaturamento;
          if (selEF.tagName === 'SELECT') {
            // garante a opção da filial real e seleciona
            if (![...selEF.options].some(op => op.value === filialReal)) selEF.appendChild(el('option', { value: filialReal, text: filialReal }));
            selEF.value = filialReal;
          } else { selEF.value = filialReal; }
        }
        // Auto-preenche cliente, sócio, gerente, BP, entity vinculados ao projeto.
        if (inputs.cliente && o.cliente) inputs.cliente.value = o.cliente;
        if (inputs.socio && o.socio) inputs.socio.value = o.socio;
        if (inputs.gerente && o.gerente) inputs.gerente.value = o.gerente;
        if (inputs.numeroCliente && !inputs.numeroCliente.value) inputs.numeroCliente.value = o.bp || ('BP-' + String(Math.abs(hashCode(o.cliente || '')) % 900000 + 100000));
        if (inputs.entity && !inputs.entity.value) inputs.entity.value = o.empresaRotulo || o.empresa;
        if (travaBox) {
          travaBox.style.cssText = 'background:#E6F4EA; border:1px solid #93c7a5; color:#1E6B34; padding:6px 8px; margin:6px 0;';
          travaBox.textContent = '✔ NF será emitida por ' + (o.empresaRotulo || o.empresa) + ' — Filial ' + (o.escritorioRotulo || o.escritorio) + ' (herdado do Projeto/PEP).';
          travaBox.classList.remove('hidden');
        }
      } catch (_) { /* ignora */ }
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

    // Trava: se o operador mudar o Escritório de Faturamento para filial diferente da origem.
    if (service.id === 6 && inputs.escritorioFaturamento) {
      inputs.escritorioFaturamento.addEventListener('change', () => {
        if (!origemEmissor) return;
        const escolhido = inputs.escritorioFaturamento.value.toLowerCase();
        const origemCidade = String(origemEmissor.escritorioRotulo || origemEmissor.escritorio || '').toLowerCase();
        const mesma = origemCidade && (escolhido.includes(origemCidade.split(' - ')[0]) || origemCidade.includes(escolhido.split(' - ')[0]));
        if (!mesma) {
          travaBox.style.cssText = 'background:#FDE8E8; border:1px solid #E57373; color:#b00; padding:6px 8px; margin:6px 0; font-weight:bold;';
          travaBox.textContent = 'Atenção: A Nota Fiscal deve ser emitida obrigatoriamente pela mesma empresa e escritório onde o Projeto/PEP foi aberto (' + (origemEmissor.empresaRotulo || origemEmissor.empresa) + ' - Filial ' + (origemEmissor.escritorioRotulo || origemEmissor.escritorio) + '). Para faturar por outro escritório, é necessário abrir um PEP Apoio ou PEP Espelho correspondente.';
          travaBox.classList.remove('hidden');
          // reverte para a filial de origem
          inputs.escritorioFaturamento.value = origemEmissor.escritorioRotulo || inputs.escritorioFaturamento.value;
        }
      });
    }

    // Prefill
    if (opts.prefill) {
      for (const [k, v] of Object.entries(opts.prefill)) {
        if (inputs[k]) {
          if (inputs[k].type === 'checkbox') inputs[k].checked = !!v;
          else inputs[k].value = v;
          if (inputs[k].__radios) inputs[k].__radios.forEach(r => { r.checked = (r.value === v); });
        }
      }
    }

    // ---- Renderização de campo ----
    function renderField(f) {
      const line = el('div', { class: 'field', style: 'align-items:flex-start;' });
      fieldLines[f.key] = { line, field: f };
      // Campos marcados hidden (ex.: "Novo valor" revelado por checkbox) começam ocultos.
      if (f.hidden) line.style.display = 'none';

      // Campo informativo (texto fixo / aviso + link) — não é input, não entra no collect.
      if (f.type === 'info') {
        line.style.display = f.hidden ? 'none' : '';
        line.style.alignItems = 'flex-start';
        const bloco = el('div', { class: (f.plain ? 'bsfin-text' : 'modal-info') + (f.strong ? ' strong' : '') }, [
          el('div', { html: f.html || '' })
        ]);
        if (f.link) bloco.appendChild(el('a', { class: 'modal-info-link', href: f.link.href || '#', target: '_blank', text: f.link.text || '' }));
        line.appendChild(bloco);
        return line;
      }

      // Rótulo ACIMA do campo, no formato do portal real: "Rótulo: *" (+ ? azul de ajuda).
      const rotuloTxt = String(f.label || '').replace(/:?\s*$/, '') + ':';
      const lbl = el('label', { class: 'bsfin-lbl' }, [
        document.createTextNode(rotuloTxt + ' '),
        f.required ? el('span', { class: 'req', text: '*' }) : null,
        f.help ? el('span', { class: 'help-q', 'data-tip': f.help, title: f.help, text: '?' }) : null
      ]);

      let control;
      const type = f.type;
      const lt = f.lookupTipo || lookupTipoFor(f.key, type);
      const W = (def) => (f.w || def);   // largura do controle (px), configurável por campo

      if (type === 'checkbox') {
        // Portal real: "Pergunta?:" numa linha e, abaixo, a caixinha "☐ Sim".
        control = el('input', { type: 'checkbox' });
        inputs[f.key] = control;
        if (f.reveal) {
          control.addEventListener('change', () => {
            const alvo = fieldLines[f.reveal];
            if (alvo) alvo.line.style.display = control.checked ? '' : 'none';
            if (!control.checked && inputs[f.reveal]) inputs[f.reveal].value = '';
          });
        }
        line.appendChild(lbl);
        line.appendChild(el('label', { class: 'bsfin-opt' }, [control, document.createTextNode('Sim')]));
        return line;
      }

      if (type === 'radio') {
        // Opções empilhadas (○ Sim / ○ Não). O valor fica num input oculto (lido por collect/validação).
        const hidden = el('input', { type: 'hidden', value: '' });
        hidden.__radios = [];
        const grp = 'r_' + f.key + '_' + Math.random().toString(36).slice(2, 7);
        line.appendChild(lbl);
        (f.options || ['Sim', 'Não']).forEach(o => {
          const r = el('input', { type: 'radio', name: grp, value: o });
          r.addEventListener('change', () => {
            if (!r.checked) return;
            hidden.value = o;
            if (f.reveal) { const alvo = fieldLines[f.reveal]; if (alvo) alvo.line.style.display = (f.revealOn ? o === f.revealOn : true) ? '' : 'none'; }
            hidden.dispatchEvent(new Event('change'));
          });
          hidden.__radios.push(r);
          line.appendChild(el('label', { class: 'bsfin-opt' }, [r, document.createTextNode(o)]));
        });
        line.appendChild(hidden);
        inputs[f.key] = hidden;
        return line;
      }

      // LoS/Sub-LoS como LOOKUP (input + tamborzinho + borracha): a combinação preenche os dois.
      if (lt === 'losCombo' && type !== 'select') {
        const lf = lookupField({
          lookupTipo: 'losCombo', width: W(f.key === 'los' ? '230px' : '520px'),
          onPick: (item, input) => {
            if (inputs.los) inputs.los.value = item.los;
            if (inputs.subLos) inputs.subLos.value = item.subLos;
            if (inputs.businessUnit) inputs.businessUnit.value = item.businessUnit;
            input.value = f.key === 'los' ? item.los : (f.key === 'subLos' ? item.subLos : input.value);
          },
          onClear: () => { if (f.key === 'los' && inputs.subLos) inputs.subLos.value = ''; }
        });
        control = lf.input;
        inputs[f.key] = control;
        line.appendChild(lbl);
        line.appendChild(lf.group);
        return line;
      }

      // LoS/Sub-LoS são selects: mantém o <select> e adiciona um tamborzinho de combinação.
      if (type === 'select' && lt === 'losCombo' && f.drum) {
        control = el('select', { style: 'min-width:200px;' });
        (f.options || []).forEach(o => control.appendChild(el('option', { value: o, text: o })));
        inputs[f.key] = control;
        const drum = el('div', {
          class: 'ibtn drum', title: 'Pesquisar combinação LoS / Sub-LoS', html: UI.icoDrum(), style: 'margin-left:2px;',
          onclick: () => UI.openScriptModal('losCombo', (item) => {
            if (inputs.los) inputs.los.value = item.los;
            if (inputs.subLos) inputs.subLos.value = item.subLos;
            if (inputs.businessUnit) inputs.businessUnit.value = item.businessUnit;
          })
        });
        const grp = el('div', { class: 'input-group', style: 'display:inline-flex;' }, [control, drum]);
        line.appendChild(lbl);
        line.appendChild(grp);
        return line;
      }

      if ((type === 'lookup' || lt) && lt !== 'losCombo') {
        const lf = lookupField({
          value: '', placeholder: f.placeholder || '', lookupTipo: lt || 'projetos', width: W('520px'),
          onPick: (item, input) => {
            // Serviço 06 (Faturamento) — busca_clientes do PAGADOR: preenche EXCLUSIVAMENTE
            // Número do Cliente + Nome do Cliente, sem tocar LoS/Sub-LoS/Escritório/Sócio/Gerente.
            if (service.id === 6 && lt === 'clientes' && (f.key === 'cliente' || f.key === 'numeroCliente')) {
              if (item.nome && inputs.cliente) inputs.cliente.value = item.nome;
              if (inputs.numeroCliente) inputs.numeroCliente.value = item.bp || item.__display || item.numeroCliente || input.value;
              return;
            }
            // Campo "Email" com busca de gerente: grava o E-MAIL corporativo (não o nome).
            if (/^email(gerente)?$/i.test(f.key) && (lt === 'gerentes' || lt === 'socios')) {
              input.value = item.email || input.value;
              if (inputs.gerente && !inputs.gerente.value && item.nome) inputs.gerente.value = item.nome;
              return;
            }
            // Gerente Responsável (Informações PwC): preenche, na ordem do portal, Email -> LoS ->
            // Sub-LoS -> Escritório do Gerente, a partir do registro de colaboradores_lideranca.
            if (lt === 'gerentes' && /^gerente(responsavel)?$/i.test(f.key)) {
              const put = (keys, v) => { if (v == null || v === '') return; keys.forEach(k => { if (inputs[k] && inputs[k].type !== 'hidden') inputs[k].value = v; }); };
              put(['emailGerente', 'email'], item.email);
              put(['los'], item.los);
              put(['subLos'], item.sub_los_raw || item.sub_los);
              put(['escritorioGerente', 'escritorio'], item.escritorio);
              return;
            }
            autofillLinked(item, inputs);
            // Escritório oficial escolhido: já preenche a Empresa Contratada/Entity vinculada (cross-fill).
            if (lt === 'escritorios' && item.escritorio) {
              input.value = item.escritorio;
              const emp = item.empresa;
              if (emp) { ['empresaContratada', 'empresaEmissora', 'entity', 'empresa'].forEach(k => { if (inputs[k] && inputs[k].tagName === 'SELECT') { if (![...inputs[k].options].some(o => o.value === emp)) inputs[k].appendChild(UI.el('option', { value: emp, text: emp })); inputs[k].value = emp; } else if (inputs[k]) inputs[k].value = emp; }); }
            }
            // Empresa Contratada escolhida: cross-fill não altera o escritório automaticamente
            // (evita trocar a filial do operador), apenas registra o valor.
            if (lt === 'empresas' && (item.empresa || item.__display)) input.value = item.empresa || item.__display;
            // Cascata GERAL: escolher um Projeto/PEP preenche Nome do Projeto, Cliente+BP,
            // Sócio, Gerente, E-mail do Gerente, Empresa e Escritório/Filial em QUALQUER modal.
            const cod = item.codigo || input.value;
            if (cod && (lt === 'projetos' || lt === 'peps' || /projeto|pep/i.test(f.key))) cascataProjeto(cod);
            // Serviço 06: herança específica da Empresa + Escritório emissor (trava de filial).
            if (service.id === 6 && (f.key === 'numeroProjeto' || f.key === 'numeroPep')) {
              herdarEmissor(item.codigo || input.value);
            }
          }
        });
        control = lf.input;
        inputs[f.key] = control;
        // Também dispara a herança ao digitar e sair do campo (sem usar o tamborzinho).
        if (service.id === 6 && (f.key === 'numeroProjeto' || f.key === 'numeroPep')) {
          control.addEventListener('blur', () => { if (control.value.trim()) herdarEmissor(control.value.trim()); });
        }
        line.appendChild(lbl);
        line.appendChild(lf.group);
      } else if (f.locked) {
        control = el('input', { type: 'text', class: 'locked', readonly: 'true', style: 'width:300px; background:#EAEAEA; color:#555;' });
        inputs[f.key] = control;
        line.appendChild(lbl);
        line.appendChild(control);
      } else if (type === 'textarea') {
        control = el('textarea', { style: 'width:' + W('680px') + '; height:58px;' });
        inputs[f.key] = control;
        line.appendChild(lbl);
        line.appendChild(control);
      } else if (type === 'select') {
        control = el('select', { style: 'width:' + W('300px') + ';' });
        (f.options || []).forEach(o => control.appendChild(el('option', { value: o, text: o })));
        inputs[f.key] = control;
        // Select condicional: revela um campo/aviso (f.reveal) quando o valor == f.revealOn.
        if (f.reveal) {
          control.addEventListener('change', () => {
            const alvo = fieldLines[f.reveal];
            const mostrar = f.revealOn ? (control.value === f.revealOn) : !!control.value;
            if (alvo) alvo.line.style.display = mostrar ? '' : 'none';
          });
        }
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
        control = el('input', { type: 'text', placeholder: f.placeholder || '', style: 'width:' + W('520px') + ';' });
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
    const anexosModal = []; // { nome, tamanho }
    const fileInput = el('input', { type: 'file', multiple: 'true', style: 'display:none;' });
    fileInput.addEventListener('change', () => {
      [...fileInput.files].forEach(f => anexosModal.push({ nome: f.name, tamanho: f.size }));
      anexoBtn.innerHTML = UI.icoClip() + 'Anexos' + (anexosModal.length ? ` (${anexosModal.length})` : '');
    });
    m.body.appendChild(fileInput);
    const anexoBtn = el('button', { class: 'btn btn-classic anexo-left', html: UI.icoClip() + 'Anexos', onclick: () => fileInput.click() });

    // ---- Footer (📎 Anexos à esquerda; ✔️ Confirmar / ❌ Cancelar à direita) ----
    m.foot.appendChild(anexoBtn);
    m.foot.appendChild(el('div', { class: 'btn-row', style: 'margin-top:0;' }, [
      el('button', { class: 'btn btn-classic', html: UI.icoCheck() + 'Confirmar', onclick: submit }),
      el('button', { class: 'btn btn-classic', html: UI.icoX() + 'Cancelar', onclick: () => m.close() })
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
      // Serviço 06: envia os códigos reais de empresa/escritório herdados (não só o rótulo).
      if (service.id === 6 && origemEmissor) {
        data.empresaEmissora = origemEmissor.empresa;
        data.escritorioEmissor = origemEmissor.escritorio;
      }
      return data;
    }

    function submit() {
      const missing = [];
      (service.fields || []).forEach(f => {
        if (!f.required) return;
        if (f.locked) return; // campos automáticos/somente leitura nunca barram
        const inp = inputs[f.key];
        if (!inp) return;
        if (inp.disabled || inp.readOnly) return; // idem para herdados/travados
        if (f.type === 'checkbox') { if (!inp.checked) missing.push(f.label); }
        else {
          const val = String(inp.value || '').trim();
          // "Selecione uma Opção" é placeholder — conta como vazio para campos obrigatórios.
          if (!val || /^selecione\b/i.test(val)) missing.push(f.label);
        }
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
      const meta = {
        caminhoNome: service.caminhoNome || service.nome,
        modalTitulo: service.modalTitulo || service.caminhoNome || service.nome,
        resumo: resumoCampos(formData),     // [{label, valor}] com rótulos legíveis
        anexos: anexosModal.slice()          // [{nome, tamanho}]
      };
      // Overlay clássico "Aguarde... / Salvando Formulário" por ~1.2s antes de fechar o modal.
      const done = UI.progressOverlay('Aguarde...', 'Salvando Formulário');
      Promise.resolve(opts.onConfirm ? opts.onConfirm(formData, meta) : null)
        .then(async () => { await done(); m.close(); })
        .catch(async (e) => { await done(); toast('Erro: ' + e.message, 'err'); });
    }

    // Converte os dados preenchidos em pares rótulo→valor legíveis (para a Descrição do chamado).
    function resumoCampos(formData) {
      const out = [];
      (service.fields || []).forEach(f => {
        const v = formData[f.key];
        if (v === undefined || v === null || v === '' || v === false) return;
        if (typeof v === 'string' && /^selecione\b/i.test(v.trim())) return; // placeholder não entra no resumo
        let valor = v;
        if (f.type === 'checkbox') valor = 'Sim';
        else if (f.type === 'money') valor = 'R$ ' + fmtBRL(Number(v));
        out.push({ label: f.label, valor: String(valor) });
      });
      return out;
    }

    return { close: m.close, inputs };
  }

  window.Modals = { openTree, openService, fmtBRL, parseBRL };
})();
