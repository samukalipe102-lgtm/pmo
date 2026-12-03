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
import { cnpjComDV } from './derivados.js';

// CNPJ da MATRIZ informado pelo usuário para firmas fora do cadastro de escritórios (ex.: 0037).
// Atenção: o valor de 0037 foi recebido com dígito verificador que não confere (mantido como informado).
const MATRIZ_AVULSA = { '0037': { nome: 'PwC Strategy& do Brasil', cnpj: '19.633.903/0001-75' } };

// CNPJ do estabelecimento: raiz da entidade + ordem da filial (SP = 0001, depois na ordem oficial),
// com dígitos verificadores calculados (módulo 11).
function cnpjDoEstabelecimento(cnpjBase, sigla) {
  const ordem = Math.max(0, FILIAIS_OFICIAIS.findIndex(f => f.sigla === sigla)) + 1;
  return cnpjComDV(String(cnpjBase).replace(/\D/g, '') + String(ordem).padStart(4, '0'));
}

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
  const ent = ENTIDADES.find(e => e.codigo === emp.codigo) || {};
  const fil = FILIAIS_OFICIAIS.find(f => f.sigla === esc.sigla) || {};
  const avulsa = MATRIZ_AVULSA[String(empresaCod || '').match(/\d{4}/)?.[0]];
  return {
    nome: `${emp.codigo} - ${emp.nome}`,
    razaoSocial: ent.razaoSocial || emp.nome,
    cnpj: cnpjDoEstabelecimento(emp.cnpjBase, esc.sigla),
    im: (fil.imPorEntidade && fil.imPorEntidade[emp.codigo]) || esc.im,
    ie: 'ISENTO',
    cidade: esc.cidade, uf: esc.uf,
    endereco: esc.endereco,
    municipio: `${esc.cidade} - ${esc.uf}`,
    cep: esc.cep,
    empresaCodigo: emp.codigo,
    escritorioChave: esc.chave,
    escritorioRotulo: esc.chave,
    ...(avulsa && !ENTIDADES.some(e => e.codigo === String(empresaCod).match(/\d{4}/)?.[0]) ? { nome: avulsa.nome, razaoSocial: avulsa.nome, cnpj: avulsa.cnpj, empresaCodigo: '0037' } : {})
  };
}
