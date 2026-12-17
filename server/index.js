import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

import { initDb, getDb, nextSequence, peekSequence, novoProtocolo } from './db.js';
import { initConfig, getConfig, saveConfig } from './config.js';
import { initGmail, isConnected, getAuthUrl, exchangeCode, sendEmail, connectInteractive } from './gmail.js';
import { initConclude, concluirChamado, planoRedistribuicaoDoChamado, gerarEvidenciasRedistribuicao, redistribuirPricing } from './conclude.js';
import { SERVICES, getService, buildTree, distinctSelectors } from './catalog.js';
import * as Teams from './teams.js';
import { LOS_COMBOS } from './los-combos.js';
import { gerarDemanda } from './demands.js';
import { seedKb } from './kb.js';
import { seedBase, normalizarClientes, garantirContatosReais, seedGovernanca } from './seed.js';
import { initBrasoes } from './brasoes.js';
import * as SF from './salesforce.js';
import * as GOV from './governanca.js';
import * as CT from './compliance-teams.js';
import { enviarEmailAbertura, enviarEmailConclusao, resumoChamado, normalizarChamados, metaChamado, pricingDoProtocolo, sincronizarGmailChamado, STATUS_ABERTOS } from './chamado-emails.js';
import * as WipN from './wip-notificacao.js';
import { gerarTermoAditivoPdf } from './pdf/termo-aditivo.js';
import { termoDaPricing } from './termo-aditivo.js';
import { prestadorPara, resolveEscritorio } from './empresas.js';
import { emailDe as emailLideranca } from './lideranca-data.js';
import { ESCRITORIOS_OFICIAIS, EMPRESAS_CONTRATADAS, ENTIDADES, SIGLAS_FILIAIS, entidadeDaEmpresa } from './escritorios-oficiais.js';
import { carregarPeps, calcularKpis, consolidarPorEntidade, gerarXlsxConsultaSap, XLSX_MIME as SAP_XLSX_MIME, statusSapDe, aplicarStatusCascata, ehRaiz, carregarDespesasFaturar, kpisDespesas } from './sap.js';


const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.join(__dirname, '..', 'web');
const nowBR = () => new Date().toLocaleString('pt-BR');

