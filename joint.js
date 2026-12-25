import { value } from './qual.js';
import { materialize, requireOK as ok } from './table.js';
export const relevant = ['project', 'source', 'mapping', 'code', 'assignment', 'theme'];
export const verdicts = ['Support', 'Contradiction', 'Insufficient evidence'];
export function build(ix, p) {
    const live = (id, k) => {
        const e = ix.get(id, k);
        ok(ix.current(e) && !ix.status(e).length, 'Historical evidence. Review coding and recompute.');
        return e;
    };
    ok(p.version === 1 && p.unit === 'participant' && typeof p.run === 'string' && [p.text, p.measure, p.group].every(Number.isInteger), 'Unsupported recipe.');
    function dataset(id) {
        const m = live(id, 'mapping'), s = live(m.target, 'source'), r = ix.recipe(m), src = ix.src(s);
        ok(r.person >= 0, 'Map participant IDs on both tables first.');
        ok(src.grid.rows.length <= 3000, 'Use at most 3,000 records per table.');
        const t = materialize(src.grid, r);
        ok(!t.missing.length, s.title + ' · missing participant or session key at records ' + t.missing.slice(0, 10).map(i => i + 1).join(', ') + '. Correct or filter these records.');
        return { m, s, r, t, src, key: r.columns[r.person].label };
    }
    const d = dataset(p.diary), q = dataset(p.ratings), f = live(p.focus);
    const survey = d.s.id === q.s.id;
    if (survey)
        ok(p.diary === p.ratings && f.kind === 'project' && !p.run && ![p.text, p.measure].includes(p.group) && ![d.r.person, d.r.session].includes(p.text), 'Check survey fields.');
    ok((survey || ['code', 'theme'].includes(f.kind)) && d.r.columns[p.text]?.type === 'text' && q.r.columns[p.measure]?.type === 'number' && (p.group === -1 || !!q.r.columns[p.group]), 'Check the text, numeric measure, grouping and focus.');
    const person = (x, i) => x.t.rows[i][x.r.person].value;
    const index = (x) => {
        const map = new Map();
        for (const i of x.t.included) {
            const id = person(x, i);
            if (!map.has(id))
                map.set(id, []);
            map.get(id).push(i);
        }
        return map;
    };
    const diaries = index(d), ratings = index(q);
    for (const data of [d, q]) {
        const rawKeys = new Map();
        for (const i of data.t.included) {
            const id = person(data, i), raw = JSON.stringify(data.t.rows[i][data.r.person].raw);
            ok(!rawKeys.has(id) || rawKeys.get(id) === raw, 'Ambiguous participant ' + id + ' · distinct raw keys collapse in ' + data.s.title + '. Correct the ID mapping.');
            rawKeys.set(id, raw);
        }
    }
    const dup = [...ratings].find(([, rows]) => rows.length > 1);
    if (dup)
        throw Error(((diaries.get(dup[0])?.length || 0) > 1 ? 'Many-to-many' : 'Duplicate measure key') + ' · ' + dup[0] + ' at records ' + dup[1].map(i => i + 1).join(', ') + '. Filter to one measure per participant or import a reviewed summary.');
    ok(!d.t.duplicates.length, 'Duplicate diary key at records ' + d.t.duplicates[0]?.[1].map(i => i + 1).join(', ') + '. Map a unique session or correct the duplicate.');
    const ids = [...new Set([...ratings.keys(), ...diaries.keys()])];
    ok(ids.length > 0 && ids.length <= 300, 'Use 1–300 participants per display.');
    if (p.run) {
        const run = live(p.run, 'analysis'), a = JSON.parse(run.text);
        ok(run.target === q.m.id && a.spec.method === 'summary' && a.spec.columns[0] === p.measure && ix.current(ix.get(a.question, 'project')), 'Choose a current descriptive result for this measure.');
    }
    const links = new Map(f.kind === 'theme' ? value(f).links.map(l => [l.assignment, l.stance]) : []);
    const usable = (i) => { const c = d.t.rows[i][p.text]; return c.state === 'valid' && typeof c.raw === 'string' && !!c.raw.trim(); };
    const by = new Map();
    for (const e of ix.list('assignment')) {
        const a = value(e);
        if (survey || a.source !== d.s.id || a.col !== p.text || !a.included)
            continue;
        if (f.kind === 'code' ? !a.codes.some(id => ix.get(id).key === f.key) : !links.has(e.id))
            continue;
        if (!d.t.included.includes(a.row))
            continue;
        live(e.id);
        ix.checkAnchor(a);
        ok(usable(a.row), 'A coded cell is marked missing. Review the dictionary.');
        if (!by.has(a.row))
            by.set(a.row, []);
        by.get(a.row).push({ assignment: e.id, stance: links.get(e.id) || 'Coded', anchor: a });
    }
    const rows = ids.map(id => {
        const i = ratings.get(id)?.[0], indices = diaries.get(id) || [], docs = indices.filter(usable);
        const measure = i === undefined ? null : q.t.rows[i][p.measure];
        const group = p.group === -1 ? 'All' : i === undefined ? null : q.t.rows[i][p.group].value;
        const evidence = docs.flatMap(j => by.get(j) || []);
        const records = indices.map(j => ({ record: j + 1, session: d.r.session < 0 ? null : d.t.rows[j][d.r.session].value, usable: usable(j) }));
        const diaryKey = indices.length ? d.t.rows[indices[0]][d.r.person].raw : null;
        const measureKey = i === undefined ? null : q.t.rows[i][q.r.person].raw;
        return { id, diaryKey, measureKey, group, measure, measureRecord: i === undefined ? null : i + 1, records, evidence, count: docs.length ? evidence.length : null, presence: docs.length ? Number(!!evidence.length) : null, covered: docs.filter(j => by.has(j)).length, denominator: docs.length, distinctFiles: evidence.length ? 1 : 0 };
    });
    function totals(rs) {
        const observed = rs.filter(r => r.presence !== null), paired = observed.filter(r => r.measure?.state === 'valid');
        const vals = paired.map(r => Number(r.measure.value));
        return { participants: rs.length, observed: observed.length, present: rs.filter(r => r.presence).length, paired: paired.length, mean: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, excerpts: rs.reduce((n, r) => n + r.evidence.length, 0), documents: rs.reduce((n, r) => n + r.denominator, 0), covered: rs.reduce((n, r) => n + r.covered, 0), distinctFiles: rs.some(r => r.distinctFiles) ? 1 : 0 };
    }
    const groups = [...new Set(rows.map(r => r.group))].map(group => ({ group, ...totals(rows.filter(r => r.group === group)) }));
    const source = (x) => ({ name: x.s.title, id: x.s.id, sha256: x.src.sha, key: x.key, session: x.r.columns[x.r.session]?.label, filtered: x.t.excluded.map(i => i + 1) });
    return { plan: p, transformed: rows.filter(r => r.diaryKey !== null && r.measureKey !== null && r.diaryKey !== r.measureKey).map(r => ({ id: r.id, diary: r.diaryKey, measure: r.measureKey })), diary: source(d), ratings: source(q), text: d.r.columns[p.text].label, measure: q.r.columns[p.measure].label, group: q.r.columns[p.group]?.label, focus: f.title, kind: f.kind, rows, groups, total: totals(rows), onlyDiary: rows.filter(r => !r.measure).map(r => r.id), onlyMeasure: rows.filter(r => !r.records.length).map(r => r.id) };
}
