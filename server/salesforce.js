// Módulo de CONSULTA Salesforce (Approvals): oportunidades, produtos, time e contas em SQLite.
// Ambiente independente: NÃO preenche a Pricing Tool. O analista consulta e copia os dados.
// Tabelas: sf_accounts, sf_opportunities, sf_products, sf_team.
import { getDb } from './db.js';
import { ENTIDADES } from './escritorios-oficiais.js';
import { hashStr, oppIdDe } from './derivados.js';
import { prestadorPara } from './empresas.js';
import { parseEscritorio, FILIAIS_OFICIAIS } from './escritorios-oficiais.js';

const nowBR = () => new Date().toLocaleString('pt-BR');
export const STAGES = ['Identify', 'Assess', 'Propose', 'Interact', 'Won'];
export const LOS_SF = ['Tax', 'Advisory', 'Assurance'];
export const OUTCOMES = ['Relationships', 'Competitive Bid', 'Scope Expansion'];
export const SECTORS = ['Consumer', 'Industrial Products', 'Technology', 'Financial Services', 'Energy, Utilities & Resources', 'Health Industries'];

// Catálogo de produtos por LoS (nome do produto no Salesforce + código).
const PRODUTOS = {
  Tax: [['TAX - TRC - MANAGED SERVICES - TAX', 'T783'], ['TAX - CTX - CORPORATE TAX CONSULTING', 'T466'], ['TAX - TP - VALUE CHAIN TRANSFORMATION - VCT', 'T629'], ['TAX - VAT - ICMS / IPI / ISS - CONSULTING & STRUCTURING', 'T525'], ['TAX - TP - DOCUMENTATION', 'T676']],
  Assurance: [['ASSURANCE - AUDIT - STATUTORY AUDIT', 'A101'], ['ASSURANCE - AUDIT - IFRS REPORTING', 'A115'], ['ASSURANCE - RISK - INTERNAL CONTROLS (SOX)', 'A230']],
  Advisory: [['ADVISORY - CONSULTING - ERP TRANSFORMATION', 'C410'], ['ADVISORY - DEALS - FINANCIAL DUE DILIGENCE', 'D120'], ['ADVISORY - RISK - CYBERSECURITY ASSESSMENT', 'C520']]
};
const losSf = (los) => ({ TAX: 'Tax', ADVISORY: 'Advisory', ASSURANCE: 'Assurance', IFS: 'Advisory' })[String(los || '').toUpperCase()] || 'Advisory';
function setorDe(ind) {
  const s = String(ind || '').toLowerCase();
  if (/financ/.test(s)) return 'Financial Services';
  if (/energ|utilit/.test(s)) return 'Energy, Utilities & Resources';
  if (/tech|tmt|tecnolog/.test(s)) return 'Technology';
  if (/health|saúde|farma|hosp/.test(s)) return 'Health Industries';
  if (/consum|varejo|retail/.test(s)) return 'Consumer';
  return 'Industrial Products';
}
// Nome limpo de cliente/conta: remove o BP colado ao nome ("(75287, Solaris S.A.)", "75287, Solaris S.A.", "75287 - Solaris").
export function nomeLimpo(v) {
  let x = String(v == null ? '' : v).trim();
  const par = x.match(/^\(\s*\d{3,10}\s*,\s*(.+?)\s*\)$/); if (par) x = par[1];
  return x.replace(/^\d{3,10}\s*[,;–-]\s*/, '').trim();
}
// Nome da oportunidade sem o BP sobrando: "75287, - CYBERSECURITY 2027" -> "<Conta> - CYBERSECURITY 2027".
export function nomeOppLimpo(nome, conta) {
  const n = String(nome || '').trim();
  const m = n.match(/^\(?\s*\d{3,10}\s*\)?\s*[,;]?\s*[–-]\s*(.+)$/);
  if (m) return `${nomeLimpo(conta)} - ${m[1].trim()}`;
  return nomeLimpo(n);
}
const isoDe = (v) => { const s = String(v || ''); if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };

