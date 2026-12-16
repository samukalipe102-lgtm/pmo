// E-mails automáticos do ciclo de vida do chamado (Gmail): confirmação de ABERTURA e de CONCLUSÃO
// (com o PDF oficial do serviço anexado). Também monta o resumo normalizado do chamado usado na tela
// de detalhes (blocos estruturados + todos os campos do formulário com rótulo legível).
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from './db.js';
import { getService } from './catalog.js';
import { getConfig } from './config.js';
import { sendEmail } from './gmail.js';
import { buscarCliente, completarComCliente } from './cliente-cadastro.js';
import { resolverPepWip } from './lancamentos.js';

const nowBR = () => new Date().toLocaleString('pt-BR');
const safe = (s) => { try { return JSON.parse(s || '{}') || {}; } catch { return {}; } };
const vazio = (v) => v == null || String(v).trim() === '' || /^selecione/i.test(String(v));
const brl = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const semHtml = (t) => String(t || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();
const dataBR = (v) => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v || ''); };

// Rótulos legíveis para chaves sem rótulo no catálogo (campos herdados da Pricing / normalização).
const ROTULOS = {
  cliente: 'Nome do Cliente', cnpj: 'CNPJ', bp: 'Número do Cliente (BP)', bpCliente: 'Número do Cliente (BP)', socio: 'Sócio Responsável', gerente: 'Gerente Responsável',
  los: 'LoS', subLos: 'Sub-LoS', escritorio: 'Escritório', escritorioGerente: 'Escritório do Gerente Responsável', numeroProjeto: 'Número do Projeto',
  numeroPep: 'Número do PEP', codigoPep: 'Código do PEP', elementoCustoPep: 'Elemento PEP', opportunityId: 'Opportunity Unique ID', oppLineItem: 'OPP Line Item',
  valorBruto: 'Valor BRUTO', valorDespesa: 'Valor da Despesa', valorBaixar: 'Valor a Baixar (Write-Off)', valorAditivo: 'Valor Aditivado', valorTransferido: 'Valor a Transferir',
  valorBrutoNf: 'Valor da NF', honorarios: 'Honorários Estimados', confirmacaoParcela: 'Parcela / Evento confirmado', numeroPO: 'Número do PO',
  justificativaSubstituicao: 'Justificativa da Substituição', grupoEconomico: 'Grupo Econômico', municipioPagador: 'Município Pagador', municipioCliente: 'Município do Cliente',
  enderecoCliente: 'Endereço do Cliente', contatoNome: 'Nome do Contato', contatoEmail: 'E-mail do Contato', apNome: 'Contas a Pagar — Nome', apEmail: 'Contas a Pagar — E-mail',
  apTelefone: 'Contas a Pagar — Telefone', inscricaoMunicipalCliente: 'Inscrição Municipal do Cliente', empresaEmissora: 'Empresa Emissora', industriaCod: 'Indústria (código)',
  industriaDesc: 'Indústria', numeroGrupoEconomico: 'Número do Grupo Econômico', nomeProjeto: 'Nome do Projeto'
};
export function rotuloCampo(servico, k) {
  const f = (servico && servico.fields || []).find(x => x.key === k);
  if (f && f.label) return f.label;
  if (ROTULOS[k]) return ROTULOS[k];
  return k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase()).replace(/\bpep\b/i, 'PEP').replace(/\bnf\b/i, 'NF');
}
function valorCampo(k, v, def) {
  if (v === true) return 'Sim';
  if (v === false) return 'Não';
  if (Array.isArray(v)) return v.map(x => (typeof x === 'object' ? Object.values(x).join(' ') : x)).join('; ');
  if (v && typeof v === 'object') return Object.entries(v).map(([a, b]) => `${a}: ${b}`).join('; ');
  if ((def && def.type === 'money') || (/valor|honorario|bruto|despesa/i.test(k) && typeof v === 'number')) return brl(v);
  if (def && def.type === 'date') return dataBR(v);
  return String(v);
}

