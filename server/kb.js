import { getDb } from './db.js';

export function seedKb() {
  const db = getDb();
  const count = db.prepare('SELECT COUNT(*) c FROM kb_artigos').get().c;
  if (count > 0) return;
  const ins = db.prepare('INSERT INTO kb_artigos (slug,titulo,palavras_chave,conteudo,ordem) VALUES (?,?,?,?,?)');
  for (const a of ARTIGOS) ins.run(a.slug, a.titulo, a.palavras_chave, a.conteudo, a.ordem);
}

const ARTIGOS = [
  {
    slug: 'guia-pricing-tool',
    titulo: 'Guia Completo de Preenchimento da Pricing Tool',
    palavras_chave: 'pricing tool honorários parcelas opportunity id pep distribuição de horas faturamento',
    ordem: 1,
    conteudo: `
<h2>Guia Completo de Preenchimento da Pricing Tool</h2>
<nav class="kb-index"><strong>Índice</strong>
<ol>
<li><a href="#quando">Quando usar a Pricing Tool</a></li>
<li><a href="#p1">Passo 1 – Dados da PwC</a></li>
<li><a href="#p2">Passo 2 – Dados do Cliente</a></li>
<li><a href="#p3">Passo 3 – Dados do Projeto</a></li>
<li><a href="#p4">Passo 4 – Dados do Elemento PEP</a></li>
<li><a href="#p5">Passo 5 – Distribuição de Horas</a></li>
<li><a href="#p6">Passo 6 – Faturamento e Recebimento (Parcelas)</a></li>
<li><a href="#check">Checklist de Conferência</a></li>
</ol></nav>

<h3 id="quando">Quando usar a Pricing Tool</h3>
<p>Obrigatória antes ou junto aos chamados de <b>01 (Elaboração de Propostas)</b>, <b>02 (Abertura de Projeto Cobrável)</b> e <b>03 (Abertura de PEP Apoio)</b>.</p>

<h3 id="p1">Passo 1 – Dados da PwC</h3>
<p>Selecione <code>LoS</code> (ex.: <b>TAX</b>), <code>SubLoS</code> (ex.: <b>TAX TAXES</b>), <code>Business Unit</code> (ex.: <b>Tax Consulting</b>), <code>Empresa Contratada</code> (<b>0008 - PricewaterhouseCoopers Serv...</b>) e <code>Escritório Contratado</code>.</p>

<h3 id="p2">Passo 2 – Dados do Cliente</h3>
<p>Preencha <code>Cliente PwC Brasil</code> e <code>Cliente Network (BP, Nome)</code>. Em <i>Cliente Network é o mesmo?</i> marque <b>Sim</b> quando o cliente contratante e o da rede forem a mesma entidade. Preencha <code>Município Pagador</code>, <code>Inter-territory?</code>, <code>Grupo Econômico</code>, <code>Código/Descrição da Indústria</code> e os 4 campos separados de contato (<code>Nome do contato</code>, <code>E-mail do contato</code>, <code>Email Contas a Pagar</code>, <code>Telefone Contas a Pagar</code>).</p>

<h3 id="p3">Passo 3 – Dados do Projeto</h3>
<ul>
<li><b>PEP apoio negociado posterior ao principal ativo?</b> — <code>Não</code> para projeto novo; <code>Sim</code> apenas ao abrir PEP Apoio para um projeto já existente (libera o campo <code>Código do projeto principal</code>).</li>
<li><b>Opportunity ID (18 caracteres)</b> — localize na ficha do Salesforce (<code>Oportunidade_Salesforce.pdf</code>) enviada pelo Gerente/Sócio por e-mail.</li>
<li><b>Chamado BS Finanças</b> — digite o número de 7 dígitos do protocolo (ex.: <code>2566660</code>). O sistema vincula a Pricing Tool ao chamado automaticamente ao <code>Salvar Rascunho</code> ou <code>Enviar para aprovação</code>.</li>
<li><b>Perfil do projeto</b> — <code>PC</code> (Projeto Cobrável, gera receita) ou <code>PI</code> (Projeto Interno). Confira <code>Overrun</code>, <code>Despesas incluídas?</code>, <code>Impostos incluídos?</code> e <code>Valor da proposta</code>.</li>
</ul>

<h3 id="p4">Passo 4 – Dados do Elemento PEP</h3>
<p>Preencha <code>Fiscal Year</code>, <code>Centro de custo</code>, <code>Nome do PEP</code>, <code>Produto</code>, <code>Sub type job</code> e <code>OPP Line Item</code> (extraído do PDF do Salesforce). Use <b>+ Adicionar um elemento PEP</b> quando houver divisão entre áreas/sócios.</p>

<h3 id="p5">Passo 5 – Distribuição de Horas</h3>
<p>Lance as horas estimadas por categoria (<code>Partner</code> até <code>Intern/Aprendiz</code>). O sistema calcula <code>Custo CEM (R$)</code> e <code>Preço sugerido (R$)</code> automaticamente. Confira a <code>Taxa média do projeto</code> = Honorário Bruto ÷ Total de Horas.</p>

<h3 id="p6">Passo 6 – Faturamento e Recebimento (Parcelas)</h3>
<p>Configure prazo de pagamento, moeda (<code>BRL</code>, <code>USD</code>, <code>EUR</code> + câmbio), atrelamento à entrega e risco sacado. Use <b>⚡ Gerar Parcelas Automaticamente</b> para montar o cronograma, garantindo que a soma feche exatamente em <b>100,00%</b> do Honorário Bruto.</p>

<h3 id="check">Checklist de Conferência Antes de Enviar</h3>
<ul>
<li>☐ Dados da PwC completos (LoS, SubLoS, BU, Empresa, Escritório).</li>
<li>☐ Opportunity ID com 18 caracteres válido.</li>
<li>☐ Chamado BS Finanças (7 dígitos) vinculado com selo verde.</li>
<li>☐ Ao menos 1 Elemento PEP preenchido com OPP Line Item.</li>
<li>☐ Distribuição de horas lançada e Taxa média coerente.</li>
<li>☐ Parcelas somando 100,00% do Honorário Bruto.</li>
</ul>
`
  },
  {
    slug: 'abertura-chamado',
    titulo: 'Como abrir um chamado na Central (passo a passo)',
    palavras_chave: 'novo chamado protocolo caminho severidade sla 10 minutos',
    ordem: 2,
    conteudo: `
<h2>Como abrir um chamado</h2>
<p>A abertura é <b>100% manual</b>: o operador lê a demanda recebida no Gmail e preenche o chamado.</p>
<ol>
<li>Clique em <b>Novo Chamado</b>. O protocolo de 7 dígitos é exibido (ex.: <code>2566660</code>).</li>
<li>Selecione <b>Produto</b>, <b>Processo</b> e <b>Módulo</b>.</li>
<li>Na lupa 🔍 de <b>Caminho</b>, escolha o caminho (a árvore é filtrada pelos seletores superiores).</li>
<li>Confirme para abrir o <b>formulário modal específico</b> do serviço.</li>
<li>O <b>Vencimento</b> é calculado automaticamente: +10 minutos (SLA de tolerância).</li>
<li>Preencha, anexe os PDFs da demanda e clique em <b>✔ Confirmar</b>.</li>
</ol>
`
  },
  {
    slug: 'nfse-jacarei',
    titulo: 'NFS-e: emissão automática e cancelamento',
    palavras_chave: 'nfse nota fiscal emissão cancelamento carimbo série e iss prefeitura filial',
    ordem: 3,
    conteudo: `
<h2>NFS-e (Prefeitura do município da filial emissora)</h2>
<p>O <b>Prestador</b> e a <b>Prefeitura</b> no cabeçalho são preenchidos dinamicamente com a <b>empresa e a filial onde o Projeto/PEP foi aberto</b> (ex.: se o projeto foi aberto em Curitiba, a nota sai pela Prefeitura de Curitiba - PR).</p>
<p>Nos serviços <b>06 (Emissão de NF)</b> e <b>07 (ND)</b>, ao clicar em <b>Confirmar Conclusão</b> o sistema gera o número sequencial (ex.: <code>0000143 - Série E</code>) e monta o PDF oficial — <b>sem digitação manual</b>.</p>
<p>No serviço <b>09 (Cancelamento)</b>, o sistema sobrepõe o carimbo diagonal vermelho <b>NOTA FISCAL CANCELADA</b> com protocolo, data/hora e aprovador.</p>
<p><b>Alerta de ISS:</b> se a data de emissão for de mês anterior ao atual, o cancelamento exige processo administrativo para restituição de ISS.</p>
`
  }
];
