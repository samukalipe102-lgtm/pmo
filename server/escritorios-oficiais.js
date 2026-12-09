// ESTRUTURA OFICIAL DE ESCRITÓRIOS POR ENTIDADE LEGAL (fonte ÚNICA).
// O campo "Escritório Contratado" combina SEMPRE o PREFIXO da entidade legal
// (= Empresa Contratada) + a FILIAL/UF. Ex.: "PWCRV SP", "PWCAI PR", "PWCSC Campinas".
//
// Vocabulário oficial:
//   5 entidades legais (prefixo <-> código da Empresa Contratada)
//   15 filiais (sigla curta -> cidade + UF reais, para os dados fiscais do PRESTADOR)
//   => 75 escritórios oficiais (prefixo x filial).
//
// Este módulo alimenta: dropdowns/tamborzinhos da Pricing e dos chamados, o filtro cruzado
// Empresa <-> Escritório, o bloco PRESTADOR dos PDFs/NFS-e, os e-mails e a base de liderança.
// NUNCA criar listas paralelas de escritório fora daqui.

// ---- Entidades legais (prefixo <-> empresa contratada) ----
export const ENTIDADES = [
  { prefixo: 'PWCSC', codigo: '0008', nome: 'PricewaterhouseCoopers Serviços Profissionais Ltda.', cnpjBase: '07.752.236' },
  { prefixo: 'PWCAI', codigo: '0001', nome: 'PwC Auditores Independentes Ltda.', cnpjBase: '61.562.112', razaoSocial: 'PricewaterhouseCoopers Auditores Independentes Ltda.' },
  { prefixo: 'PWCAC', codigo: '0005', nome: 'PricewaterhouseCoopers Assessoria e Consultoria Ltda.', cnpjBase: '33.308.777' },
  { prefixo: 'PWCRV', codigo: '0010', nome: 'PricewaterhouseCoopers Corporate Finance & Recovery Ltda.', cnpjBase: '05.487.514' },
  { prefixo: 'PWCCP', codigo: '0002', nome: 'PricewaterhouseCoopers Contadores Públicos Ltda.', cnpjBase: '55.566.677' }
];

