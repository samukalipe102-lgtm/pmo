// Seed inicial do banco (idempotente): popula sócios/gerentes/clientes/projetos/PEPs COMPLETOS.
// Todos os campos ricos (BP, indústria, município, contatos, OPP, valor, status SAP, vigência,
// horas) são DERIVADOS de forma determinística (server/derivados.js), para que o gerador de
// demandas, os tamborzinhos, a Pricing Tool e a Consulta SAP leiam SEMPRE os mesmos valores.
import { getDb } from './db.js';
import { CLIENTES, INDUSTRIAS, PROJETOS_SEED, PROSPECTS_ABERTURA } from './seed-data.js';
import { LIDERANCA, SOCIOS_LID, GERENTES_LID } from './lideranca-data.js';
import { entidadeDaEmpresa } from './escritorios-oficiais.js';
import { CATEGORIAS_PRICING } from './redistribuicao.js';
import {
  bpDe, numeroGEDe, contatosDe, centroCustoDe, oppIdDe, oppLineItemDe,
  oppNameDe, valorBrutoDe, statusSapDe, hashStr, corrigirCnpj, cnpjDe, enderecoFiscalDe, nomeGenerico, emailDeNome, dominioDe
} from './derivados.js';

const nowBR = () => new Date().toLocaleString('pt-BR');

// BP de 5 dígitos ÚNICO: parte do bpDe(nome) e, em colisão, avança deterministicamente até achar livre.
const _bpUsados = new Set();
function bpUnico(nome) {
  let n = Number(bpDe(nome));
  for (let t = 0; t < 90000; t++) {
    const cand = String(((n - 10000 + t) % 90000) + 10000);
    if (!_bpUsados.has(cand)) { _bpUsados.add(cand); return cand; }
  }
  return bpDe(nome);
}

// Horas iniciais (De) de referência por categoria (iguais às usadas na abertura em conclude.js).
const HORAS_INICIAIS = { 'Partner': 4, 'Associate Partner': 6, 'Director 2': 8, 'Director 1': 10, 'Senior Manager 2': 12, 'Senior Manager 1': 16, 'Manager 2': 24, 'Manager 1': 30, 'Senior Associate 2': 50, 'Senior Associate 1': 60, 'Associate 2': 80, 'Associate 1': 90, 'Administrativo/Specialist': 20, 'Intern/Aprendiz': 40 };

// Escolha DETERMINÍSTICA de um líder (por cargo) a partir de uma semente — nunca aleatória.
function liderPorSemente(cargo, seed) {
  const lista = cargo === 'Sócio' ? SOCIOS_LID : GERENTES_LID;
  return lista[hashStr(cargo + '|' + seed) % lista.length];
}

// Popula a FONTE ÚNICA (colaboradores_lideranca) e sincroniza as tabelas legadas socios/gerentes
// com EXATAMENTE os mesmos nomes/e-mails/escritórios da planilha oficial (idempotente).
export function seedPessoas() {
  const db = getDb();
  const insL = db.prepare(`INSERT INTO colaboradores_lideranca (nome,cargo,los,sub_los,escritorio,centro_custo,email,codigo)
    VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(nome) DO UPDATE SET codigo=excluded.codigo, cargo=excluded.cargo, los=excluded.los, sub_los=excluded.sub_los,
      escritorio=excluded.escritorio, centro_custo=excluded.centro_custo, email=excluded.email`);
  const upS = db.prepare(`INSERT INTO socios (nome,email,escritorio) VALUES (?,?,?)
    ON CONFLICT(nome) DO UPDATE SET email=excluded.email, escritorio=excluded.escritorio`);
  const upG = db.prepare(`INSERT INTO gerentes (nome,email,escritorio) VALUES (?,?,?)
    ON CONFLICT(nome) DO UPDATE SET email=excluded.email, escritorio=excluded.escritorio`);
  const tx = db.transaction(() => {
    LIDERANCA.forEach(p => {
      insL.run(p.nome, p.cargo, p.los, p.subLos, p.escritorio, p.centroCusto, p.email, p.codigo);
      if (p.cargo === 'Sócio') upS.run(p.nome, p.email, p.escritorio);
      else upG.run(p.nome, p.email, p.escritorio);
    });
    // EXCLUSIVIDADE: remove qualquer pessoa fora da planilha oficial (37 = SOC-01..18 + GER-01..19).
    const nomes = LIDERANCA.map(p => p.nome);
    const ph = nomes.map(() => '?').join(',');
    db.prepare(`DELETE FROM colaboradores_lideranca WHERE nome NOT IN (${ph})`).run(...nomes);
    db.prepare(`DELETE FROM socios WHERE nome NOT IN (${ph})`).run(...nomes);
    db.prepare(`DELETE FROM gerentes WHERE nome NOT IN (${ph})`).run(...nomes);
  });
  tx();
}

