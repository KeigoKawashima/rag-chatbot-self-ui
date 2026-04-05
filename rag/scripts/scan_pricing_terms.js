#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');

function parseArgs(argv) {
  const args = argv.slice(2);
  function get(flag, fallback = '') {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
  }
  return {
    indexPath: path.resolve(get('--index', 'rag/index/HKN001GNSN.index.json')),
    outDir: path.resolve(get('--out-dir', 'rag/_logs/rag-eval')),
  };
}

function ts() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function excerpt(text, max = 220) {
  const one = String(text || '').replace(/\s+/g, ' ').trim();
  if (one.length <= max) return one;
  return `${one.slice(0, max)}...`;
}

function main() {
  const opts = parseArgs(process.argv);
  if (!fs.existsSync(opts.indexPath)) throw new Error(`index not found: ${opts.indexPath}`);
  const idx = JSON.parse(fs.readFileSync(opts.indexPath, 'utf8'));
  const records = Array.isArray(idx.records) ? idx.records : [];

  const patterns = [
    { name: 'pricing_general', re: /(料金|金額|費用|追加料金|割引|クーポン|返金|キャンセル料)/i },
    { name: 'pets', re: /(ペット|犬|猫|匹|頭|同伴)/i },
    { name: 'cleaning', re: /(清掃|クリーニング|掃除)/i },
    { name: 'early_late', re: /(アーリー|レイト|チェックイン|チェックアウト|延長)/i },
    { name: 'numeric', re: /(\d+\s*(円|%|％|日前|台|匹|泊))/i },
  ];

  const lines = [];
  lines.push(`# pricing terms scan`);
  lines.push(`created_at: ${new Date().toISOString()}`);
  lines.push(`index_path: ${opts.indexPath}`);
  lines.push(`records: ${records.length}`);
  lines.push('');

  for (const ptn of patterns) {
    lines.push(`## ${ptn.name}`);
    const hits = records.filter((r) => {
      const bag = [r.title, r.section, r.text, Array.isArray(r.keywords) ? r.keywords.join(' ') : '']
        .filter(Boolean)
        .join('\n');
      return ptn.re.test(bag);
    });

    if (hits.length === 0) {
      lines.push('- (no hits)');
      lines.push('');
      continue;
    }

    for (const r of hits) {
      lines.push(`- chunk_id: ${r.chunk_id}`);
      lines.push(`  title: ${r.title || ''}`);
      lines.push(`  section: ${r.section || ''}`);
      lines.push(`  excerpt: ${excerpt(r.text)}`);
    }
    lines.push('');
  }

  fs.mkdirSync(opts.outDir, { recursive: true });
  const outPath = path.join(opts.outDir, `pricing_scan_${ts()}.txt`);
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  console.log(outPath);
}

try {
  main();
} catch (error) {
  console.error(`[scan_pricing_terms] failed: ${error.message}`);
  process.exit(1);
}