// ---- Filiais oficiais (sigla curta -> dados fiscais reais do PRESTADOR por cidade) ----
// A "sigla" é o que aparece depois do prefixo no Escritório Contratado ("PWCRV SP" -> sigla "SP").
export const FILIAIS_OFICIAIS = [
  { sigla: 'SP', cidade: 'São Paulo', uf: 'SP', endereco: 'Av. Francisco Matarazzo, 1400 - Torre Torino - Água Branca', cep: '05001-903', im: '1.234.567-8', cnpjFilial: '0001-90', imPorEntidade: { '0001': '1.048.920-4' } },
  { sigla: 'RJ', cidade: 'Rio de Janeiro', uf: 'RJ', endereco: 'Rua do Russel, 804 - 6º e 7º andares - Glória', cep: '22210-907', im: '0.234.112-0', cnpjFilial: '0002-70' },
  { sigla: 'PR', cidade: 'Curitiba', uf: 'PR', endereco: 'Alameda Dr. Carlos de Carvalho, 417 - 10º andar - Centro', cep: '80410-180', im: '4.678.556-4', cnpjFilial: '0014-50' },
  { sigla: 'MG', cidade: 'Belo Horizonte', uf: 'MG', endereco: 'Rua dos Inconfidentes, 867 - 15º andar - Savassi', cep: '30140-128', im: '0.345.223-1', cnpjFilial: '0005-13' },
  { sigla: 'RS', cidade: 'Porto Alegre', uf: 'RS', endereco: 'Av. Carlos Gomes, 222 - 9º andar - Boa Vista', cep: '90480-000', im: '5.789.667-5', cnpjFilial: '0007-20' },
  { sigla: 'DF', cidade: 'Brasília', uf: 'DF', endereco: 'SHS Quadra 06, Conjunto A, Bloco C, Sala 801 - Asa Sul', cep: '70316-109', im: '6.890.778-6', cnpjFilial: '0009-80' },
  { sigla: 'PE', cidade: 'Recife', uf: 'PE', endereco: 'Av. República do Líbano, 251 - Torre A, 14º andar - Pina', cep: '51110-160', im: '7.901.889-7', cnpjFilial: '0016-00' },
  { sigla: 'BA', cidade: 'Salvador', uf: 'BA', endereco: 'Av. Tancredo Neves, 620, Sala 3307 - Caminho das Árvores', cep: '41820-020', im: '8.012.990-8', cnpjFilial: '0018-30' },
  { sigla: 'Campinas', cidade: 'Campinas', uf: 'SP', endereco: 'Av. José de Souza Campos, 900 - 11º andar - Nova Campinas', cep: '13092-123', im: '2.456.334-2', cnpjFilial: '0008-05' },
  { sigla: 'Ribeirão Preto', cidade: 'Ribeirão Preto', uf: 'SP', endereco: 'Av. Antônio Diederichsen, 400, 21º andar - Jardim América', cep: '14020-250', im: '3.567.445-3', cnpjFilial: '0011-00' },
  { sigla: 'Sorocaba', cidade: 'Sorocaba', uf: 'SP', endereco: 'Av. Antônio Carlos Comitre, 1074, 8º andar - Parque Campolim', cep: '18047-620', im: '9.123.001-9', cnpjFilial: '0021-10' },
  { sigla: 'SJC', cidade: 'São José dos Campos', uf: 'SP', endereco: 'Av. Dr. Nelson d\'Ávila, 389, 5º andar - Jardim São Dimas', cep: '12245-030', im: '1.234.112-1', cnpjFilial: '0023-40' },
  { sigla: 'Maringá', cidade: 'Maringá', uf: 'PR', endereco: 'Av. São Paulo, 1601, 9º andar - Zona 03', cep: '87013-100', im: '2.345.223-2', cnpjFilial: '0025-70' },
  { sigla: 'GO', cidade: 'Goiânia', uf: 'GO', endereco: 'Av. 136, 797, Sala 1203 - Setor Sul', cep: '74093-250', im: '3.456.334-3', cnpjFilial: '0027-90' },
  { sigla: 'SC', cidade: 'Florianópolis', uf: 'SC', endereco: 'Av. Rio Branco, 404, Sala 505 - Centro', cep: '88015-200', im: '4.567.445-4', cnpjFilial: '0029-10' },
  { sigla: 'Barueri', cidade: 'Barueri', uf: 'SP', endereco: 'Av. Marcos Penteado de Ulhôa Rodrigues, 939, conj 1201 - Tamboré', cep: '06460-040', im: '5.678.556-5', cnpjFilial: '0031-40' }
];

// Siglas na ORDEM oficial (para montar dropdowns por entidade).
export const SIGLAS_FILIAIS = FILIAIS_OFICIAIS.map(f => f.sigla);
export const PREFIXOS = ENTIDADES.map(e => e.prefixo);

// Rótulo completo da Empresa Contratada ("0010 - PricewaterhouseCoopers Corporate Finance & Recovery Ltda.").
export function empresaRotulo(ent) { return `${ent.codigo} - ${ent.nome}`; }

// Lista oficial de Empresas Contratadas (rótulos completos), na ordem das entidades.
export const EMPRESAS_CONTRATADAS = ENTIDADES.map(empresaRotulo);

// Todos os 75 escritórios oficiais ("PREFIXO SIGLA"), agrupáveis por entidade.
export const ESCRITORIOS_OFICIAIS = ENTIDADES.flatMap(ent =>
  FILIAIS_OFICIAIS.map(f => ({
    escritorio: `${ent.prefixo} ${f.sigla}`,
    prefixo: ent.prefixo,
    sigla: f.sigla,
    cidade: f.cidade,
    uf: f.uf,
    empresaCodigo: ent.codigo,
    empresaNome: ent.nome,
    empresaRotulo: empresaRotulo(ent),
    cidadeUf: `${f.cidade} - ${f.uf}`
  }))
);

// ---------- Resolução / casamento tolerante (reconhece o novo formato E os legados) ----------

function norm(s) { return String(s == null ? '' : s).trim(); }
function low(s) { return norm(s).toLowerCase(); }

