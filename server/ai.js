// Geração do corpo das demandas (e-mail humanizado do Gerente/Sócio ao PMO).
// Gera o corpo do e-mail de demanda com um template local humanizado por blocos
// (sem dependência de IA/Gemini — o app roda 100%% offline via Gmail/Receber Demanda).
import { getConfig } from './config.js';
import { SOCIOS_LID, GERENTES_LID, LIDERANCA, emailDe as emailLideranca } from './lideranca-data.js';

export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// Atores extraídos da FONTE ÚNICA (colaboradores_lideranca) — nunca listas paralelas.
export function randomActors() {
  const soc = pick(SOCIOS_LID), ger = pick(GERENTES_LID);
  return {
    gerente: ger.nome, gerenteEmail: ger.email,
    socio: soc.nome, socioEmail: soc.email,
    assinatura: 'Gerente de Projetos'
  };
}

function brl(v) { return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR'); }

// BP padronizado: 5 dígitos + razão social -> "(52528, Solaris Geração Renovável S.A.)".
export function formatBP(bp, cliente) {
  const num = String(bp == null ? '' : bp).replace(/\D/g, '');
  const cinco = num ? (num.length >= 5 ? num.slice(-5) : num.padStart(5, '0')) : '';
  if (cinco && cliente) return `(${cinco}, ${cliente})`;
  return cinco || cliente || '—';
}

// Perfil do e-mail por serviço: A = abertura/complexo (blocos completos); B = operacional/pontual (enxuto).
const PERFIL_A = new Set([1, 2, 3, 4, 13]);

export async function gerarCorpoDemanda({ servico, ctx, actors, anexos = [] }) {
  const bodyHtml = ctx.pricing && (servico.id === 1 || servico.id === 2)
    ? emailHtmlPricing(servico, ctx, actors, anexos)
    : PERFIL_A.has(servico.id)
    ? emailHtmlPerfilA(servico, ctx, actors, anexos)
    : emailHtmlPerfilB(servico, ctx, actors, anexos);
  const bodyText = htmlToText(bodyHtml);
  return { bodyText, bodyHtml };
}

// Remetente/assinatura: SEMPRE o responsável REAL da demanda (ctx.gerente ou ctx.socio), nunca um nome
// aleatório — evita divergência entre quem assina e quem envia.
function remetente(ctx, actors) {
  const nome = ctx.gerente || ctx.socio || (actors && actors.gerente) || 'Responsável PMO';
  const reg = LIDERANCA.find(x => x.nome === nome);   // dados EXATOS da base única
  const cargo = reg ? reg.cargo : (!ctx.gerente && ctx.socio ? 'Sócio' : 'Gerente');
  const los = (reg && reg.los) || ctx.los || 'TAX';
  const esc = (reg && reg.escritorio) || ctx.escritorioEmissor || ctx.escritorio || 'São Paulo - SP';
  const email = emailLideranca(nome);
  return { nome, cargo, los, esc, email };
}

// Valor realista para cada campo do modal (para o bloco "Dados da Solicitação").
function valorCampo(key, ctx) {
  const v = ctx[key];
  if (v !== undefined && v !== null && v !== '') {
    if (/valor|honorario|bruto/i.test(key) && typeof v === 'number') return brl(v);
    return v;
  }
  const map = {
    los: ctx.los, subLos: ctx.subLos, escritorio: ctx.escritorio, escritorioGerente: ctx.escritorio,
    cliente: ctx.cliente, nomeCliente: ctx.cliente, cnpj: ctx.cnpj,
    socio: ctx.socio, socioPrincipal: ctx.socio, socioPep: ctx.socio, socioPepApoio: ctx.socio,
    gerente: ctx.gerente, gerentePrincipal: ctx.gerente, gerentePepApoio: ctx.gerente,
    numeroProjeto: ctx.projeto, numeroPep: ctx.pep, codigoPep: ctx.pep, pep: ctx.pep,
    projetoPrincipal: ctx.pep, projetoOriginal: ctx.pep, elementoCustoPep: ctx.pep, codigoElementoPep: ctx.pep,
    numeroCliente: ctx.bpCliente, bp: ctx.bpCliente,
    centroCusto: ctx.centroCusto, novoCentroCusto: ctx.centroCusto,
    emailNotificacao: ctx.contatoEmail, emailDestinatario: ctx.contatoEmail, emailCliente: ctx.contatoEmail,
    valorDespesa: ctx.valorBrutoNf, valorBaixar: ctx.valorBrutoNf, valorBrutoNf: ctx.valorBrutoNf, valorTransferido: ctx.valorBrutoNf,
    moeda: ctx.moeda, dataEmissao: ctx.dataEmissaoNF, dataVencimento: ctx.dataVencimentoNF, dataEmissaoNf: ctx.dataEmissaoNF,
    numeroNf: ctx.numeroNf, historico: ctx.historicoNF, justificativa: 'Conforme alinhamento entre as áreas.',
    motivo: 'Correção cadastral', motivoCancelamento: 'Erro nos dados do tomador', motivoReabertura: 'Faturamento de parcela residual',
    novoEscritorio: ctx.escritorio, prazoLimite: ctx.dataFim
  };
  if (map[key] !== undefined && map[key] !== null && map[key] !== '') {
    const mv = map[key];
    if (/valor|honorario|bruto/i.test(key) && typeof mv === 'number') return brl(mv);
    return mv;
  }
  // checkboxes do modal -> "Sim"; selects -> primeiro valor plausível
  return '—';
}

// Bloco com 100% dos campos do modal do serviço (fonte: catalog.fields).
function dadosSolicitacao(servico, ctx) {
  const out = {};
  (servico.fields || []).forEach(f => {
    if (f.type === 'checkbox') { out[f.label] = 'Sim'; return; }
    const val = valorCampo(f.key, ctx);
    out[f.label] = (val === '—' && f.options && f.options.length) ? f.options.find(o => !/selecione|automático/i.test(o)) || f.options[0] : val;
  });
  return out;
}

// Monta o conjunto de dados relevantes por serviço (usado no prompt e no template).
function dadosCompletos(servico, ctx) {
  const id = servico.id;
  const d = {};
  // Área/empresa (todas as demandas)
  d.area = { LoS: ctx.los, 'Sub-LoS': ctx.subLos, 'Business Unit': ctx.businessUnit, 'Empresa Contratada': ctx.empresaContratada, 'Escritório Contratado': ctx.escritorio };
  // Cliente
  d.cliente = {
    'Razão Social': ctx.cliente, CNPJ: ctx.cnpj, 'Grupo Econômico': ctx.grupoEconomico,
    'Município Pagador': ctx.municipioPagador, 'Cliente Network é o mesmo?': ctx.clienteNetworkMesmo,
    'BP Network': ctx.bpNetwork, 'Inter-territory?': ctx.interTerritory,
    'Indústria': `${ctx.industriaCod} - ${ctx.industriaDesc}`,
    'Contato Principal': `${ctx.contatoNome} (${ctx.contatoEmail})`,
    'Contas a Pagar': `${ctx.apEmail} / ${ctx.apTelefone}`
  };
  if ([1, 2, 3, 4].includes(id)) {
    d.projeto = {
      'Opportunity ID (18)': ctx.opportunityId, 'Nome da Oportunidade (OPP Name)': ctx.oppName,
      'OPP Line Item': ctx.oppLineItem,
      'Link Salesforce': ctx.linkSalesforce, 'Status Risk': ctx.riskStatus || 'Aprovado (Acceptance Summary concluída)',
      'Centro de Custo': ctx.centroCusto, Perfil: ctx.perfil, Overrun: ctx.overrun,
      'Despesas incluídas?': ctx.despesasIncluidas, 'Impostos incluídos?': ctx.impostosIncluidos
    };
    if (ctx.projeto) d.projeto['Projeto/PEP de referência'] = ctx.pep || ctx.projeto;
    d.horas = ctx.horas;
    d.faturamento = {
      'Valor Bruto': brl(ctx.valorProposta), Moeda: ctx.moeda, 'Prazo de pagamento': ctx.prazoPagamento,
      'Início': ctx.dataInicio, 'Fim': ctx.dataFim, 'Parcelas': ctx.parcelas,
      'Última parcela atrelada à entrega?': ctx.ultimaAtreladaEntrega
    };
  }
  if (id === 6) {
    // Todos os campos exatos do modal "BS FIN - Faturamento de Nota de Honorários_New".
    d.faturamentoEmpresa = {
      'Entity / Empresa Contratada': ctx.entity || ctx.empresaContratada,
      'Escritório / Filial Contratada': ctx.escritorioFaturamento || ctx.escritorioEmissor,
      'É fundo de Investimento?': ctx.fundoInvestimento || 'Não',
      'Cliente pagador é o mesmo da abertura?': ctx.clientePagadorMesmo || 'Sim',
      'Tipo de Cobrança': ctx.tipoCobranca || 'Honorários',
      'Tipo de Fatura': ctx.tipoFatura || 'Nota de Honorários'
    };
    d.faturamentoPwc = {
      'Gerente Responsável': ctx.gerente, 'E-mail do Gerente': ctx.emailGerente || ctx.contatoEmail,
      'Escritório do Gerente': ctx.escritorioEmissor || ctx.escritorio, 'Sócio Responsável': ctx.socio,
      'LoS': ctx.los, 'Sub-LoS': ctx.subLos
    };
    d.faturamentoProjeto = {
      'Número do Projeto': ctx.projeto, 'Número do PEP': ctx.pep,
      'Número do Cliente (BP)': ctx.bpCliente, 'Razão Social': ctx.cliente,
      'Código de Serviços (LC 116)': ctx.codigoServico, 'Moeda do Faturamento': ctx.moeda
    };
    d.faturamentoProgramacao = {
      'Data de Emissão': ctx.dataEmissaoNF, 'Data de Vencimento': ctx.dataVencimentoNF,
      'Valor BRUTO': brl(ctx.valorBrutoNf), 'Histórico da Nota': ctx.historicoNF
    };
    d.faturamentoContatos = {
      'Contato NF - Nome': ctx.contatoNome, 'Contato NF - Telefone': ctx.contatoTelefoneNF, 'Contato NF - E-mail': ctx.contatoEmail,
      'Contas a Pagar - Nome': ctx.apNome, 'Contas a Pagar - Telefone': ctx.apTelefone, 'Contas a Pagar - E-mail': ctx.apEmail
    };
    d.faturamentoComplementar = {
      'Cliente exige Pedido de Compra?': ctx.exigePedidoCompra + (ctx.exigePedidoCompra === 'Sim' ? ' (PO ' + ctx.numeroPO + ')' : ''),
      'Cliente exige cadastro da NFe no Portal?': ctx.exigePortalNfe
    };
  }
  if (id === 7) {
    d.faturamentoNF = {
      'Número do Projeto': ctx.projeto, 'Código do PEP': ctx.pep,
      'Valor Bruto': brl(ctx.valorBrutoNf), Moeda: ctx.moeda, 'Histórico': ctx.historicoNF || 'Reembolso de despesas.',
      'Contato p/ NF': `${ctx.contatoNome} (${ctx.contatoEmail})`
    };
  }
  if ([9, 10].includes(id)) {
    d.nota = { 'Nº da NF original': ctx.numeroNf, 'Número do Projeto': ctx.projeto || 'PC.008.0004125', 'Código do PEP': ctx.pep || 'PC.008.0004125-B.001', 'Valor Bruto': brl(ctx.valorBrutoNf) };
  }
  // Bloco com 100% dos campos do modal do serviço (garante que NENHUM e-mail seja genérico).
  // Para 06 já existem os blocos de faturamento detalhados; evita duplicar.
  if (id !== 6) d.solicitacao = dadosSolicitacao(servico, ctx);
  return d;
}

// Frase de abertura por serviço.
function aberturaServico(id, ctx) {
  if (ctx.aberturaCustom) return ctx.aberturaCustom;
  const c = ctx.cliente;
  const m = {
    1: `Fechamos uma oportunidade com a ${c} e preciso da sua ajuda para elaborar a Pricing Tool e montar a proposta comercial.`,
    2: `Fechamos a proposta com a ${c} e já concluímos as etapas de Risk e Salesforce. Preciso que você elabore a Pricing Tool e abra o Projeto Cobrável conforme os dados abaixo.`,
    3: `Preciso abrir um PEP Apoio vinculado ao nosso projeto da ${c}, conforme a divisão de escopo que combinamos entre os sócios.`,
    4: `Identificamos uma divergência cadastral no PEP da ${c} e precisamos abrir um PEP Espelho para corrigir (sem mudar escopo nem valores).`,
    5: ctx.redistribuicao
      ? `O cliente ${c} solicitou formalmente a redistribuição de horas do projeto entre as categorias, mantendo o valor total do contrato. Segue abaixo o De/Para exato; preciso que você atualize a Engagement Pricing Tool e me devolva a planilha de comprovação junto com a Pricing Tool atualizada.`
      : `Preciso de um ajuste cadastral no projeto da ${c}. Já tenho a aprovação formal, segue tudo em anexo.`,
    6: `Chegou a hora de faturar o projeto da ${c}. Pode emitir a Nota de Honorários conforme a programação abaixo?`,
    7: `Temos despesas reembolsáveis no projeto da ${c} para cobrar. Pode emitir a Nota de Débito conforme o relatório em anexo?`,
    8: `Preciso baixar uma despesa (Write Off) do projeto da ${c}. Segue a justificativa e a aprovação de exceção.`,
    9: `Precisamos cancelar uma Nota Fiscal da ${c}. Seguem a NF original e a aprovação formal do cancelamento.`,
    10: `Saiu uma Nota Fiscal da ${c} com um dado a corrigir. Pode emitir a Carta de Correção? Não muda valores nem tributos.`,
    11: `O trabalho da ${c} foi concluído e o financeiro está zerado. Pode encerrar o projeto/PEP? Segue a aprovação do sócio.`,
    12: `Preciso reabrir o PEP da ${c} para alguns lançamentos remanescentes. Segue a justificativa e a aprovação do sócio.`,
    13: `Preciso atualizar o cadastro da entidade ${c}. Segue o CES Template preenchido e o cartão CNPJ.`,
    14: `Preciso do apoio para a homologação/cadastro junto à ${c}. Segue a documentação exigida.`
  };
  return m[id] || `Preciso do seu apoio com o processo "${ctx.servicoNome || ''}" para a ${c}.`;
}

// ========================= TEMPLATE HTML CORPORATIVO =========================
const ESC_HTML = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const C = { laranja: '#D04A02', texto: '#2D2D2D', cinza: '#5A626A', borda: '#E1E4E8', fundo: '#F8F9FA' };

// Seção = título discreto + tabela de pares rótulo/valor (ignora vazios).
function secaoHtml(titulo, pares) {
  const linhas = Object.entries(pares)
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '' && String(v).trim() !== '—')
    .map(([k, v]) => `<tr><td style="padding:5px 10px;border:1px solid ${C.borda};background:${C.fundo};font-weight:600;color:${C.cinza};width:42%;vertical-align:top">${ESC_HTML(k)}</td><td style="padding:5px 10px;border:1px solid ${C.borda};color:${C.texto}">${ESC_HTML(v)}</td></tr>`);
  if (!linhas.length) return '';
  return `<div style="margin:14px 0 4px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;color:${C.laranja};border-bottom:1.5px solid ${C.laranja};padding-bottom:3px">${ESC_HTML(titulo)}</div>`
    + `<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;font-size:13px;margin-top:6px">${linhas.join('')}</table>`;
}

