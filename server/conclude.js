// Lógica de CONCLUSÃO oficial dos chamados:
// - Serviços 02/03/04: gera códigos de Projeto/PEP e persiste na base (alimenta tamborzinhos).
// - Serviços 06/07: gera NFS-e sequencial (prestador/prefeitura da filial de abertura) sem digitação manual.
// - Serviço 09: carimba a NFS-e como CANCELADA.
// Retorna o resultado + anexos gerados (NÃO envia e-mail: o operador envia manualmente depois).
import { getDb, nextSequence } from './db.js';
import { getService } from './catalog.js';
import { gerarNfsePdf } from './pdf/nfse.js';
import { gerarPricingPdf } from './pdf/pricing.js';
import * as docs from './pdf/docs.js';
import { prestadorPara } from './empresas.js';
import { parseEscritorio, entidadeDaEmpresa } from './escritorios-oficiais.js';
import { completarComCliente, tomadorNfse } from './cliente-cadastro.js';
import * as GOV from './governanca.js';
import { partesDoTermo } from './termo-aditivo.js';
import { gerarTermoAditivoPdf } from './pdf/termo-aditivo.js';
import { planejarRedistribuicao, aplicarNoHorasJson, horasAtuaisDoPricing, gerarXlsxRedistribuicao, XLSX_MIME, CATEGORIAS_PRICING } from './redistribuicao.js';
import { aplicarStatusCascata } from './sap.js';
import { emailDe as emailLideranca } from './lideranca-data.js';
import { registrarLancamento } from './lancamentos.js';
import { resumoChamado } from './chamado-emails.js';
import { completarIdentificacao, vincularClienteDoPep } from './pdf/identificacao.js';

const nowBR = () => new Date().toLocaleString('pt-BR');