// Município/UF de um escritório oficial "PREFIXO SIGLA" (para o campo Município Pagador).
function municipioDoEscritorio(escritorio) {
  const sig = String(escritorio || '').trim().split(/\s+/).pop();
  const mapa = {
    SP: 'São Paulo - SP', RJ: 'Rio de Janeiro - RJ', MG: 'Belo Horizonte - MG', PR: 'Curitiba - PR',
    RS: 'Porto Alegre - RS', DF: 'Brasília - DF', PE: 'Recife - PE', BA: 'Salvador - BA',
    GO: 'Goiânia - GO', SC: 'Florianópolis - SC', Campinas: 'Campinas - SP',
    'Ribeirão Preto': 'Ribeirão Preto - SP', Sorocaba: 'Sorocaba - SP', SJC: 'São José dos Campos - SP', Maringá: 'Maringá - PR'
  };
  return mapa[sig] || 'São Paulo - SP';
}

// Grava um CLIENTE completo (determinístico). Idempotente: completa só o que estiver vazio.
function persistirCliente(db, c) {
  const ind = INDUSTRIAS[c.ind] || INDUSTRIAS[0];
  const soc = liderPorSemente('Sócio', c.nome), ger = liderPorSemente('Gerente', c.nome);
  const ct = contatosDe(c.nome);
  // ~15% dos clientes são multinacionais (inter-territory): Cliente Network DIFERE da Razão Social.
  const ehMultinacional = (hashStr('net|' + c.nome) % 100) < 15;
  const clienteNetwork = ehMultinacional
    ? `${String(c.nome).split(/\s+/)[0]} Global ${['Inc.', 'Ltd.', 'GmbH', 'Corp.', 'Holdings'][hashStr('gn|' + c.nome) % 5]}`
    : c.nome;
  const campos = {
    cnpj: c.cnpj,
    grupo_economico: c.grupo,
    socio: soc.nome,
    gerente: ger.nome,
    los: soc.los,
    escritorio: soc.escritorio,
    bp: bpUnico(c.nome),
    cliente_network: clienteNetwork,
    numero_grupo_economico: numeroGEDe(c.grupo),
    industria_cod: ind.cod,
    industria_desc: ind.desc,
    municipio_pagador: municipioDoEscritorio(soc.escritorio),
    contato_nome: ct.contatoNome,
    contato_email: ct.contatoEmail,
    ap_email: ct.apEmail,
    ap_telefone: ct.apTelefone
  };
  const ex = db.prepare('SELECT * FROM clientes WHERE nome = ?').get(c.nome);
  if (!ex) {
    db.prepare(`INSERT INTO clientes (nome,cnpj,grupo_economico,socio,gerente,los,escritorio,bp,cliente_network,numero_grupo_economico,industria_cod,industria_desc,municipio_pagador,contato_nome,contato_email,ap_email,ap_telefone,criado_em)
      VALUES (@nome,@cnpj,@grupo_economico,@socio,@gerente,@los,@escritorio,@bp,@cliente_network,@numero_grupo_economico,@industria_cod,@industria_desc,@municipio_pagador,@contato_nome,@contato_email,@ap_email,@ap_telefone,@criado_em)`)
      .run({ nome: c.nome, ...campos, criado_em: nowBR() });
  } else {
    const sets = []; const vals = {};
    for (const [k, v] of Object.entries(campos)) { if (v != null && v !== '' && (ex[k] == null || ex[k] === '')) { sets.push(`${k}=@${k}`); vals[k] = v; } }
    if (sets.length) db.prepare(`UPDATE clientes SET ${sets.join(',')} WHERE id=@id`).run({ ...vals, id: ex.id });
  }
}