export function entidadePorPrefixo(prefixo) {
  const p = norm(prefixo).toUpperCase();
  return ENTIDADES.find(e => e.prefixo === p) || null;
}
export function entidadePorCodigo(codigo) {
  const c = (norm(codigo).match(/\d{4}/) || [])[0];
  return c ? (ENTIDADES.find(e => e.codigo === c) || null) : null;
}
// Da Empresa Contratada (código OU rótulo "0010 - ...") -> entidade.
export function entidadeDaEmpresa(empresa) {
  const s = norm(empresa);
  const porCod = entidadePorCodigo(s);
  if (porCod) return porCod;
  const l = low(s);
  return ENTIDADES.find(e => l.includes(e.nome.toLowerCase().slice(0, 18))) || null;
}

// Filial a partir de uma "sigla" OU de uma cidade/UF (reconhece legados "Curitiba - PR", "São Paulo", etc.).
export function filialPorSigla(sigla) {
  const s = norm(sigla);
  let f = FILIAIS_OFICIAIS.find(x => x.sigla.toLowerCase() === s.toLowerCase());
  if (f) return f;
  // legado: UF pura ("PR") ou cidade ("Curitiba") ou "Cidade - UF"
  const base = s.split(' - ')[0].trim().toLowerCase();
  const uf = (s.match(/\b([A-Z]{2})\b\s*$/) || [])[1];
  f = FILIAIS_OFICIAIS.find(x => x.cidade.toLowerCase() === base)
    || FILIAIS_OFICIAIS.find(x => x.sigla.toLowerCase() === base)
    || (uf ? FILIAIS_OFICIAIS.find(x => x.uf === uf) : null);
  return f || null;
}

// Interpreta QUALQUER valor de escritório (novo "PWCRV SP", legado "Curitiba - PR",
// "PWCSC São Paulo", "São Paulo", "SP", etc.) e devolve a estrutura canônica.
export function parseEscritorio(valor) {
  const s = norm(valor);
  if (!s) return null;

  // 1) formato oficial "PREFIXO SIGLA" (sigla pode ter espaço: "PWCSC Ribeirão Preto")
  const m = s.match(/^(PWCSC|PWCAI|PWCAC|PWCRV|PWCCP)\s+(.+)$/i);
  if (m) {
    const ent = entidadePorPrefixo(m[1]);
    const fil = filialPorSigla(m[2]);
    if (ent && fil) return montar(ent, fil);
    // "PWCSC São Paulo" (entidade + cidade) é um legado válido:
    if (ent && !fil) { const f = filialPorSigla(m[2]); if (f) return montar(ent, f); }
  }

  // 2) legado sem prefixo ("Curitiba - PR", "São Paulo", "SP"): assume entidade padrão PWCSC.
  const fil = filialPorSigla(s);
  if (fil) return montar(entidadePorPrefixo('PWCSC'), fil);

  return null;
}

function montar(ent, fil) {
  return {
    escritorio: `${ent.prefixo} ${fil.sigla}`,
    prefixo: ent.prefixo,
    sigla: fil.sigla,
    cidade: fil.cidade,
    uf: fil.uf,
    cidadeUf: `${fil.cidade} - ${fil.uf}`,
    empresaCodigo: ent.codigo,
    empresaNome: ent.nome,
    empresaRotulo: empresaRotulo(ent),
    endereco: fil.endereco,
    cep: fil.cep,
    im: fil.im,
    cnpjFilial: fil.cnpjFilial,
    cnpjBase: ent.cnpjBase
  };
}

// Normaliza qualquer valor de escritório para o formato oficial "PREFIXO SIGLA".
// Mantém o valor original se não for reconhecido (nunca apaga dado).
export function normalizarEscritorio(valor, empresaPreferida) {
  const p = parseEscritorio(valor);
  if (!p) return norm(valor);
  // Se o escritório veio sem prefixo e há uma Empresa Contratada escolhida, respeita-a.
  if (empresaPreferida && !/^(PWCSC|PWCAI|PWCAC|PWCRV|PWCCP)\s/i.test(norm(valor))) {
    const ent = entidadeDaEmpresa(empresaPreferida);
    if (ent) return `${ent.prefixo} ${p.sigla}`;
  }
  return p.escritorio;
}
