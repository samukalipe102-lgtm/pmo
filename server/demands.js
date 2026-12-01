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
import {
  CLIENTES, INDUSTRIAS, EMPRESAS_SEED, FILIAIS, CENTROS_CUSTO,
  BUSINESS_UNITS, LOS, SUBLOS, pick, pickSemRepetir
} from './seed-data.js';
import { SOCIOS_LID, GERENTES_LID } from './lideranca-data.js';

function opp18() {
  // Opportunity ID no formato real do Salesforce Lightning (18 chars, inicia em "006").
  // Ex.: 0068c000009xYz123A — mistura dígitos e letras maiúsculas/minúsculas.
  const al = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let s = '006';
  for (let i = 0; i < 15; i++) s += al[Math.floor(Math.random() * al.length)];
  return s.slice(0, 18);
}
function oppLineItem() { return String(100000 + Math.floor(Math.random() * 899999)); }

// Link oficial da Oportunidade no Salesforce Lightning (a partir do Opportunity ID de 18 chars).
function salesforceLink(oppId) {
  return `https://pwc.lightning.force.com/lightning/r/Opportunity/${oppId}/view`;
}

// NOME DA OPORTUNIDADE (OPP Name) no padrão real do Salesforce — é daqui que o PMO extrai o
// Nome do Projeto Principal / Nome do PEP. Formato "CLIENTE_Escopo_FYxx" (sem acentos/espaços).
// Ex.: "SOLARIS_Consultoria_Tributaria_FY26".
function escopoDaSubLos(los, subLos) {
  const sl = String(subLos || '').toUpperCase();
  const l = String(los || '').toUpperCase();
  if (/AUDIT/.test(sl) || l === 'ASSURANCE') return 'Auditoria';
  if (/DAT/.test(sl)) return 'Digital_Assurance';
  if (/RISK/.test(sl)) return 'Risk_Assurance';
  if (/TLS|LEGAL/.test(sl)) return 'Tax_Legal';
  if (/TRS/.test(sl)) return 'Tax_Reporting';
  if (/M&A/.test(sl)) return 'Tax_MeA';
  if (/TRANSFER|INTERNAT/.test(sl)) return 'Transfer_Pricing';
  if (/TAX/.test(sl) || l === 'TAX') return 'Consultoria_Tributaria';
  if (/DEALS/.test(sl)) return 'Deals';
  if (/FORENSIC/.test(sl)) return 'Forensics';
  if (/STRATEGY/.test(sl)) return 'Strategy';
  if (/CONSULT/.test(sl) || l === 'ADVISORY') return 'Consultoria';
  if (l === 'IFS') return 'IFS';
  return 'Projeto';
}
function nomeOportunidade(cliente, los, subLos, dataFim) {
  const prim = String(cliente || 'Cliente').split(/\s+/)[0]
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'CLIENTE';
  const escopo = escopoDaSubLos(los, subLos);
  // FY do ano do término da vigência (FY PwC ~ ano civil do fim da proposta).
  const ano = (dataFim instanceof Date ? dataFim : new Date()).getFullYear();
  const fy = 'FY' + String(ano).slice(-2);
  return `${prim}_${escopo}_${fy}`;
}

