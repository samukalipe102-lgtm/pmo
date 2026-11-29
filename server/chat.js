// Chat corporativo estilo Teams: operador (Samuel) <-> 20 Gerentes / 20 Sócios (IA humanizada).
// REGRA DE ESCOPO: Gerentes/Sócios NUNCA abrem chamado formal pelo Teams — isso é só pelo Gmail.
// O Teams é alinhamento rápido; qualquer decisão/ajuste é FORMALIZADO por e-mail real (Gmail) + PDF.
import { getConfig } from './config.js';
import { getDb } from './db.js';
import { PROCESSOS, CAMPOS_OBRIGATORIOS, normalizarProcesso } from './processos.js';
import { gerarTextoGemini, geminiConfigurado } from './gemini.js';
const nowBR = () => new Date().toLocaleString('pt-BR');

// ---- Contexto ATIVO da conversa (1 por parceiro): fixa cliente/PEP/processo enquanto o operador
// não citar outro cliente/PEP. Evita "pular" para outro chamado em respostas curtas ("ok", "preciso dos dados").
function carregarContexto(parceiro) {
  try { return getDb().prepare('SELECT cliente, pep, processo FROM chat_contexto WHERE parceiro=?').get(parceiro) || null; }
  catch (_) { return null; }
}
function salvarContexto(parceiro, { cliente, pep, processo }) {
  if (!parceiro) return;
  try {
    getDb().prepare(`INSERT INTO chat_contexto (parceiro,cliente,pep,processo,atualizado_em) VALUES (?,?,?,?,?)
      ON CONFLICT(parceiro) DO UPDATE SET
        cliente=COALESCE(excluded.cliente, chat_contexto.cliente),
        pep=COALESCE(excluded.pep, chat_contexto.pep),
        processo=COALESCE(excluded.processo, chat_contexto.processo),
        atualizado_em=excluded.atualizado_em`)
      .run(parceiro, cliente || null, pep || null, processo || null, nowBR());
  } catch (_) { /* ignore */ }
}

// Gera dados COERENTES e COMPLETOS de Write Off (08) a partir do PEP/demanda do interlocutor.
// Determinístico pelo código do PEP (mesma conversa => mesmos números), nunca inventa cliente.
function dadosWriteOff(src) {
  const base = src || {};
  const seedStr = String(base.pep || base.cliente || 'wo');
  let h = 0; for (let i = 0; i < seedStr.length; i++) { h = (h << 5) - h + seedStr.charCodeAt(i); h |= 0; }
  h = Math.abs(h);
  const categorias = ['Senior Associate', 'Manager', 'Associate', 'Senior Manager'];
  const categoria = categorias[h % categorias.length];
  const horas = 8 + (h % 33); // 8 a 40h
  const taxaHora = [320, 410, 180, 520][h % 4];
  const valor = Math.round(horas * taxaHora * 100) / 100;
  const tipoBaixa = (h % 3 === 0) ? 'Despesas não reembolsáveis' : 'Horas não faturáveis';
  const cc = base.centroCusto || ['CC2357', 'CC6861', 'CC4102', 'CC1090', 'CC2876', 'CC5543'][h % 6];
  // Período: mês corrente (01 ao último dia).
  const hoje = new Date();
  const ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const fim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
  const periodo = `${ini.toLocaleDateString('pt-BR')} a ${fim.toLocaleDateString('pt-BR')}`;
  const ehHoras = tipoBaixa === 'Horas não faturáveis';
  return {
    tipoBaixa,
    periodoRef: periodo,
    horasWo: ehHoras ? `${horas.toFixed(1)} horas — ${categoria}` : '—',
    valorWo: valor,
    centroCusto: cc,
    justificativaWo: ehHoras
      ? 'Absorção de horas excedentes de revisão técnica não previstas no escopo fechado com o cliente, autorizada pelo Sócio antes do encerramento do PEP.'
      : 'Despesas operacionais sem direito a reembolso pelo cliente (fora do escopo contratado), autorizada pelo Sócio antes do encerramento do PEP.',
    lancamentosWo: ehHoras
      ? [[`Horas ${categoria}`, periodo, `${horas.toFixed(1)}h`, 'R$ ' + (valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })]]
      : [['Despesas diversas', periodo, '—', 'R$ ' + (valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })]]
  };
}

// Contexto geral do banco (chamados + pricing + PEPs), usado no fallback offline.
function contextoBanco() {
  const db = getDb();
  const chamados = db.prepare("SELECT protocolo, servico_nome, status, form_data FROM chamados ORDER BY protocolo DESC LIMIT 20").all()
    .map(c => { let f = {}; try { f = JSON.parse(c.form_data || '{}'); } catch (_) {} return { protocolo: c.protocolo, servico: c.servico_nome, status: c.status, cliente: f.cliente || '', valor: f.valorBruto || f.valorBrutoNf || '', pep: f.numeroPep || f.codigoPep || '', socio: f.socio || f.socioPrincipal || '', gerente: f.gerente || f.gerentePrincipal || '' }; });
  const pricing = db.prepare("SELECT protocolo, status, data FROM pricing ORDER BY id DESC LIMIT 20").all()
    .map(p => { let d = {}; try { d = JSON.parse(p.data || '{}'); } catch (_) {} return { protocolo: p.protocolo, status: p.status, cliente: d.clientePwcBrasil || '', honorarioBruto: Number(d.honorarioBruto) || 0, valorProposta: Number(d.valorProposta) || 0, totalHoras: Number(d.totalHoras) || 0, taxaMedia: Number(d.taxaMedia) || 0, socio: d.socioProjeto || '', gerente: d.gerenteProjeto || '' }; });
  const peps = db.prepare("SELECT codigo, cliente, empresa, escritorio, situacao, socio, gerente FROM projetos_peps WHERE situacao!='Encerrado' ORDER BY id DESC LIMIT 20").all();
  const clientes = db.prepare("SELECT nome FROM clientes ORDER BY nome").all().map(r => r.nome);
  return { chamados, pricing, peps, clientes };
}

// CONTEXTO OPERACIONAL VIVO filtrado pelo interlocutor (perfil + tudo vinculado a ele).
function contextoOperacional(parceiro, papel, activeCtx) {
  const db = getDb();
  const tabela = papel === 'Sócio' ? 'socios' : 'gerentes';
  const perfilRow = db.prepare(`SELECT nome,email,escritorio FROM ${tabela} WHERE nome=?`).get(parceiro) || { nome: parceiro };
  const perfil = { nome: perfilRow.nome, cargo: papel, email: perfilRow.email || null, escritorio: perfilRow.escritorio || 'PWCSC São Paulo', los: papel === 'Sócio' ? 'TAX' : 'TAX', subLos: 'TAX TAXES' };

  const geral = contextoBanco();
  const vinc = (c) => (c.socio === parceiro || c.gerente === parceiro);
  // Chamados vinculados ao interlocutor (se nenhum, usa os mais recentes para dar contexto).
  let chamados = geral.chamados.filter(vinc);
  if (!chamados.length) chamados = geral.chamados.slice(0, 8);
  const protos = new Set(chamados.map(c => c.protocolo));
  const clientes = new Set(chamados.map(c => c.cliente).filter(Boolean));

  const pricing = geral.pricing.filter(p => protos.has(p.protocolo) || clientes.has(p.cliente) || p.socio === parceiro || p.gerente === parceiro).map(p => ({
    protocolo: p.protocolo, status: p.status, cliente: p.cliente,
    valorOPP: p.valorProposta, honorarioBruto: p.honorarioBruto, totalHoras: p.totalHoras, taxaMedia: p.taxaMedia,
    diferenca: p.honorarioBruto - p.valorProposta
  }));
  const peps = geral.peps.filter(pp => pp.socio === parceiro || pp.gerente === parceiro || clientes.has(pp.cliente));
  // Notas fiscais vinculadas (dos chamados do interlocutor).
  const nfs = db.prepare("SELECT protocolo, servico_id, conclusao, form_data FROM chamados WHERE conclusao IS NOT NULL ORDER BY protocolo DESC LIMIT 40").all()
    .map(r => { let c = {}, f = {}; try { c = JSON.parse(r.conclusao || '{}'); } catch (_) {} try { f = JSON.parse(r.form_data || '{}'); } catch (_) {} return { protocolo: r.protocolo, numeroNfse: c.numeroNfse || null, canceladaNf: c.canceladaNf || null, cliente: f.cliente || '' }; })
    .filter(n => (n.numeroNfse || n.canceladaNf) && (protos.has(n.protocolo) || clientes.has(n.cliente)));

  // DEMANDA RECEBIDA: prioriza o cliente EM PAUTA na conversa; só então a mais recente do interlocutor.
  const demanda = (activeCtx && activeCtx.cliente && demandaDoCliente(activeCtx.cliente)) || demandaRecenteDoInterlocutor(parceiro);

  return { perfil, demanda, activeCtx: activeCtx || null, chamados, pricing, peps, nfs };
}

