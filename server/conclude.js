// Lógica de CONCLUSÃO oficial dos chamados:
// - Serviços 02/03/04: gera códigos de Projeto/PEP e persiste na base (alimenta tamborzinhos).
// - Serviços 06/07: gera NFS-e sequencial (prestador/prefeitura da filial de abertura) sem digitação manual.
// - Serviço 09: carimba a NFS-e como CANCELADA.
// Retorna o resultado + anexos gerados (NÃO envia e-mail: o operador envia manualmente depois).
import { getDb, nextSequence } from './db.js';
import { getService } from './catalog.js';
import { gerarNfsePdf } from './pdf/nfse.js';
import * as docs from './pdf/docs.js';
import { prestadorPara } from './empresas.js';

const nowBR = () => new Date().toLocaleString('pt-BR');

// Busca a Empresa/Escritório de origem de um Projeto/PEP na base.
function origemProjetoPep(codigo) {
  if (!codigo) return null;
  const db = getDb();
  const base = String(codigo).split('-B.')[0];
  // Prioriza o match EXATO do código informado; só então cai para o projeto base.
  const exato = db.prepare("SELECT escritorio, empresa, los, cliente, socio, gerente FROM projetos_peps WHERE codigo = ?").get(codigo);
  if (exato) return exato;
  const row = db.prepare("SELECT escritorio, empresa, los, cliente, socio, gerente FROM projetos_peps WHERE codigo = ? OR codigo LIKE ? ORDER BY (tipo='projeto') DESC LIMIT 1")
    .get(base, base + '-B.%');
  return row || null;
}

