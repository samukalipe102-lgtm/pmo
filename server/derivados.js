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

// Nomes brasileiros (catálogo demo) para o Contato Principal e o Responsável Financeiro do cliente.
export const PRENOMES = ['Ricardo', 'Patrícia', 'Fernando', 'Juliana', 'Rodrigo', 'Camila', 'Marcelo', 'Beatriz', 'Gustavo', 'Renata', 'Eduardo', 'Aline', 'Leonardo', 'Vanessa', 'Thiago', 'Mariana', 'Rafael', 'Luciana', 'Bruno', 'Daniela', 'André', 'Carolina', 'Felipe', 'Tatiane', 'Paulo', 'Simone', 'Henrique', 'Fabiana', 'Diego', 'Cristina', 'Vinícius', 'Adriana', 'Alexandre', 'Larissa', 'Márcio', 'Priscila', 'Sérgio', 'Gabriela', 'Roberto', 'Natália'];
export const SOBRENOMES = ['Vasconcelos', 'Drummond', 'Albuquerque', 'Cavalcanti', 'Monteiro', 'Figueiredo', 'Bittencourt', 'Carvalho', 'Moreira', 'Nascimento', 'Siqueira', 'Barbosa', 'Teixeira', 'Rezende', 'Fonseca', 'Pacheco', 'Queiroz', 'Medeiros', 'Andrade', 'Brandão', 'Castro', 'Duarte', 'Guimarães', 'Lacerda', 'Machado', 'Peixoto', 'Rangel', 'Sampaio', 'Tavares', 'Valente', 'Xavier', 'Coutinho', 'Assunção', 'Falcão', 'Leme', 'Mattos', 'Nogueira', 'Portela', 'Quintela', 'Ribeiro'];
const N_NOMES = PRENOMES.length * SOBRENOMES.length;
export const nomePorIndice = (i) => { const k = ((i % N_NOMES) + N_NOMES) % N_NOMES; return PRENOMES[k % PRENOMES.length] + ' ' + SOBRENOMES[Math.floor(k / PRENOMES.length) % SOBRENOMES.length]; };
export const emailDeNome = (nome, dom) => String(nome).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.') + '@' + dom;
// Nome genérico legado ("Contato 57084", "Financeiro Omega", "Contato Grupo"...).
export const nomeGenerico = (n) => !n || /^(contato|financeiro)(\s+\S+)?$/i.test(String(n).trim());

// Contatos do cliente: Contato Principal e Responsável Financeiro = DUAS pessoas diferentes.
// `usados` (Set) evita repetir nomes já atribuídos a outros clientes.
export function contatosDe(cliente, usados) {
  const dom = dominioDe(cliente);
  const livre = (i0) => { let i = i0; let n = nomePorIndice(i); let g = 0; while (usados && usados.has(n) && g++ < N_NOMES) n = nomePorIndice(++i); return { n, i }; };
  const c = livre(hashStr('ct|' + cliente));
  if (usados) usados.add(c.n);
  let a = livre(hashStr('ap|' + cliente));
  if (a.n === c.n || a.n.split(' ')[1] === c.n.split(' ')[1]) a = livre(a.i + 41);
  if (a.n === c.n) a = livre(a.i + 1);
  if (usados) usados.add(a.n);
  return {
    contatoNome: c.n,
    contatoEmail: emailDeNome(c.n, dom),
    contatoTelefone: telDe(cliente + '|contato'),
    apNome: a.n,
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
  const h = String(hashStr('cnpj|' + seed)).padStart(8, '0').slice(-8);
  return cnpjComDV(h + '0001');
}

// Dígitos verificadores oficiais do CNPJ (módulo 11).
function dvCnpj(base12) {
  const calc = (b, w) => { let s = 0; for (let i = 0; i < w.length; i++) s += Number(b[i]) * w[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  const d1 = calc(base12, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc(base12 + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return '' + d1 + d2;
}
export function formatarCnpj(n14) {
  const n = String(n14).replace(/\D/g, '');
  return `${n.slice(0, 2)}.${n.slice(2, 5)}.${n.slice(5, 8)}/${n.slice(8, 12)}-${n.slice(12, 14)}`;
}
// Monta um CNPJ válido a partir dos 12 primeiros dígitos (raiz + ordem do estabelecimento).
export function cnpjComDV(base12) {
  const b = String(base12).replace(/\D/g, '').padStart(12, '0').slice(0, 12);
  return formatarCnpj(b + dvCnpj(b));
}
export function cnpjValido(cnpj) {
  const n = String(cnpj || '').replace(/\D/g, '');
  if (n.length !== 14 || /^(\d)\1+$/.test(n)) return false;
  return dvCnpj(n.slice(0, 12)) === n.slice(12);
}
// Corrige apenas os dígitos verificadores (mantém raiz e ordem) — null se não houver 12 dígitos.
export function corrigirCnpj(cnpj) {
  const n = String(cnpj || '').replace(/\D/g, '');
  if (n.length < 12) return null;
  return cnpjValido(n) ? formatarCnpj(n) : cnpjComDV(n.slice(0, 12));
}

// Endereço / CEP / Inscrição Municipal estáveis (clientes do CATÁLOGO DEMO apenas).
const LOGRADOUROS = ['Av. Paulista', 'Rua Vergueiro', 'Av. das Nações Unidas', 'Rua Funchal', 'Av. Brigadeiro Faria Lima', 'Rua Gomes de Carvalho', 'Av. Engenheiro Luís Carlos Berrini', 'Rua Olimpíadas', 'Av. Presidente Vargas', 'Rua da Assembleia', 'Av. Afonso Pena', 'Av. Sete de Setembro', 'Rua XV de Novembro', 'Av. Carlos Gomes', 'Av. Boa Viagem', 'Av. Tancredo Neves'];
const BAIRROS = ['Bela Vista', 'Vila Mariana', 'Brooklin', 'Vila Olímpia', 'Itaim Bibi', 'Centro', 'Pinheiros', 'Savassi', 'Boa Vista', 'Caminho das Árvores'];
export function enderecoFiscalDe(nome) {
  const h = hashStr('end|' + nome);
  const cep = String(10000 + (h % 89999)).padStart(5, '0') + '-' + String(h % 1000).padStart(3, '0');
  return {
    endereco: `${LOGRADOUROS[h % LOGRADOUROS.length]}, ${100 + (h % 3900)} - ${BAIRROS[(h >> 3) % BAIRROS.length]}`,
    cep,
    inscricaoMunicipal: (() => { const d = String(hashStr('im|' + nome)).padStart(8, '0').slice(-8); return `${d[0]}.${d.slice(1, 4)}.${d.slice(4, 7)}-${d[7]}`; })()
  };
}