// Tabela De/Para de horas por categoria (bloco específico da Redistribuição de Horas - serviço 05).
function secaoRedistribuicaoHtml(plano) {
  if (!plano || !Array.isArray(plano.linhas)) return '';
  const th = (t, al) => `<th style="padding:6px 8px;border:1px solid ${C.borda};background:${C.laranja};color:#fff;font-size:11.5px;text-align:${al || 'center'}">${ESC_HTML(t)}</th>`;
  const td = (v, al, bold) => `<td style="padding:5px 8px;border:1px solid ${C.borda};color:${C.texto};text-align:${al || 'center'}${bold ? ';font-weight:700' : ''}">${ESC_HTML(v)}</td>`;
  const seta = (v) => (v > 0 ? '▲ +' + v : (v < 0 ? '▼ ' + v : '→ 0')) + 'h';
  const corpo = plano.linhas.map((l, i) => {
    const bg = i % 2 === 1 ? `background:${C.fundo}` : '';
    return `<tr style="${bg}">${td(l.categoria, 'left', true)}${td(l.de + 'h')}${td(l.para + 'h')}${td(seta(l.variacao))}</tr>`;
  }).join('');
  const t = plano.totais;
  const foot = `<tr style="background:${C.texto};color:#fff"><td style="padding:5px 8px;border:1px solid ${C.borda};font-weight:700;color:#fff">TOTAL</td>`
    + `<td style="padding:5px 8px;border:1px solid ${C.borda};text-align:center;color:#fff;font-weight:700">${t.totalDe}h</td>`
    + `<td style="padding:5px 8px;border:1px solid ${C.borda};text-align:center;color:#fff;font-weight:700">${t.totalPara}h</td>`
    + `<td style="padding:5px 8px;border:1px solid ${C.borda};text-align:center;color:#fff;font-weight:700">${seta(t.variacaoHoras)}</td></tr>`;
  const equilibrio = plano.equilibrado
    ? `<div style="margin-top:6px;font-size:12px;color:#1E8E3E;font-weight:700">✔ Equilíbrio financeiro mantido — valor total do contrato inalterado (${brl(t.precoPara)}).</div>`
    : `<div style="margin-top:6px;font-size:12px;color:#B00020;font-weight:700">⚠ Variação líquida de ${brl(t.deltaValor)} — revisar antes de aprovar.</div>`;
  return `<div style="margin:14px 0 4px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;color:${C.laranja};border-bottom:1.5px solid ${C.laranja};padding-bottom:3px">Redistribuição de Horas (De → Para)</div>`
    + `<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;font-size:12.5px;margin-top:6px">`
    + `<thead><tr>${th('Categoria', 'left')}${th('De')}${th('Para')}${th('Variação')}</tr></thead>`
    + `<tbody>${corpo}${foot}</tbody></table>${equilibrio}`;
}