export function initSalesforce() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS sf_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, ultimate_parent TEXT, sector TEXT,
      party_type TEXT, independence TEXT, street TEXT, city_state TEXT, cep TEXT, country TEXT, cnpj TEXT,
      cliente_id INTEGER, criado_em TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sf_opportunities (
      id INTEGER PRIMARY KEY AUTOINCREMENT, opp_uid TEXT UNIQUE NOT NULL, name TEXT NOT NULL, account_id INTEGER NOT NULL,
      lead TEXT, owner TEXT, confidential TEXT, strategic TEXT, los TEXT, amount REAL, stage TEXT, outcome_reason TEXT,
      win_probability INTEGER, close_date TEXT, territory TEXT, delivery_start TEXT, delivery_end TEXT,
      afs_status TEXT, acceptance_status TEXT, record_type TEXT, original_account TEXT, contracting_entity TEXT,
      origem TEXT, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sf_products (id INTEGER PRIMARY KEY AUTOINCREMENT, opp_id INTEGER NOT NULL, name TEXT, code TEXT, amount REAL);
    CREATE TABLE IF NOT EXISTS sf_team (id INTEGER PRIMARY KEY AUTOINCREMENT, opp_id INTEGER NOT NULL, member TEXT, role TEXT);
  `);
  db.exec(`CREATE TABLE IF NOT EXISTS sf_prefs (tipo TEXT NOT NULL, chave TEXT NOT NULL, valor TEXT, ts TEXT, PRIMARY KEY (tipo, chave))`);
  limparNomesSujos();
  sincronizarContas();
  sincronizarFirmasPwc();
  if (db.prepare('SELECT COUNT(*) n FROM sf_opportunities').get().n === 0) seedOportunidades();
  limparNomesSujos();
}

// Correção de nomes com o BP sobrando ("75287, - ..."): contas duplicadas pelo nome sujo são unificadas
// na conta de nome limpo (as oportunidades passam para ela) e as oportunidades recebem o nome completo do cliente.
export function limparNomesSujos() {
  const db = getDb();
  db.transaction(() => {
    db.prepare('SELECT id, name FROM sf_accounts').all().forEach(a => {
      const limpo = nomeLimpo(a.name);
      if (!limpo || limpo === a.name) return;
      const alvo = db.prepare('SELECT id FROM sf_accounts WHERE name=?').get(limpo);
      if (alvo) { db.prepare('UPDATE sf_opportunities SET account_id=? WHERE account_id=?').run(alvo.id, a.id); db.prepare('DELETE FROM sf_accounts WHERE id=?').run(a.id); }
      else db.prepare('UPDATE sf_accounts SET name=?, ultimate_parent=COALESCE(NULLIF(?, \'\'), ultimate_parent) WHERE id=?').run(limpo, nomeLimpo(a.ultimate_parent || ''), a.id);
    });
    db.prepare('SELECT o.id, o.name, o.origem, a.name conta FROM sf_opportunities o LEFT JOIN sf_accounts a ON a.id=o.account_id').all().forEach(o => {
      let novo = nomeOppLimpo(o.name, o.conta || '');
      // Pipeline semeado antigo usava só a 1ª palavra do cliente ("Banco - ERP ..."): passa ao nome completo.
      const m = novo.match(/^(\S+) - (.+ \d{4})$/);
      if (o.origem === 'seed' && m && o.conta && o.conta.split(' ')[0] === m[1] && o.conta !== m[1]) novo = `${o.conta} - ${m[2]}`;
      if (novo && novo !== o.name) db.prepare('UPDATE sf_opportunities SET name=? WHERE id=?').run(novo, o.id);
    });
  })();
}

// Toda conta do cadastro de clientes vira (ou atualiza) uma Account no Salesforce.
export function sincronizarContas() {
  const db = getDb();
  const ins = db.prepare(`INSERT INTO sf_accounts (name, ultimate_parent, sector, party_type, independence, street, city_state, cep, country, cnpj, cliente_id, criado_em)
    VALUES (@name,@up,@sector,'Client',@ind,@street,@city,@cep,'Brazil',@cnpj,@cid,@ts)
    ON CONFLICT(name) DO UPDATE SET cliente_id=excluded.cliente_id, independence=excluded.independence,
      street=COALESCE(sf_accounts.street, excluded.street), city_state=COALESCE(sf_accounts.city_state, excluded.city_state),
      cep=COALESCE(sf_accounts.cep, excluded.cep), cnpj=COALESCE(sf_accounts.cnpj, excluded.cnpj),
      ultimate_parent=COALESCE(sf_accounts.ultimate_parent, excluded.ultimate_parent)`);
  db.transaction(() => {
    db.prepare('SELECT * FROM clientes').all().forEach(c => ins.run({
      name: nomeLimpo(c.nome), up: nomeLimpo(c.grupo_economico || c.nome), sector: setorDe(c.industria_desc || c.industria_cod),
      street: c.endereco || null, city: c.municipio_pagador ? String(c.municipio_pagador).toUpperCase() : null, cep: c.cep || null,
      cnpj: c.cnpj || null, cid: c.id, ind: c.independence_status || 'Unrestricted', ts: nowBR()
    }));
  })();
}

// Firmas PwC (Contracting Legal Entity) como Accounts "PwC Organisation", com CNPJ e endereço da matriz
// (mesma fonte do Prestador da NFS-e: server/empresas.js).
const FIRMA_0037 = { nome: 'PwC Strategy& do Brasil', cnpj: '19.633.903/0001-75', street: 'Av. Brigadeiro Faria Lima, 3732', city: 'SÃO PAULO - SP', cep: '04538-132' };
// Praças regionais pré-cadastradas para cada firma (as demais filiais são criadas quando usadas).
const PRACAS = ['SP', 'Barueri', 'RJ', 'MG', 'PR', 'RS', 'DF', 'Campinas', 'PE'];
const nomeFirma = (ent, sigla) => { const f = FILIAIS_OFICIAIS.find(x => x.sigla === sigla); return !f || sigla === 'SP' ? ent.nome : `${ent.nome} - Filial ${f.cidade}`; };
// Garante a Account "PwC Organisation" da firma + filial (CNPJ/endereço = Prestador da NFS-e).
function garantirContaFirma(ent, sigla) {
  const db = getDb();
  const p = prestadorPara(ent.codigo, ent.prefixo + ' ' + sigla);
  const name = nomeFirma(ent, sigla);
  db.prepare(`INSERT INTO sf_accounts (name, ultimate_parent, sector, party_type, independence, street, city_state, cep, country, cnpj, criado_em)
    VALUES (@name,@up,'Professional Services','PwC Organisation','Unrestricted',@street,@city,@cep,'Brazil',@cnpj,@ts)
    ON CONFLICT(name) DO UPDATE SET party_type='PwC Organisation', independence='Unrestricted', ultimate_parent=excluded.ultimate_parent,
      street=excluded.street, city_state=excluded.city_state, cep=excluded.cep, cnpj=excluded.cnpj`)
    .run({ name, up: sigla === 'SP' ? 'PricewaterhouseCoopers Brasil' : ent.nome, street: p.endereco, city: `${p.cidade} - ${p.uf}`, cep: p.cep, cnpj: p.cnpj, ts: nowBR() });
  return name;
}
// Contracting Legal Entity a partir da empresa + escritório (o prefixo do escritório prevalece, como na NFS-e).
export function entidadeContratante(empresa, escritorio, manterEmpresa) {
  const esc = parseEscritorio(escritorio);
  const cod = String(empresa || '').match(/\d{4}/)?.[0];
  const ent = (manterEmpresa && ENTIDADES.find(e => e.codigo === cod)) || (esc && ENTIDADES.find(e => e.prefixo === esc.prefixo)) || ENTIDADES.find(e => e.codigo === cod) || ENTIDADES.find(e => String(empresa || '').startsWith(e.nome)) || ENTIDADES[0];
  return garantirContaFirma(ent, esc ? esc.sigla : 'SP');
}
export function sincronizarFirmasPwc() {
  const db = getDb();
  db.transaction(() => {
    ENTIDADES.forEach(e => PRACAS.forEach(sg => garantirContaFirma(e, sg)));
    db.prepare(`INSERT INTO sf_accounts (name, ultimate_parent, sector, party_type, independence, street, city_state, cep, country, cnpj, criado_em)
      VALUES (?, 'PricewaterhouseCoopers Brasil', 'Professional Services', 'PwC Organisation', 'Unrestricted', ?, ?, ?, 'Brazil', ?, ?)
      ON CONFLICT(name) DO UPDATE SET party_type='PwC Organisation', cnpj=excluded.cnpj, street=excluded.street, city_state=excluded.city_state, cep=excluded.cep`)
      .run(FIRMA_0037.nome, FIRMA_0037.street, FIRMA_0037.city, FIRMA_0037.cep, FIRMA_0037.cnpj, nowBR());
  })();
  // Migração única: oportunidades antigas apontando para a matriz passam para a filial do PEP/Owner.
  const flag = db.prepare("SELECT valor FROM config WHERE chave='sf_filiais_v1'").get();
  if (flag) return;
  const matrizes = new Map(ENTIDADES.map(e => [e.nome, e]));
  db.transaction(() => {
    db.prepare('SELECT id, opp_uid, owner, contracting_entity FROM sf_opportunities').all().forEach(o => {
      if (!matrizes.has(o.contracting_entity)) return;
      const pep = db.prepare("SELECT empresa, escritorio FROM projetos_peps WHERE opportunity_id=? ORDER BY (tipo='projeto') DESC LIMIT 1").get(o.opp_uid);
      let nome;
      if (pep && pep.escritorio) nome = entidadeContratante(pep.empresa, pep.escritorio);
      else {
        const ow = db.prepare('SELECT escritorio FROM colaboradores_lideranca WHERE nome=?').get(o.owner);
        const esc = ow && parseEscritorio(ow.escritorio);
        nome = esc ? garantirContaFirma(matrizes.get(o.contracting_entity), esc.sigla) : o.contracting_entity;
      }
      if (nome !== o.contracting_entity) db.prepare('UPDATE sf_opportunities SET contracting_entity=? WHERE id=?').run(nome, o.id);
    });
    db.prepare("INSERT INTO config (chave, valor) VALUES ('sf_filiais_v1', '1') ON CONFLICT(chave) DO UPDATE SET valor='1'").run();
  })();
}

// Perfil de usuário (Opportunity Team / Lead / Owner) a partir da base oficial de 37 contatos.
export function getUsuario(nome) {
  const db = getDb();
  const u = db.prepare('SELECT * FROM colaboradores_lideranca WHERE nome=?').get(nome);
  if (!u) return null;
  const opps = db.prepare(`SELECT DISTINCT o.* FROM sf_opportunities o LEFT JOIN sf_team t ON t.opp_id=o.id
    WHERE o.lead=@n OR o.owner=@n OR t.member=@n ORDER BY o.id DESC`).all({ n: nome }).map(o => {
    const t = db.prepare('SELECT role FROM sf_team WHERE opp_id=? AND member=?').get(o.id, nome);
    const role = t ? t.role : (o.lead === nome ? 'Opportunity Lead' : 'Opportunity Owner');
    return { ...oppOut(o), member_role: role };
  });
  return { nome: u.nome, codigo: u.codigo, title: u.cargo, cargo: u.cargo, los: losSf(u.los), losBase: u.los, subLos: u.sub_los, escritorio: u.escritorio,
    territorio: 'Brazil', email: u.email, centroCusto: u.centro_custo,
    member_role: opps.some(o => o.member_role === 'Opportunity Lead') ? 'Opportunity Lead' : 'Engagement Team Member', opportunities: opps };
}

function contaPorNome(nome, extra = {}) {
  const db = getDb();
  nome = nomeLimpo(nome);
  let a = db.prepare('SELECT * FROM sf_accounts WHERE name=?').get(nome);
  if (!a) {
    const info = db.prepare(`INSERT INTO sf_accounts (name, ultimate_parent, sector, party_type, independence, street, city_state, cep, country, cnpj, criado_em)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(nome, extra.ultimate_parent || nome, extra.sector || 'Industrial Products', extra.party_type || 'Prospect', 'Unrestricted',
      extra.street || null, extra.city_state || null, extra.cep || null, 'Brazil', extra.cnpj || null, nowBR());
    a = db.prepare('SELECT * FROM sf_accounts WHERE id=?').get(info.lastInsertRowid);
  }
  return a;
}

