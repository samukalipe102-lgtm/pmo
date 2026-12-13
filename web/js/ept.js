// Engagement Pricing Tool — layout corporativo PwC (menu lateral recolhível Início / Precificação,
// 6 seções sanfona, PEPs com rateio, margens, parcelas e Resumo do Projeto).
// Persistência: /api/pricing (SQLite). Mantém as chaves de dados usadas pelo servidor
// (persistirClienteDaPricing, conclusão de chamados, PDF e redistribuição).
(function () {
  const { el, toast } = UI;

  // ---------------- constantes ----------------
  // Impostos sobre o honorário: PIS 1,65% + COFINS 7,60% (não cumulativo) + ISS do município do
  // Escritório Contratado (padrão 5%; Barueri 2%). SP/RJ/BH/Curitiba etc. = 14,25% no total.
  const PIS = 0.0165, COFINS = 0.076;
  const ISS_MUNICIPIO = { barueri: 0.02 };
  const ESC_CIDADE = {};
  const semAcento = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function impostoDe(d) {
    const cidade = ESC_CIDADE[d && d.escritorioContratado] || '';
    const iss = ISS_MUNICIPIO[semAcento(cidade)] != null ? ISS_MUNICIPIO[semAcento(cidade)] : 0.05;
    return { pis: PIS, cofins: COFINS, iss, total: PIS + COFINS + iss, cidade };
  }
  const SN = ['Sim', 'Não'];
  const CATS = [
    ['Partner', 2330.16, 6256.80], ['Associate Partner', 675.21, 1813.02], ['Director 2', 598.93, 1608.20],
    ['Director 1', 598.93, 1608.20], ['Senior Manager 2', 460.38, 1236.19], ['Senior Manager 1', 388.89, 1044.22],
    ['Manager 2', 288.18, 773.81], ['Manager 1', 231.29, 621.04], ['Senior Associate 2', 125.41, 336.73],
    ['Senior Associate 1', 101.62, 272.86], ['Associate 2', 71.02, 190.69], ['Associate 1', 66.49, 178.54],
    ['Administrativo/Specialist', 74.78, 200.79], ['Intern/Aprendiz', 31.94, 85.77]
  ];
  const TIPOS_SERVICO = ['T0001 - TAX-FS CTX Corport Tax', 'T0002 - TAX-FS Transaction Services', 'T0008 - TAX-CIT Customs Int Trade', 'T0009 - TAX-CTX Corporate Tax', 'T0010 - TAX-ITS International Tax', 'T0011 - TAX-VAT Value-Added Tax', 'T0012 - TAX-TIG Tax IncentivGroup', 'T0013 - TAX-TP Transfer Pricing', 'T0015 - TAX-Deals Tax'];
  const PRODUTOS = ['T409 - TAX - CTX - CONTROVERSY - REVIEWS & REPORTS', 'T450 - TAX - CTX - CORPORATE STRUCTURING', 'T452 - TAX - VAT - PIS/COFINS - CONSULTING', 'T466 - TAX - CTX - CORPORATE TAX CONSULTING', 'T469 - TAX - SUSTAINABILITY (ESG)', 'T508 - TAX - ITX - ECREDAC/CAT', 'T515 - TAX - TIG - INOVAÇÃO TECNOLÓGICA (LEI DO BEM)', 'T516 - TAX - TIG - LEI DA INFORMÁTICA', 'T517 - TAX - TIG - ROTA 2030', 'T525 - TAX - VAT - ICMS / IPI / ISS - CONSULTING & STRUCTURING', 'T527 - TAX - VAT - ICMS/IPI/ISS - CREDIT RECOVERY/MONETIZATION', 'T576 - TAX - CIT - COMEX - SPECIAL REGIMES', 'T601 - TAX - ITS - REVIEW, TAX ON FOREIGN INCOME', 'T625 - TAX - ITS - INBOUND & OUTBOUND STRUCTURING', 'T627 - TAX - ITS - GENERAL INTERNATIONAL TAX ADVISE', 'T629 - TAX - TP - VALUE CHAIN TRANSFORMATION - VCT', 'T630 - TAX - ITS - PILLAR TWO', 'T651 - TAX - TP - REVIEW', 'T675 - TAX - TP - PLANNING & CONSULTING', 'T676 - TAX - TP - DOCUMENTATION'];
  const STATUS_BADGE = { 'Rascunho': ['DRAFT', 'draft'], 'Em revisão': ['IN REVIEW', 'review'], 'Aprovada': ['APPROVED', 'approved'] };
  const SECOES = ['Dados da PwC', 'Dados do Cliente', 'Dados do Projeto', 'Dados do Elemento PEP', 'Margens', 'Faturamento e Recebimento'];

  // ---------------- utilidades ----------------
  const num = (v) => {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    const s = String(v == null ? '' : v).replace(/[^\d,.-]/g, '');
    if (!s) return 0;
    if (s.includes(',')) return parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0;
    if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) return parseFloat(s.replace(/\./g, '')) || 0; // 147.500 = cento e quarenta e sete mil
    return parseFloat(s) || 0;
  };
  const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
  const brl = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const n2 = (v) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // Distribuição de Horas: "-" quando não há horas; senão Horas × Taxa.
  const celHora = (h, taxa) => (num(h) > 0 ? n2(num(h) * taxa) : '-');
  const fmtHoras = (h) => (Number(h) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const vazio = (v) => v == null || String(v).trim() === '';
  const dBR = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  function addDias(iso, n) { if (!iso) return ''; const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + (Number(n) || 0)); return d.toISOString().slice(0, 10); }
  function meses(ini, fim) {
    if (!ini || !fim) return 0;
    const [y1, m1] = ini.split('-').map(Number), [y2, m2] = fim.split('-').map(Number);
    return Math.max(0, (y2 - y1) * 12 + (m2 - m1) + 1);
  }
  function idExibicao(row) {
    if (!row || !row.id) return '';
    const m = String(row.criado_em || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
    const ym = m ? m[3] + m[2] : new Date().toISOString().slice(0, 7).replace('-', '');
    return ym + String(row.id).padStart(4, '0');
  }
  function fyAtual() { const d = new Date(); return 'FY' + String((d.getMonth() >= 6 ? d.getFullYear() + 1 : d.getFullYear())).slice(-2); }
  function parseCliente(txt) {
    const s = String(txt || '').trim();
    const m = s.match(/^(\d{3,7})\s*-\s*(.+)$/);
    return m ? { bp: m[1], nome: m[2].trim() } : { bp: '', nome: s };
  }
  // "SÃO PAULO - SP" / "sao paulo-sp" -> "São Paulo - SP"
  const MINUSC = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
  const fmtMunicipio = (v) => {
    const t = String(v || '').trim(); if (!t) return '';
    const m = t.match(/^(.*?)\s*[-\/]\s*([A-Za-z]{2})$/);
    const cid = (m ? m[1] : t).toLowerCase().split(/\s+/).map((w, i) => i && MINUSC.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    return m ? cid + ' - ' + m[2].toUpperCase() : cid;
  };
  const mascaraCnpj = (v) => { const n = String(v).replace(/\D/g, '').slice(0, 14); return n.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2'); };
  const cnpjOk = (c) => { const n = String(c || '').replace(/\D/g, ''); if (n.length !== 14 || /^(\d)\1+$/.test(n)) return false; const dv = (b, w) => { let s = 0; for (let i = 0; i < w.length; i++) s += +b[i] * w[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; }; const d1 = dv(n, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]); return d1 === +n[12] && dv(n, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === +n[13]; };
  const clienteDisplay = (d) => (d.bpCliente ? d.bpCliente + ' - ' : '') + (d.clientePwcBrasil || '');

  // ---------------- lookups (base oficial) ----------------
  let LKF = null;
  async function lookups() {
    if (!LKF) {
      const [socios, gerentes, losCombo, escritorios, empresas, contatos, pres] = await Promise.all([
        API.lookup('socios'), API.lookup('gerentes'), API.lookup('losCombo'), API.lookup('escritorios'), API.lookup('empresas'),
        API.teamsContatos(''), API.teamsPresenca().catch(() => ({ nome: '' }))
      ]);
      LKF = { socios, gerentes, losCombo, escritorios, empresas, contatos, operador: pres.nome || '' };
      escritorios.forEach(e => { ESC_CIDADE[e.escritorio] = e.cidade; });
    }
    // Clientes e projetos mudam durante o uso: sempre frescos.
    const [clientes, projetos] = await Promise.all([API.lookup('clientes'), API.lookup('projetos')]);
    return { ...LKF, clientes, projetos };
  }

  // ---------------- estado do módulo ----------------
  const S = { menuAberto: true, view: 'inicio', open: new Set([0]), busca: '', pagina: 1, root: null };

  function render(root, params) {
    params = params || {};
    S.root = root;
    // A barra de abas remonta a view ao trocar de aba: só aplica os parâmetros na 1ª vez.
    if (S.ultParams === params) { montar(); return; }
    S.ultParams = params;
    if (params.loaded) { S.view = 'form'; S.form = { loaded: params.loaded, readonly: !!params.readonly }; }
    else if (params.protocolo) { S.view = 'form'; S.form = { protocolo: String(params.protocolo) }; }
    else if (params.openList) S.view = 'listar';
    else if (S.view === 'form' && !S.form) S.view = 'inicio';
    montar();
  }
  function ir(view, form) { S.view = view; if (form !== undefined) S.form = form; montar(); }

  function montar() {
    const root = S.root; root.innerHTML = '';
    const wrap = el('div', { class: 'ep-root' + (S.menuAberto ? '' : ' menu-closed') });
    wrap.appendChild(sidebar());
    const main = el('div', { class: 'ep-main' });
    wrap.appendChild(main);
    root.appendChild(wrap);
    if (S.view === 'listar') renderLista(main);
    else if (S.view === 'form') renderForm(main, S.form || {});
    else renderInicio(main);
  }

  function sidebar() {
    const sb = el('div', { class: 'ep-side' });
    sb.appendChild(el('div', { class: 'ep-side-top' }, [
      el('button', { class: 'ep-burger', title: S.menuAberto ? 'Recolher menu' : 'Expandir menu', 'data-act': 'menu', text: '☰', onclick: () => { S.menuAberto = !S.menuAberto; montar(); } }),
      el('span', { class: 'ep-side-brand', text: 'Pricing Tool' })
    ]));
    const item = (ico, lb, view, act, sub) => el('div', { class: 'ep-nav' + (sub ? ' sub' : '') + (act ? ' on' : ''), title: lb, 'data-nav': view, onclick: () => {
      if (view === 'nova') ir('form', {}); else ir(view);
    } }, [el('span', { class: 'ep-nav-ico', text: ico }), el('span', { class: 'ep-nav-lb', text: lb })]);
    sb.appendChild(item('🏠', 'Início', 'inicio', S.view === 'inicio'));
    sb.appendChild(el('div', { class: 'ep-nav grp' + (S.view === 'listar' || S.view === 'form' ? ' on' : ''), title: 'Precificação', onclick: () => { if (!S.menuAberto) ir('listar'); } }, [
      el('span', { class: 'ep-nav-ico', text: '💲' }), el('span', { class: 'ep-nav-lb', text: 'Precificação' })
    ]));
    if (S.menuAberto) {
      sb.appendChild(item('', 'Listar', 'listar', S.view === 'listar', true));
      sb.appendChild(item('', 'Nova', 'nova', S.view === 'form' && !(S.form && S.form.loaded), true));
    }
    return sb;
  }

  function badge(status) {
    const [t, c] = STATUS_BADGE[status] || STATUS_BADGE['Rascunho'];
    return el('span', { class: 'ep-badge ' + c, text: t });
  }

  // ---------------- Início ----------------
  async function renderInicio(main) {
    main.appendChild(el('div', { class: 'ep-page-h' }, [el('h1', { text: 'Engagement Pricing Tool' }), el('div', { class: 'ep-sub', text: 'PwC Brasil • BS Finanças' })]));
    const box = el('div', { class: 'ep-home' });
    main.appendChild(box);
    let rows = [];
    try { rows = await API.listPricing(); } catch (e) { toast('Erro: ' + e.message, 'err'); }
    const cont = (s) => rows.filter(r => r.status === s).length;
    box.appendChild(el('div', { class: 'ep-kpis' }, [
      ['DRAFT', cont('Rascunho'), 'draft'], ['IN REVIEW', cont('Em revisão'), 'review'], ['APPROVED', cont('Aprovada'), 'approved'], ['TOTAL', rows.length, '']
    ].map(([l, n, c]) => el('div', { class: 'ep-kpi ' + c }, [el('div', { class: 'ep-kpi-n', text: String(n) }), el('div', { class: 'ep-kpi-l', text: l })]))));
    box.appendChild(el('div', { class: 'ep-home-acts' }, [
      el('button', { class: 'ep-btn ep-btn-pri', 'data-act': 'home-nova', text: '+ Nova precificação', onclick: () => ir('form', {}) }),
      el('button', { class: 'ep-btn', text: 'Listar precificações', onclick: () => ir('listar') })
    ]));
    box.appendChild(el('h3', { class: 'ep-h3', text: 'Últimas precificações' }));
    const ult = rows.slice(0, 5);
    if (!ult.length) box.appendChild(el('div', { class: 'ep-sub', text: 'Nenhuma precificação salva ainda.' }));
    ult.forEach(r => box.appendChild(el('div', { class: 'ep-recent', onclick: () => abrir(r.id, false) }, [
      el('b', { text: idExibicao(r) }), el('span', { text: r.nomeProjeto || '(sem nome do projeto)' }), el('span', { class: 'ep-sub', text: r.cliente || '' }), badge(r.status)
    ])));
  }

  async function abrir(id, readonly) {
    try { const full = await API.getPricing(id); ir('form', { loaded: full, readonly }); }
    catch (e) { toast('Erro ao abrir: ' + e.message, 'err'); }
  }

  // ---------------- Listar ----------------
  async function renderLista(main) {
    main.appendChild(el('div', { class: 'ep-page-h' }, [el('h1', { text: 'Precificações' }), el('button', { class: 'ep-btn ep-btn-pri', text: '+ Nova', onclick: () => ir('form', {}) })]));
    const busca = el('input', { type: 'text', class: 'ep-search', placeholder: 'Pesquisar por ID, projeto, cliente, sócio, gerente...', value: S.busca });
    main.appendChild(el('div', { class: 'ep-list-bar' }, [el('span', { class: 'ep-search-ico', text: '🔍' }), busca]));
    const area = el('div');
    main.appendChild(area);
    let rows = [];
    try { rows = await API.listPricing(); } catch (e) { toast('Erro: ' + e.message, 'err'); }
    rows.forEach(r => { r._id = idExibicao(r); });
    rows.sort((a, b) => b.id - a.id);
    let t = null;
    busca.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { S.busca = busca.value; S.pagina = 1; pintar(); }, 150); });
    function pintar() {
      area.innerHTML = '';
      const q = S.busca.trim().toLowerCase();
      const fil = rows.filter(r => !q || [r._id, r.nomeProjeto, r.status, r.escritorio, r.subLos, r.socio, r.gerente, r.cliente, r.bp, r.criador, r.protocolo].some(v => String(v || '').toLowerCase().includes(q)));
      const paginas = Math.max(1, Math.ceil(fil.length / 10));
      if (S.pagina > paginas) S.pagina = paginas;
      const pag = fil.slice((S.pagina - 1) * 10, S.pagina * 10);
      const tb = el('table', { class: 'ep-tbl ep-list' });
      tb.appendChild(el('thead', {}, [el('tr', {}, ['ID', 'Nome do Projeto', 'Status', 'Escritório', 'SubLos', 'Sócio do Projeto', 'Gerente do Projeto', 'Cliente (bp,nome)', 'Criador', 'Data de criação ▼', 'Ações'].map(h => el('th', { text: h })))]));
      const body = el('tbody');
      if (!pag.length) body.appendChild(el('tr', {}, [el('td', { colspan: '11', class: 'ep-vazio', text: rows.length ? 'Nenhum resultado para a pesquisa.' : 'Nenhuma precificação salva.' })]));
      pag.forEach(r => {
        const acao = (ico, title, fn, act) => el('button', { class: 'ep-act', title, 'data-act': act, text: ico, onclick: fn });
        body.appendChild(el('tr', { 'data-id': String(r.id) }, [
          el('td', { text: r._id }), el('td', { text: r.nomeProjeto || '-' }), el('td', {}, [badge(r.status)]),
          el('td', { text: r.escritorio || '-' }), el('td', { text: r.subLos || '-' }), el('td', { text: r.socio || '-' }),
          el('td', { text: r.gerente || '-' }), el('td', { text: (r.bp ? r.bp + ' - ' : '') + (r.cliente || '-') }),
          el('td', { text: r.criador || '-' }), el('td', { text: r.criado_em || '-' }),
          el('td', { class: 'ep-acts' }, [
            acao('👁', 'Visualizar', () => abrir(r.id, true), 'ver'),
            acao('🔗', 'Vincular chamado', () => vincularChamado(r, pintarRecarregar), 'vincular'),
            acao('✏', 'Editar', () => abrir(r.id, false), 'editar'),
            acao('📄', 'PDF', () => window.open('/api/pricing/' + r.id + '/pdf', '_blank'), 'pdf'),
            r.status === 'Aprovada' ? acao('↻', 'Nova versão', () => novaVersao(r.id), 'versao') : null,
            acao('🗑', 'Excluir', () => UI.confirmModal('Excluir precificação', 'Confirma excluir a precificação ' + r._id + '?', async () => {
              try { await API.deletePricing(r.id); toast('Precificação excluída.', 'ok'); pintarRecarregar(); } catch (e) { toast(e.message, 'err'); }
            }), 'excluir')
          ])
        ]));
      });
      tb.appendChild(body);
      area.appendChild(el('div', { class: 'ep-tbl-wrap' }, [tb]));
      area.appendChild(el('div', { class: 'ep-pag' }, [
        el('button', { class: 'ep-pag-b', text: '< Previous', disabled: S.pagina <= 1 ? 'disabled' : null, onclick: () => { S.pagina--; pintar(); } }),
        el('span', { class: 'ep-pag-n', text: String(S.pagina) }), el('span', { text: 'of ' + paginas }),
        el('button', { class: 'ep-pag-b', text: 'Next >', disabled: S.pagina >= paginas ? 'disabled' : null, onclick: () => { S.pagina++; pintar(); } })
      ]));
    }
    async function pintarRecarregar() { try { rows = await API.listPricing(); rows.forEach(r => { r._id = idExibicao(r); }); rows.sort((a, b) => b.id - a.id); } catch (_) {} pintar(); }
    pintar();
  }

  function vincularChamado(r, depois) {
    const m = UI.makeModal({ title: 'Vincular chamado BS Finanças', width: 420 });
    const inp = el('input', { type: 'text', value: r.protocolo || '', placeholder: 'Nº do chamado (7 dígitos)', style: 'width:100%' });
    inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 7); });
    const msg = el('div', { style: 'margin-top:6px' });
    m.body.appendChild(el('div', { text: 'Precificação ' + idExibicao(r) }));
    m.body.appendChild(inp); m.body.appendChild(msg);
    m.foot.appendChild(el('div'));
    m.foot.appendChild(el('div', { class: 'btn-row' }, [
      el('button', { class: 'btn btn-classic', html: UI.icoCheck() + 'Vincular', onclick: async () => {
        const p = inp.value.trim();
        try {
          const rr = await API.resumoChamado(p);
          if (!rr.found) { msg.textContent = '✗ Chamado não localizado.'; return; }
          const full = await API.getPricing(r.id);
          await API.savePricing({ id: r.id, protocolo: p, status: full.status, data: { ...full.data, chamadoBsFinancas: p } });
          m.close(); toast('Chamado #' + p + ' vinculado.', 'ok'); depois && depois();
        } catch (e) { msg.textContent = 'Erro: ' + e.message; }
      } }),
      el('button', { class: 'btn btn-classic', html: UI.icoX() + 'Cancelar', onclick: () => m.close() })
    ]));
    inp.focus();
  }

  async function novaVersao(id) {
    try {
      const full = await API.getPricing(id);
      const data = { ...full.data, versaoDe: id, codProjFyAtual: full.data.codProjFyAtual || '' };
      const out = await API.savePricing({ protocolo: full.protocolo || null, status: 'Rascunho', data });
      toast('Nova versão criada a partir de ' + idExibicao(full) + '.', 'ok');
      await abrir(out.id, false);
    } catch (e) { toast('Erro: ' + e.message, 'err'); }
  }

  // ---------------- dados padrão / compatibilidade ----------------
  function novoPep() {
    return { escritorio: '', despesasIncluidas: '', socioPep: '', gerentePep: '', tipoServico: '', fiscalYear: fyAtual(), codPepFyAtual: '',
      servicoReferido: 'Não', entidadeRefere: '', produto: '', nomePep: '', subTipo: 'Standard', percentualProBono: '', cpi: '', observacao: '',
      horas: {}, despesasViagem: 0,
      rateio: [{ socio: '', pctSocio: 100, gerente: '', pctGerente: 100, secondOwner: '', pctSecond: 0 }] };
  }
  function padrao() {
    return { los: '', subLos: '', businessUnit: '', empresaContratada: '', escritorioContratado: '',
      clientePwcBrasil: '', bpCliente: '', cnpj: '', clienteNetwork: '', clienteNetworkMesmo: 'Sim', municipioClientePagador: '',
      clienteInterTerritory: '', grupoEconomico: '', numeroGrupoEconomico: '', idCluster: '', descCluster: '', codigoIndustria: '', descIndustria: '',
      contatoNome: '', contatoEmail: '', emailContasPagar: '', telContasPagar: '',
      pepPosteriorAtivo: '', codigoProjetoPrincipal: '', nomeProjetoPrincipal: '', recorrente: '', codProjFyAnterior: '', codProjFyAtual: '',
      opportunityId: '', sigiloso: '', chamadoBsFinancas: '', possuiAceiteCliente: '', aberturaPreProjeto: '', socioProjeto: '', gerenteProjeto: '',
      dadosNotaFiscal: '', despesasIncluidas: '', desativarBitributacao: 'Não', overrun: '', overrunAnexos: [], riAnexos: [], alcadaAnexos: [], nomeContasPagar: '', overrunValorOriginal: 0, overrunHorasOriginais: 0, overrunEscopo: '', atualizacaoBsaOverrun: '', perfilProjeto: '',
      localPrestacao: '', expectativaInicio: '', expectativaTermino: '', chargeCode: '', modContratacaoImpostos: '', valorProposta: 0,
      peps: [novoPep()], margemAmbition: 55, margemAceitavel: 52, margemBreakeven: 44,
      prazoPagamentoDias: 30, ultimaParcelaEntrega: 'Não', operacaoRiscoSacado: 'Não', taxaRiscoSacado: '', clientePagador: '',
      moedaFaturamento: 'BRL', taxaCambio: '', faturamentoMoedaEstrangeira: 'Não', dataInicioProjeto: '', dataFimProjeto: '',
      dataPrimeiraEmissao: '', periodicidadeDias: 30, qtdParcelas: 1, parcelas: [] };
  }
  // Converte registros salvos pelo layout antigo (pep1_*, horas_json na raiz) para o novo modelo.
  function hidratar(data) {
    const d = Object.assign(padrao(), JSON.parse(JSON.stringify(data || {})));
    if (!Array.isArray(data && data.peps) || !data.peps.length) {
      const p = novoPep();
      Object.keys(data || {}).forEach(k => { const m = k.match(/^pep1_(.+)$/); if (m && m[1] in p) p[m[1]] = data[k]; });
      if (data && data.pep1_subTypeJob) p.subTipo = data.pep1_subTypeJob === 'Pro Bono' ? 'Pro Bono' : 'Standard';
      (Array.isArray(data && data.horas_json) ? data.horas_json : []).forEach(h => { if (h.horas) p.horas[h.categoria] = Number(h.horas) || 0; });
      d.peps = [p];
    }
    d.peps = d.peps.map(p => Object.assign(novoPep(), p, { rateio: Array.isArray(p.rateio) && p.rateio.length ? p.rateio : novoPep().rateio }));
    d.valorProposta = num(d.valorProposta);
    if (d.overrun === 'Não se aplica') d.overrun = 'N/A';
    if (!Array.isArray(d.overrunAnexos)) d.overrunAnexos = [];
    if (!Array.isArray(d.riAnexos)) d.riAnexos = [];
    if (!Array.isArray(d.alcadaAnexos)) d.alcadaAnexos = [];
    if (!Array.isArray(d.parcelas)) d.parcelas = [];
    return d;
  }

  const textoImposto = (c) => `(-) Imposto: PIS ${n2(c.tx.pis * 100)}% + COFINS ${n2(c.tx.cofins * 100)}% + ISS ${n2(c.tx.iss * 100)}%${c.tx.cidade ? ' (' + c.tx.cidade + ')' : ''} = ${n2(c.tx.total * 100)}% sobre o honorário bruto • EM ${n2(c.emPct)}%`;
  // Metas corporativas de margem (fixas) e alçada de aprovação.
  const METAS = { margemAmbition: 55, margemAceitavel: 52, margemBreakeven: 44 };
  function alcadaDe(c) {
    if (!(c.liquido > 0)) return null;
    if (c.emPct < METAS.margemBreakeven) return { nivel: 'excepcional', titulo: '⛔ Alçada Excepcional (Abaixo do Breakeven)',
      texto: `EM de ${n2(c.emPct)}% abaixo da Margem Breakeven (${METAS.margemBreakeven}%). Envio bloqueado sem a Aprovação do Sócio Líder de LoS & Comitê de Risco/Pricing.`,
      anexo: 'Aprovação do Sócio Líder de LoS & Comitê de Risco/Pricing' };
    if (c.emPct < METAS.margemAceitavel) return { nivel: 'aceitavel', titulo: '⚠ Alçada de Margem Abaixo do Aceitável (< 52%)',
      texto: `EM de ${n2(c.emPct)}% abaixo da Margem Aceitável (${METAS.margemAceitavel}%). É obrigatório anexar a Aprovação do Sócio Líder de LoS / Territory.`,
      anexo: 'Aprovação do Sócio Líder de LoS / Territory' };
    return null;
  }
  // ---------------- cálculos ----------------
  function calcular(d) {
    const vp = num(d.valorProposta);
    const incl = d.modContratacaoImpostos === 'Sim';
    const tx = impostoDe(d);
    const bruto = incl ? vp : (vp > 0 ? vp / (1 - tx.total) : 0);
    const liquido = incl ? vp * (1 - tx.total) : vp;
    const peps = d.peps.map(p => {
      let h = 0, custo = 0, venda = 0;
      CATS.forEach(([c, rc, rv]) => { const x = num(p.horas[c]); h += x; custo += x * rc; venda += x * rv; });
      return { h, custo, venda };
    });
    const totH = peps.reduce((a, p) => a + p.h, 0), totVenda = peps.reduce((a, p) => a + p.venda, 0), totCusto = peps.reduce((a, p) => a + p.custo, 0);
    peps.forEach((p, i) => {
      p.share = totVenda > 0 ? p.venda / totVenda : (totH > 0 ? p.h / totH : 1 / peps.length);
      p.bruto = bruto * p.share; p.liquido = liquido * p.share; p.imposto = p.bruto - p.liquido;
      p.desp = num(d.peps[i].despesasViagem); p.em = p.liquido - p.custo - p.desp;
    });
    const desp = peps.reduce((a, p) => a + p.desp, 0);
    const em = liquido - totCusto - desp;
    return { vp, bruto, liquido, imposto: bruto - liquido, tx, peps, totH, totVenda, totCusto, desp, em,
      emPct: liquido > 0 ? em / liquido * 100 : 0, taxaLiq: totH > 0 ? liquido / totH : 0, taxaBruta: totH > 0 ? bruto / totH : 0,
      duracao: meses(d.expectativaInicio, d.expectativaTermino) };
  }

  function gerarParcelas(d, c) {
    const n = Math.max(1, Math.min(120, Math.floor(num(d.qtdParcelas)) || 1));
    const per = Math.max(0, Math.floor(num(d.periodicidadeDias)));
    const prazo = Math.max(0, Math.floor(num(d.prazoPagamentoDias)));
    const primeira = d.dataPrimeiraEmissao || d.dataInicioProjeto || d.expectativaInicio || '';
    const out = [];
    let accB = 0, accL = 0;
    for (let i = 1; i <= n; i++) {
      let emissao = primeira ? addDias(primeira, (i - 1) * per) : '';
      if (i === n && d.ultimaParcelaEntrega === 'Sim' && (d.dataFimProjeto || d.expectativaTermino)) emissao = d.dataFimProjeto || d.expectativaTermino;
      const bruto = i === n ? r2(c.bruto - accB) : r2(c.bruto / n);
      const liq = i === n ? r2(c.liquido - accL) : r2(c.liquido / n);
      accB += bruto; accL += liq;
      out.push({ numero: i, jaFaturada: false, emissao, vencimento: emissao ? addDias(emissao, prazo) : '', liquido: liq, valorBruto: bruto });
    }
    d.parcelas = out;
  }
  // Colunas derivadas do grid de parcelas (recalculadas sempre a partir dos dados digitados).
  function derivarParcelas(d, c) {
    const n = d.parcelas.length;
    const prazo = Math.max(0, Math.floor(num(d.prazoPagamentoDias)));
    const taxaRisco = d.operacaoRiscoSacado === 'Sim' ? num(d.taxaRiscoSacado) / 100 : 0;
    const horasMes = n ? c.totH / n : 0;
    let accB = 0, accWip = 0, accL = 0;
    return d.parcelas.map(p => {
      const bruto = num(p.valorBruto), liq = num(p.liquido);
      const recebimento = accB; // saldo bruto acumulado das parcelas anteriores
      accB += bruto; accL += liq;
      const wip = horasMes * c.taxaLiq; accWip += wip;
      const custoFin = r2(bruto * taxaRisco);
      return { ...p, prazoMeses: Math.round(prazo / 30), recebimento, prevWip: wip, horasMes, saldoWp: accWip - accL,
        custoFin, saldoTotal: recebimento, pct: c.bruto > 0 ? bruto / c.bruto * 100 : 0, totalUnc: c.bruto - accB, timeUnc: prazo };
    });
  }

  // =====================================================================================
  // Formulário
  // =====================================================================================
  async function renderForm(main, form) {
    main.appendChild(el('div', { class: 'ep-loading', text: 'Carregando...' }));
    let LK;
    try { LK = await lookups(); } catch (e) { main.innerHTML = ''; main.appendChild(el('div', { class: 'ep-erro', text: 'Erro ao carregar as bases: ' + e.message })); return; }
    const loaded = form.loaded || null;
    if (S.F && S.F.src === form) { desenhar(main, S.F, LK); return; } // mesma edição em andamento
    const F = {
      src: form,
      id: loaded ? loaded.id : null, row: loaded, status: loaded ? loaded.status : 'Rascunho',
      protocolo: (loaded && loaded.protocolo) || form.protocolo || null,
      d: loaded ? hidratar(loaded.data) : padrao(), readonly: !!form.readonly, validar: false, sealChamado: null, bannerPep: null
    };
    if (!loaded) F.d.criador = LK.operador;
    if (F.protocolo && !F.d.chamadoBsFinancas) F.d.chamadoBsFinancas = F.protocolo;
    S.F = F;
    if (F.d.chamadoBsFinancas) validarChamado(F, F.d.chamadoBsFinancas, false);
    if (String(F.d.opportunityId || '').length === 18) checarOpp(F, F.d.opportunityId);
    desenhar(main, F, LK);
  }

  const cssEsc = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&'));
  // Guarda o campo com foco para restaurá-lo após redesenhar (evita perder o clique/foco).
  function chaveFoco(main) {
    const a = document.activeElement;
    if (!a || !main.contains(a)) return null;
    const pep = a.closest('[data-pep]'), k = a.closest('[data-k]');
    return { pep: pep ? pep.dataset.pep : null, k: k && k.dataset.k ? k.dataset.k : null, cat: a.dataset.cat || null, desp: a.dataset.desp || null };
  }
  function restaurarFoco(main, f) {
    if (!f) return;
    let alvo = null;
    const base = f.pep != null ? main.querySelector('[data-pep="' + f.pep + '"]') : main;
    if (!base) return;
    if (f.cat) alvo = base.querySelector('input[data-cat="' + cssEsc(f.cat) + '"]');
    else if (f.desp != null) alvo = main.querySelector('input[data-desp="' + f.desp + '"]');
    else if (f.k) { const w = [...base.querySelectorAll('[data-k="' + cssEsc(f.k) + '"]')].find(x => f.pep != null || !x.closest('[data-pep]')); alvo = w && w.querySelector('input,select,textarea'); }
    if (alvo && !alvo.disabled) { try { alvo.focus(); } catch (_) {} }
  }

  function desenhar(main, F, LK) {
    const scroll = main.querySelector('.ep-form-scroll');
    const top = scroll ? scroll.scrollTop : 0;
    const foco = chaveFoco(main);
    main.innerHTML = '';
    const d = F.d, c = calcular(d), ro = F.readonly;
    const reqs = [];
    let agendado = false;
    const redraw = () => { if (agendado) return; agendado = true; setTimeout(() => { if (document.body.contains(main)) desenhar(main, F, LK); }, 0); };
    let secAtual = 0;

    // --- construtor de campo ---
    function campo(o) {
      const obj = o.obj || d;
      const dis = ro || !!o.dis;
      const w = el('div', { class: 'ep-f' + (o.span ? ' span' + o.span : '') + (dis ? ' dis' : ''), 'data-k': o.k });
      const lb = el('label', {}, [document.createTextNode(o.lb)]);
      if (o.req) lb.appendChild(el('span', { class: 'ep-req', text: '*' }));
      w.appendChild(lb);
      let ctl;
      const val = obj[o.k];
      if (o.t === 'sel') {
        ctl = el('select', {});
        ctl.appendChild(el('option', { value: '', text: o.ph || 'Selecione' }));
        (o.ops || []).forEach(op => { const v = typeof op === 'string' ? op : op.v; const t = typeof op === 'string' ? op : op.t; ctl.appendChild(el('option', { value: v, text: t })); });
        if (!vazio(val) && !(o.ops || []).some(op => (typeof op === 'string' ? op : op.v) === val)) ctl.appendChild(el('option', { value: val, text: val }));
        ctl.value = vazio(val) ? '' : val;
        ctl.addEventListener('change', () => { obj[o.k] = ctl.value; if (o.on) o.on(ctl.value); redraw(); });
      } else if (o.t === 'money') {
        ctl = el('input', { type: 'text', value: num(val) ? brl(val) : '', placeholder: 'R$ 0,00', inputmode: 'decimal' });
        ctl.addEventListener('input', () => { obj[o.k] = num(ctl.value); atualizar(); });
        ctl.addEventListener('blur', () => { obj[o.k] = num(ctl.value); ctl.value = num(ctl.value) ? brl(obj[o.k]) : ''; atualizar(); });
      } else if (o.t === 'date') {
        ctl = el('input', { type: 'date', value: val || '' });
        ctl.addEventListener('change', () => { obj[o.k] = ctl.value; if (o.on) o.on(ctl.value); redraw(); });
      } else {
        ctl = el('input', { type: o.t === 'num' ? 'number' : 'text', value: vazio(val) ? '' : String(val), placeholder: o.ph || (dis ? '' : 'Digite aqui') });
        if (o.list) { const id = 'dl_' + o.k + '_' + Math.random().toString(36).slice(2, 7); ctl.setAttribute('list', id); w.appendChild(el('datalist', { id }, o.list.map(v => el('option', { value: v })))); }
        if (o.max) ctl.setAttribute('maxlength', String(o.max));
        ctl.addEventListener('input', () => { if (o.filtro) ctl.value = o.filtro(ctl.value); obj[o.k] = o.t === 'num' ? num(ctl.value) : ctl.value; if (o.onInput) o.onInput(ctl.value, w); atualizar(); });
        ctl.addEventListener('change', () => { if (o.on) o.on(ctl.value); if (o.redraw) redraw(); });
        if (o.blurUpper) ctl.addEventListener('blur', () => { ctl.value = ctl.value.toUpperCase(); obj[o.k] = ctl.value; });
        if (o.blurMunicipio) ctl.addEventListener('blur', () => { ctl.value = fmtMunicipio(ctl.value); obj[o.k] = ctl.value; });
      }
      if (dis) ctl.disabled = true;
      w.appendChild(ctl);
      if (o.cap) w.appendChild(el('div', { class: 'ep-cap ' + (o.capCls || ''), text: o.cap }));
      if (o.req && (!o.dis || o.reqDis)) {
        const ok = o.ok || (() => !vazio(obj[o.k]) && !(o.t === 'money' && !num(obj[o.k])));
        reqs.push({ sec: secAtual, lb: o.lb, ok, w, dep: !!o.dep });
      }
      return w;
    }
    const grid = (cols, cls) => el('div', { class: 'ep-grid ' + (cls || '') }, cols);
    const ro_ = (lb, v, cap, k) => { const w = el('div', { class: 'ep-f dis', 'data-k': k || '' }, [el('label', { text: lb }), el('input', { type: 'text', value: v, disabled: 'disabled', 'data-calc': k || '' })]); if (cap) w.appendChild(el('div', { class: 'ep-cap', text: cap })); return w; };

    // --- topo: ID | Nome do Projeto | badge ---
    const titulo = el('div', { class: 'ep-form-top' }, [
      el('span', { class: 'ep-id', text: 'ID: ' + (F.id ? idExibicao(F.row) : '— (novo)') }),
      el('span', { class: 'ep-sep', text: '|' }),
      el('span', { class: 'ep-nome', 'data-calc': 'nomeTopo', text: d.nomeProjetoPrincipal || 'Nome do Projeto' }),
      badge(F.status),
      ro ? el('span', { class: 'ep-ro-tag', text: 'Somente leitura' }) : null,
      d.versaoDe ? el('span', { class: 'ep-sub', text: 'Nova versão da precificação #' + d.versaoDe }) : null
    ]);
    main.appendChild(titulo);
    if (F.bannerPep) main.appendChild(el('div', { class: 'ep-banner', text: '✔ Cliente cadastrado na base: dados cadastrais da Seção 2 carregados automaticamente.' }));
    const sc = el('div', { class: 'ep-form-scroll' });
    main.appendChild(sc);

    const secHeads = [];
    function secao(i, corpoFn) {
      secAtual = i;
      const aberta = S.open.has(i);
      const ico = el('span', { class: 'ep-sec-st' });
      const h = el('div', { class: 'ep-sec-h' + (aberta ? ' open' : ''), 'data-sec': String(i), onclick: () => { if (S.open.has(i)) S.open.delete(i); else S.open.add(i); redraw(); } }, [
        el('span', { class: 'ep-sec-car', text: aberta ? '▾' : '▸' }), el('span', { class: 'ep-sec-t', text: SECOES[i] }), ico
      ]);
      secHeads[i] = ico;
      const b = el('div', { class: 'ep-sec-b' + (aberta ? '' : ' closed') });
      corpoFn(b); // sempre constrói (registra obrigatórios mesmo com a seção recolhida)
      sc.appendChild(el('div', { class: 'ep-sec' }, [h, b]));
    }

    // ===== 1. Dados da PwC =====
    const losUnicos = [...new Set(LK.losCombo.map(x => x.los))];
    // Sub-LoS: combinações oficiais da LoS + as Sub-LoS reais dos Sócios/Gerentes da base com essa LoS
    // (permite digitar exatamente o que vem no e-mail do responsável).
    const subBase = LK.socios.concat(LK.gerentes).filter(x => x.los === d.los).map(x => x.sub_los_raw).filter(Boolean);
    const subDoLos = [...new Set(LK.losCombo.filter(x => x.los === d.los).map(x => x.subLos).concat(subBase))];
    let buDoSub = LK.losCombo.filter(x => x.los === d.los && x.subLos === d.subLos).map(x => x.businessUnit);
    if (!buDoSub.length && d.subLos) buDoSub = LK.losCombo.filter(x => x.subLos === d.subLos).map(x => x.businessUnit);
    if (!buDoSub.length && /LEGAL/i.test(d.subLos || '')) buDoSub = ['Tax & Legal Services'];
    if (d.subLos && !d.businessUnit && buDoSub.length === 1) d.businessUnit = buDoSub[0];
    const prefixoEmp = (LK.empresas.find(e => e.empresa === d.empresaContratada) || {}).prefixo;
    const escritoriosEmp = LK.escritorios.filter(e => !prefixoEmp || e.prefixo === prefixoEmp);
    secao(0, (b) => b.appendChild(grid([
      campo({ k: 'los', lb: 'LoS', req: true, t: 'sel', ops: losUnicos, on: () => { d.subLos = ''; d.businessUnit = ''; } }),
      campo({ k: 'subLos', lb: 'SubLoS', req: true, t: 'sel', ops: subDoLos, dis: !d.los, on: () => { d.businessUnit = ''; } }),
      campo({ k: 'businessUnit', lb: 'Business Unit', req: true, t: 'sel', ops: buDoSub, dis: !d.subLos }),
      campo({ k: 'empresaContratada', lb: 'Empresa Contratada', req: true, t: 'sel', ops: LK.empresas.map(e => e.empresa), on: (v) => {
        const pf = (LK.empresas.find(e => e.empresa === v) || {}).prefixo;
        if (d.escritorioContratado && pf && !d.escritorioContratado.startsWith(pf + ' ')) d.escritorioContratado = '';
      } }),
      campo({ k: 'escritorioContratado', lb: 'Escritório Contratado', req: true, t: 'sel', ops: escritoriosEmp.map(e => ({ v: e.escritorio, t: e.escritorio + ' — ' + e.cidade + '/' + e.uf })), on: (v) => {
        const e = LK.escritorios.find(x => x.escritorio === v); if (e && !d.empresaContratada) d.empresaContratada = e.empresa;
      } })
    ], 'c5')));

    // ===== 2. Dados do Cliente =====
    const optsCliente = LK.clientes.map(x => (x.bp ? x.bp + ' - ' : '') + x.nome);
    // Cliente Network (quando diferente): clientes do MESMO grupo econômico primeiro; depois os demais.
    const optsNetwork = () => {
      const g = String(d.grupoEconomico || '').toLowerCase();
      const fmt = (x) => (x.bp ? x.bp + ' - ' : '') + x.nome;
      const mesmo = LK.clientes.filter(x => g && String(x.grupo_economico || '').toLowerCase() === g && x.nome !== d.clientePwcBrasil);
      return mesmo.map(fmt).concat(LK.clientes.filter(x => !mesmo.includes(x) && x.nome !== d.clientePwcBrasil).map(fmt));
    };
    const optsMunicipios = () => [...new Set(LK.clientes.map(x => x.municipio_pagador).filter(Boolean).map(fmtMunicipio)
      .concat(LK.escritorios.map(e => fmtMunicipio(e.cidade + ' - ' + e.uf))))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    secao(1, (b) => {
      b.appendChild(grid([
        campo({ k: '_cliente', obj: { _cliente: clienteDisplay(d) }, lb: 'Cliente PwC Brasil', req: true, ph: 'BP - RAZÃO SOCIAL', list: optsCliente, span: 2,
          ok: () => !vazio(d.clientePwcBrasil),
          onInput: (v) => {
            const p = parseCliente(v); d.clientePwcBrasil = p.nome; d.bpCliente = p.bp;
            if (d.clienteNetworkMesmo === 'Sim') { d.clienteNetwork = clienteDisplay(d); const ni = main.querySelector('[data-k="clienteNetwork"] input'); if (ni) ni.value = d.clienteNetwork; }
          },
          on: (v) => escolherCliente(F, LK, v, redraw) }),
        campo({ k: 'clienteNetworkMesmo', lb: 'Cliente Network é o mesmo do Cliente PwC Brasil?', req: true, t: 'sel', ops: SN, on: (v) => { d.clienteNetwork = v === 'Sim' ? clienteDisplay(d) : ''; } }),
        campo({ reqDis: true, k: 'clienteNetwork', obj: d.clienteNetworkMesmo === 'Sim' ? { clienteNetwork: clienteDisplay(d) } : d, lb: 'Cliente Network (BP,Nome)', req: true, dis: d.clienteNetworkMesmo === 'Sim',
          ph: d.clienteNetworkMesmo === 'Sim' ? 'Espelha o Cliente PwC Brasil' : 'Buscar cliente do grupo econômico', list: d.clienteNetworkMesmo === 'Sim' ? null : optsNetwork(),
          ok: () => !vazio(d.clienteNetworkMesmo === 'Sim' ? d.clientePwcBrasil : d.clienteNetwork),
          on: (v) => {
            const pn = parseCliente(v); const cn = LK.clientes.find(x => (pn.bp && String(x.bp) === pn.bp) || x.nome.toLowerCase() === pn.nome.toLowerCase());
            if (cn) { d.clienteNetwork = (cn.bp ? cn.bp + ' - ' : '') + cn.nome; if (vazio(d.municipioClientePagador) && cn.municipio_pagador) d.municipioClientePagador = fmtMunicipio(cn.municipio_pagador); }
            redraw();
          } }),
        campo({ k: 'municipioClientePagador', lb: 'Município do Cliente Pagador', req: true, ph: 'Município - UF', list: optsMunicipios(), blurMunicipio: true })
      ], 'c5'));
      b.appendChild(grid([
        campo({ dep: true, k: 'clienteInterTerritory', lb: 'Cliente inter-territory PwC?', req: true, t: 'sel', ops: SN }),
        campo({ dep: true, k: 'grupoEconomico', lb: 'Grupo Econômico', req: true }),
        campo({ dep: true, k: 'numeroGrupoEconomico', lb: 'Número do Grupo Econômico', req: true }),
        campo({ k: 'idCluster', lb: 'ID Cluster' }),
        campo({ k: 'descCluster', lb: 'Descrição Cluster' })
      ], 'c5'));
      b.appendChild(grid([
        campo({ dep: true, k: 'codigoIndustria', lb: 'Código da Indústria', req: true }),
        campo({ dep: true, k: 'descIndustria', lb: 'Descrição da Indústria', req: true }),
        campo({ dep: true, k: 'contatoNome', lb: 'Nome do contato', req: true }),
        campo({ dep: true, k: 'contatoEmail', lb: 'E-mail do contato', req: true, ok: () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.contatoEmail || '') }),
        campo({ dep: true, k: 'emailContasPagar', lb: 'Email Contas a Pagar', req: true, ok: () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.emailContasPagar || '') })
      ], 'c5'));
      b.appendChild(grid([
        campo({ dep: true, k: 'telContasPagar', lb: 'Telefone do Contas a Pagar', req: true, ph: '(11) 0000-0000' }),
        campo({ k: 'cnpj', lb: 'CNPJ do Cliente', ph: '00.000.000/0000-00', max: 18, filtro: mascaraCnpj, cap: d.cnpj && !cnpjOk(d.cnpj) ? '⚠ CNPJ inválido' : '', capCls: 'warn' }),
        campo({ k: 'inscricaoMunicipal', lb: 'Inscrição Municipal' }),
        campo({ k: 'enderecoCliente', lb: 'Endereço do Cliente', ph: 'Rua, número - bairro', blurUpper: true }),
        campo({ k: 'cepCliente', lb: 'CEP', ph: '00000-000', max: 9, filtro: (v) => v.replace(/\D/g, '').slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2') })
      ], 'c5'));
      b.appendChild(grid([campo({ k: 'nomeContasPagar', lb: 'Responsável Financeiro (Contas a Pagar)', ph: 'Nome completo' })], 'c5'));
      const cliGov = LK.clientes.find(x => x.nome === d.clientePwcBrasil);
      const indep = (cliGov && cliGov.independence_status) || 'Unrestricted';
      if (indep !== 'Unrestricted') {
        b.appendChild(el('div', { class: 'ep-gov-alert', 'data-k': 'riGov' }, [el('b', { text: '⛔ Compliance — Risk & Independence: ' }), document.createTextNode(`cliente ${indep}. É obrigatório anexar o e-mail de aprovação de Risk & Independence (R&I) antes de enviar para aprovação / criar o PEP.`)]));
        b.appendChild(blocoAnexos({ key: 'riAnexos', sec: 1, titulo: 'E-mail de Aprovação de Risk & Independence (R&I)' }));
      }
    });

    // ===== 3. Dados do Projeto =====
    const referido = d.peps.some(p => p.servicoReferido === 'Sim');
    if (!referido && d.chargeCode) d.chargeCode = '';
    const opp = String(d.opportunityId || '');
    const oppNaoGanha = !!(F.oppSt && opp.length === 18 && !F.oppSt.won);
    secao(2, (b) => {
      if (oppNaoGanha) {
        b.appendChild(el('div', { class: 'ep-gov-alert', 'data-k': 'oppGov' }, [
          el('b', { text: '⛔ PEP Cobrável definitivo bloqueado — ' }),
          document.createTextNode((F.oppSt.found ? `a oportunidade está em ${F.oppSt.stage} / Acceptance ${F.oppSt.acceptance}` : 'a oportunidade não foi localizada no Salesforce') +
            '. Só é permitida a Abertura de Pré-Projeto (código provisório): marque "Abertura de pré-projeto? = Sim", até 40 horas, faturamento bloqueado até Won / Approved.')
        ]));
        reqs.push({ sec: 2, lb: 'Oportunidade sem Won/Approved: "Abertura de pré-projeto?" deve ser Sim', ok: () => d.aberturaPreProjeto === 'Sim', w: null });
        reqs.push({ sec: 3, lb: 'Pré-Projeto: no máximo 40 horas na Distribuição de Horas', ok: () => calcular(d).totH <= 40, w: null });
      }
      b.appendChild(grid([
        campo({ k: 'pepPosteriorAtivo', lb: 'PEP apoio negociado posterior ao principal ativo?', req: true, t: 'sel', ops: SN, on: (v) => { if (v !== 'Sim') d.codigoProjetoPrincipal = ''; } }),
        campo({ k: 'codigoProjetoPrincipal', lb: 'Código do projeto principal', dis: d.pepPosteriorAtivo !== 'Sim', ph: d.pepPosteriorAtivo === 'Sim' ? 'PC.XXX.XXXXXXX' : 'Bloqueado (não aplicável)', list: LK.projetos.filter(p => p.tipo === 'projeto').map(p => p.codigo), req: d.pepPosteriorAtivo === 'Sim' }),
        campo({ k: 'nomeProjetoPrincipal', lb: 'Nome do projeto principal', req: true, ph: 'NOMECLIENTE_Escopo_FYxx', onInput: (v) => { const t = main.querySelector('[data-calc="nomeTopo"]'); if (t) t.textContent = v || 'Nome do Projeto'; } }),
        campo({ k: 'recorrente', lb: 'Recorrente', req: true, t: 'sel', ops: SN, on: (v) => { if (v !== 'Sim') d.codProjFyAnterior = ''; } }),
        campo({ k: 'codProjFyAnterior', lb: 'Código do Projeto FY Anterior', dis: d.recorrente !== 'Sim', ph: d.recorrente === 'Sim' ? 'PC.XXX.XXXXXXX' : 'Bloqueado (não aplicável)' })
      ], 'c5'));
      const oppW = campo({ k: 'opportunityId', lb: 'Opportunity ID', req: true, max: 18, ph: '18 caracteres', ok: () => String(d.opportunityId || '').length === 18,
        cap: (opp.length === 18 ? '✓ ' : '') + opp.length + '/18 caracteres', capCls: opp.length === 18 ? 'ok' : 'warn',
        onInput: (v, w) => { const cp = w.querySelector('.ep-cap'); cp.textContent = (v.length === 18 ? '✓ ' : '') + v.length + '/18 caracteres'; cp.className = 'ep-cap ' + (v.length === 18 ? 'ok' : 'warn'); if (v.length === 18) checarOpp(F, v); else if (F.oppSt) { F.oppSt = null; } } });
      if (F.oppSt && opp.length === 18) oppW.appendChild(el('div', { class: 'ep-cap ' + (F.oppSt.won ? 'ok' : 'err'), 'data-calc': 'oppSt',
        text: F.oppSt.won ? '✓ Salesforce: Won / Approved' : (F.oppSt.found ? `⚠ Salesforce: ${F.oppSt.stage} / ${F.oppSt.acceptance}` : '⚠ Não localizada no Salesforce') }));
      const chW = campo({ k: 'chamadoBsFinancas', lb: 'Chamado BS Finanças', req: true, ph: 'Somente números', max: 7, filtro: (v) => v.replace(/\D/g, ''),
        ok: () => !!(F.sealChamado && F.sealChamado.ok), on: (v) => validarChamado(F, v, true, redraw) });
      if (F.sealChamado) chW.appendChild(el('div', { class: 'ep-cap ' + (F.sealChamado.ok ? 'ok' : 'err'), text: F.sealChamado.txt }));
      b.appendChild(grid([
        campo({ k: 'codProjFyAtual', lb: 'Código Do Projeto FY Atual', dis: true, ph: 'Preenchido após a abertura do projeto' }),
        oppW,
        campo({ k: 'sigiloso', lb: 'Sigiloso', req: true, t: 'sel', ops: SN }),
        chW,
        campo({ k: 'possuiAceiteCliente', lb: 'Possui aceite do cliente?', req: true, t: 'sel', ops: SN })
      ], 'c5'));
      b.appendChild(grid([
        campo({ k: 'aberturaPreProjeto', lb: 'Abertura de pré-projeto?', req: true, t: 'sel', ops: SN }),
        campo({ k: 'socioProjeto', lb: 'Sócio do projeto', req: true, t: 'sel', ops: LK.socios.map(s => ({ v: s.nome, t: (s.codigo ? s.codigo + ' • ' : '') + s.nome })) }),
        campo({ k: 'gerenteProjeto', lb: 'Gerente do projeto', req: true, t: 'sel', ops: LK.gerentes.map(s => ({ v: s.nome, t: (s.codigo ? s.codigo + ' • ' : '') + s.nome })) }),
        campo({ k: 'dadosNotaFiscal', lb: 'Dados da nota fiscal', req: true }),
        campo({ k: 'despesasIncluidas', lb: 'Despesas incluídas?', req: true, t: 'sel', ops: SN })
      ], 'c5'));
      b.appendChild(grid([
        campo({ k: 'desativarBitributacao', lb: 'Desativar bitributação', t: 'sel', ops: SN, dis: true, cap: 'Bloqueado' }),
        campo({ k: 'overrun', lb: 'Overrun', req: true, t: 'sel', ph: 'Selecionar', ops: ['N/A', 'Aditivo Contratual', 'Aceite Formal Cliente'] }),
        campo({ k: 'atualizacaoBsaOverrun', lb: 'Atualização BSA/Overrun?', req: true, t: 'sel', ops: SN }),
        campo({ k: 'perfilProjeto', lb: 'Perfil do projeto - PC (Projeto Cobrável) ou PI (Projeto Interno)', req: true, t: 'sel', ops: [{ v: 'PC', t: 'PC - Projeto Cobrável' }, { v: 'PI', t: 'PI - Projeto Interno' }] }),
        campo({ k: 'localPrestacao', lb: 'Local prestação de serviço', req: true, t: 'sel', ops: ['No país do cliente', 'Fora do país do cliente'] })
      ], 'c5'));
      if (/^(Aditivo Contratual|Aceite Formal Cliente)$/.test(d.overrun || '')) b.appendChild(blocoOverrun());
      b.appendChild(grid([
        campo({ k: 'expectativaInicio', lb: 'Expectativa início do projeto', req: true, t: 'date', on: (v) => { if (!d.dataInicioProjeto) d.dataInicioProjeto = v; } }),
        campo({ k: 'expectativaTermino', lb: 'Expectativa término do projeto', req: true, t: 'date', on: (v) => { if (!d.dataFimProjeto) d.dataFimProjeto = v; },
          ok: () => !vazio(d.expectativaTermino) && (!d.expectativaInicio || d.expectativaTermino >= d.expectativaInicio) }),
        ro_('Duração total do projeto', c.duracao ? c.duracao + (c.duracao === 1 ? ' mês' : ' meses') : '', 'Automático', 'duracao'),
        campo({ k: 'chargeCode', lb: 'Charge Code', dis: !referido, ph: referido ? 'Digite aqui' : 'Habilitado quando Serviço Referido = Sim' }),
        campo({ k: 'modContratacaoImpostos', lb: 'Mod. de contratação impostos incluídos?', req: true, t: 'sel', ops: SN })
      ], 'c5'));
      b.appendChild(grid([campo({ k: 'valorProposta', lb: 'Valor da proposta', req: true, t: 'money' })], 'c5'));
    });

    // Bloco obrigatório de Overrun: anexo comprobatório (Aditivo Contratual / Aceite Formal do Cliente)
    function blocoAnexos({ key, sec, titulo }) {
      const box = el('div', { class: 'ep-overrun', 'data-k': key });
      box.appendChild(el('div', { class: 'ep-overrun-t' }, [document.createTextNode(titulo + ' '), el('span', { class: 'ep-req', text: '*' })]));
      const lista = el('div', { class: 'ep-overrun-lista' });
      if (!d[key].length) lista.appendChild(el('div', { class: 'ep-cap warn', text: '⚠ Nenhum arquivo anexado (.pdf, .docx, .msg ou .eml).' }));
      d[key].forEach((a, i) => lista.appendChild(el('div', { class: 'ep-overrun-arq' }, [
        el('a', { href: '/api/pdf/' + a.caminho_rel, target: '_blank', text: '📎 ' + a.nome }),
        el('span', { class: 'ep-sub', text: ' ' + (a.enviado_em || '') }),
        !ro ? el('button', { class: 'ep-act', title: 'Remover anexo', text: '✕', onclick: () => { d[key].splice(i, 1); redraw(); } }) : null
      ])));
      box.appendChild(lista);
      if (!ro) {
        const file = el('input', { type: 'file', accept: '.pdf,.docx,.doc,.msg,.eml', style: 'display:none', 'data-act': key + '-file' });
        file.addEventListener('change', async () => {
          for (const f of Array.from(file.files || [])) {
            try {
              const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(f); });
              d[key].push(await API.post('/api/pricing/anexos', { nome: f.name, mime: f.type, base64: b64 }));
            } catch (e) { toast('Erro ao anexar ' + f.name + ': ' + e.message, 'err'); }
          }
          redraw();
        });
        box.appendChild(el('div', { class: 'ep-overrun-acts' }, [file, el('button', { class: 'ep-btn', 'data-act': key + '-anexar', text: '📎 Anexar arquivo', onclick: () => file.click() })]));
      }
      reqs.push({ sec, lb: titulo, ok: () => d[key].length > 0, w: box });
      return box;
    }

    function blocoOverrun() {
      const box = el('div', { class: 'ep-overrun', 'data-k': 'overrunAnexos' });
      box.appendChild(el('div', { class: 'ep-overrun-t' }, [document.createTextNode('Anexo Comprobatório de Overrun (Aditivo Contratual / Aceite Formal do Cliente) '), el('span', { class: 'ep-req', text: '*' })]));
      box.appendChild(el('div', { class: 'ep-sub', text: 'Anexe o documento enviado pelo Gerente/Sócio (.pdf, .docx, .msg ou .eml). Sem anexo, a Pricing não pode ser enviada para aprovação.' }));
      const lista = el('div', { class: 'ep-overrun-lista' });
      if (!d.overrunAnexos.length) lista.appendChild(el('div', { class: 'ep-cap warn', text: '⚠ Nenhum arquivo anexado.' }));
      d.overrunAnexos.forEach((a, i) => lista.appendChild(el('div', { class: 'ep-overrun-arq' }, [
        el('a', { href: '/api/pdf/' + a.caminho_rel, target: '_blank', text: (a.gerado ? '📄 ' : '📎 ') + a.nome }),
        el('span', { class: 'ep-sub', text: ' ' + Math.max(1, Math.round((a.tamanho || 0) / 1024)) + ' KB • ' + (a.enviado_em || '') }),
        !ro ? el('button', { class: 'ep-act', title: 'Remover anexo', text: '✕', onclick: () => { d.overrunAnexos.splice(i, 1); redraw(); } }) : null
      ])));
      box.appendChild(lista);
      box.appendChild(grid([
        campo({ k: 'overrunValorOriginal', lb: 'Valor original do contrato (R$)', t: 'money' }),
        campo({ k: 'overrunHorasOriginais', lb: 'Horas originais', t: 'num' }),
        campo({ k: 'overrunEscopo', lb: 'Descrição técnica do escopo adicional', span: 2 }),
        ro_('Valor aditado / Overrun', num(d.overrunValorOriginal) ? brl(num(d.valorProposta) - num(d.overrunValorOriginal)) : '—', null, 'ovrAditado')
      ], 'c5'));
      if (!ro) {
        const file = el('input', { type: 'file', accept: '.pdf,.docx,.doc,.msg,.eml', multiple: 'multiple', style: 'display:none', 'data-act': 'overrun-file' });
        file.addEventListener('change', async () => {
          for (const f of Array.from(file.files || [])) {
            try {
              const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(f); });
              d.overrunAnexos.push(await API.post('/api/pricing/anexos', { nome: f.name, mime: f.type, base64: b64 }));
            } catch (e) { toast('Erro ao anexar ' + f.name + ': ' + e.message, 'err'); }
          }
          redraw();
        });
        box.appendChild(el('div', { class: 'ep-overrun-acts' }, [
          file,
          el('button', { class: 'ep-btn', 'data-act': 'overrun-anexar', text: '📎 Anexar arquivo', onclick: () => file.click() }),
          el('button', { class: 'ep-btn ep-btn-pri', 'data-act': 'gerar-termo', text: 'Gerar Modelo de Termo de Aditivo (PDF)', onclick: async () => {
            try {
              const a = await API.post('/api/pricing/termo-aditivo', { id: F.id, protocolo: F.protocolo, data: coletar(F, F.status) });
              d.overrunAnexos.push(a); redraw();
              window.open('/api/pdf/' + a.caminho_rel, '_blank');
              toast('Termo de Aditivo gerado e anexado.', 'ok');
            } catch (e) { toast(e.message, 'err'); }
          } })
        ]));
      }
      reqs.push({ sec: 2, lb: 'Anexo Comprobatório de Overrun (proposta aditiva assinada, SOW complementar ou e-mail de aceite formal do cliente)', ok: () => d.overrunAnexos.some(x => !x.gerado), w: box });
      reqs.push({ sec: 2, lb: 'Overrun: Valor original do contrato (R$)', ok: () => num(d.overrunValorOriginal) > 0, w: null });
      if (!d.overrunAnexos.some(x => !x.gerado)) box.insertBefore(el('div', { class: 'ep-gov-alert', 'data-k': 'overrunTrava', text: '⛔ Envio bloqueado: anexe o comprovante assinado (o Termo gerado pelo sistema não substitui o aceite do cliente).' }), box.children[1]);
      return box;
    }

    // ===== 4. Dados do Elemento PEP =====
    const optSoc = LK.socios.map(s => s.nome), optGer = LK.gerentes.map(s => s.nome), optTodos = LK.contatos.map(s => s.nome);
    secao(3, (b) => {
      d.peps.forEach((p, i) => b.appendChild(blocoPep(p, i)));
      if (!ro) b.appendChild(el('button', { class: 'ep-dashed', 'data-act': 'add-pep', text: '+ Adicionar um elemento PEP', onclick: () => { d.peps.push(novoPep()); redraw(); } }));
    });
    function blocoPep(p, i) {
      const cp = c.peps[i];
      const blk = el('div', { class: 'ep-pep', 'data-pep': String(i) });
      blk.appendChild(el('div', { class: 'ep-pep-h' }, [
        el('b', { text: 'Elemento PEP ' + (i + 1) + (p.nomePep ? ' — ' + p.nomePep : '') }),
        d.peps.length > 1 && !ro ? el('button', { class: 'ep-link-del', text: '🗑 Remover', onclick: () => UI.confirmModal('Remover elemento PEP', 'Remover o Elemento PEP ' + (i + 1) + '?', () => { d.peps.splice(i, 1); redraw(); }) }) : null
      ]));
      const escPep = LK.escritorios.filter(e => !prefixoEmp || e.prefixo === prefixoEmp).map(e => e.escritorio);
      blk.appendChild(grid([
        ro_('LoS', d.los || ''), ro_('SubLoS', d.subLos || ''), ro_('Business Unit', d.businessUnit || ''),
        campo({ obj: p, k: 'escritorio', lb: 'Escritório', t: 'sel', ops: escPep }),
        campo({ obj: p, k: 'despesasIncluidas', lb: 'Despesas Incluídas', req: true, t: 'sel', ops: SN })
      ], 'c5'));
      const fyOk = /^FY\d{2}$/i.test(p.fiscalYear || '');
      blk.appendChild(grid([
        campo({ obj: p, k: 'socioPep', lb: 'Sócio do PEP', t: 'sel', ops: optSoc }),
        campo({ obj: p, k: 'gerentePep', lb: 'Gerente do PEP', req: true, t: 'sel', ops: optGer }),
        campo({ obj: p, k: 'tipoServico', lb: 'Tipo de serviço', t: 'sel', ops: TIPOS_SERVICO }),
        campo({ obj: p, k: 'fiscalYear', lb: 'Fiscal Year', ph: 'FY27', max: 4, cap: fyOk ? '✓ Ano válido' : 'Formato FYxx', capCls: fyOk ? 'ok' : 'warn',
          onInput: (v, w) => { const ok = /^FY\d{2}$/i.test(v); const cpn = w.querySelector('.ep-cap'); cpn.textContent = ok ? '✓ Ano válido' : 'Formato FYxx'; cpn.className = 'ep-cap ' + (ok ? 'ok' : 'warn'); } }),
        campo({ obj: p, k: 'codPepFyAtual', lb: 'Código do PEP FY Atual', dis: true, ph: 'Gerado na abertura' })
      ], 'c5'));
      blk.appendChild(grid([
        campo({ obj: p, k: 'servicoReferido', lb: 'Serviço Referido?', req: true, t: 'sel', ops: SN, on: (v) => { if (v !== 'Sim') p.entidadeRefere = ''; } }),
        campo({ obj: p, k: 'entidadeRefere', lb: 'Entidade que refere', req: p.servicoReferido === 'Sim', dis: p.servicoReferido !== 'Sim', ph: p.servicoReferido === 'Sim' ? 'Digite aqui' : 'Não aplicável' }),
        campo({ obj: p, k: 'produto', lb: 'Produto', t: 'sel', ops: PRODUTOS }),
        campo({ obj: p, k: 'nomePep', lb: 'Nome do PEP', req: true, redraw: true }),
        ro_('Receita Bruta', brl(cp.bruto), cp.bruto >= 1 ? 'Calculado' : '⚠ Deve ser maior ou igual a R$ 1,00', 'pepBruto' + i)
      ], 'c5'));
      blk.appendChild(grid([
        campo({ obj: p, k: 'subTipo', lb: 'Sub tipo', t: 'sel', ops: ['Standard', 'Pro Bono'], on: (v) => { if (v !== 'Pro Bono') p.percentualProBono = ''; } }),
        campo({ obj: p, k: 'percentualProBono', lb: 'Percentual pro bono', t: 'num', dis: p.subTipo !== 'Pro Bono', req: p.subTipo === 'Pro Bono', ph: p.subTipo === 'Pro Bono' ? '1 a 100' : 'N/A (apenas Pro Bono)',
          ok: () => num(p.percentualProBono) >= 1 && num(p.percentualProBono) <= 100 }),
        campo({ obj: p, k: 'cpi', lb: 'É trabalho de CP&I?', req: true, t: 'sel', ops: SN }),
        campo({ obj: p, k: 'observacao', lb: 'Observação', span: 2 })
      ], 'c5'));
      // reg extra: receita bruta >= 1
      reqs.push({ sec: 3, lb: 'Receita Bruta do Elemento PEP ' + (i + 1) + ' (≥ R$ 1,00)', ok: () => calcular(d).peps[i].bruto >= 1, w: null });

      // --- Distribuição de Horas: as 14 categorias sempre visíveis (slide oficial) ---
      blk.appendChild(el('div', { class: 'ep-sub-h', text: 'Distribuição de Horas' }));
      const t = el('table', { class: 'ep-tbl ep-horas' });
      t.appendChild(el('thead', {}, [el('tr', {}, ['Categoria do profissional', 'Horas', 'Taxa de custo', 'Taxa de venda', 'Custo CEM (R$)', 'Preço sugerido'].map(h => el('th', { text: h })))]));
      const tb = el('tbody');
      CATS.forEach(([cat, rc, rv]) => {
        const h = num(p.horas[cat]);
        const inp = el('input', { type: 'number', min: '0', step: '1', value: String(h), 'data-cat': cat });
        if (ro) inp.disabled = true;
        const tdC = el('td', { class: 'num', 'data-calc': 'hc' + i + cat, text: celHora(h, rc) });
        const tdV = el('td', { class: 'num', 'data-calc': 'hv' + i + cat, text: celHora(h, rv) });
        inp.addEventListener('input', () => { const v = Math.max(0, num(inp.value)); p.horas[cat] = v; tdC.textContent = celHora(v, rc); tdV.textContent = celHora(v, rv); atualizar(); });
        inp.addEventListener('change', redraw);
        tb.appendChild(el('tr', {}, [el('td', { text: cat }), el('td', {}, [inp]), el('td', { class: 'num', text: n2(rc) }), el('td', { class: 'num', text: n2(rv) }), tdC, tdV]));
      });
      t.appendChild(tb);
      t.appendChild(el('tfoot', {}, [el('tr', { class: 'ep-horas-tot' }, [
        el('td', { text: 'Total' }), el('td', { 'data-calc': 'ph' + i, text: fmtHoras(cp.h) }),
        el('td', { class: 'num', text: '-' }), el('td', { class: 'num', text: '-' }),
        el('td', { class: 'num', 'data-calc': 'pc' + i, text: n2(cp.custo) }), el('td', { class: 'num', 'data-calc': 'pv' + i, text: n2(cp.venda) })
      ])]));
      blk.appendChild(el('div', { class: 'ep-tbl-wrap' }, [t]));

      // --- Rateio da Receita ---
      blk.appendChild(el('div', { class: 'ep-sub-h', text: 'Rateio da Receita' }));
      const rt = el('table', { class: 'ep-tbl ep-rateio' });
      rt.appendChild(el('thead', {}, [el('tr', {}, ['Sócio PEP', 'Percentual %', 'Receita', 'Gerente PEP', 'Percentual %', 'Receita', 'Second Owner', 'Percentual %', 'Receita', 'Ação'].map(h => el('th', { text: h })))]));
      const rb = el('tbody');
      const sel = (ops, val, on) => { const s = el('select', {}, [el('option', { value: '', text: 'Selecione' })].concat(ops.map(o => el('option', { value: o, text: o })))); s.value = val || ''; if (ro) s.disabled = true; s.addEventListener('change', () => on(s.value)); return s; };
      const pctIn = (r, k, recTd) => { const x = el('input', { type: 'number', min: '0', max: '100', step: '0.01', value: String(num(r[k])) }); if (ro) x.disabled = true; x.addEventListener('input', () => { r[k] = Math.max(0, Math.min(100, num(x.value))); recTd.textContent = brl(calcular(d).peps[i].bruto * r[k] / 100); }); x.addEventListener('change', redraw); return x; };
      p.rateio.forEach((r, j) => {
        const recS = el('td', { class: 'num', 'data-calc': 'rr' + i + '_' + j + '_pctSocio', text: brl(cp.bruto * num(r.pctSocio) / 100) });
        const recG = el('td', { class: 'num', 'data-calc': 'rr' + i + '_' + j + '_pctGerente', text: brl(cp.bruto * num(r.pctGerente) / 100) });
        const recO = el('td', { class: 'num', 'data-calc': 'rr' + i + '_' + j + '_pctSecond', text: brl(cp.bruto * num(r.pctSecond) / 100) });
        rb.appendChild(el('tr', {}, [
          el('td', {}, [sel(optSoc, r.socio, v => { r.socio = v; redraw(); })]), el('td', {}, [pctIn(r, 'pctSocio', recS)]), recS,
          el('td', {}, [sel(optGer, r.gerente, v => { r.gerente = v; redraw(); })]), el('td', {}, [pctIn(r, 'pctGerente', recG)]), recG,
          el('td', {}, [sel(optTodos, r.secondOwner, v => { r.secondOwner = v; redraw(); })]), el('td', {}, [pctIn(r, 'pctSecond', recO)]), recO,
          el('td', {}, [!ro && p.rateio.length > 1 ? el('button', { class: 'ep-act', title: 'Remover rateio', text: '🗑', onclick: () => { p.rateio.splice(j, 1); redraw(); } }) : el('span', { text: '' })])
        ]));
      });
      rt.appendChild(rb);
      blk.appendChild(el('div', { class: 'ep-tbl-wrap' }, [rt]));
      const sS = p.rateio.reduce((a, r) => a + num(r.pctSocio), 0), sG = p.rateio.reduce((a, r) => a + num(r.pctGerente), 0);
      const okRateio = Math.abs(sS - 100) < 0.01 && Math.abs(sG - 100) < 0.01;
      blk.appendChild(el('div', { class: 'ep-cap ' + (okRateio ? 'ok' : 'warn'), text: (okRateio ? '✓ ' : '⚠ ') + 'Soma Sócio PEP: ' + n2(sS) + '% • Soma Gerente PEP: ' + n2(sG) + '% (cada uma deve fechar 100%)' }));
      reqs.push({ sec: 3, lb: 'Rateio da Receita do Elemento PEP ' + (i + 1) + ' (Sócio e Gerente = 100%)', ok: () => okRateio && p.rateio.every(r => (!num(r.pctSocio) || r.socio) && (!num(r.pctGerente) || r.gerente)), w: null });
      if (!ro) blk.appendChild(el('button', { class: 'ep-dashed sm', 'data-act': 'add-rateio', text: '+ Adicionar rateio', onclick: () => { p.rateio.push({ socio: '', pctSocio: 0, gerente: '', pctGerente: 0, secondOwner: '', pctSecond: 0 }); redraw(); } }));
      return blk;
    }

    // ===== 5. Margens =====
    secao(4, (b) => {
      const al = alcadaDe(c);
      if (al) {
        b.appendChild(el('div', { class: 'ep-gov-alert' + (al.nivel === 'excepcional' ? '' : ' warn'), 'data-k': 'alcadaGov', 'data-nivel': al.nivel }, [el('b', { text: al.titulo + ': ' }), document.createTextNode(al.texto)]));
        b.appendChild(blocoAnexos({ key: 'alcadaAnexos', sec: 4, titulo: al.anexo }));
      }
      b.appendChild(el('div', { class: 'ep-cards' }, [
        el('div', { class: 'ep-card' }, [el('div', { class: 'ep-card-l', text: 'Margem de engajamento (EM)' }), el('div', { class: 'ep-card-v', 'data-calc': 'em', text: brl(c.em) })]),
        el('div', { class: 'ep-card' }, [el('div', { class: 'ep-card-l', text: 'Margem de engajamento %' }), el('div', { class: 'ep-card-v', 'data-calc': 'emPct', text: n2(c.emPct) + '%' })]),
        el('div', { class: 'ep-card' }, [el('div', { class: 'ep-card-l', text: 'Taxa média líquida' }), el('div', { class: 'ep-card-v', 'data-calc': 'taxaLiq', text: brl(c.taxaLiq) })])
      ]));
      const mt = el('table', { class: 'ep-tbl ep-margens' });
      mt.appendChild(el('thead', {}, [el('tr', {}, ['', '% Margem Ambition', '% Margem Aceitável', '% Margem Breakeven'].map(h => el('th', { text: h })))]));
      const ks = ['margemAmbition', 'margemAceitavel', 'margemBreakeven'];
      // Metas corporativas fixas (não editáveis): sempre os valores oficiais.
      ks.forEach(k => { d[k] = METAS[k]; });
      const LOCK = 'Parâmetro corporativo fixado pela Linha de Serviço — não editável';
      const inps = ks.map(k => { const x = el('input', { type: 'text', class: 'ep-meta-lock', value: n2(METAS[k]) + '%', readonly: 'readonly', disabled: 'disabled', title: LOCK, 'data-meta': k }); return el('td', { title: LOCK }, [x]); });
      const sit = ks.map(k => el('td', { 'data-calc': 'sit_' + k, class: 'ep-sit ' + (c.emPct >= num(d[k]) ? 'ok' : 'bad'), text: c.emPct >= num(d[k]) ? 'Atingida' : 'Abaixo' }));
      mt.appendChild(el('tbody', {}, [el('tr', {}, [el('td', { text: 'Meta (%)' })].concat(inps)), el('tr', {}, [el('td', { 'data-calc': 'sitLabel', text: 'Situação (EM ' + n2(c.emPct) + '%)' })].concat(sit))]));
      b.appendChild(el('div', { class: 'ep-tbl-wrap' }, [mt]));
    });

    // ===== 6. Faturamento e Recebimento =====
    secao(5, (b) => {
      const estrangeira = d.moedaFaturamento && d.moedaFaturamento !== 'BRL';
      const taxaC = num(d.taxaCambio);
      b.appendChild(grid([
        campo({ k: 'prazoPagamentoDias', lb: 'Prazo do pagamento firmado com o cliente (em dias)', t: 'num', redraw: true }),
        campo({ k: 'ultimaParcelaEntrega', lb: 'Última parcela está atrelada à entrega do serviço?', t: 'sel', ops: SN }),
        campo({ k: 'operacaoRiscoSacado', lb: 'Operação risco sacado?', t: 'sel', ops: SN, on: (v) => { if (v !== 'Sim') d.taxaRiscoSacado = ''; } }),
        campo({ k: 'taxaRiscoSacado', lb: 'Taxa Risco Sacado', dis: d.operacaoRiscoSacado !== 'Sim', ph: d.operacaoRiscoSacado === 'Sim' ? '% (ex.: 1,5)' : 'Não aplicável', req: d.operacaoRiscoSacado === 'Sim', redraw: true }),
        ro_('Honorário Bruto', brl(c.bruto), null, 'bruto6')
      ], 'c5'));
      b.appendChild(grid([
        campo({ k: 'clientePagador', lb: 'Cliente pagador', ph: clienteDisplay(d) || 'Digite aqui' }),
        campo({ k: 'moedaFaturamento', lb: 'Moeda faturamento', req: true, t: 'sel', ops: ['BRL', 'USD', 'EUR', 'GBP'], on: (v) => { if (v === 'BRL') { d.taxaCambio = ''; d.faturamentoMoedaEstrangeira = 'Não'; } } }),
        campo({ k: 'taxaCambio', lb: 'Taxa', dis: !estrangeira, req: estrangeira, ph: estrangeira ? 'Câmbio (R$ por 1 ' + d.moedaFaturamento + ')' : 'Não aplicável (BRL)', redraw: true }),
        ro_('Honorário Bruto em moeda estrangeira', estrangeira && taxaC > 0 ? d.moedaFaturamento + ' ' + n2(c.bruto / taxaC) : '—', null, 'brutoME'),
        campo({ k: 'faturamentoMoedaEstrangeira', lb: 'Faturamento em Moeda Estrangeira', t: 'sel', ops: SN, dis: !estrangeira })
      ], 'c5'));
      b.appendChild(grid([
        campo({ k: 'dataInicioProjeto', lb: 'Data de início do projeto', t: 'date' }),
        campo({ k: 'dataFimProjeto', lb: 'Data de fim do projeto', t: 'date' }),
        ro_('Quantidade total de horas', String(c.totH), null, 'totH'),
        ro_('Taxa média do projeto', brl(c.taxaBruta), null, 'taxaBruta'),
        campo({ k: 'dataPrimeiraEmissao', lb: 'Data da primeira emissão', t: 'date' })
      ], 'c5'));
      b.appendChild(grid([
        campo({ k: 'periodicidadeDias', lb: 'Periodicidade (em dias)', t: 'num' }),
        campo({ k: 'qtdParcelas', lb: 'Quantidade de parcelas', t: 'num' }),
        el('div', { class: 'ep-f ep-f-btn' }, [el('label', { text: ' ' }), el('button', { class: 'ep-btn ep-btn-pri', 'data-act': 'gerar-parcelas', text: oppNaoGanha ? 'Faturamento bloqueado (Pré-Projeto)' : 'Gerar parcelas', disabled: ro || oppNaoGanha ? 'disabled' : null, onclick: () => {
          const cc = calcular(d);
          if (!(cc.bruto > 0)) { toast('Informe o Valor da proposta antes de gerar as parcelas.', 'err'); return; }
          if (!(d.dataPrimeiraEmissao || d.dataInicioProjeto || d.expectativaInicio)) { toast('Informe a Data da primeira emissão.', 'err'); return; }
          gerarParcelas(d, cc); redraw();
        } })])
      ], 'c5'));

      const linhas = derivarParcelas(d, c);
      const pt = el('table', { class: 'ep-tbl ep-parc' });
      pt.appendChild(el('thead', {}, [el('tr', {}, ['Parcela', 'Já faturada', 'Emissão', 'Vencimento', 'Prazo pgto (meses)', 'Vlr líq. ACCA', 'Valor Bruto', 'Recebimento', 'Prev. WIP', 'Horas x Mês', 'Saldo/WIP cov.', 'Custo fin.', 'Saldo Total', '% (fat)', 'Total unc.', 'Time unc.', 'Ação'].map(h => el('th', { text: h })))]));
      const pb = el('tbody');
      if (!linhas.length) pb.appendChild(el('tr', {}, [el('td', { colspan: '17', class: 'ep-vazio', text: 'Nenhuma parcela. Preencha os campos acima e clique em "Gerar parcelas".' })]));
      linhas.forEach((l, j) => {
        const p = d.parcelas[j];
        const chk = el('input', { type: 'checkbox' }); chk.checked = !!p.jaFaturada; if (ro) chk.disabled = true;
        chk.addEventListener('change', () => { p.jaFaturada = chk.checked; });
        const em = el('input', { type: 'date', value: p.emissao || '' }); if (ro) em.disabled = true;
        em.addEventListener('change', () => { p.emissao = em.value; p.vencimento = em.value ? addDias(em.value, num(d.prazoPagamentoDias)) : ''; redraw(); });
        const vb = el('input', { type: 'text', value: n2(p.valorBruto), class: 'num' }); if (ro) vb.disabled = true;
        vb.addEventListener('change', () => { const cc = calcular(d); p.valorBruto = r2(num(vb.value)); p.liquido = cc.bruto > 0 ? r2(p.valorBruto * cc.liquido / cc.bruto) : 0; redraw(); });
        pb.appendChild(el('tr', {}, [
          el('td', { text: String(j + 1) }), el('td', {}, [chk]), el('td', {}, [em]), el('td', { text: dBR(l.vencimento) }), el('td', { text: String(l.prazoMeses) }),
          el('td', { class: 'num', text: n2(l.liquido) }), el('td', {}, [vb]), el('td', { class: 'num', text: n2(l.recebimento) }),
          el('td', { class: 'num', text: n2(l.prevWip) }), el('td', { class: 'num', text: n2(l.horasMes) }), el('td', { class: 'num', text: n2(l.saldoWp) }),
          el('td', { class: 'num', text: n2(l.custoFin) }), el('td', { class: 'num', text: n2(l.saldoTotal) }), el('td', { class: 'num', text: n2(l.pct) + '%' }),
          el('td', { class: 'num', text: n2(l.totalUnc) }), el('td', { text: String(l.timeUnc) }),
          el('td', {}, [!ro ? el('button', { class: 'ep-act', title: 'Remover parcela', text: '🗑', onclick: () => { d.parcelas.splice(j, 1); d.parcelas.forEach((x, k) => { x.numero = k + 1; }); redraw(); } }) : el('span')])
        ]));
      });
      pt.appendChild(pb);
      b.appendChild(el('div', { class: 'ep-tbl-wrap' }, [pt]));
      if (!ro) b.appendChild(el('button', { class: 'ep-dashed', 'data-act': 'add-linha', text: '+ Adicionar linha', onclick: () => {
        const ult = d.parcelas[d.parcelas.length - 1];
        const base = ult && ult.emissao ? addDias(ult.emissao, num(d.periodicidadeDias) || 30) : (d.dataPrimeiraEmissao || d.dataInicioProjeto || d.expectativaInicio || '');
        d.parcelas.push({ numero: d.parcelas.length + 1, jaFaturada: false, emissao: base, vencimento: base ? addDias(base, num(d.prazoPagamentoDias)) : '', liquido: 0, valorBruto: 0 });
        redraw();
      } }));
      // Faixa de totais (11 indicadores)
      const tB = linhas.reduce((a, l) => a + num(l.valorBruto), 0), tL = linhas.reduce((a, l) => a + num(l.liquido), 0);
      const tR = linhas.filter(l => l.jaFaturada).reduce((a, l) => a + num(l.valorBruto), 0);
      const tH = linhas.reduce((a, l) => a + l.horasMes, 0), tCF = linhas.reduce((a, l) => a + l.custoFin, 0), tPct = linhas.reduce((a, l) => a + l.pct, 0);
      const mUnc = linhas.length ? linhas.reduce((a, l) => a + l.totalUnc, 0) / linhas.length : 0, tTime = linhas.reduce((a, l) => a + l.timeUnc, 0);
      const okV = linhas.length && Math.abs(tB - c.bruto) < 0.05, okH = linhas.length && Math.abs(tH - c.totH) < 0.01;
      const ind = [
        ['Total fat. (R$)', brl(tB)], ['Vlr fat. líquido', n2(tL)], ['Vlr fat. bruto', n2(tB)], ['Vlr receb. bruto', n2(tR)],
        ['Alerta valor', linhas.length ? (okV ? 'OK' : 'Dif. ' + n2(c.bruto - tB)) : '—', okV ? 'ok' : 'bad'], ['Total horas', n2(tH)],
        ['Alerta horas', linhas.length ? (okH ? 'OK' : 'Divergente') : '—', okH ? 'ok' : 'bad'], ['Custo fin.', n2(tCF)],
        ['Fat. (%)', n2(tPct) + '%'], ['Méd. total unc.', n2(mUnc)], ['Total time unc.', String(tTime)]
      ];
      b.appendChild(el('div', { class: 'ep-totband', 'data-calc': 'totband' }, ind.map(([k, v, cls]) => el('div', { class: 'ep-totcell' + (cls ? ' ' + cls : '') }, [el('div', { class: 'ep-totk', text: k }), el('div', { class: 'ep-totv', text: v })]))));
      // Adiantamento = % do honorário bruto emitido até a data de fim do projeto.
      // Self-funding = cobertura do WIP previsto pelo faturamento líquido (limitado a 100%).
      const fim = d.dataFimProjeto || d.expectativaTermino;
      const ateFim = linhas.filter(l => !fim || (l.emissao && l.emissao <= fim)).reduce((a, l) => a + num(l.valorBruto), 0);
      const adiantPct = c.bruto > 0 && linhas.length ? Math.min(100, ateFim / c.bruto * 100) : 0;
      const wipTot = linhas.reduce((a, l) => a + l.prevWip, 0);
      const selfPct = wipTot > 0 ? Math.min(100, tL / wipTot * 100) : 0;
      b.appendChild(el('div', { class: 'ep-cards ep-cards2' }, [
        el('div', { class: 'ep-card' }, [el('div', { class: 'ep-card-l', text: 'Adiantamento' }), el('div', { class: 'ep-card-v', 'data-calc': 'adiant', text: linhas.length ? n2(adiantPct) + '%' : '—' })]),
        el('div', { class: 'ep-card' }, [el('div', { class: 'ep-card-l', text: 'Self-funding' }), el('div', { class: 'ep-card-v', 'data-calc': 'selfF', text: linhas.length ? n2(selfPct) + '%' : '—' })])
      ]));
      if (oppNaoGanha) reqs.push({ sec: 5, lb: 'Pré-Projeto: faturamento bloqueado — remova as parcelas', ok: () => d.parcelas.length === 0, w: null });
      else if (linhas.length) reqs.push({ sec: 5, lb: 'Parcelas: soma do Valor Bruto igual ao Honorário Bruto', ok: () => Math.abs(d.parcelas.reduce((a, p) => a + num(p.valorBruto), 0) - calcular(d).bruto) < 0.05, w: null });
      else reqs.push({ sec: 5, lb: 'Gerar as parcelas de faturamento', ok: () => d.parcelas.length > 0, w: null });
    });

    // ===== Resumo do Projeto =====
    const rs = el('div', { class: 'ep-resumo' });
    rs.appendChild(el('div', { class: 'ep-sub-h', text: 'Resumo do Projeto' }));
    const rtab = el('table', { class: 'ep-tbl ep-res' });
    rtab.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: '' })].concat(d.peps.map((p, i) => el('th', { text: p.nomePep || 'PEP ' + (i + 1) }))).concat([el('th', { text: 'Total' })]))]));
    const linhaRes = (lb, fn, tot, k) => el('tr', {}, [el('th', { class: 'ep-res-lb', scope: 'row', text: lb })].concat(c.peps.map((cp, i) => el('td', { class: 'num', 'data-calc': k + i, text: brl(fn(cp)) }))).concat([el('td', { class: 'num tot', 'data-calc': k + 'T', text: brl(tot) })]));
    const despRow = el('tr', {}, [el('th', { class: 'ep-res-lb', scope: 'row', text: '(-) Despesas de Viagens' })].concat(d.peps.map((p, i) => {
      const x = el('input', { type: 'text', class: 'num', value: n2(p.despesasViagem), 'data-desp': String(i) }); if (ro) x.disabled = true;
      x.addEventListener('input', () => { p.despesasViagem = num(x.value); atualizar(); });
      x.addEventListener('blur', redraw);
      return el('td', {}, [x]);
    })).concat([el('td', { class: 'num tot', 'data-calc': 'despT', text: brl(c.desp) })]));
    rtab.appendChild(el('tbody', {}, [
      linhaRes('Honorário Bruto', cp => cp.bruto, c.bruto, 'rb'),
      linhaRes('(-) Imposto', cp => cp.imposto, c.imposto, 'ri'),
      linhaRes('Honorário Líquido', cp => cp.liquido, c.liquido, 'rl'),
      linhaRes('(-) EM Cost - CSSC', cp => cp.custo, c.totCusto, 'rc'),
      despRow,
      linhaRes('(=) Margem de engajamento (EM)', cp => cp.em, c.em, 're')
    ]));
    rs.appendChild(el('div', { class: 'ep-tbl-wrap' }, [rtab]));
    rs.appendChild(el('div', { class: 'ep-cap', 'data-calc': 'impostoInfo', text: textoImposto(c) }));
    sc.appendChild(rs);

    // ===== Botões =====
    const acts = el('div', { class: 'ep-actions' });
    if (!ro) {
      acts.appendChild(el('button', { class: 'ep-btn', 'data-act': 'salvar', text: '💾 Salvar Rascunho', onclick: () => salvar(F, LK, main, false) }));
      acts.appendChild(el('button', { class: 'ep-btn ep-btn-pri', 'data-act': 'enviar', text: '📨 Enviar para aprovação', onclick: () => enviarAprovacao(F, LK, main, reqs) }));
      acts.appendChild(el('button', { class: 'ep-btn ep-btn-del', 'data-act': 'excluir', text: '🗑️ Excluir', onclick: () => excluir(F) }));
    } else {
      acts.appendChild(el('button', { class: 'ep-btn', text: '✏ Editar', onclick: () => { F.readonly = false; redraw(); } }));
      if (F.id) acts.appendChild(el('button', { class: 'ep-btn', text: '📄 PDF', onclick: () => window.open('/api/pricing/' + F.id + '/pdf', '_blank') }));
    }
    acts.appendChild(el('button', { class: 'ep-btn ep-btn-link', text: '← Voltar para a lista', onclick: () => ir('listar') }));
    const salvoLn = el('span', { class: 'ep-sub ep-saved', text: F.savedLine || '' });
    acts.appendChild(salvoLn);
    sc.appendChild(acts);

    // --- marcadores de seção e destaques ---
    // Campos que dependem do cliente só contam depois que o Cliente PwC Brasil é informado.
    const reqAtivo = (r) => !(r.dep && vazio(d.clientePwcBrasil));
    F.reqAtivo = reqAtivo;
    function marcar() {
      for (let i = 0; i < SECOES.length; i++) {
        const falt = reqs.filter(r => r.sec === i && reqAtivo(r) && !r.ok());
        const ico = secHeads[i]; if (!ico) continue;
        ico.textContent = falt.length ? '⚠ ' + falt.length + ' pendente(s)' : '✓';
        ico.className = 'ep-sec-st ' + (falt.length ? 'warn' : 'ok');
      }
      reqs.forEach(r => { if (r.w) r.w.classList.toggle('err', F.validar && reqAtivo(r) && !r.ok()); });
    }
    // Atualização leve (sem redesenhar: preserva o foco durante a digitação).
    function atualizar() {
      const cc = calcular(d);
      const set = (k, v) => { main.querySelectorAll('[data-calc="' + k + '"]').forEach(x => { if (x.tagName === 'INPUT') x.value = v; else x.textContent = v; }); };
      set('duracao', cc.duracao ? cc.duracao + (cc.duracao === 1 ? ' mês' : ' meses') : '');
      set('em', brl(cc.em)); set('emPct', n2(cc.emPct) + '%'); set('taxaLiq', brl(cc.taxaLiq));
      set('bruto6', brl(cc.bruto)); set('totH', String(cc.totH)); set('taxaBruta', brl(cc.taxaBruta));
      cc.peps.forEach((cp, i) => {
        set('pepBruto' + i, brl(cp.bruto)); set('ph' + i, fmtHoras(cp.h)); set('pc' + i, n2(cp.custo)); set('pv' + i, n2(cp.venda));
        set('rb' + i, brl(cp.bruto)); set('ri' + i, brl(cp.imposto)); set('rl' + i, brl(cp.liquido)); set('rc' + i, brl(cp.custo)); set('re' + i, brl(cp.em));
      });
      d.peps.forEach((p, i) => p.rateio.forEach((r, j) => ['pctSocio', 'pctGerente', 'pctSecond'].forEach(k => set('rr' + i + '_' + j + '_' + k, brl(cc.peps[i].bruto * num(r[k]) / 100)))));
      set('impostoInfo', textoImposto(cc));
      set('ovrAditado', num(d.overrunValorOriginal) ? brl(num(d.valorProposta) - num(d.overrunValorOriginal)) : '—');
      set('rbT', brl(cc.bruto)); set('riT', brl(cc.imposto)); set('rlT', brl(cc.liquido)); set('rcT', brl(cc.totCusto)); set('despT', brl(cc.desp)); set('reT', brl(cc.em));
      ['margemAmbition', 'margemAceitavel', 'margemBreakeven'].forEach(k => main.querySelectorAll('[data-calc="sit_' + k + '"]').forEach(x => { const ok = cc.emPct >= num(d[k]); x.textContent = ok ? 'Atingida' : 'Abaixo'; x.className = 'ep-sit ' + (ok ? 'ok' : 'bad'); }));
      main.querySelectorAll('[data-calc="sitLabel"]').forEach(x => { x.textContent = 'Situação (EM ' + n2(cc.emPct) + '%)'; });
      marcar();
    }
    marcar();
    const sc2 = main.querySelector('.ep-form-scroll'); if (sc2) sc2.scrollTop = top;
    restaurarFoco(main, foco);
    F.redraw = redraw;
  }

  // ---------------- integrações do formulário ----------------
  // Estágio da oportunidade no Salesforce (Won + Approved libera o PEP Cobrável definitivo).
  async function checarOpp(F, uid) {
    try { F.oppSt = await API.get('/api/sf/opp-status?uid=' + encodeURIComponent(uid)); } catch (_) { F.oppSt = null; }
    if (F.redraw) F.redraw();
  }

  async function validarChamado(F, v, avisar, redraw) {
    const p = String(v || '').trim();
    if (!p) { F.sealChamado = null; F.protocolo = null; redraw && redraw(); return; }
    try {
      const r = await API.resumoChamado(p);
      if (r.found) { F.protocolo = r.protocolo; F.sealChamado = { ok: true, txt: '✔ Chamado #' + r.protocolo + ' localizado (' + (r.servico || '') + ')' }; }
      else { F.protocolo = null; F.sealChamado = { ok: false, txt: '✗ Chamado não localizado na Central' }; if (avisar) toast('Chamado ' + p + ' não localizado.', 'err'); }
    } catch (_) { F.sealChamado = null; }
    if (redraw) redraw(); else if (F.redraw) F.redraw();
  }

  // Cliente escolhido/digitado (por nome ou BP):
  // - JÁ CADASTRADO no SQLite (tabela clientes): preenche automaticamente os dados cadastrais da Seção 2
  //   (município em MAIÚSCULAS). Nunca toca a Seção 3 (Opportunity ID, código/nome de projeto).
  // - NOVO: campos livres; o cliente é gravado no SQLite ao Salvar Rascunho / Enviar para aprovação.
  async function escolherCliente(F, LK, txt, redraw) {
    const d = F.d;
    const p = parseCliente(txt);
    const soDigitos = /^\d{3,7}$/.test(String(txt || '').trim());
    const bp = p.bp || (soDigitos ? String(txt).trim() : '');
    const cli = (bp && LK.clientes.find(c => String(c.bp) === bp)) || LK.clientes.find(c => c.nome.toLowerCase() === p.nome.toLowerCase()) || null;
    const anterior = F.clienteCarregado;
    F.bannerPep = null;
    if (cli) {
      d.clientePwcBrasil = cli.nome;
      d.bpCliente = cli.bp || bp || '';
      const set = (k, v) => { if (v != null && String(v).trim() !== '') d[k] = v; };
      set('cnpj', cli.cnpj); set('inscricaoMunicipal', cli.inscricao_municipal);
      set('enderecoCliente', cli.endereco); set('cepCliente', cli.cep);
      set('grupoEconomico', cli.grupo_economico); set('numeroGrupoEconomico', cli.numero_grupo_economico);
      set('codigoIndustria', cli.industria_cod); set('descIndustria', cli.industria_desc);
      set('municipioClientePagador', cli.municipio_pagador ? fmtMunicipio(cli.municipio_pagador) : '');
      d.clienteInterTerritory = cli.cliente_network && cli.cliente_network !== cli.nome ? 'Sim' : 'Não';
      set('contatoNome', cli.contato_nome); set('contatoEmail', cli.contato_email);
      set('emailContasPagar', cli.ap_email); set('telContasPagar', cli.ap_telefone); set('nomeContasPagar', cli.ap_nome);
      if (cli.cliente_network && cli.cliente_network !== cli.nome) { d.clienteNetworkMesmo = 'Não'; d.clienteNetwork = cli.cliente_network; }
      F.clienteCarregado = cli.nome;
      F.bannerPep = 'cadastro';
    } else {
      d.clientePwcBrasil = p.nome;
      d.bpCliente = bp;
      // Saiu de um cliente cadastrado para um NOVO: limpa só o que veio do cadastro anterior.
      if (anterior) ['cnpj', 'inscricaoMunicipal', 'enderecoCliente', 'cepCliente', 'grupoEconomico', 'numeroGrupoEconomico', 'codigoIndustria', 'descIndustria', 'municipioClientePagador', 'contatoNome', 'contatoEmail', 'emailContasPagar', 'telContasPagar', 'nomeContasPagar'].forEach(k => { d[k] = ''; });
      F.clienteCarregado = null;
    }
    if (d.clienteNetworkMesmo === 'Sim') d.clienteNetwork = clienteDisplay(d);
    redraw();
  }

  function coletar(F, status) {
    const d = F.d, c = calcular(d);
    const horas = {};
    d.peps.forEach(p => CATS.forEach(([cat]) => { horas[cat] = (horas[cat] || 0) + num(p.horas[cat]); }));
    const out = JSON.parse(JSON.stringify(d));
    out.peps.forEach(p => { delete p.mostrarTodas; });
    Object.assign(out, {
      valorProposta: num(d.valorProposta), clienteNetwork: d.clienteNetworkMesmo === 'Sim' ? clienteDisplay(d) : d.clienteNetwork,
      honorarioBruto: r2(c.bruto), honorarioLiquido: r2(c.liquido), imposto: r2(c.imposto), totalHoras: c.totH,
      taxaMedia: r2(c.taxaBruta), taxaMediaLiquida: r2(c.taxaLiq), margemEngajamento: r2(c.em), margemEngajamentoPct: r2(c.emPct),
      custoHoras: r2(c.totCusto), despesasViagem: r2(c.desp), duracaoTotal: c.duracao ? c.duracao + ' meses' : '',
      horas_json: CATS.map(([cat, rc, rv]) => ({ categoria: cat, horas: horas[cat] || 0, rate_custo: rc, rate_venda: rv, custo_total: r2((horas[cat] || 0) * rc), honorario_linha: r2((horas[cat] || 0) * rv) })),
      parcelas: derivarParcelas(d, c).map(p => ({ ...p, pct: r2(p.pct) })),
      somaPercentual: r2(derivarParcelas(d, c).reduce((a, p) => a + p.pct, 0)),
      // aliases lidos pelo PDF / conclusão
      clientePwc: d.clientePwcBrasil, municipioPagador: d.municipioClientePagador, perfil: d.perfilProjeto, moeda: d.moedaFaturamento,
      pep1_nomePep: d.peps[0] && d.peps[0].nomePep, status: status
    });
    return out;
  }

  async function salvar(F, LK, main, silencioso, status) {
    const st = status || (F.status === 'Aprovada' ? 'Aprovada' : 'Rascunho');
    if (vazio(F.d.clientePwcBrasil) && !silencioso) { toast('Informe ao menos o Cliente PwC Brasil para salvar o rascunho.', 'err'); S.open.add(1); F.redraw(); return null; }
    try {
      const out = await API.savePricing({ id: F.id || undefined, protocolo: F.protocolo || null, status: st, data: coletar(F, st) });
      const novo = !F.id;
      if (out.id) F.id = out.id;
      F.status = st;
      if (novo || !F.row) F.row = await API.getPricing(F.id);
      F.savedLine = (st === 'Rascunho' ? 'Rascunho salvo' : 'Salvo') + ' em ' + new Date().toLocaleString('pt-BR');
      if (!silencioso) toast('Precificação ' + idExibicao(F.row) + ' salva.', 'ok');
      F.redraw();
      return F.id;
    } catch (e) { toast('Erro ao salvar: ' + e.message, 'err'); return null; }
  }

  async function enviarAprovacao(F, LK, main, reqs) {
    F.validar = true;
    const falt = reqs.filter(r => (F.reqAtivo ? F.reqAtivo(r) : true) && !r.ok());
    if (falt.length) {
      falt.forEach(r => S.open.add(r.sec));
      F.redraw();
      const m = UI.makeModal({ title: 'Campos obrigatórios pendentes', width: 520 });
      m.body.appendChild(el('div', { text: 'Preencha os itens abaixo antes de enviar para aprovação:' }));
      m.body.appendChild(el('ul', {}, falt.slice(0, 40).map(r => el('li', { text: SECOES[r.sec] + ' › ' + r.lb }))));
      m.foot.appendChild(el('div'));
      m.foot.appendChild(el('div', { class: 'btn-row' }, [el('button', { class: 'btn btn-classic', html: UI.icoCheck() + 'OK', onclick: () => m.close() })]));
      return;
    }
    const id = await salvar(F, LK, main, true, 'Em revisão');
    if (!id) return;
    try {
      await API.aprovarPricing(id);
      F.status = 'Aprovada';
      // Código do Projeto FY Atual: somente o PEP REAL já aberto para o cliente (nunca gerado aqui).
      try {
        const a = await API.clienteProjetoAtivo(F.d.clientePwcBrasil);
        if (a && a.found && a.codigoPep && !F.d.codProjFyAtual && F.d.pepPosteriorAtivo === 'Sim') F.d.codProjFyAtual = a.codigoPep;
      } catch (_) {}
      await salvar(F, LK, main, true, 'Aprovada');
      F.savedLine = 'Enviada para aprovação e APROVADA em ' + new Date().toLocaleString('pt-BR') + ' (e-mails com PDF enviados).';
      toast('Precificação ' + idExibicao(F.row) + ' aprovada.', 'ok');
      F.redraw();
    } catch (e) { toast('Erro ao enviar para aprovação: ' + e.message, 'err'); F.status = 'Em revisão'; F.redraw(); }
  }

  function excluir(F) {
    UI.confirmModal('Excluir precificação', F.id ? 'Confirma excluir a precificação ' + idExibicao(F.row) + '?' : 'Descartar esta precificação não salva?', async () => {
      try { if (F.id) await API.deletePricing(F.id); toast('Precificação excluída.', 'ok'); } catch (e) { toast(e.message, 'err'); return; }
      ir('listar', null);
    });
  }

  window.Pricing = { render, _calcular: calcular, _hidratar: hidratar };
})();