function acharProtocolo(texto, chamados) {
  const m = String(texto).match(/\b(25\d{5})\b/);
  if (m) return chamados.find(c => c.protocolo === m[1]) || { protocolo: m[1] };
  return null;
}

// E-mail corporativo derivado de um NOME (usado para o interlocutor da janela ativa).
function emailCorp(nome) { return nome ? String(nome).toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.') + '@corp.com.br' : 'contato@corp.com.br'; }

// Contato do CLIENTE seguro: nunca retorna o nome de um Sócio/Gerente cadastrado como "contato".
// Se o contato da demanda coincidir com uma pessoa da PwC, usa um rótulo genérico do cliente.
function contatoDoClienteSeguro(dem) {
  if (!dem) return { nome: 'o contato comercial', email: '', telefone: '', financeiro: '' };
  let nome = dem.contatoNome || '';
  try {
    const db = getDb();
    if (nome) {
      const ehPwc = db.prepare('SELECT 1 FROM socios WHERE nome=? UNION SELECT 1 FROM gerentes WHERE nome=?').get(nome, nome);
      if (ehPwc) nome = ''; // era um sócio/gerente — descarta
    }
  } catch (_) {}
  if (!nome) nome = 'o contato comercial do cliente';
  return { nome, email: dem.contatoEmail || '', telefone: dem.contatoTelefone || '', financeiro: dem.financeiroEmail || '' };
}

// Última mensagem enviada pelo Sócio/Gerente (de='parceiro') naquela janela de conversa.
function ultimaMensagemDoParceiro(historico) {
  if (!Array.isArray(historico)) return '';
  for (let i = historico.length - 1; i >= 0; i--) {
    const m = historico[i];
    if (m && m.de === 'parceiro' && m.texto) return String(m.texto);
  }
  return '';
}

// Extrai da última pergunta do parceiro o CLIENTE/PEP e o assunto, para responder a confirmações curtas.
function extrairAssunto(textoParceiro, activeCtx, dem) {
  const t = String(textoParceiro || '');
  // cliente/PEP citados na própria pergunta; senão, o contexto ativo; senão, a demanda.
  const pepM = t.match(/PC\.\d{3}\.\d{6,7}(-B\.\d{3})?/);
  const pep = (pepM && pepM[0]) || (activeCtx && activeCtx.pep) || (dem && dem.pep) || '';
  let cliente = (activeCtx && activeCtx.cliente) || (dem && dem.cliente) || '';
  // tenta capturar "pra <Cliente> S.A." / "da <Cliente> Ltda" na pergunta
  const cliM = t.match(/\b(?:pra|para|da|do|de|cliente)\s+([A-ZÀ-Ÿ][\wÀ-ÿ&.\- ]{2,}?(?:S\.A\.|Ltda\.?|S\/A))/);
  if (cliM) cliente = cliM[1].trim();
  const sobre = /escrit[óo]rio.*pep|pep.*faturamento|faturamento.*pep/i.test(t) ? 'com o escritório de faturamento do PEP'
    : /cnpj/i.test(t) ? 'com o CNPJ da filial do contrato'
      : /pricing/i.test(t) ? 'com o ajuste da Pricing'
        : '';
  const ref = [cliente, pep ? 'PEP ' + pep : ''].filter(Boolean).join(' — ');
  return { pergunta: !!t, refTxt: ref ? ('com ' + ref) : 'com o combinado', sobre, cliente, pep };
}

// Resolve o REGISTRO EXATO da conversa (3 níveis), sem nunca misturar clientes/projetos:
// 1) protocolo citado -> chamado existente; 2) cliente/PEP citado; 3) demanda mais recente do
// próprio interlocutor (sócio/gerente). Retorna { protocolo|null, cliente, pep, chamadoReal }.
function resolverRegistro({ mensagem, parceiro, ctx, activeCtx }) {
  const texto = String(mensagem);
  // Nível 1: protocolo citado E existente no banco.
  const mp = texto.match(/\b(25\d{5})\b/);
  if (mp) {
    const chReal = ctx.chamados.find(c => c.protocolo === mp[1]);
    if (chReal) return { protocolo: chReal.protocolo, cliente: chReal.cliente, pep: chReal.pep, chamadoReal: true, socio: chReal.socio, gerente: chReal.gerente };
  }
  // Nível 1b: código de PEP/Projeto citado.
  const mc = texto.match(/PC\.\d{3}\.\d{6,7}(-B\.\d{3})?/);
  if (mc) {
    const code = mc[0]; const base = code.split('-B.')[0];
    const pep = ctx.peps.find(p => p.codigo === code) || ctx.peps.find(p => p.codigo.startsWith(base));
    const chReal = ctx.chamados.find(c => c.pep === code || (c.pep && c.pep.startsWith(base)));
    if (pep || chReal) return { protocolo: chReal ? chReal.protocolo : null, cliente: (chReal && chReal.cliente) || (pep && pep.cliente) || '', pep: code, chamadoReal: !!chReal };
  }
  // Nível 2: nome de cliente citado na conversa.
  const cliCitado = ctx.clientes && ctx.clientes.find(nome => texto.toLowerCase().includes(String(nome).toLowerCase().split(' ')[0].toLowerCase()) && String(nome).split(' ')[0].length > 3);
  if (cliCitado) {
    const chReal = ctx.chamados.find(c => c.cliente === cliCitado);
    return { protocolo: chReal ? chReal.protocolo : null, cliente: cliCitado, pep: chReal ? chReal.pep : '', chamadoReal: !!chReal };
  }
  // Nível 2.5: CONTEXTO ATIVO da conversa — se o operador não citou nada novo acima, continua
  // tratando EXATAMENTE do mesmo cliente/PEP que já estava em pauta nesta janela de chat.
  if (activeCtx && activeCtx.cliente) {
    const chReal = (activeCtx.pep && ctx.chamados.find(c => c.pep === activeCtx.pep))
      || ctx.chamados.find(c => c.cliente === activeCtx.cliente);
    // Dados completos: prioriza a demanda do próprio cliente do contexto (não a mais recente do parceiro).
    const dem = demandaDoCliente(activeCtx.cliente) || demandaRecenteDoInterlocutor(parceiro);
    return {
      protocolo: chReal ? chReal.protocolo : null,
      cliente: activeCtx.cliente, pep: activeCtx.pep || (chReal && chReal.pep) || (dem && dem.pep) || '',
      chamadoReal: !!chReal, demanda: dem && dem.cliente === activeCtx.cliente ? dem : null
    };
  }
  // Nível 3: demanda mais recente do PRÓPRIO interlocutor na tabela demandas_recebidas
  // (FONTE DA VERDADE — tem cliente, BP, PEP, contatos e e-mails reais da demanda daquele sócio/gerente).
  const dem = demandaRecenteDoInterlocutor(parceiro);
  if (dem && dem.cliente) {
    // Se existir um chamado real já aberto para esse cliente, aproveita o protocolo.
    const chReal = ctx.chamados.find(c => c.cliente === dem.cliente && (c.socio === parceiro || c.gerente === parceiro));
    return {
      protocolo: chReal ? chReal.protocolo : null,
      cliente: dem.cliente, pep: dem.pep || (chReal && chReal.pep) || '',
      chamadoReal: !!chReal, demanda: dem
    };
  }
  // Fallback secundário: chamado mais recente vinculado ao interlocutor.
  const doInterlocutor = ctx.chamados.find(c => c.socio === parceiro || c.gerente === parceiro);
  if (doInterlocutor) return { protocolo: doInterlocutor.protocolo, cliente: doInterlocutor.cliente, pep: doInterlocutor.pep, chamadoReal: true };
  return { protocolo: null, cliente: '', pep: '', chamadoReal: false };
}

function mapDemanda(row) {
  if (!row) return null;
  return {
    cliente: row.cliente_nome || '', bp: row.cliente_bp || '', cnpj: row.cliente_cnpj || '',
    contatoNome: row.contato_nome || '', contatoEmail: row.contato_email || '', contatoTelefone: row.contato_telefone || '',
    financeiroEmail: row.financeiro_email || '', socioEmail: row.socio_email || '', gerenteEmail: row.gerente_email || '',
    empresa: row.empresa || '', escritorio: row.escritorio || '', los: row.los || '', subLos: row.sub_los || '',
    projeto: row.projeto_numero || '', pep: row.pep_codigo || '', valor: row.valor_bruto || 0,
    opportunityId: row.opportunity_id || '', oppLineItem: row.opp_line_item || ''
  };
}
// Demanda mais recente de um CLIENTE específico (usada para fixar o contexto da conversa).
function demandaDoCliente(cliente) {
  if (!cliente) return null;
  try { return mapDemanda(getDb().prepare('SELECT * FROM demandas_recebidas WHERE cliente_nome=? ORDER BY id DESC LIMIT 1').get(cliente)); }
  catch (_) { return null; }
}

// Demanda mais recente do interlocutor na tabela demandas_recebidas (FONTE DA VERDADE).
function demandaRecenteDoInterlocutor(parceiro) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM demandas_recebidas WHERE socio_nome=? OR gerente_nome=? ORDER BY id DESC LIMIT 1").get(parceiro, parceiro);
  return mapDemanda(row);
}
function brl(v) { return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 }); }
function primeiroNome(nome) { return String(nome || '').split(' ')[0]; }