const codigoDe = (f, conc = {}) => conc.codigoPepGerado || conc.codigoPep || f.numeroPep || f.codigoPep || f.elementoCustoPep || f.pep || f.numeroProjeto || '';
const VALORES = ['valorBruto', 'valorDespesa', 'valorBaixar', 'valorAditivo', 'valorTransferido', 'valorBrutoNf', 'honorarios', 'valorCredito', 'valor'];

// Resumo normalizado do chamado (fonte única para a tela de detalhes e para os e-mails).
export function resumoChamado(ch) {
  const db = getDb();
  const servico = getService(ch.servico_id) || { fields: [] };
  const f = safe(ch.form_data);
  const conc = safe(ch.conclusao);
  const codigo = codigoDe(f, conc);
  const pepRow = codigo ? db.prepare('SELECT * FROM projetos_peps WHERE codigo=?').get(codigo) || db.prepare('SELECT * FROM projetos_peps WHERE codigo=?').get(resolverPepWip(codigo) || '') : null;
  const c = buscarCliente({ nome: f.cliente || (pepRow && pepRow.cliente), bp: f.bpCliente || f.bp || f.numeroCliente }) || {};
  const nomeCli = c.nome || f.cliente || (pepRow && pepRow.cliente) || '';
  const bp = String(c.bp || f.bpCliente || f.bp || (pepRow && pepRow.bp) || '').replace(/\D/g, '').slice(-5);
  const lid = (nome) => nome ? db.prepare('SELECT nome, email, cargo FROM colaboradores_lideranca WHERE nome=?').get(nome) : null;
  const gerente = f.gerente || f.gerenteResponsavel || f.gerentePrincipal || (pepRow && pepRow.gerente) || '';
  const socio = f.socio || f.socioPrincipal || f.socioPep || (pepRow && pepRow.socio) || '';
  const sol = lid(ch.solicitante_nome) || lid(gerente) || lid(socio);
  const solicitante = { nome: ch.solicitante_nome || (sol && sol.nome) || gerente || socio || '', email: ch.solicitante_email || (sol && sol.email) || f.emailGerente || '', cargo: sol ? sol.cargo : (gerente ? 'Gerente' : '') };
  const opp = f.opportunityId || (pepRow && pepRow.opportunity_id) || '';
  const valores = VALORES.filter(k => !vazio(f[k]) && Number(f[k]) > 0).map(k => ({ rotulo: rotuloCampo(servico, k), valor: brl(f[k]) }));
  const parcela = f.confirmacaoParcela || f.parcela || f.numeroParcela || '';
  const anexos = db.prepare('SELECT nome, origem, caminho_rel FROM anexos WHERE protocolo=? ORDER BY id').all(String(ch.protocolo));
  const descricao = semHtml(ch.descricao);
  const obs = [f.observacoes, f.justificativa, f.justificativaAditivo, f.escopo].filter(x => !vazio(x)).map(String);
  // Todos os campos preenchidos (ordem do formulário do catálogo + extras), sem campos informativos.
  const defs = Object.fromEntries((servico.fields || []).map(x => [x.key, x]));
  const ordem = (servico.fields || []).map(x => x.key).filter(k => k in f).concat(Object.keys(f).filter(k => !(k in defs)));
  const campos = ordem.filter(k => !k.startsWith('_') && !(defs[k] && defs[k].type === 'info') && !vazio(f[k]))
    .map(k => ({ chave: k, rotulo: rotuloCampo(servico, k), valor: valorCampo(k, f[k], defs[k]), grupo: (defs[k] && defs[k].group) || (defs[k] ? 'Formulário' : 'Dados complementares') }));
  return {
    protocolo: ch.protocolo, servico: ch.servico_nome || servico.nome, servicoId: ch.servico_id, status: ch.status,
    cliente: { nome: nomeCli, bp, rotulo: [bp, nomeCli].filter(Boolean).join(' - ') || 'Não informado', cnpj: c.cnpj || f.cnpj || (pepRow && pepRow.cnpj) || '' },
    pep: codigo, projeto: f.numeroProjeto || (codigo ? String(codigo).split(/-[BI]\./)[0] : ''), oportunidade: opp,
    solicitante, gerente, socio, valores, parcela, descricao, observacoes: obs,
    anexosAbertura: anexos.filter(a => a.origem !== 'gerado').map(a => a.nome),
    anexosGerados: anexos.filter(a => a.origem === 'gerado').map(a => a.nome),
    campos, conclusao: conc
  };
}