function assinaturaHtml(r) {
  return `<table role="presentation" cellspacing="0" cellpadding="0" style="margin-top:22px;border-top:2px solid ${C.laranja};width:100%"><tr><td style="padding-top:10px">`
    + `<div style="font-size:14px;font-weight:700;color:${C.texto}">${ESC_HTML(r.nome)}</div>`
    + `<div style="font-size:12px;font-weight:600;color:${C.laranja};margin-top:2px">${ESC_HTML(r.cargo)} • ${ESC_HTML(r.los)} — ${ESC_HTML(r.esc)}</div>`
    + `<div style="font-size:11.5px;color:${C.cinza};margin-top:3px"><strong>PwC Brasil</strong> • Central de Governança PMO &amp; Faturamento</div>`
    + `<div style="font-size:11.5px;color:${C.cinza}">&lt;${ESC_HTML(r.email)}&gt;</div>`
    + `<div style="font-size:10px;color:#9AA1A9;margin-top:8px;line-height:1.4">Mensagem corporativa interna de uso restrito. Pode conter informação confidencial; se recebeu por engano, apague-a e avise o remetente.</div>`
    + `</td></tr></table>`;
}

// Envelope HTML comum (tipografia + largura) + corpo (saudação, pedido, seções, anexos, assinatura).
function envelopeHtml({ aberturaTexto, secoes, anexos, r }) {
  const anexosHtml = (anexos && anexos.length)
    ? `<p style="margin:14px 0 0">Seguem anexos os documentos de apoio: <strong>${anexos.map(ESC_HTML).join(', ')}</strong>.</p>` : '';
  return `<div style="font-family:'Segoe UI',Arial,sans-serif;font-size:13.5px;line-height:1.55;color:${C.texto};max-width:680px;margin:0 auto;padding:4px 2px">`
    + `<p style="margin:0 0 10px">Olá Samuel, tudo bem?</p>`
    + `<p style="margin:0 0 6px">${ESC_HTML(aberturaTexto)}</p>`
    + secoes.filter(Boolean).join('')
    + anexosHtml
    + `<p style="margin:16px 0 0">Qualquer dúvida, é só me chamar. Obrigado desde já!</p>`
    + assinaturaHtml(r)
    + `</div>`;
}