// Cria o registro de Pricing Tool (horas_json das 14 categorias) para um PEP — horas REAIS por PEP.
function seedPricingDoPep(db, { pep, cliente, los, subLos, escritorio, empresaRotulo, opp, valor, socio, gerente }) {
  const ja = db.prepare("SELECT id FROM pricing WHERE data LIKE ? LIMIT 1").get('%"codigoProjetoPrincipal":"' + pep + '"%');
  if (ja) return ja.id;
  const horas_json = CATEGORIAS_PRICING.map(c => {
    const h = HORAS_INICIAIS[c.categoria] || 0;
    return { categoria: c.categoria, horas: h, rate_custo: c.custo, rate_venda: c.venda, custo_total: Math.round(h * c.custo * 100) / 100, honorario_linha: Math.round(h * c.venda * 100) / 100 };
  });
  const totalHoras = horas_json.reduce((s, r) => s + r.horas, 0);
  const honorarioBruto = horas_json.reduce((s, r) => s + r.honorario_linha, 0);
  const data = {
    clientePwcBrasil: cliente, codigoProjetoPrincipal: pep,
    empresaContratada: empresaRotulo, escritorioContratado: escritorio,
    los, subLos, opportunityId: opp, perfil: 'PC',
    valorProposta: valor || honorarioBruto,
    socioProjeto: socio, gerenteProjeto: gerente,
    horas_json, totalHoras, honorarioBruto, taxaMedia: totalHoras > 0 ? honorarioBruto / totalHoras : 0,
    parcelas: [], somaPercentual: 0
  };
  const info = db.prepare('INSERT INTO pricing (protocolo,status,data,criado_em,atualizado_em) VALUES (?,?,?,?,?)')
    .run(null, 'Aprovada', JSON.stringify(data), nowBR(), nowBR());
  return info.lastInsertRowid;
}

// Normaliza o cadastro de clientes a cada inicialização (idempotente):
// - CNPJ com dígitos verificadores corretos (mantém raiz/ordem) em clientes E projetos_peps;
// - clientes do CATÁLOGO DEMO (seed-data) recebem endereço/CEP/IM e contatos/indústria quando faltarem.
//   Clientes digitados pelo operador nunca recebem dados gerados.
export function normalizarClientes() {
  const db = getDb();
  const catalogo = new Map(CLIENTES.concat(PROSPECTS_ABERTURA || []).map(c => [c.nome, c]));
  const tx = db.transaction(() => {
    for (const c of db.prepare('SELECT * FROM clientes').all()) {
      const up = {};
      if (c.cnpj) { const ok = corrigirCnpj(c.cnpj); if (ok && ok !== c.cnpj) up.cnpj = ok; }
      const cat = catalogo.get(c.nome);
      if (cat) {
        if (!c.cnpj) up.cnpj = corrigirCnpj(cat.cnpj) || cnpjDe(c.nome);
        const ef = enderecoFiscalDe(c.nome);
        if (!c.endereco) up.endereco = ef.endereco;
        if (!c.cep) up.cep = ef.cep;
        if (!c.inscricao_municipal) up.inscricao_municipal = ef.inscricaoMunicipal;
        if (!c.grupo_economico && cat.grupo) up.grupo_economico = cat.grupo;
        if (!c.numero_grupo_economico && (c.grupo_economico || cat.grupo)) up.numero_grupo_economico = numeroGEDe(c.grupo_economico || cat.grupo);
        const ind = INDUSTRIAS[cat.ind] || null;
        if (!c.industria_cod && ind) up.industria_cod = ind.cod;
        if (!c.industria_desc && ind) up.industria_desc = ind.desc;
        const ct = contatosDe(c.nome);
        if (!c.contato_nome) up.contato_nome = ct.contatoNome;
        if (!c.contato_email) up.contato_email = ct.contatoEmail;
        if (!c.ap_email) up.ap_email = ct.apEmail;
        if (!c.ap_telefone) up.ap_telefone = ct.apTelefone;
        if (!c.bp) up.bp = bpDe(c.nome);
      }
      const ks = Object.keys(up);
      if (ks.length) db.prepare(`UPDATE clientes SET ${ks.map(k => k + '=@' + k).join(',')} WHERE id=@id`).run({ ...up, id: c.id });
    }
    for (const p of db.prepare("SELECT id, cnpj FROM projetos_peps WHERE cnpj IS NOT NULL AND cnpj<>''").all()) {
      const ok = corrigirCnpj(p.cnpj); if (ok && ok !== p.cnpj) db.prepare('UPDATE projetos_peps SET cnpj=? WHERE id=?').run(ok, p.id);
    }
  });
  tx();
}

