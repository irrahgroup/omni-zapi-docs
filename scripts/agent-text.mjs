#!/usr/bin/env node
// Gera a versão em texto, só para agentes, das matrizes de canal que os componentes
// de snippets/ desenham. O export em Markdown do Mintlify não inclui o que esses
// componentes mostram (eles leem dados de outro export do snippet), então a página .md
// ficava sem a tabela. O bloco vai logo depois do componente, entre marcadores.
//
// Rodar na raiz do repo depois de mudar snippets/channel-support.mdx ou snippets/zapi-channels.mdx:
//   node scripts/agent-text.mjs          reescreve os blocos
//   node scripts/agent-text.mjs --check  sai com 1 se algum bloco estiver desatualizado
import fs from 'node:fs';
import path from 'node:path';

// Avalia só os exports de dados (nome em maiúsculas e channelValues); os componentes têm JSX.
function loadData(file) {
  const src = fs.readFileSync(file, 'utf8');
  const parts = src.split(/^export const /m).slice(1);
  const code = parts
    .filter((p) => /^([A-Z_]+|channelValues)\s*=/.test(p))
    .map((p) => 'const ' + p)
    .join('\n');
  const names = parts.map((p) => p.match(/^(\w+)/)[1]).filter((n) => /^([A-Z_]+|channelValues)$/.test(n));
  return new Function(code + `\nreturn { ${names.join(', ')} };`)();
}

const CS = loadData('snippets/channel-support.mdx');
const ZC = loadData('snippets/zapi-channels.mdx');
const LI = { pt: 0, en: 1, es: 2 };
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

function channelMatrix(family, lang) {
  const T = CS.CHANNEL_TEXT[lang];
  const out = [];
  for (const b of CS.CHANNEL_FAMILIES[family] || []) {
    if (b.title) out.push(`**${b.title[LI[lang]]}**`, '');
    out.push(`| ${T.resource} | ${CS.CHANNEL_NAMES.join(' | ')} |`, `|---|${CS.CHANNEL_NAMES.map(() => '---').join('|')}|`);
    for (const r of b.rows) {
      const vals = typeof r[2] === 'string' ? CS.channelValues(r[2]) : r[2];
      const code = r[3] || (typeof r[2] === 'string' ? r[2] : null);
      const name = `[${r[1][LI[lang]]}](${T.base}/${r[0]})${code ? ` \`${code}\`` : ''}`;
      out.push(`| ${name} | ${vals.map((v) => T.values[v]).join(' | ')} |`);
    }
    out.push('');
  }
  return out;
}

function channelNotes(scope, lang) {
  const T = CS.CHANNEL_TEXT[lang];
  const notes = CS.CHANNEL_SCOPE_NOTES[scope] || [];
  if (!notes.length) return [];
  return [
    `**${T.notes}**`,
    '',
    ...notes.map(([i, kind, text]) => `- **${CS.CHANNEL_NAMES[i]}** (${T.values[kind] || kind}): ${text[lang]}`),
    '',
  ];
}

function zapiMatrix(family, lang) {
  const T = ZC.ZAPI_CHANNELS_TEXT[lang];
  const li = LI[lang];
  const rows = Object.entries(ZC.ZAPI_CHANNELS.routes).filter(([, r]) => r[0] === family);
  const subs = ZC.ZAPI_CHANNELS.subs[family];
  const blocks = subs ? subs.map((s, k) => ({ title: s[li], rows: rows.filter(([, r]) => r[1] === k) })) : [{ title: null, rows }];
  const out = [];
  for (const b of blocks) {
    const hasNotes = b.rows.some(([slug]) => ZC.ZAPI_CHANNELS.notes[slug]);
    if (b.title) out.push(`**${b.title}**`, '');
    const head = [T.route, ...T.channels, ...(hasNotes ? [T.note] : [])];
    out.push(`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`);
    for (const [slug, r] of b.rows) {
      const note = hasNotes ? [cell(ZC.ZAPI_CHANNELS.notes[slug]?.[li] || '')] : [];
      const vals = [r[4], r[5], r[6]].map((v) => T.values[v]);
      out.push(`| [\`${r[2]} ${r[3]}\`](${T.base}/z-api/${r[0]}/${slug}) | ${[...vals, ...note].join(' | ')} |`);
    }
    out.push('');
  }
  return out;
}

const RENDER = { ChannelMatrix: ['family', channelMatrix], ChannelNotes: ['scope', channelNotes], ZapiChannelMatrix: ['family', zapiMatrix] };
const START = '{/* agent-text:start — gerado por scripts/agent-text.mjs; não edite à mão */}';
const END = '{/* agent-text:end */}';
const TAG = /^(<(ChannelMatrix|ChannelNotes|ZapiChannelMatrix)\s+([^>]*?)\/>)\n(?:\n?\{\/\* agent-text:start[\s\S]*?\{\/\* agent-text:end \*\/\}\n)?/gm;

function rewrite(src) {
  return src.replace(TAG, (_, tag, comp, attrs) => {
    const attr = (n) => (attrs.match(new RegExp(`${n}="([^"]*)"`)) || [])[1];
    const [key, fn] = RENDER[comp];
    const lines = fn(attr(key), attr('lang') || 'pt');
    if (!lines.length) return `${tag}\n`;
    return `${tag}\n\n${START}\n<Visibility for="agents">\n\n${lines.join('\n')}\n</Visibility>\n${END}\n`;
  });
}

const check = process.argv.includes('--check');
const stale = [];
for (const f of fs.readdirSync('.', { recursive: true })) {
  if (!f.endsWith('.mdx') || f.startsWith('snippets' + path.sep) || f.includes('node_modules')) continue;
  const src = fs.readFileSync(f, 'utf8');
  if (!/<(ChannelMatrix|ChannelNotes|ZapiChannelMatrix)\s/.test(src)) continue;
  const out = rewrite(src);
  if (out === src) continue;
  stale.push(f);
  if (!check) fs.writeFileSync(f, out);
}
if (check && stale.length) {
  console.error(`agent-text: ${stale.length} página(s) desatualizada(s). Rode node scripts/agent-text.mjs\n  ` + stale.join('\n  '));
  process.exit(1);
}
console.log(check ? 'agent-text: ok' : `agent-text: ${stale.length} página(s) reescrita(s)`);
