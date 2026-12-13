// Monta a demanda (e-mail do Gerente/Sócio) de cada serviço: corpo completo + MÚLTIPLOS
// anexos PDF reais exigidos por serviço. Conteúdo gerado por template local humanizado (sem IA).
import { getService } from './catalog.js';
import { gerarCorpoDemanda, randomActors } from './ai.js';
import * as docs from './pdf/docs.js';
import { gerarNfsePdf } from './pdf/nfse.js';
import { prestadorPara } from './empresas.js';
import { normalizarEscritorio, parseEscritorio, ESCRITORIOS_OFICIAIS, entidadeDaEmpresa } from './escritorios-oficiais.js';
import { planejarRedistribuicao, horasAtuaisDoPricing } from './redistribuicao.js';
import { getDb, nextSequence } from './db.js';
import { garantirCliente } from './seed.js';
import { INDUSTRIAS, PROSPECTS_ABERTURA, pick, pickSemRepetir } from './seed-data.js';
import { emailDe as emailLideranca } from './lideranca-data.js';
import { montarPricingDemanda } from './pricing-demanda.js';
import { tomadorNfse } from './cliente-cadastro.js';
import { registrarOppDaDemanda } from './salesforce.js';
import { termoDaDemanda } from './termo-aditivo.js';
import { gerarTermoAditivoPdf } from './pdf/termo-aditivo.js';
import {
  bpDe as bpDeriv, numeroGEDe, contatosDe, centroCustoDe, oppIdDe, oppLineItemDe,
  oppNameDe, salesforceLinkDe, valorBrutoDe, statusSapDe, corrigirCnpj
} from './derivados.js';

// Link oficial da Oportunidade no Salesforce Lightning.
const salesforceLink = salesforceLinkDe;

// Cidade - UF real de um escritório (reconhece o formato oficial "PWCRV SP" e os legados).
function filialComUf(f) {
  const p = parseEscritorio(f);
  if (p) return p.cidadeUf;
  return (/-\s*[A-Z]{2}$/.test(String(f || '')) ? f : (f ? f + ' - SP' : 'São Paulo - SP'));
}
// Escritório no formato OFICIAL "PREFIXO SIGLA", coerente com a empresa contratada.
function escritorioOficial(f, empresa) {
  const norm = normalizarEscritorio(f, empresa);
  return norm || (ESCRITORIOS_OFICIAIS[0] && ESCRITORIOS_OFICIAIS[0].escritorio) || 'PWCSC SP';
}
function empresaDoCodigo(codigo) { const m = String(codigo || '').match(/^(?:PC|PI)\.(\d{3})\./); return m ? '0' + m[1] : null; }

// ---- Leitura de PESSOAS da FONTE ÚNICA (colaboradores_lideranca): registro COMPLETO ----
// Retorna { nome, cargo, los, sub_los, escritorio, centro_custo, email } — nunca só o nome.
function liderRow(nome) {
  if (!nome) return null;
  return getDb().prepare('SELECT * FROM colaboradores_lideranca WHERE nome = ?').get(nome) || null;
}
function liderancaPorCargo(cargo) {
  return getDb().prepare('SELECT * FROM colaboradores_lideranca WHERE cargo = ? ORDER BY nome').all(cargo);
}
// Sorteia (sem repetir os últimos 5) um Sócio/Gerente COMPLETO de colaboradores_lideranca.
function pickSocioRow() {
  const l = liderancaPorCargo('Sócio');
  return l.length ? pickSemRepetir('socio', l) : null;
}
function socioParDe(g) {
  if (!g) return null;
  const socios = liderancaPorCargo('Sócio');
  return socios.find(s => s.centro_custo && s.centro_custo === g.centro_custo)
    || socios.find(s => s.los === g.los && s.sub_los === g.sub_los)
    || null;
}
function pickGerenteRow() {
  const l = liderancaPorCargo('Gerente');
  return l.length ? pickSemRepetir('gerente', l) : null;
}

// Cliente COMPLETO do banco por nome (todos os campos cadastrais).
function clienteRow(nome) {
  if (!nome) return null;
  return getDb().prepare('SELECT * FROM clientes WHERE nome = ?').get(nome) || null;
}
// Cliente do banco SEM Projeto/PEP ativo (candidato a ABERTURA 01/02), sorteado sem repetir.
function clienteSemPepAtivo() {
  const db = getDb();
  const rows = db.prepare(`SELECT c.* FROM clientes c
    WHERE NOT EXISTS (SELECT 1 FROM projetos_peps p WHERE p.cliente = c.nome AND p.situacao='Ativo')
    ORDER BY c.nome`).all();
  if (rows.length) return pickSemRepetir('cliente', rows);
  // Se todos já têm PEP ativo, usa qualquer cliente do banco (ainda 100% do banco).
  const todos = db.prepare('SELECT * FROM clientes ORDER BY nome').all();
  return todos.length ? pickSemRepetir('cliente', todos) : null;
}

// PROSPECT de abertura (cliente NOVO, fora do banco) — sorteado do catálogo externo PROSPECTS_ABERTURA.
// Monta uma linha "estilo cliente" com os dados do catálogo + derivações determinísticas (BP/contatos),
// SEM inserir nada no banco (a tabela `clientes` só recebe o registro quando o operador salvar).
// Nomes de contato já atribuídos a clientes da base (para não repetir em prospects).
function contatosEmUso() {
  const s = new Set();
  getDb().prepare('SELECT contato_nome, ap_nome FROM clientes').all().forEach(r => { if (r.contato_nome) s.add(r.contato_nome); if (r.ap_nome) s.add(r.ap_nome); });
  return s;
}
function prospectAbertura() {
  if (!PROSPECTS_ABERTURA || !PROSPECTS_ABERTURA.length) return null;
  const p = pickSemRepetir('cliente', PROSPECTS_ABERTURA);
  const ind = INDUSTRIAS[p.ind] || INDUSTRIAS[0];
  const ct = contatosDe(p.nome, contatosEmUso());
  return {
    nome: p.nome, cnpj: corrigirCnpj(p.cnpj) || p.cnpj, grupo_economico: p.grupo,
    bp: bpDeriv(p.nome), cliente_network: p.nome, numero_grupo_economico: numeroGEDe(p.grupo),
    industria_cod: ind.cod, industria_desc: ind.desc,
    contato_nome: ct.contatoNome, contato_email: ct.contatoEmail, ap_nome: ct.apNome, ap_email: ct.apEmail, ap_telefone: ct.apTelefone,
    los: null, escritorio: null, socio: null, gerente: null,
    __prospect: true
  };
}