function inserirOpp(o, produtos, time) {
  const db = getDb();
  const info = db.prepare(`INSERT INTO sf_opportunities (opp_uid,name,account_id,lead,owner,confidential,strategic,los,amount,stage,outcome_reason,win_probability,close_date,territory,delivery_start,delivery_end,afs_status,acceptance_status,record_type,original_account,contracting_entity,origem,criado_em,atualizado_em)
    VALUES (@opp_uid,@name,@account_id,@lead,@owner,@confidential,@strategic,@los,@amount,@stage,@outcome_reason,@win_probability,@close_date,@territory,@delivery_start,@delivery_end,@afs_status,@acceptance_status,@record_type,@original_account,@contracting_entity,@origem,@ts,@ts)`)
    .run({ confidential: 'No', strategic: 'No', territory: 'Brazil', afs_status: 'No associated AFS', origem: 'seed', outcome_reason: null, original_account: null, ...o, ts: nowBR() });
  const id = info.lastInsertRowid;
  (produtos || []).forEach(p => db.prepare('INSERT INTO sf_products (opp_id,name,code,amount) VALUES (?,?,?,?)').run(id, p.name, p.code, p.amount));
  (time || []).forEach(t => db.prepare('INSERT INTO sf_team (opp_id,member,role) VALUES (?,?,?)').run(id, t.member, t.role));
  return id;
}
const probDe = (stage) => ({ Identify: 10, Assess: 25, Propose: 50, Interact: 75, Won: 100 })[stage] ?? 50;

