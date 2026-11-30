// Registro de Empresas Contratadas e Escritórios/Filiais emissores.
// A NF (serviços 06/09/10) é emitida OBRIGATORIAMENTE pela empresa + filial onde
// o Projeto/PEP foi aberto. Cada filial tem endereço, município/UF, CNPJ e IM próprios.
//
// FONTE ÚNICA da estrutura: server/escritorios-oficiais.js (entidade legal + filial).
// Este módulo mantém a superfície de API usada por PDFs/demandas/conclusão.
import {
  ENTIDADES, FILIAIS_OFICIAIS, ESCRITORIOS_OFICIAIS,
  entidadeDaEmpresa, parseEscritorio, empresaRotulo
} from './escritorios-oficiais.js';

// Empresas Contratadas indexadas por código (derivadas da estrutura oficial).
export const EMPRESAS = Object.fromEntries(
  ENTIDADES.map(e => [e.codigo, { codigo: e.codigo, nome: e.nome, cnpjBase: e.cnpjBase, prefixo: e.prefixo }])
);

// Escritórios/filiais com dados fiscais reais do PRESTADOR, indexados pela chave oficial "PREFIXO SIGLA".
export const ESCRITORIOS = Object.fromEntries(
  ESCRITORIOS_OFICIAIS.map(e => {
    const fil = FILIAIS_OFICIAIS.find(f => f.sigla === e.sigla);
    return [e.escritorio, {
      rotulo: e.cidadeUf, cidade: e.cidade, uf: e.uf,
      endereco: fil.endereco, cep: fil.cep, im: fil.im, cnpjFilial: fil.cnpjFilial,
      prefixo: e.prefixo, sigla: e.sigla, empresaCodigo: e.empresaCodigo
    }];
  })
);

// Resolve um escritório a partir de QUALQUER formato (oficial "PWCRV SP" ou legado
// "Curitiba - PR", "PWCSC São Paulo", "São Paulo", "SP").
export function resolveEscritorio(nome) {
  if (!nome) return null;
  const p = parseEscritorio(nome);
  if (p) {
    return {
      chave: p.escritorio, rotulo: p.cidadeUf, cidade: p.cidade, uf: p.uf,
      endereco: p.endereco, cep: p.cep, im: p.im, cnpjFilial: p.cnpjFilial,
      prefixo: p.prefixo, sigla: p.sigla, empresaCodigo: p.empresaCodigo
    };
  }
  return null;
}

export function resolveEmpresa(codigoOuNome) {
  if (!codigoOuNome) return null;
  const ent = entidadeDaEmpresa(codigoOuNome);
  if (ent) return { codigo: ent.codigo, nome: ent.nome, cnpjBase: ent.cnpjBase, prefixo: ent.prefixo };
  return EMPRESAS['0008'];
}

// Monta o bloco PRESTADOR do PDF a partir da empresa + escritório de origem do Projeto/PEP.
// Quando o escritório traz prefixo (ex.: "PWCRV SP"), a entidade legal dele PREVALECE sobre
// a empresa informada — é a filial que trava a NF.
export function prestadorPara(empresaCod, escritorioNome) {
  const esc = resolveEscritorio(escritorioNome) || resolveEscritorio('PWCSC SP');
  const emp = resolveEmpresa(esc.empresaCodigo) || resolveEmpresa(empresaCod) || EMPRESAS['0008'];
  return {
    nome: `${emp.codigo} - ${emp.nome}`,
    cnpj: `${emp.cnpjBase}/${esc.cnpjFilial}`,
    im: esc.im,
    endereco: esc.endereco,
    municipio: `${esc.cidade} - ${esc.uf}`,
    cep: esc.cep,
    empresaCodigo: emp.codigo,
    escritorioChave: esc.chave,
    escritorioRotulo: esc.chave
  };
}