// Detecta a INTENÇÃO de formalizar por e-mail e o TIPO de documento (para disparar o Gmail).
function detectarFormalizacao(mensagem) {
  const m = String(mensagem).toLowerCase();

  // 1) Aviso de ABERTURA de projeto/PEP -> Gerente/Sócio toma iniciativa e pede a próxima etapa.
  if (/(abri|abriu|aberto|criei|criou|criado|j[áa] (est[áa] )?ativo)/.test(m) && /(pep|projeto|pc\.\d)/.test(m)) {
    return { tipo: 'proxima_etapa', titulo: 'Solicitação de Emissão de Honorários (1ª parcela)', arquivo: 'Solicitacao_Emissao_Honorarios.pdf', iniciativa: true };
  }

  // 2) Intenções que prometem um e-mail (explícito OU implícito pelas regras PMO).
  const pediuFormalizar = /formaliz|por e-?mail|manda.*e-?mail|envia.*e-?mail|autoriza.*e-?mail|documenta|me manda|me envia|me passa|pode mandar|pode enviar/.test(m);
  // "contato": falta/pede contato do cliente OU pede o e-mail do próprio interlocutor (sócio/gerente).
  const pediuMeuEmail = /\b(seu|teu)\b.*\be-?mail\b|\be-?mail\b.*\b(seu|teu|voc[êe]|contigo)\b|qual (o )?(seu|teu) e-?mail|me passa (o )?(seu|teu) e-?mail/.test(m);
  const contato = pediuMeuEmail || /(e-?mail|contato|telefone).*(falta|n[ãa]o (tem|veio|há|ha)|passa|informa)|preciso d[eo].*(e-?mail|contato)|(contato|e-?mail).*(pricing|nota|nf)/.test(m);
  const cnpj = /cnpj/.test(m) && /(matriz|filial|divergen|qual (eu )?uso|contrato)/.test(m);
  const cce = /carta de corre|cc-?e/.test(m) || (/corrigir|corre[çc][ãa]o/.test(m) && /nf|nota/.test(m));
  const po = /\bpo\b|pedido de compra|purchase/.test(m);
  const cancel = /cancel|tax controller/.test(m);
  const risk = /risk|acceptance|aceite/.test(m);
  const wo = /write ?off|\bwo\b|transfer/.test(m);
  const encerraWip = /encerr/.test(m) && /wip|saldo|pendente|hora/.test(m);
  const pricing = /pricing|hora|rate|distribu/.test(m) && /opp|oportunidade|valor|fecha|batendo|divergen|ajust/.test(m);
  // Pedido dos dados confidenciais do Salesforce (Opportunity ID / OPP Line Item).
  const oppDados = /line item|linha de item/.test(m) || ((/opportunity|oportunidade|\bopp\b/.test(m)) && /\b(id|n[uú]mero|qual|passa|informa|manda|envia|preciso|me d[áa])\b/.test(m) && !/hora|rate|distribu|ajust/.test(m));
  // "alterar o valor bruto" NÃO formaliza agora (o sócio vai ajustar a OPP no Salesforce primeiro).
  const mudarValorBruto = /(alterar|mudar|aumentar|subir|mexer).*(valor bruto|valor total|valor da pricing)|valor bruto.*(para|pra|p\/)\s*r?\$?\s*[\d.]/.test(m);
  if (mudarValorBruto) return null;

  if (!(pediuFormalizar || contato || cnpj || cce || po || cancel || risk || wo || encerraWip || pricing || oppDados)) return null;

  if (oppDados) return { tipo: 'opp', titulo: 'Dados da Oportunidade (Opportunity ID / OPP Line Item)', arquivo: 'Dados_Oportunidade_Salesforce.pdf' };
  if (contato) return { tipo: 'contato', titulo: 'Dados de Contato do Cliente', arquivo: 'Dados_Contato_Cliente.pdf' };
  if (cnpj) return { tipo: 'cnpj', titulo: 'Retificação de CNPJ do Tomador', arquivo: 'Retificacao_CNPJ_Tomador.pdf' };
  if (cce) return { tipo: 'cce', titulo: 'Formalização de Carta de Correção (CC-e)', arquivo: 'Formalizacao_Carta_Correcao.pdf' };
  if (po) return { tipo: 'po', titulo: 'Pedido de Compra (PO) do Cliente', arquivo: 'Pedido_Compra_PO_Cliente.pdf' };
  if (cancel) return { tipo: 'cancelamento', titulo: 'Aprovação de Cancelamento (Tax Controller)', arquivo: 'Aprovacao_Cancelamento_Tax_Controller.pdf' };
  if (risk) return { tipo: 'risk', titulo: 'Acceptance Summary / Aceite do Cliente', arquivo: 'Acceptance_Summary_Aprovada.pdf' };
  if (wo || encerraWip) return { tipo: 'wo', titulo: 'Autorização de Write Off / Transferência', arquivo: 'Autorizacao_WriteOff_Transferencia.pdf' };
  if (pricing) return { tipo: 'pricing', titulo: 'Formalização de Ajuste da Pricing Tool', arquivo: 'Formalizacao_Ajuste_Pricing_Tool.pdf' };
  return { tipo: 'generico', titulo: 'Formalização de Decisão (PMO)', arquivo: 'Formalizacao_Decisao_PMO.pdf' };
}

