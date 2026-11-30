// Catálogo central de dados (fonte única para o SEED do banco e para o gerador de demandas).
// Mantém os tamborzinhos sempre populados e os e-mails variados e coerentes.

export const SOCIOS = [
  'Roberto Nogueira', 'Marcos Tavares', 'Eduardo Lima', 'Henrique Vasconcelos',
  'Patrícia Alencar', 'Ricardo Mendes', 'Beatriz Castro', 'Carlos Drummond',
  'Fernando Albuquerque', 'Helena Bittencourt', 'Rodrigo Sampaio', 'Cláudia Monteiro',
  'Alexandre Peixoto', 'Tatiana Guimarães', 'Gustavo Faria', 'Vanessa Rezende',
  'Marcelo Braga', 'Daniela Pacheco', 'André Cavalcanti', 'Renata Prado'
];

export const GERENTES = [
  'Fernanda Rocha', 'Camila Ribeiro', 'Juliana Prado', 'Lucas Andrade',
  'Thiago Martins', 'Mariana Costa', 'Rafael Siqueira', 'Renata Oliveira',
  'Bruno Carvalho', 'Larissa Teixeira', 'Diego Moreira', 'Amanda Nogueira',
  'Felipe Barros', 'Natália Campos', 'Gabriel Soares', 'Priscila Duarte',
  'Vitor Hugo Almeida', 'Carolina Freitas', 'Matheus Pires', 'Letícia Monteiro'
];

// Empresas contratadas e filiais (coerentes com server/escritorios-oficiais.js).
export const EMPRESAS_SEED = [
  { codigo: '0008', rotulo: '0008 - PricewaterhouseCoopers Serviços Profissionais Ltda.' },
  { codigo: '0001', rotulo: '0001 - PwC Auditores Independentes Ltda.' },
  { codigo: '0005', rotulo: '0005 - PricewaterhouseCoopers Assessoria e Consultoria Ltda.' },
  { codigo: '0010', rotulo: '0010 - PricewaterhouseCoopers Corporate Finance & Recovery Ltda.' },
  { codigo: '0002', rotulo: '0002 - PricewaterhouseCoopers Contadores Públicos Ltda.' }
];
// Escritórios de abertura no formato oficial "PREFIXO SIGLA".
export const FILIAIS = ['PWCSC SP', 'PWCAI SP', 'PWCAC MG', 'PWCRV RJ', 'PWCSC PR', 'PWCAI Campinas', 'PWCCP RS', 'PWCSC Ribeirão Preto'];

export const CENTROS_CUSTO = ['CC2357', 'CC6861', 'CC4102', 'CC1090', 'CC2876', 'CC5543', 'CC7781', 'CC3310'];
export const CODIGOS_SERVICO = ['01.07', '17.01', '17.14', '17.19', '17.06'];

export const INDUSTRIAS = [
  { cod: 'IND-021', desc: 'Energia e Utilidades' },
  { cod: 'IND-014', desc: 'Indústria e Manufatura' },
  { cod: 'IND-033', desc: 'Varejo e Consumo' },
  { cod: 'IND-007', desc: 'Agronegócio' },
  { cod: 'IND-052', desc: 'Transporte e Logística' },
  { cod: 'IND-045', desc: 'Saúde e Farmacêutico' },
  { cod: 'IND-060', desc: 'Tecnologia e Cloud' },
  { cod: 'IND-071', desc: 'Mineração' },
  { cod: 'IND-088', desc: 'Telecomunicações' },
  { cod: 'IND-093', desc: 'Serviços Financeiros' }
];
export const BUSINESS_UNITS = ['Tax Consulting', 'Assurance Services', 'Advisory Deals', 'Transfer Pricing'];
export const LOS = ['TAX', 'ASSURANCE', 'ADVISORY', 'IFS'];
export const SUBLOS = ['TAX TAXES', 'TAX TLS', 'ASR AUDIT', 'ADV DEALS'];

