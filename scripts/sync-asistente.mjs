#!/usr/bin/env node
// Sincroniza el asistente con las páginas publicadas. Sin dependencias: solo Node.
// Uso, desde la raíz del repositorio:  node scripts/sync-asistente.mjs
//
// Reconstruye assets/assistant/content-index.json, site-data.js y agentic-map.json
// a partir de los HTML, y vuelve a insertar las etiquetas y los atributos agentic-*
// en cada página. Idempotente: se puede ejecutar después de cada publicación.

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const SITE = process.cwd();
const EP_DIR = path.join(SITE, 'episodios');
const OUT = path.join(SITE, 'assets/assistant');

const VOID = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
const decode = (s) => s
  .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(parseInt(d, 10)))
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í')
  .replace(/&oacute;/g, 'ó').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ')
  .replace(/&laquo;/g, '«').replace(/&raquo;/g, '»').replace(/&mdash;/g, '—').replace(/&middot;/g, '·');
const text = (html) => decode(String(html ?? '')
  .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, ' ')
  .replace(/<[^>]*>/g, ''))
  .replace(/\s+/g, ' ').trim();
const one = (html, re) => { const m = html.match(re); return m ? m[1] : ''; };
const all = (html, re) => { const out = []; let m; const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'); while ((m = r.exec(html))) out.push(m[1]); return out; };

// Bloques de primer nivel dentro de un contenedor, con su HTML interno.
function topLevel(html, wanted){
  const out = [];
  const re = /<(\/?)([a-zA-Z0-9]+)([^>]*?)(\/?)>/g;
  let m, depth = 0, current = null;
  while ((m = re.exec(html))){
    const closing = m[1] === '/', name = m[2].toLowerCase(), selfClose = m[4] === '/';
    if (!closing && !selfClose && !VOID.has(name)){
      if (depth === 0 && wanted.has(name) && !current) current = { tag: name, attrs: m[3], start: re.lastIndex };
      depth++;
    } else if (closing){
      depth--;
      if (depth === 0 && current && name === current.tag){
        current.inner = html.slice(current.start, m.index);
        out.push(current);
        current = null;
      }
    }
  }
  return out;
}

function articleHtml(html){
  const start = html.indexOf('<article class="article"');
  if (start < 0) return '';
  const openEnd = html.indexOf('>', start);
  if (openEnd < 0) return '';
  const end = html.indexOf('</article>', openEnd);
  return end < 0 ? html.slice(openEnd + 1) : html.slice(openEnd + 1, end);
}

function blocksFrom(article){
  const blocks = [];
  for (const node of topLevel(article, new Set(['h2','h3','p','div','ul','ol','blockquote']))){
    const cls = one(node.attrs, /class="([^"]*)"/) || '';
    if (node.tag === 'h2' || node.tag === 'h3'){
      const v = text(node.inner);
      if (v) blocks.push({ t: node.tag, v, id: one(node.attrs, /id="([^"]*)"/) || '' });
    } else if (node.tag === 'p'){
      const v = text(node.inner);
      if (v) blocks.push({ t: 'p', v });
    } else if (node.tag === 'blockquote'){
      const v = text(node.inner);
      if (v) blocks.push({ t: 'p', v });
    } else if (node.tag === 'ul' || node.tag === 'ol'){
      for (const li of topLevel(node.inner, new Set(['li']))) blocks.push({ t: 'li', v: text(li.inner) });
    } else if (node.tag === 'div'){
      if (/player-wrap|actions|source-list/.test(cls)) continue;
      if (/key-source/.test(cls)){
        const h = text(one(node.inner, /<h3[^>]*>([\s\S]*?)<\/h3>/)) || 'Documento clave';
        blocks.push({ t: 'h3', v: h });
        for (const p of topLevel(node.inner, new Set(['p']))){ const v = text(p.inner); if (v) blocks.push({ t: 'p', v }); }
      } else if (/notice/.test(cls)){
        const v = text(node.inner);
        if (v) blocks.push({ t: 'p', v });
      }
    }
  }
  return blocks;
}

function sourcesFrom(article){
  const list = topLevel(article, new Set(['div'])).find(d => /class="[^"]*source-list/.test(d.attrs));
  if (!list) return [];
  const out = [];
  for (const s of topLevel(list.inner, new Set(['div']))){
    if (!/class="source"/.test(s.attrs)) continue;
    out.push({
      n: text(one(s.inner, /<div class="source-index">([\s\S]*?)<\/div>/)),
      title: text(one(s.inner, /<strong>([\s\S]*?)<\/strong>/)),
      note: text(one(s.inner, /<small>([\s\S]*?)<\/small>/)),
      url: one(s.inner, /href="([^"]+)"/)
    });
  }
  return out;
}