// Resposta offline (sem Gemini) — humanizada e tecnicamente coerente com as regras PMO.
function respostaOffline({ mensagem, ctx, formalizar, parceiro, activeCtx, historico }) {
  const msg = String(mensagem).toLowerCase().trim();
  const ch = acharProtocolo(mensagem, ctx.chamados);
  const extra = ch && ch.cliente ? ` (${ch.cliente})` : '';
  // Contexto fixo da conversa: prioriza a demanda do cliente EM PAUTA; só então a mais recente do parceiro.
  const dem = (activeCtx && activeCtx.cliente && demandaDoCliente(activeCtx.cliente))
    || (parceiro ? demandaRecenteDoInterlocutor(parceiro) : null);

  // RESPOSTA CURTA (sim/não/ok/pode...) -> responde à ÚLTIMA pergunta do Sócio/Gerente, nunca "me diz o cliente".
  const curtaSim = /^(sim|isso|isso mesmo|pode|pode sim|ok|okay|beleza|blz|claro|certo|correto|exato|faz isso|manda|manda ver|vai|segue|fechado|perfeito|positivo|👍|confirmo|confirmado)\.?$/i.test(msg);
  const curtaNao = /^(n[ãa]o|nao|negativo|ainda n[ãa]o|melhor n[ãa]o|espera|aguarda|calma)\.?$/i.test(msg);
  if (curtaSim || curtaNao) {
    const ultimaParceiro = ultimaMensagemDoParceiro(historico);
    const assunto = extrairAssunto(ultimaParceiro, activeCtx, dem);
    if (curtaSim) {
      if (assunto.pergunta) return `Perfeito, Samuel! Valeu por confirmar — pode seguir ${assunto.refTxt}${assunto.sobre ? ', ' + assunto.sobre : ''}. Qualquer coisa me chama. 👍`;
      return `Fechou, Samuel! Pode seguir ${assunto.refTxt}. Obrigado pelo retorno! 👍`;
    }
    return `Entendi, Samuel. Então segura ${assunto.refTxt} que a gente alinha antes de prosseguir. Me avisa quando puder. 👍`;
  }

  // WRITE OFF (08): operador pede os dados -> responde com TODOS os campos (tipo/horas/valor/período) e formaliza.
  if (/write ?off|\bwo\b/.test(msg) || (/baixa|baixar/.test(msg) && /hora|despesa|wip|saldo/.test(msg)) || (formalizar && formalizar.tipo === 'wo')) {
    const pep = (dem && dem.pep) || (activeCtx && activeCtx.pep) || (ch && ch.pep) || '';
    const cli = (dem && dem.cliente) || (activeCtx && activeCtx.cliente) || (ch && ch.cliente) || '';
    const w = dadosWriteOff({ pep, cliente: cli });
    const pepTxt = pep ? ` do PEP ${pep}` : '';
    const cliTxt = cli ? ` (${cli})` : '';
    const horasTxt = /horas/i.test(w.tipoBaixa) ? `, ${w.horasWo}` : '';
    return `Opa Samuel! Sobre o Write Off${pepTxt}${cliTxt}: é ${w.tipoBaixa.toLowerCase()}${horasTxt}, valor total de ${brl(w.valorWo)}, no período de ${w.periodoRef}, centro de custo ${w.centroCusto}. Justificativa: ${w.justificativaWo} Já estou te mandando por e-mail a Aprovação do Sócio com o quadro completo + o Extrato de WIP discriminado pra você abrir o chamado. 👍`;
  }

  // Pediu explicitamente para formalizar por e-mail -> confirma a formalização.
  // Operador AVISA que abriu/concluiu o projeto/PEP -> Gerente/Sócio agradece e toma iniciativa.
  if (/(abri|abriu|aberto|conclu[ií]|criei|criou|criado|j[áa] est[áa] ativo|respondi.*e-?mail)/.test(msg) && /(pep|projeto|pc\.\d|chamado|cadastr)/.test(msg)) {
    const codigo = (String(mensagem).match(/PC\.\d{3}\.\d{6,7}(-B\.\d{3})?/) || [])[0];
    // Cliente: prioriza o PEP exato do banco; senão, o cliente citado no próprio chamado.
    const pepExato = codigo ? ctx.peps.find(p => p.codigo === codigo) : null;
    const cli = (pepExato && pepExato.cliente) || (ch && ch.cliente) || '';
    const cliTxt = cli ? ' da ' + cli : '';
    const codTxt = codigo || (ch && ch.pep) || '';
    const refCod = codTxt ? `o PEP ${codTxt}${cliTxt}` : `o projeto${cliTxt}`;
    return `Show de bola, Samuel! Muito obrigado pela agilidade. 🙌 Já que ${refCod} está ativo, vou aproveitar e já te pedir a emissão da 1ª parcela de honorários dele — já estou te mandando por e-mail agora o pedido formal com os dados e os documentos desse projeto!`;
  }

  // Operador pede o E-MAIL DO PRÓPRIO interlocutor -> o e-mail SEMPRE deriva do NOME DA JANELA ATIVA
  // (parceiro), NUNCA do socio_nome/gerente_nome do registro do banco (bug do carlos.drummond).
  if (/\b(seu|teu)\b.*\be-?mail\b|\be-?mail\b.*\b(seu|teu|voc[êe]|contigo)\b|qual (o )?(seu|teu) e-?mail|me passa (o )?(seu|teu) e-?mail|seu contato|teu contato/.test(msg)) {
    const meuEmail = emailCorp(parceiro);   // felipe.barros@corp.com.br — do interlocutor da conversa
    const partes = [`Meu e-mail corporativo é ${meuEmail}`];
    // Contato do cliente: só o contato REAL do cliente (nunca nome de outro sócio/gerente da lista).
    const contatoCliente = contatoDoClienteSeguro(dem);
    if (dem && dem.cliente && (contatoCliente.email || contatoCliente.financeiro)) {
      let t = `e, da ${dem.cliente}, o contato é ${contatoCliente.nome}`;
      if (contatoCliente.email) t += ` (${contatoCliente.email})`;
      if (contatoCliente.financeiro) t += ` e o financeiro é ${contatoCliente.financeiro}`;
      partes.push(t);
    }
    return `Oi Samuel! ${partes.join(' ')}. Já te mando por e-mail esses dados de contato pra você anexar no chamado. 👍`;
  }

  // Operador pede a OPPORTUNITY ID / OPP LINE ITEM (dados confidenciais do Salesforce) -> informa
  // os valores exatos da demanda e formaliza por e-mail (não ficam visíveis nos tamborzinhos).
  if (/opportunity|oportunidade|\bopp\b|line item|linha de item|id da opp|n[uú]mero da opp/.test(msg)) {
    if (dem && (dem.opportunityId || dem.oppLineItem)) {
      const partes = [];
      if (dem.opportunityId) partes.push(`a Opportunity ID é ${dem.opportunityId}`);
      if (dem.oppLineItem) partes.push(`o OPP Line Item é ${dem.oppLineItem}`);
      const cliTxt = dem.cliente ? ` da ${dem.cliente}` : '';
      const pepTxt = dem.pep ? ` (PEP ${dem.pep})` : '';
      return `Opa Samuel! Da oportunidade${cliTxt}${pepTxt}: ${partes.join(' e ')}. Como são dados do Salesforce, já estou te mandando por e-mail pra você anexar no chamado com segurança. 👍`;
    }
    return `Oi Samuel! Deixa eu puxar a Opportunity ID e o OPP Line Item certinhos da demanda e já te mando por e-mail pra você anexar no chamado. 👍`;
  }

  // Falta e-mail/nome de contato (para Pricing Tool ou NF) — contato do CLIENTE (nunca sócio/gerente).
  if (/(e-?mail|contato|telefone).*(falta|n[ãa]o (tem|veio|há|ha)|passa|me (manda|passa|informa))|preciso d[eo].*(e-?mail|contato)/.test(msg) || (/contato|e-?mail/.test(msg) && /pricing|nota|nf/.test(msg))) {
    const c = contatoDoClienteSeguro(dem);
    if (dem && dem.cliente && (c.email || c.financeiro)) {
      const fin = c.financeiro ? ` e o financeiro/contas a pagar é ${c.financeiro}` : '';
      const tel = c.telefone ? ` (tel. ${c.telefone})` : '';
      return `Oi Samuel, tudo bem? Opa, falha minha naquele e-mail! O contato principal da ${dem.cliente} é ${c.nome}${c.email ? ' (' + c.email + ')' : ''}${tel}${fin}. Já estou te mandando um e-mail formalizando esses dados agora!`;
    }
    return `Oi Samuel! Opa, deixa eu puxar o contato certo do cliente aqui e já te mando por e-mail formalizando o nome, e-mail e telefone pra você colocar na Pricing/NF. 👍`;
  }

  // CNPJ matriz x filial.
  if (/cnpj/.test(msg) && (/matriz|filial|divergen|qual (eu )?uso|contrato|po\b/.test(msg))) {
    return `Usa sempre o CNPJ que está no Contrato/PO assinado (o da filial tomadora), Samuel. Já vou te mandar um e-mail retificando o CNPJ do tomador pra você ter respaldo no chamado. 👍`;
  }

  // Carta de Correção x Cancelamento.
  if (/carta de corre|cc-?e/.test(msg) || (/corrigir|correção|correcao/.test(msg) && /nf|nota/.test(msg))) {
    if (/valor|imposto|al[íi]quota|cnpj|c[óo]digo de servi|data de emiss/.test(msg)) {
      return `Esse tipo de correção muda valor/imposto/CNPJ/código — aí não pode CC-e, tem que CANCELAR a NF (com aprovação do Tax Controller). Já te mando a formalização por e-mail. 👍`;
    }
    return `Como não muda valor, imposto, CNPJ nem código de serviço, pode fazer Carta de Correção (CC-e) tranquilo! Já estou te mandando a formalização por e-mail com o texto exato pra constar na CC-e.`;
  }

  // Alterar o VALOR BRUTO/total da Pricing (muda o valor) -> bloqueia até ajustar a OPP.
  if (/(alterar|mudar|aumentar|subir|mexer).*(valor bruto|valor total|valor da pricing)|valor bruto.*(para|pra|p\/)\s*r?\$?\s*[\d.]/.test(msg)) {
    return `Não pode mudar o valor bruto direto na Pricing Tool sem eu atualizar a OPP no Salesforce antes, senão dá divergência no Risk. Vou ajustar a OPP lá primeiro e te formalizo o novo valor por e-mail, segura um pouquinho!`;
  }

  // Divergência de horas da Pricing x valor da OPP (redistribuir horas mantendo o total).
  if (/hora|rate|pricing/.test(msg) && (/opp|oportunidade|valor|fecha|batendo|divergen/.test(msg))) {
    let pr = null;
    if (ch) pr = ctx.pricing.find(p => p.protocolo === ch.protocolo);
    if (!pr) pr = ctx.pricing[0];
    if (pr && pr.valorProposta) {
      const dif = pr.honorarioBruto - pr.valorProposta;
      const base = `A proposta (OPP) do ${pr.protocolo || (ch && ch.protocolo) || 'projeto'} é ${brl(pr.valorProposta)} e a Pricing tá com Honorário Bruto de ${brl(pr.honorarioBruto)}`;
      if (Math.abs(dif) < 1) return `${base}, ou seja, fechou certinho. Pode submeter! 👍`;
      if (dif > 0) return `${base} — tá ${brl(dif)} ACIMA da OPP. Pode redistribuir as horas entre categorias mantendo o total da OPP, mas não aumenta o valor sem ajustar a OPP no Salesforce antes, tá?`;
      return `${base} — faltam ${brl(-dif)} pra bater a OPP. Pode ajustar as horas pra fechar no valor da proposta; se precisar de mais, manda umas horas de Manager/Senior que cobre. Se o total mudar, eu formalizo por e-mail.`;
    }
    return `Pode ajustar a distribuição de horas mantendo o Honorário Bruto igual ao valor da OPP/proposta assinada. Se o valor total mudar, não dá pra aprovar divergente da OPP — aí ou ajusta a OPP no Salesforce ou segue o valor fechado. Me diz o protocolo que eu confiro os números.`;
  }
  // Faturar por outra filial / outra empresa / outra cidade.
  if (/filial|escrit[óo]rio|faturar (por|pela|em)|outra empresa|por s[ãa]o paulo|por bh|outra cidade|emitir.*(por|em) /.test(msg)) {
    return `Não dá pra emitir a NF por outra filial, Samuel — tem que sair pela mesma empresa/escritório onde o PEP foi aberto. Se precisar faturar por outra, me avisa que eu te mando o pedido de PEP Apoio ou Espelho por e-mail. 👍`;
  }
  // Encerramento com WIP pendente.
  if (/encerr/.test(msg) && (/wip|saldo|pendente|hora/.test(msg))) {
    return `Se ainda tem saldo WIP ou horas/despesas pendentes, não dá pra encerrar direto. Me confirma o PEP que eu mando por e-mail a solicitação de Write Off ou de Transferência de lançamentos antes do encerramento.`;
  }
  // Cobrança de documento.
  if (/\bpo\b|pedido de compra|aceite|risk|acceptance|tax controller|document|aprova/.test(msg)) {
    return `Opa${extra ? ', sobre o ' + ch.protocolo + extra : ''}! Pode deixar, já te formalizo esse documento por e-mail agora pra você anexar no chamado.`;
  }
  // Abrir chamado pelo Teams -> recusa.
  if (/abre|abrir|registrar|solicita|solicitar/.test(msg) && /chamado|pep|projeto|nf|faturamento/.test(msg)) {
    return `Pelo Teams eu não formalizo não, Samuel — já te mando (ou já já te mando) o pedido certinho por e-mail no Gmail com os documentos. Aqui é só pra agilizar. 😉`;
  }
  if (ch) {
    if (/pronto|conclu|emiti|enviei|finaliz/.test(msg)) return `Show, muito obrigado pela agilidade no ${ch.protocolo}${extra}! Perfeito. 🙌`;
    if (/urg|priorid|hoje|r[áa]pido/.test(msg)) return `Oi Samuel! Se der, prioriza o ${ch.protocolo}${extra} — o cliente tá cobrando. Valeu demais!`;
    return `Sobre o ${ch.protocolo}${extra}, tô à disposição — me fala o que precisa que eu resolvo.`;
  }
  if (/obrigad|valeu|agrade/.test(msg)) return `Imagina, Samuel, disponível sempre! 😄`;
  if (/bom dia|boa tarde|boa noite|tudo bem|tudo certo|^oi|^olá|^ola/.test(msg)) {
    const ab = ctx.chamados.filter(c => c.status === 'Aberto');
    if (ab.length) return `Oi Samuel, tudo certo! Vi que o ${ab[0].protocolo}${ab[0].cliente ? ' da ' + ab[0].cliente : ''} tá em aberto — precisa de algo nele?`;
    return `Oi Samuel, tudo certo por aí? Precisa de algo em algum chamado?`;
  }
  // Pedido explícito de formalização que não casou acima -> confirma.
  if (formalizar) return `Combinado, Samuel${ch ? ' (chamado ' + ch.protocolo + ')' : ''}! Já vou te mandar a formalização por e-mail agora com o PDF pra você anexar no chamado. 👍`;

  // Fallback contextual (nunca frase fixa): mantém o CLIENTE/PEP em pauta na conversa (nunca pula de cliente).
  if (activeCtx && activeCtx.cliente) {
    const pepTxt = activeCtx.pep ? ` (PEP ${activeCtx.pep})` : '';
    return `Entendi, Samuel. Continuo aqui na ${activeCtx.cliente}${pepTxt} — me diz o que falta (valor, horas, documento, filial?) que eu te passo os dados e formalizo por e-mail se precisar.`;
  }
  const ref = ch || (dem && { protocolo: null, cliente: dem.cliente });
  if (ref && (ref.protocolo || ref.cliente)) return `Entendi, Samuel. Sobre ${ref.protocolo ? 'o ' + ref.protocolo : 'a ' + ref.cliente}${ref.protocolo && ref.cliente ? ' da ' + ref.cliente : ''} — me dá um detalhe do que precisa que eu já te oriento e formalizo por e-mail se precisar.`;
  return `Opa Samuel! Me diz o número do chamado ou o cliente que eu puxo os dados aqui e te respondo certinho. 👍`;
}