function seedOportunidades() {
  const db = getDb();
  const lid = db.prepare('SELECT * FROM colaboradores_lideranca').all();
  const pessoa = (n) => lid.find(x => x.nome === n);
  db.transaction(() => {
    // 1) Oportunidades GANHAS = projetos já abertos (mesmo Opportunity ID do PEP).
    db.prepare("SELECT * FROM projetos_peps WHERE tipo='projeto' AND opportunity_id IS NOT NULL").all().forEach(p => {
      const acc = contaPorNome(p.cliente);
      const los = losSf(p.los);
      const prods = PRODUTOS[los]; const pr = prods[hashStr(p.codigo) % prods.length];
      inserirOpp({ opp_uid: p.opportunity_id, name: p.nome_projeto || p.cliente, account_id: acc.id, lead: p.socio, owner: p.gerente, los, amount: p.valor_bruto,
        stage: 'Won', outcome_reason: OUTCOMES[hashStr(p.codigo + 'o') % 3], win_probability: 100, close_date: isoDe(p.vigencia_inicio),
        delivery_start: isoDe(p.vigencia_inicio), delivery_end: isoDe(p.vigencia_fim), acceptance_status: 'Approved', record_type: 'Closed Opportunity',
        contracting_entity: entidadeContratante(p.empresa, p.escritorio) },
      [{ name: pr[0], code: pr[1], amount: p.valor_bruto }], [{ member: p.gerente, role: 'Engagement Team Member' }, { member: p.socio, role: 'Opportunity Lead' }]);
    });
    // 2) Pipeline: clientes sem projeto, líderes da base oficial (par Sócio/Gerente por LoS).
    const comProjeto = new Set(db.prepare("SELECT DISTINCT cliente FROM projetos_peps").all().map(r => r.cliente));
    const livres = db.prepare('SELECT * FROM clientes ORDER BY nome').all().filter(c => !comProjeto.has(c.nome)).slice(0, 7);
    const gerentes = lid.filter(x => x.cargo === 'Gerente'), socios = lid.filter(x => x.cargo === 'Sócio');
    livres.forEach((c, i) => {
      const g = gerentes[hashStr(c.nome) % gerentes.length];
      const s = socios.find(x => x.centro_custo === g.centro_custo) || socios.find(x => x.los === g.los) || socios[0];
      const los = losSf(g.los); const stage = STAGES[i % 4];
      const prods = PRODUTOS[los]; const pr = prods[hashStr(c.nome + 'p') % prods.length];
      const amount = (24 + (hashStr(c.nome + 'v') % 90)) * 5000;
      const ini = new Date(2027, (i % 6), 1);
      const acc = contaPorNome(c.nome);
      inserirOpp({ opp_uid: oppIdDe(c.nome + '|sf'), name: `${nomeLimpo(c.nome)} - ${pr[0].split(' - ').slice(-1)[0]} 2027`, account_id: acc.id,
        lead: s.nome, owner: g.nome, los, amount, stage, win_probability: probDe(stage), close_date: new Date(2026, 11, 15 + i).toISOString().slice(0, 10),
        delivery_start: ini.toISOString().slice(0, 10), delivery_end: new Date(ini.getFullYear(), ini.getMonth() + 6, 0).toISOString().slice(0, 10),
        acceptance_status: 'Pending', record_type: 'Open Opportunity', contracting_entity: entidadeContratante(({ Tax: '0008', Assurance: '0001', Advisory: '0005' })[los], g.escritorio, true) },
      [{ name: pr[0], code: pr[1], amount }], [{ member: g.nome, role: 'Engagement Team Member' }]);
    });
    // 3) Exemplos de referência do ambiente Approvals.
    const ex = [
      { acc: ['Salesforce Tecnologia Ltda.', { sector: 'Technology', ultimate_parent: 'Salesforce, Inc.', street: 'Av. das Nações Unidas, 14171 - Vila Gertrudes', city_state: 'SÃO PAULO - SP', cep: '04794-000' }],
        uid: '006Vl00001Q0ZuMIAV', name: 'Salesforce - ERP Migration to Workday', g: 'Renata Oliveira', s: 'Ana Beatriz Moraes', los: 'Advisory', amount: 1250000, stage: 'Won', outcome: 'Competitive Bid',
        ds: '2026-09-01', de: '2027-06-30', ent: () => entidadeContratante('0005', 'PWCAC Barueri'), prod: ['ADVISORY - CONSULTING - ERP TRANSFORMATION', 'C410'] },
      { acc: ['Inpasa Agroindustrial S.A.', { sector: 'Industrial Products', ultimate_parent: 'Inpasa', street: 'Rodovia BR-163, s/n - Distrito Industrial', city_state: 'SINOP - MT', cep: '78550-000' }],
        uid: '006Vl00001UtxAXIAZ', name: 'Inpasa - Análise TP Substância 2026', g: 'Matheus Pires', s: 'Ricardo Mendes', los: 'Tax', amount: 480000, stage: 'Won', outcome: 'Relationships',
        ds: '2026-10-01', de: '2027-03-31', ent: () => entidadeContratante('0008', 'PWCSC MG'), prod: ['TAX - TP - VALUE CHAIN TRANSFORMATION - VCT', 'T629'] }
    ];
    ex.forEach(e => {
      const acc = contaPorNome(e.acc[0], e.acc[1]);
      if (!pessoa(e.g) || !pessoa(e.s)) return;
      inserirOpp({ opp_uid: e.uid, name: e.name, account_id: acc.id, lead: e.s, owner: e.g, los: e.los, amount: e.amount, stage: e.stage, outcome_reason: e.outcome,
        win_probability: 100, close_date: e.ds, delivery_start: e.ds, delivery_end: e.de, acceptance_status: 'Approved', record_type: 'Closed Opportunity', contracting_entity: e.ent(), strategic: 'Yes' },
      [{ name: e.prod[0], code: e.prod[1], amount: e.amount }], [{ member: e.g, role: 'Engagement Team Member' }, { member: e.s, role: 'Opportunity Lead' }]);
    });
  })();
}

