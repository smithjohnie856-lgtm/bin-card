/* GPSA BIN CARD Generator - floating panel (content script, isolated world) */
(() => {
  if (window.top !== window || document.getElementById('gpsa-bincard-root')) return;
  const VERSION = '2.3.0';
  const Core = window.BinCardCore, Xlsx = window.BinCardXlsx;

  // ---------- GraphQL (same documents the GIMIS app itself uses) ----------
  const LIST_OP = 'myShopStoreBinCardsPageable';
  const LIST_Q = `query myShopStoreBinCardsPageable($pageableParam: PageableParamInput, $itemGroupType: ItemGroupType) {
  myShopStoreBinCardsPageable(pageableParam: $pageableParam, itemGroupType: $itemGroupType) {
    content { id uuid active currentStock shopStoreUuid
      item { id uuid itemCode itemName unitOfMeasure description }
      itemGroup { groupCode groupName itemGroupType }
      shopStore { name administrativeArea { areaName } } }
    totalElements totalPages size last first number } }`;
  const TX_OP = 'binCardItemTransactionsMyShopByItemId';
  const TX_Q = `query binCardItemTransactionsMyShopByItemId($pageableParam: PageableParamInput, $transactionStatus: ItemTransactionStatus, $endDate: String, $startDate: String, $itemId: Long) {
  binCardItemTransactionsMyShopByItemId(pageableParam: $pageableParam, transactionStatus: $transactionStatus, endDate: $endDate, startDate: $startDate, itemId: $itemId) {
    content { id uuid createdAt binCard { id }
      dispatchNote { id dtcv { id referenceNumber } }
      item { id uuid description itemCode itemName }
      localPurchaseOrder { id } lpoItem { id } lpoItemReceived { id quantity unitPrice }
      quantity currentStock transactionStatus unitBuyPrice unitSalePrice active
      receiptVoucher { id uuid invoiceNo carrierNo receiptVoucherNo }
      issueNoteItem { id requisitionRequest { id trackingNumber } } attachmentUrl }
    totalElements totalPages size last first number } }`;

  // ----- other depots (admin / multi-depot view): same fields, plus the depot uuid -----
  const ALL_OP = 'allBinCardsPageable';
  const ALL_Q = `query allBinCardsPageable($pageableParam: PageableParamInput) {
  allBinCardsPageable(pageableParam: $pageableParam) {
    content { id uuid active currentStock shopStoreUuid
      item { id uuid itemCode itemName unitOfMeasure description }
      itemGroup { groupCode groupName itemGroupType }
      shopStore { name administrativeArea { uuid areaName } } }
    totalElements totalPages size last first number } }`;
  const DEPOT_OP = 'shopStores';
  const DEPOT_Q = `query shopStores($pageableParam: PageableParamInput) {
  shopStores(pageableParam: $pageableParam) {
    content { id uuid active name administrativeArea { uuid } }
    totalElements totalPages size last first number } }`;
  const TXD_OP = 'binCardItemTransactionsByShopUuidAndItemId';
  const TXD_Q = TX_Q.replace('query binCardItemTransactionsMyShopByItemId(', 'query binCardItemTransactionsByShopUuidAndItemId($shopStoreUuid: String, ')
    .replace('binCardItemTransactionsMyShopByItemId(pageableParam', 'binCardItemTransactionsByShopUuidAndItemId(shopStoreUuid: $shopStoreUuid, pageableParam');

  const EXP_OP = 'exportIssueNoteItemsInShop';
  const EXP_Q = `query exportIssueNoteItemsInShop($exportDocType: ExportDocType, $endDate: LocalDate, $startDate: LocalDate) {
  exportIssueNoteItemsInShop(exportDocType: $exportDocType, endDate: $endDate, startDate: $startDate) { code data } }`;

  // ---------- bridge to the page (inject.js) ----------
  function bridge(type, payload) {
    return new Promise((resolve, reject) => {
      const id = Math.random().toString(36).slice(2);
      const h = ev => {
        const d = ev.data;
        if (ev.source !== window || !d || d.__gpsaBin !== 'res' || d.id !== id) return;
        window.removeEventListener('message', h); clearTimeout(t);
        d.error ? reject(new Error(d.error)) : resolve(d.result);
      };
      const t = setTimeout(() => { window.removeEventListener('message', h); reject(new Error('Timeout (no reply from page)')); }, 90000);
      window.addEventListener('message', h);
      window.postMessage({ __gpsaBin: 'req', id, type, payload }, '*');
    });
  }
  let conn = { captured: false, templates: {} };
  const refreshConn = async () => { try { conn = await bridge('status'); } catch (e) {} return conn; };
  const call = async (op, query, variables, timeout) => {
    const json = await bridge('gql', { operationName: op, query, variables, timeout });
    if (json.errors && json.errors.length && !(json.data && json.data[op])) throw new Error(json.errors.map(e => e.message).join('; ').slice(0, 300));
    return json.data && json.data[op];
  };
  const dirCase = (tplDir, dir) => (tplDir && /^[a-z]+$/.test(tplDir) ? dir.toLowerCase() : dir.toUpperCase());

  /** fetch every page of a pageable query; tolerant to page-index vs offset semantics of "first" */
  async function pagedQuery(op, query, baseVars, size, defaultSort) {
    const tplP = ((conn.templates || {})[op] || {}).pageableParam || {};
    const variants = [
      { sortBy: typeof tplP.sortBy === 'string' && tplP.sortBy ? tplP.sortBy : defaultSort, sortDirection: dirCase(tplP.sortDirection, 'ASC') },
      {},
    ];
    let lastErr;
    for (const extra of variants) {
      try {
        let page = 0, mode = 'index'; const out = [], seen = new Set();
        for (let guard = 0; guard < 400; guard++) {
          const first = mode === 'index' ? page : page * size;
          const d = await call(op, query, { ...baseVars, pageableParam: { first, size, ...extra } });
          if (!d) throw new Error('Empty response for ' + op);
          if (page > 0 && mode === 'index' && d.number != null && d.number !== page) { mode = 'offset'; continue; }
          let added = 0;
          for (const c of d.content || []) { const k = c.id != null ? c.id : c.uuid; if (!seen.has(k)) { seen.add(k); out.push(c); added++; } }
          if (d.last || !(d.content || []).length || !added || (d.totalElements != null && out.length >= d.totalElements)) break;
          page++;
        }
        return out;
      } catch (e) { lastErr = e; }
    }
    throw lastErr;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const isBusy = e => /HTTP 50[234]|HTTP 408|HTTP 429|busy|timed out|Failed to fetch|NetworkError/i.test(String((e && e.message) || e));
  /** fast path: first page tells totalPages, the rest are fetched in parallel (5 at a time, each page retried).
   *  If the server answers 504 / times out, the page size is halved (size -> size/2 -> size/4) instead of hammering it.
   *  onFirst(rows) lets the UI show the first rows immediately while the remaining pages are still loading. */
  async function pagedFast(op, query, baseVars, size, defaultSort, onProg, onFirst) {
    const tplP = ((conn.templates || {})[op] || {}).pageableParam || {};
    const extra = { sortBy: typeof tplP.sortBy === 'string' && tplP.sortBy ? tplP.sortBy : defaultSort, sortDirection: dirCase(tplP.sortDirection, 'ASC') };
    const sizes = [size, Math.max(25, size >> 1), Math.max(25, size >> 2)].filter((v, i, a) => a.indexOf(v) === i);
    const attempt = async sz => {
      const at = pg => call(op, query, { ...baseVars, pageableParam: { first: pg, size: sz, ...extra } });
      const first = await at(0);
      if (!first) throw new Error('empty');
      const out = [], seen = new Set();
      const add = d => { for (const c of (d && d.content) || []) { const k = c.id != null ? c.id : c.uuid; if (!seen.has(k)) { seen.add(k); out.push(c); } } };
      add(first);
      if (onFirst) { try { onFirst(out.slice(), Number(first.totalElements) || 0); } catch (e) {} }
      const pages = Number(first.totalPages) || 1;
      if (first.last || pages <= 1 || !(first.content || []).length) return out;
      const queue = []; for (let i = 1; i < pages; i++) queue.push(i);
      const got = {}; let ok = true, done = 1;
      const atRetry = async pg => { let err; for (let k = 0; k < 3; k++) { try { return await at(pg); } catch (e) { err = e; if (!isBusy(e)) throw e; await sleep(300 * (k + 1)); } } throw err; };
      const worker = async () => {
        while (ok && queue.length) {
          const pg = queue.shift(); const d = await atRetry(pg);
          if (!d || (d.number != null && d.number !== pg)) { ok = false; return; }
          got[pg] = d; done++; if (onProg) onProg(done, pages);
        }
      };
      try { await Promise.all(Array.from({ length: Math.min(5, pages - 1) }, worker)); } catch (e) { ok = false; queue.length = 0; throw e; }
      if (!ok) throw new Error('page index mismatch');
      for (let i = 1; i < pages; i++) add(got[i]);
      if (first.totalElements != null && out.length < first.totalElements) throw new Error('short result');
      return out;
    };
    let lastErr;
    for (const sz of sizes) {
      try { return await attempt(sz); }
      catch (e) {
        lastErr = e; lastDebug.fastPageFallback = String((e && e.message) || e);
        if (!isBusy(e)) return pagedQuery(op, query, baseVars, size, defaultSort);   // not a load problem: old safe sequential path
        await sleep(500);   // busy server: let it breathe, then retry with smaller pages
      }
    }
    throw lastErr;
  }

  // small IndexedDB key-value cache: item lists show instantly on the next opening and are refreshed in the background
  const kv = (() => {
    let p;
    const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('gpsa-bin-card', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
    const run = (mode, f) => open().then(db => new Promise((res, rej) => { const t = db.transaction('kv', mode); const q = f(t.objectStore('kv')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
    return { get: k => run('readonly', s => s.get(k)).catch(() => null), set: (k, v) => run('readwrite', s => s.put(v, k)).catch(() => {}) };
  })();

  // ---------- UI ----------
  const host = document.createElement('div');
  host.id = 'gpsa-bincard-root';
  host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483646;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
<style>
  *{box-sizing:border-box;font-family:Segoe UI,Roboto,Arial,sans-serif}
  /* floating icon (default state) */
  #tab{position:fixed;left:0;top:0;width:62px;height:62px;border-radius:14px;background:transparent;border:0;display:flex;align-items:center;justify-content:center;cursor:grab;box-shadow:0 3px 12px #0006;user-select:none;-webkit-user-select:none;touch-action:none;overflow:hidden;padding:0}
  #tab img{width:100%;height:100%;object-fit:cover;border-radius:14px;pointer-events:none;-webkit-user-drag:none}
  #tab.drag{cursor:grabbing;box-shadow:0 8px 20px #0008}
  /* window */
  #panel{display:none;position:fixed;flex-direction:column;background:#e8f6ea url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABQAAAALQCAMAAAD4oy1kAAAAYFBMVEX/+97/+t7/+t3++t7++d79+d/7+eH8+N/5+OL59t/2+OT09+bx9+nr9vXq9ers9ubo9fjo9enm9fzm9fvl9fzn9e/28+Dz8OHw7eLr6uTp6OXn5+Xn5ubm5ubl5ubl5ebBMIAXAAAVQElEQVR42u3d7VLbVhiFUZ0aYxtoQkkG82FL93+XJST9QRIKtsiMz7vXcwmZalfS4ljDP1L5Ltrxre73Vbo7O/6fYXH1pWKDi0Plu1wcf+Ev78Yi8zfdr47/Z/ir5v4ZQNXv84wbn7atcvs33m+G4/fv4vqrAZR63L/ljP27fawygI+3M+7/1n9/dQcoddin9fEX/rB5KPMCcDvjfwPLqvtnAAVA/g9AJgDyDUCq7p8BVHUAaQAEgBhAARAAciyAGEAJgAAQAygBEABiACUAkgAgN18MoBQGIGcApDqAGEABEADyBoDcGEAJgAAQAygBEABiACUA0sUDMAAxgAIgAASAGEABkDQAaQDEACpu/1YABIAYQAEQAAJADKAACADxDRADqAQAWQAQAGIAFfoCcAlAAIgBFAABIADEAAqAABAAYgAFQN4AkDIvAJ0AMYACIKEAMgIQAygAAkAAiAEUAAEgAMQACoAAEABiAAVAAEjyCRADKAACQH4ta/8MoAAIAMkEEAMoAPLjBSAAyQMQAygA8j0AEgggBlAABIDEAogBFAABILEAYgAFQEoByP5hHoAYQAmAABADKAEQAGIAJQACQAygBEAAiAGUAAgAMYASAAEgBlACIADEAEoABIAYQAmA+AaIAZQACAAxgBIA+WMAMgAQAygAAkAAiAEUAAEgAMQACoAAkP99AL78YgAlAJIKIDcGUAIgkQByHv0C0AAKgAAQAygBEABiAKUIAJkACAAxgAIgAMQASgAEgBhACYAAEAMoARAAYgAlAAJADKAEQACIAZQACAAxgBIAASAGUAIgAMQASgAEgBhACYD8WQAZAIgBFAABIADEAAqAABAAYgAFQMoDyB6AGEABEAACQAygAIgTIAcAiAdgAygAAkBkAAVAAIgBlIoDSJkXgADEAAqAABAAYgAFQAAIADGAAiCvB0AAiAEUAAEgMoBKA5ARgAAQAygAAkBkAAVAfANEBlAABIAYQOmUmwUgdX4CBoAYQAEQAAJADKAACAABIAZQAMQ3QACIARQAqQwgDYAYQAEQAAJADKAACAABIAZQAASAABADKAACQH4LIEbOAKrL/TsHIADEAAqAABAAYgAFQHwDBIAYQAGQNwCkyv3fBEAMoAAIAHECxAAKgAAQAGIABUAACAAxgAIgAASAGEABEAACQAygAAgAASAGUAAEgMgAKgdABgACQAygAAgAkQFUGoDsAQgAMYACIABEBlAABIDIAAqAABAZQAGQ0weQOe8BAIgBFAABIDKAAiAARAZQAASAyAAKgAAQGUABEABiAF14AiAAxABKAASAGEAJgAAQAygBEABiACUAAkAMoARAAIgBlAAIADGAEgABIAZQAiAAxABKAASAGEAJgAAQAygBEABiACUA8tEA0gCIARQA6bm7Ge8BFvbPAAqAABAZQAEQACIDKACSACBrAGIABUCcAJEBFAABIDKAAiAARAZQAKQwgFxbMAMoANIvgNwCEAMoAAJAAIgBFAABIADEAAqAJADICoAYQAGQSAAZAYgBFAABIADEAAqAABAAYgAFQAAIADGAAiAABIAYQAEQAAJADKAACAABIAZQmQDyAEAAiAFUJIA0AAJADKAACACRARQAASAygMoAkF0dAGkAxAAKgGQCyBaAGEABEAACQAygAAgAASAGUMUfgAEIADGAAiDBADICEAMoAAJAAIgBFABJA5AzAGIAFdflHAC5GwEIADGAAiAARAZQAASAyACqj/1bAxAAYgAV2ry/gAYgzwDi/s8ACoAAEBlAARAAIgOo4gBS5iPAAMQACoAcCiBVHoB3AMQACoAAECdADKAACAABIAZQACQCQDYAxAAKgAAQAGIABUAAyDsDIAZQACQWQK7snwEUAMn8C2gAYgAVCCALAAJADKAACACRAVQagOwBCAAxgAIgAEQGUACkwyYAYgAFQAAIADGAAiAABIAYQAGQBADZAxADKAACQI4BENNkAAVAAIgMoAAIAJEBVG0AuS0DII8AxAAKgBzSAEB8A8QACoA4ASIDKAACQGQABUA6A5ABgBhAARAAAkAMoAAIAHnf/i0BiAEUAAEgMoBKAZAlAHm+AQQgBlAABIDIAAqAhAGIF4AGUHkAsgEgAMQAKhZAJgACQAygAIgTIDKACgKQBkCeH4AvAIgBFAABIDKAAiAARAZQAASAyAAKgDgBIgOoE3sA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") center/cover no-repeat;border:2px solid #0b5d1e;border-radius:10px;box-shadow:0 6px 24px #0006;color:#111;min-width:0}
  .open #panel{display:flex}.open #tab{display:none}
  #panel.max{left:0!important;top:0!important;width:100vw!important;height:100vh!important;height:100dvh!important;border:0;border-radius:0;box-shadow:none}
  #hdr{flex:0 0 auto;background:#0b5d1e;color:#ffd800;padding:6px 8px 6px 12px;font-weight:700;font-size:14px;display:flex;justify-content:space-between;align-items:center;border-radius:8px 8px 0 0;cursor:move;user-select:none;-webkit-user-select:none;touch-action:none}
  .max #hdr{cursor:default;border-radius:0;padding-top:calc(6px + env(safe-area-inset-top,0px))}
  #hdr .ttl{display:flex;align-items:center;gap:12px;padding-left:10px}
  #hdr .ttl img{width:30px;height:30px;border-radius:7px;pointer-events:none;-webkit-user-drag:none;flex:0 0 auto}
  #hdr .btns{display:flex;gap:2px}
  .wb{background:none;border:0;color:#fff;width:36px;height:32px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;padding:0}
  .wb:hover{background:#ffffff2e}
  .wb svg{width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2}
  .body{flex:1 1 auto;min-height:0;overflow:auto;padding:12px;display:flex;flex-direction:column;align-items:center;gap:9px}
  .body>*{width:100%;max-width:720px}
  label{font-size:12px;font-weight:600;color:#333;display:block;margin-bottom:3px}
  #wrap{--ctl:38px}#panel.max{--ctl:46px}
  select,input[type=date],input[type=text]{box-sizing:border-box;display:block;width:100%;min-width:0;max-width:100%;height:var(--ctl);margin:0;padding:0 9px;border:1px solid #9aa;border-radius:6px;font-size:13px;line-height:normal;background:#fff;color:#111}
  input[type=date]{padding-right:6px}
  .cb{position:relative}
  .cb.open{z-index:30}
  .cb>input.main{padding-right:28px;cursor:pointer;text-overflow:ellipsis;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%23555' stroke-width='2'/%3E%3C/svg%3E") no-repeat right 8px center}
  .cb>input.main:not([readonly]){cursor:text}
  .cb .list{display:none;position:absolute;left:0;right:0;top:100%;margin-top:2px;max-height:min(280px,45vh);overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;touch-action:pan-y;background:#fff;border:1px solid #0b5d1e;border-radius:6px;box-shadow:0 4px 12px #0004;z-index:20}
  .cb.open .list{display:block}
  .cb .lhead{position:sticky;top:0;z-index:1;background:#fff;padding:6px;border-bottom:1px solid #cdd}
  .cb .ri{padding:7px 9px;font-size:12px;cursor:pointer;border-bottom:1px solid #eef;overflow-wrap:anywhere}
  .cb .ri:hover,.cb .ri.hl{background:#e3f1e6}
  .cb .ri.sel{font-weight:700;color:#0b5d1e}
  .cb .ri.none{color:#888;cursor:default;background:#fff}
  .chips{display:flex;gap:5px;flex-wrap:wrap}
  .chip{border:1px solid #0b5d1e;border-radius:14px;padding:3px 10px;font-size:12px;cursor:pointer;background:#fff;color:#0b5d1e;user-select:none}
  .chip.on{background:#0b5d1e;color:#fff}
  .row{display:flex;gap:8px}.row>div{flex:1 1 0;min-width:0}
  .body>*{min-width:0}
  button.act{padding:9px;border:0;border-radius:6px;font-weight:700;font-size:13px;cursor:pointer}
  #gen{background:#0b5d1e;color:#fff}
  button:disabled{opacity:.55;cursor:wait}
  #status{font-size:12px;font-weight:600;color:#0b5d1e}
  #msg{font-size:12px;line-height:1.45;white-space:pre-wrap;border-radius:6px;padding:0}
  #msg.ok{background:#e6f6ea;color:#0a4a1a;padding:8px}#msg.err{background:#fdeaea;color:#8a1111;padding:8px}#msg.warn{background:#fff6dc;color:#6b4e00;padding:8px}#msg.info{background:#eef3fb;color:#123;padding:8px}
  #brand{text-align:center;font-size:13px;font-weight:800;letter-spacing:2px;color:#0b5d1e;padding:10px 0 4px;user-select:none}
  .max #brand{font-size:16px}
  #powered{text-align:center;font-size:9px;font-weight:400;letter-spacing:.8px;color:rgba(11,93,30,.38);padding:8px 0 0;user-select:none;pointer-events:none}
  .max #powered{font-size:10px}
  #reload{background:none;border:0;color:#789;font-size:12px;text-decoration:underline;cursor:pointer;padding:6px 0;text-align:center}
  /* full-screen: use the space, bigger controls */
  .max .body{padding:26px 20px;gap:16px}
  .max .body>*{max-width:1000px}
  .max label{font-size:15px;margin-bottom:6px}
  .max select,.max input[type=date],.max input[type=text]{padding:0 14px;font-size:16px;border-radius:8px}
  .max input[type=date]{padding-right:8px}
  .max .cb .ri{padding:12px;font-size:15px}
  .max .chips{gap:10px}.max .chip{padding:7px 18px;font-size:15px;border-radius:20px}
  .max .row{gap:16px}
  .max button.act{padding:15px;font-size:16px;border-radius:8px}
  .max #status{font-size:15px}
  .max #msg{font-size:15px}.max #msg.ok,.max #msg.err,.max #msg.warn,.max #msg.info{padding:14px}
  .max #reload{font-size:14px}
  /* resize handles (hidden when full screen) */
  .h{position:absolute;z-index:5;touch-action:none}
  .max .h{display:none}
  .h.n{top:-5px;left:14px;right:14px;height:10px;cursor:ns-resize}
  .h.s{bottom:-5px;left:14px;right:14px;height:10px;cursor:ns-resize}
  .h.e{right:-5px;top:14px;bottom:14px;width:10px;cursor:ew-resize}
  .h.w{left:-5px;top:14px;bottom:14px;width:10px;cursor:ew-resize}
  .h.ne{top:-6px;right:-6px;width:22px;height:22px;cursor:nesw-resize}
  .h.nw{top:-6px;left:-6px;width:22px;height:22px;cursor:nwse-resize}
  .h.sw{bottom:-6px;left:-6px;width:22px;height:22px;cursor:nesw-resize}
  .h.se{bottom:0;right:0;width:20px;height:20px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 52%,#0b5d1e99 52%,#0b5d1e99 60%,transparent 60%,transparent 72%,#0b5d1e99 72%,#0b5d1e99 80%,transparent 80%)}
  @media (pointer:coarse){
    .h.n,.h.s{height:22px}.h.n{top:-11px}.h.s{bottom:-11px}
    .h.e,.h.w{width:22px}.h.e{right:-11px}.h.w{left:-11px}
    .h.ne,.h.nw,.h.sw{width:34px;height:34px}.h.ne{top:-12px;right:-12px}.h.nw{top:-12px;left:-12px}.h.sw{bottom:-12px;left:-12px}
    .h.se{width:34px;height:34px}
    .wb{width:42px;height:38px}
    #wrap{--ctl:42px}#panel.max{--ctl:48px}
    select,input[type=date],input[type=text]{font-size:16px}
  }
</style>
<div id="wrap">
  <div id="tab" title="GPSA BIN CARD (click to open, drag to move)"><img id="tabimg" alt="GPSA BIN CARD" draggable="false"></div>
  <div id="panel">
    <div id="hdr"><span class="ttl"><img id="hdrimg" alt="" draggable="false"><span>GPSA &bull; BIN CARD Generator</span></span>
      <div class="btns">
        <button class="wb" id="min" title="Minimize to icon"><svg viewBox="0 0 14 14"><path d="M2 11h10"/></svg></button>
        <button class="wb" id="max" title="Full screen"></button>
      </div>
    </div>
    <div class="body">
      <div id="status">Not connected yet</div>
      <div><label>Depot</label><div id="depot"></div></div>
      <div><label>Category (all item types in GIMIS)</label><div id="cat"></div></div>
      <div><label>Item (from GIMIS Depot Bin Card)</label><div id="item"></div></div>
      <div><label>Report type</label><div class="chips" id="rchips"><span class="chip on" data-r="detail">Every transaction</span><span class="chip" data-r="day">Day</span><span class="chip" data-r="month">Month</span><span class="chip" data-r="year">Year</span></div></div>
      <div><label>Report format</label><div class="chips" id="fchips"><span class="chip on" data-f="long">Long Format</span><span class="chip" data-f="small">Smaller Format</span></div></div>
      <div><label>VOUCHER NO column for ISSUE rows</label><div class="chips" id="tokchips"><span class="chip on" data-t="tok">Tokens</span><span class="chip" data-t="rq">Voucher numbers</span><span class="chip" data-t="none">Empty</span></div></div>
      <div class="row" id="yrow" style="display:none"><div><label>From year</label><select id="yfrom"></select></div><div><label>To year</label><select id="yto"></select></div></div>
      <div class="row" id="drow"><div><label>From</label><input type="date" id="from"></div><div><label>To</label><input type="date" id="to"></div></div>
      <button class="act" id="gen">Generate BIN CARD (Excel)</button>
      <div id="msg"></div>
      <div id="brand">GPSA BIN CARD</div>
      <div id="powered">Powered By e-LAPS</div>
      <button id="reload">Reload items</button>
    </div>
    <div class="h n" data-d="n"></div><div class="h s" data-d="s"></div><div class="h e" data-d="e"></div><div class="h w" data-d="w"></div>
    <div class="h ne" data-d="ne"></div><div class="h nw" data-d="nw"></div><div class="h sw" data-d="sw"></div><div class="h se" data-d="se"></div>
  </div>
</div>`;
  document.documentElement.appendChild(host);
  const $ = id => root.getElementById(id);
  const wrap = $('wrap');

  /**
   * Searchable drop-down (no <select>, no thousands of <option> nodes: only the first rows are drawn, the rest is found by typing).
   * - the choice is made on `click` (the LAST event of a tap) and the list closes only then, so the finger can never "fall through" onto the box underneath;
   * - a tap anywhere outside the open list closes it (the list never stays on top of the dates / buttons);
   * - phones/tablets: no keyboard pops up on the first tap; the search box sits at the top of the list.
   */
  const TOUCH = !!(window.matchMedia && window.matchMedia('(pointer:coarse)').matches);
  let openCombo = null;
  document.addEventListener('pointerdown', e => { if (openCombo && !e.composedPath().includes(openCombo.box)) openCombo.close(); }, true);

  function combo(box, placeholder) {
    const MAXROWS = 100;
    box.classList.add('cb');
    const inp = document.createElement('input'); inp.type = 'text'; inp.className = 'main'; inp.autocomplete = 'off'; inp.spellcheck = false; inp.placeholder = placeholder || 'Select...';
    inp.setAttribute('autocapitalize', 'off'); inp.setAttribute('autocorrect', 'off');
    if (TOUCH) { inp.readOnly = true; inp.setAttribute('inputmode', 'none'); }
    const list = document.createElement('div'); list.className = 'list';
    const head = document.createElement('div'); head.className = 'lhead';
    const qi = document.createElement('input'); qi.type = 'text'; qi.autocomplete = 'off'; qi.spellcheck = false; qi.placeholder = 'Type to search...';
    qi.setAttribute('autocapitalize', 'off'); qi.setAttribute('autocorrect', 'off');
    head.appendChild(qi);
    const rows = document.createElement('div');
    list.append(head, rows); box.append(inp, list);

    let opts = [], val = '', shown = [], hi = 0, isOpen = false, curQ = '';
    const c = { box, onchange: null };
    const labelOf = v => { const o = opts.find(x => x.v === v); return o ? o.t : ''; };
    const sync = () => { inp.value = labelOf(val); };
    const paint = () => {
      rows.textContent = '';
      const frag = document.createDocumentFragment();
      const note = t => { const d = document.createElement('div'); d.className = 'ri none'; d.textContent = t; frag.appendChild(d); };
      if (!shown.length) note('No match');
      const n = Math.min(shown.length, MAXROWS);
      for (let k = 0; k < n; k++) {
        const d = document.createElement('div'); d.className = 'ri' + (k === hi ? ' hl' : '') + (shown[k].v === val ? ' sel' : '');
        d.textContent = shown[k].t; d.dataset.i = String(k); frag.appendChild(d);
      }
      if (shown.length > n) note('... ' + (shown.length - n) + ' more - type to narrow the list');
      rows.appendChild(frag);
    };
    const filter = q => {
      curQ = q;
      const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
      shown = words.length ? opts.filter(o => words.every(w => o.s.includes(w))) : opts;
      hi = 0; paint();
    };
    const keepHi = () => {
      const h = rows.querySelector('.hl'); if (!h) return;
      const top = h.offsetTop, bot = top + h.offsetHeight, hh = TOUCH ? head.offsetHeight : 0;
      if (top < list.scrollTop + hh) list.scrollTop = Math.max(0, top - hh); else if (bot > list.scrollTop + list.clientHeight) list.scrollTop = bot - list.clientHeight;
    };
    const open = () => {
      if (isOpen) return;
      if (openCombo && openCombo !== c) openCombo.close();
      isOpen = true; openCombo = c; box.classList.add('open');
      head.style.display = TOUCH && opts.length > 8 ? '' : 'none';
      qi.value = ''; if (!TOUCH) inp.select();
      filter('');
      const sel = rows.querySelector('.sel'); if (sel) list.scrollTop = Math.max(0, sel.offsetTop - 90); else list.scrollTop = 0;
    };
    const close = () => {
      if (!isOpen) return;
      isOpen = false; if (openCombo === c) openCombo = null;
      box.classList.remove('open'); qi.blur(); sync();
    };
    const pick = o => { val = o.v; close(); inp.blur(); if (c.onchange) c.onchange(val); };

    // choose on click (never on mousedown/touchstart); keep the focus where it is so nothing blurs/closes early
    list.addEventListener('mousedown', e => { if (e.target !== qi) e.preventDefault(); });
    rows.addEventListener('click', e => { const d = e.target.closest('.ri[data-i]'); if (d && shown[+d.dataset.i]) pick(shown[+d.dataset.i]); });
    inp.addEventListener('click', () => { if (TOUCH && isOpen) close(); else open(); });
    inp.addEventListener('focus', () => { if (!TOUCH) open(); });
    inp.addEventListener('input', () => { if (!TOUCH) { open(); filter(inp.value); } });
    qi.addEventListener('input', () => filter(qi.value));
    inp.addEventListener('blur', () => { if (!TOUCH) setTimeout(() => { if (isOpen && root.activeElement !== inp) close(); }, 150); });
    const keys = e => {
      if (e.key === 'ArrowDown') { hi = Math.max(0, Math.min(Math.min(shown.length, MAXROWS) - 1, hi + 1)); paint(); keepHi(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); paint(); keepHi(); e.preventDefault(); }
      else if (e.key === 'Enter') { if (shown[hi]) pick(shown[hi]); e.preventDefault(); }
      else if (e.key === 'Escape') { close(); inp.blur(); }
    };
    inp.addEventListener('keydown', keys); qi.addEventListener('keydown', keys);

    c.set = arr => {
      opts = arr.map(o => ({ v: o.v, t: o.t, s: o.t.toLowerCase() })); shown = opts;
      if (!opts.some(o => o.v === val)) val = '';
      if (isOpen) filter(curQ); else sync();
    };
    c.close = close;
    c.count = () => opts.length;
    Object.defineProperty(c, 'value', { get: () => val, set: v => { val = v; if (!isOpen) sync(); } });
    return c;
  }
  const cDepot = combo($('depot'), 'Select depot'), cCat = combo($('cat'), 'Select category'), cItem = combo($('item'), 'Select item');
  cDepot.set([{ v: '', t: 'My depot (default)' }]); cCat.set([{ v: '', t: 'All categories' }]); cItem.set([{ v: '', t: '- load items first -' }]);

  let items = [], cat = '', query = '', lastDebug = {}, loadedOnce = false;
  const say = (text, cls) => { const m = $('msg'); m.textContent = text; m.className = cls || ''; };
  const setStatus = t => { $('status').textContent = t; };
  const busy = b => { $('gen').disabled = b; };

  const today = Core.localParts(Date.now()).ymd;
  $('to').value = today; $('from').value = today.slice(0, 8) + '01';

  // ---------- floating icon + resizable window ----------
  const panel = $('panel'), hdr = $('hdr'), tab = $('tab');
  const LOGO_FALLBACK = 'data:image/png;base64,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';
  for (const im of [$('tabimg'), $('hdrimg')]) { let u = ''; try { u = chrome.runtime.getURL('icons/icon128.png'); } catch (e) {} im.onerror = () => { im.onerror = null; im.src = LOGO_FALLBACK; }; im.src = u || LOGO_FALLBACK; }
  const ICON = 62, MIN_W = 300, MIN_H = 330;
  const vw = () => window.innerWidth, vh = () => window.innerHeight;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const cap = (el, id) => { try { el.setPointerCapture(id); } catch (e) {} };
  let maxed = false;  // opens as a window at the top-right corner
  const TOPRIGHT = () => ({ x: Math.max(0, vw() - 410), y: 10, w: 400, h: Math.min(620, Math.max(330, vh() - 20)) });
  let rect = TOPRIGHT();
  try { const r = JSON.parse(localStorage.getItem('gpsa-bincard-rect') || 'null'); if (r && Number.isFinite(r.w) && Number.isFinite(r.h)) { rect.w = r.w; rect.h = r.h; rect.x = Math.max(0, vw() - rect.w - 10); rect.y = 10; } } catch (e) {}
  const saveRect = () => { try { localStorage.setItem('gpsa-bincard-rect', JSON.stringify(rect)); } catch (e) {} };
  const SVG_MAX = '<svg viewBox="0 0 14 14"><rect x="2" y="2" width="10" height="10"/></svg>';
  const SVG_RESTORE = '<svg viewBox="0 0 14 14"><rect x="2" y="4.5" width="7.5" height="7.5"/><path d="M4.5 4.5V2h7.5v7.5H9.5"/></svg>';
  function fitRect() {
    const mw = Math.min(MIN_W, vw()), mh = Math.min(MIN_H, vh());
    rect.w = clamp(rect.w, mw, vw()); rect.h = clamp(rect.h, mh, vh());
    rect.x = clamp(rect.x, 0, vw() - rect.w); rect.y = clamp(rect.y, 0, vh() - rect.h);
  }
  function paintWin() {
    panel.classList.toggle('max', maxed);
    if (maxed) { panel.style.left = panel.style.top = panel.style.width = panel.style.height = ''; }
    else { fitRect(); panel.style.left = rect.x + 'px'; panel.style.top = rect.y + 'px'; panel.style.width = rect.w + 'px'; panel.style.height = rect.h + 'px'; }
    $('max').innerHTML = maxed ? SVG_RESTORE : SVG_MAX;
    $('max').title = maxed ? 'Restore (resizable window)' : 'Full screen';
  }
  const toggleMax = () => { maxed = !maxed; paintWin(); };
  const setOpen = o => {
    wrap.classList.toggle('open', o);
    if (o) { maxed = !!window.__BINCARD_APP__ || vw() < 700; rect.x = Math.max(0, vw() - rect.w - 10); rect.y = 10; paintWin(); }
    if (o && !loadedOnce) { loadedOnce = true; setTimeout(loadItems, 300); }
  };
  $('min').onclick = () => setOpen(false);
  $('max').onclick = toggleMax;
  hdr.addEventListener('dblclick', e => { if (!e.target.closest('button')) toggleMax(); });

  // move the window by its title bar (only when it is not full screen)
  hdr.addEventListener('pointerdown', e => {
    if (maxed || e.button > 0 || e.target.closest('button')) return;
    const sx = e.clientX, sy = e.clientY, ox = rect.x, oy = rect.y;
    cap(hdr, e.pointerId);
    const mv = ev => { rect.x = ox + ev.clientX - sx; rect.y = oy + ev.clientY - sy; paintWin(); };
    const up = () => { hdr.removeEventListener('pointermove', mv); hdr.removeEventListener('pointerup', up); hdr.removeEventListener('pointercancel', up); saveRect(); };
    hdr.addEventListener('pointermove', mv); hdr.addEventListener('pointerup', up); hdr.addEventListener('pointercancel', up);
  });

  // resize from any edge or corner, any size from small up to full screen
  root.querySelectorAll('.h').forEach(handle => handle.addEventListener('pointerdown', e => {
    if (maxed || e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    const dir = handle.dataset.d, s = { x: rect.x, y: rect.y, w: rect.w, h: rect.h }, sx = e.clientX, sy = e.clientY;
    const mw = Math.min(MIN_W, vw()), mh = Math.min(MIN_H, vh());
    cap(handle, e.pointerId);
    const mv = ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      let x = s.x, y = s.y, w = s.w, hh = s.h;
      if (dir.includes('e')) w = clamp(s.w + dx, mw, vw() - s.x);
      if (dir.includes('s')) hh = clamp(s.h + dy, mh, vh() - s.y);
      if (dir.includes('w')) { const r = s.x + s.w; w = clamp(s.w - dx, mw, r); x = r - w; }
      if (dir.includes('n')) { const b = s.y + s.h; hh = clamp(s.h - dy, mh, b); y = b - hh; }
      rect = { x, y, w, h: hh }; paintWin();
    };
    const up = () => { handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); saveRect(); };
    handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
  }));

  // floating icon: click = open, drag = move (snaps to the nearest side)
  let ipos = { x: vw() - ICON - 10, y: 10 };
  try { const r = JSON.parse(localStorage.getItem('gpsa-bincard-icon2') || 'null'); if (r && Number.isFinite(r.x) && Number.isFinite(r.y)) ipos = r; } catch (e) {}
  const placeIcon = () => { ipos.x = clamp(ipos.x, 0, Math.max(0, vw() - ICON)); ipos.y = clamp(ipos.y, 0, Math.max(0, vh() - ICON)); tab.style.left = ipos.x + 'px'; tab.style.top = ipos.y + 'px'; };
  tab.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    const sx = e.clientX, sy = e.clientY, ox = ipos.x, oy = ipos.y; let moved = false;
    cap(tab, e.pointerId);
    const mv = ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      moved = true; tab.classList.add('drag'); ipos.x = ox + dx; ipos.y = oy + dy; placeIcon();
    };
    const up = ev => {
      tab.removeEventListener('pointermove', mv); tab.removeEventListener('pointerup', up); tab.removeEventListener('pointercancel', up);
      tab.classList.remove('drag');
      if (moved) { ipos.x = ipos.x + ICON / 2 < vw() / 2 ? 8 : vw() - ICON - 8; placeIcon(); try { localStorage.setItem('gpsa-bincard-icon2', JSON.stringify(ipos)); } catch (e2) {} }
      else if (ev.type === 'pointerup') setOpen(true);
    };
    tab.addEventListener('pointermove', mv); tab.addEventListener('pointerup', up); tab.addEventListener('pointercancel', up);
  });
  window.addEventListener('resize', () => { placeIcon(); const ae = root.activeElement; if (!maxed && !(ae && ae.tagName === 'INPUT')) paintWin(); });
  placeIcon(); paintWin();

  const kindOf = it => { const n = (it.name + ' ' + (it.group || '')).toLowerCase(); return /diesel|\bago\b/.test(n) ? 'diesel' : /petrol|\bpms\b|gasoline|unleaded/.test(n) ? 'petrol' : 'other'; };
  /** Fills Category + Item. The item the user chose is kept only while it is still in the list; it is NEVER replaced by another one (the box shows "Select item" instead). */
  function renderItems() {
    const prevItem = cItem.value;
    const counts = new Map();
    for (const i of items) { const g = i.group || 'Uncategorised'; counts.set(g, (counts.get(g) || 0) + 1); }
    if (items.length && cat && !counts.has(cat)) cat = '';   // category does not exist in this depot -> All
    const catOpts = [{ v: '', t: 'All categories (' + items.length + ')' }, ...[...counts.keys()].sort().map(g => ({ v: g, t: g + ' (' + counts.get(g) + ')' }))];
    if (!items.length && cat) catOpts.push({ v: cat, t: cat });   // items still loading: keep showing the category the user chose
    cCat.set(catOpts);
    cCat.value = cat && (counts.has(cat) || !items.length) ? cat : '';   // while items are still loading, `cat` is remembered and re-applied
    const shown = cat ? items.filter(i => (i.group || 'Uncategorised') === cat) : items;
    const first = { v: '', t: shown.length ? '- Select item (' + shown.length + ') -' : (items.length ? '- no item matches -' : '- load items first -') };
    cItem.set([first, ...shown.map(i => ({ v: String(i.binCardId), t: `${i.name} (${i.code}) - stock ${i.stock}${i.unit ? ' ' + i.unit : ''}` }))]);
    cItem.value = prevItem && shown.some(i => String(i.binCardId) === prevItem) ? prevItem : '';
  }
  let vmode = 'tok';   // tok = token from GIMIS report | rq = voucher no (RQ...) from the transactions | none = empty
  try { const v = localStorage.getItem('gpsa-bincard-vmode'); if (v === 'tok' || v === 'rq' || v === 'none') vmode = v; else if (localStorage.getItem('gpsa-bincard-tokens') === '0') vmode = 'none'; } catch (e) {}
  const paintTok = () => root.querySelectorAll('#tokchips .chip').forEach(x => x.classList.toggle('on', x.dataset.t === vmode));
  paintTok();
  $('tokchips').onclick = e => { const c = e.target.closest('.chip'); if (!c) return; vmode = c.dataset.t; try { localStorage.setItem('gpsa-bincard-vmode', vmode); } catch (e2) {} paintTok(); };
  let rformat = 'long';   // long = one wide list | small = printed bin card (two blocks side by side)
  try { if (localStorage.getItem('gpsa-bincard-format') === 'small') rformat = 'small'; } catch (e) {}
  const paintF = () => root.querySelectorAll('#fchips .chip').forEach(x => x.classList.toggle('on', x.dataset.f === rformat));
  paintF();
  $('fchips').onclick = e => { const c = e.target.closest('.chip'); if (!c) return; rformat = c.dataset.f; try { localStorage.setItem('gpsa-bincard-format', rformat); } catch (e2) {} paintF(); };
  const RTYPES = ['detail', 'day', 'month', 'year'];
  let rmode = 'detail';   // detail = every transaction | day / month / year = one total row per period
  try { const v = localStorage.getItem('gpsa-bincard-rmode'); if (RTYPES.includes(v)) rmode = v; } catch (e) {}
  // Year report: whole years only (1 Jan - 31 Dec); the current, unfinished year runs up to today
  const curYear = Number(today.slice(0, 4));
  for (const id of ['yfrom', 'yto']) { for (let y = curYear; y >= 2000; y--) $(id).add(new Option(String(y), String(y))); $(id).value = String(curYear); }
  const paintR = () => {
    root.querySelectorAll('#rchips .chip').forEach(x => x.classList.toggle('on', x.dataset.r === rmode));
    $('yrow').style.display = rmode === 'year' ? '' : 'none';
    $('drow').style.display = rmode === 'year' ? 'none' : '';
  };
  paintR();
  $('rchips').onclick = e => { const c = e.target.closest('.chip'); if (!c) return; rmode = c.dataset.r; try { localStorage.setItem('gpsa-bincard-rmode', rmode); } catch (e2) {} paintR(); };
  // item no printed top-right of the card: "SOS." + the item's GIMIS code (e.g. 22 -> SOS.22)
  const cardCode = it => { const c = String(it && it.code != null ? it.code : '').trim(); return !c ? '' : (/^SOS\./i.test(c) ? c.toUpperCase() : 'SOS.' + c); };
  const loadCode = () => {};
  cCat.onchange = v => { cat = v; renderItems(); loadCode(); };

  const cache = { all: null, mine: null };   // item lists are fetched once per session; switching depot is then instant
  let myDepot = null; // the depot of the logged-in GIMIS session (token report belongs to it)
  const uKey = () => (conn && conn.user) || '';   // cached lists are kept per logged-in user
  const TTL_ALL = 6 * 3600e3;
  async function loadMyDepot() {
    if (myDepot && myDepot.uuid) return myDepot;
    const found = {};
    try {
      const tp = ((conn.templates || {})[LIST_OP] || {}).pageableParam || {};
      const d = await call(LIST_OP, LIST_Q, { pageableParam: { first: 0, size: 1, sortBy: typeof tp.sortBy === 'string' && tp.sortBy ? tp.sortBy : 'id', sortDirection: dirCase(tp.sortDirection, 'ASC') } });
      const r = d && d.content && d.content[0];
      if (r) { found.uuid = r.shopStoreUuid || ''; found.name = (r.shopStore && r.shopStore.name) || ''; }
    } catch (e) { lastDebug.myDepotError = String(e.message || e); }
    myDepot = found; lastDebug.myDepot = found; return found;
  }
  const depotNameOf = u => (depots.find(d => d.uuid === u) || {}).name || '';
  const isOwnDepot = () => {
    if (!depotUuid) return true;
    const m = myDepot || {}, n = depotNameOf(depotUuid);
    return !!((m.uuid && m.uuid === depotUuid) || (m.name && n && m.name.trim().toLowerCase() === n.trim().toLowerCase()));
  };
  let depots = [], depotUuid = '';
  try { depotUuid = localStorage.getItem('gpsa-bincard-depot') || ''; } catch (e) {}
  
  function renderDepots() {
    cDepot.set([{ v: '', t: 'My depot (default)' }, ...depots.map(d => ({ v: d.uuid, t: d.name }))]);
    cDepot.value = depots.some(d => d.uuid === depotUuid) ? depotUuid : '';
    depotUuid = cDepot.value;
  }
  async function loadDepots(force) {
    const uk = uKey();
    if (!force && uk && !depots.length) {
      const c = await kv.get('depots:' + uk);
      if (c && c.rows && c.rows.length) { depots = c.rows; renderDepots(); if (Date.now() - c.t < TTL_ALL) return; }
    }
    try {
      const rows = await pagedFast(DEPOT_OP, DEPOT_Q, {}, 100, 'name');
      depots = rows.filter(d => d && d.uuid && d.name && d.active !== false).sort((a, b) => String(a.name).localeCompare(String(b.name)));
      lastDebug.depotCount = depots.length;
      if (uk && depots.length) kv.set('depots:' + uk, { t: Date.now(), rows: depots });
    } catch (e) { lastDebug.depotError = String(e.message || e); }
    renderDepots();
  }
  cDepot.onchange = v => { depotUuid = v; try { localStorage.setItem('gpsa-bincard-depot', depotUuid); } catch (e) {} if (depotUuid && !(myDepot && myDepot.uuid)) loadMyDepot().then(() => loadItems()); else loadItems(); };

  // raw GraphQL rows are turned into small objects right away (the big "all depots" list stays light in memory and filtering is instant)
  const slim = r => ({
    binCardId: r.id, itemId: r.item.id, name: r.item.itemName || r.item.description || ('Item ' + r.item.id), code: r.item.itemCode || r.item.id,
    stock: r.currentStock, unit: r.item.unitOfMeasure || '', group: r.itemGroup && r.itemGroup.groupName, depot: r.shopStore && r.shopStore.name, shopUuid: r.shopStoreUuid || '',
  });
  const slimAll = raw => raw.filter(r => r && r.item && r.active !== false).map(slim);
  const showItems = rows => {
    items = rows; lastDebug.listSample = rows.slice(0, 2);
    const depot = (items[0] && items[0].depot) || (depotUuid ? depotNameOf(depotUuid) : '') || (myDepot && myDepot.name) || '';
    setStatus(depot ? 'Depot: ' + depot : 'Connected to GIMIS');
    renderItems(); loadCode();
  };
  const rememberMyDepot = rows => { if (rows[0] && rows[0].shopUuid) myDepot = { uuid: rows[0].shopUuid, name: rows[0].depot || '' }; };

  // SIMPLE LOGIC: the item list is ALWAYS your own depot's bin card (one light request, saved for next time).
  // Item ids are the same in every depot, so for another depot we only change the depot used when the report is requested
  // (binCardItemTransactionsByShopUuidAndItemId: depot uuid + item id). Nothing is loaded for "all depots".
  const forDepot = rows => {
    if (!depotUuid || isOwnDepot()) return rows;
    const dn = depotNameOf(depotUuid);
    return rows.map(r => ({ ...r, depot: dn, shopUuid: depotUuid, stock: '' }));
  };
  let loadSeq = 0;
  async function loadItems(force) {
    const seq = ++loadSeq;
    busy(true); say('Loading items from GIMIS...', 'info');
    try {
      await refreshConn();
      const uk = uKey();
      if (depotUuid && !depots.length) await loadDepots(false);
      const fresh = async (partial) => {
        const raw = await pagedFast(LIST_OP, LIST_Q, {}, 100, 'id',
          (d, n) => { if (seq === loadSeq) setStatus('Loading items... page ' + d + ' of ' + n); },
          partial ? (part, total) => { if (seq !== loadSeq) return; const r = slimAll(part); rememberMyDepot(r); showItems(forDepot(r)); setStatus('Loading items... ' + part.length + (total ? ' of ' + total : '')); } : null);
        const rows = slimAll(raw);
        cache.mine = rows; rememberMyDepot(rows);
        if (uk && rows.length) kv.set('mine:' + uk, { t: Date.now(), rows, myDepot });
        return rows;
      };
      let c = null;
      if (!cache.mine && force !== true && uk) { c = await kv.get('mine:' + uk); if (c && c.rows && c.rows.length) { cache.mine = c.rows; if (c.myDepot && c.myDepot.uuid) myDepot = c.myDepot; } else c = null; }
      if (cache.mine && seq === loadSeq && (c || !force)) {
        // instant: show the saved list now, refresh quietly
        showItems(forDepot(cache.mine)); say('', ''); busy(false);
        if (c) {
          setStatus($('status').textContent + ' - updating...');
          fresh(false).then(rows => { if (seq === loadSeq) showItems(forDepot(rows)); }).catch(e => { lastDebug.refreshError = String(e.message || e); if (seq === loadSeq) setStatus($('status').textContent.replace(' - updating...', '')); });
        }
      } else {
        const rows = await fresh(true);
        if (seq !== loadSeq) return;
        if (!myDepot || !myDepot.uuid) await loadMyDepot();
        showItems(forDepot(rows));
        if (!rows.length) say('No bin card items were returned for your account.', 'warn'); else say('', '');
      }
      if (!depots.length) setTimeout(() => { if (!depots.length) loadDepots(force === true); }, 1200);   // depot list only after the items are on screen
    } catch (e) {
      lastDebug.loadError = String(e.message || e);
      setStatus('Not connected');
      say('Could not load items: ' + (e.message || e) + '\n\nTip: ' + (isBusy(e) ? 'GIMIS is busy right now. Wait a few seconds and press "Reload items".' : 'open the Bin Card page in GIMIS (Inventory > Bin Card) so the extension can pick up the connection, then press "Load items" again.'), 'err');
    } finally { if (seq === loadSeq) busy(false); }
  }
  $('reload').onclick = () => { cache.mine = null; depots = []; myDepot = null; loadItems(true); };


  /** Reports > Inventory > Depot Issue Notes (XLSX) -> tokens for the ISSUE rows */
  async function fetchTokenRows(from, to) {
    const tpl = (conn.templates || {})[EXP_OP] || {};
    const fmt = Core.dateParamFormatter(tpl.startDate);
    const docType = typeof tpl.exportDocType === 'string' && tpl.exportDocType ? tpl.exportDocType : 'XLSX';
    const d = await call(EXP_OP, EXP_Q, { exportDocType: docType, startDate: fmt(from, false), endDate: fmt(to, true) });
    const dbg = lastDebug.tokens = { docType, code: d && d.code, dataType: typeof (d && d.data) };
    let data = d && d.data;
    if (data && typeof data === 'object') data = data.data || data.content || data.url || data.fileContent || JSON.stringify(data);
    if (!data) throw new Error('GIMIS returned no report data (code ' + (d && d.code) + ')');
    data = String(data); dbg.dataStart = data.slice(0, 40);
    let b64;
    if (/^https?:\/\//i.test(data) || data.startsWith('/')) b64 = await bridge('fetchb64', { url: new URL(data, location.href).href });
    else b64 = data.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
    let bytes; try { bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); } catch (e) { throw new Error('Report data is not base64/xlsx'); }
    const sheets = await window.XlsxReader.readXlsx(bytes);
    const sheet = sheets.slice().sort((a, b) => b.rows.length - a.rows.length)[0];
    if (!sheet) throw new Error('Report has no sheet');
    dbg.firstRows = sheet.rows.slice(0, 6);
    return sheet.rows;
  }
  function loadTokens(rep, rows, from, to, item, opts) {
    const info = Core.attachTokens(rep, rows, from, to, item.name, opts);
    Object.assign(lastDebug.tokens || (lastDebug.tokens = {}), { info });
    return info;
  }

  async function generate() {
    if (!items.length) await loadItems();   // one button does everything: loads the list first if needed
    const yearly = rmode === 'year', y1 = Number($('yfrom').value), y2 = Number($('yto').value);
    const from = yearly ? y1 + '-01-01' : $('from').value;
    const to = yearly ? (y2 >= curYear ? today : y2 + '-12-31') : $('to').value;
    const sel = cItem.value;
    if (!sel) { if (items.length) say('Select an item first.', 'warn'); return; }
    if (!from || !to) return say('Select both FROM and TO dates.', 'warn');
    if (yearly && y1 > y2) return say('FROM year must not be after TO year.', 'warn');
    if (from > to) return say('FROM date must not be after TO date.', 'warn');
    const item = items.find(i => String(i.binCardId) === sel);
    const t0 = Date.now();
    const rtype = rmode, format = rformat;   // fixed for this run, even if the user taps another type while loading
    busy(true); say('Fetching bin card data from GIMIS...', 'info');
    try {
      await refreshConn();
      const other = !isOwnDepot(), txOp = other ? TXD_OP : TX_OP, txQ = other ? TXD_Q : TX_Q, txVars = other ? { shopStoreUuid: item.shopUuid || depotUuid } : {};
      const tpl = (conn.templates || {})[txOp] || (conn.templates || {})[TX_OP] || {};
      const fmt = Core.dateParamFormatter(tpl.startDate || tpl.endDate);
      const start = fmt(Core.addDays(from, -1), false), end = fmt(Core.addDays(to, 1), true);
      const tokP = vmode === 'tok' && rtype === 'detail' ? fetchTokenRows(from, to).then(rows => ({ rows }), e => ({ err: e })) : null;   // runs in parallel with the transactions
      const prog = (d, n) => say('Fetching transactions... page ' + d + ' of ' + n, 'info');
      const fetchTx = id => pagedFast(txOp, txQ, { ...txVars, itemId: Number(id), startDate: start, endDate: end }, 500, 'createdAt', prog);
      const tpO = (tpl.pageableParam || {});
      const openCall = id => call(txOp, txQ, { ...txVars, itemId: Number(id), endDate: fmt(Core.addDays(from, -1), true),
        pageableParam: { first: 0, size: 5, sortBy: tpO.sortBy || 'createdAt', sortDirection: dirCase(tpO.sortDirection, 'DESC') } }).then(d => ({ d }), e => ({ e }));
      const openP = openCall(item.itemId);   // runs while the pages download (only used if needed)
      let txs = await fetchTx(item.itemId), usedId = 'item.id';
      let rep = Core.buildReport(txs, from, to, item.itemId);
      if (!rep.fetched && item.binCardId !== item.itemId) { txs = await fetchTx(item.binCardId); rep = Core.buildReport(txs, from, to, item.itemId); usedId = 'binCard.id'; }

      let note = '';
      if (rep.needOpeningFallback) {
        try {
          const o = usedId === 'item.id' ? await openP : await openCall(item.binCardId);
          if (o.e) throw o.e;
          const d = o.d;
          const r2 = Core.buildReport((d && d.content) || [], '9999-12-31', '9999-12-31', item.itemId);
          if (r2.opening != null) { rep.opening = r2.opening; }
        } catch (e) { lastDebug.openingError = String(e.message || e); }
        if (rep.opening == null) { rep.opening = 0; note = '\nWARNING: opening balance (Bal b/d) could not be found - set to 0. Please check.'; }
        let b = rep.opening; rep.rows.forEach(r => { b += r.kind === 'R' ? r.qty : -r.qty; r.balance = b; }); rep.closing = b;
      }
      let tokInfo = null, tokErr = '';
      if (vmode === 'rq' && rtype === 'detail') rep.rows.forEach(r => { if (r.kind === 'I') r.voucher = r.track || ''; });
      if (vmode === 'tok' && rtype === 'detail' && rep.rows.some(r => r.kind === 'I')) {
        const tr = await tokP;
        if (tr.err) { tokErr = String(tr.err.message || tr.err); lastDebug.tokenError = tokErr; }
        else {
          try { tokInfo = loadTokens(rep, tr.rows, from, to, item, { trackingOnly: other }); if (tokInfo.error) tokErr = tokInfo.error; }
          catch (e) { tokErr = String(e.message || e); lastDebug.tokenError = tokErr; }
        }
        if (other && tokErr) tokErr = 'the GIMIS token report belongs to your logged-in depot (' + ((myDepot && myDepot.name) || 'unknown') + '), not ' + (item.depot || 'this depot') + '. To get tokens for this depot, log in to GIMIS with that depot, then generate again';
      }
      lastDebug.report = { opening: rep.opening, closing: rep.closing, rows: rep.rows.length, mismatches: rep.mismatches, semantics: rep.semantics, statuses: rep.statuses, usedId, fetched: rep.fetched, start, end };
      lastDebug.txSample = txs.slice(0, 3);
      if (!rep.rows.length) { say('No transactions found for ' + item.name + ' between ' + Core.displayDate(from) + ' and ' + Core.displayDate(to) + '.' + note, 'warn'); return; }

      const outRows = rtype === 'detail' ? rep.rows : Core.summarize(rep.rows, rtype, rep.opening);
      say('Building Excel (' + outRows.length + ' rows)...', 'info');
      const bytes = await Xlsx.buildAsync({
        good: item.name, itemNo: cardCode(item), depot: item.depot,
        periodText: 'FROM ' + Core.displayDate(from) + ' TO ' + Core.displayDate(to),
        opening: rep.opening, rows: outRows, pageRows: 54, format,
      });
      const fname = ('BIN_CARD_' + (other && item.depot ? item.depot + '_' : '') + item.name + '_' + from + '_to_' + to + (rtype === 'detail' ? '' : '_' + { day: 'DAILY', month: 'MONTHLY', year: 'YEARLY' }[rtype]) + (format === 'small' ? '_SMALL' : '') + '.xlsx').replace(/[^\w.\-]+/g, '_');
      const inApp = !!(window.__BINCARD_APP__ && window.flutter_inappwebview && window.flutter_inappwebview.callHandler);
      if (inApp) {
        let bin = ''; for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000));
        await window.flutter_inappwebview.callHandler('saveXlsx', fname, btoa(bin));
      } else {
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        const a = document.createElement('a'); a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 15000);
      }

      const issues = rep.rows.filter(r => r.kind === 'I').length;
      const unk = Object.entries(rep.statuses).map(([k, v]) => k + '=' + (v.kind === 'R' ? 'receipt' : 'issue') + ' (' + v.count + ')').join(', ');
      const filled = vmode === 'tok' ? (tokInfo ? tokInfo.matched : 0) : vmode === 'rq' ? rep.rows.filter(r => r.kind === 'I' && r.voucher).length : 0;
      const what = vmode === 'rq' ? 'Voucher numbers' : 'Tokens';
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      let text = 'Done: ' + fname + '\nBal b/d: ' + rep.opening + '   Receipts: ' + rep.totalReceipts + '   Issues: ' + rep.totalIssues + '   Closing: ' + rep.closing + '\nRows: ' + rep.rows.length + '   ' + (vmode === 'none' ? 'VOUCHER NO: empty' : what + ' filled: ' + filled + '/' + issues) + '   Time: ' + secs + 's\nGIMIS status mapping: ' + unk + note;
      const miss = vmode === 'none' || rtype !== 'detail' ? 0 : issues - filled;
      if (rtype !== 'detail') text = 'Done: ' + fname + '\nBal b/d: ' + rep.opening + '   Receipts: ' + rep.totalReceipts + '   Issues: ' + rep.totalIssues + '   Closing: ' + outRows[outRows.length - 1].balance + '\nRows: ' + outRows.length + ' (' + new Set(outRows.map(r => r.key)).size + ' ' + rtype + '(s) + receipt lines, from ' + rep.rows.length + ' transactions)   Time: ' + secs + 's' + note;
      else if (vmode === 'none') text += '\n\nVOUCHER NO left empty as requested.';
      else if (vmode === 'tok' && tokErr) text += '\n\nNOTE: tokens could not be filled (' + tokErr + '). VOUCHER NO left empty.';
      else if (miss) text += '\n\nNOTE: ' + miss + ' ISSUE row(s) had no ' + (vmode === 'rq' ? 'voucher number' : 'matching token') + ' - VOUCHER NO left empty.';
      if (rep.mismatches) { text += '\n\nWARNING: ' + rep.mismatches + ' row(s) where our balance differs from GIMIS stock. Please check the result.'; say(text, 'warn'); }
      else say(text, note || (vmode === 'tok' && tokErr) || miss ? 'warn' : 'ok');
    } catch (e) {
      lastDebug.genError = String(e.message || e);
      say('Failed: ' + (e.message || e) + '', 'err');
    } finally { busy(false); }
  }
  $('gen').onclick = generate;

  setInterval(async () => {
    if (document.hidden || !wrap.classList.contains('open')) return;
    if (items.length && conn.captured) return;   // everything is loaded: no more background work
    const c = await refreshConn(); if (!items.length) setStatus(c.captured ? 'Connected to GIMIS (' + c.endpoint + ')' : 'Waiting for GIMIS connection...');
  }, 4000);

  // ---------- app mode: open automatically once the user is logged in to GIMIS ----------
  if (window.__BINCARD_APP__) {
    let autoDone = false;
    setInterval(async () => {
      if (document.hidden) return;
      const onLogin = /^\/login/i.test(location.pathname);
      if (onLogin) { if (wrap.classList.contains('open')) setOpen(false); autoDone = false; return; }
      if (autoDone) return;
      const c = await refreshConn();
      if (c && c.captured) { autoDone = true; setOpen(true); }
    }, 2000);
  }
})();