// Retorna { resposta, formalizar }. 'formalizar' (quando houver) sinaliza o disparo do e-mail real.
// 'historico' = últimas mensagens desta conversa (para a LLM manter o fio) — passado pela rota.
export async function responderChat({ mensagem, parceiro, papel, historico }) {
  const cfg = getConfig();
  const ctx = contextoBanco();
  const activeCtx = carregarContexto(parceiro); // contexto fixo da conversa (cliente/PEP/processo)

  // Resolve o registro EXATO da conversa (fixa cliente/PEP) e atualiza o contexto ativo.
  const reg = resolverRegistro({ mensagem, parceiro, ctx, activeCtx });
  if (reg.cliente) salvarContexto(parceiro, { cliente: reg.cliente, pep: reg.pep });

  let resposta = null;
  let processoLLM = null;   // processo que a LLM decidiu formalizar (via tag), se houver

  // ---------- MOTOR PRINCIPAL: LLM real (Gemini) com resposta LIVRE + tag de formalização ----------
  if (geminiConfigurado()) {
    const ctxOp = contextoOperacional(parceiro, papel, activeCtx);
    ctxOp.__mensagem = mensagem;
    ctxOp.__historico = historico || [];
    const prompt = montarPrompt(parceiro, papel, ctxOp);
    const t = await gerarTextoGemini(prompt, { temperature: 0.7 });  // já loga qualquer erro HTTP
    if (t) {
      // Extrai a tag estruturada [[FORMALIZAR_GMAIL: {...}]] (invisível ao usuário).
      const parsed = extrairTagFormalizacao(t);
      resposta = parsed.texto;
      processoLLM = parsed.processoId;    // null se a LLM não pediu formalização neste turno
    }
  }

  // ---------- FALLBACK OFFLINE (sem chave Gemini): roteador de intenções ----------
  let formalizar = null;
  if (!resposta) {
    formalizar = detectarFormalizacao(mensagem);
    resposta = respostaOffline({ mensagem, ctx, formalizar, parceiro, activeCtx, historico });
  }

  // Decide o processo a formalizar: a LLM (tag) tem prioridade; senão, o roteador offline.
  const processoId = processoLLM || (formalizar ? tipoParaProcesso(formalizar.tipo) : null);

  // Monta o pacote de formalização COMPLETO (dados dos 14 processos) — o route dispara Gmail + PDF.
  const formal = processoId ? montarFormal(processoId, { reg, parceiro, papel, ctx, mensagem }) : null;
  if (formal) salvarContexto(parceiro, { processo: processoId });
  return { resposta, formalizar: formal };
}