// Garante Contato Principal e Responsável Financeiro com NOMES REAIS e DISTINTOS por cliente,
// únicos na base. Substitui nomes genéricos ("Contato 57084", "Financeiro Omega"...).
// - todos os clientes: troca nomes genéricos/duplicados;
// - clientes do catálogo demo ou cadastrados automaticamente (force): preenche o que faltar.
// Nomes digitados pelo operador nunca são sobrescritos.
export function garantirContatosReais({ nome, force } = {}) {
  const db = getDb();
  const catalogo = new Set(CLIENTES.concat(PROSPECTS_ABERTURA || []).map(c => c.nome));
  const todos = db.prepare('SELECT id, nome, contato_nome, contato_email, ap_nome FROM clientes ORDER BY id').all();
  const usados = new Set();
  const alvos = [];
  for (const c of todos) {
    const precisaC = nomeGenerico(c.contato_nome) || usados.has(c.contato_nome);
    if (!precisaC) usados.add(c.contato_nome);
    const precisaA = (c.ap_nome ? (nomeGenerico(c.ap_nome) || usados.has(c.ap_nome) || c.ap_nome === c.contato_nome) : true);
    if (!precisaA) usados.add(c.ap_nome);
    if ((precisaC || precisaA) && (!nome || c.nome === nome)) alvos.push({ c, precisaC, precisaA });
  }
  const tx = db.transaction(() => {
    for (const { c, precisaC, precisaA } of alvos) {
      const autoriza = force || catalogo.has(c.nome) || nomeGenerico(c.contato_nome) || (c.ap_nome && nomeGenerico(c.ap_nome));
      if (!autoriza) continue;
      const ct = contatosDe(c.nome, usados);
      const up = {};
      if (precisaC) {
        up.contato_nome = ct.contatoNome;
        if (!c.contato_email || /^contato@/i.test(c.contato_email)) up.contato_email = emailDeNome(ct.contatoNome, dominioDe(c.nome));
      }
      if (precisaA) up.ap_nome = (up.contato_nome || c.contato_nome) === ct.apNome ? ct.contatoNome : ct.apNome;
      const ks = Object.keys(up);
      if (!ks.length) continue;
      db.prepare(`UPDATE clientes SET ${ks.map(k => k + '=@' + k).join(',')} WHERE id=@id`).run({ ...up, id: c.id });
      if (up.contato_nome) db.prepare('UPDATE projetos_peps SET contato_nome=?, contato_email=? WHERE cliente=? AND (contato_nome IS NULL OR contato_nome LIKE \'Contato %\' OR contato_nome LIKE \'Financeiro %\')')
        .run(up.contato_nome, up.contato_email || c.contato_email, c.nome);
    }
  });
  tx();
}