const alvoAssunto = (r) => [r.cliente.nome, r.pep].filter(Boolean).join(' / ') || 'sem cliente/PEP';
export const assuntoAbertura = (r) => `[BS Finanças | Chamado #${r.protocolo}] Recebemos sua solicitação — ${r.servico} (${alvoAssunto(r)})`;
export const assuntoConclusao = (r) => `[BS Finanças | Chamado #${r.protocolo}] Solicitação Concluída — ${r.servico} (${alvoAssunto(r)})`;

// ---------- HTML corporativo ----------
const tabela = (linhas) => '<table style="border-collapse:collapse;width:100%;max-width:680px;font:13px Arial,sans-serif;margin:6px 0 14px">' + linhas.map(([k, v], i) =>
  `<tr style="background:${i % 2 ? '#FFFFFF' : '#FAF6F2'}"><td style="padding:6px 10px;border:1px solid #E5DED6;width:230px;color:#555;font-weight:bold;vertical-align:top">${esc(k)}</td><td style="padding:6px 10px;border:1px solid #E5DED6;color:#222">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('') + '</table>';
const titulo = (t) => `<div style="font:bold 14px Arial,sans-serif;color:#D04A02;margin:14px 0 4px;border-bottom:2px solid #D04A02;padding-bottom:3px;max-width:680px">${esc(t)}</div>`;
function moldura(cabecalho, corpoHtml) {
  return `<div style="font:13px/1.55 Arial,sans-serif;color:#222">
<div style="max-width:680px;border-top:4px solid #D04A02;padding:10px 0 4px"><span style="font:bold 20px Georgia,serif;color:#2D2D2D">pwc</span> <span style="color:#777;font-size:12px">&nbsp;BS Finanças • Central de Solicitações 0800 – PMO</span></div>
<div style="max-width:680px;background:#FFF5EE;border-left:4px solid #D04A02;padding:8px 12px;margin:6px 0 12px;font-weight:bold">${esc(cabecalho)}</div>
${corpoHtml}
<div style="max-width:680px;color:#888;font-size:11px;border-top:1px solid #E5DED6;margin-top:16px;padding-top:6px">Mensagem automática da Central de Solicitações 0800 – PMO (BS Finanças). Para complementar a solicitação, responda este e-mail mantendo o número do protocolo no assunto.</div></div>`;
}
const assinatura = (op) => ({ txt: ['Atenciosamente,', op.nome, 'Analista PMO • BS Finanças / PMO', 'PwC Brasil — Central de Solicitações 0800 – PMO'], html: `<p>Atenciosamente,<br><b>${esc(op.nome)}</b><br>Analista PMO • BS Finanças / PMO<br>PwC Brasil — Central de Solicitações 0800 – PMO</p>` });
const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || '';

function blocoDados(r) {
  return [
    ['Protocolo', '#' + r.protocolo], ['Serviço Solicitado', r.servico], ['Status', r.status === 'Aberto' ? 'Aberto / Em Fila' : r.status],
    ['Cliente (BP - Razão Social)', r.cliente.rotulo], ['Código PEP / Oportunidade', [r.pep || (r.servicoId === 2 ? 'a criar na conclusão' : ''), r.oportunidade ? 'Opportunity ' + r.oportunidade : ''].filter(Boolean).join(' • ') || 'Não informado'],
    ['Solicitante / Gerente', [r.solicitante.nome, r.gerente && r.gerente !== r.solicitante.nome ? 'Gerente: ' + r.gerente : '', r.socio ? 'Sócio: ' + r.socio : ''].filter(Boolean).join(' • ') || 'Não informado'],
    ['Valor / Parcela', [r.valores.map(v => `${v.rotulo}: ${v.valor}`).join(' • '), r.parcela ? 'Parcela/Evento: ' + r.parcela : ''].filter(Boolean).join(' • ') || 'Não se aplica'],
    ['Descrição / Observações', [r.descricao, ...r.observacoes].filter(Boolean).join('\n') || 'Sem observações adicionais.'],
    ['Anexos Recebidos', r.anexosAbertura.length ? r.anexosAbertura.join(', ') : 'Nenhum anexo recebido na abertura.']
  ];
}

export function montarEmailAbertura(ch) {
  const r = resumoChamado(ch);
  const op = getConfig().operador;
  const ass = assinatura(op);
  const saud = r.solicitante.nome ? `Olá, ${primeiroNome(r.solicitante.nome)},` : 'Olá,';
  const p1 = `Recebemos a sua solicitação de ${r.servico} e ela já está registrada na fila de atendimento do BS Finanças / PMO sob o protocolo #${r.protocolo}.`;
  const p2 = 'Confira abaixo os dados que recebemos na abertura. Se algo estiver incompleto ou incorreto, basta responder este e-mail com a correção, mantendo o número do protocolo no assunto.';
  const p3 = 'Você pode acompanhar o andamento pela Central de Solicitações. Assim que o atendimento for finalizado, enviaremos uma nova notificação com o resultado e o documento comprobatório em PDF.';
  const dados = blocoDados(r);
  const campos = r.campos.map(c => [c.rotulo, c.valor]);
  const bodyText = [saud, '', p1, '', p2, '', 'DADOS DA SOLICITAÇÃO', ...dados.map(([k, v]) => `• ${k}: ${v}`), '',
    ...(campos.length ? ['DADOS PREENCHIDOS NO FORMULÁRIO', ...campos.map(([k, v]) => `• ${k}: ${v}`), ''] : []), p3, '', ...ass.txt].join('\n');
  const bodyHtml = moldura(`Solicitação registrada — Protocolo #${r.protocolo}`, `<p>${esc(saud)}</p><p>${esc(p1)}</p><p>${esc(p2)}</p>${titulo('Dados da solicitação')}${tabela(dados)}${campos.length ? titulo('Dados preenchidos no formulário') + tabela(campos) : ''}<p>${esc(p3)}</p>${ass.html}`);
  return { resumo: r, assunto: assuntoAbertura(r), bodyText, bodyHtml };
}

