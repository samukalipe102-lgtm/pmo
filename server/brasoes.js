// Brasões OFICIAIS dos municípios para o cabeçalho da NFS-e.
// Ordem: assets/brasoes (embutidos no .exe) -> cache em userData/brasoes -> download do brasão
// oficial (Wikidata P94 / Wikimedia Commons, 6s de timeout) -> brasão institucional padrão (Armas Nacionais).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'brasoes');
let cacheDir = null;
const UA = 'PMO-Central-0800/1.0 (uso interno)';

const sem = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// cidade (normalizada) -> arquivo + textos oficiais do cabeçalho
const MUNICIPIOS = {
  'sao paulo': { arquivo: 'brasao_sp', prefeitura: 'PREFEITURA DO MUNICÍPIO DE SÃO PAULO', secretaria: 'SECRETARIA MUNICIPAL DA FAZENDA • SUBSECRETARIA DA RECEITA MUNICIPAL', logo: ['PREFEITURA DE', 'SÃO PAULO'] },
  'barueri': { arquivo: 'brasao_barueri', prefeitura: 'PREFEITURA MUNICIPAL DE BARUERI', secretaria: 'SECRETARIA DE FINANÇAS', logo: ['PREFEITURA DE', 'BARUERI'] },
  'rio de janeiro': { arquivo: 'brasao_rj', prefeitura: 'PREFEITURA DA CIDADE DO RIO DE JANEIRO', secretaria: 'SECRETARIA MUNICIPAL DE FAZENDA • NOTA CARIOCA', logo: ['PREFEITURA DO', 'RIO'] },
  'curitiba': { arquivo: 'brasao_curitiba', prefeitura: 'PREFEITURA MUNICIPAL DE CURITIBA', secretaria: 'SECRETARIA MUNICIPAL DE FINANÇAS', logo: ['PREFEITURA DE', 'CURITIBA'] },
  'belo horizonte': { arquivo: 'brasao_bh', prefeitura: 'PREFEITURA DE BELO HORIZONTE', secretaria: 'SECRETARIA MUNICIPAL DE FAZENDA • BHISS DIGITAL', logo: ['PREFEITURA DE', 'BELO HORIZONTE'] },
  'porto alegre': { arquivo: 'brasao_poa', prefeitura: 'PREFEITURA MUNICIPAL DE PORTO ALEGRE', secretaria: 'SECRETARIA MUNICIPAL DA FAZENDA • NOTA LEGAL', logo: ['PREFEITURA DE', 'PORTO ALEGRE'] },
  'brasilia': { arquivo: 'brasao_df', prefeitura: 'GOVERNO DO DISTRITO FEDERAL', secretaria: 'SECRETARIA DE ESTADO DE ECONOMIA DO DISTRITO FEDERAL', logo: ['GOVERNO DO', 'DISTRITO FEDERAL'] },
  'campinas': { arquivo: 'brasao_campinas', prefeitura: 'PREFEITURA MUNICIPAL DE CAMPINAS', secretaria: 'SECRETARIA MUNICIPAL DE FINANÇAS', logo: ['PREFEITURA DE', 'CAMPINAS'] },
  'florianopolis': { arquivo: 'brasao_florianopolis', prefeitura: 'PREFEITURA MUNICIPAL DE FLORIANÓPOLIS', secretaria: 'SECRETARIA MUNICIPAL DA FAZENDA', logo: ['PREFEITURA DE', 'FLORIANÓPOLIS'] },
  'salvador': { arquivo: 'brasao_salvador', prefeitura: 'PREFEITURA MUNICIPAL DO SALVADOR', secretaria: 'SECRETARIA MUNICIPAL DA FAZENDA', logo: ['PREFEITURA DE', 'SALVADOR'] },
  'recife': { arquivo: 'brasao_recife', prefeitura: 'PREFEITURA DO RECIFE', secretaria: 'SECRETARIA DE FINANÇAS', logo: ['PREFEITURA DO', 'RECIFE'] },
  'ribeirao preto': { arquivo: 'brasao_ribeirao_preto', prefeitura: 'PREFEITURA MUNICIPAL DE RIBEIRÃO PRETO', secretaria: 'SECRETARIA MUNICIPAL DA FAZENDA', logo: ['PREFEITURA DE', 'RIBEIRÃO PRETO'] },
  'sorocaba': { arquivo: 'brasao_sorocaba', prefeitura: 'PREFEITURA MUNICIPAL DE SOROCABA', secretaria: 'SECRETARIA DA FAZENDA', logo: ['PREFEITURA DE', 'SOROCABA'] },
  'sao jose dos campos': { arquivo: 'brasao_sjc', prefeitura: 'PREFEITURA MUNICIPAL DE SÃO JOSÉ DOS CAMPOS', secretaria: 'SECRETARIA DA FAZENDA', logo: ['PREFEITURA DE', 'SÃO JOSÉ DOS CAMPOS'] },
  'maringa': { arquivo: 'brasao_maringa', prefeitura: 'PREFEITURA DO MUNICÍPIO DE MARINGÁ', secretaria: 'SECRETARIA MUNICIPAL DA FAZENDA', logo: ['PREFEITURA DE', 'MARINGÁ'] },
  'goiania': { arquivo: 'brasao_goiania', prefeitura: 'PREFEITURA DE GOIÂNIA', secretaria: 'SECRETARIA MUNICIPAL DE FINANÇAS', logo: ['PREFEITURA DE', 'GOIÂNIA'] }
};

