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
  return { chamados, pricing, peps };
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

  return { perfil, chamados, pricing, peps, nfs };
}

function acharProtocolo(texto, chamados) {
  const m = String(texto).match(/\b(25\d{5})\b/);
  if (m) return chamados.find(c => c.protocolo === m[1]) || { protocolo: m[1] };
  return null;
}
function brl(v) { return 'R$ ' + (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 }); }
function primeiroNome(nome) { return String(nome || '').split(' ')[0]; }

// Detecta a INTENÇÃO de formalizar por e-mail e o TIPO de documento (para disparar o Gmail).
function detectarFormalizacao(mensagem) {
  const m = String(mensagem).toLowerCase();
  const pediuFormalizar = /formaliz|por e-?mail|manda.*e-?mail|envia.*e-?mail|autoriza.*e-?mail|документ|documenta/.test(m)
    || /me manda|me envia|pode mandar|pode enviar/.test(m);
  if (!pediuFormalizar) return null;
  if (/pricing|hora|rate|distribu/.test(m)) return { tipo: 'pricing', titulo: 'Formalização de Ajuste da Pricing Tool', arquivo: 'Formalizacao_Ajuste_Pricing_Tool.pdf' };
  if (/\bpo\b|pedido de compra|purchase/.test(m)) return { tipo: 'po', titulo: 'Pedido de Compra (PO) do Cliente', arquivo: 'Pedido_Compra_PO_Cliente.pdf' };
  if (/cancel|tax controller/.test(m)) return { tipo: 'cancelamento', titulo: 'Aprovação de Cancelamento (Tax Controller)', arquivo: 'Aprovacao_Cancelamento_Tax_Controller.pdf' };
  if (/aceite/.test(m)) return { tipo: 'aceite', titulo: 'Aceite Formal do Cliente', arquivo: 'Aceite_Formal_Cliente.pdf' };
  if (/risk|acceptance/.test(m)) return { tipo: 'risk', titulo: 'Acceptance Summary / Risk Aprovado', arquivo: 'Acceptance_Summary_Aprovada.pdf' };
  if (/parcela|prazo|pagamento/.test(m)) return { tipo: 'parcelas', titulo: 'Ajuste de Parcelas / Prazo de Pagamento', arquivo: 'Formalizacao_Ajuste_Parcelas.pdf' };
  if (/write ?off|\bwo\b|transfer/.test(m)) return { tipo: 'wo', titulo: 'Autorização de Write Off / Transferência', arquivo: 'Autorizacao_WriteOff_Transferencia.pdf' };
  return { tipo: 'generico', titulo: 'Formalização de Decisão (PMO)', arquivo: 'Formalizacao_Decisao_PMO.pdf' };
}

// Resposta offline (sem Gemini) — humanizada e tecnicamente coerente com as regras PMO.
function respostaOffline({ mensagem, ctx, formalizar }) {
  const msg = String(mensagem).toLowerCase();
  const ch = acharProtocolo(mensagem, ctx.chamados);
  const extra = ch && ch.cliente ? ` (${ch.cliente})` : '';

  // Pediu explicitamente para formalizar por e-mail -> confirma a formalização.
  if (formalizar) {
    return `Combinado, Samuel${ch ? ' (chamado ' + ch.protocolo + ')' : ''}! Já vou te mandar a formalização por e-mail agora com o PDF pra você anexar no chamado. 👍`;
  }

  // Divergência de horas da Pricing x valor da OPP.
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
  if (/obrigad|valeu|agrade/.test(msg)) return `Imagina, disponível sempre! 😄`;
  if (/bom dia|boa tarde|boa noite|tudo bem|tudo certo|^oi|^olá|^ola/.test(msg)) return `Oi Samuel, tudo certo por aí? Precisa de algo em algum chamado?`;
  return `Beleza, Samuel! Pode deixar comigo. Se for algo que precise ficar registrado, eu te formalizo por e-mail. 😉`;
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
  if (!resposta) resposta = respostaOffline({ mensagem, ctx, formalizar });

  // Monta o pacote de formalização (o route dispara o Gmail + PDF).
  let formal = null;
  if (formalizar) {
    const proto = ch ? ch.protocolo : (ctx.chamados[0] && ctx.chamados[0].protocolo) || null;
    const chamado = ch || ctx.chamados.find(c => c.protocolo === proto) || null;
    const pr = ctx.pricing.find(p => p.protocolo === proto) || ctx.pricing[0] || null;
    formal = {
      ...formalizar, protocolo: proto, parceiro, papel,
      cliente: (chamado && chamado.cliente) || (pr && pr.cliente) || '',
      pep: (chamado && chamado.pep) || '',
      honorarioBruto: pr && pr.honorarioBruto, valorProposta: pr && pr.valorProposta,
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
    'Chamados vinculados: ' + JSON.stringify(ctxOp.chamados),
    'Pricing Tools (compare honorarioBruto x valorOPP; diferenca já calculada): ' + JSON.stringify(ctxOp.pricing),
    'Projetos/PEPs: ' + JSON.stringify(ctxOp.peps),
    'Notas Fiscais: ' + JSON.stringify(ctxOp.nfs),
    '===',
    '',
    'Mensagem do Samuel: "' + mensagem + '"',
    'Responda em português do Brasil, 1-4 frases, citando os números reais quando fizer sentido.'
  ].filter(Boolean).join('\n');
}

export function mensagemEspontanea({ parceiro, papel }) {
  const { chamados } = contextoBanco();
  const abertos = chamados.filter(c => c.status === 'Aberto');
  if (!abertos.length) return null;
  const ch = abertos[Math.floor(Math.random() * abertos.length)];
  const extra = ch.cliente ? ` da ${ch.cliente}` : '';
  const motivos = ['o cliente precisa da NF ainda hoje', 'é fechamento de mês', 'a janela de cancelamento da Prefeitura expira hoje', 'o cliente tá segurando o pagamento até sair isso'];
  const motivo = motivos[Math.floor(Math.random() * motivos.length)];
  const opcoes = [
    `Oi Samuel, tudo bem? Consegue priorizar o ${ch.protocolo}${extra}? ${motivo.charAt(0).toUpperCase() + motivo.slice(1)}. 🙏`,
    `Opa Samuel! Acabei de subir o documento que faltava no ${ch.protocolo}${extra}, pode seguir. Valeu!`,
    `Samuel, corre com o ${ch.protocolo}${extra} se puder — ${motivo}.`,
    `Fala Samuel! Muito obrigado pela agilidade no ${ch.protocolo}${extra}! 🙌`
  ];
  return opcoes[Math.floor(Math.random() * opcoes.length)];
}
