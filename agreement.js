import { normalize } from './exchange.js';
import { materialize, requireOK as ok } from './table.js';
export const uncoded = 'UNCODED';
export function score(pairs) {
    const complete = pairs.filter(([a, b]) => a !== null && b !== null);
    const categories = [...new Set(complete.flat())].sort();
    const n = complete.length, counts = new Map();
    const matrix = categories.map(() => categories.map(() => 0));
    for (const c of categories)
        counts.set(c, [0, 0]);
    let matches = 0;
    for (const [a, b] of complete) {
        if (a === b)
            matches++;
        counts.get(a)[0]++;
        counts.get(b)[1]++;
        matrix[categories.indexOf(a)][categories.indexOf(b)]++;
    }
    const cross = [...counts.values()].reduce((s, [x, y]) => s + x * y, 0), den = n * n - cross;
    return { total: pairs.length, n, matches, observed: n ? matches / n : null, expected: n ? cross / (n * n) : null, kappa: den ? (matches * n - cross) / den : null, missingA: pairs.filter(p => p[0] === null).length, missingB: pairs.filter(p => p[1] === null).length, bothMissing: pairs.filter(p => p.every(x => x === null)).length, categories, matrix };
}
export function agreement(ix, p) {
    const s = ix.get(p.source, 'source'), m = ix.get(p.mapping, 'mapping');
    ok(p.version === 1 && p.confirmed === true && m.target === s.id && ix.current(s) && ix.current(m), 'Source or mapping changed. Review current units.');
    ok([p.first, p.second].every(x => typeof x === 'string' && normalize(x) && x.length <= 100) && normalize(p.first) !== normalize(p.second), 'Enter two distinct rater names or aliases.');
    const active = ix.active();
    ok(active.length && Array.isArray(p.codes) && p.codes.length === active.length && active.every((e, i) => e.id === p.codes[i] && !ix.status(e).length), 'Use the current codebook. Review changed definitions.');
    const allowed = new Set([...active.map(e => e.title), uncoded]);
    ok(new Set([...allowed].map(normalize)).size === active.length + 1, 'Code names must be distinct. UNCODED is reserved.');
    const src = ix.src(s), r = ix.recipe(m), cols = [p.unit, p.text, p.a, p.b];
    ok(new Set(cols).size === 4 && cols.every(i => Number.isInteger(i) && i >= 0 && r.columns[i] && ['id', 'text'].includes(r.columns[i].type)), 'Choose four distinct text or ID fields.');
    ok(src.grid.rows.length <= 2000, 'Use at most 2,000 common units.');
    const d = materialize(src.grid, r), ids = new Set();
    ok(d.included.length, 'No included units.');
    const rows = d.included.map(i => {
        const row = d.rows[i], unit = row[p.unit].raw, text = row[p.text].raw;
        ok(typeof unit === 'string' && normalize(unit) && unit === row[p.unit].value && !ids.has(normalize(unit)), 'Missing, transformed or duplicate unit ID at record ' + (i + 1));
        ids.add(normalize(unit));
        ok(typeof text === 'string' && text.trim() && text === row[p.text].value, 'Missing or transformed evidence at record ' + (i + 1));
        function rating(j) {
            const c = row[j];
            if (c.raw === null || c.raw === '')
                return null;
            ok(typeof c.raw === 'string' && c.raw === c.value && allowed.has(c.raw), 'Unknown or transformed rating at record ' + (i + 1) + '. Use an exact code title, UNCODED or a blank cell.');
            return c.raw;
        }
        const pair = [rating(p.a), rating(p.b)];
        return { record: i + 1, unit, text, pair };
    });
    return { settings: p, sourceSHA256: src.sha, filtered: d.excluded.map(i => i + 1), rows, results: score(rows.map(x => x.pair)) };
}
