/* Core logic: dates, classification (receipt/issue), balances. Shared by the extension and Node tests. */
(function (root) {
  const TZ = 'Africa/Dar_es_Salaam';
  const p2 = n => String(n).padStart(2, '0');
  const DTF = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

  /** createdAt (ISO string / epoch / "dd-MM-yyyy HH:mm") -> {y,m,d,ymd,ts}. Timezone-less strings are taken as local time. */
  function localParts(v) {
    if (v == null) return null;
    let date = null;
    if (typeof v === 'number') date = new Date(v > 1e11 ? v : v * 1000);
    else {
      const s = String(v).trim();
      let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/);
      if (m && !m[8]) return mk(+m[1], +m[2], +m[3], Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)));
      if (m) date = new Date(s);
      else {
        m = s.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})(?:[T ](\d{2}):(\d{2}))?/);
        if (m) return mk(+m[3], +m[2], +m[1], Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)));
        date = new Date(s);
      }
    }
    if (!date || isNaN(date)) return null;
    const f = DTF.formatToParts(date).reduce((a, x) => (a[x.type] = x.value, a), {});
    return mk(+f.year, +f.month, +f.day, Date.UTC(+f.year, +f.month - 1, +f.day, +f.hour, +f.minute, +f.second));
    function mk(y, mo, d, ts) { return { y, m: mo, d, ymd: `${y}-${p2(mo)}-${p2(d)}`, ts }; }
  }
  const displayDate = ymd => { const [y, m, d] = ymd.split('-'); return `${d}.${m}.${y}`; };
  const addDays = (ymd, n) => { const [y, m, d] = ymd.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1, d + n)); return `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(t.getUTCDate())}`; };

  /** Build a formatter for API date params that mimics a sample value the GIMIS app itself sent. */
  function dateParamFormatter(sample) {
    const s = sample == null ? '' : String(sample);
    const f = (ymd, end) => {
      const [y, m, d] = ymd.split('-');
      if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return `${ymd}T${end ? '23:59:59' : '00:00:00'}`;
      if (/^\d{4}-\d{2}-\d{2} \d/.test(s)) return `${ymd} ${end ? '23:59:59' : '00:00:00'}`;
      if (/^\d{2}-\d{2}-\d{4}/.test(s)) return `${d}-${m}-${y}`;
      if (/^\d{2}\/\d{2}\/\d{4}/.test(s)) return `${d}/${m}/${y}`;
      if (/^\d{4}\/\d{2}\/\d{2}/.test(s)) return `${y}/${m}/${d}`;
      return ymd;
    };
    return f;
  }

  const ISSUE_RE = /ISSU|DISPATCH|OUT|SALE|SOLD|DEBIT|DEDUCT|CONSUM|REDUC|DECREAS/;
  const RECEIPT_RE = /RECEIV|RECEIPT|PURCHAS|CREDIT|GRN|STOCK_?IN|\bIN\b|OPENING|ADDED|INCREAS/;
  /** returns 'R' | 'I' | null (unknown) */
  function classify(tx) {
    const s = String(tx.transactionStatus || '').toUpperCase();
    const i = ISSUE_RE.test(s), r = RECEIPT_RE.test(s);
    if (i && !r) return 'I';
    if (r && !i) return 'R';
    if (tx.receiptVoucher || tx.lpoItemReceived || tx.lpoItem) return 'R';
    if (tx.issueNoteItem) return 'I';
    return null;
  }

  /** voucher no of a RECEIPT transaction: taken from the Inventory bin card transaction itself (receiptVoucher.receiptVoucherNo) */
  function voucherOf(t) {
    const r = t && t.receiptVoucher;
    return String((r && r.receiptVoucherNo) || '').trim();
  }

  /** fuel token of an ISSUE transaction: requisition tracking number, else dispatch-note reference */
  function tokenOf(t) {
    const a = t.issueNoteItem && t.issueNoteItem.requisitionRequest && t.issueNoteItem.requisitionRequest.trackingNumber;
    const b = t.dispatchNote && t.dispatchNote.dtcv && t.dispatchNote.dtcv.referenceNumber;
    return String(a || b || '').trim();
  }

  /**
   * txs: GIMIS bin card transactions (any order, may include days around the range)
   * from/to: 'YYYY-MM-DD' inclusive
   * itemId: optional; transactions belonging to other items are dropped
   */
  function buildReport(txs, from, to, itemId) {
    const list = txs
      .filter(t => t && t.active !== false && (itemId == null || !t.item || t.item.id == null || String(t.item.id) === String(itemId)))
      .map(t => ({ t, p: localParts(t.createdAt), q: Number(t.quantity) || 0, cs: t.currentStock == null ? null : Number(t.currentStock) }))
      .filter(x => x.p)
      .sort((a, b) => a.p.ts - b.p.ts || (Number(a.t.id) || 0) - (Number(b.t.id) || 0));
    list.forEach(x => { x.kind = classify(x.t); });

    // detect whether currentStock is the stock AFTER (usual) or BEFORE each transaction
    const known = list.filter(x => x.cs != null);
    const sg = x => (x.kind === 'R' ? x.q : x.kind === 'I' ? -x.q : null);
    let after = 0, before = 0;
    for (let i = 1; i < known.length; i++) {
      const a = known[i - 1], b = known[i], sa = sg(a), sb = sg(b);
      if (sb != null && Math.abs(b.cs - (a.cs + sb)) < 1e-6) after++;
      if (sa != null && Math.abs(b.cs - (a.cs + sa)) < 1e-6) before++;
    }
    const semantics = before > after ? 'before' : 'after';
    // unknown kinds -> use stock movement (after-semantics), else treat as issue
    list.forEach((x, i) => {
      if (x.kind) return;
      const prev = list[i - 1];
      if (x.cs != null && prev && prev.cs != null) x.kind = x.cs - prev.cs >= 0 ? 'R' : 'I';
      else x.kind = 'I';
    });

    const stockAfter = x => (x.cs == null ? null : semantics === 'after' ? x.cs : x.cs + sg(x));
    const inRange = list.filter(x => x.p.ymd >= from && x.p.ymd <= to);
    const beforeList = list.filter(x => x.p.ymd < from);
    let opening = null;
    if (beforeList.length) opening = stockAfter(beforeList[beforeList.length - 1]);
    else if (inRange.length && inRange[0].cs != null) opening = stockAfter(inRange[0]) - sg(inRange[0]);

    const rows = []; let bal = opening == null ? 0 : opening, mismatches = 0, totalR = 0, totalI = 0;
    for (const x of inRange) {
      bal += sg(x);
      if (x.kind === 'R') totalR += x.q; else totalI += x.q;
      const gs = stockAfter(x);
      const mm = semantics === 'after' && opening != null && gs != null && Math.abs(gs - bal) > 1e-6;
      if (mm) mismatches++;
      rows.push({ date: displayDate(x.p.ymd), kind: x.kind, qty: x.q, voucher: x.kind === 'R' ? voucherOf(x.t) : '', track: x.kind === 'I' ? tokenOf(x.t) : '', ymd: x.p.ymd, ts: x.p.ts, balance: bal, gimisStock: gs, mismatch: mm });
    }
    const statuses = {}; list.forEach(x => { const k = String(x.t.transactionStatus); statuses[k] = statuses[k] || { count: 0, kind: x.kind }; statuses[k].count++; });
    return { opening, rows, closing: bal, totalReceipts: totalR, totalIssues: totalI, mismatches, semantics, statuses, needOpeningFallback: opening == null, fetched: list.length };
  }

  /** date from report cell: Excel serial, dd/mm/yyyy, yyyy-mm-dd ... -> 'YYYY-MM-DD' or null */
  function anyDate(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') { if (v > 30000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 86400000)); return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`; } return null; }
    const s = String(v).trim().replace(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/, (_, d, m, y) => `${p2(d)}-${p2(m)}-${y}`);
    const l = localParts(s); return l ? l.ymd : null;
  }
  const norm = v => String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');

  /**
   * Fill row.voucher (token) of ISSUE rows from the "Depot Issue Notes" report (rows = array of arrays, first sheet).
   * 1) join by requisition tracking number if the report contains it, 2) else by date + quantity (+ item), in order.
   */
  function attachTokens(report, sheetRows, from, to, itemName, opts) {
    const info = { headerRow: -1, headers: [], cols: {}, mode: null, matched: 0, issues: 0, reportRows: 0 };
    const rows = sheetRows || [];
    let h = -1;
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const cells = (rows[i] || []).map(norm);
      if (cells.filter(Boolean).length >= 3 && cells.some(c => /token|date|quantity|qty|tracking|item|reference/.test(c))) { h = i; break; }
    }
    const issues = report.rows.filter(r => r.kind === 'I'); info.issues = issues.length;
    if (h < 0) { info.error = 'report header row not found'; return info; }
    const heads = (rows[h] || []).map(norm); info.headerRow = h; info.headers = heads;
    const find = (...res) => { for (const re of res) { const i = heads.findIndex(x => re.test(x)); if (i >= 0) return i; } return -1; };
    const tokenCol = find(/token/), dateCol = find(/date/, /created|time|issued/), qtyCol = find(/quantity|qty|litre|liter|volume/), itemCol = find(/item name|^item|product|commodity|description/);
    info.cols = { token: tokenCol, date: dateCol, qty: qtyCol, item: itemCol };
    if (tokenCol < 0) { info.error = 'no "token" column in the report'; return info; }
    const data = rows.slice(h + 1).filter(r => r && r.some(c => c != null && c !== ''));
    info.reportRows = data.length;
    const tokOf = r => (r[tokenCol] == null ? '' : String(r[tokenCol]).trim());

    // 1) join by tracking number
    const tracks = issues.map(r => norm(r.track)).filter(Boolean);
    if (tracks.length) {
      const set = new Set(tracks); let best = -1, bestN = 0;
      const width = Math.max(...heads.map((_, i) => i + 1), 0);
      for (let c = 0; c < width; c++) { if (c === tokenCol) continue; let n = 0; for (const r of data) if (set.has(norm(r[c]))) n++; if (n > bestN) { bestN = n; best = c; } }
      if (best >= 0 && bestN >= Math.max(1, Math.floor(tracks.length * 0.3))) {
        const map = new Map(); for (const r of data) { const k = norm(r[best]); const t = tokOf(r); if (k && t && !map.has(k)) map.set(k, t); }
        info.mode = 'tracking-number'; info.cols.track = best;
        for (const r of issues) { const t = map.get(norm(r.track)); if (t) { r.voucher = t; info.matched++; } }
        return info;
      }
    }
    // other depot: the token report belongs to the user's own depot, so date+quantity matching would give WRONG tokens
    if (opts && opts.trackingOnly) { info.error = 'tokens are only available for your own depot (no tracking-number match in your report)'; return info; }
    // 2) join by date + quantity (+ item), consuming in report order
    if (dateCol < 0 || qtyCol < 0) { info.error = 'report has no date/quantity column to match on'; return info; }
    let list = data.map((r, i) => ({ ymd: anyDate(r[dateCol]), qty: Number(String(r[qtyCol]).replace(/,/g, '')), tok: tokOf(r), item: norm(itemCol >= 0 ? r[itemCol] : ''), i }))
      .filter(x => x.ymd && x.ymd >= from && x.ymd <= to && !isNaN(x.qty) && x.tok);
    if (itemCol >= 0 && itemName) { const n = norm(itemName); const f = list.filter(x => x.item && (x.item.includes(n) || n.includes(x.item))); if (f.length) list = f; }
    const q = new Map(); for (const x of list) { const k = x.ymd + '|' + x.qty.toFixed(3); if (!q.has(k)) q.set(k, []); q.get(k).push(x.tok); }
    info.mode = 'date+quantity';
    for (const r of issues) { const a = q.get(r.ymd + '|' + Number(r.qty).toFixed(3)); if (a && a.length) { r.voucher = a.shift(); info.matched++; } }
    return info;
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /**
   * BIN CARD summary per day | month | year (rows must be in date order, as buildReport returns them).
   * Same logic as "Every transaction": each RECEIPT has its own line (own date, voucher no, quantity, balance).
   * The period line (kind 'S') stands alone: it holds the issues total and the closing balance, never a receipt.
   * Closing = the stock GIMIS itself shows after the LAST transaction of the period (balances are never added together).
   * diff = GIMIS balance minus (previous balance + received - issued); not 0 means GIMIS stock changed
   * in a way the listed transactions do not explain.
   */
  function summarize(rows, mode, opening) {
    const len = mode === 'day' ? 10 : mode === 'month' ? 7 : 4;
    const label = ymd => (mode === 'day' ? displayDate(ymd) : mode === 'month' ? `${MONTHS[+ymd.slice(5, 7) - 1]} ${ymd.slice(0, 4)}` : ymd.slice(0, 4));
    const groups = []; let g = null;
    for (const r of rows) {
      const key = r.ymd.slice(0, len);
      if (!g || g.key !== key) { g = { key, date: label(r.ymd), receipts: [], issued: 0, gimis: null }; groups.push(g); }
      if (r.kind === 'R') g.receipts.push(r); else g.issued += r.qty;
      g.gimis = r.gimisStock;
    }
    const out = []; let bal = Number(opening) || 0;
    for (const p of groups) {
      for (const r of p.receipts) { bal += r.qty; out.push({ key: p.key, kind: 'R', date: r.date, qty: r.qty, voucher: r.voucher || '', balance: bal }); }
      const expected = bal - p.issued;
      bal = p.gimis == null ? expected : p.gimis;
      out.push({ key: p.key, kind: 'S', date: p.date, received: 0, issued: p.issued, voucher: '', balance: bal, diff: Math.abs(bal - expected) > 1e-6 ? bal - expected : 0 });
    }
    return out;
  }

  root.BinCardCore = { summarize, attachTokens, anyDate, tokenOf, voucherOf, localParts, displayDate, addDays, dateParamFormatter, classify, buildReport };
  if (typeof module !== 'undefined') module.exports = root.BinCardCore;
})(typeof window !== 'undefined' ? window : globalThis);
