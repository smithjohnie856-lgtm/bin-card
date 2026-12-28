/* Minimal XLSX writer (no dependencies) for the GPSA BIN CARD. Works in browser and Node. */
(function (root) {
  const enc = new TextEncoder();
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ---------- ZIP (store, no compression) ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = d => { let c = 0xFFFFFFFF; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {
    const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1, DOS_TIME = 0;
    const chunks = [], central = []; let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name), data = f.data, raw = f.raw || f.data, method = f.raw ? 8 : 0, crc = crc32(raw);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
      lh.setUint16(10, DOS_TIME, true); lh.setUint16(12, DOS_DATE, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      chunks.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true);
      ch.setUint16(12, DOS_TIME, true); ch.setUint16(14, DOS_DATE, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true); ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    }
    let cdSize = 0; for (const c of central) cdSize += c.length;
    const eo = new DataView(new ArrayBuffer(22));
    eo.setUint32(0, 0x06054b50, true); eo.setUint16(8, files.length, true); eo.setUint16(10, files.length, true);
    eo.setUint32(12, cdSize, true); eo.setUint32(16, offset, true);
    const all = [...chunks, ...central, new Uint8Array(eo.buffer)];
    let total = 0; for (const a of all) total += a.length;
    const out = new Uint8Array(total); let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  // ---------- Styles ----------
  const BLUE = 'FF0033CC', RED = 'FFFF0000';
  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="10">
<font><sz val="11"/><name val="Arial"/></font>
<font><b/><sz val="16"/><name val="Arial"/></font>
<font><b/><sz val="20"/><color rgb="${RED}"/><name val="Arial"/></font>
<font><b/><sz val="14"/><name val="Arial"/></font>
<font><b/><sz val="14"/><name val="Arial"/></font>
<font><b/><sz val="14"/><color rgb="${RED}"/><name val="Arial"/></font>
<font><b/><sz val="14"/><name val="Ink Free"/></font>
<font><b/><sz val="14"/><color rgb="${RED}"/><name val="Ink Free"/></font>
<font><b/><sz val="14"/><color rgb="${BLUE}"/><name val="Ink Free"/></font>
<font><b/><sz val="12"/><name val="Arial"/></font>
</fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="12">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="6" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="7" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="8" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="9" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  const S = { DEF: 0, TITLE: 1, BIN: 2, INFO: 3, HEAD: 4, HEAD_RED: 5, INK: 6, INK_RED: 7, INK_BLUE: 8, SUB: 9, LEFT: 10, RIGHT: 11 };

  const strCell = (ref, s, v) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  const numCell = (ref, s, v) => `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
  const fCell = (ref, s, f, v) => `<c r="${ref}" s="${s}"><f>${f}</f><v>${v}</v></c>`;
  const blank = (ref, s) => `<c r="${ref}" s="${s}"/>`;
  const num = n => String(Math.round(n * 1e6) / 1e6);

  const PAGE_ROWS = 54; // detail rows per section (was 41, +13); the row after them = closing balance (Bal B/F)

  // ---------- "Smaller Format": the GPSA printed bin card, two blocks side by side ----------
  const CARD_ROWS = 14;          // lines between B/F and C/F in each block
  const CARDS_PER_PAGE = 2;      // A4 portrait
  const SMALL_COLS = [8.6, 12.6, 7.4, 6.6, 7.6]; // DATE, VOUCHER NO, RECEIPTS, ISSUES, BALANCE
  const LETTERS = 'ABCDEFGHIJ';

  // styles of the small card are appended after the 12 styles of the long format
  function smallStyles() {
    const fonts = ['<font><b/><sz val="10"/><name val="Times New Roman"/></font>', '<font><b/><sz val="13"/><name val="Arial"/></font>',
      '<font><b/><sz val="8"/><name val="Ink Free"/></font>', `<font><b/><sz val="8"/><color rgb="${RED}"/><name val="Ink Free"/></font>`,
      `<font><b/><sz val="8"/><color rgb="${BLUE}"/><name val="Ink Free"/></font>`, `<font><b/><sz val="10"/><color rgb="${RED}"/><name val="Ink Free"/></font>`];
    const F0 = 10;                 // index of the first added font
    const borders = [], xfs = [], index = {};
    const side = (tag, st) => (st ? `<${tag} style="${st}"><color auto="1"/></${tag}>` : `<${tag}/>`);
    function style(key, font, left, right, top, bottom, h) {
      if (index[key] != null) return index[key];
      borders.push(`<border>${side('left', left)}${side('right', right)}${side('top', top)}${side('bottom', bottom)}<diagonal/></border>`);
      xfs.push(`<xf numFmtId="0" fontId="${F0 + font}" fillId="0" borderId="${1 + borders.length}" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h || 'center'}" vertical="center" shrinkToFit="1"/></xf>`);
      return (index[key] = 11 + xfs.length);
    }
    // c = column 0..9, type = head | bf | line | cf, font = 0 heading, 2 ink, 3 red, 4 blue, 5 red B/F and C/F label
    const cell = (c, type, font) => style(c + type + font, font,
      c === 5 ? 'medium' : c > 0 ? 'thin' : '', c === 4 ? 'medium' : c < 9 ? 'thin' : '',
      type === 'head' ? '' : type === 'bf' ? 'thin' : 'dotted',
      type === 'head' || type === 'cf' ? 'thin' : 'dotted');
    const top = h => style('top' + h, h === 'center' ? 1 : 0, '', '', '', 'thin', h);
    const css = () => STYLES
      .replace('<fonts count="10">', `<fonts count="${10 + fonts.length}">`).replace('</fonts>', fonts.join('') + '</fonts>')
      .replace('<borders count="2">', `<borders count="${2 + borders.length}">`).replace('</borders>', borders.join('') + '</borders>')
      .replace('<cellXfs count="12">', `<cellXfs count="${12 + xfs.length}">`).replace('</cellXfs>', xfs.join('') + '</cellXfs>');
    return { cell, top, css };
  }

  /**
   * Flow: left block top -> bottom, then right block, then the next card underneath.
   * B/F of a block = C/F of the block before it; the closing of a card is the RIGHT-hand C/F.
   */
  function smallSheet(o) {
    const st = smallStyles();
    const rowsXml = [], merges = [], breaks = [];
    const row = (r, ht, cells) => rowsXml.push(`<row r="${r}" ht="${ht}" customHeight="1">${cells}</row>`);
    const all = o.rows || [];
    const cards = Math.max(1, Math.ceil(all.length / (CARD_ROWS * 2)));
    let r = 0, bal = Number(o.opening) || 0, carry = null, next = 0;   // carry = cell holding the last C/F
    for (let card = 0; card < cards; card++) {
      const t = r + 1, head = r + 2, bf = r + 3, cf = bf + CARD_ROWS + 1, gap = cf + 1;
      const lines = Array.from({ length: CARD_ROWS }, () => ['', '']), bfCells = [], cfCells = [];
      for (let b = 0; b < 2; b++) {
        const base = b * 5, [D, V, RC, IS, BL] = [0, 1, 2, 3, 4].map(i => LETTERS[base + i]);
        const blanks = (ref, type, from, to) => { let s = ''; for (let i = from; i <= to; i++) s += blank(LETTERS[base + i] + ref, st.cell(base + i, type, 2)); return s; };
        bfCells.push(strCell(D + bf, st.cell(base, 'bf', 5), 'B/F') + blanks(bf, 'bf', 1, 3) +
          (carry ? fCell(BL + bf, st.cell(base + 4, 'bf', 3), carry, num(bal)) : numCell(BL + bf, st.cell(base + 4, 'bf', 3), num(bal))));
        let last = BL + bf;
        for (let i = 0; i < CARD_ROWS; i++) {
          const n = bf + 1 + i, x = all[next];
          if (!x) { lines[i][b] = blanks(n, 'line', 0, 4); continue; }
          next++;
          const summary = x.kind === 'S';
          const rc = summary ? Number(x.received) || 0 : x.kind === 'R' ? Number(x.qty) || 0 : 0;
          const is = summary ? Number(x.issued) || 0 : x.kind === 'R' ? 0 : Number(x.qty) || 0;
          const ink = x.kind === 'R' ? 3 : 4;
          const adds = !summary || Math.abs(bal + rc - is - x.balance) < 1e-6;
          bal = summary ? x.balance : bal + rc - is;
          const v = x.voucher == null ? '' : String(x.voucher).trim();
          lines[i][b] = strCell(D + n, st.cell(base, 'line', ink), x.date) +
            (v ? strCell(V + n, st.cell(base + 1, 'line', ink), v) : blank(V + n, st.cell(base + 1, 'line', 2))) +
            (rc ? numCell(RC + n, st.cell(base + 2, 'line', 3), num(rc)) : blank(RC + n, st.cell(base + 2, 'line', 2))) +
            (is ? numCell(IS + n, st.cell(base + 3, 'line', 4), num(is)) : blank(IS + n, st.cell(base + 3, 'line', 2))) +
            (adds ? fCell(BL + n, st.cell(base + 4, 'line', ink), `${last}+${RC}${n}-${IS}${n}`, num(bal)) : numCell(BL + n, st.cell(base + 4, 'line', ink), num(bal)));
          last = BL + n;
        }
        cfCells.push(strCell(D + cf, st.cell(base, 'cf', 5), 'C/F') + blanks(cf, 'cf', 1, 3) + fCell(BL + cf, st.cell(base + 4, 'cf', 3), last, num(bal)));
        carry = BL + cf;
      }
      const L = st.top('left'), C = st.top('center'), R = st.top('right');
      row(t, 22, strCell('A' + t, L, 'GPSA') + blank('B' + t, L) +
        strCell('C' + t, C, 'BIN CARD (' + String(o.good || '').toUpperCase() + ')') + ['D', 'E', 'F', 'G', 'H'].map(c => blank(c + t, C)).join('') +
        strCell('I' + t, R, String(o.itemNo || '')) + blank('J' + t, R));
      merges.push(`A${t}:B${t}`, `C${t}:H${t}`, `I${t}:J${t}`);
      row(head, 20, ['Date', 'Voucher No.', 'Receipts', 'Issues', 'Balance', 'Date', 'Voucher No.', 'Receipts', 'Issues', 'Balance']
        .map((h, i) => strCell(LETTERS[i] + head, st.cell(i, 'head', 0), h)).join(''));
      row(bf, 17, bfCells.join(''));
      lines.forEach((l, i) => row(bf + 1 + i, 15, l.join('')));
      row(cf, 17, cfCells.join(''));
      r = cf;
      if (card < cards - 1) {
        if ((card + 1) % CARDS_PER_PAGE === 0) breaks.push(r);
        else { row(gap, 36, ''); r = gap; }
      }
    }
    const footer = [o.depot ? String(o.depot).toUpperCase() : '', o.periodText || ''].filter(Boolean).join('  |  ').replace(/&/g, '&&');
    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:J${r}"/>
<sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${SMALL_COLS.concat(SMALL_COLS).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rowsXml.join('')}</sheetData>
<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
<printOptions horizontalCentered="1"/>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.25" footer="0.25"/>
<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>
<headerFooter><oddFooter>&amp;L${esc(footer)}&amp;RPage &amp;P of &amp;N</oddFooter></headerFooter>
${breaks.length ? `<rowBreaks count="${breaks.length}" manualBreakCount="${breaks.length}">${breaks.map(b => `<brk id="${b}" max="16383" man="1"/>`).join('')}</rowBreaks>` : ''}
</worksheet>`;
    return { sheet, styles: st.css() };
  }

  // ---------- "Long Format" ----------
  /**
   * opts: { good, itemNo, depot, periodText, opening, rows:[{date, kind:'R'|'I', qty, voucher}], pageRows }
   * Layout (repeated for every section of `pageRows` detail rows):
   *   row 1: BIN CARD <GOOD>            row 2: DEPOT | period | ITEM NO       row 3: column headings
   *   Bal C/F (opening, red)  ->  up to 41 detail rows  ->  Bal B/F (closing, red)
   * The closing balance of a section is the opening balance of the next one.
   * Returns the sheet XML and styles.
   */
  function longSheet(o) {
    const COLS = [18, 34, 32, 22, 30]; // A+B = D+E so column C (period) sits exactly under the centred title
    const N = Math.max(1, Number(o.pageRows) || PAGE_ROWS);
    const rowsXml = [], merges = [], breaks = [];
    const row = (r, ht, cells) => rowsXml.push(`<row r="${r}" ht="${ht}" customHeight="1">${cells}</row>`);
    const redRow = (r, label, balCell) => row(r, 22,
      blank('A' + r, S.INK_RED) + strCell('B' + r, S.INK_RED, label) + blank('C' + r, S.INK_RED) + blank('D' + r, S.INK_RED) + balCell);

    const all = o.rows || [];
    const chunks = [];
    for (let i = 0; i < all.length; i += N) chunks.push(all.slice(i, i + N));
    if (!chunks.length) chunks.push([]);

    let r = 0, bal = Number(o.opening) || 0, prevClosingRow = null;
    chunks.forEach((chunk, ci) => {
      // ----- titles -----
      const t1 = r + 1, t2 = r + 2, t3 = r + 3;
      if (ci > 0) breaks.push(r);
      row(t1, 30, strCell('A' + t1, S.TITLE, 'BIN CARD ' + String(o.good || '').toUpperCase()) + ['B', 'C', 'D', 'E'].map(c => blank(c + t1, S.TITLE)).join(''));
      merges.push(`A${t1}:E${t1}`);
      row(t2, 24, strCell('A' + t2, S.LEFT, o.depot ? String(o.depot).toUpperCase() : '') + blank('B' + t2, S.LEFT) +
        strCell('C' + t2, S.SUB, o.periodText || '') +
        strCell('D' + t2, S.RIGHT, String(o.itemNo || '')) + blank('E' + t2, S.RIGHT));
      merges.push(`A${t2}:B${t2}`, `D${t2}:E${t2}`);
      row(t3, 26, strCell('A' + t3, S.HEAD, 'DATE') + strCell('B' + t3, S.HEAD, 'VOUCHER NO') + strCell('C' + t3, S.HEAD, 'RECEIPT') +
        strCell('D' + t3, S.HEAD, 'ISSUES') + strCell('E' + t3, S.HEAD, 'BALANCE'));
      // ----- opening balance (Bal C/F): first = GIMIS opening, next = previous closing -----
      r = t3 + 1;
      redRow(r, 'Bal C/F', prevClosingRow == null ? numCell('E' + r, S.INK_RED, num(bal)) : fCell('E' + r, S.INK_RED, `E${prevClosingRow}`, num(bal)));
      // ----- details -----
      for (const x of chunk) {
        r++;
        const prev = r - 1, q = Number(x.qty) || 0;
        if (x.kind === 'S') {   // period summary (day / month / year): received and issued totals on one row
          const rc = Number(x.received) || 0, is = Number(x.issued) || 0, tok = String(x.voucher || '');
          const adds = Math.abs(bal + rc - is - x.balance) < 1e-6;   // normal case: keep the live formula
          bal = x.balance;
          row(r, 22, strCell('A' + r, S.INK_BLUE, x.date) + (tok ? strCell('B' + r, S.INK_BLUE, tok) : blank('B' + r, S.INK_BLUE)) +
            (rc ? numCell('C' + r, S.INK_RED, num(rc)) : blank('C' + r, S.INK)) + (is ? numCell('D' + r, S.INK_BLUE, num(is)) : blank('D' + r, S.INK)) +
            (adds ? fCell('E' + r, S.INK_BLUE, `E${prev}+C${r}-D${r}`, num(bal)) : numCell('E' + r, S.INK_BLUE, num(bal))));
        } else if (x.kind === 'R') {
          bal += q;
          const rv = x.voucher == null ? '' : String(x.voucher).trim();   // RECEIPT row: receipt voucher no from GIMIS Inventory
          row(r, 22, strCell('A' + r, S.INK_RED, x.date) + (rv ? strCell('B' + r, S.INK_RED, rv) : blank('B' + r, S.INK_RED)) + numCell('C' + r, S.INK_RED, num(q)) + blank('D' + r, S.INK) +
            fCell('E' + r, S.INK_RED, `E${prev}+C${r}-D${r}`, num(bal)));
        } else {
          bal -= q;
          const tok = x.voucher == null ? '' : String(x.voucher).trim();
          row(r, 22, strCell('A' + r, S.INK_BLUE, x.date) + (tok ? strCell('B' + r, S.INK_BLUE, tok) : blank('B' + r, S.INK_BLUE)) + blank('C' + r, S.INK) + numCell('D' + r, S.INK_BLUE, num(q)) +
            fCell('E' + r, S.INK_BLUE, `E${prev}+C${r}-D${r}`, num(bal)));
        }
      }
      // ----- closing balance (Bal B/F) -----
      const lastDetail = r; r++;
      redRow(r, 'Bal B/F', fCell('E' + r, S.INK_RED, `E${lastDetail}`, num(bal)));
      prevClosingRow = r;
    });
    const lastRow = r;

    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:E${lastRow}"/>
<sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols>${COLS.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rowsXml.join('')}</sheetData>
<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
<printOptions horizontalCentered="1"/>
<pageMargins left="0.5" right="0.5" top="0.5" bottom="0.6" header="0.25" footer="0.25"/>
<pageSetup paperSize="9" scale="${N > 41 ? 55 : 60}" orientation="portrait"/>
<headerFooter><oddFooter>&amp;CPage &amp;P of &amp;N</oddFooter></headerFooter>
${breaks.length ? `<rowBreaks count="${breaks.length}" manualBreakCount="${breaks.length}">${breaks.map(b => `<brk id="${b}" max="16383" man="1"/>`).join('')}</rowBreaks>` : ''}
</worksheet>`;
    return { sheet, styles: STYLES };
  }

  /** opts.format: 'small' = Smaller Format, anything else = Long Format */
  function makeFiles(o) {
    const { sheet, styles } = o.format === 'small' ? smallSheet(o) : longSheet(o);
    const files = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="BIN CARD" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', styles],
      ['xl/worksheets/sheet1.xml', sheet],
    ].map(([name, text]) => ({ name, data: enc.encode(text) }));
    return files;
  }
  const build = o => zip(makeFiles(o));
  async function deflateRaw(data) {
    const cs = new CompressionStream('deflate-raw'), w = cs.writable.getWriter();
    w.write(data); w.close();
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  }
  /** same workbook, but deflate-compressed (much smaller/faster to save for long periods such as a whole year) */
  async function buildAsync(o) {
    const files = makeFiles(o);
    if (typeof CompressionStream === 'undefined') return zip(files);
    const out = [];
    for (const f of files) out.push({ name: f.name, data: await deflateRaw(f.data), raw: f.data });
    return zip(out);
  }

  root.BinCardXlsx = { build, buildAsync };
  if (typeof module !== 'undefined') module.exports = root.BinCardXlsx;
})(typeof window !== 'undefined' ? window : globalThis);