// Seção obrigatória em TODO e-mail: e-mail corporativo do Sócio + do Gerente (base única) +
// contato e financeiro/Contas a Pagar do cliente — para nunca faltar contato ao preencher.
function secaoResponsaveis(ctx) {
  return secaoHtml('Responsáveis e Contatos', {
    'Sócio Responsável': ctx.socio ? `${ctx.socio} <${emailLideranca(ctx.socio)}>` : '',
    'Gerente Responsável': ctx.gerente ? `${ctx.gerente} <${emailLideranca(ctx.gerente)}>` : '',
    'Contato do Cliente': (ctx.contatoNome || ctx.contatoEmail) ? `${ctx.contatoNome || ''}${ctx.contatoEmail ? ' <' + ctx.contatoEmail + '>' : ''}`.trim() : '',
    'Financeiro / Contas a Pagar': ctx.apEmail ? `${ctx.apNome || 'Contas a Pagar'} <${ctx.apEmail}>${ctx.apTelefone ? ' • ' + ctx.apTelefone : ''}` : ''
  });
}

// Número do Grupo Econômico determinístico (GE-XXXXX) a partir do nome do grupo.
function numeroGE(grupo) {
  if (!grupo) return null;
  let h = 0; for (let i = 0; i < String(grupo).length; i++) { h = (h << 5) - h + String(grupo).charCodeAt(i); h |= 0; }
  return 'GE-' + String(Math.abs(h) % 100000).padStart(5, '0');
}