function buildIndex(){
  const files = fs.readdirSync(EP_DIR).filter(f => f.endsWith('.html')).sort();
  const episodes = [];
  for (const file of files){
    const html = fs.readFileSync(path.join(EP_DIR, file), 'utf8');
    const heroStart = html.indexOf('<section class="episode-page-hero"');
    const hero = heroStart < 0 ? '' : html.slice(heroStart, html.indexOf('</section>', heroStart));
    const article = articleHtml(html);
    const title = text(one(hero, /<h1[^>]*>([\s\S]*?)<\/h1>/));
    if (!title) continue;
    const tags = all(hero, /<span class="tag">([\s\S]*?)<\/span>/).map(text)
      .filter(t => !/^\d{1,2}\s+\w+\s+\d{4}$/.test(t));
    const dateIso = one(hero, /<time datetime="([^"]*)"/);
    const dateText = text(one(hero, /<time[^>]*>([\s\S]*?)<\/time>/));
    const summary = text(one(hero, /<p class="lead">([\s\S]*?)<\/p>/));
    const actions = one(article, /<div class="actions">([\s\S]*?)<\/div>/);
    const audio = one(actions, /<a[^>]*href="([^"]+)"/);
    const duration = text(one(article, /<div[^>]*class="kicker"[^>]*>([\s\S]*?)<\/div>/)).replace(/^Escuchar episodio\s*·\s*/i, '');
    const blocks = blocksFrom(article);
    const sources = sourcesFrom(article);
    episodes.push({
      id: file.replace(/\.html$/, ''),
      url: 'episodios/' + file,
      title, kicker: tags, date: dateText, dateIso, summary,
      duration: /^\d/.test(duration) ? duration : '',
      audio: audio ? { url: audio } : null,
      blocks, sources,
      text: [title, summary, ...blocks.map(b => b.v)].join('\n')
    });
  }
  return {
    site: 'RAW SIGNAL',
    episodes,
    pages: [
      { id: 'inicio', url: 'index.html', title: 'Inicio', summary: 'Portada de RAW SIGNAL: último episodio, qué es RAW SIGNAL y cómo se trabaja cada investigación.' },
      { id: 'investigaciones', url: 'investigaciones.html', title: 'Investigaciones', summary: 'Archivo completo de investigaciones, con contexto y referencias.' }
    ]
  };
}

// Secciones de la portada (las declara el HTML) y de cada investigacion (sus h2 con id).
function sectionsFor(index){
  return [
    { id: 'portada', page: 'index.html', label: 'Portada', anchor: '', description: 'Qué es RAW SIGNAL y cómo trabaja.' },
    { id: 'ultima-senal', page: 'index.html', label: 'Última señal', anchor: 'latest', description: 'El episodio más reciente, con su enlace.' },
    { id: 'que-es-raw-signal', page: 'index.html', label: 'Qué es RAW SIGNAL', anchor: '', description: 'Menos ruido, más contexto: el método del sitio.' },
    { id: 'el-archivo', page: 'index.html', label: 'El archivo', anchor: '', description: 'Cómo se lee cada investigación: episodio, contexto y referencias.' },
    ...index.episodes.flatMap(e => (e.blocks || [])
      .filter(b => b.t === 'h2' && b.id)
      .map(b => ({ id: e.id + '.' + b.id, page: e.url, label: b.v, anchor: b.id, description: 'Sección de la investigación «' + e.title + '».' })))
  ];
}