// Registra a oportunidade de uma DEMANDA de proposta/abertura (01/02) com o mesmo Opportunity ID do e-mail.
export function registrarOppDaDemanda(ctx, servicoId) {
  try {
    const db = getDb();
    if (!ctx.opportunityId || db.prepare('SELECT id FROM sf_opportunities WHERE opp_uid=?').get(ctx.opportunityId)) return;
    const acc = contaPorNome(ctx.cliente, { sector: setorDe(ctx.industriaDesc), ultimate_parent: ctx.grupoEconomico, cnpj: ctx.cnpj, city_state: ctx.municipioPagador ? String(ctx.municipioPagador).toUpperCase() : null });
    const los = losSf(ctx.los);
    const stage = servicoId === 2 ? 'Won' : 'Propose';
    const ent = entidadeContratante(ctx.empresaContratada, ctx.escritorio);
    const p = ctx.pricing || {};
    inserirOpp({ opp_uid: ctx.opportunityId, name: nomeOppLimpo(ctx.oppName || ctx.nomeProjeto || ctx.cliente, ctx.cliente), account_id: acc.id, lead: ctx.socio, owner: ctx.gerente, los,
      amount: Number(ctx.valorProposta) || 0, stage, outcome_reason: stage === 'Won' ? 'Relationships' : null, win_probability: probDe(stage),
      close_date: isoDe(ctx.dataInicio), delivery_start: isoDe(ctx.dataInicio), delivery_end: isoDe(ctx.dataFim),
      acceptance_status: servicoId === 2 ? 'Approved' : 'Pending', record_type: stage === 'Won' ? 'Closed Opportunity' : 'Open Opportunity',
      contracting_entity: ent, confidential: p.sigiloso === 'Sim' ? 'Yes' : 'No', origem: 'demanda' },
    [{ name: p.produto || (PRODUTOS[los][0][0]), code: String(p.produto || PRODUTOS[los][0][1]).split(' - ')[0], amount: Number(ctx.valorProposta) || 0 }],
    [{ member: ctx.gerente, role: 'Engagement Team Member' }, { member: ctx.socio, role: 'Opportunity Lead' }]);
  } catch (e) { console.error('[sf] registrarOppDaDemanda', e.message); }
}