// ---- Perfil A: abertura/complexo (01,02,03,04,13) — blocos estruturados completos ----
// Traz TODOS os campos exigidos pela Engagement Pricing Tool (Seção 2 Cliente + Seção 3 Projeto),
// para o operador preencher o formulário manualmente a partir do e-mail (projeto novo abre em branco).
function emailHtmlPerfilA(servico, ctx, actors, anexos) {
  const r = remetente(ctx, actors);
  const d = dadosCompletos(servico, ctx);
  const secoes = [];

  // Área / PwC
  secoes.push(secaoHtml('Dados da Área (PwC)', {
    'Empresa Contratada': ctx.empresaContratada, 'Escritório Contratado': ctx.escritorio,
    'LoS / Sub-LoS': [ctx.los, ctx.subLos].filter(Boolean).join(' / '),
    'Business Unit': ctx.businessUnit, 'Centro de Custo': ctx.centroCusto
  }));

  // Seção 2 da Pricing Tool — Dados do Cliente (todos os campos da tela).
  secoes.push(secaoHtml('Dados do Cliente (Seção 2 da Pricing Tool)', {
    'Cliente PwC Brasil (BP, Razão Social)': formatBP(ctx.bpCliente, ctx.cliente),
    'CNPJ': ctx.cnpj,
    'Cliente Network é o mesmo do Cliente PwC Brasil?': ctx.clienteNetworkMesmo || 'Sim',
    'Grupo Econômico': ctx.grupoEconomico,
    'Número do Grupo Econômico': ctx.numeroGrupoEconomico || numeroGE(ctx.grupoEconomico),
    'Código da Indústria': ctx.industriaCod,
    'Descrição da Indústria': ctx.industriaDesc,
    'Indústria (Código • Descrição)': (ctx.industriaCod || ctx.industriaDesc) ? `${ctx.industriaCod || ''}${ctx.industriaCod && ctx.industriaDesc ? ' • ' : ''}${ctx.industriaDesc || ''}` : '',
    'Município do Cliente Pagador / Local de Prestação': ctx.municipioPagador,
    'Nome do Contato Principal do Cliente': ctx.contatoNome,
    'E-mail do Contato': ctx.contatoEmail,
    'E-mail Contas a Pagar': ctx.apEmail,
    'Telefone do Contas a Pagar': ctx.apTelefone
  }));

  // Serviço-específico (campos do modal), quando houver.
  if (d.solicitacao) secoes.push(secaoHtml('Dados da Solicitação (' + servico.nome + ')', d.solicitacao));

  // BLOCO OFICIAL — DADOS DA OPORTUNIDADE (SALESFORCE / RISK).
  // O Sócio/Gerente envia a OPP completa. O PMO extrai o Nome do Projeto Principal / Nome do PEP
  // do campo "Nome da Oportunidade (OPP Name)". O link é do Salesforce Lightning.
  const linkOpp = ctx.linkSalesforce
    || (ctx.opportunityId ? `https://pwc.lightning.force.com/lightning/r/Opportunity/${ctx.opportunityId}/view` : '');
  secoes.push(secaoHtml('Dados da Oportunidade (Salesforce / Risk)', {
    'Opportunity ID (18)': ctx.opportunityId,
    'Link da Oportunidade (Salesforce)': linkOpp,
    'Nome da Oportunidade / Projeto (OPP Name)': ctx.oppName || ctx.nomeProjeto || '',
    'OPP Line Item': ctx.oppLineItem,
    'Status Risk / Acceptance Summary': ctx.riskStatus || 'Aprovado (Acceptance Summary concluída)'
  }));

  // Seção 3 da Pricing Tool — Dados do Projeto. O "Nome do Projeto Principal" É o OPP Name
  // enviado acima (o operador copia exatamente da OPP ao preencher a Pricing/modal, que abre em branco).
  secoes.push(secaoHtml('Dados do Projeto (Seção 3 da Pricing Tool)', {
    'Nome do Projeto Principal (copiar do OPP Name)': ctx.oppName || ctx.nomeProjeto || '',
    'Opportunity ID (copiar na Pricing)': ctx.opportunityId,
    'OPP Line Item (copiar na Pricing)': ctx.oppLineItem,
    'Recorrente?': ctx.recorrente || 'Não',
    'Sigiloso?': ctx.sigiloso || 'Não',
    'Possui aceite do cliente?': ctx.possuiAceite || 'Sim',
    'Abertura de pré-projeto?': ctx.aberturaPreProjeto || 'Não',
    'Despesas incluídas?': ctx.despesasIncluidas,
    'Perfil (PC/PI)': ctx.perfil || 'PC',
    'Vigência (Início → Término)': [ctx.dataInicio, ctx.dataFim].filter(Boolean).join(' → '),
    'Sócio Responsável': ctx.socio ? `${ctx.socio} <${emailLideranca(ctx.socio)}>` : '',
    'Gerente Responsável': ctx.gerente ? `${ctx.gerente} <${emailLideranca(ctx.gerente)}>` : '',
    'Projeto/PEP de referência': (ctx.pep || ctx.projeto) || ''
  }));

  if (d.horas) {
    const h = {}; Object.entries(d.horas).forEach(([cat, hrs]) => { h[cat] = hrs + 'h'; });
    secoes.push(secaoHtml('Equipe e Horas Estimadas (para a Seção 5 da Pricing Tool)', h));
  }
  if (d.faturamento) {
    secoes.push(secaoHtml('Condições de Faturamento (para a Pricing Tool)', d.faturamento));
  }
  secoes.push(secaoResponsaveis(ctx));   // e-mails do Sócio + Gerente + contato/financeiro do cliente
  return envelopeHtml({ aberturaTexto: aberturaServico(servico.id, ctx), secoes, anexos, r });
}

