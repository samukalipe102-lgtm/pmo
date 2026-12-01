// Derivações DETERMINÍSTICAS compartilhadas (fonte única de fórmulas).
// Usadas pelo SEED, pelo gerador de demandas (demands.js) e pelas rotas de lookup/origem,
// para que o MESMO cliente/projeto produza SEMPRE os mesmos valores em todos os pontos do app
// (e-mails, tamborzinhos, Pricing Tool e Consulta SAP ficam 100% consistentes).
//
// Nada aqui é aleatório: tudo é função pura do nome do cliente / código do projeto.

// Hash estável (mesma fórmula usada historicamente em index.js/conclude.js/ai.js).
export function hashStr(s) {
  let h = 0; s = String(s == null ? '' : s);
  for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; }
  return Math.abs(h);
}

// BP de 5 dígitos (10000..99999) estável a partir do nome do cliente.
export function bpDe(nome) {
  if (!nome) return null;
  return String(hashStr(nome) % 90000 + 10000);
}

// Número do Grupo Econômico "GE-XXXXX" estável a partir do nome do grupo.
export function numeroGEDe(grupo) {
  if (!grupo) return null;
  return 'GE-' + String(hashStr(grupo) % 100000).padStart(5, '0');
}

// Domínio de e-mail do cliente (para contatos do cliente), estável a partir do nome.
export function dominioDe(cliente) {
  return String(cliente || 'cliente').toLowerCase().normalize('NFD')
    .replace(/[^a-z]/g, '').slice(0, 14) + '.com.br';
}

// Primeiro token "limpo" do nome do cliente (para e-mails/nomes de contato).
function primeiroToken(cliente) {
  return String(cliente || 'Cliente').split(/\s+/)[0]
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]/g, '') || 'Cliente';
}

// Telefone estável (determinístico) a partir de uma semente (nome do cliente + sufixo).
export function telDe(seed) {
  const h = hashStr(seed);
  const ddd = 11 + (h % 89);                 // 11..99
  const p1 = 90000 + (h % 9999);             // 9XXXX
  const p2 = 1000 + ((h >> 3) % 9000);       // XXXX
  return `(${ddd}) ${String(p1).slice(0, 5)}-${String(p2).slice(0, 4)}`;
}

// Contatos do cliente (nome/e-mail do contato principal e do Contas a Pagar) — determinísticos.
export function contatosDe(cliente) {
  const tok = primeiroToken(cliente);
  const dom = dominioDe(cliente);
  return {
    contatoNome: `Contato ${tok}`,
    contatoEmail: `contato@${dom}`,
    contatoTelefone: telDe(cliente + '|contato'),
    apNome: `Financeiro ${tok}`,
    apEmail: `financeiro@${dom}`,
    apTelefone: telDe(cliente + '|ap')
  };
}

// Centro de Custo oficial estável (mesma lista/fórmula do conclude.js).
const CCS = ['CC2357', 'CC6861', 'CC4102', 'CC1090', 'CC2876', 'CC5543'];
export function centroCustoDe(cliente) {
  let h = 0; const s = String(cliente || '');
  for (let i = 0; i < s.length; i++) h += s.charCodeAt(i);
  return CCS[h % CCS.length];
}

// Opportunity ID (18 chars, formato Salesforce Lightning, inicia em "006") — estável por semente.
const AL = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export function oppIdDe(seed) {
  let h = hashStr('opp|' + seed);
  let s = '006';
  for (let i = 0; i < 15; i++) { s += AL[h % AL.length]; h = (h * 1103515245 + 12345) & 0x7fffffff; }
  return s.slice(0, 18);
}

// OPP Line Item (6 dígitos) estável por semente.
export function oppLineItemDe(seed) {
  return String(100000 + (hashStr('line|' + seed) % 900000));
}

// Link oficial da Oportunidade no Salesforce Lightning.
export function salesforceLinkDe(oppId) {
  return `https://pwc.lightning.force.com/lightning/r/Opportunity/${oppId}/view`;
}

// Escopo curto (para o OPP Name) a partir de LoS/Sub-LoS.
export function escopoDaSubLos(los, subLos) {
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

// OPP Name / Nome do Projeto no padrão real "CLIENTE_Escopo_FYxx".
export function oppNameDe(cliente, los, subLos, anoFy) {
  const prim = primeiroToken(cliente).toUpperCase();
  const escopo = escopoDaSubLos(los, subLos);
  const ano = Number(anoFy) || new Date().getFullYear();
  return `${prim}_${escopo}_FY${String(ano).slice(-2)}`;
}

// Valor bruto contratado estável (120k..600k, múltiplos de R$ 5.000) a partir do cliente/projeto.
export function valorBrutoDe(seed) {
  const h = hashStr('valor|' + seed);
  const mult = 24 + (h % 97);        // 24..120
  return mult * 5000;                // 120.000 .. 600.000
}

// Status SAP literal estável (LIB / BLQ / ENTE) para a Consulta SAP.
export function statusSapDe(codigo) {
  const opc = ['LIB', 'LIB', 'LIB', 'BLQ', 'ENTE'];  // maioria liberado
  return opc[hashStr('sap|' + codigo) % opc.length];
}

// CNPJ estável no formato XX.XXX.XXX/0001-XX a partir de uma semente.
export function cnpjDe(seed) {
  const h = String(hashStr('cnpj|' + seed)).padStart(12, '0').slice(-12);
  return `${h.slice(0, 2)}.${h.slice(2, 5)}.${h.slice(5, 8)}/0001-${h.slice(8, 10)}`;
}