function salvarCliente(f) {
  const db = getDb();
  if (!f.cliente) return;
  const ex = db.prepare('SELECT id FROM clientes WHERE nome = ?').get(f.cliente);
  if (!ex) {
    db.prepare(`INSERT INTO clientes (nome,cnpj,grupo_economico,socio,gerente,los,escritorio,criado_em)
      VALUES (?,?,?,?,?,?,?,?)`).run(
      f.cliente, f.cnpj || null, f.grupoEconomico || null, f.socio || null,
      f.gerente || null, f.los || null, f.escritorio || null, nowBR());
  }
}
function salvarProjetoPep(codigo, tipo, f, protocolo, pai) {
  const db = getDb();
  const ex = db.prepare('SELECT id FROM projetos_peps WHERE codigo = ?').get(codigo);
  if (ex) return;
  // Escritório de origem: usa o escritório do gerente (02) ou o escritório informado;
  // herda do projeto pai quando for PEP apoio/espelho e o campo vier vazio.
  let escritorio = f.escritorioGerente || f.escritorio || f.novoEscritorio || null;
  let empresa = empresaDeCodigo(codigo);
  if (!escritorio && pai) {
    const orig = db.prepare('SELECT escritorio, empresa FROM projetos_peps WHERE codigo = ? OR codigo LIKE ? LIMIT 1').get(pai, pai + '-B.%');
    if (orig) { escritorio = orig.escritorio; empresa = orig.empresa || empresa; }
  }
  db.prepare(`INSERT INTO projetos_peps (codigo,tipo,projeto_pai,cliente,socio,gerente,centro_custo,escritorio,empresa,los,situacao,protocolo,criado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    codigo, tipo, pai || null, f.cliente || null, f.socio || f.socioPrincipal || null,
    f.gerente || f.gerentePrincipal || null, f.centroCusto || null, escritorio,
    empresa, f.los || null, 'Ativo', protocolo, nowBR());
}

// A parte "0XX" do código PC.0XX.xxxxxxx é o código da empresa contratada.
function empresaDeCodigo(codigo) {
  const m = String(codigo || '').match(/^PC\.(\d{3})\./);
  if (!m) return '0008';
  return '0' + m[1]; // PC.008 -> 0008
}

function novoNumeroProjeto() {
  const seq = nextSequence('projeto'); // ex 4125
  return `PC.008.${String(seq).padStart(7, '0')}`;
}
function proximoPepApoio(projetoPrincipal) {
  const db = getDb();
  // projetoPrincipal pode ser PC.008.0004125 ou PC.008.0004125-B.001
  const base = projetoPrincipal.split('-B.')[0];
  const existentes = db.prepare("SELECT codigo FROM projetos_peps WHERE codigo LIKE ?").all(base + '-B.%');
  let max = 1;
  for (const e of existentes) {
    const n = parseInt(e.codigo.split('-B.')[1], 10);
    if (n > max) max = n;
  }
  return `${base}-B.${String(max + 1).padStart(3, '0')}`;
}

export async function concluirChamado(protocolo) {
  const db = getDb();
  const ch = db.prepare('SELECT * FROM chamados WHERE protocolo = ?').get(protocolo);
  if (!ch) throw new Error('Chamado não encontrado');
  const f = JSON.parse(ch.form_data || '{}');
  const servico = getService(ch.servico_id);
  const resultado = { protocolo, servicoId: ch.servico_id, dataHora: nowBR() };
  const anexos = []; // {filename, content(Buffer), mime}

  salvarCliente(f);

  // ---- Abertura de Projeto Cobrável (02) ----
  if (ch.servico_id === 2) {
    const proj = novoNumeroProjeto();
    const pep = `${proj}-B.001`;
    resultado.numeroProjeto = proj;
    resultado.codigoPep = pep;
    salvarProjetoPep(proj, 'projeto', f, protocolo, null);
    salvarProjetoPep(pep, 'pep_principal', f, protocolo, proj);
    anexos.push({ filename: `Confirmacao_Cadastro_PEP_${pep}.pdf`, mime: 'application/pdf',
      content: await docs.docConfirmacaoPep({ ...f, protocolo, dataHora: resultado.dataHora, numeroProjeto: proj, codigoPep: pep, empresa: empresaDeCodigo(proj), escritorio: f.escritorioGerente || f.escritorio, valorProposta: f.valorBruto }) });
  }

  // ---- PEP Apoio (03) ----
  if (ch.servico_id === 3) {
    const principal = f.projetoPrincipal || 'PC.008.0004125-B.001';
    const novo = proximoPepApoio(principal);
    resultado.projetoPrincipal = principal;
    resultado.codigoPep = novo;
    salvarProjetoPep(novo, 'pep_apoio', f, protocolo, principal.split('-B.')[0]);
    anexos.push({ filename: `Confirmacao_Cadastro_PEP_${novo}.pdf`, mime: 'application/pdf',
      content: await docs.docConfirmacaoPep({ ...f, protocolo, dataHora: resultado.dataHora, numeroProjeto: principal, codigoPep: novo, empresa: empresaDeCodigo(novo), escritorio: f.escritorio }) });
  }

  // ---- PEP Espelho (04) ----
  if (ch.servico_id === 4) {
    const original = f.projetoOriginal || 'PC.047.608862-B.868';
    const base = original.split('-B.')[0];
    const novo = `${base}-B.${String(parseInt((original.split('-B.')[1] || '868'), 10) + 1).padStart(3, '0')}`;
    resultado.projetoOriginal = original;
    resultado.codigoPep = novo;
    resultado.instrucao = 'PEP Espelho criado com sucesso. Favor providenciar a transferência dos lançamentos do PEP anterior e solicitar o encerramento do PEP original.';
    salvarProjetoPep(novo, 'pep_espelho', f, protocolo, base);
    // marca o anterior como substituído
    db.prepare("UPDATE projetos_peps SET situacao='Substituido' WHERE codigo = ?").run(original);
    anexos.push({ filename: `Confirmacao_Cadastro_PEP_${novo}.pdf`, mime: 'application/pdf',
      content: await docs.docConfirmacaoPep({ ...f, protocolo, dataHora: resultado.dataHora, numeroProjeto: base, codigoPep: novo, empresa: empresaDeCodigo(novo), escritorio: f.novoEscritorio || f.escritorio }) });
  }

  // ---- Emissão de NF (06) e ND (07): gera NFS-e sequencial ----
  if (ch.servico_id === 6 || ch.servico_id === 7) {
    const num = String(nextSequence('nfse')).padStart(7, '0'); // 0000143...
    const valor = Number(f.valorBruto || f.valorDespesa || 0);
    resultado.numeroNfse = `${num} - Série E`;
    // Prestador herdado da empresa + escritório onde o Projeto/PEP foi aberto.
    const origem = origemProjetoPep(f.numeroPep || f.numeroProjeto || f.codigoPep);
    const empresa = f.empresaEmissora || origem?.empresa || '0008';
    const escritorio = f.escritorioEmissor || origem?.escritorio || f.escritorioGerente || 'São Paulo';
    const prestador = prestadorPara(empresa, escritorio);
    resultado.empresaEmissora = prestador.nome;
    resultado.escritorioEmissor = prestador.escritorioRotulo;
    const pdf = await gerarNfsePdf({
      numero: num, serie: 'E', dataHora: nowBR(), competencia: new Date().toLocaleDateString('pt-BR').slice(3), verificacao: 'OK',
      prestador,
      tomador: { nome: f.cliente, cnpj: f.cnpj || f.numeroCliente || '—', endereco: f.enderecoCliente || 'Conforme cadastro', municipio: f.municipioCliente || prestador.municipio },
      itens: [{ qtd: 1, descricao: f.historico || (ch.servico_id === 7 ? 'Reembolso de despesas' : 'Serviços prestados'), unitario: valor, subtotal: valor }],
      referencia: f.numeroProjeto || f.numeroPep || '-', vencimento: f.vencimento || f.dataVencimento || '-',
      valorServicos: valor, cancelada: null,
      projeto: f.numeroProjeto || (f.numeroPep ? String(f.numeroPep).split('-B.')[0] : '-'), pep: f.numeroPep || f.codigoPep || '-', protocolo,
      codigoServico: f.codigoServicos ? ('Código LC 116/2003: ' + f.codigoServicos) : undefined
    });
    anexos.push({ filename: `NFSe_${num}_SerieE.pdf`, mime: 'application/pdf', content: pdf });
  }

  // ---- Cancelamento de NF (09): carimba a NFS-e (mesma empresa/filial de origem) ----
  if (ch.servico_id === 9) {
    const valor = Number(f.valorBrutoNf || 0);
    const origem = origemProjetoPep(f.codigoPep || f.numeroProjeto);
    const prestador = prestadorPara(f.empresaEmissora || origem?.empresa || '0008', f.escritorioEmissor || origem?.escritorio || 'São Paulo');
    resultado.empresaEmissora = prestador.nome;
    resultado.escritorioEmissor = prestador.escritorioRotulo;
    const pdf = await gerarNfsePdf({
      numero: String(f.numeroNf || '0000142').padStart(7, '0'), serie: 'E',
      dataHora: f.dataEmissaoNf || '10/11/2026', competencia: '11/2026', verificacao: 'OK',
      prestador,
      tomador: { nome: f.cliente, cnpj: f.cnpj || '—', endereco: f.enderecoCliente || 'Conforme cadastro', municipio: f.municipioCliente || prestador.municipio },
      itens: [{ qtd: 1, descricao: 'Serviços prestados', unitario: valor, subtotal: valor }],
      referencia: f.numeroProjeto || '-', vencimento: '-', valorServicos: valor,
      projeto: f.numeroProjeto || (f.codigoPep ? String(f.codigoPep).split('-B.')[0] : '-'), pep: f.codigoPep || '-', protocolo,
      cancelada: { protocolo, dataHora: nowBR(), aprovador: f.nomeAprovador || f.aprovador || 'Aprovador' }
    });
    resultado.canceladaNf = f.numeroNf;
    anexos.push({ filename: `NFSe_Cancelada_Carimbada.pdf`, mime: 'application/pdf', content: pdf });
  }

  // Atualiza o chamado
  db.prepare(`UPDATE chamados SET status=?, concluido_em=?, conclusao=? WHERE protocolo=?`)
    .run(ch.servico_id === 9 ? 'Cancelado' : 'Concluído', nowBR(), JSON.stringify(resultado), protocolo);
  db.prepare(`INSERT INTO timeline (protocolo,ts,tipo,descricao,meta) VALUES (?,?,?,?,?)`)
    .run(protocolo, nowBR(), 'conclusao', `Conclusão oficial: ${servico.nome}`, JSON.stringify(resultado));

  // Persiste anexos no disco e registra
  const saved = [];
  for (const a of anexos) saved.push(await persistAnexo(protocolo, a));

  return { resultado, anexos: saved };
}

import fs from 'node:fs';
import path from 'node:path';
let dataDir = null;
export function initConclude(userDataPath) {
  dataDir = userDataPath || path.join(process.cwd(), 'data');
  fs.mkdirSync(path.join(dataDir, 'pdfs'), { recursive: true });
}
async function persistAnexo(protocolo, a) {
  const db = getDb();
  const rel = path.join('pdfs', `${protocolo}_${a.filename}`);
  fs.writeFileSync(path.join(dataDir, rel), a.content);
  db.prepare(`INSERT INTO anexos (protocolo,nome,mime,origem,caminho_rel,criado_em) VALUES (?,?,?,?,?,?)`)
    .run(protocolo, a.filename, a.mime, 'gerado', rel, nowBR());
  return { filename: a.filename, mime: a.mime, caminho_rel: rel };
}