// Resumo do que foi executado na conclusão, por serviço.
function oQueFoiFeito(r) {
  const c = r.conclusao || {};
  const linhas = [];
  if ([2, 3, 4].includes(r.servicoId) && (c.codigoPep || c.codigoPepGerado)) {
    linhas.push(['PEP criado no SAP', `${c.codigoPepGerado || c.codigoPep}${c.numeroProjeto ? ' (Projeto ' + c.numeroProjeto + ')' : ''} — situação ${c.situacao || 'Ativo'}`]);
    if (c.preProjeto) linhas.push(['Observação', c.preProjeto]);
  }
  if (c.aditivo) {
    linhas.push(['Termo de Aditivo', c.aditivo + (c.formalizacao ? ' — ' + c.formalizacao : '')]);
    linhas.push(['Valor aditivado', `${brl(c.valorAditivado)} (contrato de ${brl(c.valorOriginalContrato)} para ${brl(c.novoValorTotalContrato)})`]);
    if (c.horasAdicionais) linhas.push(['Horas adicionais', String(c.horasAdicionais) + 'h']);
    if (c.parcelasAditivo) linhas.push(['Cronograma', `${c.parcelasAditivo} parcela(s) do aditivo incluída(s) no cronograma`]);
  }
  if (c.numeroNfse && r.servicoId === 6) {
    linhas.push(['NFS-e emitida', `nº ${c.numeroNfse}${c.empresaEmissora ? ' — ' + c.empresaEmissora : ''}${c.escritorioEmissor ? ' / ' + c.escritorioEmissor : ''}`]);
    const v = r.valores.find(x => /BRUTO/i.test(x.rotulo)); if (v) linhas.push(['Valor bruto faturado', v.valor]);
    if (c.faturadoAcumulado != null) linhas.push(['Já faturado no PEP', brl(c.faturadoAcumulado)]);
    if (c.saldoAFaturar != null) linhas.push(['Saldo a faturar do contrato', brl(c.saldoAFaturar)]);
    if (c.parcelaFaturada) linhas.push(['Parcela baixada no cronograma', 'Parcela ' + c.parcelaFaturada]);
  }
  if (c.numeroNfse && r.servicoId === 7) { linhas.push(['Nota de Débito emitida', `nº ${c.numeroNfse}`]); const v = r.valores[0]; if (v) linhas.push(['Valor da ND', v.valor]); }
  if (r.servicoId === 8 && c.valorBaixado != null) linhas.push(['Write-Off concluído', `${brl(c.valorBaixado)} baixado no PEP ${c.codigoPep || r.pep} (${c.tipoBaixa || 'Despesas'})`]);
  if (r.servicoId === 11 && c.situacao === 'Encerrado') linhas.push(['Encerramento', `Projeto/PEP ${c.codigoPep} encerrado no SAP (status ENCE)`]);
  if (r.servicoId === 9) linhas.push(['Nota Fiscal', c.fluxoConvertido ? 'Convertido para ' + c.fluxoConvertido : `NF ${c.canceladaNf || ''} cancelada e carimbada`]);
  if (c.numeroPO) linhas.push(['Pedido de Compra (PO)', c.numeroPO]);
  if (!linhas.length) linhas.push(['Atendimento', 'Solicitação executada conforme os dados informados na abertura.']);
  return linhas;
}

