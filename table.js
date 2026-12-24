export const types = ['text', 'id', 'number', 'date', 'boolean'], cleaners = ['none', 'trim', 'lowercase', 'uppercase'];
export function requireOK(test, why) { if (!test)
    throw Error(why); }
export function gridOK(g) {
    requireOK(Array.isArray(g.headers) && g.headers.length > 0 && g.headers.length <= 100 && g.headers.every(x => typeof x === 'string' && x.length <= 500), 'Use 1–100 columns with headers up to 500 characters.');
    requireOK(typeof g.warning === 'string' && Array.isArray(g.rows) && g.rows.length > 0 && g.rows.length <= 10000 && g.rows.length * g.headers.length <= 100000, 'Use 1–10,000 data rows and up to 100,000 cells.');
    for (const [i, r] of g.rows.entries()) {
        requireOK(Array.isArray(r) && r.length === g.headers.length, 'Record ' + (i + 1) + ' has a different field count. Check delimiter and quoting.');
        requireOK(r.every(x => x === null || typeof x === 'string' || typeof x === 'boolean' || typeof x === 'number' && Number.isFinite(x)), 'Unsupported value in record ' + (i + 1));
    }
}
export function csv(text, sep) {
    requireOK([',', ';', '\t', '|'].includes(sep), 'Unsupported delimiter');
    const rows = [];
    let row = [], v = '', quoted = false, closed = false;
    function push() { row.push(v); v = ''; closed = false; requireOK(row.length <= 100, 'Too many columns. Check delimiter.'); }
    function end() { push(); rows.push(row); row = []; requireOK(rows.length <= 10001, 'Over 10,000 data rows.'); }
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) {
            if (c !== '"')
                v += c;
            else if (text[i + 1] === '"') {
                v += '"';
                i++;
            }
            else {
                quoted = false;
                closed = true;
            }
        }
        else if (c === sep)
            push();
        else if (c === '\r' || c === '\n') {
            end();
            if (c === '\r' && text[i + 1] === '\n')
                i++;
        }
        else {
            requireOK(!closed, 'Unexpected text after closing quote in record ' + (rows.length + 1));
            if (c === '"') {
                requireOK(!v, 'Quote inside unquoted field in record ' + (rows.length + 1));
                quoted = true;
            }
            else
                v += c;
        }
    }
    requireOK(!quoted, 'Unclosed quoted field');
    if (row.length || v || closed)
        end();
    const headers = rows.shift() || [];
    return { headers, rows, warning: headers.length === 1 ? 'Only one field detected. Check delimiter.' : '' };
}
// Flat JSON records only. Inspect key tokens before JSON.parse can collapse duplicates.
export function jsonGrid(text) {
    let depth = 0, keys = new Set();
    for (const token of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]/g)) {
        const t = token[0];
        if (t === '[' || t === '{') {
            depth++;
            requireOK(depth <= 2, 'Nested JSON values are unsupported.');
            keys = new Set();
        }
        if (t === ']' || t === '}')
            depth--;
        if (t.endsWith(':')) {
            const key = JSON.parse(t.slice(0, -1));
            requireOK(!keys.has(key), 'Duplicate JSON key ' + key);
            keys.add(key);
        }
    }
    const data = JSON.parse(text);
    requireOK(Array.isArray(data) && data.length && data.length <= 10000, 'JSON must be an array of 1–10,000 flat objects.');
    const names = new Set();
    for (const row of data) {
        requireOK(row && typeof row === 'object' && !Array.isArray(row), 'Expected flat JSON records.');
        for (const [k, v] of Object.entries(row)) {
            requireOK(typeof v !== 'number' || Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER, 'Unsafe JSON number. Encode as text.');
            names.add(k);
        }
    }
    requireOK(names.size <= 100 && names.size * data.length <= 100000, 'JSON table exceeds limits.');
    const headers = [...names];
    return { headers, rows: data.map(r => headers.map(h => Object.hasOwn(r, h) ? r[h] : null)), warning: 'Absent keys and JSON null map to missing. Numeric values use browser precision. Original bytes retained.' };
}
export function infer(g) {
    const person = g.headers.findIndex(h => /^(participant[_ ]?id|participant|pid|id)$/i.test(h)), session = g.headers.findIndex(h => /^(session[_ ]?id|session|wave|occasion)$/i.test(h));
    return { person, session, decimal: '.', columns: g.headers.map((h, i) => {
            const xs = g.rows.map(r => r[i]).filter(x => x !== '' && x !== null).map(String);
            const ratio = (re) => xs.length && xs.filter(x => re.test(x)).length / xs.length >= .85;
            const type = i === person || i === session ? 'id' : ratio(/^\d{4}-\d\d-\d\d$/) ? 'date' : ratio(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/) ? 'number' : ratio(/^(true|false)$/i) ? 'boolean' : 'text';
            return { label: h.trim() || 'Field ' + (i + 1), type, missing: '', na: '', clean: 'none', min: '', max: '' };
        }) };
}
export function review(g, r) {
    requireOK(Array.isArray(r.columns) && r.columns.length === g.headers.length && ['.', ','].includes(r.decimal), 'Invalid dictionary');
    requireOK([r.person, r.session].every(i => Number.isInteger(i) && i >= -1 && i < g.headers.length) && (r.session < 0 || r.person >= 0 && r.person !== r.session), 'Select a participant key and a different session key, or leave both unassigned.');
    if (r.filter) {
        const f = r.filter;
        requireOK(Number.isInteger(f.field) && r.columns[f.field] && typeof f.equals === 'string' && f.equals.length, 'Select a filter column and a non-empty value.');
    }
    if (r.calc) {
        const { a, b, op, label } = r.calc;
        requireOK(typeof label === 'string' && label.trim() && ['sum', 'difference', 'mean'].includes(op) && [a, b].every(i => Number.isInteger(i) && r.columns[i]?.type === 'number'), 'Calculation requires two numeric columns and a label.');
    }
    for (const [i, c] of r.columns.entries()) {
        requireOK((c.from === undefined && c.to === undefined) || (typeof c.from === 'string' && typeof c.to === 'string' && !!c.from === !!c.to), 'Fill both recode values or leave both blank.');
        requireOK(['label', 'type', 'missing', 'na', 'clean', 'min', 'max'].every(k => typeof c[k] === 'string') && types.includes(c.type) && cleaners.includes(c.clean) && c.label.trim() && (!c.na || c.na !== c.missing), 'Check dictionary for column ' + (i + 1));
        if ([r.person, r.session].includes(i))
            requireOK(['id', 'text'].includes(c.type), 'Keys must be ID or text to retain leading zeros.');
        if (c.min || c.max)
            requireOK(c.type === 'number' && [c.min, c.max].every(x => x === '' || /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(x) && Number.isFinite(+x)) && (!c.min || !c.max || +c.min <= +c.max), 'Check numeric bounds in column ' + (i + 1) + '. Use a decimal point for bounds.');
    }
}
export function cell(raw, c, decimal) {
    const result = (state, value = null) => ({ raw, state, value });
    if (raw === null)
        return result('missing');
    let s = String(raw);
    if (c.clean === 'trim')
        s = s.trim();
    if (c.clean === 'lowercase')
        s = s.toLowerCase();
    if (c.clean === 'uppercase')
        s = s.toUpperCase();
    if (s === '')
        return result('empty');
    if (s === c.missing)
        return result('missing');
    if (s === c.na)
        return result('not applicable');
    if (c.from && s === c.from)
        s = c.to;
    if (c.type === 'number') {
        if (decimal === ',' && s.includes('.'))
            return result('invalid');
        const v = decimal === ',' ? s.replace(',', '.') : s;
        if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v) || !Number.isFinite(+v) || Math.abs(+v) > Number.MAX_SAFE_INTEGER || (+v === 0 && /[1-9]/.test(v.split(/[eE]/)[0])) || c.min !== '' && +v < +c.min || c.max !== '' && +v > +c.max)
            return result('invalid');
        return result('valid', +v);
    }
    if (c.type === 'date' && (!/^\d{4}-\d\d-\d\d$/.test(s) || !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s))
        return result('invalid');
    if (c.type === 'boolean')
        return /^(true|false)$/i.test(s) ? result('valid', s.toLowerCase() === 'true') : result('invalid');
    return result('valid', s);
}
export function materialize(g, r) {
    review(g, r);
    const rows = g.rows.map(row => row.map((v, i) => cell(v, r.columns[i], r.decimal)));
    const included = [], excluded = [];
    const calculated = [];
    rows.forEach((row, i) => {
        const f = r.filter;
        if (f && (row[f.field].state !== 'valid' || String(row[f.field].value) !== f.equals))
            excluded.push(i);
        else
            included.push(i);
        if (r.calc) {
            const { a, b, op } = r.calc, x = row[a], y = row[b];
            let state = 'valid', value = null;
            if (typeof x.value === 'number' && typeof y.value === 'number') {
                value = op === 'sum' ? x.value + y.value : op === 'difference' ? x.value - y.value : (x.value + y.value) / 2;
                if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
                    value = null;
                    state = 'invalid';
                }
            }
            else
                state = [x, y].some(c => c.state === 'invalid') ? 'invalid' : 'unavailable';
            calculated.push({ raw: null, state, value });
        }
    });
    const groups = new Map(), missing = [];
    const skip = new Set(excluded);
    if (r.person >= 0)
        rows.forEach((row, i) => {
            if (skip.has(i))
                return;
            const key = [r.person, r.session].filter(j => j >= 0).map(j => row[j].value);
            if (key.some(x => typeof x !== 'string' || !x.trim())) {
                missing.push(i);
                return;
            }
            const id = JSON.stringify(key);
            if (!groups.has(id))
                groups.set(id, []);
            groups.get(id).push(i);
        });
    const duplicates = [...groups].filter(([, ids]) => ids.length > 1);
    return { rows, groups, duplicates, missing, included, excluded, calculated, session: r.session >= 0, assigned: r.person >= 0 };
}
export function compare(a, b) {
    requireOK(a.assigned && b.assigned && a.session === b.session, 'Both tables need the same key scope. Map participant on both, plus session on both if applicable.');
    const left = [...a.missing], right = [...b.missing];
    let count = 0, many = false, l = false, r = false;
    for (const [k, x] of a.groups) {
        const y = b.groups.get(k);
        if (!y) {
            left.push(...x);
            continue;
        }
        count += x.length * y.length;
        l ||= x.length > 1;
        r ||= y.length > 1;
        many ||= x.length > 1 && y.length > 1;
    }
    for (const [k, y] of b.groups)
        if (!a.groups.has(k))
            right.push(...y);
    const kind = !count ? 'no matches' : many ? 'many-to-many' : l && r ? 'mixed cardinality' : l ? 'many-to-one' : r ? 'one-to-many' : 'one-to-one';
    function pairs(approved) {
        requireOK(count > 0 && count <= 10000, 'Join needs 1–10,000 matching pairs.');
        requireOK(!many || approved, 'Explicit approval required for many-to-many expansion.');
        const result = [];
        for (const [k, x] of a.groups)
            for (const i of x)
                for (const j of b.groups.get(k) || [])
                    result.push([i, j]);
        return result;
    }
    return { kind, count, many, left, right, pairs };
}