// Horas atuais (por macro-categoria) a partir do horas_json de uma Pricing Tool do mesmo cliente/PEP.
// Devolve null quando não há Pricing com grade de horas (o plano usa então valores de referência).
function horasDoPricingDoPep(pep, cliente) {
  try {
    const db = getDb();
    const rows = db.prepare('SELECT data FROM pricing ORDER BY id DESC LIMIT 50').all();
    for (const r of rows) {
      let d; try { d = JSON.parse(r.data || '{}'); } catch { continue; }
      const casaPep = pep && (d.codigoProjetoPrincipal === pep || (d.pep && d.pep === pep) || (d.chamadoBsFinancas && String(pep).includes(String(d.chamadoBsFinancas))));
      const casaCli = cliente && d.clientePwcBrasil && String(d.clientePwcBrasil).toLowerCase() === String(cliente).toLowerCase();
      if ((casaPep || casaCli) && Array.isArray(d.horas_json) && d.horas_json.some(x => Number(x.horas) > 0)) {
        return horasAtuaisDoPricing(d.horas_json);
      }
    }
  } catch (_) { /* silencioso */ }
  return null;
}

// Horas por categoria lidas da Pricing Tool do PEP (Seção 5). Fallback = horas iniciais de referência,
// NUNCA aleatório. Devolve um mapa { categoria: horas } com as 14 categorias reais.
const HORAS_REFERENCIA = { 'Partner': 4, 'Associate Partner': 6, 'Director 2': 8, 'Director 1': 10, 'Senior Manager 2': 12, 'Senior Manager 1': 16, 'Manager 2': 24, 'Manager 1': 30, 'Senior Associate 2': 50, 'Senior Associate 1': 60, 'Associate 2': 80, 'Associate 1': 90, 'Administrativo/Specialist': 20, 'Intern/Aprendiz': 40 };
function horasDaPricing(pep, cliente) {
  const m = horasDoPricingDoPep(pep, cliente);
  if (m && Object.keys(m).length) return m;
  return { ...HORAS_REFERENCIA };
}

// Reaproveita projetos/PEPs já cadastrados (fallback genérico), com o CLIENTE real anexado.
function pickExistingProjeto() {
  const db = getDb();
  const row = db.prepare("SELECT * FROM projetos_peps WHERE situacao='Ativo' ORDER BY RANDOM() LIMIT 1").get();
  return row || null;
}

