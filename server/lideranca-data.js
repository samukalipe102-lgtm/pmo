// FONTE ÚNICA de Sócios e Gerentes (importada da planilha oficial
// Base_Contatos_Socios_e_Gerentes_PMO.xlsx, aba Socios_e_Gerentes).
// Alimenta a tabela SQLite colaboradores_lideranca e, a partir dela, TODO o sistema:
// gerador de demandas, assinatura/remetente dos e-mails, tamborzinhos/dropdowns da Pricing e dos
// chamados e os PDFs. NUNCA usar listas paralelas/aleatórias.
// Campos: nome, cargo (Sócio|Gerente), los, subLos, escritorio, centroCusto, email.
// O escritório segue a estrutura oficial "PREFIXO SIGLA" (entidade legal + filial),
// definida em server/escritorios-oficiais.js.
export const LIDERANCA = [
  // ---- 18 Sócios ----
  { nome: 'André Cavalcanti', cargo: 'Sócio', los: 'ADVISORY', subLos: 'TAX TLS', escritorio: 'PWCSC PR', centroCusto: 'CC5543', email: 'andre.cavalcanti@corp.com.br' },
  { nome: 'Ana Beatriz Moraes', cargo: 'Sócio', los: 'ADVISORY', subLos: 'CONSULTING', escritorio: 'PWCAC SP', centroCusto: 'CC3310', email: 'ana.beatriz.moraes@corp.com.br' },
  { nome: 'Carlos Drummond', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI SP', centroCusto: 'CC3105', email: 'carlos.drummond@corp.com.br' },
  { nome: 'Cláudia Monteiro', cargo: 'Sócio', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'PWCSC RJ', centroCusto: 'CC4120', email: 'claudia.monteiro@corp.com.br' },
  { nome: 'Eduardo Lima', cargo: 'Sócio', los: 'ADVISORY', subLos: 'DEALS', escritorio: 'PWCRV SP', centroCusto: 'CC5210', email: 'eduardo.lima@corp.com.br' },
  { nome: 'Fernando Albuquerque', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI MG', centroCusto: 'CC3410', email: 'fernando.albuquerque@corp.com.br' },
  { nome: 'Gustavo Faria', cargo: 'Sócio', los: 'TAX', subLos: 'TAX LEGAL', escritorio: 'PWCSC Campinas', centroCusto: 'CC4315', email: 'gustavo.faria@corp.com.br' },
  { nome: 'Helena Bittencourt', cargo: 'Sócio', los: 'ADVISORY', subLos: 'RISK ASSURANCE', escritorio: 'PWCAC RS', centroCusto: 'CC5410', email: 'helena.bittencourt@corp.com.br' },
  { nome: 'Henrique Vasconcelos', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI DF', centroCusto: 'CC3610', email: 'henrique.vasconcelos@corp.com.br' },
  { nome: 'Marcelo Braga', cargo: 'Sócio', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'PWCSC SP', centroCusto: 'CC4108', email: 'marcelo.braga@corp.com.br' },
  { nome: 'Marcos Tavares', cargo: 'Sócio', los: 'ADVISORY', subLos: 'CONSULTING', escritorio: 'PWCAC PE', centroCusto: 'CC5710', email: 'marcos.tavares@corp.com.br' },
  { nome: 'Patrícia Alencar', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI BA', centroCusto: 'CC3810', email: 'patricia.alencar@corp.com.br' },
  { nome: 'Renata Prado', cargo: 'Sócio', los: 'ADVISORY', subLos: 'ASR AUDIT', escritorio: 'PWCAI PR', centroCusto: 'CC2357', email: 'renata.prado@corp.com.br' },
  { nome: 'Ricardo Mendes', cargo: 'Sócio', los: 'TAX', subLos: 'TAX TLS', escritorio: 'PWCSC Ribeirão Preto', centroCusto: 'CC4510', email: 'ricardo.mendes@corp.com.br' },
  { nome: 'Roberto Nogueira', cargo: 'Sócio', los: 'ADVISORY', subLos: 'DEALS', escritorio: 'PWCRV SC', centroCusto: 'CC5810', email: 'roberto.nogueira@corp.com.br' },
  { nome: 'Rodrigo Sampaio', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI GO', centroCusto: 'CC3910', email: 'rodrigo.sampaio@corp.com.br' },
  { nome: 'Tatiana Guimarães', cargo: 'Sócio', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'PWCSC Sorocaba', centroCusto: 'CC4610', email: 'tatiana.guimaraes@corp.com.br' },
  { nome: 'Vanessa Rezende', cargo: 'Sócio', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI SP', centroCusto: 'CC3310', email: 'vanessa.rezende@corp.com.br' },
  // ---- 19 Gerentes ----
  { nome: 'Amanda Nogueira', cargo: 'Gerente', los: 'ADVISORY', subLos: 'TAX TLS', escritorio: 'PWCSC PR', centroCusto: 'CC5543', email: 'amanda.nogueira@corp.com.br' },
  { nome: 'Bruno Carvalho', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI SP', centroCusto: 'CC3105', email: 'bruno.carvalho@corp.com.br' },
  { nome: 'Camila Ribeiro', cargo: 'Gerente', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'PWCSC RJ', centroCusto: 'CC4120', email: 'camila.ribeiro@corp.com.br' },
  { nome: 'Carolina Freitas', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI SP', centroCusto: 'CC3310', email: 'carolina.freitas@corp.com.br' },
  { nome: 'Diego Moreira', cargo: 'Gerente', los: 'ADVISORY', subLos: 'DEALS', escritorio: 'PWCRV SP', centroCusto: 'CC5210', email: 'diego.moreira@corp.com.br' },
  { nome: 'Felipe Barros', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI MG', centroCusto: 'CC3410', email: 'felipe.barros@corp.com.br' },
  { nome: 'Fernanda Rocha', cargo: 'Gerente', los: 'TAX', subLos: 'TAX LEGAL', escritorio: 'PWCSC Campinas', centroCusto: 'CC4315', email: 'fernanda.rocha@corp.com.br' },
  { nome: 'Gabriel Soares', cargo: 'Gerente', los: 'ADVISORY', subLos: 'RISK ASSURANCE', escritorio: 'PWCAC RS', centroCusto: 'CC5410', email: 'gabriel.soares@corp.com.br' },
  { nome: 'Juliana Prado', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI DF', centroCusto: 'CC3610', email: 'juliana.prado@corp.com.br' },
  { nome: 'Larissa Teixeira', cargo: 'Gerente', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'PWCSC SP', centroCusto: 'CC4108', email: 'larissa.teixeira@corp.com.br' },
  { nome: 'Letícia Monteiro', cargo: 'Gerente', los: 'ADVISORY', subLos: 'CONSULTING', escritorio: 'PWCAC PE', centroCusto: 'CC5710', email: 'leticia.monteiro@corp.com.br' },
  { nome: 'Lucas Andrade', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI SP', centroCusto: 'CC3310', email: 'lucas.andrade@corp.com.br' },
  { nome: 'Mariana Costa', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI BA', centroCusto: 'CC3810', email: 'mariana.costa@corp.com.br' },
  { nome: 'Matheus Pires', cargo: 'Gerente', los: 'TAX', subLos: 'TAX TLS', escritorio: 'PWCSC Ribeirão Preto', centroCusto: 'CC4510', email: 'matheus.pires@corp.com.br' },
  { nome: 'Natália Campos', cargo: 'Gerente', los: 'ADVISORY', subLos: 'DEALS', escritorio: 'PWCRV SC', centroCusto: 'CC5810', email: 'natalia.campos@corp.com.br' },
  { nome: 'Priscila Duarte', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI GO', centroCusto: 'CC3910', email: 'priscila.duarte@corp.com.br' },
  { nome: 'Rafael Siqueira', cargo: 'Gerente', los: 'TAX', subLos: 'TAX TAXES', escritorio: 'PWCSC Sorocaba', centroCusto: 'CC4610', email: 'rafael.siqueira@corp.com.br' },
  { nome: 'Renata Oliveira', cargo: 'Gerente', los: 'ADVISORY', subLos: 'CONSULTING', escritorio: 'PWCAC SJC', centroCusto: 'CC5910', email: 'renata.oliveira@corp.com.br' },
  { nome: 'Thiago Martins', cargo: 'Gerente', los: 'ASSURANCE', subLos: 'ASR AUDIT', escritorio: 'PWCAI Maringá', centroCusto: 'CC3950', email: 'thiago.martins@corp.com.br' }
];

// Código oficial da planilha: SOC-01..SOC-18 (Sócios) e GER-01..GER-19 (Gerentes), na ordem acima.
(() => { let sc = 0, gc = 0; LIDERANCA.forEach(p => { p.codigo = p.cargo === 'Sócio' ? 'SOC-' + String(++sc).padStart(2, '0') : 'GER-' + String(++gc).padStart(2, '0'); }); })();

export const SOCIOS_LID = LIDERANCA.filter(x => x.cargo === 'Sócio');
export const GERENTES_LID = LIDERANCA.filter(x => x.cargo === 'Gerente');
export function emailDe(nome) {
  const p = LIDERANCA.find(x => x.nome === nome);
  if (p) return p.email;
  return nome ? String(nome).toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.') + '@corp.com.br' : null;
}