function buildMap(index, prefix = ''){
  return {
    version: '0.2-experimental',
    site: 'RAW SIGNAL',
    entities: [
      { id: 'site.raw-signal', type: 'site', name: 'RAW SIGNAL', description: 'Sitio de investigación periodística en español.' },
      { id: 'service.assistant', type: 'assistant', name: 'Asistente RAW SIGNAL', description: 'Asistente que busca, abre y ejecuta acciones del sitio en el navegador del visitante.' },
      ...index.episodes.map(e => ({
        id: 'investigation.' + e.id, type: 'investigation', name: e.title, date: e.dateIso,
        topics: e.kicker, url: prefix + e.url, summary: e.summary, sources: e.sources.length
      })),
      ...index.pages.map(p => ({ id: 'page.' + p.id, type: 'page', name: p.title, url: prefix + p.url, summary: p.summary })),
      ...sectionsFor(index).map(sec => ({
        id: 'section.' + sec.id, type: 'section', name: sec.label,
        page: prefix + sec.page, anchor: sec.anchor ? '#' + sec.anchor : '',
        description: sec.description
      }))
    ],
    actions: [
      { id: 'navigate', label: 'Moverse por el sitio', type: 'navigation', requiresHumanConfirmation: false, description: 'Moverse entre las páginas del sitio.' },
      { id: 'open-investigation', label: 'Abrir una investigación', type: 'read', requiresHumanConfirmation: false, description: 'Abrir una investigación o un episodio.' },
      { id: 'scroll-to', label: 'Saltar a una sección', type: 'navigation', requiresHumanConfirmation: false, description: 'Saltar a una sección de la página actual.' },
      { id: 'highlight-entity', label: 'Señalar una parte de la página', type: 'navigation', requiresHumanConfirmation: false, description: 'Señalar en la página la parte de la que se habla: la desplaza y la marca unos segundos.' },
      { id: 'search-content', label: 'Buscar en las investigaciones', type: 'read', requiresHumanConfirmation: false, description: 'Buscar en las investigaciones publicadas desde el asistente.' },
      { id: 'open-assistant', label: 'Abrir el asistente', type: 'navigation', requiresHumanConfirmation: false, description: 'Abrir el asistente del sitio.' },
      { id: 'listen-external', label: 'Escuchar en iVoox', type: 'external-link', requiresHumanConfirmation: true, description: 'Abrir el episodio en iVoox, fuera del sitio.' },
      { id: 'open-source', label: 'Abrir una fuente', type: 'external-link', requiresHumanConfirmation: true, description: 'Abrir una referencia o fuente externa.' }
    ],
    flows: [
      { id: 'investigar-un-tema', goal: 'Encontrar y leer la investigación publicada sobre un tema, con sus fuentes.', steps: ['open-assistant', 'search-content', 'open-investigation', 'open-source'] },
      { id: 'escuchar-un-episodio', goal: 'Llegar al audio de un episodio concreto.', steps: ['open-investigation', 'listen-external'] }
    ],
    restrictions: [
      'No inventar investigaciones, cifras ni fuentes.',
      'Las acciones con requiresHumanConfirmation se ejecutan solo tras un clic de la persona.',
      'El asistente no recoge datos personales ni envía formularios.'
    ]
  };
}

// ---------- inyección ----------

function addAttrs(tag, attrs){
  const inner = tag.slice(1, -1).replace(/\/$/, '');
  if (/agentic-/.test(inner)) return tag;
  const extra = Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ');
  return `<${inner} ${extra}>`;
}