// Serviços que operam sobre um Projeto/PEP JÁ EXISTENTE (fonte única = tabela projetos_peps).
// Para esses, TODOS os dados (cliente/BP/CNPJ/OPP/valor/sócio/gerente/entity/filial) vêm do MESMO registro.
// 11 = Encerramento (exige PEP Ativo); 12 = Reabertura (exige PEP Encerrado).
const SERVICOS_SOBRE_EXISTENTE = new Set([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

// Pega um Projeto/PEP da base com a SITUAÇÃO exigida, priorizando PEP (-B.) que o operador abriu.
// situacao: 'Ativo' (padrão) ou 'Encerrado' (apenas reabertura/14-no-mapa = serviço 12 real).
function pickProjetoCompleto(situacao = 'Ativo') {
  const db = getDb();
  // Prioriza PEPs do OPERADOR (protocolo != null), mas SORTEIA entre os elegíveis para NÃO repetir
  // sempre os mesmos 2-3 (RANDOM()). Evita o bug de puxar sempre o PC.008.0004126/0004127.
  const q = (where) => db.prepare(`SELECT * FROM projetos_peps WHERE situacao=? AND ${where} ORDER BY (protocolo IS NOT NULL) DESC, RANDOM() LIMIT 1`);
  const row = q("codigo LIKE '%-B.%'").get(situacao) || q("1=1").get(situacao);
  if (!row) return null;
  const cliRow = row.cliente ? db.prepare('SELECT * FROM clientes WHERE nome = ?').get(row.cliente) : null;
  return { pep: row, cliente: cliRow };
}

// BP estável de 5 dígitos derivado do nome do cliente (fonte única = server/derivados.js).
const bpDe = bpDeriv;
function rotuloEmpresa(cod) {
  const ent = entidadeDaEmpresa(cod);
  if (ent) return `${ent.codigo} - ${ent.nome}`;
  return cod ? cod + ' - PricewaterhouseCoopers Serviços Profissionais Ltda.' : '0008 - PricewaterhouseCoopers Serviços Profissionais Ltda.';
}

// Hash determinístico simples (para os poucos campos operacionais sem coluna no banco).
function hashDemanda(s) { let h = 0; s = String(s || ''); for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; } return Math.abs(h); }

// Código da Empresa Contratada a partir do escritório oficial "PREFIXO SIGLA" do cliente.
function empresaDoEscritorioRotulo(escritorio) {
  const p = parseEscritorio(escritorio);
  if (p && p.empresaCodigo) return p.empresaCodigo;
  const ent = entidadeDaEmpresa(escritorio);
  return ent ? ent.codigo : '0008';
}

// Function/área (coluna "Function") a partir da LoS/Sub-LoS — coerente com o portal (p/ e-mail).
function funcaoDaSubLos(los, subLos) {
  const sl = String(subLos || '').toUpperCase(); const l = String(los || '').toUpperCase();
  if (/DEALS/.test(sl)) return 'Deals';
  if (/AUDIT/.test(sl)) return 'Assurance';
  if (/RISK/.test(sl)) return 'Risk Assurance';
  if (/CONSULT/.test(sl)) return 'Consulting';
  if (/TAX|TLS|LEGAL|TRS/.test(sl)) return 'Tax';
  if (l === 'ASSURANCE') return 'Assurance';
  if (l === 'TAX') return 'Tax';
  if (l === 'ADVISORY') return 'Advisory';
  if (l === 'IFS') return 'IFS';
  return '-';
}

// Código de serviço (LC 116) coerente com a LoS/Sub-LoS (determinístico, nunca sorteado).
function codigoServicoDaLos(los, subLos) {
  const sl = String(subLos || '').toUpperCase(); const l = String(los || '').toUpperCase();
  if (/AUDIT/.test(sl) || l === 'ASSURANCE') return '17.19 - Contabilidade, auditoria, guarda-livros e congêneres';
  if (/TLS|LEGAL/.test(sl)) return '17.14 - Advocacia';
  if (/TAX|TRS|M&A/.test(sl) || l === 'TAX') return '17.01 - Assessoria ou consultoria de qualquer natureza';
  if (/TECH|CYBER|IT/.test(sl)) return '01.07 - Suporte técnico em informática';
  return '17.01 - Assessoria ou consultoria de qualquer natureza';
}

export async function gerarDemanda(servicoId, opts = {}) {
  const servico = getService(servicoId);
  if (!servico) throw new Error('Serviço inválido');
  const a = randomActors();

  // ------- Fonte única da verdade para serviços sobre Projeto/PEP existente -------
  // Encerramento (11) consome PEP Ativo; Reabertura (12) consome PEP Encerrado; demais, Ativo.
  const situacaoExigida = servicoId === 12 ? 'Encerrado' : 'Ativo';
  let fonte = null; // { pep: row, cliente: row }
  if (opts.pepCodigo) {
    // Demanda sobre um PEP ESPECÍFICO (ex.: resposta do gerente a uma notificação de WIP no Teams).
    const row = getDb().prepare('SELECT * FROM projetos_peps WHERE codigo=?').get(opts.pepCodigo);
    if (!row) throw new Error('PEP não encontrado: ' + opts.pepCodigo);
    fonte = { pep: row, cliente: row.cliente ? getDb().prepare('SELECT * FROM clientes WHERE nome=?').get(row.cliente) : null };
  } else if (SERVICOS_SOBRE_EXISTENTE.has(servicoId)) fonte = pickProjetoCompleto(situacaoExigida);

  // ABERTURAS (01/02): sempre CLIENTE NOVO único; nunca herda projeto/PEP antigo.
  const ehAbertura = servicoId === 1 || servicoId === 2;
  let cli, socio, gerente, ind, empresa, filial, existente, projetoBase, pepCompleto, bpCliente;
  let oppIdFixo = null, oppLineFixo = null, valorBrutoFixo = null; // vínculo exato da OPP (pós-abertura)
  let contatosFonte = null; // contatos reais da fonte (pós-abertura)

  // Semente determinística da demanda (para os poucos campos operacionais sem coluna no banco —
  // moeda/parcelas/prazo/flags da Pricing). NUNCA aleatório: deriva do PEP/cliente.
  let seedDet = '';

  if (fonte && fonte.pep) {
    // TODOS os dados vêm do MESMO registro persistido (vínculo 1-para-1, sem sortear nada).
    const p = fonte.pep;
    const cliRow = fonte.cliente || clienteRow(p.cliente) || {};
    projetoBase = String(p.codigo).split(/-[BI]\./)[0];
    pepCompleto = /-[BI]\./.test(String(p.codigo)) ? p.codigo : `${projetoBase}-B.001`;
    cli = {
      nome: p.cliente,
      cnpj: p.cnpj || cliRow.cnpj || '',
      grupo: p.grupo_economico || cliRow.grupo_economico || '',
      row: cliRow
    };
    socio = p.socio || cliRow.socio;
    gerente = p.gerente || cliRow.gerente;
    empresa = { codigo: p.empresa || '0008', rotulo: rotuloEmpresa(p.empresa || '0008') }; // código REAL do banco
    filial = p.escritorio || cliRow.escritorio || 'PWCSC SP';
    bpCliente = p.bp || cliRow.bp || bpDe(p.cliente);
    // Vínculo EXATO da OPP e do valor (lidos do PEP).
    oppIdFixo = p.opportunity_id || null;
    oppLineFixo = p.opp_line_item || null;
    valorBrutoFixo = (p.valor_bruto != null) ? Number(p.valor_bruto) : null;
    contatosFonte = { contatoNome: p.contato_nome || cliRow.contato_nome, contatoEmail: p.contato_email || cliRow.contato_email, contatoTelefone: p.contato_telefone || cliRow.ap_telefone, financeiroEmail: p.financeiro_email || cliRow.ap_email, subLos: p.sub_los, nomeProjeto: p.nome_projeto, statusSap: p.status_sap, vigIni: p.vigencia_inicio, vigFim: p.vigencia_fim };
    existente = p;
    seedDet = p.codigo;
  } else if (ehAbertura) {
    // ABERTURA (01/02): CLIENTE NOVO do catálogo externo PROSPECTS_ABERTURA — NÃO está no banco e
    // NÃO será inserido aqui. O e-mail usa os dados do prospect; o cliente só passa a existir quando
    // o operador salvar a Pricing Tool / concluir a abertura. O líder vem de colaboradores_lideranca.
    const cliRow = prospectAbertura() || {};
    cli = { nome: cliRow.nome, cnpj: cliRow.cnpj || '', grupo: cliRow.grupo_economico || '', row: cliRow };
    socio = cliRow.socio;   // null -> resolvido abaixo por pickSocioRow()
    gerente = cliRow.gerente;
    empresa = { codigo: '0008', rotulo: rotuloEmpresa('0008') };  // definido de fato na abertura
    filial = cliRow.escritorio || null;   // escritório vem do líder (resolvido abaixo)
    existente = null;
    projetoBase = null;      // o número só nasce na CONCLUSÃO da abertura
    pepCompleto = null;
    bpCliente = cliRow.bp || bpDe(cli.nome);
    seedDet = cli.nome + '|abertura';
  } else {
    // Fallback (pós-abertura sem registro na situação exigida): usa um Projeto/PEP ativo real do banco.
    const p = pickExistingProjeto();
    if (p) {
      const cliRow = clienteRow(p.cliente) || {};
      cli = { nome: p.cliente, cnpj: p.cnpj || cliRow.cnpj || '', grupo: p.grupo_economico || cliRow.grupo_economico || '', row: cliRow };
      socio = p.socio || cliRow.socio; gerente = p.gerente || cliRow.gerente;
      empresa = { codigo: p.empresa || '0008', rotulo: rotuloEmpresa(p.empresa || '0008') };
      filial = p.escritorio || cliRow.escritorio || 'PWCSC SP';
      bpCliente = p.bp || cliRow.bp || bpDe(p.cliente);
      projetoBase = String(p.codigo).split(/-[BI]\./)[0];
      pepCompleto = /-[BI]\./.test(String(p.codigo)) ? p.codigo : `${projetoBase}-B.001`;
      oppIdFixo = p.opportunity_id || null; oppLineFixo = p.opp_line_item || null;
      valorBrutoFixo = (p.valor_bruto != null) ? Number(p.valor_bruto) : null;
      contatosFonte = { contatoNome: p.contato_nome || cliRow.contato_nome, contatoEmail: p.contato_email || cliRow.contato_email, contatoTelefone: p.contato_telefone || cliRow.ap_telefone, financeiroEmail: p.financeiro_email || cliRow.ap_email, subLos: p.sub_los, nomeProjeto: p.nome_projeto, statusSap: p.status_sap, vigIni: p.vigencia_inicio, vigFim: p.vigencia_fim };
      existente = p; seedDet = p.codigo;
    } else {
      // Banco vazio (não deve ocorrer após o seed): usa um cliente qualquer do banco.
      const cliRow = clienteSemPepAtivo() || {};
      cli = { nome: cliRow.nome, cnpj: cliRow.cnpj || '', grupo: cliRow.grupo_economico || '', row: cliRow };
      socio = cliRow.socio; gerente = cliRow.gerente;
      empresa = { codigo: '0008', rotulo: rotuloEmpresa('0008') };
      filial = cliRow.escritorio || 'PWCSC SP'; bpCliente = cliRow.bp || bpDe(cli.nome);
      seedDet = (cli.nome || 'x') + '|fb';
    }
  }

  // ---- LÍDER (Sócio/Gerente) 100% de colaboradores_lideranca ----
  // Se o cliente/PEP já tem Sócio/Gerente, usa o registro COMPLETO deles; senão sorteia da base única.
  // Gerente primeiro; o Sócio, quando não vem do projeto, é o PAR do gerente na base oficial
  // (mesmo Centro de Custo, senão mesma LoS) — LoS/Sub-LoS/CC do e-mail ficam coerentes.
  const gerenteRow = liderRow(gerente) || pickGerenteRow();
  const socioRow = liderRow(socio) || socioParDe(gerenteRow) || pickSocioRow();
  socio = socioRow ? socioRow.nome : socio;
  gerente = gerenteRow ? gerenteRow.nome : gerente;
  // Área PwC do RESPONSÁVEL real (o gerente lidera a demanda; LoS/Sub-LoS/escritório/CC dele).
  const resp = gerenteRow || socioRow || {};
  const cliRow2 = cli.row || {};
  const losResolvido = resp.los || cliRow2.los || existente?.los || 'TAX';
  const subLosResolvido = resp.sub_los || contatosFonte?.subLos || existente?.sub_los || 'TAX TAXES';
  const centroCustoResolvido = existente?.centro_custo || resp.centro_custo || cliRow2.centro_custo || centroCustoDe(cli.nome);
  // Em abertura (filial null) o escritório vem do líder responsável (colaboradores_lideranca).
  if (!filial) { filial = resp.escritorio || 'PWCSC SP'; empresa = { codigo: empresaDoEscritorioRotulo(filial), rotulo: rotuloEmpresa(empresaDoEscritorioRotulo(filial)) }; }
  const escritorioResolvido = escritorioOficial(filial, empresa.rotulo);
  const municipioResolvido = cliRow2.municipio_pagador || filialComUf(filial);
  const industriaCodResolvido = cliRow2.industria_cod || null;
  const industriaDescResolvido = cliRow2.industria_desc || null;

  // Datas de vigência: do PEP real quando houver; senão janela padrão determinística.
  const parcelas = 1 + (hashDemanda(seedDet) % 6);               // 1..6, estável
  const prazoPag = [30, 45, 60, 90][hashDemanda(seedDet + '|pz') % 4];
  const inicio = contatosFonte?.vigIni ? new Date(contatosFonte.vigIni) : new Date(Date.now() + 7 * 86400000);
  const fim = contatosFonte?.vigFim ? new Date(contatosFonte.vigFim) : new Date(inicio.getTime() + (30 + parcelas * 30) * 86400000);
  const moeda = 'BRL';

  // Opportunity ID (18 chars) e OPP Name — do PEP real; na abertura, derivados de forma estável.
  const opportunityId = oppIdFixo || oppIdDe(seedDet);
  const oppName = contatosFonte?.nomeProjeto || oppNameDe(cli.nome, losResolvido, subLosResolvido, fim.getFullYear());
  const valorReal = (valorBrutoFixo != null) ? valorBrutoFixo : valorBrutoDe(seedDet);
  const contatos = contatosDe(cli.nome, contatosEmUso());

  const ctx = {
    cliente: cli.nome,
    cnpj: cli.cnpj || cliRow2.cnpj || '',
    grupoEconomico: cli.grupo || cliRow2.grupo_economico || '',
    industriaCod: industriaCodResolvido, industriaDesc: industriaDescResolvido,
    socio, gerente,
    // Área PwC lida 100% da liderança/banco:
    los: losResolvido,
    subLos: subLosResolvido,
    funcao: funcaoDaSubLos(losResolvido, subLosResolvido),
    businessUnit: subLosResolvido,
    empresaContratada: empresa.rotulo, escritorio: escritorioResolvido,
    centroCusto: centroCustoResolvido,
    municipioPagador: municipioResolvido,
    interTerritory: (cliRow2.cliente_network && cliRow2.cliente_network !== cli.nome) ? 'Sim' : 'Não',
    clienteNetworkMesmo: (cliRow2.cliente_network && cliRow2.cliente_network !== cli.nome) ? 'Não' : 'Sim',
    clienteNetwork: cliRow2.cliente_network || cli.nome,
    // Contatos do cliente lidos do banco (contato principal + Contas a Pagar):
    contatoNome: (contatosFonte && contatosFonte.contatoNome) || cliRow2.contato_nome || contatos.contatoNome,
    contatoEmail: (contatosFonte && contatosFonte.contatoEmail) || cliRow2.contato_email || contatos.contatoEmail,
    apNome: cliRow2.ap_nome || contatos.apNome,
    apEmail: (contatosFonte && contatosFonte.financeiroEmail) || cliRow2.ap_email || contatos.apEmail,
    apTelefone: (contatosFonte && contatosFonte.contatoTelefone) || cliRow2.ap_telefone || contatos.apTelefone,
    // OPP (Salesforce) — do PEP real ou derivada estável na abertura:
    opportunityId,
    oppName,
    oppLineItem: oppLineFixo || oppLineItemDe(seedDet),
    riskStatus: 'Aprovado (Acceptance Summary concluída)',
    valorProposta: valorReal,
    projeto: projetoBase, pep: pepCompleto,
    numeroNf: String(140 + (hashDemanda(seedDet + '|nf') % 60)).padStart(7, '0'),
    valorBrutoNf: valorReal,
    statusSap: contatosFonte?.statusSap || null,
    perfil: 'PC', overrun: 'Não',
    despesasIncluidas: 'Não',
    impostosIncluidos: 'Não',
    // Nome do Projeto = OPP Name (do banco/OPP) — NUNCA inventado como "Projeto X".
    nomeProjeto: oppName,
    numeroGrupoEconomico: cliRow2.numero_grupo_economico || numeroGEDe(cli.grupo || cli.nome),
    recorrente: 'Não',
    sigiloso: 'Não',
    possuiAceite: 'Sim',
    aberturaPreProjeto: 'Não',
    moeda, parcelas, ultimaAtreladaEntrega: 'Não',
    prazoPagamento: prazoPag + ' dias',
    dataInicio: inicio.toLocaleDateString('pt-BR'), dataFim: fim.toLocaleDateString('pt-BR'),
    horas: horasDaPricing(pepCompleto, cli.nome),
    dataHora: new Date().toLocaleString('pt-BR'),
    referencia: `Proposta ${fim.getFullYear()}/${servicoId}`,
    linkSalesforce: salesforceLink(opportunityId),
    linkRisk: `https://risk.corp/proc/${String(cli.nome || '').replace(/\s/g, '')}`
  };

  // ---- Engagement Pricing Tool (01 Propostas / 02 Projeto Cobrável): Seções 1 a 6 completas ----
  if (ehAbertura) {
    ctx.pricing = montarPricingDemanda({ seed: seedDet, ctx, socioRow, gerenteRow, gerentes: liderancaPorCargo('Gerente') });
    ctx.businessUnit = ctx.pricing.businessUnit;
    ctx.horas = Object.fromEntries(ctx.pricing.linhasHoras.map(l => [l.categoria, l.horas]));
    ctx.despesasIncluidas = ctx.pricing.despesasIncluidas;
    ctx.impostosIncluidos = ctx.pricing.impostosIncluidos;
    ctx.sigiloso = ctx.pricing.sigiloso;
    ctx.overrun = ctx.pricing.overrun;
  }

  // ---- Dados de FATURAMENTO/modal: usa a MESMA fonte (projeto/PEP/empresa/filial já resolvidos) ----
  // empresa.codigo é o código REAL do banco (ex. 0008), nunca extraído do prefixo PC.0XX.
  const empFaturamento = empresa.codigo || '0008';
  const filialFaturamento = filial;
  // Código de serviço (LC 116) coerente com a LoS/Sub-LoS do responsável (determinístico, não sorteado).
  const codigoServicoLC = codigoServicoDaLos(losResolvido, subLosResolvido);
  // Datas de emissão/vencimento da NF: emissão = início da vigência (ou hoje+2), vencimento = +prazo.
  const emissaoNF = contatosFonte?.vigIni ? new Date(contatosFonte.vigIni) : new Date(Date.now() + 2 * 86400000);
  const vencNF = new Date(emissaoNF.getTime() + prazoPag * 86400000);
  Object.assign(ctx, {
    // projeto/pep já definidos no ctx acima (mesma fonte) — reforça aqui por clareza
    projeto: projetoBase,
    pep: pepCompleto,
    entity: rotuloEmpresa(empFaturamento),
    empresaContratada: rotuloEmpresa(empFaturamento),
    empresaEmissora: empFaturamento,
    escritorioEmissor: filialFaturamento,
    escritorioFaturamento: `${empFaturamento} - ${filialComUf(filialFaturamento)}`,
    bpCliente: bpCliente,
    fundoInvestimento: 'Não',
    clientePagadorMesmo: 'Sim',
    tipoCobranca: 'Honorários',
    tipoFatura: 'Nota de Honorários',
    // E-mail do gerente lido da base única (colaboradores_lideranca), nunca derivado do nome.
    emailGerente: (gerenteRow && gerenteRow.email) || emailLideranca(gerente),
    codigoServico: codigoServicoLC,
    dataEmissaoNF: emissaoNF.toLocaleDateString('pt-BR'),
    dataVencimentoNF: vencNF.toLocaleDateString('pt-BR'),
    historicoNF: `Honorários referentes aos serviços prestados conforme contrato ${ctx.referencia}.`,
    exigePedidoCompra: 'Não',
    numeroPO: 'PO-' + oppLineItemDe(seedDet + '|po'),
    exigePortalNfe: 'Não',
    apTelefoneNF: ctx.apTelefone, contatoTelefoneNF: ctx.apTelefone
  });

  // Auto-cadastro contínuo: garante o cliente na base para os tamborzinhos — EXCETO em ABERTURA (01/02),
  // onde o cliente só deve ser cadastrado quando o operador REGISTRAR a abertura (não antes), para a
  // Pricing Tool permanecer limpa e sem autopreenchimento indevido de projeto antigo.
  if (!ehAbertura) {
    garantirCliente({ nome: cli.nome, cnpj: cli.cnpj, grupo: cli.grupo, socio, gerente, los: ctx.los, escritorio: filial, bp: bpCliente, clienteNetwork: ctx.clienteNetwork });
  }

  // ---- Demanda originada de notificação de WIP (Teams): valor = saldo de WIP do PEP ----
  if (opts.wip) {
    const w = opts.wip;
    const v = Math.round((Number(w.saldoWip) || 0) * 100) / 100;
    const vf = 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
    ctx.wip = w;
    ctx.valorBrutoNf = v;
    const tot = 'R$ ' + (Number(w.totalWip || v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
    const parcial = w.diag === 'parcial';
    if (servicoId === 6) {
      ctx.historicoNF = `Honorários referentes ao WIP acumulado do PEP ${ctx.pep} (horas apontadas e não faturadas)${parcial ? ', limitado ao saldo contratual' : ''}.`;
      ctx.aberturaCustom = parcial
        ? `Obrigado pelo aviso no Teams sobre o WIP do PEP ${ctx.pep} (${tot}, ${w.agingDias} dias em aberto). Pode emitir a Nota de Honorários de ${vf}, que é o saldo disponível até o teto do contrato; o excedente segue em e-mail separado de Write Off.`
        : `Obrigado pelo aviso no Teams sobre o WIP do PEP ${ctx.pep} (${vf}, ${w.agingDias} dias em aberto). Como ainda há saldo contratual disponível, pode emitir a Nota de Honorários de ${vf} conforme a programação abaixo.`;
    } else {
      ctx.tipoBaixaWo = 'WIP não faturável';
      ctx.aberturaCustom = parcial
        ? `Obrigado pelo aviso no Teams sobre o WIP do PEP ${ctx.pep} (${tot}, ${w.agingDias} dias em aberto). O excedente de ${vf} ultrapassa o teto do contrato e não será cobrado: peço a baixa via Write Off (WIP não faturável). Segue a aprovação.`
        : `Obrigado pelo aviso no Teams sobre o WIP do PEP ${ctx.pep} (${vf}, ${w.agingDias} dias em aberto). ${w.motivo || ''} Peço a baixa via Write Off (WIP não faturável). Segue a aprovação.`;
    }
  }

  // ---- Demanda originada de notificação de Despesas a Faturar (Teams): ND (07) ou Write-Off (08) ----
  if (opts.despesa) {
    const x = opts.despesa;
    const v = Math.round((Number(x.valor != null ? x.valor : x.totalAFaturar) || 0) * 100) / 100;
    const vf = 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
    ctx.despesa = x;
    ctx.valorBrutoNf = v;
    if (x.codigo) ctx.pep = x.codigo;   // mesmo código da linha de Despesas a Faturar (PEP ou Projeto raiz)
    if (servicoId === 7) {
      ctx.historicoNF = `Reembolso de despesas do projeto (PEP ${ctx.pep}) — saldo de despesas a faturar.`;
      ctx.aberturaCustom = `Obrigado pelo aviso no Teams sobre as despesas do PEP ${ctx.pep} (${vf} a faturar, ${x.agingDias} dias em aberto). O contrato prevê reembolso: pode emitir a Nota de Débito de ${vf} conforme o relatório anexo.`;
    } else {
      ctx.tipoBaixaWo = 'Despesas não reembolsáveis';
      ctx.aberturaCustom = `Obrigado pelo aviso no Teams sobre as despesas do PEP ${ctx.pep} (${vf} a faturar, ${x.agingDias} dias em aberto). ${x.motivo || ''} Peço a baixa via Write Off (despesas não reembolsáveis). Segue a aprovação.`;
    }
  }

  // ---- Serviço 05 — subtipo Redistribuição de Horas ----
  // A demanda sintética do 05 é sempre de Redistribuição de Horas (fluxo pedido pelo cliente):
  // monta o plano De/Para determinístico, as horas atuais do Pricing do PEP e os e-mails dos responsáveis.
  if (servicoId === 5) {
    ctx.subtipo = 'Redistribuição de Horas';
    ctx.nomeProjeto = ctx.nomeProjeto || oppName;
    ctx.socioEmail = (socioRow && socioRow.email) || emailLideranca(socio);
    ctx.gerenteEmail = (gerenteRow && gerenteRow.email) || emailLideranca(gerente);
    ctx.dataSolicitacao = new Date().toLocaleDateString('pt-BR');
    const horasPricing = horasDoPricingDoPep(ctx.pep || ctx.projeto, ctx.cliente);
    ctx.redistribuicao = planejarRedistribuicao({ ...ctx, horasDe: horasPricing });
  }

  const attachments = await anexosPorServico(servicoId, ctx);
  // Overrun por Aditivo Contratual / Aceite Formal: o Termo de Aditivo vai anexado ao e-mail.
  if (ctx.pricing && /Aditivo Contratual|Aceite Formal/.test(ctx.pricing.overrun || '')) {
    try {
      const pdf = await gerarTermoAditivoPdf(termoDaDemanda(ctx));
      attachments.push({ filename: `Termo_Aditivo_Contratual_${String(ctx.cliente || 'Cliente').replace(/[^\w]+/g, '_').slice(0, 40)}.pdf`, content: pdf, mime: 'application/pdf' });
    } catch (e) { console.error('[demanda] termo aditivo', e.message); }
  }
  // A oportunidade passa a existir no Salesforce (consulta) com o MESMO Opportunity ID do e-mail.
  if (ehAbertura) registrarOppDaDemanda(ctx, servicoId);
  const corpo = await gerarCorpoDemanda({ servico, ctx, actors: a, anexos: attachments.map(x => x.filename) });

  return {
    servico, actors: a, ctx,
    subject: `${servico.caminhoNome} - ${cli.nome}`,
    body: corpo.bodyText,       // texto puro (registro/fallback)
    bodyHtml: corpo.bodyHtml,   // visual corporativo HTML (e-mail do Gmail)
    attachments
  };
}

// Dados COMPLETOS e coerentes de Write Off (08), determinísticos pelo PEP (iguais no e-mail e no PDF).
function dadosWriteOffCtx(ctx) {
  if (ctx.despesa) {
    const v = Math.round((Number(ctx.valorBrutoNf) || 0) * 100) / 100;
    const hoje = new Date();
    const periodo = `${new Date(hoje.getFullYear(), hoje.getMonth(), 1).toLocaleDateString('pt-BR')} a ${new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).toLocaleDateString('pt-BR')}`;
    return { tipoBaixa: 'Despesas não reembolsáveis', periodoRef: periodo, horasWo: '—', valorWo: v, centroCusto: ctx.centroCusto || 'CC2357',
      justificativaWo: `Write-Off das despesas a faturar do PEP ${ctx.pep} (aging de ${ctx.despesa.agingDias} dias). ${ctx.despesa.motivo || ''} Autorizado pelo Sócio após alerta do PMO no Teams.`.trim(),
      lancamentosWo: [['Despesas a faturar', periodo, '—', 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })]] };
  }
  if (ctx.wip) {
    const v = Math.round((Number(ctx.wip.saldoWip) || 0) * 100) / 100;
    const hoje = new Date();
    const periodo = `${new Date(hoje.getFullYear(), hoje.getMonth(), 1).toLocaleDateString('pt-BR')} a ${new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).toLocaleDateString('pt-BR')}`;
    return { tipoBaixa: 'WIP não faturável', periodoRef: periodo, horasWo: `${ctx.wip.horasApontadas} horas apontadas — saldo não faturado`, valorWo: v,
      centroCusto: ctx.centroCusto || 'CC2357',
      justificativaWo: `Write-Off do WIP não faturável do PEP ${ctx.pep} (aging de ${ctx.wip.agingDias} dias), autorizado pelo Sócio após alerta do PMO no Teams.`,
      lancamentosWo: [['WIP não faturado', periodo, `${ctx.wip.horasApontadas}h`, 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })]] };
  }
  const seedStr = String(ctx.pep || ctx.cliente || 'wo');
  let h = 0; for (let i = 0; i < seedStr.length; i++) { h = (h << 5) - h + seedStr.charCodeAt(i); h |= 0; }
  h = Math.abs(h);
  const categoria = ['Senior Associate', 'Manager', 'Associate', 'Senior Manager'][h % 4];
  const horas = 8 + (h % 33);
  const taxa = [320, 410, 180, 520][h % 4];
  const valor = Math.round(horas * taxa * 100) / 100;
  const tipoBaixa = (h % 3 === 0) ? 'Despesas não reembolsáveis' : 'Horas não faturáveis';
  const cc = ctx.centroCusto || 'CC2357';
  const hoje = new Date();
  const ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1).toLocaleDateString('pt-BR');
  const fim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).toLocaleDateString('pt-BR');
  const periodo = `${ini} a ${fim}`;
  const ehHoras = tipoBaixa === 'Horas não faturáveis';
  const valorFmt = 'R$ ' + valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
  return {
    tipoBaixa, periodoRef: periodo,
    horasWo: ehHoras ? `${horas.toFixed(1)} horas — ${categoria}` : '—',
    valorWo: valor, centroCusto: cc,
    justificativaWo: ehHoras
      ? 'Absorção de horas excedentes de revisão técnica não previstas no escopo fechado com o cliente, autorizada pelo Sócio antes do encerramento do PEP.'
      : 'Despesas operacionais sem direito a reembolso pelo cliente (fora do escopo contratado), autorizada pelo Sócio antes do encerramento do PEP.',
    lancamentosWo: ehHoras
      ? [[`Horas ${categoria}`, periodo, `${horas.toFixed(1)}h`, valorFmt]]
      : [['Despesas diversas', periodo, '—', valorFmt]]
  };
}