// Extrai e remove a tag [[FORMALIZAR_GMAIL: {json}]] do texto gerado pela LLM.
function extrairTagFormalizacao(texto) {
  const re = /\[\[\s*FORMALIZAR_GMAIL\s*:\s*(\{[\s\S]*?\})\s*\]\]/i;
  const m = texto.match(re);
  if (!m) return { texto: texto.trim(), processoId: null };
  let processoId = null;
  try { const obj = JSON.parse(m[1]); processoId = normalizarProcesso(obj.processo_id || obj.processoId || obj.processo); }
  catch (_) { /* tag malformada: ignora, só limpa o texto */ }
  const limpo = texto.replace(re, '').replace(/\n{3,}/g, '\n\n').trim();
  return { texto: limpo, processoId };
}

// Converte o 'tipo' do roteador offline no ID de processo (catálogo real do app).
function tipoParaProcesso(tipo) {
  const mapa = {
    proxima_etapa: '06', pricing: '02',
    // Pedidos de DADO CADASTRAL/CONTATO/OPP NUNCA viram Emissão de Honorários (06):
    // formalizam um documento de Dados/Cadastro (13), sem disparar PDF de faturamento.
    contato: '13', opp: '13', cnpj: '13',
    cce: '10', po: '06', cancelamento: '09', risk: '02', wo: '08', generico: null
  };
  return mapa[tipo] || null;
}

// Monta o pacote de formalização COMPLETO para qualquer um dos 14 processos.
// Usa SEMPRE o registro resolvido (cliente/PEP fixos da conversa) + dados reais do PEP/demanda.
function montarFormal(processoId, { reg, parceiro, papel, ctx, mensagem }) {
  const proc = PROCESSOS[processoId];
  if (!proc) return null;
  const dem = reg.demanda || demandaDoCliente(reg.cliente) || demandaRecenteDoInterlocutor(parceiro);
  const protoReal = reg.chamadoReal ? reg.protocolo : null;   // nunca inventa protocolo
  const pr = protoReal ? ctx.pricing.find(p => p.protocolo === protoReal) : (reg.cliente ? ctx.pricing.find(p => p.cliente === reg.cliente) : null);
  const pepReal = reg.pep ? pepDaBase(reg.pep) : null;

  const formal = {
    processoId,
    tipo: processoId,                       // compat com templates antigos
    titulo: 'Formalização — ' + proc.nome,
    arquivo: proc.arquivo || null,
    anexosLista: proc.arquivos || (proc.arquivo ? [proc.arquivo] : []),
    protocolo: protoReal,                   // null => "Chamado PMO: Aguardando abertura"
    parceiro, papel, parceiroSocio: papel === 'Sócio' ? parceiro : (pepReal && pepReal.socio),
    cliente: reg.cliente || (dem && dem.cliente) || '',
    projeto: (reg.pep ? String(reg.pep).split('-B.')[0] : '') || (dem && dem.projeto) || '',
    pep: reg.pep || (dem && dem.pep) || '',
    bp: (dem && dem.bp) || (pepReal && pepReal.bp), cnpj: (dem && dem.cnpj) || (pepReal && pepReal.cnpj),
    empresa: (pepReal && pepReal.empresa) || (dem && dem.empresa), escritorio: (pepReal && pepReal.escritorio) || (dem && dem.escritorio),
    los: (dem && dem.los) || (pepReal && pepReal.los), subLos: (dem && dem.subLos) || (pepReal && pepReal.sub_los),
    socio: (pepReal && pepReal.socio) || (dem && dem.socio), gerente: (pepReal && pepReal.gerente) || (dem && dem.gerente),
    centroCusto: pepReal && pepReal.centro_custo,
    contatoNome: dem && dem.contatoNome, contatoEmail: dem && dem.contatoEmail, contatoTelefone: dem && dem.contatoTelefone,
    financeiroEmail: dem && dem.financeiroEmail,
    socioEmail: dem && dem.socioEmail, gerenteEmail: dem && dem.gerenteEmail,
    opportunityId: dem && dem.opportunityId, oppLineItem: dem && dem.oppLineItem,
    valorProposta: (pr && pr.valorProposta) || (dem && dem.valor),
    honorarioBruto: (pr && pr.honorarioBruto) || (dem && dem.valor),
    camposObrigatorios: CAMPOS_OBRIGATORIOS[processoId] || [],
    resumoConversa: mensagem
  };
  // Write Off / Transferência (08): completa tipo/período/horas/valor/CC/justificativa + 2 PDFs.
  if (processoId === '08') {
    Object.assign(formal, dadosWriteOff({ pep: formal.pep, cliente: formal.cliente, centroCusto: formal.centroCusto }));
    formal.anexosMulti = ['writeoff'];
  }
  // Pricing (ajuste) e Abertura: tabela de horas/rates por categoria + parcelas, fechando na OPP.
  if (processoId === '02' || reg.processoPricing) {
    const grade = gradePricingDoCliente(formal.cliente);
    if (grade) { formal.gradeHoras = grade.linhas; formal.parcelasPricing = grade.parcelas; formal.taxaRecuperacao = grade.taxaRecuperacao; }
  }
  return formal;
}

// Lê a Pricing Tool aprovada do cliente e devolve a grade de horas/rates + parcelas (para a formalização de ajuste).
function gradePricingDoCliente(cliente) {
  if (!cliente) return null;
  try {
    const db = getDb();
    const rows = db.prepare('SELECT data FROM pricing ORDER BY id DESC LIMIT 60').all();
    for (const r of rows) {
      let d = {}; try { d = JSON.parse(r.data || '{}'); } catch (_) {}
      if (d.clientePwcBrasil && String(d.clientePwcBrasil).trim() === String(cliente).trim() && Array.isArray(d.horas_json)) {
        const linhas = d.horas_json.filter(h => (h.horas || 0) > 0).map(h => [h.categoria, `${h.horas}h`, 'R$ ' + (Number(h.rate_venda) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 }), 'R$ ' + (Number(h.honorario_linha) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })]);
        const parcelas = Array.isArray(d.parcelas) ? d.parcelas.filter(p => p.pct || p.valorBruto).map(p => [`Parcela ${p.numero}`, (p.pct ? p.pct + '%' : ''), 'R$ ' + (Number(p.valorBruto) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 }), p.vencimento || '']) : [];
        return { linhas, parcelas, taxaRecuperacao: d.taxaRecuperacao || d.taxaMedia || null };
      }
    }
  } catch (_) { /* ignore */ }
  return null;
}