// ---------------- leitura ----------------
const CAMPOS_COMPLETUDE = ['name', 'account_id', 'lead', 'owner', 'los', 'amount', 'stage', 'win_probability', 'close_date', 'territory', 'delivery_start', 'delivery_end', 'opp_uid', 'contracting_entity'];
function oppOut(o) {
  if (!o) return null;
  const db = getDb();
  const acc = db.prepare('SELECT * FROM sf_accounts WHERE id=?').get(o.account_id) || {};
  const completos = CAMPOS_COMPLETUDE.filter(k => o[k] != null && String(o[k]).trim() !== '').length;
  const ent = o.contracting_entity ? db.prepare("SELECT id FROM sf_accounts WHERE name=? AND party_type='PwC Organisation'").get(o.contracting_entity) : null;
  return { ...o, account_name: acc.name || '', contracting_account_id: ent ? ent.id : null, completeness: completos, completeness_total: CAMPOS_COMPLETUDE.length };
}
export function listarOpps(q) {
  const s = String(q || '').trim().toLowerCase();
  const rows = getDb().prepare('SELECT * FROM sf_opportunities ORDER BY id DESC').all().map(oppOut);
  return s ? rows.filter(o => [o.name, o.account_name, o.opp_uid, o.lead, o.owner, o.stage].some(v => String(v || '').toLowerCase().includes(s))) : rows;
}
export function getOpp(id) {
  const db = getDb();
  const o = oppOut(db.prepare('SELECT * FROM sf_opportunities WHERE id=?').get(id));
  if (!o) return null;
  o.products = db.prepare('SELECT * FROM sf_products WHERE opp_id=? ORDER BY id').all(id);
  o.team = db.prepare('SELECT * FROM sf_team WHERE opp_id=? ORDER BY id').all(id);
  return o;
}
export function getOppPorUid(uid) {
  const r = getDb().prepare('SELECT id FROM sf_opportunities WHERE opp_uid=?').get(String(uid || '').trim());
  return r ? getOpp(r.id) : null;
}
export function listarContas(q) {
  sincronizarContas();
  const db = getDb();
  const s = String(q || '').trim().toLowerCase();
  const rows = db.prepare(`SELECT a.*, (SELECT COUNT(*) FROM sf_opportunities o WHERE o.account_id=a.id OR (a.party_type='PwC Organisation' AND o.contracting_entity=a.name)) n_opps FROM sf_accounts a ORDER BY a.name`).all();
  return s ? rows.filter(a => [a.name, a.ultimate_parent, a.sector, a.cnpj].some(v => String(v || '').toLowerCase().includes(s))) : rows;
}
export function getConta(id) {
  const db = getDb();
  const a = db.prepare('SELECT * FROM sf_accounts WHERE id=?').get(id);
  if (!a) return null;
  a.opportunities = (a.party_type === 'PwC Organisation'
    ? db.prepare('SELECT * FROM sf_opportunities WHERE contracting_entity=? ORDER BY id DESC').all(a.name)
    : db.prepare('SELECT * FROM sf_opportunities WHERE account_id=? ORDER BY id DESC').all(id)).map(oppOut);
  return a;
}
export function opcoes() {
  const lid = getDb().prepare('SELECT nome, cargo FROM colaboradores_lideranca ORDER BY nome').all();
  return { stages: STAGES, los: LOS_SF, outcomes: OUTCOMES, sectors: SECTORS, entidades: getDb().prepare("SELECT name FROM sf_accounts WHERE party_type='PwC Organisation' ORDER BY name").all().map(r => r.name),
    socios: lid.filter(x => x.cargo === 'Sócio').map(x => x.nome), gerentes: lid.filter(x => x.cargo === 'Gerente').map(x => x.nome),
    contas: getDb().prepare("SELECT id, name FROM sf_accounts WHERE COALESCE(party_type,'')<>'PwC Organisation' ORDER BY name").all() };
}