// Mapeamento exato dos anexos por serviço (conforme especificação).
async function anexosPorServico(id, ctx) {
  const A = (filename, content) => ({ filename, content, mime: 'application/pdf' });
  switch (id) {
    case 1: // Elaboração de Propostas
      return [
        A('Minuta_Proposta_Comercial.pdf', await docs.docPropostaComercial(ctx)),
        A('Oportunidade_Salesforce.pdf', await docs.docSalesforce(ctx))
      ];
    case 2:
      return [
        A('Proposta_Contrato_Assinado.pdf', await docs.docPropostaComercial(ctx)),
        A('Aceite_Formal_Cliente.pdf', await docs.docAprovacao(ctx, { tipo: 'Aceite Formal do Cliente', aprovador: 'Representante Legal', cargo: 'Cliente' })),
        A('Acceptance_Summary_Aprovada.pdf', await docs.docRisk(ctx)),
        A('Oportunidade_Salesforce.pdf', await docs.docSalesforce(ctx)),
        A('Print_Tela_Risk_Concluido.pdf', await docs.docRisk(ctx))
      ];
    case 3: // Abertura de PEP Apoio
      return [
        A('Autorizacao_Socio_PEP_Apoio.pdf', await docs.docAprovacao(ctx, { tipo: 'Autorização de PEP Apoio', aprovador: ctx.socio, cargo: 'Sócio Responsável' })),
        A('Espelho_Projeto_Principal_SAP.pdf', await docs.docGenerico(ctx, { titulo: 'Espelho do Projeto Principal (SAP)', subtitulo: ctx.cliente, linhas: [['Projeto Principal', ctx.projeto], ['PEP Principal', ctx.pep], ['Cliente', ctx.cliente], ['Empresa', ctx.empresaEmissora], ['Escritório', ctx.escritorioEmissor], ['Sócio', ctx.socio], ['Gerente', ctx.gerente]] }))
      ];
    case 4: // Abertura de PEP Espelho
      return [
        A('Justificativa_Aprovacao_PEP_Espelho.pdf', await docs.docAprovacao(ctx, { tipo: 'Justificativa e Aprovação de PEP Espelho', aprovador: ctx.socio, cargo: 'Sócio Responsável' })),
        A('Espelho_PEP_Original_SAP.pdf', await docs.docGenerico(ctx, { titulo: 'Espelho do PEP Original (SAP)', subtitulo: ctx.cliente, linhas: [['PEP Original', ctx.pep], ['Motivo da substituição', 'Correção de Escritório/Filial'], ['Nova Empresa', ctx.empresaEmissora], ['Novo Escritório', ctx.escritorioEmissor], ['Cliente', ctx.cliente]] }))
      ];
    case 5:
      // Redistribuição de Horas: o e-mail de ENTRADA traz apenas o texto estruturado (De/Para) e, no
      // máximo, a autorização do Sócio/Gerente. A planilha .xlsx e o PDF da Pricing atualizada são
      // gerados DENTRO do app pelo operador ao atender o chamado (nunca no e-mail de entrada).
      return [
        A('Aprovacao_Redistribuicao_Horas.pdf', await docs.docAprovacao(ctx, { tipo: 'Aprovação de Redistribuição de Horas', aprovador: ctx.socio, cargo: 'Sócio Responsável' }))
      ];
    case 6:
      return [
        A('Autorizacao_Faturamento_Gerente.pdf', await docs.docGenerico(ctx, { titulo: 'Autorização de Faturamento (Nota de Honorários)', subtitulo: `Cliente: ${ctx.cliente}`, linhas: [
          ['Entity / Empresa', ctx.entity], ['Escritório / Filial', ctx.escritorioFaturamento],
          ['Gerente Responsável', ctx.gerente], ['E-mail do Gerente', ctx.emailGerente], ['Sócio Responsável', ctx.socio],
          ['LoS / Sub-LoS', `${ctx.los} / ${ctx.subLos}`],
          ['Número do Projeto', ctx.projeto], ['Número do PEP', ctx.pep],
          ['Número do Cliente (BP)', ctx.bpCliente], ['Razão Social', ctx.cliente],
          ['Código de Serviços', ctx.codigoServico], ['Moeda', ctx.moeda],
          ['Data de Emissão', ctx.dataEmissaoNF], ['Data de Vencimento', ctx.dataVencimentoNF],
          ['Valor BRUTO', 'R$ ' + ctx.valorBrutoNf.toLocaleString('pt-BR')],
          ['Histórico da Nota', ctx.historicoNF]
        ] })),
        A('Pedido_Compra_PO_Cliente.pdf', await docs.docGenerico(ctx, { titulo: 'Pedido de Compra (PO)', subtitulo: ctx.cliente, linhas: [
          ['Número do PO', ctx.numeroPO], ['Cliente', ctx.cliente], ['CNPJ', ctx.cnpj],
          ['Valor', 'R$ ' + ctx.valorBrutoNf.toLocaleString('pt-BR')], ['Moeda', ctx.moeda],
          ['Exige PO?', ctx.exigePedidoCompra], ['Exige cadastro NFe no Portal?', ctx.exigePortalNfe]
        ] })),
        A('Documento_ISA_Dados_Fiscais.pdf', await docs.docGenerico(ctx, { titulo: 'Documento ISA — Dados Fiscais', subtitulo: ctx.cliente, linhas: [
          ['Razão Social', ctx.cliente], ['CNPJ', ctx.cnpj], ['Número do Cliente (BP)', ctx.bpCliente],
          ['Inscrição Municipal', '123456-7'], ['Código de Serviço (LC 116)', ctx.codigoServico],
          ['Escritório Emissor', ctx.escritorioFaturamento], ['Entity', ctx.entity],
          ['Contato Contas a Pagar', `${ctx.apNome} — ${ctx.apEmail} — ${ctx.apTelefone}`]
        ] }))
      ];
    case 7: // Nota de Débito (Reembolso de Despesas)
      return [
        A('Relatorio_Despesas_Reembolsaveis.pdf', await docs.docRelatorioDespesas(ctx)),
        A('Comprovantes_Fiscais_Despesas.pdf', await docs.docChecklist(ctx, { titulo: 'Comprovantes Fiscais de Despesas', itens: ['Cupom fiscal táxi', 'NF hospedagem', 'E-ticket aéreo', 'NF alimentação'] })),
        A('Autorizacao_Cliente_Reembolso.pdf', await docs.docAprovacao(ctx, { tipo: 'Autorização de Reembolso', aprovador: 'Representante do Cliente', cargo: 'Cliente' }))
      ];
    case 8: { // Write Off (Baixa de Horas/Despesas) — quadro completo + extrato de WIP
      const wo = dadosWriteOffCtx(ctx);
      const ctxWo = { ...ctx, ...wo, projeto: ctx.projeto, pep: ctx.pep, bp: ctx.bpCliente, empresa: ctx.empresaEmissora, escritorio: ctx.escritorioEmissor };
      return [
        A('Aprovacao_Socio_WriteOff.pdf', await docs.docWriteOffAprovacao(ctxWo)),
        A('Extrato_WIP_Horas_Despesas.pdf', await docs.docExtratoWip(ctxWo))
      ];
    }
    case 9: // Cancelamento de NF
      return [
        A('NFSe_Original_Emitida.pdf', await nfseOriginal(ctx)),
        A('Aprovacao_Cancelamento_Tax_Controller.pdf', await docs.docAprovacao(ctx, { tipo: 'Aprovação de Cancelamento', aprovador: ctx.socio, cargo: 'Tax Controller' }))
      ];
    case 10:
      return [
        A('NFSe_Original_Emitida.pdf', await nfseOriginal(ctx)),
        A('Solicitacao_Formal_Carta_Correcao.pdf', await docs.docGenerico(ctx, { titulo: 'Solicitação de Carta de Correção', subtitulo: ctx.cliente, linhas: [['NF', ctx.numeroNf], ['Campo a corrigir', 'Histórico'], ['Texto correto', 'Serviços de consultoria tributária']] }))
      ];
    case 11: // Encerramento de Projeto/PEP
      return [
        A('Termo_Conclusao_Entrega_Cliente.pdf', await docs.docGenerico(ctx, { titulo: 'Termo de Conclusão e Entrega ao Cliente', subtitulo: ctx.cliente, linhas: [['Projeto', ctx.projeto], ['PEP', ctx.pep], ['Cliente', ctx.cliente], ['Data de Conclusão', ctx.dataHora], ['Status', 'Trabalho concluído e entregue']] })),
        A('Relatorio_Saldo_WIP_Zerado_SAP.pdf', await docs.docChecklist(ctx, { titulo: 'Relatório de Saldo WIP (SAP)', itens: ['Saldo WIP: R$ 0,00', 'Faturamento 100% concluído', 'Sem horas pendentes', 'Sem despesas pendentes'] }))
      ];
    case 12: // Reabertura de Projeto/PEP
      return [
        A('Autorizacao_Excepcional_Socio_Reabertura.pdf', await docs.docAprovacao(ctx, { tipo: 'Autorização Excepcional de Reabertura', aprovador: ctx.socio, cargo: 'Sócio Responsável' })),
        A('Espelho_Status_Encerrado_SAP.pdf', await docs.docGenerico(ctx, { titulo: 'Espelho de Status do PEP (SAP)', subtitulo: ctx.cliente, linhas: [['Projeto', ctx.projeto], ['PEP', ctx.pep], ['Status atual', 'ENCERRADO'], ['Motivo da reabertura', 'Faturamento de parcela residual']] }))
      ];
    case 13: // Atualização Cadastral de Cliente (BP)
      return [
        A('Cartao_CNPJ_Receita_Federal.pdf', await docs.docCartaoCnpj(ctx)),
        A('Comprovante_Endereco_Fiscal_Cliente.pdf', await docs.docGenerico(ctx, { titulo: 'Comprovante de Endereço Fiscal', subtitulo: ctx.cliente, linhas: [['Razão Social', ctx.cliente], ['CNPJ', ctx.cnpj], ['BP', ctx.bpCliente], ['Endereço Fiscal', 'Av. Brigadeiro Faria Lima, 3732 - São Paulo/SP'], ['E-mail Contas a Pagar', ctx.apEmail]] }))
      ];
    case 14:
      return [
        A('Checklist_Homologacao_Cliente.pdf', await docs.docChecklist(ctx, { titulo: 'Checklist de Homologação', itens: ['Contrato Social', 'Extratos Bancários', 'Certidões Negativas', 'Comprovante CNPJ/Endereço'] })),
        A('Contrato_Social_Atualizado.pdf', await docs.docGenerico(ctx, { titulo: 'Contrato Social (Consolidado)', subtitulo: ctx.cliente, linhas: [['Razão Social', ctx.cliente], ['CNPJ', ctx.cnpj], ['Capital Social', 'R$ 500.000,00'], ['Sócios', '2 sócios administradores']] })),
        A('Certidoes_Negativas_CND.pdf', await docs.docChecklist(ctx, { titulo: 'Certidões Negativas (CND)', itens: ['CND Federal', 'CND Estadual', 'CND Municipal', 'FGTS'] })),
        A('Comprovante_CNPJ_Dados_Bancarios.pdf', await docs.docCartaoCnpj(ctx))
      ];
    default:
      return [A('Documento_Apoio.pdf', await docs.docGenerico(ctx, { titulo: 'Documento de Apoio', subtitulo: ctx.cliente, linhas: [['Cliente', ctx.cliente]] }))];
  }
}

async function nfseOriginal(ctx) {
  // Prestador dinâmico: empresa/filial reais do projeto da demanda (nunca Jacareí fixo).
  const prestador = prestadorPara(ctx.empresaEmissora || '0008', ctx.escritorioEmissor || ctx.escritorio || 'São Paulo');
  return gerarNfsePdf({
    numero: ctx.numeroNf, serie: 'E',
    dataHora: '10/11/2026 14:32', competencia: '11/2026', verificacao: 'OK',
    prestador,
    tomador: tomadorNfse({ cliente: ctx.cliente, bpCliente: ctx.bpCliente, cnpj: ctx.cnpj, apEmail: ctx.apEmail, municipioPagador: ctx.municipioPagador }),
    referencia: ctx.referencia, vencimento: '10/12/2026', valorServicos: ctx.valorBrutoNf,
    projeto: ctx.projeto, pep: ctx.pep, protocolo: '(pré-chamado)',
    cancelada: null
  });
}
