// Nested JSON flattener to dotted CSV, trie-interned build.
// A trie node per dotted prefix interns each column name once, so
// the walk hashes only the short key segment, never the full dotted
// name. Leaves record provisional column ids; after the walk the
// names sort in JavaScript default order and ids remap to final
// positions. Rules: dotted keys share a column with the same nested
// path, empty objects name no column, null is an empty cell that
// still names its column, arrays are compact JSON.stringify text,
// numbers and booleans exact, LF line ends, quote only fields
// holding comma, quote, LF or CR with quotes doubled.
const fs = process.getBuiltinModule('node:fs');
const GAPS = [''];
for (let i = 1; i <= 1024; i++) GAPS.push(GAPS[i - 1] + ',');

function quote(s) {
  if (s.indexOf(',') < 0 && s.indexOf('"') < 0 &&
      s.indexOf('\n') < 0 && s.indexOf('\r') < 0) return s;
  return '"' + s.replaceAll('"', '""') + '"';
}

// Trie node: [children Map, provisional column id or -1, full name]
const byName = new Map();
function walk(obj, node, pairs, cols) {
  for (const k in obj) {
    let child = node[0].get(k);
    if (child === undefined) {
      child = [new Map(), -1, node[2] ? node[2] + '.' + k : k];
      node[0].set(k, child);
    }
    const v = obj[k];
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      walk(v, child, pairs, cols);
    } else {
      if (child[1] < 0) {
        const seen = byName.get(child[2]);
        if (seen === undefined) {
          child[1] = cols.length; cols.push(child[2]);
          byName.set(child[2], child[1]);
        } else child[1] = seen;
      }
      let cell;
      if (v === null) cell = '';
      else if (typeof v === 'string') cell = quote(v);
      else if (typeof v === 'object') cell = quote(JSON.stringify(v));
      else cell = String(v);
      pairs.push(child[1], cell);
    }
  }
}

function solve(text) {
  const rows = JSON.parse(text);
  const cols = [];
  byName.clear();
  const root = [new Map(), -1, ''];
  const flat = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const pairs = [];
    walk(rows[i], root, pairs, cols);
    flat[i] = pairs;
  }
  const order = cols.map((_, i) => i).sort((a, b) =>
    cols[a] < cols[b] ? -1 : cols[a] > cols[b] ? 1 : 0);
  const remap = new Int32Array(cols.length);
  const header = new Array(cols.length);
  for (let i = 0; i < order.length; i++) {
    remap[order[i]] = i;
    header[i] = quote(cols[order[i]]);
  }
  const lines = new Array(rows.length + 1);
  lines[0] = header.join(',');
  const width = cols.length;
  for (let i = 0; i < rows.length; i++) {
    const pairs = flat[i];
    const n = pairs.length / 2;
    if (n === 0) { lines[i + 1] = ','.repeat(width > 0 ? width - 1 : 0); continue; }
    for (let j = 0; j < n; j++) pairs[j * 2] = remap[pairs[j * 2]];
    for (let a = 1; a < n; a++) {
      const idx = pairs[a * 2], cell = pairs[a * 2 + 1];
      let b = a - 1;
      while (b >= 0 && pairs[b * 2] > idx) {
        pairs[b * 2 + 2] = pairs[b * 2];
        pairs[b * 2 + 3] = pairs[b * 2 + 1];
        b--;
      }
      pairs[b * 2 + 2] = idx;
      pairs[b * 2 + 3] = cell;
    }
    const parts = [];
    let prev = 0;
    for (let j = 0; j < n; j++) {
      const idx = pairs[j * 2];
      parts.push(GAPS[j === 0 ? idx : idx - prev] || ','.repeat(j === 0 ? idx : idx - prev));
      parts.push(pairs[j * 2 + 1]);
      prev = idx;
    }
    parts.push(GAPS[width - 1 - prev] || ','.repeat(width - 1 - prev));
    lines[i + 1] = parts.join('');
  }
  return lines.join('\n') + '\n';
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
fs.mkdirSync(outDir, { recursive: true });
let files = [];
try { files = fs.readdirSync(inDir); } catch { files = []; }
for (const f of files) {
  if (!f.endsWith('.in')) continue;
  const text = fs.readFileSync(inDir + '/' + f, 'utf8');
  fs.writeFileSync(outDir + '/' + f.slice(0, -3) + '.out', solve(text));
}