export function montarEmailConclusao(ch, { parecer } = {}) {
  const r = resumoChamado(ch);
  const op = getConfig().operador;
  const ass = assinatura(op);
  const saud = r.solicitante.nome ? `Olá, ${primeiroNome(r.solicitante.nome)},` : 'Olá,';
  const p1 = `O chamado #${r.protocolo} (${r.servico}) foi analisado, validado e concluído com sucesso pela equipe de BS Finanças / PMO.`;
  const p2 = 'Os valores e o status já foram refletidos no SAP (Consulta SAP – PEPs), no Controle de WIP & Aging e em Despesas a Faturar.';
  const feito = oQueFoiFeito(r);
  const dados = blocoDados(r).filter(([k]) => !['Status', 'Descrição / Observações', 'Anexos Recebidos'].includes(k));
  return { resumo: r, feito, assunto: assuntoConclusao(r), p1, p2, saud, ass, parecer: String(parecer || '').trim(), dados };
}

function finalizarConclusao(m, anexosNomes) {
  const docTxt = anexosNomes.length ? `O documento comprobatório oficial em PDF segue anexado a este e-mail: ${anexosNomes.join(', ')}.` : 'Este serviço não gera documento em PDF; o registro completo está no histórico do chamado.';
  const p3 = 'Qualquer dúvida, é só responder este e-mail mantendo o número do protocolo no assunto. Obrigado!';
  const bodyText = [m.saud, '', m.p1, '', 'O QUE FOI EXECUTADO', ...m.feito.map(([k, v]) => `• ${k}: ${v}`), '', m.p2, '',
    ...(m.parecer ? ['Parecer do analista: ' + m.parecer, ''] : []), 'DADOS DO CHAMADO', ...m.dados.map(([k, v]) => `• ${k}: ${v}`), '', docTxt, '', p3, '', ...m.ass.txt].join('\n');
  const bodyHtml = moldura(`Chamado #${m.resumo.protocolo} concluído com sucesso`, `<p>${esc(m.saud)}</p><p>${esc(m.p1)}</p>${titulo('O que foi executado')}${tabela(m.feito)}<p>${esc(m.p2)}</p>${m.parecer ? `<p><b>Parecer do analista:</b> ${esc(m.parecer)}</p>` : ''}${titulo('Dados do chamado')}${tabela(m.dados)}<p style="background:#F2F8F3;border-left:4px solid #2E7D32;padding:8px 12px;max-width:656px">📎 ${esc(docTxt)}</p><p>${esc(p3)}</p>${m.ass.html}`);
  return { bodyText, bodyHtml };
}

// PDF oficial por serviço (o primeiro da lista é o comprovante principal).
const PDF_OFICIAL_PADRAO = /^Comprovante_Conclusao/;
const PDF_OFICIAL = { 2: /^Confirmacao_Cadastro_PEP/, 3: /^Confirmacao_Cadastro_PEP/, 4: /^Confirmacao_Cadastro_PEP/, 5: /^Termo_Aditivo|^Pricing_Tool_Atualizada|^Redistribuicao/, 6: /^NFSe_/, 7: /^NFSe_/, 8: /^Comprovante_Baixa_WriteOff/, 9: /^NFSe_Cancelada/, 11: /^Espelho_Status_Encerrado/, 12: /^Autorizacao_Excepcional/ };

