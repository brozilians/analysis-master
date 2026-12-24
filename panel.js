import { materialize, requireOK as ok } from './table.js';
import { avg, variance, difference } from './metrics.js';
export const windows = ['evening', 'morning', 'work'];
export function calendar(zone) {
    ok(typeof zone === 'string' && /^(UTC|[A-Za-z_]+\/[A-Za-z_+\/-]+)$/.test(zone), 'Enter a named time zone such as Europe/London or UTC.');
    const format = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return (stamp) => {
        const m = /^((?:19|20)\d\d-\d\d-\d\d)T([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.exec(stamp);
        ok(m && m[3] !== '-00:00' && Number.isFinite(Date.parse(stamp)) && new Date(m[1]).toISOString().slice(0, 10) === m[1], 'Use a valid ISO timestamp with Z or a known numeric offset.');
        const v = Object.fromEntries(format.formatToParts(new Date(stamp)).map(p => [p.type, p.value]));
        return { day: v.year + '-' + v.month + '-' + v.day, hour: +v.hour, clock: v.hour + ':' + v.minute };
    };
}
export const shift = (day, n) => new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10);
const summary = (values) => ({ n: values.length, mean: values.length ? avg(values) : null, sd: values.length > 1 ? Math.sqrt(variance(values)) : null });
export function estimate(values, confirmed) {
    const base = summary(values);
    const reason = !values.length ? 'No eligible participants' : !confirmed ? 'Independent participants not confirmed' : values.length < 8 ? 'Fewer than eight eligible participants' : base.sd <= Math.max(1e-10, Math.abs(base.mean) * 1e-10) ? 'Constant or unstable participant estimates' : '';
    return { ...base, reason, interval: reason ? null : difference(base.mean, base.sd / Math.sqrt(values.length), values.length - 1, .05, 'two-sided') };
}
export function checkPanel(r, p) {
    const columns = [p.person, p.time, p.window, p.score, ...(p.group === -1 ? [] : [p.group])];
    ok(p.version === 1 && p.lag === 1 && typeof p.independent === 'boolean' && new Set(columns).size === columns.length && columns.every(i => Number.isInteger(i) && r.columns[i]) && p.person === r.person && r.columns[p.score].type === 'number', 'Map participant IDs and choose distinct timestamp, window, numeric score and optional group fields.');
    ok(typeof p.zone === 'string' && p.zone.length <= 80 && p.zone.length > 0 && Object.keys(p).length === 9, 'Invalid diary settings.');
}
export function panel(grid, r, p) {
    checkPanel(r, p);
    ok(grid.rows.length <= 3000, 'Use at most 3,000 source records.');
    const local = calendar(p.zone), data = materialize(grid, r);
    const cases = new Map();
    for (const i of data.included) {
        const row = data.rows[i], record = i + 1, id = row[p.person].value, w = row[p.window].value, time = row[p.time].value, c = row[p.score];
        ok(typeof id === 'string' && id.trim() && id === row[p.person].raw, 'Record ' + record + ' · require unchanged, nonblank text IDs. Review the dictionary.');
        ok(typeof w === 'string' && windows.includes(w) && typeof time === 'string' && time === row[p.time].raw, 'Record ' + record + ' · check window and original ISO time.');
        let stamp;
        try {
            stamp = local(time);
        }
        catch (e) {
            throw Error('Record ' + record + ' · ' + String(e));
        }
        const { day, hour } = stamp;
        ok(w === 'evening' ? hour >= 18 : w === 'morning' ? hour >= 4 && hour < 12 : hour >= 12 && hour < 22, 'Record ' + record + ' · ' + stamp.clock + ' outside ' + w + ' in ' + p.zone + '. Check zone and window.');
        const g = p.group === -1 ? null : row[p.group].value;
        ok(p.group === -1 || g !== null, 'Missing group at record ' + record);
        const group = g === null ? null : String(g);
        if (!cases.has(id))
            cases.set(id, { id, group, events: new Map() });
        const unit = cases.get(id), key = day + w, old = unit.events.get(key);
        ok(unit.group === group, 'Changing group for ' + id + '. Choose a stable group or no grouping.');
        ok(!old, 'Duplicate ' + id + ' · ' + day + ' ' + w + ' at records ' + old?.record + ' and ' + record + '. Resolve or filter before alignment.');
        ok(c.state !== 'valid' || typeof c.value === 'number' && Math.abs(c.value) <= 1e6, 'Rescale scores to ±1,000,000.');
        unit.events.set(key, { ...stamp, record, rawTime: time, window: w, rawScore: c.raw, state: c.state, score: c.value });
    }
    ok(cases.size && cases.size <= 200, 'Use 1–200 participants.');
    let count = 0;
    const people = [...cases.values()].sort((a, b) => a.id < b.id ? -1 : 1).map(({ id, group, events }) => {
        const all = [...events.values()].sort((a, b) => Date.parse(a.rawTime) - Date.parse(b.rawTime));
        const anchors = all.filter(x => x.window === 'evening');
        const rows = [];
        const used = new Set();
        for (let day = anchors[0]?.day; day && day <= anchors.at(-1).day; day = shift(day, 1)) {
            ok(++count <= 6000 && rows.length < 366, 'Limit to 366 days per person and 6,000 person-days overall.');
            const next = shift(day, 1), evening = events.get(day + 'evening') ?? null, morning = events.get(next + 'morning') ?? null, work = events.get(next + 'work') ?? null, before = events.get(day + 'morning') ?? null;
            for (const v of [evening, morning, work, before])
                if (v)
                    used.add(v.record);
            const x = evening?.score ?? null, y = morning?.score ?? null, z = work?.score ?? null, prior = before?.score ?? null;
            rows.push({ day, next, evening, morning, work, before, x, y, z, paired: x !== null && y !== null, complete: x !== null && y !== null && z !== null, change: x !== null && y !== null && prior !== null ? y - prior : null });
        }
        const pairs = rows.filter(r => r.paired), x = pairs.map(r => r.x), y = pairs.map(r => r.y), mx = summary(x), my = summary(y);
        const work = summary(rows.filter(r => r.complete).map(r => r.z));
        const change = summary(rows.flatMap(r => r.change === null ? [] : [r.change]));
        const reason = x.length < 3 ? 'Under 3 pairs' : mx.sd <= Math.max(1e-8, Math.abs(mx.mean) * 1e-10) ? 'Constant or unstable hobby score' : '';
        const slope = reason ? null : x.reduce((s, v, i) => s + (v - mx.mean) * (y[i] - my.mean), 0) / ((x.length - 1) * variance(x));
        return { id, group, rows, hobby: mx, recovery: my, work, change, slope, reason, outside: all.filter(a => !used.has(a.record)) };
    });
    ok(count, 'No evening anchors. Review the window field.');
    function describe(units) {
        const rows = units.flatMap(u => u.rows);
        const means = (key) => units.flatMap(u => u[key].mean === null ? [] : [u[key].mean]);
        return { participants: units.length, days: rows.length, pairs: rows.filter(x => x.paired).length, complete: rows.filter(x => x.complete).length,
            gaps: ['evening', 'morning', 'work'].map(k => ({ window: k, absent: rows.filter(x => !x[k]).length, invalid: rows.filter(x => x[k]?.state === 'invalid').length, missing: rows.filter(x => x[k] && x[k].score === null && x[k].state !== 'invalid').length })),
            hobby: summary(means('hobby')), recovery: summary(means('recovery')), work: summary(means('work')), change: summary(means('change')) };
    }
    return { policy: p, filtered: data.excluded.map(i => i + 1), people, total: describe(people), groups: [...new Set(people.map(u => u.group))].map(group => ({ group, ...describe(people.filter(u => u.group === group)) })),
        slope: estimate(people.flatMap(u => u.slope === null ? [] : [u.slope]), p.independent), change: estimate(people.flatMap(u => u.change.mean === null ? [] : [u.change.mean]), p.independent) };
}