// ---------------- escrita (modal Edit / New Opportunity) ----------------
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
export function salvarOpp(b) {
  const db = getDb();
  const lid = new Set(db.prepare('SELECT nome FROM colaboradores_lideranca').all().map(x => x.nome));
  const name = String(b.name || '').trim();
  if (!name) throw erro('Opportunity Name é obrigatório.');
  let accountId = Number(b.account_id) || null;
  if (!accountId && String(b.account_name || '').trim()) accountId = contaPorNome(String(b.account_name).trim()).id;
  if (!accountId || !db.prepare('SELECT id FROM sf_accounts WHERE id=?').get(accountId)) throw erro('Account Name é obrigatório.');
  if (b.lead && !lid.has(b.lead)) throw erro('Opportunity Lead deve ser um Sócio/Gerente da base oficial.');
  if (b.owner && !lid.has(b.owner)) throw erro('Opportunity Owner deve ser um Sócio/Gerente da base oficial.');
  let uid = String(b.opp_uid || '').trim();
  if (!uid) { do { uid = oppIdDe(name + '|' + Date.now() + Math.random()); } while (db.prepare('SELECT 1 FROM sf_opportunities WHERE opp_uid=?').get(uid)); }
  if (!/^[A-Za-z0-9]{18}$/.test(uid)) throw erro('Opportunity Unique ID deve ter 18 caracteres alfanuméricos.');
  const dup = db.prepare('SELECT id FROM sf_opportunities WHERE opp_uid=?').get(uid);
  if (dup && dup.id !== Number(b.id)) throw erro('Já existe uma oportunidade com este Opportunity Unique ID.');
  const stage = STAGES.includes(b.stage) ? b.stage : 'Identify';
  const reg = {
    opp_uid: uid, name, account_id: accountId, lead: b.lead || null, owner: b.owner || null,
    confidential: b.confidential === 'Yes' ? 'Yes' : 'No', strategic: b.strategic === 'Yes' ? 'Yes' : 'No',
    los: LOS_SF.includes(b.los) ? b.los : null, amount: Number(b.amount) || 0, stage,
    outcome_reason: OUTCOMES.includes(b.outcome_reason) ? b.outcome_reason : null,
    win_probability: b.win_probability !== '' && b.win_probability != null ? Math.max(0, Math.min(100, Number(b.win_probability))) : probDe(stage),
    close_date: isoDe(b.close_date) || null, territory: b.territory || 'Brazil',
    delivery_start: isoDe(b.delivery_start) || null, delivery_end: isoDe(b.delivery_end) || null,
    afs_status: b.afs_status || 'No associated AFS', acceptance_status: b.acceptance_status === 'Approved' ? 'Approved' : 'Pending',
    record_type: stage === 'Won' ? 'Closed Opportunity' : 'Open Opportunity', original_account: b.original_account || null,
    contracting_entity: b.contracting_entity || null
  };
  const tx = db.transaction(() => {
    let id = Number(b.id) || null;
    if (id) {
      if (!db.prepare('SELECT id FROM sf_opportunities WHERE id=?').get(id)) throw erro('Oportunidade não encontrada.', 404);
      db.prepare(`UPDATE sf_opportunities SET ${Object.keys(reg).map(k => k + '=@' + k).join(',')}, atualizado_em=@ts WHERE id=@id`).run({ ...reg, ts: nowBR(), id });
    } else {
      id = inserirOpp({ ...reg, origem: 'manual' });
    }
    if (Array.isArray(b.products)) {
      db.prepare('DELETE FROM sf_products WHERE opp_id=?').run(id);
      b.products.filter(p => p && String(p.name || '').trim()).forEach(p => db.prepare('INSERT INTO sf_products (opp_id,name,code,amount) VALUES (?,?,?,?)').run(id, String(p.name).trim(), String(p.code || '').trim(), Number(p.amount) || 0));
    }
    if (Array.isArray(b.team)) {
      db.prepare('DELETE FROM sf_team WHERE opp_id=?').run(id);
      b.team.filter(t => t && lid.has(t.member)).forEach(t => db.prepare('INSERT INTO sf_team (opp_id,member,role) VALUES (?,?,?)').run(id, t.member, t.role || 'Engagement Team Member'));
    }
    if (reg.stage === 'Won' && reg.acceptance_status === 'Approved')
      db.prepare("UPDATE projetos_peps SET pre_projeto=0, status_sap='LIB' WHERE opportunity_id=? AND pre_projeto=1").run(reg.opp_uid);
    return id;
  });
  return getOpp(tx());
}

// ---------------- Lightning Console: busca global, preferências, ações de registro ----------------
const norm = (v) => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Busca global categorizada (Opportunities / Accounts / People): cliente, projeto, ID 18, BP, sócio/gerente, filial.
export function buscaGlobal(q, limite = 6) {
  const s = norm(q).trim();
  if (s.length < 2) return { opportunities: [], accounts: [], people: [] };
  const db = getDb();
  const bpPorConta = {};
  db.prepare('SELECT nome, bp FROM clientes').all().forEach(c => { bpPorConta[nomeLimpo(c.nome)] = String(c.bp || ''); });
  const opps = listarOpps().filter(o => [o.name, o.account_name, o.opp_uid, o.lead, o.owner, o.contracting_entity, bpPorConta[o.account_name]].some(v => norm(v).includes(s)));
  const accs = db.prepare('SELECT * FROM sf_accounts ORDER BY name').all()
    .filter(a => [a.name, a.ultimate_parent, a.cnpj, a.city_state, bpPorConta[a.name]].some(v => norm(v).includes(s)))
    .map(a => ({ id: a.id, name: a.name, party_type: a.party_type, city_state: a.city_state, bp: bpPorConta[a.name] || '' }));
  const people = db.prepare('SELECT nome, cargo, los, escritorio, email FROM colaboradores_lideranca ORDER BY nome').all()
    .filter(p => [p.nome, p.email, p.escritorio].some(v => norm(v).includes(s)));
  return { opportunities: opps.slice(0, limite).map(o => ({ id: o.id, name: o.name, account_name: o.account_name, opp_uid: o.opp_uid, stage: o.stage })),
    accounts: accs.slice(0, limite), people: people.slice(0, limite), total: { opportunities: opps.length, accounts: accs.length, people: people.length } };
}

// Preferências do usuário do console (Follow, Favoritos, Itens vistos, tarefas concluídas) — persistidas no SQLite.
const TIPOS_PREF = ['follow', 'fav', 'recent', 'done'];
export function listarPrefs() {
  const out = { follow: [], fav: [], recent: [], done: [] };
  getDb().prepare('SELECT * FROM sf_prefs ORDER BY ts DESC').all().forEach(r => { if (out[r.tipo]) out[r.tipo].push({ chave: r.chave, valor: r.valor ? JSON.parse(r.valor) : null, ts: r.ts }); });
  return out;
}
export function salvarPref({ tipo, chave, on = true, valor = null }) {
  if (!TIPOS_PREF.includes(tipo) || !/^[^\x00-\x1f]{1,160}$/.test(String(chave || ''))) throw erro('Preferência inválida.');
  const db = getDb();
  if (on) db.prepare('INSERT INTO sf_prefs (tipo, chave, valor, ts) VALUES (?,?,?,?) ON CONFLICT(tipo, chave) DO UPDATE SET valor=excluded.valor, ts=excluded.ts')
    .run(tipo, chave, valor == null ? null : JSON.stringify(valor), new Date().toISOString());
  else db.prepare('DELETE FROM sf_prefs WHERE tipo=? AND chave=?').run(tipo, chave);
  if (tipo === 'recent') db.prepare("DELETE FROM sf_prefs WHERE tipo='recent' AND chave NOT IN (SELECT chave FROM sf_prefs WHERE tipo='recent' ORDER BY ts DESC LIMIT 20)").run();
  return listarPrefs();
}