async function despachar(ch, { assunto, bodyText, bodyHtml, attachments = [], para, cc, tipo }) {
  const db = getDb();
  const op = getConfig().operador;
  const re = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
  const lista = (v) => String(v || '').split(/[,;]/).map(x => x.trim()).filter(x => re.test(x));
  const to = lista(para).length ? lista(para) : [op.email];
  const ccs = [...new Set(lista(cc).concat(to.includes(op.email) ? [] : [op.email]))];
  const sent = await sendEmail({ to: to.join(', '), cc: ccs.join(', '), subject: assunto, bodyText, bodyHtml, threadId: ch.gmail_thread_id || undefined, attachments });
  db.prepare('INSERT INTO emails (protocolo,direcao,de,para,cc,assunto,corpo,gmail_message_id,gmail_thread_id,anexos,ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(ch.protocolo, 'enviado', op.email, to.join(', '), ccs.join(', '), assunto, bodyText, sent.gmail_message_id || null, sent.gmail_thread_id || null, JSON.stringify(attachments.map(a => a.filename)), nowBR());
  db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao,meta) VALUES (?,?,?,?,?)').run(ch.protocolo, nowBR(), 'email_enviado',
    `${tipo === 'abertura' ? 'E-mail de confirmação de abertura' : 'E-mail de conclusão'} enviado para ${to.join(', ')}${sent.mode === 'gmail' ? '' : ' (Gmail desconectado: salvo como .eml)'}${attachments.length ? ' — ' + attachments.map(a => a.filename).join(', ') : ''}`,
    JSON.stringify({ mode: sent.mode, gmail_message_id: sent.gmail_message_id || null, file: sent.file || null, assunto }));
  if (!ch.gmail_thread_id && sent.gmail_thread_id) db.prepare('UPDATE chamados SET gmail_thread_id=?, gmail_subject=COALESCE(gmail_subject, ?) WHERE protocolo=?').run(sent.gmail_thread_id, assunto, ch.protocolo);
  return { mode: sent.mode, para: to, cc: ccs, assunto, anexos: attachments.map(a => a.filename), file: sent.file || null };
}

export async function enviarEmailAbertura(protocolo) {
  const ch = getDb().prepare('SELECT * FROM chamados WHERE protocolo=?').get(String(protocolo));
  if (!ch) throw new Error('Chamado não encontrado');
  const m = montarEmailAbertura(ch);
  return despachar(ch, { assunto: m.assunto, bodyText: m.bodyText, bodyHtml: m.bodyHtml, para: m.resumo.solicitante.email, tipo: 'abertura' });
}

export async function enviarEmailConclusao(protocolo, { para, cc, parecer, dataDir } = {}) {
  const db = getDb();
  const ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(String(protocolo));
  if (!ch) throw new Error('Chamado não encontrado');
  const m = montarEmailConclusao(ch, { parecer });
  const base = dataDir || path.join(process.cwd(), 'data');
  const proprio = PDF_OFICIAL[ch.servico_id];
  const oficial = { test: (n) => (proprio && proprio.test(n)) || PDF_OFICIAL_PADRAO.test(n) };
  const gerados = db.prepare("SELECT nome, mime, caminho_rel FROM anexos WHERE protocolo=? AND origem='gerado' AND caminho_rel IS NOT NULL ORDER BY id").all(String(protocolo))
    .filter(a => fs.existsSync(path.join(base, a.caminho_rel)))
    .sort((a, b) => (oficial && oficial.test(b.nome) ? 1 : 0) - (oficial && oficial.test(a.nome) ? 1 : 0));
  const attachments = gerados.map(a => ({ filename: a.nome, content: fs.readFileSync(path.join(base, a.caminho_rel)), mime: a.mime || 'application/pdf' }));
  const corpo = finalizarConclusao(m, attachments.map(a => a.filename));
  const out = await despachar(ch, { assunto: m.assunto, bodyText: corpo.bodyText, bodyHtml: corpo.bodyHtml, attachments, para: para || m.resumo.solicitante.email, cc, tipo: 'conclusao' });
  return { ...out, oficial: attachments.length && oficial && oficial.test(attachments[0].filename) ? attachments[0].filename : null };
}

