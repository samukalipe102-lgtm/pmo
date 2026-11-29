// FONTE ÚNICA de Sócios e Gerentes (importada da planilha oficial
// Base_Contatos_Socios_e_Gerentes_PMO.xlsx, aba Socios_e_Gerentes).
// Alimenta a tabela SQLite colaboradores_lideranca e, a partir dela, TODO o sistema:
// gerador de demandas, assinatura/remetente dos e-mails, tamborzinhos/dropdowns da Pricing e dos
// chamados e os PDFs. NUNCA usar listas paralelas/aleatórias.
// Campos: nome, cargo (Sócio|Gerente), los, subLos, escritorio, centroCusto, email.
export const LIDERANCA = [
  // ---- 18 Sócios ----
  { nome: 'André Cavalcanti', cargo: 'Sócio', los: 'ADVISORY', subLos: 'TAX TLS', escritorio: 'Curitiba - PR', centroCusto: 'CC5543', email: 'andre.cavalcanti@corp.com.br' },
  { nome: 'Ana Beatriz Moraes', cargo: 'Sócio', los: 'ADVISORY', subLos: 'CONSULTING', escritorio: 'PWCSC São Paulo', centroCusto: 'CC3310', email: 'ana.beatriz.moraes@corp.com.br' },
  { nome: 'Carlos Drummond', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCSC São Paulo', centroCusto: 'CC3105', email: 'carlos.drummond@corp.com.br' },
  { nome: 'Cláudia Monteiro', cargo: 'Sócio', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'Rio de Janeiro - RJ', centroCusto: 'CC4120', email: 'claudia.monteiro@corp.com.br' },
  { nome: 'Eduardo Lima', cargo: 'Sócio', los: 'ADVISORY', subLos: 'DEALS', escritorio: 'PWCSC São Paulo', centroCusto: 'CC5210', email: 'eduardo.lima@corp.com.br' },
  { nome: 'Fernando Albuquerque', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'Belo Horizonte - MG', centroCusto: 'CC3410', email: 'fernando.albuquerque@corp.com.br' },
  { nome: 'Gustavo Faria', cargo: 'Sócio', los: 'TAX', subLos: 'TAX LEGAL', escritorio: 'Campinas - SP', centroCusto: 'CC4315', email: 'gustavo.faria@corp.com.br' },
  { nome: 'Helena Bittencourt', cargo: 'Sócio', los: 'ADVISORY', subLos: 'RISK ASSURANCE', escritorio: 'Porto Alegre - RS', centroCusto: 'CC5410', email: 'helena.bittencourt@corp.com.br' },
  { nome: 'Henrique Vasconcelos', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'Brasília - DF', centroCusto: 'CC3610', email: 'henrique.vasconcelos@corp.com.br' },
  { nome: 'Marcelo Braga', cargo: 'Sócio', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'PWCSC São Paulo', centroCusto: 'CC4108', email: 'marcelo.braga@corp.com.br' },
  { nome: 'Marcos Tavares', cargo: 'Sócio', los: 'ADVISORY', subLos: 'CONSULTING', escritorio: 'Recife - PE', centroCusto: 'CC5710', email: 'marcos.tavares@corp.com.br' },
  { nome: 'Patrícia Alencar', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'Salvador - BA', centroCusto: 'CC3810', email: 'patricia.alencar@corp.com.br' },
  { nome: 'Renata Prado', cargo: 'Sócio', los: 'ADVISORY', subLos: 'ASR AUDIT', escritorio: 'Curitiba - PR', centroCusto: 'CC2357', email: 'renata.prado@corp.com.br' },
  { nome: 'Ricardo Mendes', cargo: 'Sócio', los: 'TAX', subLos: 'TAX TLS', escritorio: 'Ribeirão Preto - SP', centroCusto: 'CC4510', email: 'ricardo.mendes@corp.com.br' },
  { nome: 'Roberto Nogueira', cargo: 'Sócio', los: 'ADVISORY', subLos: 'DEALS', escritorio: 'Florianópolis - SC', centroCusto: 'CC5810', email: 'roberto.nogueira@corp.com.br' },
  { nome: 'Rodrigo Sampaio', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'Goiânia - GO', centroCusto: 'CC3910', email: 'rodrigo.sampaio@corp.com.br' },
  { nome: 'Tatiana Guimarães', cargo: 'Sócio', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'Sorocaba - SP', centroCusto: 'CC4610', email: 'tatiana.guimaraes@corp.com.br' },
  { nome: 'Vanessa Rezende', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCSC São Paulo', centroCusto: 'CC3310', email: 'vanessa.rezende@corp.com.br' },
  // ---- 19 Gerentes ----
  { nome: 'Amanda Nogueira', cargo: 'Gerente', los: 'ADVISORY', subLos: 'TAX TLS', escritorio: 'Curitiba - PR', centroCusto: 'CC5543', email: 'amanda.nogueira@corp.com.br' },
  { nome: 'Bruno Carvalho', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCSC São Paulo', centroCusto: 'CC3105', email: 'bruno.carvalho@corp.com.br' },
  { nome: 'Camila Ribeiro', cargo: 'Gerente', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'Rio de Janeiro - RJ', centroCusto: 'CC4120', email: 'camila.ribeiro@corp.com.br' },
  { nome: 'Carolina Freitas', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCSC São Paulo', centroCusto: 'CC3310', email: 'carolina.freitas@corp.com.br' },
  { nome: 'Diego Moreira', cargo: 'Gerente', los: 'ADVISORY', subLos: 'DEALS', escritorio: 'PWCSC São Paulo', centroCusto: 'CC5210', email: 'diego.moreira@corp.com.br' },
  { nome: 'Felipe Barros', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'Belo Horizonte - MG', centroCusto: 'CC3410', email: 'felipe.barros@corp.com.br' },
  { nome: 'Fernanda Rocha', cargo: 'Gerente', los: 'TAX', subLos: 'TAX LEGAL', escritorio: 'Campinas - SP', centroCusto: 'CC4315', email: 'fernanda.rocha@corp.com.br' },
  { nome: 'Gabriel Soares', cargo: 'Gerente', los: 'ADVISORY', subLos: 'RISK ASSURANCE', escritorio: 'Porto Alegre - RS', centroCusto: 'CC5410', email: 'gabriel.soares@corp.com.br' },
  { nome: 'Juliana Prado', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'Brasília - DF', centroCusto: 'CC3610', email: 'juliana.prado@corp.com.br' },
  { nome: 'Larissa Teixeira', cargo: 'Gerente', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'PWCSC São Paulo', centroCusto: 'CC4108', email: 'larissa.teixeira@corp.com.br' },
  { nome: 'Letícia Monteiro', cargo: 'Gerente', los: 'ADVISORY', subLos: 'CONSULTING', escritorio: 'Recife - PE', centroCusto: 'CC5710', email: 'leticia.monteiro@corp.com.br' },
  { nome: 'Lucas Andrade', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCSC São Paulo', centroCusto: 'CC3310', email: 'lucas.andrade@corp.com.br' },
  { nome: 'Mariana Costa', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'Salvador - BA', centroCusto: 'CC3810', email: 'mariana.costa@corp.com.br' },
  { nome: 'Matheus Pires', cargo: 'Gerente', los: 'TAX', subLos: 'TAX TLS', escritorio: 'Ribeirão Preto - SP', centroCusto: 'CC4510', email: 'matheus.pires@corp.com.br' },
  { nome: 'Natália Campos', cargo: 'Gerente', los: 'ADVISORY', subLos: 'DEALS', escritorio: 'Florianópolis - SC', centroCusto: 'CC5810', email: 'natalia.campos@corp.com.br' },
  { nome: 'Priscila Duarte', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'Goiânia - GO', centroCusto: 'CC3910', email: 'priscila.duarte@corp.com.br' },
  { nome: 'Rafael Siqueira', cargo: 'Gerente', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'Sorocaba - SP', centroCusto: 'CC4610', email: 'rafael.siqueira@corp.com.br' },
  { nome: 'Renata Oliveira', cargo: 'Gerente', los: 'ADVISORY', subLos: 'CONSULTING', escritorio: 'São José dos Campos - SP', centroCusto: 'CC5910', email: 'renata.oliveira@corp.com.br' },
  { nome: 'Thiago Martins', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'Maringá - PR', centroCusto: 'CC3950', email: 'thiago.martins@corp.com.br' }
];

export const SOCIOS_LID = LIDERANCA.filter(x => x.cargo === 'Sócio');
export const GERENTES_LID = LIDERANCA.filter(x => x.cargo === 'Gerente');
export function emailDe(nome) {
  const p = LIDERANCA.find(x => x.nome === nome);
  if (p) return p.email;
  return nome ? String(nome).toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.') + '@corp.com.br' : null;
}
