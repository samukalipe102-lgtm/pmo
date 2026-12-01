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

// Indústrias no padrão OFICIAL PwC (6 segmentos). O índice em CLIENTES.ind aponta para esta lista.
export const INDUSTRIAS = [
  { cod: '10 - I&S', desc: 'Industrial & Services' },            // 0
  { cod: '20 - Financial Services', desc: 'Financial Services' },// 1
  { cod: '30 - Energy & Utilities', desc: 'Energy & Utilities' },// 2
  { cod: '40 - Technology & Telecom', desc: 'Technology & Telecom' }, // 3
  { cod: '50 - Consumer & Retail', desc: 'Consumer & Retail' },  // 4
  { cod: '60 - Health Industries', desc: 'Health Industries' }   // 5
];
export const BUSINESS_UNITS = ['Tax Consulting', 'Assurance Services', 'Advisory Deals', 'Transfer Pricing'];
export const LOS = ['TAX', 'ASSURANCE', 'ADVISORY', 'IFS'];
export const SUBLOS = ['TAX TAXES', 'TAX TLS', 'ASR AUDIT', 'ADV DEALS'];

// Índices de INDUSTRIAS: 0 I&S | 1 Financial Services | 2 Energy & Utilities | 3 Tech & Telecom | 4 Consumer & Retail | 5 Health Industries.
// 25 clientes ORIGINAIS (nomes/CNPJs preservados; ind remapeado para os 6 segmentos oficiais).
const CLIENTES_BASE = [
  { nome: 'Ômega Energia S.A.', cnpj: '12.345.678/0001-90', grupo: 'Grupo Ômega', ind: 2 },
  { nome: 'AgroTech Brasil S.A.', cnpj: '23.456.789/0001-01', grupo: 'Grupo AgroTech', ind: 0 },
  { nome: 'Grupo Andrade Holding S.A.', cnpj: '34.567.890/0001-12', grupo: 'Andrade Holding', ind: 1 },
  { nome: 'Rede Hospitalar Santa Clara', cnpj: '45.678.901/0001-23', grupo: 'Grupo Santa Clara', ind: 5 },
  { nome: 'Vértice Logística & Transportes S.A.', cnpj: '56.789.012/0001-34', grupo: 'Grupo Vértice', ind: 0 },
  { nome: 'Metalúrgica Horizonte Industrial Ltda.', cnpj: '67.890.123/0001-45', grupo: 'Grupo Horizonte', ind: 0 },
  { nome: 'NovaEra Telecomunicações S.A.', cnpj: '78.901.234/0001-56', grupo: 'Grupo NovaEra', ind: 3 },
  { nome: 'BioVida Farmacêutica S.A.', cnpj: '89.012.345/0001-67', grupo: 'Grupo BioVida', ind: 5 },
  { nome: 'Construtora Serra Azul S.A.', cnpj: '90.123.456/0001-78', grupo: 'Grupo Serra Azul', ind: 0 },
  { nome: 'Nexus Tecnologia e Cloud Ltda.', cnpj: '11.223.344/0001-89', grupo: 'Grupo Nexus', ind: 3 },
  { nome: 'Vale Verde Mineração S.A.', cnpj: '22.334.455/0001-90', grupo: 'Grupo Vale Verde', ind: 0 },
  { nome: 'Supermercados Alvorada S.A.', cnpj: '33.445.566/0001-01', grupo: 'Grupo Alvorada', ind: 4 },
  { nome: 'TransBrasil Rodovias S.A.', cnpj: '44.556.677/0001-12', grupo: 'Grupo TransBrasil', ind: 0 },
  { nome: 'Indústrias Químicas Paulista S.A.', cnpj: '55.667.788/0001-23', grupo: 'Grupo Químico Paulista', ind: 0 },
  { nome: 'Banco Atlântico Investimentos S.A.', cnpj: '66.778.899/0001-34', grupo: 'Grupo Atlântico', ind: 1 },
  { nome: 'Solaris Geração Renovável S.A.', cnpj: '77.889.900/0001-45', grupo: 'Grupo Solaris', ind: 2 },
  { nome: 'AçoForte Siderurgia S.A.', cnpj: '88.990.011/0001-56', grupo: 'Grupo AçoForte', ind: 0 },
  { nome: 'Grupo Estrela do Sul Varejo S.A.', cnpj: '99.001.122/0001-67', grupo: 'Estrela do Sul', ind: 4 },
  { nome: 'Porto Seco Multimodal Ltda.', cnpj: '10.112.233/0001-78', grupo: 'Grupo Porto Seco', ind: 0 },
  { nome: 'AeroTech Componentes Aeronáuticos S.A.', cnpj: '21.223.344/0001-89', grupo: 'Grupo AeroTech', ind: 0 },
  { nome: 'Laticínios Campo Belo S.A.', cnpj: '32.334.455/0001-90', grupo: 'Grupo Campo Belo', ind: 4 },
  { nome: 'Editora & Mídia Nacional S.A.', cnpj: '43.445.566/0001-01', grupo: 'Grupo Mídia Nacional', ind: 4 },
  { nome: 'Fibras & Papel Amazônia S.A.', cnpj: '54.556.677/0001-12', grupo: 'Grupo Amazônia', ind: 0 },
  { nome: 'AutoPeças Mercosul S.A.', cnpj: '65.667.788/0001-23', grupo: 'Grupo Mercosul', ind: 0 },
  { nome: 'Engenharia Global Infraestrutura S.A.', cnpj: '76.778.899/0001-34', grupo: 'Grupo Global', ind: 0 }
];

