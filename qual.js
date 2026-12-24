import { cell, requireOK as check } from './table.js';
export const categories = ['Annotation', 'Analytic memo', 'Reflexivity', 'Negative case', 'Decision'];
export const roles = ['Support', 'Contrary', 'Uncertain'];
export const colors = ['Teal', 'Amber', 'Plum', 'Blue', 'Rose'];
export const kinds = ['code', 'assignment', 'theme', 'memo'];
export const value = (e) => JSON.parse(e.text);
export const sameDoc = (a, b) => a.source === b.source && a.map === b.map && a.row === b.row && a.col === b.col;
export const sameSpan = (a, b) => sameDoc(a, b) && a.start === b.start && a.end === b.end;
export const intersects = (a, b) => sameDoc(a, b) && Math.max(a.start, b.start) < Math.min(a.end, b.end);
export function exact(text, start, end) {
    check(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end <= text.length, 'Select a non-empty range inside this document.');
    check(end - start <= 8192, 'Use a quotation of up to 8,192 UTF-16 units.');
    const segments = new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text);
    check(segments.containing(start)?.index === start && (end === text.length || segments.containing(end)?.index === end), 'Select whole characters, including combined marks, emoji and line endings.');
    return text.slice(start, end);
}
export function index() {
    const ids = new Map(), heads = new Map();
    const sources = new Map(), recipes = new Map();
    const assigned = new Map();
    let total = 0;
    function get(id, kind) {
        const e = ids.get(id);
        check(e && (!kind || e.kind === kind), 'Detached ' + (kind || 'evidence') + ' revision.');
        return e;
    }
    function current(e) { return heads.get(e.key)?.id === e.id; }
    function add(e) { ids.set(e.id, e); heads.set(e.key, e); }
    function list(kind) { return [...heads.values()].filter(e => e.kind === kind); }
    function src(e) {
        if (!sources.has(e.id))
            sources.set(e.id, value(e));
        return sources.get(e.id);
    }
    function recipe(e) {
        if (!recipes.has(e.id))
            recipes.set(e.id, value(e));
        return recipes.get(e.id);
    }
    function resolve(ref) {
        const s = get(ref.source);
        check(Number.isInteger(ref.row) && Number.isInteger(ref.col), 'Invalid record coordinates.');
        if (s.kind === 'note') {
            check(ref.row === 0 && ref.col === 0 && ref.map === '', 'Invalid note reference.');
            return { text: s.text, person: '', session: '', label: s.title, stale: !current(s), filtered: false, sha: '' };
        }
        const m = get(ref.map, 'mapping');
        check(s.kind === 'source' && m.target === s.id, 'Mapping belongs to another document.');
        const raw = src(s), r = recipe(m), row = raw.grid.rows[ref.row];
        check(row && typeof row[ref.col] === 'string', 'Select a raw text cell.');
        const read = (i) => i < 0 ? null : cell(row[i], r.columns[i], r.decimal).value;
        const f = r.filter;
        const filtered = !!f && (read(f.field) === null || String(read(f.field)) !== f.equals);
        return { text: row[ref.col], person: String(read(r.person) ?? ''), session: String(read(r.session) ?? ''), label: s.title + ' · record ' + (ref.row + 1) + ' · ' + r.columns[ref.col].label, stale: !current(s) || !current(m), filtered, sha: raw.sha };
    }
    function checkAnchor(a) {
        const d = resolve(a);
        check(exact(d.text, a.start, a.end) === a.quote, 'Quotation differs from the pinned source.');
        return d;
    }
    function path(key) {
        const result = [];
        while (key) {
            const c = heads.get(key);
            check(c?.kind === 'code' && !result.includes(c.id) && result.length < 12, 'Code hierarchy is cyclic, detached or deeper than 12 levels.');
            const v = value(c);
            check(!v.successors.length, 'Choose an active code.');
            result.push(c.id);
            key = v.parent;
        }
        return result;
    }
    function status(e) {
        const issues = [];
        if (!current(e))
            issues.push('superseded');
        if (e.kind === 'assignment') {
            const a = value(e), d = resolve(a);
            if (d.stale)
                issues.push('source or mapping changed');
            if (d.filtered)
                issues.push('filtered record');
            if (a.codes.some(id => !current(get(id))))
                issues.push('code changed');
            if (!a.included)
                issues.push('excluded');
        }
        if (e.kind === 'theme' && value(e).links.some(l => status(get(l.assignment)).length))
            issues.push('evidence needs review');
        if (e.kind === 'memo' && e.target && status(get(e.target)).length)
            issues.push('linked evidence needs review');
        if (e.kind === 'code') {
            const c = value(e);
            if (c.successors.length)
                issues.push('retired');
            if (c.origin && resolve(c.origin).stale)
                issues.push('historical in-vivo origin');
        }
        return issues;
    }
    function active() { return list('code').filter(c => !value(c).successors.length); }
    function verify(e) {
        check(++total <= 2500, 'Limit reached. Up to 2,500 qualitative history events per project.');
        const prior = heads.get(e.key);
        check(!prior || prior.kind === e.kind, 'Evidence identity collision.');
        const v = JSON.parse(e.text);
        if (v.provenance !== undefined)
            check(v.provenance && ['author', 'version', 'reference'].every(k => typeof v.provenance[k] === 'string'), 'Invalid provenance.');
        const strings = (...keys) => keys.every(k => typeof v[k] === 'string');
        check(e.title.length <= 240 && e.text.length <= 65536, 'Shorten this entry or split the decision into smaller steps.');
        if (e.kind === 'code') {
            if (v.framework !== undefined)
                check(typeof v.framework === 'string' && (!v.framework || heads.get(v.framework)?.kind === 'theme'), 'Unknown framework theme.');
            check(!e.target && strings('definition', 'include', 'exclude', 'example', 'color', 'parent', 'reason') && v.definition.trim() && colors.includes(v.color) && Array.isArray(v.successors) && v.successors.length <= 2 && new Set(v.successors).size === v.successors.length, 'Check the code definition and revisions.');
            check(!prior || !value(prior).successors.length, 'A retired code cannot be edited.');
            if (prior)
                check(v.reason.trim(), 'Record why the code changed.');
            check(!active().some(c => c.key !== e.key && c.title.toLowerCase() === e.title.toLowerCase()), 'An active code already uses this name.');
            if (v.origin !== null) {
                const origin = checkAnchor(v.origin);
                if (!prior)
                    check(!origin.stale && !origin.filtered && e.title === v.origin.quote, 'In-vivo label must equal a current selection.');
            }
            if (prior)
                check(JSON.stringify(v.origin) === JSON.stringify(value(prior).origin), 'Cannot change code origin.');
            if (v.successors.length) {
                check(prior && v.reason.trim() && !active().some(c => value(c).parent === e.key), 'Move child codes before retiring a parent.');
                for (const k of v.successors)
                    check(k !== e.key && path(k).length, 'Choose distinct active successor codes.');
            }
            add(e);
            check(active().length <= 200, 'At most 200 active codes per project.');
            for (const c of active())
                path(c.key);
            return;
        }
        if (e.kind === 'assignment') {
            const a = v, d = checkAnchor(a);
            check(e.target === a.source && Array.isArray(a.codes) && a.codes.length > 0 && typeof a.included === 'boolean' && strings('reason'), 'Invalid coding decision.');
            if (prior)
                check(a.reason.trim() && sameSpan(a, value(prior)), 'Keep the original range and give a decision reason.');
            check(!d.stale && !d.filtered, 'Current unfiltered source required for a new decision.');
            check(JSON.stringify(path(get(a.codes[0], 'code').key)) === JSON.stringify(a.codes), 'Code path changed.');
            const token = (o) => JSON.stringify([o.source, o.map, o.row, o.col, o.start, o.end, get(o.codes[0]).key]);
            if (prior && value(prior).included)
                assigned.delete(token(value(prior)));
            if (a.included) {
                check(!assigned.has(token(a)), 'This span is already assigned. Review the existing decision.');
                assigned.set(token(a), e.key);
            }
        }
        if (e.kind === 'theme') {
            check(!e.target && strings('description', 'reason') && v.description.trim() && v.reason.trim() && Array.isArray(v.links) && v.links.length <= 300, 'Describe the theme and record your reasoning. Maximum 300 evidence links.');
            const seen = new Set();
            for (const l of v.links) {
                check(roles.includes(l.stance) && !seen.has(l.assignment) && !status(get(l.assignment, 'assignment')).length, 'Evidence must be current, included and unique.');
                seen.add(l.assignment);
            }
        }
        if (e.kind === 'memo') {
            check(!prior && strings('category', 'body') && categories.includes(v.category) && v.body.trim(), 'Enter a memo.');
            check(e.target && ['assignment', 'theme', 'code', 'source', 'note', 'project'].includes(get(e.target).kind), 'Unsupported memo target.');
        }
        add(e);
    }
    return { get, add, heads, ids, current, list, src, recipe, resolve, checkAnchor, path, status, active, verify };
}
export function fromBook(book) { const ix = index(); book.events.forEach(ix.add); return ix; }
export function summary(ix) {
    const all = ix.list('assignment'), included = all.filter(e => !ix.status(e).length);
    const counts = new Map(), cases = new Map();
    const pairs = new Map();
    const coded = included.map(e => value(e));
    function caseOf(a) {
        const d = ix.resolve(a);
        return d.person.trim() ? 'Participant · ' + d.person : 'Document · ' + a.source + ' / ' + (a.row + 1);
    }
    for (const [i, a] of coded.entries()) {
        const k = a.codes[0];
        counts.set(k, (counts.get(k) || 0) + 1);
        const person = caseOf(a);
        if (!cases.has(person))
            cases.set(person, new Map());
        for (let j = 0; j < i; j++) {
            const b = coded[j];
            if (k === b.codes[0] || !intersects(a, b))
                continue;
            const key = [k, b.codes[0]].sort().join('|');
            pairs.set(key, (pairs.get(key) || 0) + 1);
        }
    }
    for (const t of ix.list('theme'))
        for (const l of value(t).links) {
            const e = ix.get(l.assignment);
            if (ix.status(e).length)
                continue;
            const row = cases.get(caseOf(value(e)));
            if (!row.has(t.id))
                row.set(t.id, [0, 0, 0]);
            row.get(t.id)[roles.indexOf(l.stance)]++;
        }
    return { total: all.length, denominator: included.length, counts: Object.fromEntries(counts), overlap: Object.fromEntries(pairs), matrix: [...cases].map(([name, row]) => ({ name, counts: Object.fromEntries(row) })) };
}
