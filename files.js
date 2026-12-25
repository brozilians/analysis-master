import { gridOK, csv, jsonGrid, requireOK } from './table.js';
export const maxFile = 524288;
export function encode(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192)
        s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s);
}
export const decode = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const sha = async (bytes) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
export function crc32(bytes) {
    let c = -1;
    for (const x of bytes) {
        c ^= x;
        for (let k = 0; k < 8; k++)
            c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
    }
    return (c ^ -1) >>> 0;
}
// Narrow ZIP reader. Only required XML members are inflated, never written to disk.
export function archive(data) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const u = (n) => view.getUint16(n, true), v = (n) => view.getUint32(n, true);
    const end = data.length - 22;
    requireOK(end >= 0 && v(end) === 0x06054b50 && !u(end + 20) && !v(end + 4) && u(end + 10) <= 200, 'Unsupported ZIP container or encrypted Office document.');
    let pos = v(end + 16), total = 0;
    const entries = new Map();
    for (let i = 0; i < u(end + 10); i++) {
        requireOK(v(pos) === 0x02014b50 && !(u(pos + 8) & 1), 'Invalid or encrypted archive entry.');
        const path = new TextDecoder('utf-8', { fatal: true }).decode(data.slice(pos + 46, pos + 46 + u(pos + 28)));
        total += v(pos + 24);
        requireOK(total <= 4194304 && !path.startsWith('/') && !path.includes('..') && !path.includes('\\') && !/vbaProject|externalLinks|embeddings\//i.test(path) && !entries.has(path), 'Archive exceeds 4 MiB expanded or includes unsupported paths, macros or embedded objects.');
        entries.set(path, pos);
        pos += 46 + u(pos + 28) + u(pos + 30) + u(pos + 32);
    }
    requireOK(pos === end, 'Invalid ZIP directory.');
    async function member(path) {
        const p = entries.get(path);
        requireOK(p !== undefined, 'Missing Office part ' + path);
        const offset = v(p + 42), start = offset + 30 + u(offset + 26) + u(offset + 28), len = v(p + 24);
        requireOK(v(offset) === 0x04034b50 && start + v(p + 20) <= end && [0, 8].includes(u(p + 10)), 'Unsupported compression.');
        requireOK(u(offset + 8) === u(p + 10) && !(u(offset + 6) & 1) && new TextDecoder().decode(data.slice(offset + 30, offset + 30 + u(offset + 26))) === path, "ZIP member mismatch");
        let bytes = data.slice(start, start + v(p + 20));
        if (u(p + 10) === 8) {
            const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
            bytes = new Uint8Array(len);
            let at = 0;
            for (;;) {
                const { done, value } = await reader.read();
                if (done)
                    break;
                if (at + value.length > len) {
                    await reader.cancel();
                    throw Error('Expanded size mismatch');
                }
                bytes.set(value, at);
                at += value.length;
            }
            requireOK(at === len, 'Truncated XML member.');
        }
        requireOK(bytes.length === len && crc32(bytes) === v(p + 16), 'Invalid Office member checksum.');
        return bytes;
    }
    async function xml(path) {
        const bytes = await member(path);
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        requireOK(!/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text), 'Unsupported XML declarations.');
        const doc = new DOMParser().parseFromString(text, 'application/xml');
        requireOK(!doc.querySelector('parsererror'), 'Malformed Office XML.');
        return doc;
    }
    return { entries, xml, member };
}
const all = (x, name) => Array.from(x.getElementsByTagNameNS('*', name));
async function office(data, format) {
    const { entries, xml } = archive(data);
    if (format === 'docx') {
        const doc = await xml('word/document.xml');
        requireOK(!['tbl', 'drawing', 'del', 'ins', 'fldChar', 'object', 'footnoteReference', 'endnoteReference', 'altChunk', 'txbxContent', 'instrText'].some(t => all(doc, t).length), 'DOCX contains tables, objects, fields, notes or tracked changes. Export a reviewed plain-text transcript.');
        const body = all(doc, 'body')[0];
        requireOK(body, 'Missing document body.');
        const text = all(body, 'p').map(p => all(p, '*').map(n => n.localName === 't' ? n.textContent : n.localName === 'tab' ? '\t' : ['br', 'cr'].includes(n.localName) ? '\n' : '').join('')).join('\n');
        requireOK(text.trim(), 'DOCX yielded no body text.');
        return { headers: ['Body text'], rows: [[text]], warning: 'DOCX main body only. Paragraphs use LF. Headers, footers, comments and formatting excluded. Verify against original.' };
    }
    const wb = await xml('xl/workbook.xml'), sheets = all(wb, 'sheet');
    requireOK(sheets.length === 1, 'Select a single sheet by exporting it as a separate workbook. Multiple sheets are not silently omitted.');
    const id = sheets[0].getAttribute('r:id');
    const rel = all(await xml('xl/_rels/workbook.xml.rels'), 'Relationship').find(n => n.getAttribute('Id') === id);
    const dest = rel?.getAttribute('Target') || '';
    const path = dest.startsWith('/') ? dest.slice(1) : 'xl/' + dest;
    requireOK(/^xl\/worksheets\/[^/]+\.xml$/.test(path), 'Unsupported sheet relationship.');
    const sheet = await xml(path);
    requireOK(!all(sheet, 'f').length && !all(sheet, 'mergeCell').length, 'Formula or merged cells detected. Export a reviewed values-only worksheet.');
    const strings = entries.has('xl/sharedStrings.xml') ? all(await xml('xl/sharedStrings.xml'), 'si').map(si => all(si, 't').map(t => t.textContent).join('')) : [];
    const rows = [];
    let width = 0, chars = 0;
    for (const row of all(sheet, 'row')) {
        const rn = Number(row.getAttribute('r'));
        requireOK(Number.isInteger(rn) && rn > rows.length && rn <= 10001, 'Invalid or oversized worksheet row.');
        while (rows.length < rn)
            rows.push([]);
        const r = rows[rn - 1];
        for (const c of all(row, 'c')) {
            const match = /^([A-Z]{1,2})(\d+)$/.exec(c.getAttribute('r') || '');
            requireOK(match && +match[2] === rn, 'Bad worksheet coordinates.');
            const col = [...match[1]].reduce((n, a) => n * 26 + a.charCodeAt(0) - 64, 0);
            requireOK(col <= 100 && !(col - 1 in r), 'Duplicate or oversized worksheet column.');
            const t = c.getAttribute('t') || 'n', value = all(c, 'v')[0]?.textContent ?? null;
            requireOK(['s', 'inlineStr', 'b', 'd', 'str', 'n'].includes(t), 'Excel error or unsupported cell type at ' + match[0]);
            let raw = value;
            if (t === 'inlineStr')
                raw = all(c, 't').map(x => x.textContent).join('');
            if (t === 's') {
                requireOK(value !== null && /^\d+$/.test(value) && strings[+value] !== undefined, 'Invalid shared string');
                raw = strings[+value];
            }
            if (t === 'b') {
                requireOK(value === '1' || value === '0', 'Invalid boolean');
                raw = value === '1' ? 'true' : 'false';
            }
            chars += raw?.length || 0;
            requireOK(chars <= 1048576, 'Expanded worksheet text exceeds 1 MiB.');
            r[col - 1] = raw;
            width = Math.max(width, col);
        }
    }
    requireOK(rows.length * width <= 100100 && rows.length > 1, 'Worksheet too large or empty.');
    const full = rows.map(r => Array.from({ length: width }, (_, i) => r[i] ?? null));
    return { headers: full.shift().map(x => String(x ?? '')), rows: full, warning: 'Sheet ' + sheets[0].getAttribute('name') + ' · stored values including hidden rows. Formatting is excluded. Excel dates may be serial numbers. Verify IDs and dates.' };
}
export async function parseFile(file, encoding, delimiter, guided = false) {
    const format = file.name.toLowerCase().split('.').pop();
    if (format === 'pdf')
        throw Error('PDF extraction unavailable. No text was imported. Use a reviewed UTF-8 transcript and keep the original PDF separately.');
    const cap = guided && format === 'csv' ? 1048576 : maxFile;
    requireOK(file.size > 0 && file.size <= cap, 'Choose a non-empty file up to ' + cap / 1024 + ' KiB.');
    const data = new Uint8Array(await file.arrayBuffer());
    let grid;
    if (['xlsx', 'docx'].includes(format)) {
        grid = await office(data, format);
        encoding = 'Office XML';
        delimiter = '';
    }
    else {
        requireOK(['csv', 'tsv', 'txt', 'json'].includes(format), 'Choose CSV, TSV, XLSX, JSON, TXT or simple DOCX.');
        let text = '';
        try {
            text = new TextDecoder(encoding, { fatal: true }).decode(data);
        }
        catch {
            throw Error('Text decoding failed. Choose the correct encoding.');
        }
        requireOK(!text.includes('\u0000'), 'Unexpected NUL. Check encoding or file format.');
        if (format === 'txt')
            grid = { headers: ['Text'], rows: [[text]], warning: 'One whole document. Byte-order mark excluded from decoded view.' };
        else if (format === 'json')
            grid = jsonGrid(text);
        else
            grid = csv(text, delimiter);
        if (['txt', 'json'].includes(format))
            delimiter = '';
    }
    gridOK(grid);
    requireOK(new Blob([JSON.stringify(grid)]).size <= 1572864, 'Expanded table exceeds 1.5 MiB.');
    return { grid, bytes: encode(data), sha: await sha(data), format, encoding, delimiter };
}