export async function startServer({ userDataPath } = {}) {
  initConfig(userDataPath);
  initDb(userDataPath);
  initGmail(userDataPath);
  initConclude(userDataPath);
  seedKb();
  seedBase();
  try { normalizarClientes(); } catch (e) { console.error('[seed] normalizarClientes', e.message); }
  try { normalizarChamados(); } catch (e) { console.error('[seed] normalizarChamados', e.message); }
  try { garantirContatosReais(); seedGovernanca(); } catch (e) { console.error('[seed] contatos/governanca', e.message); }
  initBrasoes(userDataPath);
  Teams.initTeams(userDataPath);
  SF.initSalesforce();

  const app = express();
  app.use(express.json({ limit: '25mb' }));
  // Sem cache: a janela sempre carrega o CSS/JS da versão instalada.
  app.use(express.static(WEB_DIR, { etag: false, lastModified: false, setHeaders: (res) => res.setHeader('Cache-Control', 'no-store') }));

  const db = getDb();

  // ---------- Catálogo / seletores / árvore ----------
  app.get('/api/services', (req, res) => res.json(SERVICES.map(s => ({
    id: s.id, nome: s.nome, caminhoNome: s.caminhoNome, produto: s.produto,
    processo: s.processo, modulo: s.modulo, modalTitulo: s.modalTitulo, pricing: !!s.pricing
  }))));
  app.get('/api/service/:id', (req, res) => {
    const s = getService(req.params.id);
    if (!s) return res.status(404).json({ error: 'not found' });
    res.json(s);
  });
  app.get('/api/selectors', (req, res) => res.json(distinctSelectors()));
  app.get('/api/tree', (req, res) => {
    const { produto, processo, modulo } = req.query;
    res.json(buildTree({ produto, processo, modulo }));
  });

  // ---------- Lookups (tamborzinho) ----------
  app.get('/api/lookup/:tipo', (req, res) => {
    const tipo = req.params.tipo;
    const q = (req.query.q || '').toLowerCase();
    let rows = [];
    // Colunas expostas na consulta (lookup). Opportunity ID e OPP Line Item são CONFIDENCIAIS:
    // ficam salvos no banco/PDF/formulário, mas NÃO são retornados aqui — o operador consulta no e-mail da demanda.
    const COLS_PEP = "id,codigo,tipo,projeto_pai,cliente,socio,gerente,centro_custo,escritorio,empresa,los,sub_los,situacao,cnpj,bp,grupo_economico,protocolo,criado_em";
    const COLS_CLI = "id,nome,cnpj,grupo_economico,socio,gerente,los,escritorio,bp,cliente_network,numero_grupo_economico,industria_cod,industria_desc,municipio_pagador,contato_nome,contato_email,ap_email,ap_telefone,ap_nome,inscricao_municipal,endereco,cep,independence_status,exige_po,numero_po_padrao,criado_em";
    if (tipo === 'clientes') rows = db.prepare(`SELECT ${COLS_CLI} FROM clientes ORDER BY nome`).all();
    else if (tipo === 'projetos') rows = db.prepare(`SELECT ${COLS_PEP} FROM projetos_peps WHERE situacao!='Encerrado' ORDER BY codigo`).all();
    else if (tipo === 'peps') rows = db.prepare(`SELECT ${COLS_PEP} FROM projetos_peps WHERE tipo LIKE 'pep%' AND situacao!='Encerrado' ORDER BY codigo`).all();
    else if (tipo === 'chamados') rows = db.prepare('SELECT protocolo, servico_nome, titulo, form_data FROM chamados ORDER BY protocolo DESC LIMIT 50').all()
      .map(r => ({ ...r, cliente: safeJson(r.form_data).cliente }));
    else if (tipo === 'socios') {
      // FONTE ÚNICA: apenas os colaboradores oficiais (colaboradores_lideranca) — nunca nomes avulsos
      // de projetos/clientes (que vinham sem LoS/Sub-LoS e poluíam a grade).
      rows = db.prepare(`SELECT codigo, nome, email, escritorio, centro_custo, los, sub_los
        FROM colaboradores_lideranca WHERE cargo='Sócio' ORDER BY nome`).all()
        .map(r => ({ codigo: r.codigo, nome: r.nome, socio: r.nome, valor: r.nome, email: r.email, escritorio: r.escritorio, centro_custo: r.centro_custo, los: r.los, sub_los: subLosDisplay(r.los, r.sub_los, r.escritorio), sub_los_raw: r.sub_los, funcao: '-', area: funcaoDeArea(r.los, r.sub_los) }));
    }
    else if (tipo === 'gerentes') {
      rows = db.prepare(`SELECT codigo, nome, email, escritorio, centro_custo, los, sub_los
        FROM colaboradores_lideranca WHERE cargo='Gerente' ORDER BY nome`).all()
        .map(r => ({ codigo: r.codigo, nome: r.nome, gerente: r.nome, valor: r.nome, email: r.email, escritorio: r.escritorio, centro_custo: r.centro_custo, los: r.los, sub_los: subLosDisplay(r.los, r.sub_los, r.escritorio), sub_los_raw: r.sub_los, funcao: '-', area: funcaoDeArea(r.los, r.sub_los) }));
    }
    else if (tipo === 'centrosCusto') rows = CENTROS_CATALOGO.map(c => ({ nome: c.codigo, valor: c.codigo, descricao: c.desc, __display: c.codigo }));
    else if (tipo === 'escritorios') rows = ESCRITORIOS_OFICIAIS.map(e => ({
      nome: e.escritorio, valor: e.escritorio, __display: e.escritorio,
      escritorio: e.escritorio, prefixo: e.prefixo, sigla: e.sigla,
      cidade: e.cidade, uf: e.uf, cidadeUf: e.cidadeUf,
      empresa: e.empresaRotulo, empresaCodigo: e.empresaCodigo, empresaNome: e.empresaNome
    }));
    else if (tipo === 'empresas') rows = ENTIDADES.map(e => ({
      nome: `${e.codigo} - ${e.nome}`, valor: `${e.codigo} - ${e.nome}`, __display: `${e.codigo} - ${e.nome}`,
      codigo: e.codigo, prefixo: e.prefixo, empresa: `${e.codigo} - ${e.nome}`
    }));
    else if (tipo === 'codigosServico') rows = CODIGOS_SERVICO_CATALOGO.map(c => ({ nome: c, valor: c, __display: c }));
    else if (tipo === 'notasFiscais') rows = listarNotasFiscais();
    else if (tipo === 'losCombo') rows = LOS_COMBOS.map(c => ({ nome: c.los + ' / ' + c.subLos, valor: c.los, los: c.los, subLos: c.subLos, businessUnit: c.bu, __display: c.los }));
    if (q) rows = rows.filter(r => JSON.stringify(r).toLowerCase().includes(q));
    res.json(rows);
  });

  // Estrutura OFICIAL de escritórios por entidade legal — fonte única do dropdown
  // "Escritório Contratado", do filtro cruzado Empresa <-> Escritório e dos tamborzinhos.
  app.get('/api/estrutura-escritorios', (req, res) => {
    res.json({
      entidades: ENTIDADES.map(e => ({ prefixo: e.prefixo, codigo: e.codigo, nome: e.nome, empresa: `${e.codigo} - ${e.nome}` })),
      empresas: EMPRESAS_CONTRATADAS,
      siglas: SIGLAS_FILIAIS,
      escritorios: ESCRITORIOS_OFICIAIS
    });
  });

  // Catálogos fixos para os tamborzinhos especializados.
  const ESCRITORIOS_CATALOGO = [
    { rotulo: 'São Paulo - SP', cidade: 'São Paulo', uf: 'SP' },
    { rotulo: 'Belo Horizonte - MG', cidade: 'Belo Horizonte', uf: 'MG' },
    { rotulo: 'Rio de Janeiro - RJ', cidade: 'Rio de Janeiro', uf: 'RJ' },
    { rotulo: 'Curitiba - PR', cidade: 'Curitiba', uf: 'PR' },
    { rotulo: 'Porto Alegre - RS', cidade: 'Porto Alegre', uf: 'RS' },
    { rotulo: 'Brasília - DF', cidade: 'Brasília', uf: 'DF' },
    { rotulo: 'Campinas - SP', cidade: 'Campinas', uf: 'SP' },
    { rotulo: 'Recife - PE', cidade: 'Recife', uf: 'PE' },
    { rotulo: 'Salvador - BA', cidade: 'Salvador', uf: 'BA' },
    { rotulo: 'Goiânia - GO', cidade: 'Goiânia', uf: 'GO' }
  ];
  const EMPRESAS_CATALOGO = [
    { codigo: '0001', rotulo: '0001 - PricewaterhouseCoopers Auditores Independentes Ltda.' },
    { codigo: '0008', rotulo: '0008 - PricewaterhouseCoopers Serviços Profissionais Ltda.' },
    { codigo: '0012', rotulo: '0012 - PricewaterhouseCoopers Consultoria Empresarial Ltda.' }
  ];
  const CENTROS_CATALOGO = [
    { codigo: 'CC2357', desc: 'Tax Consulting' }, { codigo: 'CC6861', desc: 'Advisory Deals' },
    { codigo: 'CC4102', desc: 'Assurance Audit' }, { codigo: 'CC1090', desc: 'Corporate Finance' },
    { codigo: 'CC2876', desc: 'Transfer Pricing' }, { codigo: 'CC5543', desc: 'Tax TLS' },
    { codigo: 'CC7781', desc: 'IFS Operations' }, { codigo: 'CC3310', desc: 'Risk Assurance' }
  ];
  // Combinações corporativas válidas LoS / Sub-LoS / Business Unit.
  // Combinações LoS / Sub-LoS / Business Unit OFICIAIS da PwC Brasil (para dropdowns e tamborzinho).
  const CODIGOS_SERVICO_CATALOGO = [
    '01.07 - Suporte técnico em informática',
    '17.01 - Assessoria ou consultoria de qualquer natureza',
    '17.14 - Advocacia',
    '17.19 - Contabilidade, auditoria, guarda-livros e congêneres',
    '17.20 - Consultoria e assessoria econômica ou financeira'
  ];
  // Notas fiscais já emitidas (dos chamados 06/07 concluídos + os cancelados em 09).
  function listarNotasFiscais() {
    const linhas = db.prepare("SELECT protocolo, servico_id, conclusao, form_data FROM chamados WHERE conclusao IS NOT NULL ORDER BY protocolo DESC LIMIT 80").all();
    const out = [];
    for (const r of linhas) {
      const c = safeJson(r.conclusao), f = safeJson(r.form_data);
      if (c.numeroNfse) {
        const [numero, serie] = String(c.numeroNfse).split(' - Série ');
        out.push({ nome: c.numeroNfse, valor: numero, numero, serie: (serie || 'E'), cliente: f.cliente || '', pep: f.numeroPep || f.codigoPep || '', valorBruto: f.valorBruto || f.valorDespesa || '', status: 'Emitida', __display: numero });
      }
      if (r.servico_id === 9 && c.canceladaNf) {
        out.push({ nome: c.canceladaNf + ' - Série E', valor: c.canceladaNf, numero: c.canceladaNf, serie: 'E', cliente: f.cliente || '', pep: f.codigoPep || '', valorBruto: f.valorBrutoNf || '', status: 'Cancelada', __display: c.canceladaNf });
      }
    }
    return out;
  }
  function distinctCol(col) {
    return db.prepare(`SELECT DISTINCT ${col} AS valor FROM projetos_peps WHERE ${col} IS NOT NULL`).all();
  }
  function distinctClienteCol(col) {
    return db.prepare(`SELECT DISTINCT ${col} AS valor FROM clientes WHERE ${col} IS NOT NULL`).all().map(x => x.valor);
  }
  function unionNomes(arr) {
    return [...new Set(arr.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b)));
  }

  // Origem fiscal de um Projeto/PEP: empresa + escritório onde foi aberto (para o
  // faturamento herdar e travar a NF na filial correta).
  app.get('/api/projeto-origem/:codigo', (req, res) => {
    const codigo = String(req.params.codigo).trim();
    const base = codigo.split(/-[BI]\./)[0];
    const row = db.prepare("SELECT codigo,tipo,cliente,socio,gerente,escritorio,empresa FROM projetos_peps WHERE codigo=? OR codigo=? OR codigo LIKE ? ORDER BY (tipo='projeto') DESC LIMIT 1")
      .get(codigo, base, base + '-%');
    if (!row) return res.json({ found: false });
    const empresa = row.empresa || ('0' + (base.match(/^(?:PC|PI)\.(\d{3})\./)?.[1] || '008'));
    const esc = resolveEscritorio(row.escritorio) || resolveEscritorio('São Paulo');
    const prest = prestadorPara(empresa, row.escritorio);
    // BP do cliente (derivado de forma estável do nome, para o modal de faturamento).
    let bp = null;
    if (row.cliente) {
      let h = 0; for (let i = 0; i < row.cliente.length; i++) { h = (h << 5) - h + row.cliente.charCodeAt(i); h |= 0; }
      bp = String(Math.abs(h) % 90000 + 10000);   // BP de 5 dígitos
    }
    // E-mail do gerente (da tabela gerentes, se existir).
    let emailGerente = null;
    if (row.gerente) { const g = db.prepare('SELECT email FROM gerentes WHERE nome=?').get(row.gerente); emailGerente = g && g.email; }
    res.json({
      found: true, codigo: row.codigo, cliente: row.cliente, socio: row.socio, gerente: row.gerente, bp,
      emailGerente, nomeProjeto: row.cliente ? ('Projeto ' + String(row.cliente).split(' ')[0]) : null,
      empresa, empresaRotulo: prest.nome,
      escritorio: row.escritorio || esc?.chave, escritorioRotulo: prest.escritorioRotulo,
      prestador: prest
    });
  });

  // Verifica se já existe um Projeto/PEP ATIVO no banco para um dado cliente (por nome).
  // A Pricing Tool usa isto para decidir se pode autopreencher em cascata (só quando JÁ EXISTE
  // projeto aberto) — em projeto NOVO, o formulário fica em branco.
  app.get('/api/cliente-projeto-ativo', (req, res) => {
    const nome = String(req.query.nome || '').trim();
    if (!nome) return res.json({ found: false });
    // Projeto/PEP ativo do cliente (prioriza o PEP principal mais recente).
    const row = db.prepare(`SELECT * FROM projetos_peps WHERE lower(cliente)=lower(?) AND situacao='Ativo'
      ORDER BY (tipo LIKE 'pep%') DESC, (codigo LIKE '%-B.001') DESC, id DESC LIMIT 1`).get(nome);
    if (!row) return res.json({ found: false });
    const cli = db.prepare('SELECT * FROM clientes WHERE lower(nome)=lower(?)').get(nome) || {};
    // BP: prefere o salvo no cliente; senão deriva estável do nome (5 dígitos).
    let bp = cli.bp || row.bp || null;
    if (!bp && row.cliente) { let h = 0; for (let i = 0; i < row.cliente.length; i++) { h = (h << 5) - h + row.cliente.charCodeAt(i); h |= 0; } bp = String(Math.abs(h) % 90000 + 10000); }
    const esc = resolveEscritorio(row.escritorio);
    res.json({
      found: true,
      codigoPep: row.codigo,
      nomeProjeto: row.nome_projeto || null,
      pricingToolId: row.pricing_tool_id || null,
      cliente: row.cliente,
      cnpj: cli.cnpj || row.cnpj || null,
      clienteNetwork: cli.cliente_network || null,
      grupoEconomico: cli.grupo_economico || row.grupo_economico || null,
      numeroGrupoEconomico: cli.numero_grupo_economico || null,
      industriaCod: cli.industria_cod || null,
      industriaDesc: cli.industria_desc || null,
      municipioPagador: cli.municipio_pagador || null,
      contatoNome: cli.contato_nome || null,
      contatoEmail: cli.contato_email || null,
      apNome: cli.ap_nome || null,
      apEmail: cli.ap_email || null,
      apTelefone: cli.ap_telefone || null,
      socio: row.socio || cli.socio || null,
      gerente: row.gerente || cli.gerente || null,
      socioEmail: row.socio ? emailLideranca(row.socio) : null,
      gerenteEmail: row.gerente ? emailLideranca(row.gerente) : null,
      empresa: row.empresa || null,
      escritorio: row.escritorio || null,
      escritorioRotulo: esc ? esc.chave : (row.escritorio || null),
      los: row.los || cli.los || null,
      centroCusto: row.centro_custo || null,
      opportunityId: row.opportunity_id || null,
      oppLineItem: row.opp_line_item || null,
      bp
    });
  });

  // ---------- Chamados ----------
  app.get('/api/next-protocolo', (req, res) => res.json({ protocolo: novoProtocolo() }));

  // Abertura de chamado (usada pela rota e pelos fluxos internos, ex.: Aditivo 05 gerado pelo Teams).
  async function criarChamadoInterno(b = {}) {
    const servico = getService(b.servicoId);
    if (!servico) throw Object.assign(new Error('Serviço inválido'), { status: 400 });
    if (servico.id === 10) { const e = GOV.validarCce(b.formData || {}); if (e.length) throw Object.assign(new Error(e.join(' ')), { status: 400 }); }
    const protocolo = novoProtocolo();
    const criado = new Date();
    const venc = new Date(criado.getTime() + 10 * 60 * 1000); // +10 min
    db.prepare(`INSERT INTO chamados
      (protocolo,servico_id,servico_nome,produto,processo,modulo,caminho,natureza,severidade,versao_origem,
       titulo,descricao,form_data,status,criado_em,vencimento_em,gmail_thread_id,gmail_subject,solicitante_email,solicitante_nome)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      protocolo, servico.id, servico.nome, servico.produto, servico.processo, servico.modulo,
      servico.caminhoNome, b.natureza || 'Solicitação', b.severidade || 'Média', b.versaoOrigem || '',
      b.titulo || servico.caminhoNome, b.descricao || '', JSON.stringify(b.formData || {}),
      'Aberto', criado.toISOString(), venc.toISOString(),
      b.gmailThreadId || null, b.gmailSubject || null, b.solicitanteEmail || null, b.solicitanteNome || null);
    db.prepare(`INSERT INTO timeline (protocolo,ts,tipo,descricao) VALUES (?,?,?,?)`)
      .run(protocolo, nowBR(), 'criacao', `Chamado aberto: ${servico.nome}`);
    // Anexos informados na abertura (metadados: nome/origem). Usa a tabela anexos existente.
    if (Array.isArray(b.anexos)) {
      const insA = db.prepare(`INSERT INTO anexos (protocolo,nome,mime,origem,caminho_rel,criado_em) VALUES (?,?,?,?,?,?)`);
      b.anexos.forEach(a => {
        if (a && a.nome) insA.run(protocolo, a.nome, a.mime || 'application/octet-stream', a.origem || 'upload', null, nowBR());
      });
    }
    // Solicitante = Gerente (ou Sócio) do formulário na base oficial, quando a abertura não informou.
    if (!b.solicitanteNome) {
      const fd = b.formData || {};
      const l = [fd.gerente, fd.gerenteResponsavel, fd.socio].filter(Boolean).map(n => db.prepare('SELECT nome, email FROM colaboradores_lideranca WHERE nome=?').get(n)).find(Boolean);
      if (l) db.prepare('UPDATE chamados SET solicitante_nome=?, solicitante_email=COALESCE(NULLIF(solicitante_email, \'\'), ?) WHERE protocolo=?').run(l.nome, l.email, protocolo);
    }
    Teams.publicarChamado(protocolo, 'criado');
    // E-mail 1 — confirmação de abertura (Gmail; sem conexão vira .eml). Falha no envio não impede a abertura.
    let email = null;
    try { email = await enviarEmailAbertura(protocolo); } catch (e) { email = { erro: e.message }; console.error('[email abertura]', e.message); }
    return { protocolo, vencimento_em: venc.toISOString(), email };
  }
  CT.initComplianceTeams({ criarChamado: criarChamadoInterno, dataDir: userDataPath || path.join(process.cwd(), 'data') });
  app.post('/api/chamados/:protocolo/teams-notificar', (req, res) => { try { res.json(CT.notificar(req.params.protocolo, req.body || {})); } catch (e) { res.status(e.status || 500).json({ error: e.message }); } });
  app.get('/api/chamados/:protocolo/teams', (req, res) => res.json(CT.registros(req.params.protocolo)));
  app.post('/api/compliance-teams/:id/responder', async (req, res) => { try { res.json(await CT.responder(req.params.id, req.body || {})); } catch (e) { res.status(e.status || 500).json({ error: e.message }); } });
  app.post('/api/chamados', async (req, res) => {
    try { res.json(await criarChamadoInterno(req.body || {})); } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  });

  app.get('/api/chamados', (req, res) => {
    const rows = db.prepare('SELECT * FROM chamados ORDER BY protocolo DESC').all();
    res.json(rows.map(r => ({ ...r, form_data: safeJson(r.form_data), conclusao: safeJson(r.conclusao), meta: metaChamado(r) })));
  });
  app.get('/api/chamados/:protocolo', (req, res) => {
    const r = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(req.params.protocolo);
    if (!r) return res.status(404).json({ error: 'not found' });
    const timeline = db.prepare('SELECT * FROM timeline WHERE protocolo=? ORDER BY id').all(r.protocolo);
    const anexos = db.prepare('SELECT * FROM anexos WHERE protocolo=? ORDER BY id').all(r.protocolo);
    const emails = db.prepare('SELECT * FROM emails WHERE protocolo=? ORDER BY id').all(r.protocolo);
    let resumo = null; try { resumo = resumoChamado(r); } catch (e) { console.error('[resumo]', e.message); }
    res.json({ ...r, form_data: safeJson(r.form_data), conclusao: safeJson(r.conclusao), timeline, anexos, emails, resumo, meta: metaChamado(r), pricing: pricingDoProtocolo(r.protocolo), operador: getConfig().operador });
  });

  // Validação do protocolo (Pricing Tool)
  app.get('/api/chamados/:protocolo/resumo', (req, res) => {
    const p = String(req.params.protocolo).trim();
    const r = db.prepare('SELECT protocolo,servico_nome,form_data FROM chamados WHERE protocolo=?').get(p);
    if (!r) return res.json({ found: false });
    const f = safeJson(r.form_data);
    res.json({ found: true, protocolo: r.protocolo, cliente: f.cliente || '', servico: r.servico_nome });
  });

  // ---------- Conclusão ----------
  app.post('/api/chamados/:protocolo/concluir', async (req, res) => {
    try {
      const b = req.body || {};
      const out = await concluirChamado(req.params.protocolo, b);
      Teams.publicarChamado(req.params.protocolo, 'concluido');
      // E-mail 2 — conclusão com o PDF oficial do serviço anexado.
      try { out.email = await enviarEmailConclusao(req.params.protocolo, { para: b.emailPara, cc: b.emailCc, parecer: b.parecer, dataDir: userDataPath || path.join(process.cwd(), 'data') }); }
      catch (e) { out.email = { erro: e.message }; console.error('[email conclusão]', e.message); }
      res.json(out);
    } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  });

  // Cancelamento do protocolo (motivo obrigatório) — só chamados Aberto / Em Andamento.
  app.post('/api/chamados/:protocolo/cancelar', (req, res) => {
    const ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(req.params.protocolo);
    if (!ch) return res.status(404).json({ error: 'Chamado não encontrado' });
    if (!STATUS_ABERTOS.includes(ch.status)) return res.status(400).json({ error: 'Só é possível cancelar chamados Aberto ou Em Andamento.' });
    const motivo = String((req.body || {}).motivo || '').trim().slice(0, 1000);
    if (motivo.length < 5) return res.status(400).json({ error: 'Informe o motivo do cancelamento.' });
    db.prepare("UPDATE chamados SET status='Cancelado', conclusao=? WHERE protocolo=?").run(JSON.stringify({ cancelamento: motivo, canceladoEm: nowBR() }), ch.protocolo);
    db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao) VALUES (?,?,?,?)').run(ch.protocolo, nowBR(), 'cancelamento', 'Chamado cancelado: ' + motivo);
    res.json({ ok: true, status: 'Cancelado' });
  });
  // Atualizar: sincroniza respostas novas do Gmail nas threads do protocolo.
  app.post('/api/chamados/:protocolo/sync-gmail', async (req, res) => {
    try { res.json(await sincronizarGmailChamado(req.params.protocolo)); } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Painel de compliance do chamado (alertas/bloqueios exibidos no modal de conclusão).
  app.get('/api/chamados/:protocolo/compliance', (req, res) => {
    const ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(req.params.protocolo);
    if (!ch) return res.status(404).json({ error: 'Chamado não encontrado' });
    try {
      const out = GOV.complianceChamado(ch);
      out.teams = CT.registros(ch.protocolo);
      const f = safeJson(ch.form_data);
      out.assuntoPadrao = `[BS Finanças • ${ch.protocolo}] ${ch.servico_nome} | ${f.cliente || '—'} | PEP: ${f.numeroPep || f.codigoPep || f.elementoCustoPep || '(gerado na conclusão)'}`;
      res.json(out);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  // Confirmações do checklist (ex.: Parcela / Evento de faturamento) gravadas no formulário do chamado.
  app.post('/api/chamados/:protocolo/checklist', (req, res) => {
    const b = req.body || {};
    const ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(req.params.protocolo);
    if (!ch) return res.status(404).json({ error: 'Chamado não encontrado' });
    if (!['confirmacaoParcela'].includes(b.campo)) return res.status(400).json({ error: 'Campo do checklist inválido.' });
    if (!STATUS_ABERTOS.includes(ch.status)) return res.status(400).json({ error: 'Chamado já ' + String(ch.status).toLowerCase() + '.' });
    const f = safeJson(ch.form_data);
    const v = String(b.valor || '').trim().slice(0, 300);
    if (v) f[b.campo] = v; else delete f[b.campo];
    db.prepare('UPDATE chamados SET form_data=? WHERE protocolo=?').run(JSON.stringify(f), ch.protocolo);
    db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao) VALUES (?,?,?,?)').run(ch.protocolo, nowBR(), 'checklist', v ? 'Checklist: parcela/evento confirmado — ' + v : 'Checklist: confirmação de parcela removida');
    res.json({ ...GOV.complianceChamado(db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(ch.protocolo)), teams: CT.registros(ch.protocolo) });
  });
  // Anexo do chamado enviado pelo analista (ex.: e-mail de aprovação de Risk & Independence).
  app.post('/api/chamados/:protocolo/anexos', (req, res) => {
    const b = req.body || {};
    const ch = db.prepare('SELECT protocolo FROM chamados WHERE protocolo=?').get(req.params.protocolo);
    if (!ch) return res.status(404).json({ error: 'Chamado não encontrado' });
    if (!b.nome || !b.base64) return res.status(400).json({ error: 'Arquivo não informado.' });
    if (!/\.(pdf|docx?|msg|eml)$/i.test(b.nome)) return res.status(400).json({ error: 'Formato não aceito. Use .pdf, .docx, .msg ou .eml.' });
    const buf = Buffer.from(String(b.base64), 'base64');
    if (!buf.length || buf.length > 20 * 1024 * 1024) return res.status(400).json({ error: 'Arquivo vazio ou acima de 20 MB.' });
    const origem = ['ri', 'overrun', 'proposta', 'aprovacao'].includes(b.origem) ? b.origem : 'upload';
    const limpo = path.basename(String(b.nome)).replace(/[^\w.\- ()À-ú&]+/g, '_').slice(0, 120);
    const rel = ['pdfs', `${ch.protocolo}_${origem}_${Date.now()}_${limpo}`].join('/');
    fs.writeFileSync(path.join(userDataPath || path.join(process.cwd(), 'data'), rel), buf);
    db.prepare('INSERT INTO anexos (protocolo,nome,mime,origem,caminho_rel,criado_em) VALUES (?,?,?,?,?,?)').run(ch.protocolo, limpo, mimePorExtensao(limpo), origem, rel, nowBR());
    db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao) VALUES (?,?,?,?)').run(ch.protocolo, nowBR(), 'anexo', (GOV.ORIGENS_ANEXO[origem] ? GOV.ORIGENS_ANEXO[origem] + ' anexado(a): ' : 'Anexo incluído: ') + limpo);
    res.json({ ok: true, nome: limpo, caminho_rel: rel, origem });
  });

  // Envia por e-mail (Gmail) os documentos GERADOS do chamado (ex.: Confirmacao_Cadastro_PEP_*.pdf).
  // Body: { para: 'a@x, b@y', cc?, assunto?, mensagem?, anexos?: [caminho_rel] } — sem 'anexos' = todos os gerados.
  app.post('/api/chamados/:protocolo/enviar-pdf', async (req, res) => {
    try {
      const b = req.body || {};
      const ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(req.params.protocolo);
      if (!ch) return res.status(404).json({ error: 'Chamado não encontrado' });
      const lista = (v) => String(v || '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
      const para = lista(b.para), cc = lista(b.cc);
      const re = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
      if (!para.length) return res.status(400).json({ error: 'Informe ao menos um destinatário.' });
      const inval = para.concat(cc).filter(x => !re.test(x));
      if (inval.length) return res.status(400).json({ error: 'E-mail inválido: ' + inval.join(', ') });
      // Só anexos GERADOS deste chamado (nunca um caminho arbitrário vindo do cliente).
      let gerados = db.prepare("SELECT nome, mime, caminho_rel FROM anexos WHERE protocolo=? AND origem='gerado' AND caminho_rel IS NOT NULL ORDER BY id").all(ch.protocolo);
      if (Array.isArray(b.anexos) && b.anexos.length) gerados = gerados.filter(a => b.anexos.includes(a.caminho_rel));
      const base = userDataPath || path.join(process.cwd(), 'data');
      const attachments = gerados.filter(a => fs.existsSync(path.join(base, a.caminho_rel)))
        .map(a => ({ filename: a.nome, content: fs.readFileSync(path.join(base, a.caminho_rel)), mime: a.mime || mimePorExtensao(a.nome) }));
      const conc = safeJson(ch.conclusao);
      const pep = conc.codigoPepGerado || conc.codigoPep || '';
      const op = getConfig().operador;
      let assunto = String(b.assunto || '').trim();
      let corpo = String(b.mensagem || '').trim();
      if (b.padrao) {
        // Retorno padronizado do PMO: assunto rastreável + corpo estruturado + anexos oficiais.
        const pad = GOV.emailConclusaoPadrao(ch, base);
        assunto = assunto && !/\(gerado na conclusão\)/.test(assunto) ? assunto : pad.assunto;
        if (pad.pricing) {
          const { gerarPricingPdf } = await import('./pdf/pricing.js');
          attachments.push({ filename: `Pricing_Tool_Aprovada_${pad.pricing.id}.pdf`, content: await gerarPricingPdf(safeJson(pad.pricing.data), { status: 'APROVADA', protocolo: pad.pricing.protocolo, id: pad.pricing.id, criadoEm: pad.pricing.criado_em }), mime: 'application/pdf' });
        }
        pad.extras.forEach(a => { if (!attachments.some(x => x.filename === a.filename)) attachments.push(a); });
        corpo = ['Olá,', '', `Informamos a conclusão do chamado #${ch.protocolo} (${ch.servico_nome}).`, '', ...pad.linhas,
          `Anexos Oficiais: ${attachments.length ? attachments.map(a => a.filename).join(', ') : 'nenhum documento gerado neste serviço'}`,
          ...(corpo ? ['', 'Parecer: ' + corpo] : []), '', 'Atenciosamente,', op.nome, 'BS Finanças — Central de Solicitações 0800 PMO'].join('\n');
      } else if (!attachments.length) return res.status(400).json({ error: 'O chamado não tem documentos gerados para enviar.' });
      assunto = assunto || `[BS Finanças • ${ch.protocolo}] ${ch.servico_nome}${pep ? ' | PEP: ' + pep : ''}`;
      corpo = corpo || `Olá,\n\nSegue em anexo o documento de conclusão do chamado #${ch.protocolo} (${ch.servico_nome})${pep ? ', PEP ' + pep : ''}.\n\nAtenciosamente,\n${op.nome}\nBS Finanças — Central de Solicitações 0800 PMO`;
      const sent = await sendEmail({ to: para.join(', '), cc: cc.join(', '), subject: assunto, bodyText: corpo, threadId: ch.gmail_thread_id || undefined, attachments });
      db.prepare('INSERT INTO emails (protocolo,direcao,de,para,cc,assunto,corpo,gmail_message_id,gmail_thread_id,anexos,ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(ch.protocolo, 'enviado', op.email, para.join(', '), cc.join(', '), assunto, corpo, sent.gmail_message_id, sent.gmail_thread_id, JSON.stringify(attachments.map(a => a.filename)), nowBR());
      const desc = `${b.padrao ? 'Retorno padronizado' : 'PDF'} enviado por e-mail para ${para.join(', ')}${sent.mode === 'gmail' ? '' : ' (Gmail desconectado: salvo como .eml)'} — ${attachments.map(a => a.filename).join(', ')}`;
      db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao,meta) VALUES (?,?,?,?,?)')
        .run(ch.protocolo, nowBR(), 'email_enviado', desc, JSON.stringify({ mode: sent.mode, gmail_message_id: sent.gmail_message_id, file: sent.file || null }));
      res.json({ ok: true, mode: sent.mode, para, assunto, anexos: attachments.map(a => a.filename), file: sent.file || null });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Registrar novo Trâmite (grava um evento na timeline do chamado).
  app.post('/api/chamados/:protocolo/tramite', (req, res) => {
    const p = req.params.protocolo;
    const b = req.body || {};
    const ch = db.prepare('SELECT protocolo FROM chamados WHERE protocolo=?').get(p);
    if (!ch) return res.status(404).json({ error: 'Chamado não encontrado' });
    const tipo = b.tipo === 'duvida' ? 'tramite_duvida' : 'tramite';
    const txt = String(b.texto || '').trim() || '(trâmite sem descrição)';
    db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao) VALUES (?,?,?,?)').run(p, nowBR(), tipo, txt);
    db.prepare("UPDATE chamados SET status='Em Andamento' WHERE protocolo=? AND status='Aberto'").run(p);
    Teams.publicarChamado(p, 'tramitado', { tramite: txt });
    res.json({ ok: true });
  });

  // ---------- Dashboards cadastrais (CAD-FIN-CADASTRODEPEPS / CAD-FIN-CADASTRODECLIENTES) ----------
  // Lidos 100% do banco: projetos_peps (inclui os PEPs criados ao concluir chamados) e clientes.
  app.get('/api/dashboards/peps', (req, res) => {
    const rows = db.prepare('SELECT * FROM projetos_peps ORDER BY codigo').all();
    const raiz = {};
    rows.forEach(r => { if (r.tipo === 'projeto') raiz[r.codigo] = r; });
    const ent = Object.fromEntries(ENTIDADES.map(e => [e.codigo, e.nome]));
    const statusSap = (r) => r.status_sap || (r.situacao === 'Encerrado' ? 'ENCE' : 'LIB');
    res.json(rows.map(r => {
      const base = String(r.codigo).split(/-[BI]\./)[0];
      const pai = raiz[r.projeto_pai] || raiz[base] || r;
      return {
        projeto: base, elementoPep: r.codigo, statusPep: statusSap(r), situacao: r.situacao,
        tipoPep: r.tipo === 'projeto' ? 'Projeto' : 'PEP', subTipo: ({ pep_principal: 'Principal', pep_apoio: 'Apoio', pep_espelho: 'Espelho' })[r.tipo] || '-',
        tipoReconhecimento: /^PI/.test(r.codigo) ? 'PI - Projeto Interno' : 'PC - Projeto Cobrável',
        empresa: r.empresa ? r.empresa + ' - ' + (ent[r.empresa] || '') : '',
        projectOwner: pai.socio || '', projectManager: pai.gerente || '', socioPep: r.socio || '', diretorPep: '', gerentePep: r.gerente || '',
        opportunityId: r.opportunity_id || '', clCcProj: r.centro_custo || '', los: [r.los, r.sub_los].filter(Boolean).join(' / '),
        work: r.escritorio || '', produto: '', nPtool: r.pricing_tool_id || '', cliente: r.cliente || '', bp: r.bp || '',
        nomeProjeto: r.nome_projeto || '', valorBruto: r.valor_bruto, dataAbertura: r.vigencia_inicio || r.criado_em, dataFimPrevista: r.vigencia_fim || '',
        protocolo: r.protocolo || ''
      };
    }));
  });

  app.get('/api/dashboards/clientes', (req, res) => {
    const clientes = db.prepare('SELECT * FROM clientes ORDER BY nome').all();
    const peps = db.prepare('SELECT * FROM projetos_peps ORDER BY codigo').all();
    // Sem invenção de dados: NIF / PRID / DUNS / Party ID / Governo não existem na base local
    // e ficam vazios (o front exibe "--"), nunca gerados por hash.
    res.json(clientes.map(c => {
      const meus = peps.filter(p => p.cliente === c.nome);
      const ativo = meus.some(p => p.situacao === 'Ativo');
      return {
        nome: c.nome, cnpj: c.cnpj || '', cnpjNum: String(c.cnpj || '').replace(/\D/g, ''), bp: c.bp || '',
        nif: '', tipoBp: c.cnpj ? 'CLIENTE NACIONAL' : '',
        situacaoBp: meus.length ? (ativo ? 'ATIVO' : 'INATIVO') : '',
        prid: '', duns: '', partyId: '',
        codigoGrupo: String(c.numero_grupo_economico || '').replace(/\D/g, ''), grupo: c.grupo_economico || '',
        governo: '', clienteNetwork: c.cliente_network || '', industria: [c.industria_cod, c.industria_desc].filter(Boolean).join(' • '),
        municipio: c.municipio_pagador || '', socio: c.socio || '', gerente: c.gerente || '', los: c.los || '', escritorio: c.escritorio || '',
        endereco: c.endereco || '', cep: c.cep || '', inscricaoMunicipal: c.inscricao_municipal || '', apNome: c.ap_nome || '',
        id: c.id, independence: c.independence_status || 'Unrestricted', exigePo: !!c.exige_po, numeroPoPadrao: c.numero_po_padrao || '',
        contato: c.contato_nome || '', contatoEmail: c.contato_email || '', apEmail: c.ap_email || '', apTelefone: c.ap_telefone || '',
        produtos: meus.map(p => ({ codigo: p.codigo, tipo: p.tipo, nome: p.nome_projeto || '', los: [p.los, p.sub_los].filter(Boolean).join(' / '),
          empresa: p.empresa || '', escritorio: p.escritorio || '', status: p.status_sap || p.situacao, valor: p.valor_bruto, opportunityId: p.opportunity_id || '',
          inicio: p.vigencia_inicio || '', fim: p.vigencia_fim || '', socio: p.socio || '', gerente: p.gerente || '' }))
      };
    }));
  });

  // ---------- Pricing Tool ----------
  app.post('/api/pricing', (req, res) => {
    const b = req.body || {};
    const now = nowBR();
    // Ação do OPERADOR: ao salvar a Pricing Tool, o cliente NOVO digitado passa a existir no banco
    // (tabela clientes) — é o único momento em que um prospect de abertura é persistido.
    try { persistirClienteDaPricing(b.data || {}); SF.sincronizarContas(); } catch (_) { /* não bloqueia o save */ }
    if (b.id) {
      db.prepare('UPDATE pricing SET protocolo=?,status=?,data=?,atualizado_em=? WHERE id=?')
        .run(b.protocolo || null, b.status || 'Rascunho', JSON.stringify(b.data || {}), now, b.id);
      return res.json({ id: b.id });
    }
    const info = db.prepare('INSERT INTO pricing (protocolo,status,data,criado_em,atualizado_em) VALUES (?,?,?,?,?)')
      .run(b.protocolo || null, b.status || 'Rascunho', JSON.stringify(b.data || {}), now, now);
    res.json({ id: info.lastInsertRowid });
  });

  // Insere/completa o cliente da Pricing Tool na tabela `clientes` (somente com o que o operador digitou).
  function persistirClienteDaPricing(d) {
    const nome = String(d.clientePwcBrasil || d.cliente || '').trim();
    if (!nome) return;
    const ex = db.prepare('SELECT id FROM clientes WHERE nome=?').get(nome);
    const bp = (d.bpCliente && String(d.bpCliente).replace(/\D/g, '').slice(-5)) || null;
    const campos = {
      cnpj: d.cnpj || null, grupo_economico: d.grupoEconomico || null,
      socio: d.socioProjeto || null, gerente: d.gerenteProjeto || null,
      los: d.los || null, escritorio: d.escritorioContratado || null, bp,
      cliente_network: d.clienteNetwork || nome, numero_grupo_economico: d.numeroGrupoEconomico || null,
      industria_cod: d.codigoIndustria || null, industria_desc: d.descIndustria || null,
      municipio_pagador: d.municipioClientePagador ? String(d.municipioClientePagador).trim() : null,
      contato_nome: d.contatoNome || null, contato_email: d.contatoEmail || null,
      ap_email: d.emailContasPagar || null, ap_telefone: d.telContasPagar || null, ap_nome: d.nomeContasPagar || null,
      inscricao_municipal: d.inscricaoMunicipal || null, endereco: d.enderecoCliente ? String(d.enderecoCliente).trim().toUpperCase() : null, cep: d.cepCliente || null
    };
    if (!ex) {
      db.prepare(`INSERT INTO clientes (nome,cnpj,grupo_economico,socio,gerente,los,escritorio,bp,cliente_network,numero_grupo_economico,industria_cod,industria_desc,municipio_pagador,contato_nome,contato_email,ap_email,ap_telefone,ap_nome,inscricao_municipal,endereco,cep,independence_status,exige_po,criado_em)
        VALUES (@nome,@cnpj,@grupo_economico,@socio,@gerente,@los,@escritorio,@bp,@cliente_network,@numero_grupo_economico,@industria_cod,@industria_desc,@municipio_pagador,@contato_nome,@contato_email,@ap_email,@ap_telefone,@ap_nome,@inscricao_municipal,@endereco,@cep,'Unrestricted',0,@criado_em)`)
        .run({ nome, ...campos, criado_em: nowBR() });
    } else {
      const sets = []; const vals = {};
      for (const [k, v] of Object.entries(campos)) { if (v != null && v !== '') { sets.push(`${k}=@${k}`); vals[k] = v; } }
      if (sets.length) db.prepare(`UPDATE clientes SET ${sets.join(',')} WHERE id=@id`).run({ ...vals, id: ex.id });
    }
  }
  app.get('/api/pricing/:id', (req, res) => {
    const r = db.prepare('SELECT * FROM pricing WHERE id=?').get(req.params.id);
    if (!r) return res.status(404).json({ error: 'not found' });
    res.json({ ...r, data: safeJson(r.data) });
  });
  // Lista de Pricing Tools salvas (para a sub-visão "Minhas Pricing Tools").
  app.get('/api/pricing', (req, res) => {
    const rows = db.prepare('SELECT id,protocolo,status,data,criado_em,atualizado_em FROM pricing ORDER BY id DESC').all();
    res.json(rows.map(r => {
      const d = safeJson(r.data);
      return {
        id: r.id, protocolo: r.protocolo, status: r.status,
        cliente: d.clientePwcBrasil || d.cliente || '', bp: d.bpCliente || '',
        nomeProjeto: d.nomeProjetoPrincipal || '', escritorio: d.escritorioContratado || '', subLos: d.subLos || '',
        socio: d.socioProjeto || '', gerente: d.gerenteProjeto || '', criador: d.criador || '',
        projetoPep: d.codigoProjetoPrincipal || d.nomeProjetoPrincipal || d.pep || '',
        valorBruto: d.valorProposta || d.honorarioBruto || '',
        atualizado_em: r.atualizado_em, criado_em: r.criado_em
      };
    }));
  });
  // Excluir uma Pricing Tool.
  app.delete('/api/pricing/:id', (req, res) => {
    db.prepare('DELETE FROM pricing WHERE id=?').run(req.params.id);
    res.json({ ok: true });
  });
  // PDF de visualização de uma Pricing Tool salva.
  app.get('/api/pricing/:id/pdf', async (req, res) => {
    try {
      const r = db.prepare('SELECT * FROM pricing WHERE id=?').get(req.params.id);
      if (!r) return res.status(404).end();
      const { gerarPricingPdf } = await import('./pdf/pricing.js');
      const pdf = await gerarPricingPdf(safeJson(r.data), { status: (r.status || 'RASCUNHO').toUpperCase(), protocolo: r.protocolo, id: r.id, criadoEm: r.criado_em });
      res.type('application/pdf').send(pdf);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Enviar para aprovação (gera PDF revisão -> e-mail real -> resposta aprovação -> status Aprovada)
  app.post('/api/pricing/:id/aprovar', async (req, res) => {
    try {
      const r = db.prepare('SELECT * FROM pricing WHERE id=?').get(req.params.id);
      if (!r) return res.status(404).json({ error: 'not found' });
      const dOv = safeJson(r.data);
      const pendGov = GOV.validarPricing(dOv);
      if (pendGov.length) return res.status(400).json({ error: pendGov.join(' ') });
      if (/^(Aditivo Contratual|Aceite Formal Cliente)$/.test(dOv.overrun || '') && !(Array.isArray(dOv.overrunAnexos) && dOv.overrunAnexos.length))
        return res.status(400).json({ error: 'Overrun por ' + dOv.overrun + ': anexe o comprovante (Aditivo Contratual / Aceite Formal do Cliente) antes de enviar para aprovação.' });
      db.prepare('UPDATE pricing SET status=? WHERE id=?').run('Em revisão', r.id);
      // (PDF de revisão/aprovação e envio real são montados no handler de pricing-pdf + email)
      const { gerarPricingPdf } = await import('./pdf/pricing.js');
      const data = safeJson(r.data);
      const pdfRev = await gerarPricingPdf(data, { status: 'EM REVISÃO', protocolo: r.protocolo, id: r.id, criadoEm: r.criado_em });
      const sendRev = await sendEmail({
        to: getConfig().operador.email,
        subject: `Pricing Tool para aprovação - Chamado ${r.protocolo || ''}`,
        bodyText: `Segue a Pricing Tool preenchida para revisão e aprovação do chamado ${r.protocolo || ''}.`,
        attachments: [{ filename: `Pricing_Tool_Revisao_${r.protocolo || r.id}.pdf`, content: pdfRev, mime: 'application/pdf' }]
      });
      // resposta de aprovação na mesma thread
      const pdfApr = await gerarPricingPdf(data, { status: 'APROVADA', protocolo: r.protocolo, id: r.id, criadoEm: r.criado_em });
      // Overrun aprovado: Termo de Aditivo Contratual gerado automaticamente (anexado à Pricing e ao e-mail).
      const anexosApr = [];
      if (/^(Aditivo Contratual|Aceite Formal Cliente)$/.test(data.overrun || '')) {
        let termo = (data.overrunAnexos || []).find(a => a.gerado);
        if (!termo) {
          const pdfT = await gerarTermoAditivoPdf(termoDaPricing(data, { id: r.id, protocolo: r.protocolo }));
          termo = { ...salvarAnexoPricing(`Termo_Aditivo_ADT-${new Date().getFullYear()}-${String(r.id).padStart(4, '0')}.pdf`, 'application/pdf', pdfT), gerado: true };
          data.overrunAnexos = (data.overrunAnexos || []).concat([termo]);
          db.prepare('UPDATE pricing SET data=? WHERE id=?').run(JSON.stringify(data), r.id);
        }
        const full = path.join(BASE_DADOS, termo.caminho_rel);
        if (fs.existsSync(full)) anexosApr.push({ filename: termo.nome, content: fs.readFileSync(full), mime: 'application/pdf' });
      }
      const sendApr = await sendEmail({
        to: getConfig().operador.email,
        threadId: sendRev.gmail_thread_id,
        inReplyTo: sendRev.gmail_message_id,
        subject: `Re: Pricing Tool para aprovação - Chamado ${r.protocolo || ''}`,
        bodyText: `De acordo, Pricing Tool aprovada para abertura do projeto/PEP.`,
        attachments: [{ filename: `Pricing_Tool_Aprovada_${r.protocolo || r.id}.pdf`, content: pdfApr, mime: 'application/pdf' }].concat(anexosApr)
      });
      db.prepare('UPDATE pricing SET status=? WHERE id=?').run('Aprovada', r.id);
      Teams.publicarPricingAprovada({ ...r, status: 'Aprovada' });
      if (r.protocolo) {
        db.prepare('INSERT INTO emails (protocolo,direcao,para,assunto,corpo,gmail_message_id,gmail_thread_id,ts) VALUES (?,?,?,?,?,?,?,?)')
          .run(r.protocolo, 'enviado', getConfig().operador.email, `Pricing Tool para aprovação`, 'Submissão da Pricing Tool', sendRev.gmail_message_id, sendRev.gmail_thread_id, nowBR());
      }
      res.json({ status: 'Aprovada', mode: sendRev.mode });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Redistribuição de Horas aplicada DIRETO na Pricing Tool: atualiza o horas_json com as horas
  // "Para" por categoria (mesmo em Pricing Aprovada) e gera os 2 comprovantes (.xlsx + PDF).
  // Body: { horasPara: {categoria: horas, ...}, motivo?, protocolo? }
  app.post('/api/pricing/:id/redistribuir', async (req, res) => {
    try {
      const b = req.body || {};
      const out = await redistribuirPricing(req.params.id, { horasPara: b.horasPara || {}, motivo: b.motivo, protocolo: b.protocolo });
      res.json(out);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ---------- Consulta SAP Executiva (PEPs) ----------
  // Portfólio completo de PEPs com dados agregados (join clientes + pricing) e métricas (burn/saldo).
  app.get('/api/sap/peps', (req, res) => {
    try {
      const linhas = carregarPeps();
      res.json({ linhas, kpis: calcularKpis(linhas), entidades: consolidarPorEntidade(linhas) });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  // Só os KPIs (cards do dashboard).
  app.get('/api/sap/kpis', (req, res) => {
    try { res.json(calcularKpis()); } catch (e) { res.status(500).json({ error: e.message }); }
  });
  // Despesas a Faturar (SDC-BSFFT007_SAP): agrega despesas/ND/WO/transferido/a faturar + aging por PEP.
  app.get('/api/sap/despesas-faturar', (req, res) => {
    try { const n = WipN.ultimasNotificacoes('despesas'); const linhas = carregarDespesasFaturar().map(x => ({ ...x, notificacao: n[x.codigo] || null })); res.json({ linhas, kpis: kpisDespesas(linhas) }); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });
  // Exporta a planilha executiva de 3 abas (Dashboard, Consulta 20 colunas, Matriz Governança).
  app.get('/api/sap/export.xlsx', async (req, res) => {
    try {
      const buf = await gerarXlsxConsultaSap();
      res.setHeader('Content-Disposition', 'attachment; filename="Consulta_SAP_Executiva_PEPs_PMO.xlsx"');
      res.type(SAP_XLSX_MIME).send(buf);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  // Altera o Status SAP / Situação PMO de um PEP. Encerrado some dos tamborzinhos de operação ativa.
  app.patch('/api/peps/:codigo/status', (req, res) => {
    try {
      const b = req.body || {};
      const codigo = String(req.params.codigo).trim();
      // Mapeia Status SAP -> situação PMO interna (só ENCE encerra).
      const sap = b.statusSap || statusSapDe(b.situacao);
      let situacao = b.situacao;
      if (!situacao) {
        if (/^ENCE/i.test(sap)) situacao = 'Encerrado';
        else if (/^BLQ|REL/i.test(sap)) situacao = 'Bloqueado';
        else if (/^ENTE/i.test(sap)) situacao = 'Substituido';
        else situacao = 'Ativo';
      }
      const info = db.prepare("UPDATE projetos_peps SET situacao=?, status_sap=?, encerrado_em=CASE WHEN ?='Encerrado' THEN ? ELSE encerrado_em END WHERE codigo=?")
        .run(situacao, sap, situacao, nowBR(), codigo);
      if (!info.changes) return res.status(404).json({ error: 'PEP não encontrado' });
      // CASCATA: se a linha alterada é o Projeto Raiz / PEP Principal, aplica o mesmo status a
      // TODOS os elementos filhos (-B.001, -B.002, -I.001...) da mesma raiz.
      let cascata = [codigo];
      if (ehRaiz(codigo)) cascata = aplicarStatusCascata(db, codigo, situacao, sap);
      res.json({ ok: true, codigo, situacao, statusSap: sap, cascata, emCascata: cascata.length > 1 });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  // Registra apontamento REAL de horas (ou simula consumo de 50/92/100% das horas orçadas) num PEP.
  // Body: { horasRealizadas?: number, simularPct?: 50|92|100 }
  app.patch('/api/peps/:codigo/apontamento', (req, res) => {
    try {
      const b = req.body || {};
      const codigo = String(req.params.codigo).trim();
      const linha = carregarPeps().find(x => x.codigo === codigo);
      if (!linha) return res.status(404).json({ error: 'PEP não encontrado' });
      let horas;
      if (b.simularPct != null) horas = Math.round((Number(linha.horasOrcadas) || 0) * (Number(b.simularPct) || 0) / 100);
      else if (b.horasRealizadas != null) horas = Math.max(0, Math.round(Number(b.horasRealizadas) || 0));
      else return res.status(400).json({ error: 'Informe horasRealizadas ou simularPct.' });
      const lim = db.prepare('SELECT pre_projeto, horas_limite FROM projetos_peps WHERE codigo=?').get(codigo);
      if (lim && lim.pre_projeto && lim.horas_limite != null && horas > lim.horas_limite) return res.status(400).json({ error: `PEP em Pré-Projeto: teto de ${lim.horas_limite} horas (apontamento de ${horas}h recusado).` });
      db.prepare('UPDATE projetos_peps SET horas_realizadas=? WHERE codigo=?').run(horas, codigo);
      const atualizado = carregarPeps().find(x => x.codigo === codigo);
      res.json({ ok: true, codigo, horasRealiz: atualizado.horasRealiz, horasOrcadas: atualizado.horasOrcadas, pctBurn: atualizado.pctBurn, alerta: atualizado.alerta });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ---------- Gmail OAuth ----------
  app.get('/api/gmail/status', (req, res) => {
    const c = getConfig();
    res.json({ connected: isConnected(), email: c.gmail.connectedEmail, hasCreds: !!(c.gmail.clientId && c.gmail.clientSecret) });
  });
  app.post('/api/gmail/creds', (req, res) => {
    const { clientId, clientSecret } = req.body || {};
    const patch = { gmail: {} };
    if (clientId !== undefined) patch.gmail.clientId = clientId;
    if (clientSecret !== undefined) patch.gmail.clientSecret = clientSecret;
    saveConfig(patch);
    res.json({ ok: true });
  });
  app.get('/api/gmail/auth-url', (req, res) => {
    try { res.json({ url: getAuthUrl() }); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/gmail/exchange', async (req, res) => {
    try { res.json(await exchangeCode((req.body || {}).code)); } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // Conexão AUTOMÁTICA: inicia o loopback, devolve a authUrl imediatamente (para o
  // frontend abrir o navegador) e mantém a resposta aberta até o usuário autorizar.
  app.post('/api/gmail/connect', async (req, res) => {
    try {
      const { authUrl, done } = connectInteractive();
      // Envia a URL por um header para o cliente abrir já; o corpo chega quando autorizar.
      res.setHeader('X-Auth-Url', authUrl);
      res.setHeader('Content-Type', 'application/json');
      res.flushHeaders();
      const result = await done;
      res.end(JSON.stringify({ ok: true, email: result.email }));
    } catch (e) {
      if (!res.headersSent) res.status(400).json({ error: e.message });
      else res.end(JSON.stringify({ ok: false, error: e.message }));
    }
  });
  // Variante que só devolve a URL (para o frontend abrir o navegador antes do long-poll).
  app.post('/api/gmail/connect-url', (req, res) => {
    try {
      const { authUrl, done } = connectInteractive();
      // Guarda a promise para o /wait consumir. Anexa um catch "noop" para evitar
      // unhandledRejection caso o /wait ainda não esteja aguardando no momento do erro.
      pendingConnect = done;
      pendingConnect.catch(() => {});
      res.json({ url: authUrl });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  let pendingConnect = null;
  app.post('/api/gmail/connect-wait', async (req, res) => {
    if (!pendingConnect) return res.status(400).json({ error: 'Nenhuma conexão em andamento.' });
    try { const r = await pendingConnect; pendingConnect = null; res.json({ ok: true, email: r.email }); }
    catch (e) { pendingConnect = null; res.status(400).json({ error: e.message }); }
  });

  // Sorteio equilibrado de serviço ao clicar "Receber Demanda":
  // 60% ABERTURA/CRIAÇÃO (01,02,03,04,13) — gera cliente/PEP novos; 40% CICLO (05..12,14) sobre PEP real,
  // respeitando o ciclo de vida (só sorteia o que faz sentido para o estado atual do banco).
  function sortearServico() {
    const aberturas = [1, 2, 3, 4, 13];
    let ciclo = [5, 6, 7, 10];                 // sempre válidos sobre um PEP ativo
    const temAtivo = db.prepare("SELECT 1 FROM projetos_peps WHERE situacao='Ativo' LIMIT 1").get();
    const temEncerrado = db.prepare("SELECT 1 FROM projetos_peps WHERE situacao='Encerrado' LIMIT 1").get();
    // 08 (Write Off) e 11 (Encerramento) só se existir PEP já FATURADO (05/06/07 concluído).
    const temFaturado = db.prepare("SELECT 1 FROM chamados WHERE status IN ('Concluído','Concluido','Cancelado') AND servico_id IN (5,6,7) LIMIT 1").get();
    if (temFaturado) ciclo.push(8, 11);
    if (temEncerrado) ciclo.push(12);          // 12 (Reabertura) só se houver PEP Encerrado
    if (!temAtivo) ciclo = [];                 // sem PEP ativo, não há processo de ciclo
    const usarAbertura = (Math.random() < 0.6) || ciclo.length === 0;
    const lista = usarAbertura ? aberturas : ciclo;
    return lista[Math.floor(Math.random() * lista.length)];
  }

  // ---------- Receber Demanda no Gmail ----------
  // Gera a demanda (e-mail do Gerente/Sócio) e a entrega na caixa do analista (Gmail ou .eml),
  // registrando em emails + demandas_recebidas. Usado por "Receber Demanda" e pela resposta ao alerta de WIP.
  async function receberDemanda(servicoId, opts = {}) {
    const demanda = await gerarDemanda(servicoId, opts);
    const sent = await sendEmail({
      to: getConfig().operador.email,
      subject: demanda.subject,
      bodyText: demanda.body,
      bodyHtml: demanda.bodyHtml,     // visual corporativo HTML (fallback text/plain automático)
      attachments: demanda.attachments
    });
    // Remetente = responsável REAL da demanda (gerente/sócio da própria demanda), nunca um nome aleatório.
    const remetenteDemanda = (demanda.ctx && (demanda.ctx.gerente || demanda.ctx.socio)) || demanda.actors.gerente;
    db.prepare('INSERT INTO emails (direcao,de,para,assunto,corpo,gmail_message_id,gmail_thread_id,anexos,ts) VALUES (?,?,?,?,?,?,?,?,?)')
      .run('recebido', remetenteDemanda, getConfig().operador.email, demanda.subject, demanda.body,
        sent.gmail_message_id, sent.gmail_thread_id, JSON.stringify(demanda.attachments.map(a => a.filename)), nowBR());

    // PERSISTE a demanda completa (fonte da verdade por sócio/gerente) para consultas internas.
    const c = demanda.ctx || {};
    const emailDe = (nome) => emailLideranca(nome);   // e-mail EXATO da base única de liderança
    // Vínculo numérico ao Projeto/PEP real (quando a demanda é de um serviço pós-abertura).
    let projetoPepId = null;
    if (c.pep) {
      const row = db.prepare('SELECT id FROM projetos_peps WHERE codigo=?').get(c.pep);
      projetoPepId = row ? row.id : null;
    }
    db.prepare(`INSERT INTO demandas_recebidas
      (servico_id,titulo,cliente_nome,cliente_bp,cliente_cnpj,contato_nome,contato_email,contato_telefone,financeiro_email,
       socio_nome,socio_email,gerente_nome,gerente_email,empresa,escritorio,los,sub_los,projeto_numero,pep_codigo,valor_bruto,opportunity_id,opp_line_item,projeto_pep_id,gmail_thread_id,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      servicoId, demanda.subject, c.cliente || null, c.bpCliente || null, c.cnpj || null,
      c.contatoNome || null, c.contatoEmail || null, c.contatoTelefoneNF || c.apTelefone || null, c.apEmail || null,
      c.socio || null, emailDe(c.socio), c.gerente || null, emailDe(c.gerente),
      c.empresaEmissora || null, c.escritorio || null, c.los || null, c.subLos || null,
      c.projeto || null, c.pep || null, Number(c.wip ? c.valorBrutoNf : (c.valorProposta || c.valorBrutoNf)) || null, c.opportunityId || null,
      c.oppLineItem || null, projetoPepId, sent.gmail_thread_id || null, nowBR());

    return { demanda, sent };
  }
  WipN.initWipNotificacao(async (servicoId, opts) => { const r = await receberDemanda(servicoId, opts); return { subject: r.demanda.subject, mode: r.sent.mode }; });

  app.post('/api/demanda', async (req, res) => {
    try {
      let servicoId = Number((req.body || {}).servicoId);
      if (!servicoId || servicoId === 0) servicoId = sortearServico();  // 60% abertura/criação, 40% ciclo
      const { demanda, sent } = await receberDemanda(servicoId);
      res.json({ mode: sent.mode, subject: demanda.subject, anexos: demanda.attachments.map(a => a.filename), servico: demanda.servico.nome, threadId: sent.gmail_thread_id, file: sent.file });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ---------- Redistribuição de Horas (serviço 05) ----------
  // Plano De/Para do chamado (para o botão "Importar Horas de Chamado" na Pricing Tool).
  app.get('/api/chamados/:protocolo/redistribuicao', (req, res) => {
    try {
      const plano = planoRedistribuicaoDoChamado(req.params.protocolo);
      if (!plano) return res.status(404).json({ error: 'Chamado não encontrado' });
      res.json(plano);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Gera as evidências (.xlsx + Pricing PDF) sob demanda, DENTRO do app, e registra na auditoria.
  // Body opcional: { atualizarPricing: boolean }
  app.post('/api/chamados/:protocolo/gerar-evidencias', async (req, res) => {
    try {
      const b = req.body || {};
      const out = await gerarEvidenciasRedistribuicao(req.params.protocolo, { atualizarPricing: b.atualizarPricing !== false });
      res.json(out);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ---------- Resposta manual do operador ----------
  app.post('/api/chamados/:protocolo/responder', async (req, res) => {
    try {
      const b = req.body || {};
      const ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(req.params.protocolo);
      if (!ch) return res.status(404).json({ error: 'not found' });
      // VALIDAÇÃO (05 Redistribuição de Horas): exige que a planilha .xlsx (3 abas) e o PDF da
      // Pricing Tool atualizada já tenham sido GERADOS pelo app antes de enviar a resposta.
      if (ch.servico_id === 5 && /redistribui/i.test(String(ch.form_data || ''))) {
        const ger = db.prepare("SELECT nome FROM anexos WHERE protocolo=? AND origem='gerado'").all(ch.protocolo).map(r => r.nome);
        const temXlsx = ger.some(n => /\.xlsx$/i.test(n));
        const temPdf = ger.some(n => /Pricing_Tool_Atualizada.*\.pdf$/i.test(n));
        if (!temXlsx || !temPdf) {
          return res.status(400).json({ error: 'Gere as evidências da Redistribuição (planilha .xlsx e PDF da Pricing Tool atualizada) antes de enviar a resposta. Use os botões "Gerar Planilha de Redistribuição (.xlsx)" e "Gerar Pricing Tool Atualizada (.pdf)" no chamado.' });
        }
      }
      // anexa arquivos já gerados selecionados (PDF, XLSX, etc. — mime derivado da extensão)
      const anexos = [];
      for (const rel of (b.anexosSelecionados || [])) {
        const full = path.join(userDataPath || path.join(process.cwd(), 'data'), rel);
        if (fs.existsSync(full)) anexos.push({ filename: path.basename(rel).replace(ch.protocolo + '_', ''), content: fs.readFileSync(full), mime: mimePorExtensao(rel) });
      }
      const sent = await sendEmail({
        to: b.para || ch.solicitante_email || getConfig().operador.email,
        cc: b.cc || '',
        subject: b.assunto || `Re: ${ch.gmail_subject || ch.servico_nome}`,
        bodyText: b.corpo || '',
        threadId: ch.gmail_thread_id || undefined,
        attachments: anexos
      });
      db.prepare('INSERT INTO emails (protocolo,direcao,de,para,cc,assunto,corpo,gmail_message_id,gmail_thread_id,anexos,ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(ch.protocolo, 'enviado', getConfig().operador.email, b.para || ch.solicitante_email || getConfig().operador.email, b.cc || '', b.assunto || `Re: ${ch.gmail_subject || ch.servico_nome}`, b.corpo, sent.gmail_message_id, sent.gmail_thread_id, JSON.stringify(anexos.map(a => a.filename)), nowBR());
      db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao,meta) VALUES (?,?,?,?,?)')
        .run(ch.protocolo, nowBR(), 'email_enviado', `Resposta enviada ao solicitante (${b.para || ch.solicitante_email || getConfig().operador.email})${sent.mode === 'gmail' ? '' : ' — Gmail desconectado: salvo como .eml'}`, JSON.stringify({ gmail_message_id: sent.gmail_message_id, mode: sent.mode }));
      db.prepare("UPDATE chamados SET status='Em Andamento' WHERE protocolo=? AND status='Aberto'").run(ch.protocolo);
      if (!ch.gmail_thread_id && sent.gmail_thread_id) db.prepare('UPDATE chamados SET gmail_thread_id=? WHERE protocolo=?').run(sent.gmail_thread_id, ch.protocolo);
      res.json({ mode: sent.mode, gmail_message_id: sent.gmail_message_id });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ---------- Novo Microsoft Teams (persistência SQLite: teams_channels / teams_chats / teams_messages) ----------
  const tw = (fn) => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  };
  const chatId = (req) => { const id = Number(req.params.id); if (!Number.isInteger(id) || id <= 0) throw Object.assign(new Error('id inválido'), { status: 400 }); return id; };
  app.get('/api/teams/presenca', tw(() => Teams.getPresenca()));
  app.post('/api/teams/presenca', tw((req) => Teams.setPresenca((req.body || {}).status)));
  app.get('/api/teams/contatos', tw((req) => Teams.contatos(req.query.q)));
  app.get('/api/teams/chats', tw(() => Teams.listarChats()));
  app.post('/api/teams/chats', tw((req) => Teams.abrirChatCom((req.body || {}).nome)));
  app.get('/api/teams/canais', tw(() => Teams.listarCanais()));
  app.get('/api/teams/chats/:id', tw((req) => { const c = Teams.getChat(chatId(req)); if (!c) throw Object.assign(new Error('Chat não encontrado'), { status: 404 }); return c; }));
  app.get('/api/teams/chats/:id/mensagens', tw((req) => Teams.mensagens(chatId(req), req.query.marcar !== '0')));
  app.post('/api/teams/chats/:id/mensagens', tw((req) => Teams.enviarMensagem(chatId(req), req.body || {})));
  app.post('/api/teams/chats/:id/fixar', tw((req) => Teams.fixarChat(chatId(req), !!(req.body || {}).fixado)));
  app.post('/api/teams/chats/:id/lido', tw((req) => { Teams.marcarLido(chatId(req)); return { ok: true }; }));
  app.get('/api/teams/chats/:id/arquivos', tw((req) => Teams.arquivosDoChat(chatId(req))));
  app.post('/api/teams/chats/:id/email', tw((req) => Teams.enviarResumoEmail(chatId(req), req.body || {})));
  app.get('/api/teams/arquivos', tw(() => Teams.todosArquivos()));
  app.get('/api/teams/busca', tw((req) => Teams.buscar(req.query.q)));
  app.get('/api/teams/chamados', tw((req) => Teams.chamadosParaVincular(req.query.q)));
  app.get('/api/teams/atividade', tw(() => Teams.atividade()));
  app.get('/api/teams/calendario', tw(() => Teams.calendario()));

  // ---------- Salesforce (Approvals) — ambiente de CONSULTA independente da Pricing Tool ----------
  const sfw = (fn) => (req, res) => { try { const r = fn(req); if (r == null) return res.status(404).json({ error: 'not found' }); res.json(r); } catch (e) { res.status(e.status || 500).json({ error: e.message }); } };
  app.get('/api/sf/opcoes', sfw(() => ({ ...SF.opcoes(), operador: { nome: getConfig().operador.nome, email: getConfig().operador.email } })));
  app.get('/api/sf/opportunities', sfw((req) => SF.listarOpps(req.query.q)));
  app.get('/api/sf/opportunities/:id', sfw((req) => SF.getOpp(Number(req.params.id))));
  app.post('/api/sf/opportunities', sfw((req) => SF.salvarOpp(req.body || {})));
  app.post('/api/sf/opportunities/:id/owner', sfw((req) => SF.mudarOwner(Number(req.params.id), String((req.body || {}).owner || ''))));
  app.post('/api/sf/opportunities/:id/approve', sfw((req) => SF.aprovarAcceptance(Number(req.params.id))));
  app.get('/api/sf/search', sfw((req) => SF.buscaGlobal(req.query.q, Number(req.query.limit) || 6)));
  app.get('/api/sf/prefs', sfw(() => SF.listarPrefs()));
  app.post('/api/sf/prefs', sfw((req) => SF.salvarPref(req.body || {})));
  app.get('/api/sf/tasks', sfw(() => SF.minhasTarefas()));
  app.get('/api/sf/key-accounts', sfw(() => SF.contasChave()));
  app.get('/api/sf/opp-status', sfw((req) => GOV.oppStatus(req.query.uid)));
  // Governança: WIP & Aging + cadastro de independência/PO do cliente
  app.get('/api/governanca/wip', sfw(() => { const n = WipN.ultimasNotificacoes(); return GOV.carregarWip().map(w => ({ ...w, notificacao: n[w.codigo] || null })); }));
  app.get('/api/governanca/wip/:codigo/texto', sfw((req) => { const w = GOV.carregarWip().find(x => x.codigo === String(req.params.codigo)); if (!w) return null; const pri = String(w.gerente || '').split(' ')[0]; const sec = w.socio && w.socio !== w.gerente ? ' e ' + String(w.socio).split(' ')[0] : ''; const t = WipN.textoDiagnostico(w); return { texto: `Olá ${pri}${sec}, ${t.charAt(0).toLowerCase() + t.slice(1)} Podem me enviar a solicitação formal por e-mail para eu abrir o chamado?` }; }));
  app.get('/api/sap/despesas-faturar/:codigo/texto', sfw((req) => { const x = carregarDespesasFaturar().find(d => d.codigo === String(req.params.codigo)); return x ? { texto: WipN.textoPedidoDespesa(x) } : null; }));
  app.post('/api/sap/despesas-faturar/:codigo/notificar', sfw((req) => WipN.notificarDespesa(String(req.params.codigo), req.body || {})));
  app.post('/api/governanca/wip/:codigo/notificar', sfw((req) => WipN.notificar(String(req.params.codigo), req.body || {})));
  app.get('/api/sf/users/:nome', sfw((req) => SF.getUsuario(String(req.params.nome))));
  app.post('/api/clientes/:id/governanca', sfw((req) => GOV.salvarGovernanca(Number(req.params.id), req.body || {})));
  app.get('/api/sf/accounts', sfw((req) => SF.listarContas(req.query.q)));
  app.get('/api/sf/accounts/:id', sfw((req) => SF.getConta(Number(req.params.id))));

  // ---------- Pricing Tool: anexos comprobatórios de Overrun + Termo de Aditivo ----------
  const BASE_DADOS = userDataPath || path.join(process.cwd(), 'data');
  const salvarAnexoPricing = (nome, mime, buf) => {
    const dir = path.join(BASE_DADOS, 'pricing-anexos'); fs.mkdirSync(dir, { recursive: true });
    const limpo = path.basename(String(nome || 'arquivo')).replace(/[^\w.\- ()À-ú&]+/g, '_').slice(0, 120) || 'arquivo';
    const rel = ['pricing-anexos', `${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${limpo}`].join('/');
    fs.writeFileSync(path.join(BASE_DADOS, rel), buf);
    return { nome: limpo, mime: mime || mimePorExtensao(limpo), tamanho: buf.length, caminho_rel: rel, enviado_em: nowBR() };
  };
  app.post('/api/pricing/anexos', (req, res) => {
    const b = req.body || {};
    if (!b.nome || !b.base64) return res.status(400).json({ error: 'Arquivo não informado.' });
    if (!/\.(pdf|docx?|msg|eml)$/i.test(b.nome)) return res.status(400).json({ error: 'Formato não aceito. Use .pdf, .docx, .msg ou .eml.' });
    const buf = Buffer.from(String(b.base64), 'base64');
    if (!buf.length || buf.length > 20 * 1024 * 1024) return res.status(400).json({ error: 'Arquivo vazio ou acima de 20 MB.' });
    res.json(salvarAnexoPricing(b.nome, b.mime, buf));
  });
  app.post('/api/pricing/termo-aditivo', async (req, res) => {
    try {
      const b = req.body || {};
      const t = termoDaPricing(b.data || {}, { id: b.id, protocolo: b.protocolo });
      const pdf = await gerarTermoAditivoPdf(t);
      const nome = `Termo_Aditivo_${String(t.numero).replace(/[^\w-]/g, '')}.pdf`;
      res.json({ ...salvarAnexoPricing(nome, 'application/pdf', pdf), gerado: true });
    } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  });

  // ---------- Base de Conhecimento ----------
  app.get('/api/kb', (req, res) => {
    const q = (req.query.q || '').toLowerCase();
    let rows = db.prepare('SELECT id,slug,titulo,palavras_chave,ordem FROM kb_artigos ORDER BY ordem').all();
    if (q) rows = rows.filter(r => (r.titulo + ' ' + r.palavras_chave).toLowerCase().includes(q));
    res.json(rows);
  });
  app.get('/api/kb/:slug', (req, res) => {
    const r = db.prepare('SELECT * FROM kb_artigos WHERE slug=?').get(req.params.slug);
    if (!r) return res.status(404).json({ error: 'not found' });
    res.json(r);
  });

  // ---------- Download de anexos (PDF, XLSX, ...) ----------
  app.get('/api/pdf/*', (req, res) => {
    const rel = req.params[0];
    const full = path.join(userDataPath || path.join(process.cwd(), 'data'), rel);
    if (!fs.existsSync(full)) return res.status(404).end();
    res.type(mimePorExtensao(rel)).send(fs.readFileSync(full));
  });

  const server = http.createServer(app);
  const fixedPort = process.env.PMO_PORT ? Number(process.env.PMO_PORT) : 0;
  await new Promise(resolve => server.listen(fixedPort, '127.0.0.1', resolve));
  const port = server.address().port;
  return { port, close: () => server.close() };
}

function safeJson(s) { try { return JSON.parse(s || '{}'); } catch { return {}; } }

// SubLos no FORMATO REAL do portal (coluna "SubLos" dos tamborzinhos Busca_socio/Busca_gerente).
// Ex.: "001 SPO ASR-Auditoria Audit", "001 SPO ASR-DAT-Dig Assur & Transparency".
// Estrutura: <código 3 díg> <sigla escritório 3 letras> <LoS curta>-<descrição> <sufixo>.
function subLosDisplay(los, subLos, escritorio) {
  const sl = String(subLos || '').toUpperCase();
  const l = String(los || '').toUpperCase();
  // Sigla de 3 letras do escritório (ex.: "PWCSC SP" -> "SPO" por SP; fallback "SPO").
  const uf = (String(escritorio || '').trim().split(/\s+/).pop() || 'SP').toUpperCase();
  const siglaUf = { SP: 'SPO', RJ: 'RJO', MG: 'BHZ', PR: 'CWB', RS: 'POA', DF: 'BSB', PE: 'REC', BA: 'SSA', GO: 'GYN', SC: 'FLN' };
  const spo = siglaUf[uf] || 'SPO';
  // Mapa LoS curta + descrição + sufixo conforme o portal real.
  const MAP = [
    [/DAT/, 'ASR-DAT-Dig', 'Assur & Transparency'],
    [/CMAAS/, 'ASR-CMAAS', 'Cap Mkts Acctg Adv'],
    [/RISK/, 'ASR-Risk', 'Risk Assurance'],
    [/AUDIT/, 'ASR-Auditoria', 'Audit'],
    [/TLS|LEGAL/, 'TAX-TLS', 'Tax & Legal'],
    [/TRS/, 'TAX-TRS', 'Tax Rep & Strategy'],
    [/M&A/, 'TAX-M&A', 'Tax M&A'],
    [/TRANSFER|INTERNAT/, 'TAX-ITS', 'Intl Tax & TP'],
    [/TAX/, 'TAX-Taxes', 'Tax Compliance'],
    [/DEALS/, 'ADV-Deals', 'Deals'],
    [/FORENSIC/, 'ADV-Forensics', 'Forensics'],
    [/STRATEGY/, 'ADV-Strategy&', 'Strategy&'],
    [/TECHNOLOGY|CYBER/, 'ADV-Tech', 'Technology'],
    [/CONSULT/, 'ADV-Consulting', 'Consulting'],
    [/FINANCE|PMO/, 'IFS-Finance', 'Finance / PMO'],
    [/HUMAN/, 'IFS-HC', 'Human Capital'],
    [/IT|OPERATION/, 'IFS-IT', 'IT / Operations'],
    [/OGC|R&Q|QUALITY/, 'IFS-OGC', 'Risk & Quality']
  ];
  let corpo = null;
  for (const [re, pref, suf] of MAP) { if (re.test(sl)) { corpo = pref + ' ' + suf; break; } }
  if (!corpo) {
    // fallback pela LoS
    const byLos = { ASSURANCE: 'ASR-Auditoria Audit', TAX: 'TAX-Taxes Tax Compliance', ADVISORY: 'ADV-Consulting Consulting', IFS: 'IFS-Finance Finance / PMO' };
    corpo = byLos[l] || (sl || '-');
  }
  return `001 ${spo} ${corpo}`;
}

// Função/área real de um colaborador. No portal real a coluna "Function" vem quase sempre
// como "-" (a especialidade já está codificada na SubLos). Mantida para usos internos.
function funcaoDeArea(los, subLos) {
  const sl = String(subLos || '').toUpperCase();
  if (/DEALS/.test(sl)) return 'Deals';
  if (/AUDIT/.test(sl)) return 'Assurance';
  if (/RISK/.test(sl)) return 'Risk Assurance';
  if (/CONSULT/.test(sl)) return 'Consulting';
  if (/TAX|TLS|LEGAL|TRS/.test(sl)) return 'Tax';
  const l = String(los || '').toUpperCase();
  if (l === 'ASSURANCE') return 'Assurance';
  if (l === 'TAX') return 'Tax';
  if (l === 'ADVISORY') return 'Advisory';
  if (l === 'IFS') return 'IFS';
  return '-';
}

// Mime por extensão do arquivo (para anexos gerados: PDF, XLSX, ...).
function mimePorExtensao(nome) {
  const ext = String(nome || '').toLowerCase().split('.').pop();
  if (ext === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (ext === 'xls') return 'application/vnd.ms-excel';
  if (ext === 'csv') return 'text/csv';
  if (ext === 'pdf') return 'application/pdf';
  return 'application/octet-stream';
}

// Permite rodar standalone (npm run server) para desenvolvimento web sem Electron.
if (process.argv[1] && process.argv[1].endsWith('index.js')) {
  startServer({ userDataPath: path.join(process.cwd(), 'data') }).then(s => {
    console.log(`PMO server em http://127.0.0.1:${s.port}`);
  });
}