// Governança (catálogo demo): status de independência e exigência de PO, quando ainda não definidos.
export function seedGovernanca() {
  const db = getDb();
  // PEPs do catálogo demo ainda sem apontamento: horas apontadas (40-95% do orçado), faturado parcial
  // e data do último faturamento variada, para o Controle de WIP & Aging ter cenários reais de aging.
  const demo = db.prepare("SELECT p.id, p.codigo, p.valor_bruto, p.pricing_tool_id FROM projetos_peps p WHERE p.protocolo IS NULL AND p.tipo LIKE 'pep%' AND COALESCE(p.horas_realizadas,0)=0 AND COALESCE(p.faturado_acumulado,0)=0 AND p.ultimo_faturamento_em IS NULL").all();
  db.transaction(() => demo.forEach((p, i) => {
    const h = hashStr('wip|' + p.codigo);
    const pr = p.pricing_tool_id ? db.prepare('SELECT data FROM pricing WHERE id=?').get(p.pricing_tool_id) : null;
    let orcH = 0; try { orcH = (JSON.parse(pr.data).horas_json || []).reduce((a, x) => a + (Number(x.horas) || 0), 0); } catch (_) {}
    // Cenários: 0/4 faturamento normal, 1 estouro parcial (WIP > saldo), 2 contrato 100% faturado, 3 aging > 90 dias.
    const CEN = [{ burn: 0.4 + (h % 56) / 100, fat: 0.15 + (h % 30) / 100, dias: 12 }, { burn: 1.25, fat: 0.85, dias: 45 }, { burn: 1.12, fat: 1, dias: 64 },
      { burn: 0.6, fat: 0.3, dias: 130 }, { burn: 0.4 + (h % 56) / 100, fat: 0.15 + (h % 30) / 100, dias: 25 }];
    const cen = CEN[i % CEN.length];
    const burn = cen.burn;
    const fat = Math.round((Number(p.valor_bruto) || 0) * cen.fat / 100) * 100;
    const dt = new Date(Date.now() - cen.dias * 86400000).toISOString().slice(0, 10);
    db.prepare('UPDATE projetos_peps SET horas_realizadas=?, faturado_acumulado=?, ultimo_faturamento_em=? WHERE id=?').run(Math.round(orcH * burn), fat, dt, p.id);
  }))();
  const catalogo = new Set(CLIENTES.map(c => c.nome));
  db.transaction(() => {
    db.prepare('SELECT id, nome, independence_status, exige_po FROM clientes').all().forEach(c => {
      const up = {};
      const h = hashStr('gov|' + c.nome);
      if (!c.independence_status) up.independence_status = !catalogo.has(c.nome) ? 'Unrestricted' : (h % 7 === 0 ? 'Restricted - Audit Client' : (h % 13 === 5 ? 'SEC Restricted' : 'Unrestricted'));
      if (c.exige_po == null) {
        const exige = catalogo.has(c.nome) && h % 4 === 1;
        up.exige_po = exige ? 1 : 0;
        if (exige) up.numero_po_padrao = '4500' + String(hashStr('po|' + c.nome) % 1000000).padStart(6, '0');
      }
      const ks = Object.keys(up);
      if (ks.length) db.prepare(`UPDATE clientes SET ${ks.map(k => k + '=@' + k).join(',')} WHERE id=@id`).run({ ...up, id: c.id });
    });
  })();
}