// Lê os dados cadastrais do PEP real (para preencher processos como Write Off).
function pepDaBase(codigo) {
  if (!codigo) return null;
  try {
    const db = getDb();
    const base = String(codigo).split('-B.')[0];
    return db.prepare("SELECT * FROM projetos_peps WHERE codigo=? OR codigo LIKE ? ORDER BY (codigo=?) DESC LIMIT 1").get(codigo, base + '-B.%', codigo) || null;
  } catch (_) { return null; }
}

// Manual completo de governança PMO (base de regras que a IA domina em todos os 14 fluxos).
const MANUAL_PMO = [
  'MANUAL DE GOVERNANÇA PMO (aplique a regra certa conforme o cenário):',
  'A. PRICING / OPP / RISK:',
  '  1. O valor da OPP (Salesforce) e da Proposta Assinada é soberano. Redistribuir horas entre categorias MANTENDO o Honorário Bruto = OPP: você autoriza e formaliza por e-mail. Se o ajuste MUDAR o Valor Bruto, você NÃO aprova até ajustar a OPP no Salesforce ou autorizar formalmente o desconto/acréscimo (impacta margem).',
  '  2. Sem Risk Approved + Acceptance Summary não se abre Projeto Cobrável (02). Se cobrarem, você confere o cliente e manda o Acceptance_Summary_Aprovada.pdf por e-mail.',
  '  3. Inter-territory (cliente estrangeiro/rede): confirme BP Network e moeda (USD/EUR/BRL) com câmbio referencial.',
  '  4. Overrun/BSA: risco de estourar horas/orçamento exige Overrun=Sim + justificativa formalizada pelo Sócio antes de faturar excedente.',
  'B. PROJETOS / PEP:',
  '  5. NF nunca sai por filial diferente da abertura do PEP. Venda em SP (0001) e execução/faturamento em BH (0008) => PEP Apoio (03). Projeto inteiro na filial/empresa errada => PEP Espelho (04) e migra saldo.',
  '  6. Prorrogação de vigência / troca de Sócio ou Gerente (11): se venceu no SAP e não apontam horas, pede prorrogação; troca de responsável exige formalização por e-mail com o novo nome da base.',
  '  7. Encerramento (12) com WIP>0 ou horas/despesas pendentes: NÃO encerra. Decide entre Write Off (07), Transferência (08) ou Faturamento residual (06), formalizado por e-mail.',
  '  8. Reabertura (14): só excepcional (parcela residual, ND tardia, estorno) e exige autorização expressa do Sócio por e-mail.',
  'C. FATURAMENTO / NF / IMPOSTOS:',
  '  9. Cliente exige PO ou cadastro em portal (Ariba/Coupa/Gecop): confirma e envia Pedido_Compra_PO_Cliente.pdf por e-mail com o nº do PO.',
  '  10. CNPJ matriz vs. filial do tomador: a NF sai contra o CNPJ da unidade tomadora do contrato/PO; valida qual prevalece e formaliza.',
  '  11. Retenções (ISS/IRRF/PIS/COFINS/CSLL) e código LC 116 (17.01, 01.07, 17.14, 17.19): confirma o enquadramento conforme o Documento_ISA e formaliza ajuste por e-mail.',
  '  12. Carta de Correção (10) só corrige texto (PO, centro de custo, contato); NUNCA valor, alíquota, CNPJ, data ou código de serviço. Cancelamento (09) é obrigatório para erro de valor/CNPJ/filial/código e exige aprovação do Tax Controller por e-mail; se o prazo municipal estiver perto de vencer, peça urgência.',
  '  13. Nota de Débito (05): reembolso, não incide ISS como honorário; exige relatório + comprovantes + aceite do cliente por e-mail.',
  '  14. Write Off (07) exige aprovação do Sócio; Transferência (08) exige De Acordo dos Gerentes/Sócios de origem e destino, por e-mail.'
].join('\n');

function montarPrompt(parceiro, papel, ctxOp, formalizar) {
  const mensagem = ctxOp.__mensagem;
  const historico = (ctxOp.__historico || []).slice(-15)
    .map(m => `${m.de === 'operador' ? 'Samuel' : parceiro}: ${m.texto}`).join('\n') || '(início da conversa)';
  const p = ctxOp.perfil || {};
  // Tabela resumida dos 14 processos (nome + campos obrigatórios) para a LLM saber o que cada formalização exige.
  const tabelaProcessos = Object.keys(PROCESSOS).map(id => `  ${id} ${PROCESSOS[id].nome}: ${(CAMPOS_OBRIGATORIOS[id] || []).join(', ')}`).join('\n');
  return [
    `Você é ${parceiro}, ${papel} da PwC Brasil (área ${p.los || 'TAX'}/${p.subLos || 'TAX TAXES'}, escritório ${p.escritorio || 'São Paulo'}).`,
    'Você conversa no Microsoft Teams com Samuel Filipe, analista do PMO. Responda em português do Brasil de forma TOTALMENTE natural, humana, direta e amigável — como um colega real de trabalho no chat.',
    'SEM bullet points robóticos, SEM linguagem de ofício, SEM repetir frases prontas. Responda EXATAMENTE ao que o Samuel perguntou/comentou, mesmo que seja algo específico, informal ou fora do padrão. Seja breve (1 a 5 frases).',
    'Você NUNCA abre chamado formal pelo Teams; o Teams é alinhamento rápido. Toda decisão/ajuste/dado/processo é FORMALIZADO por e-mail (Gmail) com PDF — e quem abre o chamado é o Samuel.',
    '',
    MANUAL_PMO,
    '',
    '=== PROCESSOS PMO (id — campos que a formalização de cada um exige) ===',
    tabelaProcessos,
    '',
    '=== contexto_banco (dados REAIS — cite PEPs, valores, contatos EXATOS; nunca invente) ===',
    'Seu perfil: ' + JSON.stringify(p),
    ctxOp.activeCtx && ctxOp.activeCtx.cliente ? 'CONTEXTO ATIVO DESTA CONVERSA (mantenha preso — enquanto o Samuel não citar outro cliente/PEP, fale SÓ deste): ' + JSON.stringify(ctxOp.activeCtx) : 'CONTEXTO ATIVO DESTA CONVERSA: ainda não definido.',
    ctxOp.demanda ? 'DEMANDA RECEBIDA sua (fonte da verdade): ' + JSON.stringify(ctxOp.demanda) : 'DEMANDA RECEBIDA: nenhuma registrada para você.',
    'Chamados vinculados a você: ' + JSON.stringify(ctxOp.chamados),
    'Pricing Tools (compare honorarioBruto x valorOPP): ' + JSON.stringify(ctxOp.pricing),
    'Seus Projetos/PEPs (status Ativo/Encerrado): ' + JSON.stringify(ctxOp.peps),
    'Notas Fiscais: ' + JSON.stringify(ctxOp.nfs),
    '===',
    '',
    '=== HISTÓRICO DESTA CONVERSA (últimas mensagens — mantenha o fio, pronomes e o mesmo cliente/PEP) ===',
    historico,
    '===',
    '',
    'REGRAS (obrigatórias):',
    '- CONTINUIDADE: se há CONTEXTO ATIVO, toda resposta trata SÓ daquele Cliente/PEP, mesmo em mensagens curtas ("ok", "preciso dos dados", "fico no aguardo"). NUNCA troque de cliente sem o Samuel citar outro.',
    '- RESPOSTAS CURTAS: se o Samuel responder só "sim"/"não"/"pode"/"ok"/"isso", isso é a RESPOSTA à SUA última pergunta no histórico. Interprete pela sua última fala e responda diretamente (ex.: se você perguntou se o faturamento segue o escritório do PEP e ele disse "sim", agradeça e confirme que vai seguir o escritório do PEP daquele cliente). NUNCA peça "me diz o cliente/chamado".',
    '- Use SEMPRE os dados exatos (cliente, BP, CNPJ, PEP, contatos, valores, OPP) do contexto. NUNCA invente cliente, e-mail, CNPJ, BP, valor ou protocolo. Dado inexistente: diga que vai confirmar.',
    '- SUA IDENTIDADE: você é EXATAMENTE ' + parceiro + '. Se o Samuel pedir o seu e-mail, responda com ' + emailCorp(parceiro) + ' (derivado do SEU nome) — NUNCA com o e-mail de outro sócio/gerente do registro.',
    '- CONTATO DO CLIENTE: ao passar o contato do cliente, use um contato do próprio cliente — NUNCA o nome de outro sócio/gerente da PwC.',
    '- Pedido de dado cadastral/contato (ex.: "seu email", "contato do cliente") é CADASTRO, não faturamento: se formalizar, use processo 13 (Dados/Cadastro). NUNCA dispare Emissão de Honorários (06) por um pedido de contato.',
    '- Opportunity ID / OPP Line Item são confidenciais (não aparecem nos tamborzinhos): se pedirem, informe os valores exatos da demanda e formalize por e-mail.',
    '- CRONOLOGIA: Pricing só antes de abrir o Projeto (02); Faturamento (06)/Alteração (05) só com PEP Ativo; Write Off (08)/Encerramento (11) só depois de haver faturamento; Reabertura (12) só se o PEP está Encerrado. Não sugira processo fora de ordem.',
    '',
    'FORMALIZAÇÃO (gatilho estruturado):',
    '- Se a conversa resultar numa DECISÃO/liberação/envio de dado faltante/solicitação de um dos 14 processos, inclua NO FINAL da resposta (em linha separada) uma tag: [[FORMALIZAR_GMAIL: {"processo_id":"08","projeto_pep":"PC...","detalhes":{}}]] — o processo_id é o ID do catálogo (01..14). O Samuel NÃO vê essa tag.',
    '- Se for só uma pergunta/dúvida/comentário que NÃO exige e-mail formal neste turno, responda normalmente SEM a tag (não dispare e-mail à toa).',
    '- Nunca invente número de chamado: se ainda não foi aberto, trate como "para você anexar no chamado".',
    '',
    'Mensagem do Samuel agora: "' + mensagem + '"',
    'Responda como ' + parceiro + ' no chat (natural, direto), e só adicione a tag [[FORMALIZAR_GMAIL:...]] se este turno exigir formalização.'
  ].filter(Boolean).join('\n');
}

