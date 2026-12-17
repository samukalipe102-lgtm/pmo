// Resolução de pendências do Checklist de compliance via Microsoft Teams.
// O analista notifica o Gerente e o Sócio do PEP com os dados exatos da trava; o card no chat traz
// respostas rápidas (ex.: Aditivo/Aceite de Overrun, Ajustar ao saldo, Cancelar). A resposta escolhida
// é aplicada no chamado (formulário, aditivo 05, cancelamento ou aprovação) e destrava o checklist.
import { getDb } from './db.js';
import * as Teams from './teams.js';
import * as GOV from './governanca.js';
import { carregarPeps } from './sap.js';
import { resolverPepWip } from './lancamentos.js';
import { concluirChamado, persistAnexo } from './conclude.js';
import { enviarEmailConclusao, resumoChamado } from './chamado-emails.js';
import * as docs from './pdf/docs.js';

const nowBR = () => new Date().toLocaleString('pt-BR');
const safe = (s, d = {}) => { try { return JSON.parse(s || '') ?? d; } catch { return d; } };
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const brl = (v) => 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const ABERTOS = ['Aberto', 'Em Andamento'];

let deps = { criarChamado: null, dataDir: null };
export function initComplianceTeams(d) {
  deps = { ...deps, ...d };
  getDb().exec(`CREATE TABLE IF NOT EXISTS compliance_teams (
    id INTEGER PRIMARY KEY AUTOINCREMENT, protocolo TEXT NOT NULL, itens_json TEXT, dados_json TEXT, opcoes_json TEXT,
    gerente TEXT, socio TEXT, chat_id INTEGER, chat_socio_id INTEGER, msg_ids_json TEXT, status TEXT NOT NULL,
    opcao TEXT, respondido_por TEXT, resposta TEXT, resultado_json TEXT, notificado_em TEXT, respondido_em TEXT)`);
}

const rotuloCancelar = (sid) => sid === 6 ? 'Cancelar solicitação de NF' : sid === 7 ? 'Cancelar solicitação de ND' : sid === 8 ? 'Cancelar solicitação de Write-Off' : 'Cancelar solicitação';
function opcoesPara(ch, ids) {
  const c = { id: 'cancelar', rotulo: rotuloCancelar(ch.servico_id) };
  if (ids.includes('saldo')) return [{ id: 'aditivo', rotulo: 'Formalizar Aditivo (05) / Aceite de Overrun' }, { id: 'ajustar', rotulo: 'Ajustar valor para o Saldo Disponível' }, c];
  if (ids.includes('saldoDespesas')) return [{ id: 'ajustar', rotulo: 'Ajustar valor para o Saldo Disponível' }, c];
  if (ids.includes('aprovacaoWo')) return [{ id: 'aprovarWo', rotulo: 'Aprovar Write-Off' }, c];
  return [{ id: 'ciente', rotulo: 'Ciente — vou providenciar a pendência' }, c];
}

// Dados da trava de saldo (06: honorários do PEP; 07: despesas a faturar).
function dadosSaldo(ch, f) {
  const cod = f.numeroPep || f.codigoPep || f.numeroProjeto;
  const alvo = resolverPepWip(cod) || cod;
  const x = carregarPeps().find(p => p.codigo === alvo);
  if (ch.servico_id === 7) {
    return { pep: alvo, valor: r2(f.valorDespesa), contrato: x ? x.orcamento : 0, saldo: null, excedente: null };
  }
  const valor = r2(f.valorBruto);
  const saldo = x ? r2(x.orcamento - x.faturado) : 0;
  return { pep: alvo, valor, contrato: x ? x.orcamento : 0, faturado: x ? x.faturado : 0, saldo, excedente: r2(Math.max(0, valor - saldo)) };
}

function pessoasDoChamado(ch, f, pep) {
  const db = getDb();
  const row = pep ? db.prepare('SELECT gerente, socio FROM projetos_peps WHERE codigo=?').get(pep) : null;
  const base = new Set(db.prepare('SELECT nome FROM colaboradores_lideranca').all().map(r => r.nome));
  const gerente = [row && row.gerente, f.gerente, f.gerenteResponsavel].find(n => n && base.has(n)) || null;
  const socio = [row && row.socio, f.socio, f.socioPrincipal].find(n => n && base.has(n) && n !== gerente) || null;
  return { gerente, socio };
}