// Busca a Empresa/Escritório de origem de um Projeto/PEP na base.
function origemProjetoPep(codigo) {
  if (!codigo) return null;
  const db = getDb();
  const base = String(codigo).split(/-[BI]\./)[0];
  // Prioriza o match EXATO do código informado; só então cai para o projeto base.
  const exato = db.prepare("SELECT escritorio, empresa, los, cliente, socio, gerente FROM projetos_peps WHERE codigo = ?").get(codigo);
  if (exato) return exato;
  const row = db.prepare("SELECT escritorio, empresa, los, cliente, socio, gerente FROM projetos_peps WHERE codigo = ? OR codigo LIKE ? ORDER BY (tipo='projeto') DESC LIMIT 1")
    .get(base, base + '-%');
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
// BP de 5 dígitos estável a partir do nome do cliente (coerente com o resto do app).
function bpDe(nome) {
  if (!nome) return null;
  let h = 0; for (let i = 0; i < String(nome).length; i++) { h = (h << 5) - h + String(nome).charCodeAt(i); h |= 0; }
  return String(Math.abs(h) % 90000 + 10000);
}
// GRAVAÇÃO OFICIAL do Cliente completo na abertura (todos os campos cadastrais da Pricing Tool).
// Faz upsert: cria se novo, ou completa os campos vazios de um cliente já existente.
function persistirClienteCompleto(f, pep) {
  const db = getDb();
  if (!f.cliente) return;
  const bp = (f.bp && String(f.bp).replace(/\D/g, '').slice(-5)) || bpDe(f.cliente);
  const campos = {
    cnpj: f.cnpj || null,
    grupo_economico: f.grupoEconomico || null,
    socio: f.socio || f.socioPrincipal || null,
    gerente: f.gerente || f.gerentePrincipal || null,
    los: f.los || null,
    escritorio: f.escritorioGerente || f.escritorio || null,
    bp,
    cliente_network: f.clienteNetwork || null,
    numero_grupo_economico: f.numeroGrupoEconomico || null,
    industria_cod: f.industriaCod || f.codigoIndustria || null,
    industria_desc: f.industriaDesc || f.descIndustria || null,
    municipio_pagador: f.municipioPagador || f.municipioClientePagador || null,
    contato_nome: f.contatoNome || null,
    contato_email: f.contatoEmail || null,
    ap_email: f.apEmail || f.financeiroEmail || f.emailContasPagar || null,
    ap_telefone: f.apTelefone || f.telContasPagar || null,
    ap_nome: f.apNome || f.nomeContasPagar || null
  };
  const ex = db.prepare('SELECT * FROM clientes WHERE nome = ?').get(f.cliente);
  if (!ex) {
    db.prepare(`INSERT INTO clientes (nome,cnpj,grupo_economico,socio,gerente,los,escritorio,bp,cliente_network,numero_grupo_economico,industria_cod,industria_desc,municipio_pagador,contato_nome,contato_email,ap_email,ap_telefone,ap_nome,criado_em)
      VALUES (@nome,@cnpj,@grupo_economico,@socio,@gerente,@los,@escritorio,@bp,@cliente_network,@numero_grupo_economico,@industria_cod,@industria_desc,@municipio_pagador,@contato_nome,@contato_email,@ap_email,@ap_telefone,@ap_nome,@criado_em)`)
      .run({ nome: f.cliente, ...campos, criado_em: nowBR() });
  } else {
    // completa apenas o que está vazio no registro existente (não sobrescreve dado bom).
    const sets = []; const vals = {};
    for (const [k, v] of Object.entries(campos)) { if (v != null && v !== '' && (ex[k] == null || ex[k] === '')) { sets.push(`${k}=@${k}`); vals[k] = v; } }
    if (sets.length) db.prepare(`UPDATE clientes SET ${sets.join(',')} WHERE id=@id`).run({ ...vals, id: ex.id });
  }
}

function salvarProjetoPep(codigo, tipo, f, protocolo, pai) {
  const db = getDb();
  const ex = db.prepare('SELECT id FROM projetos_peps WHERE codigo = ?').get(codigo);
  if (ex) return;
  // Escritório de origem: usa o escritório do gerente (02) ou o escritório informado;
  // herda do projeto pai quando for PEP apoio/espelho e o campo vier vazio.
  let escritorio = f.escritorioGerente || f.escritorio || f.novoEscritorio || null;
  let empresa = f.empresaEmissora || empresaDeCodigo(codigo);
  let cnpj = f.cnpj || f.numeroCliente || null;
  let bp = f.bp || f.bpCliente || f.numeroCliente || null;
  let opp = f.opportunityId || null, oppLine = f.oppLineItem || null;
  let valor = Number(f.valorBruto || f.valorProposta || f.honorarios || f.valorTransferido || 0) || null;
  let contatoNome = f.contatoNome || null, contatoEmail = f.contatoEmail || null, contatoTel = f.contatoTelefone || f.apTelefone || null, finEmail = f.apEmail || f.financeiroEmail || null;
  if (pai) {
    // PEP apoio/espelho herda do pai os campos que não vieram no form (vínculo 1-para-1).
    const orig = db.prepare('SELECT * FROM projetos_peps WHERE codigo = ? OR codigo LIKE ? ORDER BY (tipo=\'projeto\') DESC LIMIT 1').get(pai, pai + '-%');
    if (orig) {
      escritorio = escritorio || orig.escritorio; empresa = empresa || orig.empresa;
      cnpj = cnpj || orig.cnpj; bp = bp || orig.bp; opp = opp || orig.opportunity_id; oppLine = oppLine || orig.opp_line_item;
      valor = valor || (orig.valor_bruto != null ? Number(orig.valor_bruto) : null);
      contatoNome = contatoNome || orig.contato_nome; contatoEmail = contatoEmail || orig.contato_email;
      contatoTel = contatoTel || orig.contato_telefone; finEmail = finEmail || orig.financeiro_email;
    }
  }
  db.prepare(`INSERT INTO projetos_peps
    (codigo,tipo,projeto_pai,cliente,socio,gerente,centro_custo,escritorio,empresa,los,sub_los,situacao,protocolo,
     cnpj,bp,grupo_economico,opportunity_id,opp_line_item,valor_bruto,contato_nome,contato_email,contato_telefone,financeiro_email,criado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    codigo, tipo, pai || null, f.cliente || null, f.socio || f.socioPrincipal || null,
    f.gerente || f.gerentePrincipal || null, f.centroCusto || f.novoCentroCusto || null, escritorio,
    empresa, f.los || null, f.subLos || null, 'Ativo', protocolo,
    cnpj, bp, f.grupoEconomico || null, opp, oppLine, valor,
    contatoNome, contatoEmail, contatoTel, finEmail, nowBR());
}

// A parte "0XX" do código PC.0XX.xxxxxxx é o código da empresa contratada.
function empresaDeCodigo(codigo) {
  const m = String(codigo || '').match(/^(?:PC|PI)\.(\d{3})\./);
  if (!m) return '0008';
  return '0' + m[1]; // PC.008 -> 0008
}

// Gera o NÚMERO-BASE do Projeto/PEP no padrão oficial:
//   [PERFIL].[COD_EMPRESA].000[4 dígitos aleatórios 1000-9999]
// Ex.: PC.008.0007394 — com 4 dígitos TOTALMENTE aleatórios (nunca sequência fixa),
// verificando no SQLite que o número-base ainda não existe (jamais repete um PEP cadastrado).
function novoNumeroProjeto(empresaCod, perfil = 'PC') {
  const db = getDb();
  const pref = String(empresaCod || '0008').replace(/^0+/, '').padStart(3, '0').slice(-3); // '0008' -> '008'
  const perf = /^PI$/i.test(perfil) ? 'PI' : 'PC';
  for (let tent = 0; tent < 500; tent++) {
    const rand = 1000 + Math.floor(Math.random() * 9000);      // 1000..9999 (4 dígitos)
    const base = `${perf}.${pref}.000${rand}`;                  // ...000XXXX (7 dígitos após o ponto)
    const existe = db.prepare("SELECT 1 FROM projetos_peps WHERE codigo = ? OR codigo LIKE ? LIMIT 1").get(base, base + '-%');
    if (!existe) return base;
  }
  // Fallback improvável (todas as 9000 combinações usadas para a entidade): amplia o espaço.
  return `${perf}.${pref}.000${1000 + Math.floor(Math.random() * 9000)}-${Date.now().toString().slice(-3)}`;
}

// Mapeia o escritório/filial escolhido no form para o código de empresa contratada (5 entidades oficiais).
// O escritório oficial "PWCSC SP"/"PWCRV PR"... carrega a entidade legal no prefixo.
function empresaDoEscritorio(escritorio) {
  const p = parseEscritorio(escritorio);
  if (p) return p.empresaCodigo;
  const ent = entidadeDaEmpresa(escritorio);
  if (ent) return ent.codigo;
  return '0008';
}

// Completa, EM MEMÓRIA, os dados da abertura (02) com a Pricing Tool e a demanda_recebida do
// MESMO cliente, para que CNPJ/BP/OPP/OPP Line Item/Valor Bruto/Centro de Custo saiam preenchidos.
function completarDadosAbertura(f) {
  const db = getDb();
  if (!f.cliente) return;
  // 1) Pricing Tool mais recente do cliente (fonte da OPP/valor).
  const prRows = db.prepare('SELECT data FROM pricing ORDER BY id DESC LIMIT 60').all();
  for (const r of prRows) {
    let d = {}; try { d = JSON.parse(r.data || '{}'); } catch (_) {}
    if (d.clientePwcBrasil && String(d.clientePwcBrasil).trim() === String(f.cliente).trim()) {
      f.opportunityId = f.opportunityId || d.opportunityId || null;
      f.oppLineItem = f.oppLineItem || d.oppLineItem || null;
      const v = Number(d.honorarioBruto || d.valorProposta || 0);
      if (!f.valorBruto && v) f.valorBruto = v;
      f.cnpj = f.cnpj || d.cnpj || null;
      f.grupoEconomico = f.grupoEconomico || d.grupoEconomico || null;
      break;
    }
  }
  // 2) Demanda recebida do mesmo cliente (contatos/BP/CNPJ/OPP, se a Pricing não cobriu).
  const dem = db.prepare('SELECT * FROM demandas_recebidas WHERE cliente_nome=? ORDER BY id DESC LIMIT 1').get(f.cliente);
  if (dem) {
    f.cnpj = f.cnpj || dem.cliente_cnpj || null;
    f.bp = f.bp || dem.cliente_bp || null;
    f.opportunityId = f.opportunityId || dem.opportunity_id || null;
    f.oppLineItem = f.oppLineItem || dem.opp_line_item || null;
    if (!f.valorBruto && dem.valor_bruto) f.valorBruto = Number(dem.valor_bruto);
    f.contatoNome = f.contatoNome || dem.contato_nome || null;
    f.contatoEmail = f.contatoEmail || dem.contato_email || null;
    f.contatoTelefone = f.contatoTelefone || dem.contato_telefone || null;
    f.apEmail = f.apEmail || dem.financeiro_email || null;
    f.subLos = f.subLos || dem.sub_los || null;
  }
  // 3) Cliente cadastrado (CNPJ/grupo definitivo).
  const cliRow = db.prepare('SELECT * FROM clientes WHERE nome=?').get(f.cliente);
  if (cliRow) { f.cnpj = f.cnpj || cliRow.cnpj || null; f.grupoEconomico = f.grupoEconomico || cliRow.grupo_economico || null; }
  // 4) Preenchimentos determinísticos finais (nunca deixa "-" quando dá para derivar).
  if (!f.bp && f.cliente) { let h = 0; for (let i = 0; i < f.cliente.length; i++) { h = (h << 5) - h + f.cliente.charCodeAt(i); h |= 0; } f.bp = String(Math.abs(h) % 90000 + 10000); }
  if (!f.centroCusto) { const CCs = ['CC2357', 'CC6861', 'CC4102', 'CC1090', 'CC2876', 'CC5543']; let h = 0; for (let i = 0; i < String(f.cliente).length; i++) h += f.cliente.charCodeAt(i); f.centroCusto = CCs[h % CCs.length]; }
}

// Resolve o Projeto/PEP ALVO (para 11/12) com a situação exigida: respeita o código informado,
// senão pega o mais recente do operador (protocolo != null) naquela situação.
function resolverPepAlvo(codigo, situacao) {
  const db = getDb();
  if (codigo) {
    const exato = db.prepare('SELECT * FROM projetos_peps WHERE codigo=? AND situacao=?').get(String(codigo).trim(), situacao);
    if (exato) return exato;
    const base = String(codigo).split(/-[BI]\./)[0];
    const porBase = db.prepare("SELECT * FROM projetos_peps WHERE (codigo=? OR codigo LIKE ?) AND situacao=? ORDER BY (codigo LIKE '%-B.%') DESC LIMIT 1").get(base, base + '-%', situacao);
    if (porBase) return porBase;
  }
  // Prioriza PEP do próprio operador (protocolo != null) e mais recente, na situação exigida.
  return db.prepare("SELECT * FROM projetos_peps WHERE situacao=? AND codigo LIKE '%-B.%' ORDER BY (protocolo IS NOT NULL) DESC, id DESC LIMIT 1").get(situacao)
    || db.prepare('SELECT * FROM projetos_peps WHERE situacao=? ORDER BY (protocolo IS NOT NULL) DESC, id DESC LIMIT 1').get(situacao);
}
// Número-base (sem sufixo) de um Projeto/PEP: "PC.008.0007394-B.001" -> "PC.008.0007394".
function baseDoPep(codigo) { return String(codigo || '').split(/-[BI]\./)[0]; }

// Próximo PEP Apoio/Espelho: MESMO número-base do Principal, só o sufixo B.00X incrementa.
// Sufixos permitidos: B.001 (Principal), B.002/B.003... (Apoio/Espelho), I.001 (Despesas).
function proximoPepApoio(projetoPrincipal) {
  const db = getDb();
  const base = baseDoPep(projetoPrincipal);
  const existentes = db.prepare("SELECT codigo FROM projetos_peps WHERE codigo LIKE ?").all(base + '-B.%');
  let max = 1;
  for (const e of existentes) {
    const n = parseInt((e.codigo.split('-B.')[1] || '0'), 10);
    if (n > max) max = n;
  }
  return `${base}-B.${String(max + 1).padStart(3, '0')}`;
}

// PEP de Despesas: mesmo número-base do Principal com sufixo I.001 (único por base).
function pepDespesas(projetoPrincipal) {
  const db = getDb();
  const base = baseDoPep(projetoPrincipal);
  for (let n = 1; n < 1000; n++) {
    const cod = `${base}-I.${String(n).padStart(3, '0')}`;
    if (!db.prepare('SELECT 1 FROM projetos_peps WHERE codigo=?').get(cod)) return cod;
  }
  return `${base}-I.001`;
}

export async function concluirChamado(protocolo, opts = {}) {
  const db = getDb();
  const ch = db.prepare('SELECT * FROM chamados WHERE protocolo = ?').get(protocolo);
  if (!ch) throw new Error('Chamado não encontrado');
  if (!['Aberto', 'Em Andamento'].includes(ch.status)) throw Object.assign(new Error(`O chamado ${protocolo} já está ${String(ch.status).toLowerCase()}.`), { status: 400 });
  const f = JSON.parse(ch.form_data || '{}');
  // Complementos informados no modal de conclusão (PO, justificativa de substituição).
  const extra = {};
  if (opts.numeroPO) extra.numeroPO = String(opts.numeroPO).trim().slice(0, 40);
  if (opts.justificativaSubstituicao) extra.justificativaSubstituicao = String(opts.justificativaSubstituicao).trim().slice(0, 2000);
  if (Object.keys(extra).length) { Object.assign(f, extra); db.prepare('UPDATE chamados SET form_data=? WHERE protocolo=?').run(JSON.stringify(f), protocolo); }
  const bloqueio = (msg) => Object.assign(new Error(msg), { status: 400 });
  // ---- Travas de governança (antes de gerar qualquer documento) ----
  if (ch.servico_id === 10) { const e = GOV.validarCce(f); if (e.length) throw bloqueio(e.join(' ')); }
  if (ch.servico_id === 11) {
    const pend = GOV.pendenciasEncerramento(f.elementoCustoPep || f.codigoPep || f.numeroPep);
    if (pend.length) throw bloqueio('Encerramento bloqueado — pendências do PEP: ' + pend.join(' | '));
  }
  let prazoNf = null;
  if (ch.servico_id === 9) {
    prazoNf = GOV.prazoCancelamento(f.dataEmissaoNf);
    if (prazoNf.expirado && !String(f.justificativaSubstituicao || '').trim())
      throw bloqueio(`Prazo fiscal de cancelamento expirado (emissão ${prazoNf.emissao}; limite ${prazoNf.limite}). Informe a justificativa formal para converter em Substituição / Nota de Crédito.`);
  }
  const servico = getService(ch.servico_id);
  const resultado = { protocolo, servicoId: ch.servico_id, dataHora: nowBR() };
  const anexos = []; // {filename, content(Buffer), mime}

  // Cadastro do cliente (CNPJ, grupo, indústria, endereço, contatos) completa os campos vazios
  // de TODOS os anexos gerados nesta conclusão.
  vincularClienteDoPep(f);
  completarComCliente(f);
  salvarCliente(f);
  // Checklist de Validação & Compliance (02 valida dentro do próprio bloco, após completar os dados da abertura).
  if (ch.servico_id !== 2) {
    const cmp = GOV.complianceChamado({ ...ch, form_data: JSON.stringify(f) });
    if (cmp.bloqueios.length) throw bloqueio('Checklist de compliance pendente — ' + cmp.bloqueios.join(' | '));
  }

  // ---- Abertura de Projeto Cobrável (02) ----
  if (ch.servico_id === 2) {
    // Completa 100% dos dados (CNPJ/BP/OPP/OPP Line Item/Valor Bruto/Centro de Custo) a partir da
    // Pricing Tool e da demanda_recebida do MESMO cliente — para nada sair com "-".
    completarDadosAbertura(f);
    const cmp = GOV.complianceChamado({ ...ch, form_data: JSON.stringify(f) });
    if (cmp.bloqueios.length) throw bloqueio(cmp.bloqueios.join(' '));
    const preProjeto = !cmp.opp.won;   // só chega aqui sem Won/Approved se a Pricing marcou Pré-Projeto
    const empresaCod = empresaDoEscritorio(f.escritorioGerente || f.escritorio) || '0008';
    const proj = novoNumeroProjeto(empresaCod, f.perfil || f.perfilProjeto);
    const pep = `${proj}-B.001`;
    resultado.numeroProjeto = proj;
    resultado.codigoPep = pep;
    f.empresaEmissora = f.empresaEmissora || empresaCod;
    salvarProjetoPep(proj, 'projeto', f, protocolo, null);
    salvarProjetoPep(pep, 'pep_principal', f, protocolo, proj);
    // Cria/vincula a Pricing Tool do PEP com as 14 categorias e horas iniciais (De) preenchidas,
    // para que a seção 5 abra com dados (e a redistribuição tenha base), nunca zerada.
    const pricingId = garantirPricingDoPep({ ...f, numeroProjeto: proj, codigoPep: pep, protocolo });
    // PDF oficial do PEP.
    const pdfFilename = `Confirmacao_Cadastro_PEP_${pep}.pdf`;
    anexos.push({ filename: pdfFilename, mime: 'application/pdf',
      content: await docs.docConfirmacaoPep({
        ...f, protocolo, dataHora: resultado.dataHora, numeroProjeto: proj, codigoPep: pep,
        empresa: f.empresaEmissora || empresaDeCodigo(proj),
        escritorio: f.escritorioGerente || f.escritorio,
        centroCusto: f.centroCusto, cnpj: f.cnpj, bpCliente: f.bp,
        opportunityId: f.opportunityId, oppLineItem: f.oppLineItem,
        socio: f.socio, gerente: f.gerente, valorProposta: f.valorBruto
      }) });
    // GRAVAÇÃO AUTOMÁTICA (fonte oficial do projeto): cliente completo + vínculo
    // pricing_tool_id + caminho do PDF do PEP + dados do projeto nas linhas projeto/PEP.
    persistirClienteCompleto(f, pep);
    const pdfRel = path.join('pdfs', `${protocolo}_${pdfFilename}`);
    const nomeProjeto = f.nomeProjeto || f.nomeProjetoPrincipal || ('Projeto ' + String(f.cliente || '').split(' ')[0]);
    db.prepare(`UPDATE projetos_peps SET pricing_tool_id=?, pdf_path=?, nome_projeto=?, vigencia_inicio=?, vigencia_fim=? WHERE codigo IN (?, ?)`)
      .run(pricingId || null, pdfRel, nomeProjeto, f.dataInicio || f.vigenciaInicio || null, f.dataFim || f.vigenciaFim || null, proj, pep);
    resultado.pricingToolId = pricingId || null;
    resultado.pdfPep = pdfRel;
    resultado.situacao = 'Ativo';
    if (preProjeto) {
      db.prepare("UPDATE projetos_peps SET pre_projeto=1, horas_limite=?, status_sap='BLQ' WHERE codigo IN (?, ?)").run(GOV.TETO_PRE_PROJETO_HORAS, proj, pep);
      resultado.preProjeto = `Código provisório (Pré-Projeto): teto de ${GOV.TETO_PRE_PROJETO_HORAS}h e faturamento bloqueado até a oportunidade ficar Won / Approved.`;
    }
    if (cmp.exigeRi) resultado.riskIndependence = 'Aprovação R&I anexada (' + cmp.cliente.independence + ')';
  }

  // ---- Encerramento de Projeto/PEP (11): Ativo -> Encerrado ----
  if (ch.servico_id === 11) {
    const codigo = f.elementoCustoPep || f.codigoPep || f.numeroPep;
    const alvo = resolverPepAlvo(codigo, 'Ativo');
    if (alvo) {
      db.prepare("UPDATE projetos_peps SET situacao='Encerrado', encerrado_em=? WHERE id=?").run(nowBR(), alvo.id);
      // ENCERRAMENTO EM CASCATA: encerra o Projeto Pai (raiz) e TODOS os PEPs filhos vinculados
      // (-B.001, -B.002, -I.001...) da mesma raiz, com status SAP ENCE.
      const afetados = aplicarStatusCascata(db, alvo.codigo, 'Encerrado', 'ENCE');
      resultado.codigoPep = alvo.codigo;
      resultado.numeroProjeto = String(alvo.codigo).split(/-[BI]\./)[0];
      resultado.situacao = 'Encerrado';
      resultado.encerradosEmCascata = afetados;
      anexos.push({ filename: `Espelho_Status_Encerrado_SAP.pdf`, mime: 'application/pdf',
        content: await docs.docGenerico({ ...f, protocolo }, { titulo: 'Espelho de Status — PROJETO/PEP ENCERRADO (SAP)', subtitulo: alvo.cliente, linhas: [
          ['Número do Projeto', String(alvo.codigo).split('-B.')[0]], ['Código do PEP', alvo.codigo],
          ['Cliente', alvo.cliente || '-'], ['Número do Cliente (BP)', alvo.bp || '-'], ['CNPJ', alvo.cnpj || '-'],
          ['Empresa', alvo.empresa || '-'], ['Escritório / Filial', alvo.escritorio || '-'],
          ['Sócio', alvo.socio || '-'], ['Gerente', alvo.gerente || '-'],
          ['Status', 'ENCERRADO'], ['Encerrado em', nowBR()]
        ] }) });
    } else {
      resultado.aviso = 'Nenhum Projeto/PEP Ativo encontrado para encerramento.';
    }
  }

  // ---- Reabertura de Projeto/PEP (12): Encerrado -> Ativo ----
  if (ch.servico_id === 12) {
    const codigo = f.codigoElementoPep || f.codigoPep || f.numeroPep;
    const alvo = resolverPepAlvo(codigo, 'Encerrado');
    if (alvo) {
      db.prepare("UPDATE projetos_peps SET situacao='Ativo', reaberto_em=? WHERE id=?").run(nowBR(), alvo.id);
      resultado.codigoPep = alvo.codigo;
      resultado.numeroProjeto = String(alvo.codigo).split('-B.')[0];
      resultado.situacao = 'Ativo';
      anexos.push({ filename: `Autorizacao_Excepcional_Socio_Reabertura.pdf`, mime: 'application/pdf',
        content: await docs.docGenerico({ ...f, protocolo }, { titulo: 'Autorização Excepcional de Reabertura (Sócio)', subtitulo: alvo.cliente, linhas: [
          ['Número do Projeto', String(alvo.codigo).split('-B.')[0]], ['Código do PEP', alvo.codigo],
          ['Cliente', alvo.cliente || '-'], ['Número do Cliente (BP)', alvo.bp || '-'], ['CNPJ', alvo.cnpj || '-'],
          ['Empresa', alvo.empresa || '-'], ['Escritório / Filial', alvo.escritorio || '-'],
          ['Sócio', alvo.socio || '-'], ['Gerente', alvo.gerente || '-'],
          ['Motivo da Reabertura', f.motivoReabertura || 'Reabertura excepcional autorizada'],
          ['Status', 'ATIVO (reaberto)'], ['Reaberto em', nowBR()]
        ] }) });
    } else {
      resultado.aviso = 'Nenhum Projeto/PEP Encerrado encontrado para reabertura.';
    }
  }

  // ---- PEP Apoio (03) ----
  if (ch.servico_id === 3) {
    const principal = f.projetoPrincipal || f.pep || f.codigoPep || (novoNumeroProjeto(empresaDoEscritorio(f.escritorio), f.perfil) + '-B.001');
    const novo = proximoPepApoio(principal);
    resultado.projetoPrincipal = principal;
    resultado.codigoPep = novo;
    salvarProjetoPep(novo, 'pep_apoio', f, protocolo, principal.split('-B.')[0]);
    anexos.push({ filename: `Confirmacao_Cadastro_PEP_${novo}.pdf`, mime: 'application/pdf',
      content: await docs.docConfirmacaoPep({ ...f, protocolo, dataHora: resultado.dataHora, numeroProjeto: principal, codigoPep: novo, empresa: empresaDeCodigo(novo), escritorio: f.escritorio }) });
  }

  // ---- PEP Espelho (04) ----
  if (ch.servico_id === 4) {
    const original = f.projetoOriginal || f.pep || f.codigoPep || novoNumeroProjeto(empresaDoEscritorio(f.escritorio), f.perfil) + '-B.001';
    const base = baseDoPep(original);
    const novo = proximoPepApoio(original); // mesmo número-base, próximo sufixo B.00X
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
    // Bloqueio: não fatura PEP Encerrado (reabra antes via serviço 12).
    const codPep = f.numeroPep || f.codigoPep || f.numeroProjeto;
    if (codPep) {
      const st = db.prepare('SELECT situacao FROM projetos_peps WHERE codigo=? OR codigo LIKE ? ORDER BY (codigo=?) DESC LIMIT 1').get(codPep, String(codPep).split(/-[BI]\./)[0] + '-%', codPep);
      if (st && st.situacao === 'Encerrado') throw new Error(`O PEP ${codPep} está ENCERRADO e não pode ser faturado. Solicite a Reabertura (serviço 12) antes de emitir a NF.`);
    }
    if (ch.servico_id === 6) {
      const prePep = codPep ? db.prepare('SELECT pre_projeto FROM projetos_peps WHERE codigo=? OR codigo LIKE ? LIMIT 1').get(codPep, String(codPep).split(/-[BI]\./)[0] + '-%') : null;
      if (prePep && prePep.pre_projeto) throw bloqueio('PEP em Pré-Projeto: faturamento bloqueado até a oportunidade ficar Won / Approved no Salesforce.');
    }
    const govCli = GOV.govCliente(f.cliente);
    const poNf = String(f.numeroPO || f.numeroPo || (govCli.exigePo ? govCli.poPadrao : '') || '').trim();
    if (govCli.exigePo && !poNf) throw bloqueio(`O cliente ${govCli.nome} exige Pedido de Compra (PO) para faturar: informe o Número do PO.`);
    if (poNf) resultado.numeroPO = poNf;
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
      tomador: tomadorNfse(f),
      discriminacao: f.historico || f.historicoNF || (ch.servico_id === 7 ? 'Reembolso de despesas do projeto conforme relatório anexo.' : undefined),
      parcela: f.parcela || f.numeroParcela || undefined,
      referencia: f.numeroProjeto || f.numeroPep || '-', vencimento: f.vencimento || f.dataVencimento || '-',
      valorServicos: valor, cancelada: null,
      projeto: f.numeroProjeto || (f.numeroPep ? String(f.numeroPep).split('-B.')[0] : '-'), pep: f.numeroPep || f.codigoPep || '-', protocolo,
      codigoServico: f.codigoServicos ? ('Código LC 116/2003: ' + f.codigoServicos) : undefined,
      po: poNf || undefined
    });
    anexos.push({ filename: `NFSe_${num}_SerieE.pdf`, mime: 'application/pdf', content: pdf });
    // Baixa a próxima parcela pendente da Pricing Tool do PEP (FIFO).
    if (ch.servico_id === 6 && codPep) {
      const pr = db.prepare('SELECT p.id, p.data FROM pricing p JOIN projetos_peps x ON x.pricing_tool_id=p.id WHERE x.codigo=? OR x.codigo LIKE ? LIMIT 1').get(codPep, String(codPep).split(/-[BI]\./)[0] + '-%');
      if (pr) { const d = JSON.parse(pr.data || '{}'); const px = (d.parcelas || []).find(p => !p.jaFaturada); if (px) { px.jaFaturada = true; px.nfse = num; db.prepare('UPDATE pricing SET data=? WHERE id=?').run(JSON.stringify(d), pr.id); resultado.parcelaFaturada = px.numero; } }
    }
    // VÍNCULO REAL (Consulta SAP / WIP): o faturamento (06) entra no razão de lançamentos na gravação
    // da conclusão (abaixo) e soma no faturado_acumulado do PEP do WIP.
  }

  // ---- Cancelamento de NF (09): carimba a NFS-e (mesma empresa/filial de origem) ----
  if (ch.servico_id === 9 && prazoNf && prazoNf.expirado) {
    resultado.fluxoConvertido = 'Substituição / Nota de Crédito';
    resultado.prazoCancelamento = `Expirado (emissão ${prazoNf.emissao}; limite ${prazoNf.limite})`;
    resultado.justificativa = f.justificativaSubstituicao;
  } else if (ch.servico_id === 9) {
    const valor = Number(f.valorBrutoNf || 0);
    const origem = origemProjetoPep(f.codigoPep || f.numeroProjeto);
    const prestador = prestadorPara(f.empresaEmissora || origem?.empresa || '0008', f.escritorioEmissor || origem?.escritorio || 'São Paulo');
    resultado.empresaEmissora = prestador.nome;
    resultado.escritorioEmissor = prestador.escritorioRotulo;
    const pdf = await gerarNfsePdf({
      numero: String(f.numeroNf || '0000142').padStart(7, '0'), serie: 'E',
      dataHora: f.dataEmissaoNf || '10/11/2026', competencia: '11/2026', verificacao: 'OK',
      prestador,
      tomador: tomadorNfse(f),
      referencia: f.numeroProjeto || '-', vencimento: '-', valorServicos: valor,
      projeto: f.numeroProjeto || (f.codigoPep ? String(f.codigoPep).split('-B.')[0] : '-'), pep: f.codigoPep || '-', protocolo,
      cancelada: { protocolo, dataHora: nowBR(), aprovador: f.nomeAprovador || f.aprovador || 'Aprovador' }
    });
    resultado.canceladaNf = f.numeroNf;
    anexos.push({ filename: `NFSe_Cancelada_Carimbada.pdf`, mime: 'application/pdf', content: pdf });
  }

  // ---- Baixa de Despesas / Horas (08): Comprovante oficial do Write-Off ----
  if (ch.servico_id === 8) {
    const cod = f.codigoPep || f.numeroPep || f.numeroProjeto || '-';
    const v = r2c(Number(f.valorBaixar) || 0);
    resultado.valorBaixado = v;
    resultado.codigoPep = resultado.codigoPep || cod;
    resultado.tipoBaixa = f.motivoBaixa === 'WIP não faturável' || f.tipoBaixa === 'WIP' ? 'WIP não faturável (horas)' : 'Despesas';
    const idt = completarIdentificacao({ ...f });   // cliente/sócio/gerente/projeto do PEP no SQLite
    anexos.push({ filename: `Comprovante_Baixa_WriteOff_${protocolo}.pdf`, mime: 'application/pdf',
      content: await docs.docGenerico({ ...f, protocolo, titulo: servico.nome }, { titulo: 'Comprovante de Baixa — Write-Off (WO)', subtitulo: idt.cliente || '', linhas: [
        ['Chamado BS Finanças', '#' + protocolo], ['Número do Projeto', idt.projeto || '-'], ['Código do PEP', idt.pep || cod],
        ['Cliente', idt.cliente || '-'], ['Sócio', idt.socio || '-'], ['Gerente', idt.gerente || '-'],
        ['Tipo de baixa', resultado.tipoBaixa], ['Natureza', f.naturezaDespesa || '-'], ['Motivo', f.motivoBaixa || '-'],
        ['Valor baixado', 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })], ['Justificativa', f.justificativa || '-'],
        ['Baixado em', nowBR()], ['Status', 'WRITE-OFF CONCLUÍDO']
      ] }) });
  }

  // ---- Alteração (05) — Redistribuição de Horas ----
  // Atualiza o horas_json da Pricing Tool do PEP, gera a planilha .xlsx de prova (3 abas)
  // e o PDF espelho da Pricing já atualizada. Ambos entram como anexos (auditoria).
  if (ch.servico_id === 5 && GOV.ehAditivo(f)) {
    const ad = await aplicarAditivo(protocolo, f);
    Object.assign(resultado, ad.resultado);
    anexos.push(ad.anexo);
  } else if (ch.servico_id === 5 && ehRedistribuicao(f)) {
    const evid = await processarRedistribuicao(protocolo, f, resultado);
    evid.anexos.forEach(a => anexos.push(a));
  }

  // Comprovante oficial de conclusão para os serviços que não emitem documento próprio (01, 10, 13, 14,
  // 05 cadastral, 09 convertido em Substituição/NC, 11 sem PEP ativo): todo chamado concluído tem PDF.
  if (!anexos.some(a => /\.pdf$/i.test(a.filename))) {
    const rs = resumoChamado({ ...ch, form_data: JSON.stringify(f), conclusao: JSON.stringify(resultado), status: 'Concluído' });
    const linhas = [['Chamado BS Finanças', '#' + protocolo], ['Serviço', servico.nome], ['Cliente (BP - Razão Social)', rs.cliente.rotulo],
      ['Projeto / PEP', rs.pep || '—'], ['Solicitante', [rs.solicitante.nome, rs.solicitante.email].filter(Boolean).join(' — ') || '—']]
      .concat(rs.campos.filter(c => c.grupo !== 'Dados complementares').map(c => [c.rotulo, c.valor]))
      .concat(Object.entries(resultado).filter(([k]) => !['protocolo', 'servicoId', 'dataHora'].includes(k) && resultado[k] != null && typeof resultado[k] !== 'object').map(([k, v]) => [k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase()), String(v)]))
      .concat([['Concluído em', resultado.dataHora], ['Status', 'CONCLUÍDO']]);
    anexos.push({ filename: `Comprovante_Conclusao_${protocolo}.pdf`, mime: 'application/pdf',
      content: await docs.docGenerico({ ...f, protocolo, titulo: servico.nome, parecer: opts.parecer || undefined }, { titulo: 'Comprovante de Conclusão — ' + servico.nome, subtitulo: rs.cliente.nome || '', linhas }) });
  }

  // Razão de lançamentos (06/07/08): abate WIP / despesas do PEP uma única vez por protocolo.
  if ([6, 7, 8].includes(ch.servico_id)) {
    const lc = registrarLancamento({ ...ch, concluido_em: nowBR() }, f, resultado);
    if (lc && lc.destino === 'wip') {
      const row = db.prepare('SELECT codigo, valor_bruto, faturado_acumulado, wo_wip_acumulado FROM projetos_peps WHERE codigo=?').get(lc.pep);
      if (row && lc.tipo === 'fat') { resultado.faturadoAcumulado = r2c(row.faturado_acumulado); resultado.saldoAFaturar = r2c((Number(row.valor_bruto) || 0) - (Number(row.faturado_acumulado) || 0)); resultado.pepFaturado = row.codigo; }
      if (row && lc.tipo === 'wo') { resultado.writeOffWip = lc.valor; resultado.woWipAcumulado = r2c(row.wo_wip_acumulado); resultado.codigoPep = row.codigo; }
    }
    if (lc) resultado.lancamento = { destino: lc.destino, tipo: lc.tipo, valor: lc.valor, pep: lc.pep };
  }

  // Atualiza o chamado
  db.prepare(`UPDATE chamados SET status=?, concluido_em=?, conclusao=? WHERE protocolo=?`)
    .run(ch.servico_id === 9 && !resultado.fluxoConvertido ? 'Cancelado' : 'Concluído', nowBR(), JSON.stringify(resultado), protocolo);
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
// ---- Aditivo Contratual / Overrun (05): novo teto do contrato, parcelas do aditivo e Termo em PDF ----
const numBR = (v) => { if (typeof v === 'number') return v; const s = String(v == null ? '' : v).replace(/[^\d,.-]/g, ''); return parseFloat(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) || 0; };
const r2c = (v) => Math.round((Number(v) || 0) * 100) / 100;
const addDiasIso = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
async function aplicarAditivo(protocolo, f) {
  const db = getDb();
  const alvo = resolverPepAlvo(f.pep || f.codigoPep || f.numeroPep || f.numeroProjeto, 'Ativo');
  if (!alvo) throw Object.assign(new Error('Aditivo: PEP ativo não encontrado para atualizar o teto do contrato.'), { status: 400 });
  const base = String(alvo.codigo).split(/-[BI]\./)[0];
  const valorAditivo = r2c(numBR(f.valorAditivo));
  const valorOriginal = r2c(Number(alvo.valor_bruto) || 0);
  const novoValor = r2c(valorOriginal + valorAditivo);
  const horasAdic = numBR(f.horasAdicionais);
  // Teto contratual: PEP e projeto raiz recebem o valor aditivado.
  db.prepare('UPDATE projetos_peps SET valor_bruto=COALESCE(valor_bruto,0)+?, aditivo_acumulado=COALESCE(aditivo_acumulado,0)+? WHERE codigo IN (?, ?)').run(valorAditivo, valorAditivo, alvo.codigo, base);
  // Cronograma: parcelas do aditivo na Pricing Tool do PEP.
  const pr = alvo.pricing_tool_id ? db.prepare('SELECT * FROM pricing WHERE id=?').get(alvo.pricing_tool_id) : null;
  const d = pr ? JSON.parse(pr.data || '{}') : {};
  const parcelasAntes = Array.isArray(d.parcelas) ? d.parcelas : [];
  const nParc = Math.max(1, Math.min(24, Math.floor(numBR(f.parcelasAditivo)) || 1));
  const prazo = Math.max(0, Math.floor(numBR(d.prazoPagamentoDias)) || 30);
  const ini = /^\d{4}-\d{2}-\d{2}/.test(String(f.emissaoParcelaAditivo || '')) ? String(f.emissaoParcelaAditivo).slice(0, 10)
    : (/^(\d{2})\/(\d{2})\/(\d{4})/.test(String(f.emissaoParcelaAditivo || '')) ? String(f.emissaoParcelaAditivo).replace(/^(\d{2})\/(\d{2})\/(\d{4}).*/, '$3-$2-$1') : addDiasIso(new Date().toISOString().slice(0, 10), 30));
  const ratio = numBR(d.honorarioBruto) > 0 && numBR(d.honorarioLiquido) > 0 ? numBR(d.honorarioLiquido) / numBR(d.honorarioBruto) : 1 - 0.1425;
  const novas = [];
  let acc = 0;
  for (let i = 0; i < nParc; i++) {
    const vb = i === nParc - 1 ? r2c(valorAditivo - acc) : r2c(valorAditivo / nParc); acc += vb;
    const em = addDiasIso(ini, i * 30);
    novas.push({ numero: parcelasAntes.length + i + 1, jaFaturada: false, emissao: em, vencimento: addDiasIso(em, prazo), liquido: r2c(vb * ratio), valorBruto: vb, aditivo: true, protocoloAditivo: protocolo });
  }
  const parcelas = parcelasAntes.concat(novas);
  const comprovantes = db.prepare("SELECT nome, mime, caminho_rel, criado_em FROM anexos WHERE protocolo=? AND origem='overrun'").all(protocolo);
  if (pr) {
    d.parcelas = parcelas;
    d.overrun = f.formalizacaoOverrun;
    d.overrunValorOriginal = d.overrunValorOriginal || valorOriginal;
    d.overrunAnexos = (Array.isArray(d.overrunAnexos) ? d.overrunAnexos : []).concat(comprovantes.map(a => ({ nome: a.nome, mime: a.mime, caminho_rel: a.caminho_rel, enviado_em: a.criado_em, protocolo })));
    d.aditivos = (Array.isArray(d.aditivos) ? d.aditivos : []).concat([{ protocolo, data: nowBR(), tipo: f.formalizacaoOverrun, valorOriginal, valorAditivo, novoValor, horasAdicionais: horasAdic, justificativa: f.justificativaAditivo }]);
    db.prepare('UPDATE pricing SET data=?, atualizado_em=? WHERE id=?').run(JSON.stringify(d), nowBR(), pr.id);
  }
  // Termo de Aditivo (PDF oficial)
  const horasOrig = Array.isArray(d.horas_json) ? d.horas_json.reduce((a, h) => a + (Number(h.horas) || 0), 0) : numBR(d.totalHoras);
  const partes = partesDoTermo({ cliente: alvo.cliente, bp: alvo.bp, empresa: alvo.empresa, escritorio: alvo.escritorio });
  const numero = `ADT-${new Date().getFullYear()}-${protocolo}`;
  const opp = alvo.opportunity_id ? db.prepare('SELECT acceptance_status, contracting_entity FROM sf_opportunities WHERE opp_uid=?').get(alvo.opportunity_id) : null;
  const pdf = await gerarTermoAditivoPdf({
    numero, tipo: f.formalizacaoOverrun, pep: alvo.codigo, protocolo, oppUid: alvo.opportunity_id || '', acceptance: opp ? opp.acceptance_status : '',
    contratada: partes.prestador.nome, contractingEntity: (opp && opp.contracting_entity) || partes.contractingEntity, prestador: partes.prestador, cliente: partes.cliente,
    socio: alvo.socio, gerente: alvo.gerente, valorOriginal, valorAditado: valorAditivo, novoValor,
    horasOriginais: horasOrig, horasAdicionais: horasAdic, novoTotalHoras: horasOrig + horasAdic,
    deliveryStart: alvo.vigencia_inicio, deliveryEnd: alvo.vigencia_fim, escopo: f.justificativaAditivo, parcelas
  });
  return {
    anexo: { filename: `Termo_Aditivo_${numero}.pdf`, mime: 'application/pdf', content: pdf },
    resultado: { codigoPep: alvo.codigo, numeroProjeto: base, aditivo: numero, formalizacao: f.formalizacaoOverrun, valorOriginalContrato: valorOriginal, valorAditivado: valorAditivo,
      novoValorTotalContrato: novoValor, horasAdicionais: horasAdic, parcelasAditivo: novas.length, comprovantesOverrun: comprovantes.map(a => a.nome).join(', ') }
  };
}

// Detecta se o chamado 05 é de Redistribuição de Horas (pelo subtipo ou por dados De/Para presentes).
function ehRedistribuicao(f) {
  if (!f) return false;
  if (/redistribui/i.test(String(f.subtipo || ''))) return true;
  if (/redistribui/i.test(String(f.tipoServico || ''))) return true;
  if (f.redistribuicao || f.horasDe || f.horasPara) return true;
  return false;
}

// Localiza o código do PEP a partir do form_data do chamado 05.
function pepDoChamado(f) {
  return f.pep || f.codigoPep || f.numeroPep || f.elementoCustoPep || f.numeroProjeto || null;
}

// Encontra a Pricing Tool (id + data) mais recente vinculada ao PEP/cliente/chamado.
function acharPricing(f, protocolo) {
  const db = getDb();
  const pep = pepDoChamado(f);
  const rows = db.prepare('SELECT id, protocolo, data FROM pricing ORDER BY id DESC LIMIT 80').all();
  for (const r of rows) {
    let d; try { d = JSON.parse(r.data || '{}'); } catch { continue; }
    const casaPep = pep && (d.codigoProjetoPrincipal === pep || d.pep === pep || (d.chamadoBsFinancas && String(pep).includes(String(d.chamadoBsFinancas))));
    const casaProt = r.protocolo && protocolo && String(r.protocolo) === String(protocolo);
    const casaCli = f.cliente && d.clientePwcBrasil && String(d.clientePwcBrasil).toLowerCase() === String(f.cliente).toLowerCase();
    if (casaPep || casaProt || casaCli) return { id: r.id, data: d };
  }
  return null;
}

// Horas iniciais (De) de referência por categoria, para uma Pricing recém-criada na abertura do PEP.
const HORAS_INICIAIS = { 'Partner': 4, 'Associate Partner': 6, 'Director 2': 8, 'Director 1': 10, 'Senior Manager 2': 12, 'Senior Manager 1': 16, 'Manager 2': 24, 'Manager 1': 30, 'Senior Associate 2': 50, 'Senior Associate 1': 60, 'Associate 2': 80, 'Associate 1': 90, 'Administrativo/Specialist': 20, 'Intern/Aprendiz': 40 };

// Garante que o PEP tenha um registro de Pricing Tool com o horas_json das 14 categorias preenchido.
// Não duplica: se já existir uma pricing para o PEP/cliente, não cria outra.
export function garantirPricingDoPep(f) {
  const db = getDb();
  const pep = f.codigoPep || f.numeroPep || f.pep;
  if (!pep) return null;
  const existente = acharPricing({ pep, cliente: f.cliente }, f.protocolo);
  if (existente) return existente.id;
  const horas_json = CATEGORIAS_PRICING.map(c => {
    const h = HORAS_INICIAIS[c.categoria] || 0;
    return { categoria: c.categoria, horas: h, rate_custo: c.custo, rate_venda: c.venda, custo_total: Math.round(h * c.custo * 100) / 100, honorario_linha: Math.round(h * c.venda * 100) / 100 };
  });
  const totalHoras = horas_json.reduce((s, r) => s + r.horas, 0);
  const honorarioBruto = horas_json.reduce((s, r) => s + r.honorario_linha, 0);
  const data = {
    clientePwcBrasil: f.cliente, codigoProjetoPrincipal: pep,
    empresaContratada: f.empresaEmissora || f.empresaContratada || null, escritorioContratado: f.escritorioGerente || f.escritorio || null,
    los: f.los || 'TAX', subLos: f.subLos || null, opportunityId: f.opportunityId || null,
    perfil: 'PC', valorProposta: Number(f.valorBruto) || honorarioBruto,
    socioProjeto: f.socio || null, gerenteProjeto: f.gerente || null,
    expectativaInicio: f.dataInicio || null, expectativaTermino: f.dataFim || null,
    horas_json, totalHoras, honorarioBruto, taxaMedia: totalHoras > 0 ? honorarioBruto / totalHoras : 0,
    parcelas: [], somaPercentual: 0
  };
  const info = db.prepare('INSERT INTO pricing (protocolo,status,data,criado_em,atualizado_em) VALUES (?,?,?,?,?)')
    .run(f.protocolo || null, 'Rascunho', JSON.stringify(data), nowBR(), nowBR());
  return info.lastInsertRowid;
}

// Monta o ctx + o plano De/Para de redistribuição a partir do form_data do chamado 05 e da Pricing.
function montarContextoRedistribuicao(f, protocolo) {
  const pep = pepDoChamado(f) || 'PC.008.0004125-B.001';
  const pricing = acharPricing(f, protocolo);
  const horasJsonAtual = pricing && Array.isArray(pricing.data.horas_json) ? pricing.data.horas_json : [];
  const horasDe = horasJsonAtual.length ? horasAtuaisDoPricing(horasJsonAtual) : (f.horasDe || null);
  const socio = f.socio || f.socioAtual || '—';
  const gerente = f.gerente || f.gerenteAtual || '—';
  const ctx = {
    cliente: f.cliente, bpCliente: f.bp || f.numeroCliente, cnpj: f.cnpj,
    grupoEconomico: f.grupoEconomico, industriaDesc: f.industriaDesc, industriaCod: f.industriaCod,
    contatoNome: f.contatoNome, contatoEmail: f.contatoEmail, apEmail: f.apEmail || f.financeiroEmail,
    dataSolicitacao: f.dataSolicitacao || nowBR().split(' ')[0],
    pep, projeto: String(pep).split('-B.')[0],
    nomeProjeto: f.nomeProjeto || f.nomeAtual || (pricing && pricing.data.nomeProjetoPrincipal),
    perfil: 'PC', empresaContratada: f.empresaContratada || (pricing && pricing.data.empresaContratada),
    escritorio: f.escritorio || (pricing && pricing.data.escritorioContratado),
    los: f.los, subLos: f.subLos, centroCusto: f.centroCusto,
    socio, gerente, socioEmail: emailLideranca(socio), gerenteEmail: emailLideranca(gerente),
    opportunityId: f.opportunityId || (pricing && pricing.data.opportunityId),
    dataInicio: f.dataInicio || (pricing && pricing.data.expectativaInicio),
    dataFim: f.dataFim || (pricing && pricing.data.expectativaTermino),
    valorProposta: (pricing && Number(pricing.data.valorProposta)) || Number(f.valorBruto) || 0,
    moeda: 'BRL', municipioPagador: f.municipioPagador,
    motivoRedistribuicao: f.motivoRedistribuicao || f.justificativa,
    horasDe,
    pepOrigem: f.pepOrigem || f.codigoPepOrigem || null, pepDestino: f.pepDestino || f.codigoPepDestino || null
  };
  completarComCliente(ctx);
  const plano = (f.redistribuicao && Array.isArray(f.redistribuicao.linhas)) ? f.redistribuicao : planejarRedistribuicao(ctx);
  return { ctx, plano, pricing, horasJsonAtual };
}

// Devolve só o plano De/Para (para o botão "Importar Horas de Chamado" e o GET).
export function planoRedistribuicaoDoChamado(protocolo) {
  const db = getDb();
  const ch = db.prepare('SELECT * FROM chamados WHERE protocolo = ?').get(protocolo);
  if (!ch) return null;
  // Se já concluído, usa o De/Para oficial gravado na conclusão.
  const conc = ch.conclusao ? JSON.parse(ch.conclusao) : null;
  if (conc && conc.redistribuicao && Array.isArray(conc.redistribuicao.para)) {
    return {
      pep: conc.redistribuicao.pep,
      linhas: conc.redistribuicao.para.map((p, i) => ({ categoria: p.categoria, de: (conc.redistribuicao.de[i] || {}).horas, para: p.horas })),
      equilibrado: conc.redistribuicao.equilibrado, fonte: 'conclusao'
    };
  }
  const f = JSON.parse(ch.form_data || '{}');
  const { plano } = montarContextoRedistribuicao(f, protocolo);
  return { pep: pepDoChamado(f), linhas: plano.linhas.map(l => ({ categoria: l.categoria, de: l.de, para: l.para })), equilibrado: plano.equilibrado, fonte: 'plano' };
}

// Gera as DUAS evidências (.xlsx + Pricing PDF) para um ctx+plano. Opcionalmente atualiza o horas_json.
async function montarEvidencias({ ctx, plano, pricing, horasJsonAtual }, { atualizarPricing = true } = {}) {
  const db = getDb();
  const out = { pricingAtualizada: false, pricingId: null };
  if (atualizarPricing && pricing) {
    const totalAntes = (horasJsonAtual || []).reduce((s, r) => s + (Number(r.horas) || 0), 0);
    const novoHorasJson = aplicarNoHorasJson(horasJsonAtual, plano);
    const totalHoras = novoHorasJson.reduce((s, r) => s + (Number(r.horas) || 0), 0);
    const honorarioBruto = novoHorasJson.reduce((s, r) => s + (Number(r.honorario_linha) || 0), 0);
    // HISTÓRICO DE REVISÕES (v1, v2...): registra data, chamado e total de horas antes/depois.
    const revisoes = Array.isArray(pricing.data.revisoes) ? pricing.data.revisoes.slice() : [];
    const rowStatus = db.prepare('SELECT status FROM pricing WHERE id=?').get(pricing.id);
    if (rowStatus && rowStatus.status === 'Aprovada') {
      revisoes.push({ versao: 'v' + (revisoes.length + 1), data: nowBR(), chamado: ctx.protocolo || null, horasAntes: totalAntes, horasDepois: totalHoras, honorarioDepois: Math.round(honorarioBruto * 100) / 100 });
    }
    const novaData = { ...pricing.data, horas_json: novoHorasJson, totalHoras, honorarioBruto, taxaMedia: totalHoras > 0 ? honorarioBruto / totalHoras : 0, revisoes };
    db.prepare('UPDATE pricing SET data=?, atualizado_em=? WHERE id=?').run(JSON.stringify(novaData), nowBR(), pricing.id);
    out.pricingAtualizada = true; out.pricingId = pricing.id; out.revisoes = revisoes;
    ctx.valorProposta = ctx.valorProposta || honorarioBruto;
  }
  const bp = String(ctx.bpCliente || '').replace(/\D/g, '').slice(-5) || '00000';
  const pepTag = String(ctx.pep || 'PEP').replace(/[^\w.-]/g, '');
  const xlsx = await gerarXlsxRedistribuicao(ctx, plano);
  const pricingData = (pricing && pricing.data) ? { ...pricing.data } : {
    los: ctx.los, subLos: ctx.subLos, empresaContratada: ctx.empresaContratada, escritorioContratado: ctx.escritorio,
    clientePwc: ctx.cliente, grupoEconomico: ctx.grupoEconomico, municipioPagador: ctx.municipioPagador,
    opportunityId: ctx.opportunityId, perfil: 'PC', valorProposta: ctx.valorProposta,
    horas_json: plano.linhas.map(l => ({ categoria: l.categoria, horas: l.para, rate_custo: l.custo, rate_venda: l.venda, custo_total: l.custoCemPara, honorario_linha: l.precoPara })),
    totalHoras: plano.totais.totalPara, honorarioBruto: plano.totais.precoPara,
    taxaMedia: plano.totais.totalPara > 0 ? plano.totais.precoPara / plano.totais.totalPara : 0,
    moeda: 'BRL', parcelas: [], somaPercentual: 100
  };
  pricingData.clientePwc = pricingData.clientePwc || pricingData.clientePwcBrasil || ctx.cliente;
  const prRow = pricing && pricing.id ? getDb().prepare('SELECT criado_em FROM pricing WHERE id=?').get(pricing.id) : null;
  const pricingPdf = await gerarPricingPdf(pricingData, { status: 'APROVADA', protocolo: ctx.protocolo, id: pricing && pricing.id, criadoEm: prRow && prRow.criado_em });
  out.anexos = [
    { filename: `Redistribuicao_Horas_${pepTag}_${bp}.xlsx`, content: xlsx, mime: XLSX_MIME },
    { filename: `Pricing_Tool_Atualizada_${pepTag}_${bp}.pdf`, content: pricingPdf, mime: 'application/pdf' }
  ];
  out.historico = {
    pep: ctx.pep, de: plano.linhas.map(l => ({ categoria: l.categoria, horas: l.de })),
    para: plano.linhas.map(l => ({ categoria: l.categoria, horas: l.para })),
    variacaoHoras: plano.totais.variacaoHoras, equilibrado: plano.equilibrado,
    valorContratado: plano.totais.precoPara, motivo: plano.motivo, aprovacao: `${plano.socio} / ${plano.gerente}`
  };
  return out;
}

// Executa a redistribuição na conclusão: atualiza horas_json, gera .xlsx + PDF espelho, registra histórico.
async function processarRedistribuicao(protocolo, f, resultado) {
  const contexto = montarContextoRedistribuicao(f, protocolo);
  contexto.ctx.protocolo = protocolo;
  const ev = await montarEvidencias(contexto, { atualizarPricing: true });
  resultado.pricingId = ev.pricingId;
  resultado.pricingAtualizada = ev.pricingAtualizada;
  if (!ev.pricingAtualizada) resultado.aviso = 'Pricing Tool do PEP não localizada — planilha gerada, mas horas_json não foi atualizado.';
  resultado.redistribuicao = ev.historico;
  return { anexos: ev.anexos };
}

// Aplica a redistribuição a partir da própria Pricing Tool (id), com as horas "Para" por categoria.
// Atualiza o horas_json, gera e persiste os 2 comprovantes e devolve os registros + totais.
// Usado por POST /api/pricing/:id/redistribuir.
export async function redistribuirPricing(pricingId, { horasPara = {}, motivo, protocolo } = {}) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM pricing WHERE id=?').get(pricingId);
  if (!row) throw new Error('Pricing Tool não encontrada');
  const data = JSON.parse(row.data || '{}');
  const horasJsonAtual = Array.isArray(data.horas_json) ? data.horas_json : [];
  const horasDe = horasAtuaisDoPricing(horasJsonAtual);

  // Plano a partir das horas "Para" informadas (fallback: mantém De quando a categoria não vier).
  const planoLinhas = CATEGORIAS_PRICING.map(c => {
    const de = Math.round(Number(horasDe[c.categoria]) || 0);
    const paraInf = horasPara[c.categoria];
    const para = Math.max(0, Math.round(paraInf != null && paraInf !== '' ? Number(paraInf) : de));
    const r2 = n => Math.round(n * 100) / 100;
    return { categoria: c.categoria, custo: c.custo, venda: c.venda, de, para, variacao: para - de, custoCemDe: r2(de * c.custo), custoCemPara: r2(para * c.custo), precoDe: r2(de * c.venda), precoPara: r2(para * c.venda), variacaoValor: r2((para - de) * c.venda) };
  });
  const r2 = n => Math.round(n * 100) / 100;
  const totais = {
    totalDe: planoLinhas.reduce((s, l) => s + l.de, 0), totalPara: planoLinhas.reduce((s, l) => s + l.para, 0),
    custoCemDe: r2(planoLinhas.reduce((s, l) => s + l.custoCemDe, 0)), custoCemPara: r2(planoLinhas.reduce((s, l) => s + l.custoCemPara, 0)),
    precoDe: r2(planoLinhas.reduce((s, l) => s + l.precoDe, 0)), precoPara: r2(planoLinhas.reduce((s, l) => s + l.precoPara, 0))
  };
  totais.variacaoHoras = totais.totalPara - totais.totalDe;
  totais.deltaValor = r2(totais.precoPara - totais.precoDe);
  const equilibrado = Math.abs(totais.deltaValor) <= Math.max(1, totais.precoDe * 0.02);
  const socio = data.socioProjeto || data.socio || '—', gerente = data.gerenteProjeto || data.gerente || '—';
  const plano = {
    linhas: planoLinhas, totais, equilibrado,
    motivo: motivo || 'Redistribuição de horas aplicada diretamente na Engagement Pricing Tool.',
    impactoFaturamento: equilibrado ? 'Sem impacto no faturamento total (remanejamento neutro).' : 'Variação líquida de valor — revisar.',
    socio, gerente, socioEmail: emailLideranca(socio), gerenteEmail: emailLideranca(gerente)
  };

  const pep = data.codigoProjetoPrincipal || data.pep || data.chamadoBsFinancas || 'PEP';
  const ctx = {
    cliente: data.clientePwcBrasil || data.clientePwc, bpCliente: data.clienteNetwork || data.bp, cnpj: data.cnpj,
    grupoEconomico: data.grupoEconomico, pep, projeto: String(pep).split('-B.')[0],
    nomeProjeto: data.nomeProjetoPrincipal, perfil: data.perfil || 'PC',
    empresaContratada: data.empresaContratada, escritorio: data.escritorioContratado,
    los: data.los, subLos: data.subLos, centroCusto: data.centroCusto,
    socio, gerente, socioEmail: emailLideranca(socio), gerenteEmail: emailLideranca(gerente),
    opportunityId: data.opportunityId, dataInicio: data.expectativaInicio, dataFim: data.expectativaTermino,
    valorProposta: Number(data.valorProposta) || totais.precoPara, moeda: data.moedaFaturamento || 'BRL', protocolo: protocolo || row.protocolo
  };
  const ev = await montarEvidencias({ ctx, plano, pricing: { id: pricingId, data }, horasJsonAtual }, { atualizarPricing: true });
  // Persiste os comprovantes sob o protocolo do chamado (se houver) ou sob a tag da pricing.
  const tag = protocolo || row.protocolo || ('PRICING' + pricingId);
  const saved = [];
  for (const a of ev.anexos) saved.push(await persistAnexo(tag, a));
  return { pricingId, anexos: saved, totais, equilibrado, historico: ev.historico };
}

// Gera as evidências sob demanda (botão no chamado), persiste em disco+auditoria e devolve os registros.
// Usado por POST /api/chamados/:protocolo/gerar-evidencias.
export async function gerarEvidenciasRedistribuicao(protocolo, { atualizarPricing = true } = {}) {
  const db = getDb();
  const ch = db.prepare('SELECT * FROM chamados WHERE protocolo = ?').get(protocolo);
  if (!ch) throw new Error('Chamado não encontrado');
  const f = JSON.parse(ch.form_data || '{}');
  const contexto = montarContextoRedistribuicao(f, protocolo);
  contexto.ctx.protocolo = protocolo;
  const ev = await montarEvidencias(contexto, { atualizarPricing });
  const saved = [];
  for (const a of ev.anexos) saved.push(await persistAnexo(protocolo, a));
  // Registra na timeline e guarda o histórico no chamado (merge com a conclusão existente).
  let conc = {}; try { conc = JSON.parse(ch.conclusao || '{}'); } catch {}
  conc.redistribuicao = ev.historico; conc.pricingAtualizada = ev.pricingAtualizada; conc.pricingId = ev.pricingId;
  db.prepare('UPDATE chamados SET conclusao=? WHERE protocolo=?').run(JSON.stringify(conc), protocolo);
  db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao,meta) VALUES (?,?,?,?,?)')
    .run(protocolo, nowBR(), 'evidencias', 'Evidências de Redistribuição geradas no app', JSON.stringify({ pricingAtualizada: ev.pricingAtualizada, anexos: saved.map(s => s.filename) }));
  return { anexos: saved, pricingAtualizada: ev.pricingAtualizada, pricingId: ev.pricingId, historico: ev.historico };
}

export async function persistAnexo(protocolo, a) {
  const db = getDb();
  // Nome de arquivo seguro: separadores de caminho e caracteres inválidos no Windows viram "_".
  a = { ...a, filename: String(a.filename || 'documento.pdf').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').slice(0, 150) };
  const rel = path.join('pdfs', `${protocolo}_${a.filename}`);
  fs.writeFileSync(path.join(dataDir, rel), a.content);
  db.prepare(`INSERT INTO anexos (protocolo,nome,mime,origem,caminho_rel,criado_em) VALUES (?,?,?,?,?,?)`)
    .run(protocolo, a.filename, a.mime, 'gerado', rel, nowBR());
  return { filename: a.filename, mime: a.mime, caminho_rel: rel };
}
