// Seed inicial do banco (idempotente): popula sócios/gerentes/clientes/projetos/PEPs
// usando APENAS as tabelas e colunas já existentes. Não altera schema nem rotas.
import { getDb } from './db.js';
import { CLIENTES, INDUSTRIAS, SOCIOS, GERENTES, PROJETOS_SEED, pick, CENTROS_CUSTO } from './seed-data.js';

const nowBR = () => new Date().toLocaleString('pt-BR');

function emailCorp(nome) {
  return nome.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.') + '@corp.com.br';
}

// Garante SEMPRE que os 20 sócios e 20 gerentes estejam nas tabelas socios/gerentes
// (idempotente, roda em toda inicialização — catálogo fixo).
export function seedPessoas() {
  const db = getDb();
  const insS = db.prepare('INSERT OR IGNORE INTO socios (nome,email,escritorio) VALUES (?,?,?)');
  const insG = db.prepare('INSERT OR IGNORE INTO gerentes (nome,email,escritorio) VALUES (?,?,?)');
  const tx = db.transaction(() => {
    SOCIOS.forEach(n => insS.run(n, emailCorp(n), 'PWCSC São Paulo'));
    GERENTES.forEach(n => insG.run(n, emailCorp(n), 'PWCSC São Paulo'));
  });
  tx();
}

export function seedBase() {
  const db = getDb();
  seedPessoas(); // catálogo fixo de pessoas sempre garantido
  const jaTem = db.prepare('SELECT COUNT(*) c FROM projetos_peps').get().c;
  if (jaTem > 0) return; // já populado (não duplica)

  const insCliente = db.prepare(`INSERT OR IGNORE INTO clientes (nome,cnpj,grupo_economico,socio,gerente,los,escritorio,criado_em)
    VALUES (?,?,?,?,?,?,?,?)`);
  const insPep = db.prepare(`INSERT OR IGNORE INTO projetos_peps (codigo,tipo,projeto_pai,cliente,socio,gerente,centro_custo,escritorio,empresa,los,situacao,protocolo,criado_em)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);

  const tx = db.transaction(() => {
    // Clientes (com sócio/gerente associados para os tamborzinhos virem completos)
    CLIENTES.forEach((c) => {
      insCliente.run(c.nome, c.cnpj, c.grupo, pick(SOCIOS), pick(GERENTES), 'TAX', 'PWCSC São Paulo', nowBR());
    });

    // Projetos/PEPs iniciais com empresa + filial de abertura
    PROJETOS_SEED.forEach((p) => {
      const cli = pick(CLIENTES);
      const socio = pick(SOCIOS), gerente = pick(GERENTES);
      insPep.run(p.projeto, 'projeto', null, cli.nome, socio, gerente, pick(CENTROS_CUSTO), p.filial, p.empresa, 'TAX', 'Ativo', null, nowBR());
      insPep.run(p.pep, 'pep_principal', p.projeto, cli.nome, socio, gerente, pick(CENTROS_CUSTO), p.filial, p.empresa, 'TAX', 'Ativo', null, nowBR());
    });
  });
  tx();
}

// Garante que um cliente/sócio/gerente de uma demanda esteja na base (auto-cadastro contínuo).
export function garantirCliente(c) {
  const db = getDb();
  if (!c || !c.nome) return;
  const ex = db.prepare('SELECT id FROM clientes WHERE nome = ?').get(c.nome);
  if (!ex) {
    db.prepare(`INSERT INTO clientes (nome,cnpj,grupo_economico,socio,gerente,los,escritorio,criado_em)
      VALUES (?,?,?,?,?,?,?,?)`).run(c.nome, c.cnpj || null, c.grupo || null, c.socio || null, c.gerente || null, c.los || 'TAX', c.escritorio || 'PWCSC São Paulo', nowBR());
  }
}