// Change Owner (Opportunity Owner) — só Sócio/Gerente da base oficial.
export function mudarOwner(id, owner) {
  const db = getDb();
  if (!db.prepare('SELECT 1 FROM colaboradores_lideranca WHERE nome=?').get(owner)) throw erro('O novo Owner deve ser um Sócio/Gerente da base oficial.');
  const info = db.prepare('UPDATE sf_opportunities SET owner=?, atualizado_em=? WHERE id=?').run(owner, nowBR(), id);
  if (!info.changes) throw erro('Oportunidade não encontrada.', 404);
  return getOpp(id);
}

// Aprovação do Acceptance Summary (fila "My Approvals").
export function aprovarAcceptance(id) {
  const db = getDb();
  const o = db.prepare('SELECT * FROM sf_opportunities WHERE id=?').get(id);
  if (!o) throw erro('Oportunidade não encontrada.', 404);
  db.prepare("UPDATE sf_opportunities SET acceptance_status='Approved', atualizado_em=? WHERE id=?").run(nowBR(), id);
  if (o.stage === 'Won') db.prepare("UPDATE projetos_peps SET pre_projeto=0, status_sap='LIB' WHERE opportunity_id=? AND pre_projeto=1").run(o.opp_uid);
  return getOpp(id);
}

// Fila "My Approvals & Today's Tasks": Acceptance Summary pendente e Risk & Independence Review das oportunidades abertas.
export function minhasTarefas() {
  const db = getDb();
  const done = new Set(db.prepare("SELECT chave FROM sf_prefs WHERE tipo='done'").all().map(r => r.chave));
  const indep = {};
  db.prepare('SELECT nome, independence_status FROM clientes').all().forEach(c => { indep[nomeLimpo(c.nome)] = c.independence_status || 'Unrestricted'; });
  const hoje = new Date().toISOString().slice(0, 10);
  const menos = (iso, d) => { if (!iso) return ''; const x = new Date(iso + 'T12:00:00'); x.setDate(x.getDate() - d); return x.toISOString().slice(0, 10); };
  const out = [];
  listarOpps().forEach(o => {
    if (o.acceptance_status !== 'Approved') out.push({ chave: 'acc:' + o.id, tipo: 'Acceptance Summary', titulo: 'Approve Acceptance Summary', opp_id: o.id, opp: o.name, conta: o.account_name, account_id: o.account_id, prazo: o.close_date || '', status: o.acceptance_status || 'Pending' });
    if (o.stage !== 'Won') out.push({ chave: 'ri:' + o.id, tipo: 'Risk & Independence Review', titulo: 'Risk & Independence Review', opp_id: o.id, opp: o.name, conta: o.account_name, account_id: o.account_id, prazo: menos(o.close_date, 7), status: indep[o.account_name] || 'Unrestricted' });
  });
  return out.map(t => ({ ...t, concluida: done.has(t.chave), atrasada: !!t.prazo && t.prazo < hoje, hoje: t.prazo === hoje }))
    .sort((a, b) => (a.concluida - b.concluida) || String(a.prazo || '9').localeCompare(String(b.prazo || '9')));
}

// Card "Key Accounts & PwC Contracting Entities".
export const REGIOES_PWC = ['SP', 'Barueri', 'RJ', 'MG', 'PR', 'RS', 'DF', 'PE'];
export function contasChave() {
  const db = getDb();
  const clientes = db.prepare(`SELECT a.id, a.name, a.sector, a.city_state, COUNT(o.id) n_opps, COALESCE(SUM(o.amount),0) total
    FROM sf_accounts a JOIN sf_opportunities o ON o.account_id=a.id WHERE COALESCE(a.party_type,'')<>'PwC Organisation'
    GROUP BY a.id ORDER BY total DESC LIMIT 8`).all();
  const firmas = db.prepare("SELECT id, name, city_state, cnpj FROM sf_accounts WHERE party_type='PwC Organisation' ORDER BY name").all();
  const regioes = REGIOES_PWC.map(sg => {
    const f = FILIAIS_OFICIAIS.find(x => x.sigla === sg);
    const lista = firmas.filter(a => sg === 'SP' ? !/ - Filial /.test(a.name) : a.name.endsWith(' - Filial ' + (f ? f.cidade : sg)));
    return { sigla: sg, cidade: f ? f.cidade : sg, uf: f ? f.uf : '', entidades: lista.map(a => ({ id: a.id, name: a.name, cnpj: a.cnpj, n_opps: db.prepare('SELECT COUNT(*) n FROM sf_opportunities WHERE contracting_entity=?').get(a.name).n })) };
  });
  return { clientes, regioes };
}