export function seedBase() {
  const db = getDb();
  seedPessoas(); // catálogo fixo de pessoas sempre garantido
  try { normalizarClientes(); } catch (e) { console.error('[seed] normalizarClientes', e.message); }
  const jaTem = db.prepare('SELECT COUNT(*) c FROM projetos_peps').get().c;
  if (jaTem > 0) return; // já populado (não duplica)

  const insPep = db.prepare(`INSERT OR IGNORE INTO projetos_peps
    (codigo,tipo,projeto_pai,cliente,socio,gerente,centro_custo,escritorio,empresa,los,sub_los,situacao,protocolo,
     cnpj,bp,grupo_economico,opportunity_id,opp_line_item,valor_bruto,nome_projeto,status_sap,
     vigencia_inicio,vigencia_fim,contato_nome,contato_email,contato_telefone,financeiro_email,
     pricing_tool_id,faturado_acumulado,horas_realizadas,criado_em)
    VALUES (@codigo,@tipo,@projeto_pai,@cliente,@socio,@gerente,@centro_custo,@escritorio,@empresa,@los,@sub_los,'Ativo',NULL,
     @cnpj,@bp,@grupo_economico,@opportunity_id,@opp_line_item,@valor_bruto,@nome_projeto,@status_sap,
     @vigencia_inicio,@vigencia_fim,@contato_nome,@contato_email,@contato_telefone,@financeiro_email,
     @pricing_tool_id,@faturado_acumulado,@horas_realizadas,@criado_em)`);

  const tx = db.transaction(() => {
    // 1) Clientes COMPLETOS (fonte dos tamborzinhos e da cascata da Pricing).
    CLIENTES.forEach(c => persistirCliente(db, c));

    // 2) Projetos/PEPs COMPLETOS, vinculados a um cliente REAL (nunca sorteado).
    PROJETOS_SEED.forEach(p => {
      const cli = CLIENTES.find(x => x.nome === p.cliente) || CLIENTES[0];
      const cliRow = db.prepare('SELECT * FROM clientes WHERE nome=?').get(cli.nome) || {};
      const soc = liderPorSemente('Sócio', cli.nome), ger = liderPorSemente('Gerente', cli.nome);
      const ent = entidadeDaEmpresa(p.empresa);
      const empresaRotulo = ent ? `${ent.codigo} - ${ent.nome}` : p.empresa;
      const los = soc.los, subLos = soc.subLos;
      const opp = oppIdDe(p.pep), oppLine = oppLineItemDe(p.pep);
      const valor = valorBrutoDe(p.pep);
      const nomeProj = oppNameDe(cli.nome, los, subLos, p.fy);
      const ini = `${p.fy - 1}-12-01`, fim = `${p.fy}-11-30`;
      const ct = contatosDe(cli.nome);
      // Horas reais do PEP (Pricing Tool) — cria o registro e amarra pelo pricing_tool_id.
      const pricingId = seedPricingDoPep(db, { pep: p.pep, cliente: cli.nome, los, subLos, escritorio: p.filial, empresaRotulo, opp, valor, socio: soc.nome, gerente: ger.nome });
      const base = {
        cliente: cli.nome, socio: soc.nome, gerente: ger.nome,
        centro_custo: cliRow.centro_custo || centroCustoDe(cli.nome), escritorio: p.filial, empresa: p.empresa,
        los, sub_los: subLos, cnpj: cli.cnpj, bp: bpDe(cli.nome), grupo_economico: cli.grupo,
        opportunity_id: opp, opp_line_item: oppLine, valor_bruto: valor, nome_projeto: nomeProj,
        status_sap: statusSapDe(p.pep), vigencia_inicio: ini, vigencia_fim: fim,
        contato_nome: ct.contatoNome, contato_email: ct.contatoEmail, contato_telefone: ct.contatoTelefone, financeiro_email: ct.apEmail,
        pricing_tool_id: pricingId, faturado_acumulado: 0, horas_realizadas: 0, criado_em: nowBR()
      };
      insPep.run({ codigo: p.projeto, tipo: 'projeto', projeto_pai: null, ...base });
      insPep.run({ codigo: p.pep, tipo: 'pep_principal', projeto_pai: p.projeto, ...base });
    });
  });
  tx();
}

// Garante que um cliente de uma demanda esteja na base COMPLETO (auto-cadastro contínuo).
export function garantirCliente(c) {
  const db = getDb();
  if (!c || !c.nome) return;
  const ex = db.prepare('SELECT id FROM clientes WHERE nome = ?').get(c.nome);
  if (ex) return;
  const ct = contatosDe(c.nome);
  db.prepare(`INSERT INTO clientes (nome,cnpj,grupo_economico,socio,gerente,los,escritorio,bp,cliente_network,numero_grupo_economico,contato_nome,contato_email,ap_email,ap_telefone,criado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    c.nome, c.cnpj || null, c.grupo || null, c.socio || null, c.gerente || null, c.los || 'TAX', c.escritorio || 'PWCSC SP',
    c.bp || bpDe(c.nome), c.clienteNetwork || c.nome, numeroGEDe(c.grupo), ct.contatoNome, ct.contatoEmail, ct.apEmail, ct.apTelefone, nowBR());
  // cadastro AUTOMÁTICO: contatos reais, distintos e únicos na base + governança padrão
  garantirContatosReais({ nome: c.nome, force: true });
  db.prepare("UPDATE clientes SET independence_status=COALESCE(independence_status,'Unrestricted'), exige_po=COALESCE(exige_po,0) WHERE nome=?").run(c.nome);
}