export function initBrasoes(userDataPath) {
  cacheDir = path.join(userDataPath || path.join(process.cwd(), 'data'), 'brasoes');
  try { fs.mkdirSync(cacheDir, { recursive: true }); } catch (_) {}
}

const ler = (f) => { try { return fs.existsSync(f) ? fs.readFileSync(f) : null; } catch (_) { return null; } };
const ehPng = (b) => b && b.length > 8 && b.slice(1, 4).toString() === 'PNG';

async function getJson(url, ms) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: ac.signal }); return r.ok ? await r.json() : null; } finally { clearTimeout(t); }
}
// Busca o brasão oficial (P94) de um município brasileiro ainda não embutido.
async function baixarOficial(cidade) {
  try {
    const s = await getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(cidade)}&language=pt&limit=8&format=json`, 6000);
    for (const c of (s && s.search) || []) {
      const e = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${c.id}&props=claims&format=json`, 6000);
      const cl = e && e.entities[c.id].claims;
      const br = cl && (cl.P17 || []).some(x => x.mainsnak.datavalue && x.mainsnak.datavalue.value.id === 'Q155');
      const mun = cl && (cl.P31 || []).some(x => x.mainsnak.datavalue && x.mainsnak.datavalue.value.id === 'Q3184121');
      if (!br || !mun || !cl.P94) continue;
      const arq = cl.P94[0].mainsnak.datavalue.value;
      const ii = await getJson(`https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent('File:' + arq)}&prop=imageinfo&iiprop=url&iiurlwidth=320&format=json`, 6000);
      const url = ii && Object.values(ii.query.pages)[0].imageinfo[0].thumburl;
      if (!url) return null;
      const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 8000);
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: ac.signal }); clearTimeout(t);
      const buf = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
      return ehPng(buf) ? buf : null;
    }
  } catch (_) { /* offline */ }
  return null;
}

// Devolve { imagem: Buffer PNG, dataUri, prefeitura, secretaria, logo[], origem }
export async function cabecalhoMunicipio(cidade, uf) {
  const key = sem(cidade);
  const m = MUNICIPIOS[key];
  const nomeUp = String(cidade || '').toUpperCase();
  const info = m || { prefeitura: 'PREFEITURA MUNICIPAL DE ' + nomeUp, secretaria: 'SECRETARIA MUNICIPAL DA FAZENDA', logo: ['PREFEITURA DE', nomeUp] };
  let img = null, origem = 'padrao';
  if (m) { img = ler(path.join(ASSETS, m.arquivo + '.png')); if (img) origem = 'local'; }
  const slug = 'brasao_' + key.replace(/[^a-z0-9]+/g, '_');
  if (!img && cacheDir) { img = ler(path.join(cacheDir, slug + '.png')); if (img) origem = 'cache'; }
  if (!img && key) {
    img = await baixarOficial(cidade);
    if (img) { origem = 'download'; try { if (cacheDir) fs.writeFileSync(path.join(cacheDir, slug + '.png'), img); } catch (_) {} }
  }
  if (!img) { img = ler(path.join(ASSETS, 'brasao_padrao.png')); origem = 'padrao'; }
  return { ...info, imagem: img, dataUri: img ? 'data:image/png;base64,' + img.toString('base64') : null, origem, uf };
}