// ---- 01 / 02: e-mail estruturado na ordem da NOVA Engagement Pricing Tool (Seções 1 a 6) ----
const n2 = (v) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function tituloSecao(t) {
  return `<div style="margin:14px 0 4px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;color:${C.laranja};border-bottom:1.5px solid ${C.laranja};padding-bottom:3px">${ESC_HTML(t)}</div>`;
}
function tabelaHtml(cabecalho, linhas, total, alinhamentos) {
  const al = (j) => (alinhamentos && alinhamentos[j]) || 'left';
  const th = cabecalho.map((t, j) => `<th style="padding:6px 8px;border:1px solid ${C.borda};background:#F7941D;color:#fff;font-size:11.5px;text-align:${al(j)}">${ESC_HTML(t)}</th>`).join('');
  const tr = (cells, estilo) => `<tr style="${estilo || ''}">${cells.map((v, j) => `<td style="padding:5px 8px;border:1px solid ${C.borda};color:${C.texto};text-align:${al(j)}">${ESC_HTML(v)}</td>`).join('')}</tr>`;
  return `<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;font-size:12.5px;margin-top:6px"><thead><tr>${th}</tr></thead><tbody>`
    + linhas.map((l, i) => tr(l, i % 2 ? `background:${C.fundo}` : '')).join('')
    + (total ? tr(total, 'background:#E5E5E5;font-weight:700') : '') + `</tbody></table>`;
}
function emailHtmlPricing(servico, ctx, actors, anexos) {
  const r = remetente(ctx, actors);
  const p = ctx.pricing;
  const cliente = (ctx.bpCliente ? String(ctx.bpCliente).replace(/\D/g, '').slice(-5) + ' - ' : '') + (ctx.cliente || '');
  const pessoa = (nome) => nome ? `${nome} <${emailLideranca(nome)}>` : '';
  const secoes = [];

  secoes.push(secaoHtml('1. Dados da Área (PwC)', {
    'Empresa Contratada': p.empresaContratada, 'Escritório Contratado': p.escritorio,
    'LoS': p.los, 'Sub-LoS': p.subLos, 'Business Unit': p.businessUnit, 'Centro de Custo': p.centroCusto
  }));

  secoes.push(secaoHtml('2. Dados do Cliente', {
    'Cliente PwC Brasil (BP, Razão Social)': cliente, 'CNPJ': ctx.cnpj,
    'Cliente Network é o mesmo do Cliente PwC Brasil?': ctx.clienteNetworkMesmo || 'Sim',
    'Cliente Network (BP, Nome)': ctx.clienteNetworkMesmo === 'Não' ? ctx.clienteNetwork : '',
    'Cliente inter-territory PwC?': ctx.interTerritory || 'Não',
    'Município do Cliente Pagador': ctx.municipioPagador,
    'Grupo Econômico': ctx.grupoEconomico, 'Número do Grupo Econômico': ctx.numeroGrupoEconomico || numeroGE(ctx.grupoEconomico),
    'Código da Indústria': ctx.industriaCod, 'Descrição da Indústria': ctx.industriaDesc,
    'Contato do Cliente — Nome': ctx.contatoNome, 'Contato do Cliente — E-mail': ctx.contatoEmail,
    'Contas a Pagar — E-mail': ctx.apEmail, 'Contas a Pagar — Telefone': ctx.apTelefone
  }));

  secoes.push(secaoHtml('3. Dados do Projeto', {
    'Nome do projeto principal': ctx.oppName || ctx.nomeProjeto,
    'Opportunity ID (18 caracteres)': ctx.opportunityId,
    'Link da Oportunidade (Salesforce)': ctx.linkSalesforce,
    'OPP Line Item': ctx.oppLineItem,
    'Recorrente?': p.recorrente, 'Sigiloso?': p.sigiloso,
    'Sócio do projeto': pessoa(ctx.socio), 'Gerente do projeto': pessoa(ctx.gerente),
    'Perfil do projeto': p.perfil, 'Overrun': p.overrun, 'Local prestação de serviço': p.localPrestacao,
    'Despesas incluídas?': p.despesasIncluidas, 'Mod. de contratação impostos incluídos?': p.impostosIncluidos,
    'Expectativa início do projeto': ctx.dataInicio, 'Expectativa término do projeto': ctx.dataFim,
    'Valor da proposta (R$)': brl(ctx.valorProposta),
    'Valor original do contrato (R$)': /Aditivo|Aceite/.test(p.overrun || '') && p.overrunValorOriginal ? brl(p.overrunValorOriginal) : '',
    'Valor do aditivo / overrun (R$)': /Aditivo|Aceite/.test(p.overrun || '') && p.overrunValorOriginal ? brl((Number(ctx.valorProposta) || 0) - p.overrunValorOriginal) + ' (Termo de Aditivo em anexo)' : '',
    'Status Risk / Acceptance Summary': servico.id === 2 ? (ctx.riskStatus || 'Aprovado (Acceptance Summary concluída)') : ''
  }));

  secoes.push(tituloSecao('4. Distribuição de Horas e Rateio da Receita'));
  secoes.push(secaoHtml('Elemento PEP', {
    'Tipo de Serviço': p.tipoServico || `Não se aplica (o catálogo T-xxxx é da LoS TAX; LoS ${p.los})`,
    'Produto / Subtipo do PEP': p.produto || (p.tipoServico ? '' : 'Não se aplica'),
    'Nome do PEP': ctx.oppName || ctx.nomeProjeto
  }).replace(/^<div[^>]*>.*?<\/div>/, ''));
  secoes.push(`<div style="margin:10px 0 0;font-weight:700">Distribuição de Horas</div>` + tabelaHtml(
    ['Categoria do profissional', 'Horas', 'Taxa de custo', 'Taxa de venda', 'Custo CEM (R$)', 'Preço sugerido'],
    p.linhasHoras.map(l => [l.categoria, String(l.horas), n2(l.custo), n2(l.venda), l.horas ? n2(l.custoCem) : '-', l.horas ? n2(l.preco) : '-']),
    ['Total', String(p.totalHoras), '-', '-', n2(p.totalCusto), n2(p.totalPreco)],
    ['left', 'right', 'right', 'right', 'right', 'right']));
  const rt = p.rateio;
  secoes.push(`<div style="margin:10px 0 0;font-weight:700">Rateio da Receita</div>` + tabelaHtml(
    ['Sócio PEP', 'Sócio PEP (%)', 'Gerente PEP', 'Gerente PEP (%)', 'Second Owner', 'Second Owner (%)'],
    [[rt.socio || '', rt.pctSocio + '%', rt.gerente || '', rt.pctGerente + '%', rt.secondOwner || 'Não se aplica', rt.secondOwner ? rt.pctSecond + '%' : '-']]));

  secoes.push(secaoHtml('6. Faturamento e Recebimento', {
    'Prazo de pagamento (dias)': String(p.prazoPagamentoDias), 'Moeda de faturamento': p.moeda,
    'Data da primeira emissão': p.primeiraEmissao, 'Periodicidade (dias)': String(p.periodicidadeDias),
    'Quantidade de parcelas': p.qtdParcelas === 1 ? '1 parcela única' : `${p.qtdParcelas} parcelas mensais`,
    'Última parcela atrelada à entrega?': ctx.ultimaAtreladaEntrega || 'Não',
    'Despesas de Viagens estimadas (R$)': p.despesasViagem ? brl(p.despesasViagem) : 'Não há (despesas não incluídas no valor da proposta)'
  }));

  const d = dadosCompletos(servico, ctx);
  if (d.solicitacao) secoes.push(secaoHtml('Dados da Solicitação (' + servico.nome + ')', d.solicitacao));
  secoes.push(secaoResponsaveis(ctx));
  return envelopeHtml({ aberturaTexto: aberturaServico(servico.id, ctx), secoes, anexos, r });
}

