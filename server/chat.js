// Chat corporativo estilo Teams: operador (Samuel) <-> 20 Gerentes / 20 Sócios (IA humanizada).
// REGRA DE ESCOPO: Gerentes/Sócios NUNCA abrem chamado formal pelo Teams — isso é só pelo Gmail.
// O Teams é alinhamento rápido; qualquer decisão/ajuste é FORMALIZADO por e-mail real (Gmail) + PDF.
import { getConfig } from './config.js';
import { getDb } from './db.js';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent';
const nowBR = () => new Date().toLocaleString('pt-BR');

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
function contextoOperacional(parceiro, papel) {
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

  // DEMANDA RECEBIDA mais recente do interlocutor (FONTE DA VERDADE: cliente, BP, PEP, contatos reais).
  const demanda = demandaRecenteDoInterlocutor(parceiro);

  return { perfil, demanda, chamados, pricing, peps, nfs };
}

function acharProtocolo(texto, chamados) {
  const m = String(texto).match(/\b(25\d{5})\b/);
  if (m) return chamados.find(c => c.protocolo === m[1]) || { protocolo: m[1] };
  return null;
}

// Resolve o REGISTRO EXATO da conversa (3 níveis), sem nunca misturar clientes/projetos:
// 1) protocolo citado -> chamado existente; 2) cliente/PEP citado; 3) demanda mais recente do
// próprio interlocutor (sócio/gerente). Retorna { protocolo|null, cliente, pep, chamadoReal }.
function resolverRegistro({ mensagem, parceiro, ctx }) {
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

// Demanda mais recente do interlocutor na tabela demandas_recebidas (FONTE DA VERDADE).
function demandaRecenteDoInterlocutor(parceiro) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM demandas_recebidas WHERE socio_nome=? OR gerente_nome=? ORDER BY id DESC LIMIT 1").get(parceiro, parceiro);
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
function respostaOffline({ mensagem, ctx, formalizar, parceiro }) {
  const msg = String(mensagem).toLowerCase();
  const ch = acharProtocolo(mensagem, ctx.chamados);
  const extra = ch && ch.cliente ? ` (${ch.cliente})` : '';
  // Demanda mais recente do interlocutor (fonte da verdade de contatos/e-mails/cliente).
  const dem = parceiro ? demandaRecenteDoInterlocutor(parceiro) : null;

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

  // Operador pede o E-MAIL DO PRÓPRIO interlocutor (sócio/gerente) -> informa o corporativo dele
  // + os contatos do cliente da demanda atual (para o operador anexar no chamado).
  if (/\b(seu|teu)\b.*\be-?mail\b|\be-?mail\b.*\b(seu|teu|voc[êe]|contigo)\b|qual (o )?(seu|teu) e-?mail|me passa (o )?(seu|teu) e-?mail/.test(msg)) {
    const meuEmail = dem && (dem.socioEmail || dem.gerenteEmail);
    if (dem && (meuEmail || dem.contatoEmail || dem.financeiroEmail)) {
      const partes = [];
      if (meuEmail) partes.push(`Meu e-mail corporativo é ${meuEmail}`);
      if (dem.cliente) partes.push(`e, da ${dem.cliente}, o contato é ${dem.contatoNome || 'o contato comercial'}${dem.contatoEmail ? ' (' + dem.contatoEmail + ')' : ''}${dem.financeiroEmail ? ' e o financeiro é ' + dem.financeiroEmail : ''}`);
      return `Oi Samuel! ${partes.join(' ')}. Já estou te mandando por e-mail formalizando esses dados pra você anexar no chamado. 👍`;
    }
    return `Oi Samuel! Já te mando por e-mail meu contato corporativo e os dados do cliente pra você anexar no chamado. 👍`;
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

  // Falta e-mail/nome de contato (para Pricing Tool ou NF).
  if (/(e-?mail|contato|telefone).*(falta|n[ãa]o (tem|veio|há|ha)|passa|me (manda|passa|informa))|preciso d[eo].*(e-?mail|contato)/.test(msg) || (/contato|e-?mail/.test(msg) && /pricing|nota|nf/.test(msg))) {
    // 1º: contatos REAIS da demanda recebida do interlocutor (nunca inventa domínio).
    if (dem && dem.cliente && (dem.contatoEmail || dem.financeiroEmail)) {
      const fin = dem.financeiroEmail ? ` e o financeiro/contas a pagar é ${dem.financeiroEmail}` : '';
      const tel = dem.contatoTelefone ? ` (tel. ${dem.contatoTelefone})` : '';
      return `Oi Samuel, tudo bem? Opa, falha minha naquele e-mail! O contato principal da ${dem.cliente} é ${dem.contatoNome || 'o comercial'}${dem.contatoEmail ? ' (' + dem.contatoEmail + ')' : ''}${tel}${fin}. Já estou te mandando um e-mail formalizando esses dados agora!`;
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

  // Fallback contextual (nunca frase fixa): referencia o chamado/cliente mais recente.
  const ref = ch || ctx.chamados[0];
  if (ref) return `Entendi, Samuel. Sobre o ${ref.protocolo}${ref.cliente ? ' da ' + ref.cliente : ''} — me dá um detalhe do que precisa (valor, horas, documento, filial?) que eu já te oriento e formalizo por e-mail se precisar.`;
  return `Opa Samuel! Me diz o número do chamado ou o cliente que eu puxo os dados aqui e te respondo certinho. 👍`;
}

// Retorna { resposta, formalizar }. 'formalizar' (quando houver) sinaliza o disparo do e-mail real.
export async function responderChat({ mensagem, parceiro, papel }) {
  const cfg = getConfig();
  const ctx = contextoBanco();
  const ch = acharProtocolo(mensagem, ctx.chamados);
  const formalizar = detectarFormalizacao(mensagem);

  let resposta = null;
  if (cfg.gemini && cfg.gemini.apiKey) {
    try {
      const ctxOp = contextoOperacional(parceiro, papel);
      ctxOp.__mensagem = mensagem;
      const prompt = montarPrompt(parceiro, papel, ctxOp, formalizar);
      const res = await fetch(`${GEMINI_URL}?key=${cfg.gemini.apiKey}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      if (res.ok) {
        const j = await res.json();
        const t = j?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (t) resposta = t.trim();
      }
    } catch (_) { /* offline */ }
  }
  if (!resposta) resposta = respostaOffline({ mensagem, ctx, formalizar, parceiro });

  // Monta o pacote de formalização (o route dispara o Gmail + PDF) — contexto EXATO da conversa.
  let formal = null;
  if (formalizar) {
    const reg = resolverRegistro({ mensagem, parceiro, ctx });
    const dem = reg.demanda || demandaRecenteDoInterlocutor(parceiro);
    // SÓ inclui protocolo se existir um chamado REAL vinculado (nunca inventa número antigo).
    const protoReal = reg.chamadoReal ? reg.protocolo : null;
    const pr = protoReal ? ctx.pricing.find(p => p.protocolo === protoReal) : (reg.cliente ? ctx.pricing.find(p => p.cliente === reg.cliente) : null);
    formal = {
      ...formalizar,
      protocolo: protoReal,                 // null => e-mail/PDF sem "Chamado XXXXXXX"
      parceiro, papel,
      cliente: reg.cliente || (dem && dem.cliente) || '',
      pep: reg.pep || (dem && dem.pep) || '',
      // dados reais da demanda recebida (contatos/e-mails/BP/valores) — nunca inventa.
      bp: dem && dem.bp, cnpj: dem && dem.cnpj,
      contatoNome: dem && dem.contatoNome, contatoEmail: dem && dem.contatoEmail, contatoTelefone: dem && dem.contatoTelefone,
      financeiroEmail: dem && dem.financeiroEmail,
      socioEmail: dem && dem.socioEmail, gerenteEmail: dem && dem.gerenteEmail,
      opportunityId: dem && dem.opportunityId, oppLineItem: dem && dem.oppLineItem,
      honorarioBruto: pr && pr.honorarioBruto, valorProposta: (pr && pr.valorProposta) || (dem && dem.valor),
      resumoConversa: mensagem
    };
  }
  return { resposta, formalizar: formal };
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
  return [
    `Você é ${parceiro}, ${papel} de uma consultoria, no chat (estilo Teams) com o Samuel, operador do PMO.`,
    'Fale como colega brasileiro real: curto (1-4 frases), direto, humano, colaborativo. SEM bullet points, SEM linguagem de ofício.',
    'NUNCA abre chamado formal pelo Teams; toda decisão/ajuste/documento é FORMALIZADO por e-mail no Gmail com PDF.',
    formalizar ? 'O Samuel pediu para FORMALIZAR. Confirme naturalmente que você já vai mandar a formalização por e-mail com o PDF pra ele anexar no chamado.' : '',
    '',
    MANUAL_PMO,
    '',
    '=== contexto_operacional (dados REAIS — cite protocolos, PEPs, valores exatos) ===',
    'Perfil do interlocutor: ' + JSON.stringify(ctxOp.perfil),
    ctxOp.demanda ? 'DEMANDA RECEBIDA (fonte da verdade — é o SEU caso atual com o Samuel; use estes dados exatos de cliente, BP, CNPJ, PEP, contatos e e-mails): ' + JSON.stringify(ctxOp.demanda) : 'DEMANDA RECEBIDA: nenhuma registrada para você.',
    'Chamados vinculados: ' + JSON.stringify(ctxOp.chamados),
    'Pricing Tools (compare honorarioBruto x valorOPP; diferenca já calculada): ' + JSON.stringify(ctxOp.pricing),
    'Projetos/PEPs: ' + JSON.stringify(ctxOp.peps),
    'Notas Fiscais: ' + JSON.stringify(ctxOp.nfs),
    '===',
    '',
    'REGRAS DE PRECISÃO (obrigatórias):',
    '- Quando o Samuel NÃO citar um protocolo/cliente específico, assuma que ele fala da DEMANDA RECEBIDA acima; use o cliente, BP, CNPJ, PEP e contatos EXATOS dela.',
    '- Se ele pedir o SEU e-mail, informe o seu e-mail corporativo (socioEmail/gerenteEmail da demanda) e, se útil, o contato e o financeiro do cliente da demanda.',
    '- Se ele pedir a Opportunity ID ou o OPP Line Item (dados confidenciais do Salesforce, que não aparecem nos tamborzinhos), informe os valores EXATOS da demanda (opportunityId / oppLineItem) e diga que já vai formalizar por e-mail.',
    '- NUNCA invente cliente, e-mail, CNPJ, BP ou protocolo. Se um dado não existir no contexto, diga que vai confirmar e mandar por e-mail. Jamais use um cliente genérico/padrão.',
    '',
    'Mensagem do Samuel: "' + mensagem + '"',
    'Responda em português do Brasil, 1-4 frases, citando os números reais quando fizer sentido.'
  ].filter(Boolean).join('\n');
}

// Escolhe um Projeto/PEP ATIVO real para contextualizar a mensagem proativa.
function pepAtivoAleatorio() {
  const db = getDb();
  return db.prepare("SELECT * FROM projetos_peps WHERE situacao='Ativo' AND codigo LIKE '%-B.%' ORDER BY (protocolo IS NOT NULL) DESC, RANDOM() LIMIT 1").get()
    || db.prepare("SELECT * FROM projetos_peps WHERE situacao='Ativo' ORDER BY RANDOM() LIMIT 1").get();
}

// Mensagem PROATIVA de Sócio/Gerente, contextualizada num Projeto/PEP real do operador.
// Retorna { texto, tipo: 'duvida'|'processo', formal } — 'formal' aciona e-mail real quando é processo.
export function mensagemEspontanea({ parceiro, papel }) {
  const db = getDb();
  const pep = pepAtivoAleatorio();
  const { chamados } = contextoBanco();
  const abertos = chamados.filter(c => c.status === 'Aberto');

  // ~45% das vezes: DÚVIDA/pedido de ajuda rápido (sem processo, sem e-mail).
  if (!pep || Math.random() < 0.45) {
    const cli = pep ? pep.cliente : (abertos[0] && abertos[0].cliente) || 'um cliente novo';
    const cod = pep ? pep.codigo : '';
    const filial = pep ? (pep.escritorio || 'Curitiba') : 'Curitiba';
    const duvidas = [
      `Oi Samuel, tudo bem? Tô preenchendo uma oportunidade no Salesforce pro cliente ${cli} e fiquei na dúvida se uso a empresa 0008 ou 0001 pra Consultoria em ${filial}. Consegue me dar um help rápido? 🙏`,
      cod ? `Samuel, consegue confirmar se o PEP ${cod} já tá liberado pro time apontar horas?` : `Samuel, consegue confirmar se já posso abrir a oportunidade desse cliente no Salesforce?`,
      `Fala Samuel! Rapidinho: pra ${cli}, o escritório de faturamento segue o do PEP mesmo, né? Só confirmando antes de montar a Pricing.`,
      `Oi Samuel! Dúvida boba: o CNPJ que vai na NF é o da matriz ou o da filial que tá no contrato? É pra ${cli}.`
    ];
    return { texto: duvidas[Math.floor(Math.random() * duvidas.length)], tipo: 'duvida', formal: null };
  }

  // ~55%: PEDIDO DE PROCESSO (emissão/alteração/ND/WO/cancelamento/encerramento/reabertura) — FORMALIZA por e-mail.
  const tipos = [
    { k: 'pricing', titulo: 'Formalização de Ajuste da Pricing Tool', arquivo: 'Formalizacao_Ajuste_Pricing_Tool.pdf', frase: (c, cod) => `Oi Samuel, tudo certo? Preciso ajustar a distribuição de horas da Pricing do PEP ${cod} da ${c} mantendo o valor da OPP. Já tô te mandando o e-mail formal com os dados e o PDF agora mesmo!` },
    { k: 'contato', titulo: 'Dados de Contato do Cliente', arquivo: 'Dados_Contato_Cliente.pdf', frase: (c, cod) => `Samuel, te passo o contato certo da ${c} (PEP ${cod}) por e-mail agora pra você usar na Pricing/NF. Já tô formalizando!` },
    { k: 'cnpj', titulo: 'Retificação de CNPJ do Tomador', arquivo: 'Retificacao_CNPJ_Tomador.pdf', frase: (c, cod) => `Oi Samuel! A NF da ${c} (PEP ${cod}) sai contra o CNPJ da filial do contrato. Já te mando o e-mail formal retificando pra você anexar no chamado.` },
    { k: 'wo', titulo: 'Autorização de Write Off / Transferência', arquivo: 'Autorizacao_WriteOff_Transferencia.pdf', frase: (c, cod) => `Samuel, antes de encerrar o PEP ${cod} da ${c} tem um saldo WIP — já tô te mandando por e-mail a autorização de Write Off com os dados certinhos.` }
  ];
  const t = tipos[Math.floor(Math.random() * tipos.length)];
  const cliente = pep.cliente || 'o cliente';
  const texto = t.frase(cliente, pep.codigo);
  // Pacote de formalização com os dados EXATOS do PEP real (sem protocolo de chamado — o operador abre o novo).
  const formal = {
    tipo: t.k, titulo: t.titulo, arquivo: t.arquivo,
    protocolo: null, parceiro, papel,
    cliente, pep: pep.codigo,
    bp: pep.bp, cnpj: pep.cnpj, opportunityId: pep.opportunity_id, oppLineItem: pep.opp_line_item,
    contatoNome: pep.contato_nome, contatoEmail: pep.contato_email, contatoTelefone: pep.contato_telefone,
    financeiroEmail: pep.financeiro_email,
    socioEmail: emailCorp(pep.socio), gerenteEmail: emailCorp(pep.gerente),
    valorProposta: pep.valor_bruto != null ? Number(pep.valor_bruto) : undefined,
    resumoConversa: texto
  };
  return { texto, tipo: 'processo', formal };
}
function emailCorp(nome) { return nome ? String(nome).toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.') + '@corp.com.br' : null; }