// ---- Geração de CLIENTE NOVO ÚNICO (nunca reutiliza os 25 do catálogo nem os já cadastrados) ----
const PREFIXOS_NOVOS = ['Nova', 'Inova', 'Prime', 'Vértex', 'Atlas', 'Zênite', 'Aurora', 'Pioneira', 'Horizon', 'Delta', 'Nexo', 'Vector', 'Quantum', 'Lumina', 'Terra', 'Órion', 'Sigma', 'Pangea', 'Boreal', 'Meridian'];
const NUCLEOS_NOVOS = ['Energia', 'Logística', 'Agro', 'Farma', 'Mineração', 'Telecom', 'Tecnologia', 'Siderurgia', 'Alimentos', 'Infraestrutura', 'Petroquímica', 'Varejo', 'Saúde', 'Papel e Celulose', 'Automotiva', 'Construções', 'Marítima', 'Têxtil', 'Bioenergia', 'Componentes'];
const SUFIXOS_NOVOS = ['S.A.', 'Ltda.', 'Participações S.A.', 'do Brasil S.A.', 'Holding S.A.', 'Indústria S.A.'];
function cnpjNovo() {
  const n = () => Math.floor(Math.random() * 10);
  return `${n()}${n()}.${n()}${n()}${n()}.${n()}${n()}${n()}/0001-${n()}${n()}`;
}
function bpNovo() { return String(10000 + Math.floor(Math.random() * 90000)); }   // BP novo: 5 dígitos
// Cria um cliente genuinamente novo que NÃO existe na tabela clientes nem no catálogo fixo.
function gerarClienteNovo() {
  const db = getDb();
  const existentes = new Set(db.prepare('SELECT nome FROM clientes').all().map(r => r.nome));
  CLIENTES.forEach(c => existentes.add(c.nome));
  let nome = null;
  for (let tent = 0; tent < 200; tent++) {
    const cand = `${pick(PREFIXOS_NOVOS)} ${pick(NUCLEOS_NOVOS)} ${pick(SUFIXOS_NOVOS)}`;
    if (!existentes.has(cand)) { nome = cand; break; }
  }
  if (!nome) nome = `${pick(PREFIXOS_NOVOS)} ${pick(NUCLEOS_NOVOS)} ${Date.now().toString().slice(-4)} S.A.`;
  const indIdx = Math.floor(Math.random() * INDUSTRIAS.length);
  return { nome, cnpj: cnpjNovo(), grupo: 'Grupo ' + nome.split(' ')[0], ind: indIdx, bp: bpNovo() };
}
function moneyVal() { return 50000 + Math.floor(Math.random() * 400000); }
function tel() { const n = () => Math.floor(Math.random() * 10); return `(11) 9${n()}${n()}${n()}${n()}-${n()}${n()}${n()}${n()}`; }
function emailDe(nome, dominio) { return nome.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.') + '@' + dominio; }
function dominioDe(cliente) { return cliente.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').slice(0, 12) + '.com.br'; }
function dataFutura(dias) { const d = new Date(Date.now() + dias * 86400000); return d.toLocaleDateString('pt-BR'); }
function empresaDoCodigo(codigo) { const m = String(codigo || '').match(/^(?:PC|PI)\.(\d{3})\./); return m ? '0' + m[1] : null; }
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

// PAR EXATO empresa × escritório: dado o código/rótulo da Empresa Contratada, sorteia um escritório
// oficial do MESMO prefixo da entidade (0008->PWCSC, 0001->PWCAI, 0005->PWCAC, 0010->PWCRV, 0002->PWCCP).
// Nunca mistura prefixos de entidades diferentes.
function escritorioCoerente(empresaCodOuRotulo) {
  const ent = entidadeDaEmpresa(empresaCodOuRotulo);
  const prefixo = ent ? ent.prefixo : 'PWCSC';
  const daEntidade = ESCRITORIOS_OFICIAIS.filter(e => e.prefixo === prefixo);
  const lista = daEntidade.length ? daEntidade : ESCRITORIOS_OFICIAIS;
  return lista[Math.floor(Math.random() * lista.length)].escritorio;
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

// Escopo de horas por categoria (para a Seção 5 da Pricing Tool).
function escopoHoras() {
  return {
    'Partner': 8 + Math.floor(Math.random() * 10),
    'Director': 15 + Math.floor(Math.random() * 20),
    'Manager': 30 + Math.floor(Math.random() * 40),
    'Senior Associate': 80 + Math.floor(Math.random() * 120),
    'Associate': 120 + Math.floor(Math.random() * 160)
  };
}

// Reaproveita projetos/PEPs já cadastrados (fallback genérico).
function pickExistingProjeto() {
  const db = getDb();
  return db.prepare("SELECT * FROM projetos_peps WHERE situacao='Ativo' ORDER BY RANDOM() LIMIT 1").get();
}

// Sorteia Sócio/Gerente EXCLUSIVAMENTE do banco (tabelas socios/gerentes), sem repetir os últimos 5.
function dbNomes(tabela) {
  const db = getDb();
  try { return db.prepare(`SELECT nome FROM ${tabela} ORDER BY nome`).all().map(r => r.nome); } catch { return []; }
}
function pickSocioDb() { const l = dbNomes('socios'); return l.length ? pickSemRepetir('socio', l) : pickSemRepetir('socio', SOCIOS_LID.map(s => s.nome)); }
function pickGerenteDb() { const l = dbNomes('gerentes'); return l.length ? pickSemRepetir('gerente', l) : pickSemRepetir('gerente', GERENTES_LID.map(g => g.nome)); }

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

// BP estável de 5 dígitos derivado do nome do cliente (mesma fórmula do /api/projeto-origem).
// Armazenado como string de 5 dígitos (ex. "52528"); a exibição vira "(52528, Razão Social)".
function bpDe(nome) {
  let h = 0; for (let i = 0; i < String(nome || '').length; i++) { h = (h << 5) - h + String(nome).charCodeAt(i); h |= 0; }
  return String(Math.abs(h) % 90000 + 10000);   // 10000..99999 (5 dígitos)
}
function rotuloEmpresa(cod) {
  const ent = entidadeDaEmpresa(cod);
  if (ent) return `${ent.codigo} - ${ent.nome}`;
  return cod ? cod + ' - PricewaterhouseCoopers Serviços Profissionais Ltda.' : '0008 - PricewaterhouseCoopers Serviços Profissionais Ltda.';
}

export async function gerarDemanda(servicoId) {
  const servico = getService(servicoId);
  if (!servico) throw new Error('Serviço inválido');
  const a = randomActors();

  // ------- Fonte única da verdade para serviços sobre Projeto/PEP existente -------
  // Encerramento (11) consome PEP Ativo; Reabertura (12) consome PEP Encerrado; demais, Ativo.
  const situacaoExigida = servicoId === 12 ? 'Encerrado' : 'Ativo';
  let fonte = null; // { pep: row, cliente: row }
  if (SERVICOS_SOBRE_EXISTENTE.has(servicoId)) fonte = pickProjetoCompleto(situacaoExigida);

  // ABERTURAS (01/02): sempre CLIENTE NOVO único; nunca herda projeto/PEP antigo.
  const ehAbertura = servicoId === 1 || servicoId === 2;
  let cli, socio, gerente, ind, empresa, filial, existente, projetoBase, pepCompleto, bpCliente;
  let oppIdFixo = null, oppLineFixo = null, valorBrutoFixo = null; // vínculo exato da OPP (pós-abertura)
  let contatosFonte = null; // contatos reais da fonte (pós-abertura)

  if (fonte && fonte.pep) {
    // TODOS os dados vêm do MESMO registro persistido (vínculo 1-para-1, sem sortear nada).
    const p = fonte.pep;
    projetoBase = String(p.codigo).split(/-[BI]\./)[0];
    pepCompleto = /-[BI]\./.test(String(p.codigo)) ? p.codigo : `${projetoBase}-B.001`;
    cli = { nome: p.cliente, cnpj: p.cnpj || (fonte.cliente && fonte.cliente.cnpj) || '', grupo: p.grupo_economico || (fonte.cliente && fonte.cliente.grupo_economico) || ('Grupo ' + String(p.cliente || '').split(' ')[0]), ind: 0 };
    const cm = CLIENTES.find(c => c.nome === p.cliente); if (cm) { cli.ind = cm.ind; cli.cnpj = cli.cnpj || cm.cnpj; cli.grupo = cli.grupo || cm.grupo; }
    socio = p.socio || pickSocioDb();
    gerente = p.gerente || pickGerenteDb();
    ind = INDUSTRIAS[cli.ind] || INDUSTRIAS[0];
    empresa = { codigo: p.empresa || '0008', rotulo: rotuloEmpresa(p.empresa || '0008') }; // código REAL do banco (nunca do prefixo PC.0XX)
    filial = p.escritorio || 'São Paulo';
    bpCliente = p.bp || bpDe(p.cliente);
    // Vínculo EXATO da OPP e do valor (Honorário Bruto == Valor da OPP), nunca valores diferentes.
    oppIdFixo = p.opportunity_id || null;
    oppLineFixo = p.opp_line_item || null;
    valorBrutoFixo = (p.valor_bruto != null) ? Number(p.valor_bruto) : null;
    contatosFonte = { contatoNome: p.contato_nome, contatoEmail: p.contato_email, contatoTelefone: p.contato_telefone, financeiroEmail: p.financeiro_email, subLos: p.sub_los };
    existente = p; // mantém compat
  } else if (ehAbertura) {
    // CLIENTE NOVO ÚNICO (não existe na base nem no catálogo); projeto/PEP NÃO herdado.
    cli = gerarClienteNovo();
    socio = pickSocioDb();
    gerente = pickGerenteDb();
    ind = INDUSTRIAS[cli.ind] || INDUSTRIAS[0];
    empresa = pick(EMPRESAS_SEED);
    filial = escritorioCoerente(empresa.codigo || empresa.rotulo); // PAR EXATO entidade x escritorio
    existente = null;
    projetoBase = null;      // o número só nasce na CONCLUSÃO da abertura (sequencial único)
    pepCompleto = null;
    bpCliente = cli.bp || bpNovo();
  } else {
    // Fallback (ex.: pós-abertura sem registro na situação exigida): catálogo variado, sem repetir.
    cli = pickSemRepetir('cliente', CLIENTES);
    socio = pickSocioDb();
    gerente = pickGerenteDb();
    ind = INDUSTRIAS[cli.ind] || INDUSTRIAS[0];
    empresa = pick(EMPRESAS_SEED);
    filial = escritorioCoerente(empresa.codigo || empresa.rotulo); // PAR EXATO entidade x escritorio
    existente = pickExistingProjeto();
    projetoBase = existente?.codigo ? String(existente.codigo).split(/-[BI]\./)[0] : null;
    pepCompleto = existente?.codigo || null;
    bpCliente = bpDe(cli.nome);
  }
  const dominio = dominioDe(cli.nome);
  const moeda = Math.random() > 0.8 ? 'USD' : 'BRL';
  const parcelas = pick([1, 2, 3, 6, 12]);
  const prazoPag = pick([30, 45, 60, 90]);
  const inicio = new Date(Date.now() + 7 * 86400000);
  const fim = new Date(inicio.getTime() + (30 + parcelas * 30) * 86400000);

  // LoS/Sub-LoS resolvidos ANTES do ctx (usados também para montar o Nome da Oportunidade/Projeto).
  const losResolvido = (fonte && fonte.pep && fonte.pep.los) || pick(LOS);
  const subLosResolvido = (contatosFonte && contatosFonte.subLos) || pick(SUBLOS);
  // Opportunity ID (18 chars) e Nome da Oportunidade (OPP Name) — fonte REAL do Nome do Projeto.
  const opportunityId = oppIdFixo || opp18();
  const oppName = nomeOportunidade(cli.nome, losResolvido, subLosResolvido, fim);

  const ctx = {
    cliente: cli.nome,
    cnpj: cli.cnpj,
    grupoEconomico: cli.grupo,
    industriaCod: ind.cod, industriaDesc: ind.desc,
    socio, gerente,
    los: losResolvido,
    subLos: subLosResolvido,
    businessUnit: pick(BUSINESS_UNITS),
    empresaContratada: empresa.rotulo, escritorio: escritorioOficial(filial, empresa.rotulo),
    municipioPagador: filialComUf(filial), interTerritory: Math.random() > 0.7 ? 'Sim' : 'Não',
    clienteNetworkMesmo: Math.random() > 0.5 ? 'Sim' : 'Não',
    bpNetwork: 'BP-' + (100000 + Math.floor(Math.random() * 899999)),
    contatoNome: (contatosFonte && contatosFonte.contatoNome) || a.gerente,
    contatoEmail: (contatosFonte && contatosFonte.contatoEmail) || emailDe(a.gerente, dominio),
    apNome: 'Financeiro ' + cli.nome.split(' ')[0],
    apEmail: (contatosFonte && contatosFonte.financeiroEmail) || ('financeiro@' + dominio),
    apTelefone: (contatosFonte && contatosFonte.contatoTelefone) || tel(),
    // Vínculo EXATO da OPP: pós-abertura reaproveita o mesmo opportunity/line item/valor do registro real.
    opportunityId,
    oppName,                         // Nome da Oportunidade (OPP Name) — origem do Nome do Projeto
    oppLineItem: oppLineFixo || oppLineItem(),
    riskStatus: 'Aprovado (Acceptance Summary concluída)',
    valorProposta: (valorBrutoFixo != null) ? valorBrutoFixo : moneyVal(),
    projeto: projetoBase, pep: pepCompleto,
    numeroNf: String(140 + Math.floor(Math.random() * 3)).padStart(7, '0'),
    valorBrutoNf: (valorBrutoFixo != null) ? valorBrutoFixo : moneyVal(),
    centroCusto: pick(CENTROS_CUSTO),
    perfil: 'PC', overrun: Math.random() > 0.5 ? 'Sim' : 'Não',
    despesasIncluidas: Math.random() > 0.5 ? 'Sim' : 'Não',
    impostosIncluidos: Math.random() > 0.5 ? 'Sim' : 'Não',
    // Campos da Seção 3 da Pricing Tool (completam o e-mail Perfil A).
    // Nome do Projeto = Nome da Oportunidade (OPP Name) enviado pelo Sócio/Gerente — NUNCA inventado.
    nomeProjeto: oppName,
    numeroGrupoEconomico: 'GE-' + String(Math.abs((function(s){let h=0;for(let i=0;i<s.length;i++){h=(h<<5)-h+s.charCodeAt(i);h|=0;}return h;})(cli.grupo || cli.nome)) % 100000).padStart(5, '0'),
    recorrente: Math.random() > 0.5 ? 'Sim' : 'Não',
    sigiloso: Math.random() > 0.7 ? 'Sim' : 'Não',
    possuiAceite: 'Sim',
    aberturaPreProjeto: Math.random() > 0.6 ? 'Sim' : 'Não',
    moeda, parcelas, ultimaAtreladaEntrega: Math.random() > 0.5 ? 'Sim' : 'Não',
    prazoPagamento: prazoPag + ' dias',
    dataInicio: inicio.toLocaleDateString('pt-BR'), dataFim: fim.toLocaleDateString('pt-BR'),
    horas: escopoHoras(),
    dataHora: new Date().toLocaleString('pt-BR'),
    referencia: `Proposta ${new Date().getFullYear()}/${servicoId}`,
    linkSalesforce: salesforceLink(opportunityId),
    linkRisk: `https://risk.corp/proc/${cli.nome.replace(/\s/g, '')}`
  };

  // ---- Dados de FATURAMENTO/modal: usa a MESMA fonte (projeto/PEP/empresa/filial já resolvidos) ----
  // empresa.codigo é o código REAL do banco (ex. 0008), nunca extraído do prefixo PC.0XX.
  const empFaturamento = empresa.codigo || '0008';
  const filialFaturamento = filial;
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
    emailGerente: emailDe(gerente, 'corp.com.br'),
    codigoServico: pick(['17.01 - Assessoria ou consultoria de qualquer natureza', '01.07 - Suporte técnico', '17.14 - Advocacia', '17.19 - Contabilidade']),
    dataEmissaoNF: new Date(Date.now() + 2 * 86400000).toLocaleDateString('pt-BR'),
    dataVencimentoNF: new Date(Date.now() + (2 + prazoPag) * 86400000).toLocaleDateString('pt-BR'),
    historicoNF: `Honorários referentes aos serviços prestados conforme contrato ${ctx.referencia}.`,
    exigePedidoCompra: Math.random() > 0.5 ? 'Sim' : 'Não',
    numeroPO: 'PO-' + (100000 + Math.floor(Math.random() * 899999)),
    exigePortalNfe: Math.random() > 0.6 ? 'Sim' : 'Não',
    apTelefoneNF: tel(), contatoTelefoneNF: tel()
  });

  // Auto-cadastro contínuo: grava o cliente desta demanda na base (tamborzinhos).
  garantirCliente({ nome: cli.nome, cnpj: cli.cnpj, grupo: cli.grupo, socio, gerente, los: ctx.los, escritorio: filial });

  // ---- Serviço 05 — subtipo Redistribuição de Horas ----
  // A demanda sintética do 05 é sempre de Redistribuição de Horas (fluxo pedido pelo cliente):
  // monta o plano De/Para determinístico, as horas atuais do Pricing do PEP e os e-mails dos responsáveis.
  if (servicoId === 5) {
    ctx.subtipo = 'Redistribuição de Horas';
    ctx.nomeProjeto = ctx.nomeProjeto || `Consultoria ${ctx.subLos || ctx.los} — ${cli.nome.split(' ')[0]} ${new Date().getFullYear()}`;
    ctx.socioEmail = emailDe(socio, 'corp.com.br');
    ctx.gerenteEmail = emailDe(gerente, 'corp.com.br');
    ctx.dataSolicitacao = new Date().toLocaleDateString('pt-BR');
    const horasPricing = horasDoPricingDoPep(ctx.pep || ctx.projeto, ctx.cliente);
    ctx.redistribuicao = planejarRedistribuicao({ ...ctx, horasDe: horasPricing });
  }

  const attachments = await anexosPorServico(servicoId, ctx);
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
    tomador: { nome: ctx.cliente, cnpj: ctx.cnpj, endereco: 'Conforme cadastro', municipio: prestador.municipio },
    itens: [{ qtd: 1, descricao: 'Serviços de consultoria tributária', unitario: ctx.valorBrutoNf, subtotal: ctx.valorBrutoNf }],
    referencia: ctx.referencia, vencimento: '10/12/2026', valorServicos: ctx.valorBrutoNf,
    projeto: ctx.projeto, pep: ctx.pep, protocolo: '(pré-chamado)',
    cancelada: null
  });
}