const outRec = (r) => r && ({ id: r.id, protocolo: r.protocolo, itens: safe(r.itens_json, []), dados: safe(r.dados_json, {}), opcoes: safe(r.opcoes_json, []),
  gerente: r.gerente, socio: r.socio, chatId: r.chat_id, chatSocioId: r.chat_socio_id, status: r.status, opcao: r.opcao, respondidoPor: r.respondido_por,
  resposta: r.resposta, resultado: safe(r.resultado_json, {}), notificadoEm: r.notificado_em, respondidoEm: r.respondido_em });
export function registros(protocolo) {
  return getDb().prepare('SELECT * FROM compliance_teams WHERE protocolo=? ORDER BY id DESC').all(String(protocolo)).map(outRec);
}

export function notificar(protocolo, { item } = {}) {
  const db = getDb();
  const ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(String(protocolo));
  if (!ch) throw erro('Chamado não encontrado', 404);
  if (!ABERTOS.includes(ch.status)) throw erro('O chamado já está ' + String(ch.status).toLowerCase() + '.');
  const f = safe(ch.form_data);
  const cmp = GOV.complianceChamado(ch);
  let pend = cmp.checklist.filter(i => !i.ok);
  if (item) pend = pend.filter(i => i.id === item);
  if (!pend.length) throw erro(item ? 'Este item do checklist já está atendido.' : 'O checklist de compliance não tem pendências.');
  const ids = pend.map(i => i.id);
  const dados = ['saldo'].some(k => ids.includes(k)) ? dadosSaldo(ch, f) : { pep: resolverPepWip(f.numeroPep || f.codigoPep || f.numeroProjeto) || f.numeroPep || f.codigoPep || '' };
  const { gerente, socio } = pessoasDoChamado(ch, f, dados.pep);
  if (!gerente && !socio) throw erro('Gerente/Sócio do PEP não está na base oficial de contatos.');
  const rs = resumoChamado(ch);
  const opcoes = opcoesPara(ch, ids);
  // Notificação anterior ainda aberta é substituída pela nova.
  db.prepare("UPDATE compliance_teams SET status='Substituída' WHERE protocolo=? AND status='Aguardando resposta'").run(ch.protocolo);
  const info = db.prepare(`INSERT INTO compliance_teams (protocolo,itens_json,dados_json,opcoes_json,gerente,socio,status,notificado_em) VALUES (?,?,?,?,?,?,?,?)`)
    .run(ch.protocolo, JSON.stringify(pend.map(i => ({ id: i.id, texto: i.texto, detalhe: i.detalhe }))), JSON.stringify(dados), JSON.stringify(opcoes), gerente, socio, 'Aguardando resposta', nowBR());
  const id = info.lastInsertRowid;
  const saldoTxt = ids.includes('saldo')
    ? ` O valor solicitado na NF (${brl(dados.valor)}) excede o Saldo a Faturar do PEP ${dados.pep} (${brl(dados.saldo)}; contrato de ${brl(dados.contrato)}) em ${brl(dados.excedente)} de overrun.`
    : '';
  const lista = pend.map(i => `• ${i.texto}: ${i.detalhe}`).join('\n');
  const msgs = [];
  const enviar = (nome, outro) => {
    const chat = Teams.abrirChatCom(nome);
    const card = { tipo: 'compliance', evento: 'pendencia', ctId: id, protocolo: ch.protocolo, servico: ch.servico_nome, cliente: rs.cliente.rotulo, pep: dados.pep,
      contrato: dados.contrato, saldo: dados.saldo, valor: dados.valor, excedente: dados.excedente, pendencias: pend.map(i => i.texto + ': ' + i.detalhe),
      opcoes, responsavel: nome, status: 'Aguardando resposta', publicadoEm: nowBR() };
    const texto = `Olá ${nome.split(' ')[0]}${outro ? ' (com cópia para ' + outro + ')' : ''}, o chamado #${ch.protocolo} (${ch.servico_nome} — ${rs.cliente.nome || 'cliente'}) está bloqueado no checklist de compliance.${saldoTxt}\nPendências:\n${lista}\nPode escolher abaixo como devo seguir?`;
    const m = Teams.enviarCard(chat.id, { texto, card, prioridade: 'Urgente' });
    msgs.push(m.id);
    return chat.id;
  };
  const chatG = gerente ? enviar(gerente, socio) : null;
  const chatS = socio ? enviar(socio, gerente) : null;
  db.prepare('UPDATE compliance_teams SET chat_id=?, chat_socio_id=?, msg_ids_json=? WHERE id=?').run(chatG || chatS, chatG ? chatS : null, JSON.stringify(msgs), id);
  db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao) VALUES (?,?,?,?)').run(ch.protocolo, nowBR(), 'teams_notificacao',
    `Pendência do checklist notificada no Teams para ${[gerente, socio].filter(Boolean).join(' e ')}: ${pend.map(i => i.texto).join('; ')}`);
  db.prepare("UPDATE chamados SET status='Em Andamento' WHERE protocolo=? AND status='Aberto'").run(ch.protocolo);
  return outRec(db.prepare('SELECT * FROM compliance_teams WHERE id=?').get(id));
}

