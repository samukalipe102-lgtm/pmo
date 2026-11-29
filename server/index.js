import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

import { initDb, getDb, nextSequence, peekSequence } from './db.js';
import { initConfig, getConfig, saveConfig } from './config.js';
import { initGmail, isConnected, getAuthUrl, exchangeCode, sendEmail, connectInteractive } from './gmail.js';
import { initConclude, concluirChamado } from './conclude.js';
import { SERVICES, getService, buildTree, distinctSelectors } from './catalog.js';
import { gerarDemanda } from './demands.js';
import { seedKb } from './kb.js';
import { seedBase } from './seed.js';
import { prestadorPara, resolveEscritorio } from './empresas.js';
import { SOCIOS as SOCIOS_SEED, GERENTES as GERENTES_SEED, CENTROS_CUSTO as CENTROS_SEED } from './seed-data.js';
import { responderChat, mensagemEspontanea } from './chat.js';
import { testarGemini } from './gemini.js';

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

  const app = express();
  app.use(express.json({ limit: '25mb' }));
  app.use(express.static(WEB_DIR));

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
    const COLS_CLI = "id,nome,cnpj,grupo_economico,socio,gerente,los,escritorio,criado_em";
    if (tipo === 'clientes') rows = db.prepare(`SELECT ${COLS_CLI} FROM clientes ORDER BY nome`).all();
    else if (tipo === 'projetos') rows = db.prepare(`SELECT ${COLS_PEP} FROM projetos_peps WHERE situacao!='Encerrado' ORDER BY codigo`).all();
    else if (tipo === 'peps') rows = db.prepare(`SELECT ${COLS_PEP} FROM projetos_peps WHERE tipo LIKE 'pep%' ORDER BY codigo`).all();
    else if (tipo === 'chamados') rows = db.prepare('SELECT protocolo, servico_nome, titulo, form_data FROM chamados ORDER BY protocolo DESC LIMIT 50').all()
      .map(r => ({ ...r, cliente: safeJson(r.form_data).cliente }));
    else if (tipo === 'socios') {
      const tbl = db.prepare('SELECT nome,email,escritorio FROM socios ORDER BY nome').all();
      const extra = unionNomes([...distinctCol('socio').map(x => x.valor), ...distinctClienteCol('socio')]).filter(n => !tbl.some(t => t.nome === n));
      rows = [...tbl, ...extra.map(n => ({ nome: n }))].map(r => ({ nome: r.nome, socio: r.nome, valor: r.nome, email: r.email || null, escritorio: r.escritorio || null }));
    }
    else if (tipo === 'gerentes') {
      const tbl = db.prepare('SELECT nome,email,escritorio FROM gerentes ORDER BY nome').all();
      const extra = unionNomes([...distinctCol('gerente').map(x => x.valor), ...distinctClienteCol('gerente')]).filter(n => !tbl.some(t => t.nome === n));
      rows = [...tbl, ...extra.map(n => ({ nome: n }))].map(r => ({ nome: r.nome, gerente: r.nome, valor: r.nome, email: r.email || null, escritorio: r.escritorio || null }));
    }
    else if (tipo === 'centrosCusto') rows = CENTROS_CATALOGO.map(c => ({ nome: c.codigo, valor: c.codigo, descricao: c.desc, __display: c.codigo }));
    else if (tipo === 'escritorios') rows = ESCRITORIOS_CATALOGO.map(e => ({ nome: e.rotulo, valor: e.rotulo, cidade: e.cidade, uf: e.uf, __display: e.rotulo }));
    else if (tipo === 'empresas') rows = EMPRESAS_CATALOGO.map(e => ({ nome: e.rotulo, valor: e.rotulo, codigo: e.codigo, __display: e.rotulo }));
    else if (tipo === 'codigosServico') rows = CODIGOS_SERVICO_CATALOGO.map(c => ({ nome: c, valor: c, __display: c }));
    else if (tipo === 'notasFiscais') rows = listarNotasFiscais();
    else if (tipo === 'losCombo') rows = LOS_COMBOS.map(c => ({ nome: c.los + ' / ' + c.subLos, valor: c.los, los: c.los, subLos: c.subLos, businessUnit: c.bu, __display: c.los }));
    if (q) rows = rows.filter(r => JSON.stringify(r).toLowerCase().includes(q));
    res.json(rows);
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
  const LOS_COMBOS = [
    { los: 'TAX', subLos: 'TAX TAXES', bu: 'Tax Consulting' },
    { los: 'TAX', subLos: 'TAX TLS', bu: 'Transfer Pricing' },
    { los: 'ASSURANCE', subLos: 'ASR AUDIT', bu: 'Assurance Services' },
    { los: 'ADVISORY', subLos: 'ADV DEALS', bu: 'Advisory Deals' },
    { los: 'IFS', subLos: 'ASR AUDIT', bu: 'Internal Firm Services' },
    { los: 'IFS', subLos: 'TAX TLS', bu: 'Internal Firm Services' }
  ];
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
    const base = codigo.split('-B.')[0];
    const row = db.prepare("SELECT codigo,tipo,cliente,socio,gerente,escritorio,empresa FROM projetos_peps WHERE codigo=? OR codigo=? OR codigo LIKE ? ORDER BY (tipo='projeto') DESC LIMIT 1")
      .get(codigo, base, base + '-B.%');
    if (!row) return res.json({ found: false });
    const empresa = row.empresa || ('0' + (base.match(/^PC\.(\d{3})\./)?.[1] || '008'));
    const esc = resolveEscritorio(row.escritorio) || resolveEscritorio('São Paulo');
    const prest = prestadorPara(empresa, row.escritorio);
    // BP do cliente (derivado de forma estável do nome, para o modal de faturamento).
    let bp = null;
    if (row.cliente) {
      let h = 0; for (let i = 0; i < row.cliente.length; i++) { h = (h << 5) - h + row.cliente.charCodeAt(i); h |= 0; }
      bp = 'BP-' + (Math.abs(h) % 900000 + 100000);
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

  // ---------- Chamados ----------
  app.get('/api/next-protocolo', (req, res) => res.json({ protocolo: String(peekSequence('protocolo')) }));

  app.post('/api/chamados', (req, res) => {
    const b = req.body || {};
    const servico = getService(b.servicoId);
    if (!servico) return res.status(400).json({ error: 'Serviço inválido' });
    const protocolo = String(nextSequence('protocolo'));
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
    res.json({ protocolo, vencimento_em: venc.toISOString() });
  });

  app.get('/api/chamados', (req, res) => {
    const rows = db.prepare('SELECT * FROM chamados ORDER BY protocolo DESC').all();
    res.json(rows.map(r => ({ ...r, form_data: safeJson(r.form_data), conclusao: safeJson(r.conclusao) })));
  });
  app.get('/api/chamados/:protocolo', (req, res) => {
    const r = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(req.params.protocolo);
    if (!r) return res.status(404).json({ error: 'not found' });
    const timeline = db.prepare('SELECT * FROM timeline WHERE protocolo=? ORDER BY id').all(r.protocolo);
    const anexos = db.prepare('SELECT * FROM anexos WHERE protocolo=? ORDER BY id').all(r.protocolo);
    const emails = db.prepare('SELECT * FROM emails WHERE protocolo=? ORDER BY id').all(r.protocolo);
    res.json({ ...r, form_data: safeJson(r.form_data), conclusao: safeJson(r.conclusao), timeline, anexos, emails });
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
      const out = await concluirChamado(req.params.protocolo);
      res.json(out);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ---------- Pricing Tool ----------
  app.post('/api/pricing', (req, res) => {
    const b = req.body || {};
    const now = nowBR();
    if (b.id) {
      db.prepare('UPDATE pricing SET protocolo=?,status=?,data=?,atualizado_em=? WHERE id=?')
        .run(b.protocolo || null, b.status || 'Rascunho', JSON.stringify(b.data || {}), now, b.id);
      return res.json({ id: b.id });
    }
    const info = db.prepare('INSERT INTO pricing (protocolo,status,data,criado_em,atualizado_em) VALUES (?,?,?,?,?)')
      .run(b.protocolo || null, b.status || 'Rascunho', JSON.stringify(b.data || {}), now, now);
    res.json({ id: info.lastInsertRowid });
  });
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
        cliente: d.clientePwcBrasil || d.cliente || '',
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
      const pdf = await gerarPricingPdf(safeJson(r.data), { status: (r.status || 'RASCUNHO').toUpperCase(), protocolo: r.protocolo });
      res.type('application/pdf').send(pdf);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Enviar para aprovação (gera PDF revisão -> e-mail real -> resposta aprovação -> status Aprovada)
  app.post('/api/pricing/:id/aprovar', async (req, res) => {
    try {
      const r = db.prepare('SELECT * FROM pricing WHERE id=?').get(req.params.id);
      if (!r) return res.status(404).json({ error: 'not found' });
      db.prepare('UPDATE pricing SET status=? WHERE id=?').run('Em revisão', r.id);
      // (PDF de revisão/aprovação e envio real são montados no handler de pricing-pdf + email)
      const { gerarPricingPdf } = await import('./pdf/pricing.js');
      const data = safeJson(r.data);
      const pdfRev = await gerarPricingPdf(data, { status: 'EM REVISÃO', protocolo: r.protocolo });
      const sendRev = await sendEmail({
        to: getConfig().operador.email,
        subject: `Pricing Tool para aprovação - Chamado ${r.protocolo || ''}`,
        bodyText: `Segue a Pricing Tool preenchida para revisão e aprovação do chamado ${r.protocolo || ''}.`,
        attachments: [{ filename: `Pricing_Tool_Revisao_${r.protocolo || r.id}.pdf`, content: pdfRev, mime: 'application/pdf' }]
      });
      // resposta de aprovação na mesma thread
      const pdfApr = await gerarPricingPdf(data, { status: 'APROVADA', protocolo: r.protocolo });
      const sendApr = await sendEmail({
        to: getConfig().operador.email,
        threadId: sendRev.gmail_thread_id,
        inReplyTo: sendRev.gmail_message_id,
        subject: `Re: Pricing Tool para aprovação - Chamado ${r.protocolo || ''}`,
        bodyText: `De acordo, Pricing Tool aprovada para abertura do projeto/PEP.`,
        attachments: [{ filename: `Pricing_Tool_Aprovada_${r.protocolo || r.id}.pdf`, content: pdfApr, mime: 'application/pdf' }]
      });
      db.prepare('UPDATE pricing SET status=? WHERE id=?').run('Aprovada', r.id);
      if (r.protocolo) {
        db.prepare('INSERT INTO emails (protocolo,direcao,para,assunto,corpo,gmail_message_id,gmail_thread_id,ts) VALUES (?,?,?,?,?,?,?,?)')
          .run(r.protocolo, 'enviado', getConfig().operador.email, `Pricing Tool para aprovação`, 'Submissão da Pricing Tool', sendRev.gmail_message_id, sendRev.gmail_thread_id, nowBR());
      }
      res.json({ status: 'Aprovada', mode: sendRev.mode });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ---------- Gmail OAuth ----------
  app.get('/api/gmail/status', (req, res) => {
    const c = getConfig();
    res.json({ connected: isConnected(), email: c.gmail.connectedEmail, hasCreds: !!(c.gmail.clientId && c.gmail.clientSecret), hasGemini: !!c.gemini.apiKey });
  });
  app.post('/api/gmail/creds', (req, res) => {
    const { clientId, clientSecret, geminiKey } = req.body || {};
    const patch = { gmail: {} };
    if (clientId !== undefined) patch.gmail.clientId = clientId;
    if (clientSecret !== undefined) patch.gmail.clientSecret = clientSecret;
    if (geminiKey !== undefined) patch.gemini = { apiKey: geminiKey };
    saveConfig(patch);
    res.json({ ok: true });
  });
  // Salvar SOMENTE a chave Gemini (campo rápido do Teams/Configurações).
  app.post('/api/gemini/key', (req, res) => {
    const { apiKey } = req.body || {};
    saveConfig({ gemini: { apiKey: String(apiKey || '').trim() } });
    res.json({ ok: true });
  });
  // Indicador real "IA Teams: Gemini Ativo / Offline" — testa a chave de fato no endpoint.
  app.get('/api/gemini/status', async (req, res) => {
    try { const r = await testarGemini(); res.json(r); }
    catch (e) { res.json({ ativo: false, motivo: 'erro', detalhe: e.message }); }
  });
  // Modal do Teams: salva a chave no config.json (userData), atualiza em memória e TESTA na hora.
  app.post('/api/teams/config', async (req, res) => {
    try {
      const apiKey = String((req.body || {}).apiKey || '').trim();
      if (!apiKey) return res.json({ ok: false, error: 'Chave vazia.' });
      saveConfig({ gemini: { apiKey } });          // persiste + atualiza o cache em memória (sem reiniciar)
      const r = await testarGemini();              // testa AI Studio (x-goog-api-key) -> Vertex Express
      if (r.ativo && r.cota) {
        // HTTP 429: a chave É VÁLIDA, só a cota diária do free tier acabou -> salva e ativa mesmo assim.
        res.json({ ok: true, model: r.modelo || 'gemini-2.5-flash-lite', mode: r.mode, cota: true, aviso: 'Chave válida e salva! A cota gratuita de hoje atingiu o limite — a IA volta a responder quando a cota renovar (ou use outra chave). ' + (r.erro || '') });
      } else if (r.ativo) {
        res.json({ ok: true, model: r.modelo || 'gemini-2.5-flash-lite', mode: r.mode });
      } else {
        // Mostra a mensagem REAL retornada pela API do Google (error.message), não genérica.
        res.json({ ok: false, error: r.erro || (r.motivo === 'sem_chave' ? 'Chave não reconhecida.' : 'A API do Gemini recusou a chave.') });
      }
    } catch (e) { res.json({ ok: false, error: e.message }); }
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
  app.post('/api/demanda', async (req, res) => {
    try {
      let servicoId = Number((req.body || {}).servicoId);
      if (!servicoId || servicoId === 0) servicoId = sortearServico();  // 60% abertura/criação, 40% ciclo
      const demanda = await gerarDemanda(servicoId);
      const sent = await sendEmail({
        to: getConfig().operador.email,
        subject: demanda.subject,
        bodyText: demanda.body,
        attachments: demanda.attachments
      });
      // registra como e-mail recebido (demanda) sem vínculo a protocolo ainda
      db.prepare('INSERT INTO emails (direcao,de,para,assunto,corpo,gmail_message_id,gmail_thread_id,anexos,ts) VALUES (?,?,?,?,?,?,?,?,?)')
        .run('recebido', demanda.actors.gerente, getConfig().operador.email, demanda.subject, demanda.body,
          sent.gmail_message_id, sent.gmail_thread_id, JSON.stringify(demanda.attachments.map(a => a.filename)), nowBR());

      // PERSISTE a demanda completa para o Teams ler (fonte da verdade por sócio/gerente).
      const c = demanda.ctx || {};
      const emailDe = (nome) => nome ? String(nome).toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.') + '@corp.com.br' : null;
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
        c.projeto || null, c.pep || null, Number(c.valorProposta || c.valorBrutoNf) || null, c.opportunityId || null,
        c.oppLineItem || null, projetoPepId, sent.gmail_thread_id || null, nowBR());

      res.json({ mode: sent.mode, subject: demanda.subject, anexos: demanda.attachments.map(a => a.filename), servico: demanda.servico.nome, threadId: sent.gmail_thread_id, file: sent.file });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ---------- Resposta manual do operador ----------
  app.post('/api/chamados/:protocolo/responder', async (req, res) => {
    try {
      const b = req.body || {};
      const ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(req.params.protocolo);
      if (!ch) return res.status(404).json({ error: 'not found' });
      // anexa PDFs já gerados selecionados
      const anexos = [];
      for (const rel of (b.anexosSelecionados || [])) {
        const full = path.join(userDataPath || path.join(process.cwd(), 'data'), rel);
        if (fs.existsSync(full)) anexos.push({ filename: path.basename(rel).replace(ch.protocolo + '_', ''), content: fs.readFileSync(full), mime: 'application/pdf' });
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
        .run(ch.protocolo, 'enviado', getConfig().operador.email, b.para || ch.solicitante_email, b.cc || '', b.assunto, b.corpo, sent.gmail_message_id, sent.gmail_thread_id, JSON.stringify(anexos.map(a => a.filename)), nowBR());
      db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao,meta) VALUES (?,?,?,?,?)')
        .run(ch.protocolo, nowBR(), 'email_enviado', `Resposta enviada ao solicitante`, JSON.stringify({ gmail_message_id: sent.gmail_message_id, mode: sent.mode }));
      res.json({ mode: sent.mode, gmail_message_id: sent.gmail_message_id });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ---------- Chat (Teams) ----------
  app.get('/api/chat/parceiros', (req, res) => {
    const socios = db.prepare('SELECT nome,email,escritorio FROM socios ORDER BY nome').all().map(s => ({ ...s, papel: 'Sócio' }));
    const gerentes = db.prepare('SELECT nome,email,escritorio FROM gerentes ORDER BY nome').all().map(g => ({ ...g, papel: 'Gerente' }));
    res.json({ gerentes, socios });
  });
  app.get('/api/chat/historico', (req, res) => {
    const parceiro = String(req.query.parceiro || '');
    const rows = db.prepare('SELECT de,texto,ts FROM chat_mensagens WHERE parceiro=? ORDER BY id').all(parceiro);
    // Ao abrir a conversa, marca as mensagens do parceiro como lidas (zera o badge daquele contato).
    db.prepare("UPDATE chat_mensagens SET lida=1 WHERE parceiro=? AND de='parceiro' AND lida=0").run(parceiro);
    db.prepare('UPDATE notificacoes SET lida=1 WHERE parceiro=? AND lida=0').run(parceiro);
    res.json(rows);
  });

  // Corpo do e-mail de formalização com o QUADRO COMPLETO de dados (nunca texto resumido).
  function corpoFormalizacao(ctxF, parceiro, papel) {
    const L = [];
    const add = (k, v) => { if (v !== undefined && v !== null && v !== '') L.push(`• ${k}: ${v}`); };
    const brl = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
    add('Cliente', ctxF.cliente); add('Número do Cliente (BP)', ctxF.bp); add('CNPJ', ctxF.cnpj);
    add('Número do Projeto', ctxF.projeto || (ctxF.pep ? String(ctxF.pep).split('-B.')[0] : ''));
    add('Código do PEP', ctxF.pep);
    add('Empresa Contratada', ctxF.empresa); add('Escritório / Filial', ctxF.escritorio);
    add('Sócio', ctxF.socio); add('Gerente', ctxF.gerente);
    if (ctxF.tipo === 'wo') {
      add('Tipo de Baixa', ctxF.tipoBaixa); add('Período de Referência', ctxF.periodoRef);
      add('Quantidade de Horas', ctxF.horasWo); add('Valor Total do Write Off', ctxF.valorWo != null ? brl(ctxF.valorWo) : '');
      add('Centro de Custo Impactado', ctxF.centroCusto); add('Justificativa', ctxF.justificativaWo);
    }
    if (ctxF.opportunityId) add('Opportunity ID', ctxF.opportunityId);
    if (ctxF.oppLineItem) add('OPP Line Item', ctxF.oppLineItem);
    const quadro = L.length ? `\n\nDados para o chamado:\n${L.join('\n')}` : '';
    const onde = ctxF.protocolo ? 'ao chamado ' + ctxF.protocolo : 'no chamado';
    return `Olá Samuel,\n\nConforme alinhamos no Teams, segue a formalização para você anexar ${onde}.${quadro}\n\nAbraço,\n${parceiro} • ${papel || ''}`;
  }

  // Dispara a formalização (e-mail real + PDF(s) 1 página A4) e registra. Reutilizado pelo chat e pelas espontâneas.
  async function dispararFormalizacao(formal, parceiro, papel) {
    const docsMod = await import('./pdf/docs.js');
    const ctxF = { ...formal, dataHora: nowBR() };
    // Anexos por processo (todos no template executivo, 1 página A4 cada):
    // Write Off (08): Aprovação do Sócio + Extrato de WIP. Reabertura (12): Espelho + Autorização. Demais: 1 PDF.
    let attachments;
    if (Array.isArray(ctxF.anexosMulti) && ctxF.anexosMulti.includes('writeoff')) {
      attachments = [
        { filename: 'Aprovacao_Socio_WriteOff.pdf', content: await docsMod.docWriteOffAprovacao(ctxF), mime: 'application/pdf' },
        { filename: 'Extrato_WIP_Horas_Despesas.pdf', content: await docsMod.docExtratoWip(ctxF), mime: 'application/pdf' }
      ];
    } else if (ctxF.processoId === '12') {
      attachments = [
        { filename: 'Espelho_Status_Encerrado_SAP.pdf', content: await docsMod.docFormalizacao({ ...ctxF, titulo: 'Espelho de Status — PEP Encerrado (SAP)' }), mime: 'application/pdf' },
        { filename: 'Autorizacao_Excepcional_Socio_Reabertura.pdf', content: await docsMod.docFormalizacao({ ...ctxF, titulo: 'Autorização Excepcional de Reabertura (Sócio)' }), mime: 'application/pdf' }
      ];
    } else {
      attachments = [{ filename: ctxF.arquivo || 'Formalizacao_PMO.pdf', content: await docsMod.docFormalizacao(ctxF), mime: 'application/pdf' }];
    }
    // Assunto/thread: só usa "Chamado XXXXXXX" se houver chamado REAL vinculado.
    let threadId = null;
    let assuntoBase = ctxF.titulo + (ctxF.cliente ? ' — ' + ctxF.cliente : '');
    if (ctxF.protocolo) {
      const ch = db.prepare('SELECT gmail_thread_id, gmail_subject FROM chamados WHERE protocolo=?').get(ctxF.protocolo);
      if (ch) { threadId = ch.gmail_thread_id || null; if (ch.gmail_subject) assuntoBase = 'Re: ' + ch.gmail_subject; }
    }
    const sent = await sendEmail({
      to: getConfig().operador.email,
      subject: `${assuntoBase}${ctxF.protocolo ? ' — Chamado ' + ctxF.protocolo : ''}`,
      bodyText: corpoFormalizacao(ctxF, parceiro, papel),
      threadId: threadId || undefined,
      attachments
    });
    if (ctxF.protocolo) {
      db.prepare('INSERT INTO emails (protocolo,direcao,de,para,assunto,corpo,gmail_message_id,gmail_thread_id,anexos,ts) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(ctxF.protocolo, 'recebido', parceiro, getConfig().operador.email, assuntoBase, 'Formalização via Teams->Gmail', sent.gmail_message_id, sent.gmail_thread_id, JSON.stringify(attachments.map(a => a.filename)), nowBR());
    }
    return { arquivo: attachments.map(a => a.filename).join(' + '), arquivos: attachments.map(a => a.filename), mode: sent.mode, protocolo: ctxF.protocolo || null };
  }

  app.post('/api/chat/enviar', async (req, res) => {
    try {
      const { parceiro, papel, texto } = req.body || {};
      if (!parceiro || !texto) return res.status(400).json({ error: 'parceiro e texto obrigatórios' });
      // Histórico ANTES de inserir a mensagem atual (a atual vai como último turno 'user' na LLM,
      // evitando duplicar). Inclui as mensagens PROATIVAS já gravadas (role 'parceiro').
      const historico = db.prepare('SELECT de,texto,ts FROM chat_mensagens WHERE parceiro=? ORDER BY id DESC LIMIT 15').all(parceiro).reverse();
      db.prepare('INSERT INTO chat_mensagens (parceiro,papel,de,texto,lida,ts) VALUES (?,?,?,?,1,?)').run(parceiro, papel || '', 'operador', texto, nowBR());
      const out = await responderChat({ mensagem: texto, parceiro, papel: papel || 'Gerente', historico });
      db.prepare('INSERT INTO chat_mensagens (parceiro,papel,de,texto,lida,ts) VALUES (?,?,?,?,1,?)').run(parceiro, papel || '', 'parceiro', out.resposta, nowBR());

      let formalizado = null;
      if (out.formalizar) {
        try { formalizado = await dispararFormalizacao(out.formalizar, parceiro, papel); }
        catch (e) { formalizado = { erro: e.message }; }
      }
      res.json({ resposta: out.resposta, ts: nowBR(), formalizado });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Mensagem PROATIVA de um parceiro (polling leve do front OU botão "Simular").
  // Se for pedido de processo, dispara AUTOMATICAMENTE o e-mail formal (nenhum processo anda só pelo chat).
  // Gera a mensagem proativa. O REMETENTE é decidido por mensagemEspontanea (sócio/gerente REAL do
  // projeto/demanda) — nunca um terceiro. Proativa NÃO dispara e-mail sozinha (só urgência/dúvida).
  async function gerarEspontanea() {
    const out = mensagemEspontanea();
    if (!out || !out.texto || !out.parceiro) return null;
    const ts = nowBR();
    db.prepare('INSERT INTO chat_mensagens (parceiro,papel,de,texto,lida,ts) VALUES (?,?,?,?,0,?)').run(out.parceiro, out.papel, 'parceiro', out.texto, ts);
    db.prepare('INSERT INTO notificacoes (parceiro,papel,texto,tipo,formalizado,lida,ts) VALUES (?,?,?,?,?,0,?)')
      .run(out.parceiro, out.papel, out.texto, out.tipo, null, ts);
    return { parceiro: out.parceiro, papel: out.papel, texto: out.texto, tipo: out.tipo, formalizado: null, ts };
  }

  // Polling (a cada 10–15 min no front): às vezes gera uma mensagem proativa.
  app.get('/api/chat/espontanea', async (req, res) => {
    try {
      if (!req.query.force && Math.random() > 0.5) return res.json({ texto: null }); // frequência moderada
      const out = await gerarEspontanea();
      res.json(out || { texto: null });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // Lista notificações não lidas (para badge/toast) e contagem por parceiro.
  app.get('/api/notificacoes', (req, res) => {
    const naoLidas = db.prepare('SELECT id,parceiro,papel,texto,tipo,formalizado,ts FROM notificacoes WHERE lida=0 ORDER BY id DESC LIMIT 20').all()
      .map(n => ({ ...n, formalizado: n.formalizado ? JSON.parse(n.formalizado) : null }));
    const porParceiro = db.prepare("SELECT parceiro, COUNT(*) n FROM chat_mensagens WHERE de='parceiro' AND lida=0 GROUP BY parceiro").all();
    const total = porParceiro.reduce((s, r) => s + r.n, 0);
    res.json({ naoLidas, porParceiro, total });
  });
  // Marca as notificações/mensagens de um parceiro (ou todas) como lidas.
  app.post('/api/notificacoes/ler', (req, res) => {
    const p = (req.body || {}).parceiro;
    if (p) {
      db.prepare("UPDATE chat_mensagens SET lida=1 WHERE parceiro=? AND de='parceiro' AND lida=0").run(p);
      db.prepare('UPDATE notificacoes SET lida=1 WHERE parceiro=? AND lida=0').run(p);
    } else {
      db.prepare("UPDATE chat_mensagens SET lida=1 WHERE de='parceiro' AND lida=0").run();
      db.prepare('UPDATE notificacoes SET lida=1 WHERE lida=0').run();
    }
    res.json({ ok: true });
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

  // ---------- PDF download ----------
  app.get('/api/pdf/*', (req, res) => {
    const rel = req.params[0];
    const full = path.join(userDataPath || path.join(process.cwd(), 'data'), rel);
    if (!fs.existsSync(full)) return res.status(404).end();
    res.type('application/pdf').send(fs.readFileSync(full));
  });

  const server = http.createServer(app);
  const fixedPort = process.env.PMO_PORT ? Number(process.env.PMO_PORT) : 0;
  await new Promise(resolve => server.listen(fixedPort, '127.0.0.1', resolve));
  const port = server.address().port;
  return { port, close: () => server.close() };
}

function safeJson(s) { try { return JSON.parse(s || '{}'); } catch { return {}; } }

// Permite rodar standalone (npm run server) para desenvolvimento web sem Electron.
if (process.argv[1] && process.argv[1].endsWith('index.js')) {
  startServer({ userDataPath: path.join(process.cwd(), 'data') }).then(s => {
    console.log(`PMO server em http://127.0.0.1:${s.port}`);
  });
}
