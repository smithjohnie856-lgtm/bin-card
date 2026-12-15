/* Minimal XLSX reader (zip + XML, no dependencies). Browser (DecompressionStream) and Node 18+. */
(function (root) {
  const dec = new TextDecoder('utf-8');
  const unesc = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

  async function inflateRaw(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function unzip(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Not a valid xlsx (zip) file');
    const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
    const files = {};
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = dec.decode(bytes.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + el + cl;
      if (!/^xl\/(sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(name)) continue;
      const lnl = dv.getUint16(off + 26, true), lel = dv.getUint16(off + 28, true), start = off + 30 + lnl + lel;
      const comp = bytes.subarray(start, start + csize);
      files[name] = dec.decode(method === 0 ? comp : await inflateRaw(comp));
    }
    return files;
  }
  const colIdx = ref => { const m = /^([A-Z]+)/.exec(ref || ''); if (!m) return -1; let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

  /** returns [{name, rows:[[cell,...],...]}]; numbers stay numbers, text stays text */
  async function readXlsx(bytes) {
    const files = await unzip(bytes);
    const shared = [];
    if (files['xl/sharedStrings.xml']) for (const m of files['xl/sharedStrings.xml'].matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
      let t = ''; for (const x of m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) t += x[1]; shared.push(unesc(t));
    }
    const sheets = [];
    for (const name of Object.keys(files).filter(k => k.startsWith('xl/worksheets/')).sort()) {
      const rows = [];
      for (const rm of files[name].matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
        const row = []; let seq = 0;
        for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const attrs = cm[1], body = cm[2] || '';
          const r = /\br="([^"]+)"/.exec(attrs), t = /\bt="([^"]+)"/.exec(attrs);
          let ci = r ? colIdx(r[1]) : seq; if (ci < 0) ci = seq; seq = ci + 1;
          let val = null;
          const v = /<v>([\s\S]*?)<\/v>/.exec(body);
          if (t && t[1] === 'inlineStr') { let s = ''; for (const x of body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) s += x[1]; val = unesc(s); }
          else if (v) {
            if (t && t[1] === 's') val = shared[+v[1]] != null ? shared[+v[1]] : '';
            else if (t && (t[1] === 'str' || t[1] === 'e')) val = unesc(v[1]);
            else if (t && t[1] === 'b') val = v[1] === '1';
            else { const num = Number(v[1]); val = isNaN(num) ? unesc(v[1]) : num; }
          }
          row[ci] = val;
        }
        rows.push(Array.from(row, x => (x === undefined ? null : x)));
      }
      sheets.push({ name, rows });
    }
    return sheets;
  }
  root.XlsxReader = { readXlsx };
  if (typeof module !== 'undefined') module.exports = root.XlsxReader;
})(typeof window !== 'undefined' ? window : globalThis);