// Chamados antigos com formulário vazio/incompleto: completa os metadados básicos a partir do PEP/Cliente
// vinculado (nunca inventa valores; só copia do cadastro existente) e registra o que foi preenchido.
export function normalizarChamados() {
  const db = getDb();
  let n = 0;
  db.transaction(() => {
    db.prepare('SELECT * FROM chamados').all().forEach(ch => {
      const f = safe(ch.form_data);
      const antes = JSON.stringify(f);
      const preench = [];
      const set = (k, v) => { if (vazio(f[k]) && !vazio(v)) { f[k] = v; preench.push(k); } };
      const codigo = codigoDe(f, safe(ch.conclusao));
      const pep = codigo ? (db.prepare('SELECT * FROM projetos_peps WHERE codigo=?').get(codigo) || db.prepare('SELECT * FROM projetos_peps WHERE codigo=?').get(resolverPepWip(codigo) || '')) : null;
      if (pep) {
        set('cliente', pep.cliente); set('socio', pep.socio); set('gerente', pep.gerente);
        set('numeroProjeto', String(pep.codigo).split(/-[BI]\./)[0]);
        if (/-[BI]\./.test(pep.codigo) && vazio(f.numeroPep) && vazio(f.codigoPep) && vazio(f.elementoCustoPep)) set(ch.servico_id === 6 ? 'numeroPep' : 'codigoPep', pep.codigo);
        set('los', pep.los); set('escritorio', pep.escritorio);
      }
      const antesCli = JSON.stringify(f);
      completarComCliente(f);
      if (JSON.stringify(f) !== antesCli) Object.keys(f).forEach(k => { if (!(k in JSON.parse(antesCli))) preench.push(k); });
      if (JSON.stringify(f) !== antes) {
        db.prepare('UPDATE chamados SET form_data=? WHERE protocolo=?').run(JSON.stringify(f), ch.protocolo);
        db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao) VALUES (?,?,?,?)').run(ch.protocolo, nowBR(), 'normalizacao', 'Metadados completados a partir do PEP/Cliente vinculado: ' + [...new Set(preench)].map(k => ROTULOS[k] || k).join(', '));
        n++;
      }
      if (!ch.solicitante_nome) {
        const g = f.gerente || f.gerenteResponsavel || f.socio;
        const l = g ? db.prepare('SELECT nome, email FROM colaboradores_lideranca WHERE nome=?').get(g) : null;
        if (l) db.prepare('UPDATE chamados SET solicitante_nome=?, solicitante_email=COALESCE(solicitante_email, ?) WHERE protocolo=?').run(l.nome, l.email, ch.protocolo);
      }
    });
  })();
  return n;
}

// ---------------- Metadados da Lista de Chamados / cabeçalho do protocolo ----------------
// Nome curto do serviço na Lista ("08 · Baixa de Despesas (Write Off)") e trilha produto > processo > módulo > caminho.
const TITULO_LISTA = { 2: 'Abertura de Projeto Cobrável', 3: 'Abertura de PEP Apoio', 4: 'Abertura de PEP Espelho', 6: 'Emissão de Honorários (NF)',
  8: 'Baixa de Despesas (Write Off)', 9: 'Cancelamento de Nota Fiscal', 10: 'Carta de Correção - NF', 13: 'Atualização Cadastral de Entidades', 14: 'PwC no Cliente' };
