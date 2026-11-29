// Seed inicial do banco (idempotente): popula sócios/gerentes/clientes/projetos/PEPs
// usando APENAS as tabelas e colunas já existentes. Não altera schema nem rotas.
import { getDb } from './db.js';
import { CLIENTES, INDUSTRIAS, PROJETOS_SEED, pick, CENTROS_CUSTO } from './seed-data.js';
import { LIDERANCA, SOCIOS_LID, GERENTES_LID } from './lideranca-data.js';

const nowBR = () => new Date().toLocaleString('pt-BR');

// Popula a FONTE ÚNICA (colaboradores_lideranca) e sincroniza as tabelas legadas socios/gerentes
// com EXATAMENTE os mesmos nomes/e-mails/escritórios da planilha oficial (idempotente; corrige divergências).
export function seedPessoas() {
  const db = getDb();
  const insL = db.prepare(`INSERT INTO colaboradores_lideranca (nome,cargo,los,sub_los,escritorio,centro_custo,email)
    VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(nome) DO UPDATE SET cargo=excluded.cargo, los=excluded.los, sub_los=excluded.sub_los,
      escritorio=excluded.escritorio, centro_custo=excluded.centro_custo, email=excluded.email`);
  const upS = db.prepare(`INSERT INTO socios (nome,email,escritorio) VALUES (?,?,?)
    ON CONFLICT(nome) DO UPDATE SET email=excluded.email, escritorio=excluded.escritorio`);
  const upG = db.prepare(`INSERT INTO gerentes (nome,email,escritorio) VALUES (?,?,?)
    ON CONFLICT(nome) DO UPDATE SET email=excluded.email, escritorio=excluded.escritorio`);
  const tx = db.transaction(() => {
    LIDERANCA.forEach(p => {
      insL.run(p.nome, p.cargo, p.los, p.subLos, p.escritorio, p.centroCusto, p.email);
      if (p.cargo === 'Sócio') upS.run(p.nome, p.email, p.escritorio);
      else upG.run(p.nome, p.email, p.escritorio);
    });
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

  const nomesSoc = SOCIOS_LID.map(s => s.nome), nomesGer = GERENTES_LID.map(g => g.nome);
  const tx = db.transaction(() => {
    // Clientes (com sócio/gerente da base ÚNICA de liderança, para os tamborzinhos virem consistentes)
    CLIENTES.forEach((c) => {
      insCliente.run(c.nome, c.cnpj, c.grupo, pick(nomesSoc), pick(nomesGer), 'TAX', 'PWCSC São Paulo', nowBR());
    });

    // Projetos/PEPs iniciais com empresa + filial de abertura
    PROJETOS_SEED.forEach((p) => {
      const cli = pick(CLIENTES);
      const socio = pick(nomesSoc), gerente = pick(nomesGer);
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
