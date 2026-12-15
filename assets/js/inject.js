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

  async function gql(query, variables, operationName) {
    const endpoint = state.endpoint || location.origin + '/graphql';
    const headers = { ...state.headers, 'content-type': 'application/json' };
    const res = await origFetch(endpoint, { method: 'POST', headers, credentials: 'include', body: JSON.stringify({ operationName, query, variables }) });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch (e) { throw new Error('HTTP ' + res.status + ': ' + text.slice(0, 200)); }
    if (!res.ok && !json.errors) throw new Error('HTTP ' + res.status);
    return json;
  }

  window.addEventListener('message', async ev => {
    const d = ev.data;
    if (ev.source !== window || !d || d.__gpsaBin !== 'req') return;
    const reply = (result, error) => window.postMessage({ __gpsaBin: 'res', id: d.id, result, error }, '*');
    try {
      if (d.type === 'status') {
        let host = null; try { host = new URL(state.endpoint).host + new URL(state.endpoint).pathname; } catch (e) {}
        reply({ captured: !!state.endpoint, endpoint: host, hasAuth: !!(state.headers.authorization || state.headers.Authorization), seen: state.seen, templates: state.templates });
      } else if (d.type === 'fetchb64') {
        const res = await origFetch(d.payload.url, { credentials: 'include' });
        if (!res.ok) throw new Error('HTTP ' + res.status + ' while downloading report');
        const buf = new Uint8Array(await res.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
        reply(btoa(bin));
      } else if (d.type === 'gql') {
        reply(await gql(d.payload.query, d.payload.variables, d.payload.operationName));
      }
    } catch (e) { reply(null, e.message || String(e)); }
  });
})();