function classifyAnchor(tag){
  const href = one(tag, /href="([^"]*)"/);
  const cls = one(tag, /class="([^"]*)"/);
  if (/ivoox\.com/.test(href)) return { 'agentic-action': 'listen-external', 'agentic-policy': 'requires-human-confirmation', 'agentic-context': 'episode-audio' };
  if (/source-link/.test(cls)) return { 'agentic-action': 'open-source', 'agentic-policy': 'requires-human-confirmation', 'agentic-context': 'investigation-source' };
  if (/episodios\//.test(href)){
    const m = href.match(/episodios\/([^"#?]+)\.html/);
    return { 'agentic-action': 'open-investigation', 'agentic-policy': 'public', 'agentic-entity': 'investigation.' + (m ? m[1] : '') };
  }
  if (/investigaciones\.html/.test(href)) return { 'agentic-action': 'navigate', 'agentic-policy': 'public', 'agentic-entity': 'page.investigaciones' };
  if (/(^|\/)index\.html/.test(href)) return { 'agentic-action': 'navigate', 'agentic-policy': 'public', 'agentic-entity': 'page.inicio' };
  return null;
}

// Versión de los assets: cambia con el bundle, el CSS o el índice, y viaja en la URL
// para que el navegador no reutilice una copia vieja (GitHub Pages cachea 10 minutos).
function assetVersion(){
  const h = createHash('sha1');
  for (const f of ['assets/assistant/assistant.bundle.js', 'assets/assistant/assistant.css', 'assets/assistant/site-data.js']){
    const file = path.join(SITE, f);
    if (fs.existsSync(file)) h.update(fs.readFileSync(file));
  }
  return h.digest('hex').slice(0, 10);
}

function inject(file, version){
  const rel = path.relative(SITE, file).split(path.sep).join('/');
  const prefix = rel.startsWith('episodios/') ? '../' : '';
  const slug = path.basename(rel, '.html');
  let html = fs.readFileSync(file, 'utf8');
  const before = html;

  if (!html.includes('assets/assistant/assistant.css'))
    html = html.replace('</head>', `  <link rel="stylesheet" href="${prefix}assets/assistant/assistant.css?v=${version}">\n</head>`);
  if (!html.includes('assets/assistant/site-data.js'))
    html = html.replace('</body>', `  <script src="${prefix}assets/assistant/site-data.js?v=${version}"></script>\n  <script type="module" src="${prefix}assets/assistant/assistant.bundle.js?v=${version}"></script>\n</body>`);

  // normaliza la versión de las etiquetas ya presentes
  html = html.replace(/(assets\/assistant\/(?:assistant\.css|assistant\.bundle\.js|site-data\.js))(?:\?v=[^"']*)?/g, `$1?v=${version}`);

  html = html.replace(/<a\b[^>]*>/g, (tag) => { const attrs = classifyAnchor(tag); return attrs ? addAttrs(tag, attrs) : tag; });
  html = html.replace(/<article class="article">/g, (t) => addAttrs(t, { 'agentic-role': 'article', 'agentic-entity': 'investigation.' + slug, 'agentic-purpose': 'investigation-content' }));
  html = html.replace(/<section class="episode-page-hero">/g, (t) => addAttrs(t, { 'agentic-role': 'hero', 'agentic-entity': 'investigation.' + slug, 'agentic-purpose': 'investigation-header' }));
  html = html.replace(/<section class="episode-feature">/g, (t) => addAttrs(t, { 'agentic-role': 'feature', 'agentic-purpose': 'latest-episode' }));
  html = html.replace(/<section class="page-hero">/g, (t) => addAttrs(t, { 'agentic-role': 'hero', 'agentic-purpose': 'archive-header' }));
  html = html.replace(/<section class="section">/g, (t) => addAttrs(t, { 'agentic-role': 'section', 'agentic-purpose': 'site-content' }));
  html = html.replace(/<h2 id="([^"]+)">/g, (t, id) => addAttrs(t, { 'agentic-action': 'scroll-to', 'agentic-entity': 'section.' + id, 'agentic-policy': 'public' }));

  if (rel === 'index.html'){
    html = html.replace(/<section class="hero">/g, (t) => addAttrs(t, { 'agentic-role': 'hero', 'agentic-entity': 'section.portada', 'agentic-purpose': 'site-introduction' }));
    html = html.replace(/<section class="section" id="latest">/g, (t) => addAttrs(t, { 'agentic-role': 'section', 'agentic-entity': 'section.ultima-senal', 'agentic-purpose': 'latest-episode' }));
    html = html.replace(/<footer class="footer">/g, (t) => addAttrs(t, { 'agentic-role': 'footer', 'agentic-entity': 'section.pie', 'agentic-purpose': 'site-navigation' }));
    for (const [marker, entity, purpose] of [
      ['class="container manifesto"', 'section.que-es-raw-signal', 'site-explanation'],
      ['kicker">El archivo', 'section.el-archivo', 'archive-explainer']
    ]){
      const at = html.indexOf(marker);
      if (at < 0) continue;
      const open = html.lastIndexOf('<section', at);
      const close = html.indexOf('>', open);
      if (open < 0 || close < 0) continue;
      const tag = html.slice(open, close + 1);
      if (/agentic-entity/.test(tag)) continue;
      const patched = tag.replace(/>$/, ` agentic-entity="${entity}" agentic-purpose="${purpose}">`);
      html = html.slice(0, open) + patched + html.slice(close + 1);
    }
  }

  if (html !== before){ fs.writeFileSync(file, html); return true; }
  return false;
}

// ---------- ejecución ----------

const index = buildIndex();
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'content-index.json'), JSON.stringify(index, null, 1) + '\n');
const map = buildMap(index);

fs.writeFileSync(path.join(OUT, 'site-data.js'),
  `/* Datos locales del asistente: indice y mapa del sitio. Generado por scripts/sync-asistente.mjs */\nwindow.RS_DATA = ${JSON.stringify({ index, ahp: map }, null, 1)};\n`);
const mapWellKnown = buildMap(index, '../');
fs.mkdirSync(path.join(SITE, '.well-known'), { recursive: true });
fs.writeFileSync(path.join(SITE, 'agentic-map.json'), JSON.stringify(map, null, 1) + '\n');
fs.writeFileSync(path.join(SITE, '.well-known/agentic-map.json'), JSON.stringify(mapWellKnown, null, 1) + '\n');
for (const f of ['agentic.json', 'agentic-skills.md', 'llms.txt']){
  const from = path.join(SITE, f);
  if (!fs.existsSync(from)) continue;
  // Las copias viven en /.well-known/, asi que las rutas a assets suben un nivel.
  const body = fs.readFileSync(from, 'utf8').replace(/(["`])assets\//g, '$1../assets/');
  fs.writeFileSync(path.join(SITE, '.well-known', f), body);
}

function embedMap(map){
  const file = path.join(SITE, 'index.html');
  let html = fs.readFileSync(file, 'utf8');
  html = html.replace(/[ \t]*<script type="application\/agentic\+json" id="agentic-map">[\s\S]*?<\/script>\n?/g, '');
  const block = '<script type="application/agentic+json" id="agentic-map">' + JSON.stringify(map) + '</script>\n';
  html = html.replace('</head>', () => block + '</head>');
  fs.writeFileSync(file, html);
}

const pages = ['index.html', 'investigaciones.html',
  ...fs.readdirSync(EP_DIR).filter(f => f.endsWith('.html')).map(f => 'episodios/' + f)];
const version = assetVersion();
const touched = pages.filter(p => inject(path.join(SITE, p), version));
embedMap(map);

console.log(`índice: ${index.episodes.length} investigaciones · mapa: ${map.entities.length} entidades`);
console.log(`páginas actualizadas: ${touched.length} de ${pages.length} · versión ${version}`);