// 25 clientes de setores variados, cada um com CNPJ, grupo, indústria e contato próprios.
export const CLIENTES = [
  { nome: 'Ômega Energia S.A.', cnpj: '12.345.678/0001-90', grupo: 'Grupo Ômega', ind: 0 },
  { nome: 'AgroTech Brasil S.A.', cnpj: '23.456.789/0001-01', grupo: 'Grupo AgroTech', ind: 4 },
  { nome: 'Grupo Andrade Holding S.A.', cnpj: '34.567.890/0001-12', grupo: 'Andrade Holding', ind: 1 },
  { nome: 'Rede Hospitalar Santa Clara', cnpj: '45.678.901/0001-23', grupo: 'Grupo Santa Clara', ind: 5 },
  { nome: 'Vértice Logística & Transportes S.A.', cnpj: '56.789.012/0001-34', grupo: 'Grupo Vértice', ind: 4 },
  { nome: 'Metalúrgica Horizonte Industrial Ltda.', cnpj: '67.890.123/0001-45', grupo: 'Grupo Horizonte', ind: 1 },
  { nome: 'NovaEra Telecomunicações S.A.', cnpj: '78.901.234/0001-56', grupo: 'Grupo NovaEra', ind: 8 },
  { nome: 'BioVida Farmacêutica S.A.', cnpj: '89.012.345/0001-67', grupo: 'Grupo BioVida', ind: 5 },
  { nome: 'Construtora Serra Azul S.A.', cnpj: '90.123.456/0001-78', grupo: 'Grupo Serra Azul', ind: 1 },
  { nome: 'Nexus Tecnologia e Cloud Ltda.', cnpj: '11.223.344/0001-89', grupo: 'Grupo Nexus', ind: 6 },
  { nome: 'Vale Verde Mineração S.A.', cnpj: '22.334.455/0001-90', grupo: 'Grupo Vale Verde', ind: 7 },
  { nome: 'Supermercados Alvorada S.A.', cnpj: '33.445.566/0001-01', grupo: 'Grupo Alvorada', ind: 2 },
  { nome: 'TransBrasil Rodovias S.A.', cnpj: '44.556.677/0001-12', grupo: 'Grupo TransBrasil', ind: 4 },
  { nome: 'Indústrias Químicas Paulista S.A.', cnpj: '55.667.788/0001-23', grupo: 'Grupo Químico Paulista', ind: 1 },
  { nome: 'Banco Atlântico Investimentos S.A.', cnpj: '66.778.899/0001-34', grupo: 'Grupo Atlântico', ind: 9 },
  { nome: 'Solaris Geração Renovável S.A.', cnpj: '77.889.900/0001-45', grupo: 'Grupo Solaris', ind: 0 },
  { nome: 'AçoForte Siderurgia S.A.', cnpj: '88.990.011/0001-56', grupo: 'Grupo AçoForte', ind: 1 },
  { nome: 'Grupo Estrela do Sul Varejo S.A.', cnpj: '99.001.122/0001-67', grupo: 'Estrela do Sul', ind: 2 },
  { nome: 'Porto Seco Multimodal Ltda.', cnpj: '10.112.233/0001-78', grupo: 'Grupo Porto Seco', ind: 4 },
  { nome: 'AeroTech Componentes Aeronáuticos S.A.', cnpj: '21.223.344/0001-89', grupo: 'Grupo AeroTech', ind: 1 },
  { nome: 'Laticínios Campo Belo S.A.', cnpj: '32.334.455/0001-90', grupo: 'Grupo Campo Belo', ind: 4 },
  { nome: 'Editora & Mídia Nacional S.A.', cnpj: '43.445.566/0001-01', grupo: 'Grupo Mídia Nacional', ind: 2 },
  { nome: 'Fibras & Papel Amazônia S.A.', cnpj: '54.556.677/0001-12', grupo: 'Grupo Amazônia', ind: 1 },
  { nome: 'AutoPeças Mercosul S.A.', cnpj: '65.667.788/0001-23', grupo: 'Grupo Mercosul', ind: 1 },
  { nome: 'Engenharia Global Infraestrutura S.A.', cnpj: '76.778.899/0001-34', grupo: 'Grupo Global', ind: 1 }
];

// Projetos/PEPs iniciais com empresa + filial de abertura.
export const PROJETOS_SEED = [
  { projeto: 'PC.008.0004125', pep: 'PC.008.0004125-B.001', empresa: '0008', filial: 'PWCSC MG' },
  { projeto: 'PC.001.0008910', pep: 'PC.001.0008910-B.001', empresa: '0001', filial: 'PWCAI SP' },
  { projeto: 'PC.047.608862', pep: 'PC.047.608862-B.868', empresa: '0008', filial: 'PWCSC MG' },
  { projeto: 'PC.008.0005320', pep: 'PC.008.0005320-B.001', empresa: '0008', filial: 'PWCSC RJ' },
  { projeto: 'PC.001.0009440', pep: 'PC.001.0009440-B.001', empresa: '0001', filial: 'PWCAI PR' }
];

export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// Sorteio sem repetir os últimos N valores (controle de histórico recente).
const recent = { cliente: [], socio: [], gerente: [] };
export function pickSemRepetir(tipo, arr) {
  const hist = recent[tipo] || [];
  const livres = arr.filter(x => !hist.includes(typeof x === 'object' ? x.nome : x));
  const escolhido = (livres.length ? livres : arr)[Math.floor(Math.random() * (livres.length ? livres.length : arr.length))];
  const chave = typeof escolhido === 'object' ? escolhido.nome : escolhido;
  hist.push(chave);
  if (hist.length > 5) hist.shift();
  recent[tipo] = hist;
  return escolhido;
}
