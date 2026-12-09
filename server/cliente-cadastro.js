// Lookup ÚNICO do cadastro do cliente (tabela clientes) por BP ou nome, usado para completar
// PDFs, planilhas e a NFS-e. Só preenche campos vazios; nunca sobrescreve o que veio do chamado.
import { getDb } from './db.js';

const vazio = (v) => v == null || String(v).trim() === '' || String(v).trim() === '—' || String(v).trim() === '-';

export function buscarCliente({ nome, bp } = {}) {
  const db = getDb();
  const b = String(bp || '').replace(/\D/g, '').slice(-5);
  let c = null;
  if (b) c = db.prepare('SELECT * FROM clientes WHERE bp=?').get(b);
  if (!c && nome) {
    const n = String(nome).replace(/^\(?\d{3,7}\s*[-,]\s*/, '').replace(/\)$/, '').trim();
    c = db.prepare('SELECT * FROM clientes WHERE lower(nome)=lower(?)').get(n);
  }
  return c || null;
}

// Completa um objeto de dados (form_data / ctx) com o cadastro do cliente.
export function completarComCliente(o) {
  if (!o) return o;
  const c = buscarCliente({ nome: o.cliente || o.clientePwcBrasil || o.razaoSocial, bp: o.bpCliente || o.bp || o.numeroCliente });
  if (!c) return o;
  const set = (k, v) => { if (vazio(o[k]) && !vazio(v)) o[k] = v; };
  set('cliente', c.nome);
  set('bpCliente', c.bp); set('cnpj', c.cnpj);
  set('grupoEconomico', c.grupo_economico); set('numeroGrupoEconomico', c.numero_grupo_economico);
  set('industriaCod', c.industria_cod); set('industriaDesc', c.industria_desc);
  set('contatoNome', c.contato_nome); set('contatoEmail', c.contato_email);
  set('apNome', c.ap_nome); set('apEmail', c.ap_email); set('apTelefone', c.ap_telefone);
  set('municipioPagador', c.municipio_pagador); set('municipioCliente', c.municipio_pagador);
  set('enderecoCliente', [c.endereco, c.cep ? 'CEP: ' + c.cep : ''].filter(Boolean).join(' - '));
  set('inscricaoMunicipalCliente', c.inscricao_municipal);
  return o;
}

// Bloco TOMADOR da NFS-e (dados do cadastro + fallback do chamado).
export function tomadorNfse(f) {
  const c = buscarCliente({ nome: f.cliente, bp: f.bpCliente || f.bp || f.numeroCliente }) || {};
  const nome = c.nome || f.cliente || '';
  const bp = c.bp || String(f.bpCliente || f.bp || '').replace(/\D/g, '').slice(-5);
  const mun = c.municipio_pagador || f.municipioCliente || f.municipioPagador || '';
  return {
    nome: nome ? nome.toUpperCase() + (bp ? ` (BP: ${bp})` : '') : '',
    cnpj: c.cnpj || f.cnpj || '',
    im: c.inscricao_municipal || f.inscricaoMunicipalCliente || '',
    email: c.ap_email || f.apEmail || f.contatoEmail || '',
    endereco: ([c.endereco, c.cep ? 'CEP: ' + c.cep : ''].filter(Boolean).join(' - ') || f.enderecoCliente || '').toUpperCase(),
    municipio: String(mun).toUpperCase()
  };
}