// ---- Gerador DETERMINÍSTICO de +100 clientes corporativos (nomes/CNPJ/grupo estáveis e únicos) ----
// Cada setor tem seus próprios prefixos/núcleos; o CNPJ é único por índice (base + i, dígitos derivados).
const SETORES_EXP = [
  { ind: 0, sufixoGrupo: 'Industrial', prefixos: ['Siderúrgica', 'Metalúrgica', 'Construtora', 'Engenharia', 'Indústria', 'Petroquímica', 'Fundição', 'Cimentos', 'Papel', 'Naval'], nucleos: ['Atlas', 'Bandeirantes', 'Planalto', 'Litoral', 'Serra', 'Ferrovia', 'Delta', 'Canhões', 'Minas', 'Pampa'] },
  { ind: 1, sufixoGrupo: 'Financeiro', prefixos: ['Banco', 'Financeira', 'Seguradora', 'Corretora', 'Crédito', 'Capital', 'Asset', 'Previdência', 'Investimentos', 'Pagamentos'], nucleos: ['Meridional', 'Central', 'Confiança', 'Primus', 'Vanguarda', 'Horizonte', 'Patrimônio', 'Fortaleza', 'Aliança', 'Magnus'] },
  { ind: 2, sufixoGrupo: 'Energia', prefixos: ['Energia', 'Geradora', 'Distribuidora', 'Eólica', 'Solar', 'Hidrelétrica', 'Petróleo', 'Gás', 'Renováveis', 'Termelétrica'], nucleos: ['Boreal', 'Sol Nascente', 'Ventania', 'Corrente', 'Cascata', 'Potência', 'Luminar', 'Andes', 'Pantanal', 'Tropical'] },
  { ind: 3, sufixoGrupo: 'Tecnologia', prefixos: ['Tech', 'Software', 'Telecom', 'Cloud', 'Data', 'Cyber', 'Digital', 'Sistemas', 'Redes', 'Plataforma'], nucleos: ['Quantum', 'Nimbus', 'Vortex', 'Pixel', 'Logic', 'Fiber', 'Orbit', 'Sinapse', 'Matrix', 'Vertex'] },
  { ind: 4, sufixoGrupo: 'Consumo', prefixos: ['Supermercados', 'Varejo', 'Alimentos', 'Bebidas', 'Lojas', 'Distribuidora', 'Atacado', 'Moda', 'Calçados', 'Cosméticos'], nucleos: ['Aurora', 'Primavera', 'Família', 'Economia', 'Estrela', 'Popular', 'Dom', 'Bela', 'Nacional', 'União'] },
  { ind: 5, sufixoGrupo: 'Saúde', prefixos: ['Hospital', 'Clínica', 'Farmacêutica', 'Laboratório', 'Diagnósticos', 'Saúde', 'Biotech', 'Odontologia', 'Medicina', 'Vida'] , nucleos: ['São Lucas', 'Esperança', 'Vital', 'Santa Maria', 'Bem-Estar', 'Longevidade', 'Núcleo', 'Pleno', 'Cura', 'Renascer'] }
];
const SUFIXOS_RS = ['S.A.', 'Ltda.', 'Participações S.A.', 'do Brasil S.A.', 'Holding S.A.'];
function cnpjSeq(i) {
  // CNPJ único e determinístico por índice: base fixa + i, no formato XX.XXX.XXX/0001-XX.
  const base = 20000000 + i * 137; // espaçado, único por i
  const s = String(base).padStart(8, '0');
  const dv = String((i * 7 + 13) % 100).padStart(2, '0');
  return `${s.slice(0, 2)}.${s.slice(2, 5)}.${s.slice(5, 8)}/0001-${dv}`;
}
// Enumera combinações DISTINTAS (prefixo × núcleo) por setor, em ordem fixa, até atingir a cota.
// Varre rodadas (prefixo p, núcleo (p+r) % 10) garantindo pares únicos dentro de cada setor.
function gerarClientesExtras(qtd) {
  const out = [];
  let i = 0;
  // offsets r de 0..9 geram 10 núcleos distintos por prefixo => 100 combos por setor.
  for (let r = 0; r < 10 && out.length < qtd; r++) {
    for (let s = 0; s < SETORES_EXP.length && out.length < qtd; s++) {
      const setor = SETORES_EXP[s];
      for (let p = 0; p < setor.prefixos.length && out.length < qtd; p++) {
        const pf = setor.prefixos[p];
        const nu = setor.nucleos[(p + r) % setor.nucleos.length];
        const suf = SUFIXOS_RS[(p + r + s) % SUFIXOS_RS.length];
        const nome = `${pf} ${nu} ${suf}`;
        const grupo = `Grupo ${nu} ${setor.sufixoGrupo}`;
        out.push({ nome, cnpj: cnpjSeq(++i), grupo, ind: setor.ind });
      }
    }
  }
  return out;
}