// Escolhe um Projeto/PEP ATIVO real para contextualizar a mensagem proativa.
function pepAtivoAleatorio() {
  const db = getDb();
  return db.prepare("SELECT * FROM projetos_peps WHERE situacao='Ativo' AND codigo LIKE '%-B.%' ORDER BY (protocolo IS NOT NULL) DESC, RANDOM() LIMIT 1").get()
    || db.prepare("SELECT * FROM projetos_peps WHERE situacao='Ativo' ORDER BY RANDOM() LIMIT 1").get();
}

// REGRA CRONOLÓGICA: um PEP só pode receber Write Off (08) / Encerramento (11) se JÁ teve ao menos
// uma etapa de faturamento/andamento concluída (Alteração 05, Emissão 06, ND 07). PEP recém-aberto não.
function pepJaFaturado(pep, cliente) {
  if (!pep && !cliente) return false;
  try {
    const db = getDb();
    const base = String(pep || '').split('-B.')[0];
    const row = db.prepare(
      `SELECT COUNT(*) n FROM chamados
       WHERE status IN ('Concluído','Concluido','Cancelado') AND servico_id IN (5,6,7)
         AND (form_data LIKE ? OR form_data LIKE ? OR form_data LIKE ?)`
    ).get('%' + (pep || '\u0000') + '%', '%' + (base || '\u0000') + '%', '%' + (cliente || '\u0000') + '%');
    return (row && row.n > 0);
  } catch (_) { return false; }
}

// Mensagem PROATIVA de Sócio/Gerente. REGRAS (ponto 4):
// - Só o Sócio/Gerente REAL do projeto/demanda fala dele (sender derivado do registro, não aleatório).
// - Conteúdo exclusivamente: (a) urgência/acompanhamento de uma demanda JÁ na caixa do operador; ou
//   (b) dúvida operacional rápida. NUNCA inventa processo novo nem dispara e-mail sozinha.
// Retorna { parceiro, papel, texto, tipo:'urgencia'|'duvida', formal:null }.
export function mensagemEspontanea() {
  const db = getDb();
  // 1) Base preferencial: uma DEMANDA já recebida (está na caixa do operador) — urgência/acompanhamento.
  const dem = db.prepare('SELECT * FROM demandas_recebidas ORDER BY RANDOM() LIMIT 1').get();
  if (dem && Math.random() < 0.6) {
    // Remetente = o Sócio ou Gerente REAL daquela demanda (nunca um terceiro).
    const usarSocio = !!dem.socio_nome && (Math.random() < 0.5 || !dem.gerente_nome);
    const parceiro = usarSocio ? dem.socio_nome : (dem.gerente_nome || dem.socio_nome);
    if (!parceiro) return null;
    const papel = usarSocio ? 'Sócio' : 'Gerente';
    const cli = dem.cliente_nome || 'o cliente';
    const pepTxt = dem.pep_codigo ? ` (PEP ${dem.pep_codigo})` : '';
    const motivos = ['o cliente tá cobrando o retorno', 'é fechamento de mês', 'a janela da Prefeitura aperta essa semana', 'o cliente segura o pagamento até sair'];
    const motivo = motivos[Math.floor(Math.random() * motivos.length)];
    const frases = [
      `Oi Samuel, tudo bem? Te mandei por e-mail a demanda da ${cli}${pepTxt} — consegue dar uma prioridade? ${motivo.charAt(0).toUpperCase() + motivo.slice(1)}. 🙏`,
      `Fala Samuel! Só acompanhando aquele e-mail que te mandei da ${cli}${pepTxt}, conseguiu abrir o chamado? Qualquer dado que falte me avisa.`,
      `Samuel, bom dia! A demanda da ${cli}${pepTxt} que mandei no seu e-mail tá com um pouco de urgência — ${motivo}. Dá pra adiantar hoje?`
    ];
    return { parceiro, papel, texto: frases[Math.floor(Math.random() * frases.length)], tipo: 'urgencia', formal: null };
  }

  // 2) Dúvida operacional rápida — remetente = Sócio/Gerente REAL de um PEP ativo.
  const pep = pepAtivoAleatorio();
  if (!pep) return null;
  const usarSocio = !!pep.socio && (Math.random() < 0.5 || !pep.gerente);
  const parceiro = usarSocio ? pep.socio : (pep.gerente || pep.socio);
  if (!parceiro) return null;
  const papel = usarSocio ? 'Sócio' : 'Gerente';
  const cli = pep.cliente || 'o cliente';
  const filial = pep.escritorio || 'Curitiba';
  // Dúvidas coerentes com um PEP JÁ ATIVO (nunca "antes de montar a Pricing", que é pré-abertura).
  const duvidas = [
    `Samuel, consegue confirmar se o PEP ${pep.codigo} da ${cli} já tá liberado pro time apontar horas?`,
    `Fala Samuel! Rapidinho: pra ${cli} (PEP ${pep.codigo}), o escritório de faturamento segue o do PEP mesmo, né?`,
    `Oi Samuel! Dúvida sobre a ${cli}: o CNPJ da NF é o da matriz ou o da filial do contrato?`,
    `Samuel, no PEP ${pep.codigo} da ${cli}, a empresa emissora é a ${pep.empresa || '0008'} em ${filial}, certo?`
  ];
  return { parceiro, papel, texto: duvidas[Math.floor(Math.random() * duvidas.length)], tipo: 'duvida', formal: null };
}
