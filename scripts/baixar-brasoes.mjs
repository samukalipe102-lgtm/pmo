// Baixa os brasões OFICIAIS dos municípios dos escritórios PwC (Wikidata P94 -> Wikimedia Commons)
// para assets/brasoes/, gerando PNG (renderizado pelo Commons) + CREDITOS.md com autor/licença.
// Uso: node scripts/baixar-brasoes.mjs   (só é necessário na implementação; o .exe usa os arquivos locais)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'brasoes');
const UA = 'PMO-Central-0800/1.0 (uso interno; contato samuelfilipesouzas@gmail.com)';
fs.mkdirSync(OUT, { recursive: true });

// arquivo -> busca no Wikidata (rótulo exato + UF para desambiguar)
const MUNICIPIOS = [
  ['brasao_sp', 'São Paulo', 'SP', 'Q174'],
  ['brasao_barueri', 'Barueri', 'SP'],
  ['brasao_rj', 'Rio de Janeiro', 'RJ', 'Q8678'],
  ['brasao_curitiba', 'Curitiba', 'PR', 'Q4361'],
  ['brasao_bh', 'Belo Horizonte', 'MG', 'Q42800'],
  ['brasao_poa', 'Porto Alegre', 'RS', 'Q40269'],
  ['brasao_df', 'Distrito Federal', 'DF', 'Q119158'],
  ['brasao_campinas', 'Campinas', 'SP'],
  ['brasao_florianopolis', 'Florianópolis', 'SC'],
  ['brasao_salvador', 'Salvador', 'BA', 'Q36947'],
  ['brasao_recife', 'Recife', 'PE', 'Q48344'],
  ['brasao_ribeirao_preto', 'Ribeirão Preto', 'SP'],
  ['brasao_sorocaba', 'Sorocaba', 'SP'],
  ['brasao_sjc', 'São José dos Campos', 'SP'],
  ['brasao_maringa', 'Maringá', 'PR'],
  ['brasao_goiania', 'Goiânia', 'GO'],
  // Fallback institucional: Armas Nacionais do Brasil
  ['brasao_padrao', 'Brasil', 'BR', 'Q155']
];

const j = async (url) => { const r = await fetch(url, { headers: { 'User-Agent': UA } }); if (!r.ok) throw new Error(r.status + ' ' + url); return r.json(); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function qidDe(nome, uf) {
  const s = await j(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(nome)}&language=pt&uselang=pt&limit=15&format=json`);
  for (const c of s.search) {
    const e = await j(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${c.id}&props=claims|descriptions&format=json`);
    const ent = e.entities[c.id];
    const pais = (ent.claims.P17 || []).some(x => x.mainsnak.datavalue && x.mainsnak.datavalue.value.id === 'Q155');
    const ehMunicipio = (ent.claims.P31 || []).some(x => x.mainsnak.datavalue && x.mainsnak.datavalue.value.id === 'Q3184121');
    if (pais && ehMunicipio && ent.claims.P94) return c.id;
  }
  throw new Error('Município não encontrado no Wikidata: ' + nome + '/' + uf);
}

const creditos = ['# Brasões oficiais dos municípios', '', 'Arquivos obtidos da Wikimedia Commons (propriedade P94 "brasão" do Wikidata), renderizados em PNG.', 'Símbolos oficiais municipais; licença/autor de cada arquivo conforme a página do Commons:', '', '| Arquivo | Município | Arquivo no Commons | Licença | Autor |', '|---|---|---|---|---|'];
const indice = {};
for (const [arq, nome, uf, qidFixo] of MUNICIPIOS) {
  try {
    const qid = qidFixo || await qidDe(nome, uf);
    const e = await j(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=claims&format=json`);
    const p94 = e.entities[qid].claims.P94;
    if (!p94) throw new Error('sem P94 em ' + qid);
    const arquivo = p94[0].mainsnak.datavalue.value;
    const info = await j(`https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent('File:' + arquivo)}&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=320&format=json`);
    const page = Object.values(info.query.pages)[0];
    const ii = page.imageinfo[0];
    const url = ii.thumburl || ii.url;
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!r.ok) throw new Error('download ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.slice(1, 4).toString() !== 'PNG') throw new Error('não é PNG: ' + url);
    fs.writeFileSync(path.join(OUT, arq + '.png'), buf);
    const meta = ii.extmetadata || {};
    const lic = (meta.LicenseShortName && meta.LicenseShortName.value) || '—';
    const autor = String((meta.Artist && meta.Artist.value) || '—').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
    creditos.push(`| ${arq}.png | ${nome} - ${uf} | [${arquivo}](${ii.descriptionurl}) | ${lic} | ${autor} |`);
    indice[arq] = { municipio: nome, uf, qid, arquivo, licenca: lic };
    console.log('ok', arq, qid, arquivo, buf.length + ' bytes', lic);
  } catch (err) { console.log('FALHA', arq, err.message); }
  await sleep(400);
}
fs.writeFileSync(path.join(OUT, 'CREDITOS.md'), creditos.join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'indice.json'), JSON.stringify(indice, null, 2));