export const STATUS_ABERTOS = ['Aberto', 'Em Andamento'];
// Datas gravadas em ISO (abertura/vencimento) ou pt-BR "dd/mm/aaaa, hh:mm:ss" (conclusão).
export function parseData(v) {
  if (!v) return null;
  const m = String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})[,\s]+(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0));
  const d = new Date(v);
  return isNaN(d) ? null : d;
}
export function slaDe(ch, agora = new Date()) {
  const venc = parseData(ch.vencimento_em);
  if (ch.status === 'Cancelado' && !ch.concluido_em) return { codigo: 'cancelado', rotulo: '—' };
  if (!venc) return { codigo: 'na', rotulo: '—' };
  const fim = parseData(ch.concluido_em);
  if (fim) return fim.getTime() <= venc.getTime() ? { codigo: 'no', rotulo: 'Concluído no SLA' } : { codigo: 'fora', rotulo: 'Concluído fora do SLA' };
  return agora.getTime() <= venc.getTime() ? { codigo: 'dentro', rotulo: 'Dentro do SLA' } : { codigo: 'vencido', rotulo: 'Fora do SLA' };
}
export function metaChamado(ch) {
  const s = getService(ch.servico_id) || {};
  const numero = String(ch.servico_id || '').padStart(2, '0');
  const titulo = TITULO_LISTA[ch.servico_id] || String(s.nome || ch.servico_nome || '').replace(/^\d+\.\s*/, '');
  const trilha = [ch.produto || s.produto, ch.processo || s.processo, ch.modulo || s.modulo, ch.caminho || s.caminhoNome].filter(Boolean).join(' > ');
  return { numero, titulo, servicoRotulo: `${numero} · ${titulo}`, trilha, sla: slaDe(ch), aberto: STATUS_ABERTOS.includes(ch.status) };
}
// Pricing vinculado ESTRITAMENTE ao protocolo (coluna protocolo ou "Chamado BS Finanças" da Pricing).
export function pricingDoProtocolo(protocolo) {
  const rows = getDb().prepare('SELECT * FROM pricing ORDER BY id DESC').all();
  const r = rows.find(x => String(x.protocolo || '') === String(protocolo)) || rows.find(x => String(safe(x.data).chamadoBsFinancas || '') === String(protocolo));
  if (!r) return null;
  const d = safe(r.data);
  return { id: r.id, status: r.status, cliente: d.clientePwcBrasil || '', projeto: d.nomeProjeto || d.codigoProjetoPrincipal || '', valorProposta: Number(d.valorProposta) || 0,
    margem: d.margemEngajamentoPct != null ? Number(d.margemEngajamentoPct) : null, opportunityId: d.opportunityId || '', socio: d.socioProjeto || '', gerente: d.gerenteProjeto || '',
    criado_em: r.criado_em, atualizado_em: r.atualizado_em };
}

// "Atualizar": importa respostas novas do Gmail das threads ligadas ao protocolo.
export async function sincronizarGmailChamado(protocolo) {
  const { lerThread, emailConectado, isConnected } = await import('./gmail.js');
  if (!isConnected()) return { modo: 'offline', novos: 0 };
  const db = getDb();
  const ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(String(protocolo));
  if (!ch) throw new Error('Chamado não encontrado');
  const threads = [...new Set([ch.gmail_thread_id].concat(db.prepare('SELECT DISTINCT gmail_thread_id t FROM emails WHERE protocolo=? AND gmail_thread_id IS NOT NULL').all(String(protocolo)).map(r => r.t)).filter(Boolean))];
  const meu = String(emailConectado() || getConfig().operador.email).toLowerCase();
  let novos = 0;
  for (const t of threads) {
    const msgs = await lerThread(t);
    for (const m of msgs || []) {
      if (db.prepare('SELECT 1 FROM emails WHERE gmail_message_id=?').get(m.id)) continue;
      const dir = meu && String(m.de).toLowerCase().includes(meu) ? 'enviado' : 'recebido';
      db.prepare('INSERT INTO emails (protocolo,direcao,de,para,cc,assunto,corpo,gmail_message_id,gmail_thread_id,anexos,ts) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(String(protocolo), dir, m.de, m.para, m.cc, m.assunto, m.corpo, m.id, m.threadId, '[]', m.data || nowBR());
      if (dir === 'recebido') db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao) VALUES (?,?,?,?)').run(String(protocolo), nowBR(), 'email_recebido', `Resposta recebida no Gmail de ${m.de}: ${m.assunto}`);
      novos++;
    }
  }
  return { modo: 'gmail', novos, threads: threads.length };
}
