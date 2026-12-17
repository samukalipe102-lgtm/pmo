// Seção 1 dos PDFs oficiais ("Identificação do Cliente, Projeto e Estrutura Fiscal"):
// completa os dados a partir do SQLite (PEP -> projeto pai, cliente, empresa, filial, LoS, centro de custo)
// antes de renderizar, para nenhum campo sair "—" quando o PEP existe no banco.
import { getDb } from '../db.js';
import { ENTIDADES } from '../escritorios-oficiais.js';

const vazio = (v) => v == null || String(v).trim() === '' || String(v).trim() === '—' || String(v).trim() === '-';
const baseDe = (c) => String(c || '').split(/-[BI]\./)[0];
const bp5 = (v) => { const n = String(v == null ? '' : v).replace(/\D/g, ''); return n ? (n.length >= 5 ? n.slice(-5) : n.padStart(5, '0')) : ''; };

function acharPep(db, ctx) {
  const cods = [ctx.pep, ctx.codigoPep, ctx.numeroPep, ctx.elementoCustoPep, ctx.codigoElementoPep, ctx.codigoPepGerado, ctx.pepCodigo, ctx.projeto, ctx.numeroProjeto]
    .filter(c => !vazio(c)).map(c => String(c).trim());
  for (const c of cods) {
    const r = db.prepare('SELECT * FROM projetos_peps WHERE codigo=?').get(c);
    if (r && /-[BI]\./.test(r.codigo)) return r;
    // Só o projeto pai informado: usa o PEP de honorários (-B.) ativo desse projeto.
    const filho = db.prepare("SELECT * FROM projetos_peps WHERE codigo LIKE ? AND codigo LIKE '%-B.%' ORDER BY (situacao='Ativo') DESC, codigo LIMIT 1").get(baseDe(c) + '-%');
    if (filho) return filho;
    if (r) return r;
  }
  return null;
}

// Nome completo da entidade legal PwC a partir do código da empresa (ex.: "0008").
export function nomeEmpresa(cod) {
  const c = String(cod || '').match(/\d{4}/)?.[0];
  const e = c && ENTIDADES.find(x => x.codigo === c);
  return e ? `${e.codigo} - ${e.razaoSocial || e.nome}` : (vazio(cod) ? '' : String(cod));
}

export function completarIdentificacao(ctx = {}) {
  let db;
  try { db = getDb(); } catch { return ctx; }
  const c = { ...ctx };
  const pep = acharPep(db, c);
  const nomeCli = (pep && pep.cliente) || c.cliente || c.clientePwcBrasil || c.razaoSocial;
  const cliRow = nomeCli ? (db.prepare('SELECT * FROM clientes WHERE nome=?').get(nomeCli)
    || db.prepare('SELECT * FROM clientes WHERE lower(nome) LIKE lower(?) ORDER BY length(nome) LIMIT 1').get(String(nomeCli).trim() + '%')) : null;
  const bpIn = bp5(c.bp || c.bpCliente || c.numeroCliente);
  const cli = cliRow || (bpIn ? db.prepare('SELECT * FROM clientes WHERE bp LIKE ?').get('%' + bpIn) : null);
  const lid = (n) => n ? db.prepare('SELECT * FROM colaboradores_lideranca WHERE nome=?').get(n) : null;
  const set = (k, v) => { if (vazio(c[k]) && !vazio(v)) c[k] = v; };

  // Razão social completa do cadastro prevalece sobre nomes curtos.
  if (cli && cli.nome) c.cliente = cli.nome; else set('cliente', nomeCli);
  set('bp', bp5((cli && cli.bp) || (pep && pep.bp) || bpIn));
  if (!vazio(c.bp)) c.bp = bp5(c.bp);
  set('cnpj', (cli && cli.cnpj) || (pep && pep.cnpj));
  if (pep) {
    const cod = String(pep.codigo);
    set('pep', /-[BI]\./.test(cod) ? cod : '');
    set('projeto', pep.projeto_pai || baseDe(cod));
    set('empresa', pep.empresa);
    set('escritorio', pep.escritorio);
    set('los', pep.los);
    set('subLos', pep.sub_los);
    set('centroCusto', pep.centro_custo);
    set('socio', pep.socio);
    set('gerente', pep.gerente);
  }
  set('pep', c.codigoPep || c.numeroPep || c.elementoCustoPep);
  if (!vazio(c.pep)) c.projeto = vazio(c.projeto) || /-[BI]\./.test(c.projeto) ? baseDe(c.pep) : c.projeto;
  else if (!vazio(c.projeto) || !vazio(c.numeroProjeto)) c.projeto = baseDe(c.projeto || c.numeroProjeto);
  // Chamado sem PEP (ex.: 01, 13, 14): responsáveis do cadastro do cliente.
  set('socio', cli && cli.socio);
  set('gerente', cli && cli.gerente);
  // Responsáveis -> LoS/Sub-LoS, escritório e centro de custo (fallback pela base oficial).
  const ger = lid(c.gerente), soc = lid(c.socio || c.parceiroSocio);
  [ger, soc].forEach(p => {
    if (!p) return;
    set('los', p.los);
    if (String(c.los || '').toUpperCase() === String(p.los || '').toUpperCase()) set('subLos', p.sub_los || p.subLos);   // Sub-LoS só da mesma LoS
    set('escritorio', p.escritorio); set('centroCusto', p.centro_custo || p.centroCusto);
  });
  set('escritorio', cli && cli.escritorio);
  set('los', cli && cli.los);
  set('empresa', c.empresaEmissora || c.empresaContratada);
  // Empresa: sempre "<código> - <razão social>" da entidade legal PwC.
  if (!vazio(c.empresa)) c.empresa = nomeEmpresa(c.empresa);
  else if (!vazio(c.escritorio)) {
    const pre = String(c.escritorio).trim().split(/\s+/)[0].toUpperCase();
    const e = ENTIDADES.find(x => x.prefixo === pre);
    if (e) c.empresa = `${e.codigo} - ${e.razaoSocial || e.nome}`;
  }
  // Sem nenhum Projeto/PEP no chamado: deixa explícito em vez de "—".
  if (!pep && vazio(c.pep)) { c.pep = 'Não vinculado a PEP'; if (vazio(c.projeto)) c.projeto = 'Não vinculado a projeto'; }
  return c;
}

// Chamado aberto só com o código do PEP/Projeto: herda cliente, BP, sócio e gerente do PEP no SQLite
// (sem mexer nos campos já preenchidos). Usado antes do checklist e da emissão dos documentos.
export function vincularClienteDoPep(f = {}) {
  let db; try { db = getDb(); } catch { return f; }
  const pep = acharPep(db, f);
  if (!pep) return f;
  const set = (k, v) => { if (vazio(f[k]) && !vazio(v)) f[k] = v; };
  set('cliente', pep.cliente); set('socio', pep.socio); set('gerente', pep.gerente);
  set('numeroProjeto', pep.projeto_pai || baseDe(pep.codigo));
  return f;
}