// ---- Perfil B: operacional/pontual (05,06,07,08,09,10,11,12,14) — ENXUTO (4 a 7 campos) ----
// PROIBIDO: Equipe/Horas, Condições de faturamento, Link Salesforce, Link Risk, Overrun.
function emailHtmlPerfilB(servico, ctx, actors, anexos) {
  const r = remetente(ctx, actors);
  const bp = formatBP(ctx.bpCliente, ctx.cliente);
  const projPep = ctx.pep || ctx.projeto || '—';
  const camposPorServico = {
    '5': { 'Cliente': bp, 'Projeto / PEP': projPep, 'Tipo de Alteração': 'Cadastral (conforme aprovação)', 'Centro de Custo': ctx.centroCusto, 'Justificativa': 'Conforme alinhamento entre as áreas.' },
    '6': { 'Cliente': bp, 'Projeto / PEP': projPep, 'CNPJ do Tomador': ctx.cnpj, 'Empresa/Filial Emissora': [ctx.empresaEmissora, ctx.escritorioEmissor].filter(Boolean).join(' - '), 'Código de Serviço (LC 116)': ctx.codigoServico, 'Valor Bruto da NF': brl(ctx.valorBrutoNf), 'Data de Vencimento': ctx.dataVencimentoNF },
    '7': { 'Cliente': bp, 'Projeto / PEP': projPep, 'Período das Despesas': `${ctx.dataInicio || '-'} a ${ctx.dataFim || '-'}`, 'Valor Total do Reembolso': brl(ctx.valorBrutoNf), 'Histórico': 'Reembolso de despesas conforme relatório anexo.' },
    '8': { 'Cliente': bp, 'Projeto / PEP': projPep, 'Tipo de Baixa': ctx.tipoBaixaWo || 'Horas não faturáveis', 'Valor do Write Off': brl(ctx.valorBrutoNf), 'Centro de Custo': ctx.centroCusto, 'Justificativa': ctx.despesa ? 'Baixa das despesas não reembolsáveis após alerta do PMO, autorizada pelo Sócio.' : ctx.wip ? 'Baixa do WIP não faturável após alerta do PMO, autorizada pelo Sócio.' : 'Absorção autorizada pelo Sócio antes do encerramento.' },
    '9': { 'Cliente': bp, 'Projeto / PEP': projPep, 'Número da NF-e': ctx.numeroNf, 'Valor da Nota': brl(ctx.valorBrutoNf), 'Motivo do Cancelamento': 'Erro nos dados do tomador', 'Haverá refaturamento?': 'Sim' },
    '10': { 'Cliente': bp, 'Projeto / PEP': projPep, 'Número da NF-e': ctx.numeroNf, 'Campo a Corrigir': 'Histórico / Centro de Custo', 'De → Para': 'Ajuste de texto descritivo (sem alterar valor/CNPJ/imposto)' },
    '11': { 'Cliente': bp, 'Projeto / PEP': projPep, 'Saldo WIP': 'R$ 0,00 (zerado)', 'Data de Conclusão Técnica': ctx.dataFim || ctx.dataHora, 'Motivo do Encerramento': 'Trabalho concluído e entregue ao cliente.' },
    '12': { 'Cliente': bp, 'Projeto / PEP': projPep, 'Status Atual': 'Encerrado', 'Motivo da Reabertura': 'Faturamento de parcela residual', 'Nova Data Limite de Vigência': ctx.dataFim || '-' },
    '14': { 'Cliente': bp, 'CNPJ': ctx.cnpj, 'Finalidade': 'Homologação / Cadastro de Fornecedor', 'Prazo Limite': ctx.dataFim || '-' }
  };
  // Serviço 05 — Redistribuição de Horas: campos + tabela De/Para + instrução explícita.
  if (servico.id === 5 && ctx.redistribuicao) {
    const campos = {
      'Cliente (BP, Razão Social)': bp,
      'Projeto / PEP': projPep,
      'Subtipo da Alteração': 'Redistribuição de Horas (a pedido do cliente)',
      'Equilíbrio do contrato': 'Neutro — sem alteração de valor nem de prazo',
      'Solicitado por': ctx.contatoNome ? `${ctx.contatoNome}${ctx.contatoEmail ? ' <' + ctx.contatoEmail + '>' : ''}` : (ctx.cliente || '—')
    };
    const instrucao = secaoHtml('Ação Solicitada ao PMO', {
      '1. Atualizar a Pricing Tool': 'Aplicar o De/Para abaixo no horas_json da Engagement Pricing Tool do PEP.',
      '2. Comprovar a execução': 'Devolver a planilha oficial de redistribuição (.xlsx) com o quadro De/Para.',
      '3. Devolver a Pricing atualizada': 'Anexar o espelho (PDF) da Pricing Tool já com as novas horas.'
    });
    const secoes = [
      secaoHtml('Dados da Solicitação (' + servico.nome + ')', campos),
      secaoRedistribuicaoHtml(ctx.redistribuicao),
      instrucao,
      secaoResponsaveis(ctx)
    ];
    return envelopeHtml({ aberturaTexto: aberturaServico(servico.id, ctx), secoes, anexos, r });
  }

  const campos = camposPorServico[String(servico.id)] || { 'Cliente': bp, 'Projeto / PEP': projPep };
  const secoes = [secaoHtml('Dados da Solicitação (' + servico.nome + ')', campos), secaoResponsaveis(ctx)];
  return envelopeHtml({ aberturaTexto: aberturaServico(servico.id, ctx), secoes, anexos, r });
}

// HTML -> texto puro (fallback do corpo text/plain do e-mail).
function htmlToText(html) {
  return String(html || '')
    .replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|h[1-6]|li)>/gi, '\n')
    .replace(/<td[^>]*>/gi, ' ').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
