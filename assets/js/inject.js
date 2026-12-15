/* Runs in the PAGE (MAIN world). Watches the GraphQL calls the GIMIS app makes itself, remembers the
   endpoint + auth headers, and lets the panel (content.js) run its own queries with the same session. */
(() => {
  if (window.__gpsaBinHook) return;
  window.__gpsaBinHook = true;
  const state = { endpoint: null, headers: {}, templates: {}, seen: 0 };
  const origFetch = window.fetch;

  const absUrl = u => { try { return new URL(u, location.href).href; } catch (e) { return u; } };
  const hdrObj = h => {
    const o = {};
    if (!h) return o;
    if (typeof Headers !== 'undefined' && h instanceof Headers) h.forEach((v, k) => (o[k.toLowerCase()] = v));
    else if (Array.isArray(h)) h.forEach(([k, v]) => (o[String(k).toLowerCase()] = v));
    else Object.keys(h).forEach(k => (o[k.toLowerCase()] = h[k]));
    return o;
  };
  // cheap pre-check: GraphQL bodies always contain "query" - everything else on the page is ignored without parsing
  const looksGql = b => typeof b === 'string' && b.length < 300000 && b.indexOf('"query"') !== -1;
  function record(url, headers, bodyText) {
    if (!looksGql(bodyText)) return;
    try {
      const b = JSON.parse(bodyText);
      const arr = Array.isArray(b) ? b : [b];
      let gql = false;
      for (const o of arr) {
        if (o && typeof o.query === 'string') {
          gql = true;
          const name = o.operationName || (o.query.match(/(?:query|mutation)\s+(\w+)/) || [])[1];
          if (name && /^query/.test(o.query.trim())) state.templates[name] = o.variables || {};
        }
      }
      if (gql) {
        state.endpoint = absUrl(url);
        const h = { ...headers };
        delete h['content-length']; delete h['host'];
        state.headers = h; state.seen++;
      }
    } catch (e) { /* not JSON */ }
  }

  window.fetch = function (input, init) {
    try {
      const isReq = typeof Request !== 'undefined' && input instanceof Request;
      if (init && typeof init.body === 'string') {
        if (looksGql(init.body)) record(isReq ? input.url : String(input), { ...hdrObj(isReq ? input.headers : null), ...hdrObj(init.headers) }, init.body);
      } else if (isReq && input.method === 'POST' && /json|graphql/i.test(input.headers.get('content-type') || '')) {
        // only JSON POSTs are cloned/read (images, downloads, uploads and GETs are left completely alone)
        const url = input.url, headers = { ...hdrObj(input.headers), ...hdrObj(init && init.headers) };
        input.clone().text().then(t => record(url, headers, t)).catch(() => {});
      }
    } catch (e) {}
    return origFetch.apply(this, arguments);
  };

  const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send, XH = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (m, u) { this.__gb = { url: u, headers: {} }; return XO.apply(this, arguments); };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) { if (this.__gb) this.__gb.headers[String(k).toLowerCase()] = v; return XH.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (body) {
    try { if (this.__gb && looksGql(body)) record(this.__gb.url, this.__gb.headers, body); } catch (e) {}
    return XS.apply(this, arguments);
  };

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  /** One GraphQL call with a hard timeout. Quick retry only for transient errors (502/503/network); a 504/timeout is
   *  reported at once ("HTTP 504") so the panel can ask for smaller pages instead of hammering a busy server. */
  async function gql(query, variables, operationName, timeoutMs) {
    const endpoint = state.endpoint || location.origin + '/graphql';
    const headers = { ...state.headers, 'content-type': 'application/json' };
    const body = JSON.stringify({ operationName, query, variables });
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      const ac = new AbortController(), timer = setTimeout(() => ac.abort(), timeoutMs || 25000);
      try {
        const res = await origFetch(endpoint, { method: 'POST', headers, credentials: 'include', body, signal: ac.signal });
        const text = await res.text(); clearTimeout(timer);
        let json = null; try { json = JSON.parse(text); } catch (e) { /* html / empty */ }
        if (json && (res.ok || json.errors || json.data)) return json;
        if (res.status === 504 || res.status === 408) throw Object.assign(new Error('Server is busy (HTTP ' + res.status + ')'), { hard: true });
        if (res.status === 502 || res.status === 503 || res.status === 429) { lastErr = new Error('Server is busy (HTTP ' + res.status + ')'); await sleep(350 * Math.pow(2, attempt)); continue; }
        if (res.status === 401 || res.status === 403 || (res.ok && /^\s*</.test(text))) throw Object.assign(new Error('GIMIS session expired or blocked - refresh the GIMIS page / log in again (HTTP ' + res.status + ')'), { hard: true });
        throw Object.assign(new Error('HTTP ' + res.status + ': ' + text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)), { hard: true });
      } catch (e) {
        clearTimeout(timer);
        if (e.hard) throw e;
        if (e.name === 'AbortError') throw new Error('Server is busy (request timed out)');
        lastErr = e; await sleep(350 * Math.pow(2, attempt));   // network blip
      }
    }
    throw lastErr || new Error('Network error');
  }

  const jwtUser = () => {   // who is logged in (only used to keep each user's cached item list separate)
    try {
      const a = state.headers.authorization || state.headers.Authorization || '';
      const p = a.split('.')[1]; if (!p) return '';
      const o = JSON.parse(decodeURIComponent(escape(atob(p.replace(/-/g, '+').replace(/_/g, '/')))));
      return String(o.sub || o.username || o.preferred_username || o.user_name || o.email || '');
    } catch (e) { return ''; }
  };

  window.addEventListener('message', async ev => {
    const d = ev.data;
    if (ev.source !== window || !d || d.__gpsaBin !== 'req') return;
    const reply = (result, error) => window.postMessage({ __gpsaBin: 'res', id: d.id, result, error }, '*');
    try {
      if (d.type === 'status') {
        let host = null; try { host = new URL(state.endpoint).host + new URL(state.endpoint).pathname; } catch (e) {}
        reply({ captured: !!state.endpoint, user: jwtUser(), endpoint: host, hasAuth: !!(state.headers.authorization || state.headers.Authorization), seen: state.seen, templates: state.templates });
      } else if (d.type === 'fetchb64') {
        const res = await origFetch(d.payload.url, { credentials: 'include' });
        if (!res.ok) throw new Error('HTTP ' + res.status + ' while downloading report');
        const buf = new Uint8Array(await res.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
        reply(btoa(bin));
      } else if (d.type === 'gql') {
        reply(await gql(d.payload.query, d.payload.variables, d.payload.operationName, d.payload.timeout));
      }
    } catch (e) { reply(null, e.message || String(e)); }
  });
})();