// Dedup por nome (garante nomes únicos). Os 100 extras formam o catálogo de PROSPECTS de abertura.
const _vistos = new Set(CLIENTES_BASE.map(c => c.nome));
const _extras = [];
for (const c of gerarClientesExtras(260)) {   // gera com folga e corta em 100 únicos
  if (_vistos.has(c.nome)) continue;
  _vistos.add(c.nome); _extras.push(c);
  if (_extras.length >= 100) break;
}

// CLIENTES = APENAS os clientes com projetos/PEPs ativos semeados (25 base). Estes são os ÚNICOS
// inseridos na tabela `clientes` do SQLite (dropdown da Pricing e tamborzinho busca_jobs).
export const CLIENTES = CLIENTES_BASE;

// PROSPECTS_ABERTURA = catálogo SEPARADO (+100 empresas) usado SOMENTE pelo gerador de demandas
// de abertura (01/02). NUNCA é inserido no banco pelo seed; o cliente só passa a existir em
// `clientes` quando o operador salvar a Pricing Tool / concluir a abertura.
export const PROSPECTS_ABERTURA = _extras;

// Projetos/PEPs iniciais com empresa + filial de abertura + CLIENTE REAL vinculado.
// Cada projeto aponta para um cliente do catálogo CLIENTES (vínculo fixo, nunca sorteado) e carrega
// o fiscal year (fy) do seu nome de oportunidade. LoS/Sub-LoS e demais dados financeiros do PEP
// são derivados no seed a partir do líder vinculado e das funções de server/derivados.js.
export const PROJETOS_SEED = [
  { projeto: 'PC.008.0004125', pep: 'PC.008.0004125-B.001', empresa: '0008', filial: 'PWCSC MG', cliente: 'Ômega Energia S.A.', fy: 2025 },
  { projeto: 'PC.001.0008910', pep: 'PC.001.0008910-B.001', empresa: '0001', filial: 'PWCAI SP', cliente: 'Grupo Andrade Holding S.A.', fy: 2025 },
  { projeto: 'PC.047.0608862', pep: 'PC.047.0608862-B.868', empresa: '0008', filial: 'PWCSC MG', cliente: 'Vértice Logística & Transportes S.A.', fy: 2024 },
  { projeto: 'PC.008.0005320', pep: 'PC.008.0005320-B.001', empresa: '0008', filial: 'PWCSC RJ', cliente: 'BioVida Farmacêutica S.A.', fy: 2025 },
  { projeto: 'PC.001.0009440', pep: 'PC.001.0009440-B.001', empresa: '0001', filial: 'PWCAI PR', cliente: 'Solaris Geração Renovável S.A.', fy: 2026 }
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