function atualizarCards(rec, patch) {
  const db = getDb();
  safe(rec.msg_ids_json, []).forEach(mid => {
    const m = db.prepare('SELECT card_json FROM teams_messages WHERE id=?').get(mid);
    if (m) db.prepare('UPDATE teams_messages SET card_json=? WHERE id=?').run(JSON.stringify({ ...safe(m.card_json), ...patch }), mid);
  });
}
async function anexarPdf(protocolo, filename, content, origem) {
  const a = await persistAnexo(protocolo, { filename, mime: 'application/pdf', content });
  getDb().prepare("UPDATE anexos SET origem=? WHERE protocolo=? AND caminho_rel=?").run(origem, protocolo, a.caminho_rel);
  return a;
}

// Resposta rápida do Gerente/Sócio no card do Teams.
export async function responder(id, { opcao, motivo, por } = {}) {
  const db = getDb();
  const rec = db.prepare('SELECT * FROM compliance_teams WHERE id=?').get(Number(id));
  if (!rec) throw erro('Notificação não encontrada', 404);
  if (rec.status !== 'Aguardando resposta') throw erro('Esta pendência já foi respondida (' + rec.status + ').');
  const opcoes = safe(rec.opcoes_json, []);
  const op = opcoes.find(o => o.id === opcao);
  if (!op) throw erro('Opção inválida para esta pendência.');
  const quem = [rec.gerente, rec.socio].includes(por) ? por : (rec.gerente || rec.socio);
  const ch = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(rec.protocolo);
  if (!ch || !ABERTOS.includes(ch.status)) throw erro('O chamado #' + rec.protocolo + ' não está mais aberto.');
  const f = safe(ch.form_data);
  const dados = safe(rec.dados_json, {});
  const obs = String(motivo || '').trim().slice(0, 1000);
  const resultado = {};
  let resposta = '';
  const tl = (desc) => db.prepare('INSERT INTO timeline (protocolo,ts,tipo,descricao) VALUES (?,?,?,?)').run(ch.protocolo, nowBR(), 'teams_resposta', desc);

  if (opcao === 'ajustar') {
    const campo = ch.servico_id === 7 ? 'valorDespesa' : 'valorBruto';
    const atual = dadosSaldo(ch, f);
    let novo = atual.saldo;
    if (ch.servico_id === 7) {
      const { carregarDespesasFaturar } = await import('./sap.js');
      const linha = carregarDespesasFaturar().find(d => d.codigo === (f.codigoPep || f.numeroPep)) || carregarDespesasFaturar().find(d => d.codigo === atual.pep);
      novo = linha ? linha.totalAFaturar : 0;
    }
    if (!(novo > 0)) throw erro('Não há saldo disponível no PEP para ajustar o valor. Escolha o Aditivo ou o cancelamento.');
    const antes = r2(f[campo]);
    f[campo] = r2(novo);
    // O Gerente/Sócio confirma no Teams o valor do evento faturado (item "Parcela / evento" do checklist).
    if (ch.servico_id === 6) f.confirmacaoParcela = `Evento de faturamento — ${brl(novo)} (valor confirmado no Teams por ${quem})`;
    f.ajusteTeams = `Valor reduzido de ${brl(antes)} para ${brl(novo)} (saldo disponível) — aprovado por ${quem} no Teams em ${nowBR()}${obs ? '. Justificativa: ' + obs : ''}`;
    const desc = String(ch.descricao || '') + `<p><b>Ajuste aprovado no Teams (${nowBR()}):</b> ${quem} aprovou reduzir o valor de ${brl(antes)} para o Saldo a Faturar disponível de ${brl(novo)} (PEP ${atual.pep}).${obs ? ' Justificativa: ' + obs.replace(/</g, '&lt;') : ''}</p>`;
    db.prepare('UPDATE chamados SET form_data=?, descricao=? WHERE protocolo=?').run(JSON.stringify(f), desc, ch.protocolo);
    Object.assign(resultado, { valorAnterior: antes, valorAjustado: r2(novo) });
    resposta = `De acordo. Pode ajustar o valor do chamado #${ch.protocolo} de ${brl(antes)} para o saldo disponível de ${brl(novo)} e seguir com a emissão.${obs ? ' ' + obs : ''}`;
    tl(`Resposta do Teams (${quem}): ${op.rotulo} — valor ajustado de ${brl(antes)} para ${brl(novo)}.`);
  } else if (opcao === 'aditivo') {
    if (!deps.criarChamado) throw erro('Abertura de chamado indisponível.', 500);
    const atual = dadosSaldo(ch, f);
    const exc = atual.excedente;
    if (!(exc > 0)) throw erro('O valor solicitado já cabe no saldo do contrato; não há overrun a formalizar.');
    const row = db.prepare('SELECT * FROM projetos_peps WHERE codigo=?').get(atual.pep) || {};
    const hoje = new Date().toISOString().slice(0, 10);
    const just = `Overrun de ${brl(exc)} aprovado por ${quem} no Teams para o faturamento do chamado #${ch.protocolo} (valor solicitado ${brl(atual.valor)}; saldo do contrato ${brl(atual.saldo)}).${obs ? ' ' + obs : ''}`;
    const nov = await deps.criarChamado({ servicoId: 5, natureza: 'Solicitação', severidade: ch.severidade || 'Média', titulo: 'Aditivo Contratual / Overrun — ' + atual.pep,
      descricao: `<p>Aditivo gerado a partir da resposta de ${quem} no Teams para destravar o chamado #${ch.protocolo}.</p>`,
      solicitanteNome: quem, solicitanteEmail: (db.prepare('SELECT email FROM colaboradores_lideranca WHERE nome=?').get(quem) || {}).email,
      formData: { gerente: row.gerente || f.gerente, socioAtual: row.socio || f.socio, cliente: row.cliente || f.cliente, bp: row.bp || f.numeroCliente, numeroProjeto: String(atual.pep).split(/-[BI]\./)[0], pep: atual.pep,
        subtipo: 'Aditivo Contratual / Overrun', formalizacaoOverrun: 'Aceite Formal Cliente', valorAditivo: exc, parcelasAditivo: 1, emissaoParcelaAditivo: hoje, justificativaAditivo: just, chamadoOrigem: ch.protocolo } });
    const p05 = nov.protocolo;
    const pdf = await docs.docAprovacao({ cliente: row.cliente || f.cliente, pep: atual.pep, valorBrutoNf: exc, socio: rec.socio || quem, protocolo: p05 },
      { tipo: 'Aceite de Overrun / Aditivo Contratual', aprovador: quem, cargo: quem === rec.socio ? 'Sócio Responsável' : 'Gerente Responsável' });
    await anexarPdf(p05, `Aceite_Overrun_${p05}.pdf`, pdf, 'overrun');
    try {
      await concluirChamado(p05, { parecer: 'Aditivo / aceite de overrun aprovado no Teams por ' + quem + '.' });
      Teams.publicarChamado(p05, 'concluido');
      try { await enviarEmailConclusao(p05, { parecer: just, dataDir: deps.dataDir }); } catch (e) { console.error('[aditivo teams] e-mail', e.message); }
    } catch (e) { throw erro('O Aditivo #' + p05 + ' foi aberto, mas não pôde ser concluído: ' + e.message); }
    const depois = dadosSaldo(ch, safe(db.prepare('SELECT form_data FROM chamados WHERE protocolo=?').get(ch.protocolo).form_data));
    const fAtual = safe(db.prepare('SELECT form_data FROM chamados WHERE protocolo=?').get(ch.protocolo).form_data);
    fAtual.aditivoVinculado = p05;
    if (!fAtual.confirmacaoParcela) fAtual.confirmacaoParcela = `Evento de faturamento — ${brl(atual.valor)} (valor confirmado no Teams por ${quem}, com Aditivo #${p05})`;
    db.prepare('UPDATE chamados SET form_data=?, descricao=? WHERE protocolo=?').run(JSON.stringify(fAtual),
      String(ch.descricao || '') + `<p><b>Aditivo aprovado no Teams (${nowBR()}):</b> ${quem} formalizou o aceite de overrun de ${brl(exc)} no Aditivo #${p05}; o contrato do PEP ${atual.pep} passou a ${brl(depois.contrato)}.</p>`, ch.protocolo);
    Object.assign(resultado, { aditivo: p05, valorAditivado: exc, novoContrato: depois.contrato, novoSaldo: depois.saldo });
    resposta = `Aprovado. Formalizei o aceite de overrun de ${brl(exc)}: o Aditivo #${p05} já foi concluído e o contrato do PEP ${atual.pep} passou a ${brl(depois.contrato)}. Pode seguir com a NF do chamado #${ch.protocolo}.`;
    tl(`Resposta do Teams (${quem}): ${op.rotulo} — Aditivo #${p05} concluído (+${brl(exc)}); novo saldo a faturar ${brl(depois.saldo)}.`);
  } else if (opcao === 'cancelar') {
    const mot = obs || `Solicitação cancelada por ${quem} no Teams.`;
    db.prepare("UPDATE chamados SET status='Cancelado', conclusao=? WHERE protocolo=?").run(JSON.stringify({ cancelamento: mot, canceladoEm: nowBR(), canceladoPor: quem, origem: 'Teams' }), ch.protocolo);
    resposta = `Pode cancelar o chamado #${ch.protocolo}. Motivo: ${mot}`;
    tl(`Chamado cancelado pela resposta do Teams (${quem}): ${mot}`);
    resultado.cancelado = true;
  } else if (opcao === 'aprovarWo') {
    const pdf = await docs.docAprovacao({ cliente: f.cliente, pep: f.codigoPep || f.numeroPep, valorBrutoNf: Number(f.valorBaixar) || 0, socio: rec.socio || quem, protocolo: ch.protocolo },
      { tipo: 'Baixa de Despesas / Write-Off', aprovador: quem, cargo: quem === rec.socio ? 'Sócio Responsável' : 'Gerente Responsável' });
    const a = await anexarPdf(ch.protocolo, `Aprovacao_WriteOff_Teams_${ch.protocolo}.pdf`, pdf, 'aprovacao');
    resultado.anexo = a.filename;
    resposta = `Aprovo o Write-Off do chamado #${ch.protocolo}. Segue o registro formal da aprovação.${obs ? ' ' + obs : ''}`;
    tl(`Resposta do Teams (${quem}): ${op.rotulo} — aprovação formal anexada (${a.filename}).`);
  } else {
    resposta = `Ciente das pendências do chamado #${ch.protocolo}. Vou providenciar e retorno por aqui.${obs ? ' ' + obs : ''}`;
    tl(`Resposta do Teams (${quem}): ${op.rotulo}.`);
  }

  const chatResp = quem === rec.socio && rec.chat_socio_id ? rec.chat_socio_id : (quem === rec.gerente ? rec.chat_id : (rec.chat_socio_id || rec.chat_id));
  Teams.mensagemDoContato(chatResp, quem, resposta);
  const outro = quem === rec.gerente ? rec.socio : rec.gerente;
  const chatOutro = chatResp === rec.chat_id ? rec.chat_socio_id : rec.chat_id;
  if (outro && chatOutro) Teams.mensagemDoContato(chatOutro, outro, `Ciente: ${quem} escolheu "${op.rotulo}" para o chamado #${ch.protocolo}.`);
  db.prepare("UPDATE compliance_teams SET status='Resolvido', opcao=?, respondido_por=?, resposta=?, resultado_json=?, respondido_em=? WHERE id=?")
    .run(opcao, quem, resposta, JSON.stringify(resultado), nowBR(), rec.id);
  atualizarCards(rec, { status: 'Resolvido', opcaoEscolhida: op.rotulo, respondidoPor: quem, resposta, respondidoEm: nowBR() });
  if (opcao !== 'cancelar') Teams.publicarChamado(ch.protocolo, 'tramitado', { tramite: `${quem}: ${op.rotulo}` });
  const chDepois = db.prepare('SELECT * FROM chamados WHERE protocolo=?').get(ch.protocolo);
  const cmp = ABERTOS.includes(chDepois.status) ? GOV.complianceChamado(chDepois) : null;
  return { ...outRec(db.prepare('SELECT * FROM compliance_teams WHERE id=?').get(rec.id)), statusChamado: chDepois.status, checklistOk: cmp ? cmp.checklistOk : null, bloqueios: cmp ? cmp.bloqueios : [] };
}
