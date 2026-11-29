// Registro de Empresas Contratadas e Escritórios/Filiais emissores.
// A NF (serviços 06/09/10) é emitida OBRIGATORIAMENTE pela empresa + filial onde
// o Projeto/PEP foi aberto. Cada filial tem endereço, município/UF, CNPJ e IM próprios.

export const EMPRESAS = {
  '0008': { codigo: '0008', nome: 'PricewaterhouseCoopers Serviços Profissionais Ltda.', cnpjBase: '12.345.678' },
  '0001': { codigo: '0001', nome: 'PricewaterhouseCoopers Auditores Independentes Ltda.', cnpjBase: '61.562.112' },
  '0012': { codigo: '0012', nome: 'PricewaterhouseCoopers Consultoria Empresarial Ltda.', cnpjBase: '33.308.777' }
};

// Escritórios/filiais com dados fiscais reais do PRESTADOR por cidade.
export const ESCRITORIOS = {
  'PWCSC São Paulo': {
    rotulo: 'São Paulo - SP', cidade: 'São Paulo', uf: 'SP',
    endereco: 'Av. Brigadeiro Faria Lima, 3732, 16º andar - Itaim Bibi', cep: '04538-132',
    im: '1.234.567-8', cnpjFilial: '0001-90'
  },
  'São Paulo': {
    rotulo: 'São Paulo - SP', cidade: 'São Paulo', uf: 'SP',
    endereco: 'Av. Brigadeiro Faria Lima, 3732, 16º andar - Itaim Bibi', cep: '04538-132',
    im: '1.234.567-8', cnpjFilial: '0001-90'
  },
  'Rio de Janeiro': {
    rotulo: 'Rio de Janeiro - RJ', cidade: 'Rio de Janeiro', uf: 'RJ',
    endereco: 'Rua do Russel, 804, 6º e 7º andares - Glória', cep: '22210-010',
    im: '0.234.112-0', cnpjFilial: '0002-70'
  },
  'Belo Horizonte': {
    rotulo: 'Belo Horizonte - MG', cidade: 'Belo Horizonte', uf: 'MG',
    endereco: 'Rua dos Inconfidentes, 911, 17º e 18º andares - Savassi', cep: '30140-120',
    im: '0.345.223-1', cnpjFilial: '0005-13'
  },
  'Campinas': {
    rotulo: 'Campinas - SP', cidade: 'Campinas', uf: 'SP',
    endereco: 'Av. Coronel Silva Telles, 977, 10º andar - Cambuí', cep: '13024-001',
    im: '2.456.334-2', cnpjFilial: '0008-05'
  },
  'Ribeirão Preto': {
    rotulo: 'Ribeirão Preto - SP', cidade: 'Ribeirão Preto', uf: 'SP',
    endereco: 'Av. Antônio Diederichsen, 400, 21º andar - Jardim América', cep: '14020-250',
    im: '3.567.445-3', cnpjFilial: '0011-00'
  },
  'Curitiba': {
    rotulo: 'Curitiba - PR', cidade: 'Curitiba', uf: 'PR',
    endereco: 'Al. Dr. Carlos de Carvalho, 417, 10º andar - Centro', cep: '80410-180',
    im: '4.678.556-4', cnpjFilial: '0014-50'
  }
};

export function resolveEscritorio(nome) {
  if (!nome) return null;
  // casa por rótulo exato, chave, ou prefixo da cidade
  if (ESCRITORIOS[nome]) return { chave: nome, ...ESCRITORIOS[nome] };
  const alvo = String(nome).toLowerCase();
  for (const [k, v] of Object.entries(ESCRITORIOS)) {
    if (v.rotulo.toLowerCase() === alvo || v.cidade.toLowerCase() === alvo || alvo.includes(v.cidade.toLowerCase())) {
      return { chave: k, ...v };
    }
  }
  return null;
}

export function resolveEmpresa(codigoOuNome) {
  if (!codigoOuNome) return null;
  const s = String(codigoOuNome);
  const cod = s.match(/\b(\d{4})\b/);
  if (cod && EMPRESAS[cod[1]]) return EMPRESAS[cod[1]];
  for (const e of Object.values(EMPRESAS)) {
    if (s.includes(e.codigo) || s.toLowerCase().includes(e.nome.toLowerCase().slice(0, 15))) return e;
  }
  return EMPRESAS['0008'];
}

// Monta o bloco PRESTADOR do PDF a partir da empresa + escritório de origem do Projeto/PEP.
export function prestadorPara(empresaCod, escritorioNome) {
  const emp = resolveEmpresa(empresaCod) || EMPRESAS['0008'];
  const esc = resolveEscritorio(escritorioNome) || resolveEscritorio('São Paulo');
  return {
    nome: `${emp.codigo} - ${emp.nome}`,
    cnpj: `${emp.cnpjBase}/${esc.cnpjFilial}`,
    im: esc.im,
    endereco: esc.endereco,
    municipio: `${esc.cidade} - ${esc.uf}`,
    cep: esc.cep,
    empresaCodigo: emp.codigo,
    escritorioRotulo: esc.rotulo
  };
}
