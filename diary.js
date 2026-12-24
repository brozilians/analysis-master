import { append, uuid, digest } from './domain.js';
import { fromBook } from './qual.js';
import { panel } from './panel.js';
import { add, button, select, table, detail, el, msg } from './integrate.js';
import { avg } from './metrics.js';
const fmt = (x) => x === null ? '—' : String(Number(x.toPrecision(4)));
const report = (x) => fmt(x.mean) + ' / ' + fmt(x.sd) + ' · ' + x.n;
export function diary(book, apply) {
    const dialog = el('longitudinal'), body = el('longBody'), ix = fromBook(book);
    const q = ix.heads.get(book.question);
    const runs = ix.list('panel').reverse();
    const stale = (e) => { const a = JSON.parse(e.text); return a.question !== q.id || !ix.current(ix.get(a.source)) || !ix.current(ix.get(e.target)); };
    el('long').onclick = () => { dialog.showModal(); setup(); };
    el('longClose').onclick = () => dialog.close();
    function setup(old) {
        body.replaceChildren();
        msg('');
        if (runs.length) {
            const nav = add(body, 'div', '', 'strip');
            const h = select(nav, 'Saved timelines', runs.map(e => [e.id, (stale(e) ? 'Historical · ' : '') + e.title + ' · ' + e.id.slice(0, 6)]), old?.id);
            button(nav, 'Replay timeline', () => { const e = ix.get(h.value); return show(e.target, JSON.parse(e.text).plan, e); });
            button(nav, 'Recompute with current data', () => setup(ix.get(h.value)));
        }
        add(body, 'h3', 'Evening hobby → next morning → after work');
        add(body, 'p', 'One row per person and window. Use a timestamp with Z or an offset, a window label and a numeric rating. Try fixtures/evening.csv with America/New_York.');
        const sources = ix.list('source');
        if (!sources.length) {
            add(body, 'p', 'Import the diary table in Data sources first.');
            return;
        }
        const prior = old ? JSON.parse(old.text) : null;
        const tableSelect = select(body, 'Diary source', sources.map(e => [e.id, e.title + ' · ' + e.id.slice(0, 6)]), prior ? ix.heads.get(ix.get(prior.source).key)?.id : sources.find(e => ix.src(e).grid.headers.includes('timestamp'))?.id);
        const fields = add(body, 'div');
        function configure() {
            fields.replaceChildren();
            const m = ix.heads.get('map-' + tableSelect.value), r = ix.recipe(m);
            if (r.person < 0) {
                add(fields, 'p', 'Assign the participant key in the data dictionary first.', 'warn');
                return;
            }
            const keep = prior && ix.get(prior.source).key === ix.get(tableSelect.value).key ? prior.plan : null;
            add(fields, 'p', 'Participant key · ' + r.columns[r.person].label + '   /   Session key · local date + window. All IDs must be unmodified text.');
            const line = add(fields, 'div', '', 'strip');
            const opts = r.columns.map((c, i) => [String(i), c.label]);
            function pick(title, key, pattern, numeric = false) {
                const choices = opts.filter(([i]) => +i !== r.person && (!numeric || r.columns[+i].type === 'number'));
                return select(line, title, [['', 'Choose a field'], ...choices], String(keep?.[key] ?? choices.find(x => pattern.test(x[1]))?.[0] ?? ''));
            }
            const time = pick('Timestamp', 'time', /timestamp|datetime/i), windowField = pick('Window', 'window', /window/i), score = pick('Rating', 'score', /score|rating/i, true);
            const zone = add(add(fields, 'label', 'Study time zone (IANA)'), 'input');
            zone.value = keep?.zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
            add(fields, 'p', 'evening 18:00–23:59 · morning 04:00–11:59 · work 12:00–21:59. Each evening links only to the following local date. Missed days stay missing, even on weekends.');
            const more = detail(fields, 'Group trajectories and optional inference');
            const group = select(more, 'Stable group', [['-1', 'No grouping'], ...opts], String(keep?.group ?? -1));
            const agree = add(more, 'label'), ind = add(agree, 'input');
            ind.type = 'checkbox';
            agree.append('Participants are independent, ratings support numerical differences and participant estimates are approximately normal.');
            add(more, 'p', 'Enables exploratory 95% t intervals and two-sided tests of equal-person mean slopes and mean changes. Requires at least eight eligible people. Avoid for shared team or household effects. No multiple-testing correction.');
            const label = add(fields, 'label'), confirmed = add(label, 'input');
            confirmed.type = 'checkbox';
            label.append('I checked the participant key, time zone, windows and consistency of morning ratings.');
            fields.onchange = e => { if (e.target !== confirmed && e.target !== ind) {
                confirmed.checked = false;
                ind.checked = false;
            } };
            button(fields, 'Align diary days', () => {
                if (!confirmed.checked || !time.value || !windowField.value || !score.value)
                    throw Error('Choose the fields and confirm the study settings.');
                return show(m.id, { version: 1, lag: 1, person: r.person, time: +time.value, window: +windowField.value, score: +score.value, group: +group.value, zone: zone.value.trim(), independent: ind.checked });
            }, 'primary');
        }
        tableSelect.onchange = configure;
        configure();
    }
    async function show(mapping, plan, saved) {
        const m = ix.get(mapping, 'mapping'), source = ix.get(m.target), src = ix.src(source), r = ix.recipe(m);
        const out = panel(src.grid, r, plan), t = out.total;
        const signature = await digest(JSON.stringify(out, (_, v) => typeof v === 'number' ? Number(v.toPrecision(10)) : v));
        if (saved && JSON.parse(saved.text).signature !== signature)
            throw Error('Replay differs. Check the time-zone database and input revisions. Recompute separately.');
        if (!dialog.open)
            return;
        body.replaceChildren();
        const top = add(body, 'div', '', 'strip');
        button(top, 'Study settings', () => setup(saved));
        add(top, 'strong', source.title + ' · ' + plan.zone + ' · +1 calendar day');
        if (saved)
            add(body, 'p', stale(saved) ? 'Historical · original revisions verified. Recompute for current data.' : 'Replay verified · ' + saved.id);
        const band = add(body, 'div', '', 'band');
        for (const [v, name] of [[t.participants, 'Participants'], [t.days, 'Person-days'], [t.pairs, 'Evening + morning'], [t.complete, 'All three windows']]) {
            const item = add(band, 'div');
            add(item, 'b', String(v));
            item.append(String(name));
        }
        add(body, 'p', 'Each person contributes once to each overall mean. Associations do not establish cause. Days span first to last evening per person.');
        add(body, 'h3', 'Within-person estimates');
        table(body, 'Participant estimates', ['Equal-weight mean', 'People', 'Estimate', '95% CI', 't (df)', 'p'], [out.slope, out.change].map((s, i) => {
            const v = s.interval;
            return [i ? 'Morning change · points' : 'Recovery per hobby point', s.n, fmt(s.mean), v ? fmt(v.lower) + ' to ' + fmt(v.upper) : s.reason, v ? fmt(v.t) + ' (' + v.df + ')' : '—', v ? fmt(v.p) : '—'];
        }));
        add(body, 'p', out.people.reduce((n, u) => n + u.change.n, 0) + ' morning comparisons · ' + (t.participants - out.slope.n) + ' people excluded from the slope. ' + (plan.independent ? 'Exploratory intervals and tests, no multiplicity adjustment.' : 'Inference off. Confirm assumptions in study settings to enable.'));
        const method = detail(body, 'How to interpret these estimates');
        add(method, 'p', 'Slope · regress next-morning recovery on hobby rating separately for each person using at least three complete pairs and varying hobby ratings. Change · next morning minus the same person’s morning before the rated evening. Average available changes within each person first. Different people may qualify for each estimate.');
        add(method, 'p', 'Exploratory two-sided one-sample t tests against zero use participants as independent units. Intervals are unadjusted. Sparse diaries, trends, shared environments and selective missingness may distort these estimates. Work ratings are descriptive only.');
        add(body, 'h3', 'Between participants');
        table(body, 'Between-person summaries', ['Group', 'People', 'Hobby', 'Recovery', 'Work'], [t, ...(plan.group >= 0 ? out.groups : [])].map(g => ['group' in g ? String(g.group) : 'All', g.participants, report(g.hobby), report(g.recovery), report(g.work)]));
        add(body, 'p', 'Mean / sample SD · people contributing. Hobby and recovery use matched pairs. Work uses complete three-window sequences.');
        const gaps = detail(body, 'Missing windows · ' + (t.days - t.complete) + ' incomplete days');
        table(gaps, 'Window coverage', ['Window', 'Absent', 'Blank or missing', 'Invalid'], t.gaps.map(g => [g.window, g.absent, g.missing, g.invalid]));
        add(gaps, 'p', out.filtered.length + ' filtered records · ' + out.people.reduce((n, u) => n + u.outside.length, 0) + ' outside alignment. Absence includes non-work days. No imputation.');
        const nav = add(body, 'div', '', 'strip');
        const pick = select(nav, 'Trajectory', [...out.people.map((u, i) => ['p' + i, u.id]), ...(plan.group < 0 ? [] : out.groups.map((g, i) => ['g' + i, 'Group · ' + g.group]))]);
        const trajectory = add(body, 'div');
        function draw() {
            trajectory.replaceChildren();
            const i = +pick.value.slice(1), unit = pick.value.startsWith('p') ? out.people[i] : null;
            const us = unit ? [unit] : out.people.filter(u => u.group === out.groups[i].group);
            if (unit)
                add(trajectory, 'p', 'Within-person mean / SD · days   |   Hobby ' + report(unit.hobby) + '   ·   Recovery ' + report(unit.recovery) + '   ·   Work ' + report(unit.work) + '   ·   Slope ' + (unit.reason || fmt(unit.slope)));
            else
                add(trajectory, 'p', 'Daily available-case means · contributing people per window. Composition may change.');
            const records = us.flatMap(u => u.rows), days = [...new Set(records.map(x => x.day))].sort();
            const values = days.map(day => {
                const set = records.filter(x => x.day === day);
                const cells = ['evening', 'morning', 'work'].map(k => {
                    const entries = set.map(row => row[k]), vals = entries.flatMap(x => x?.score == null ? [] : [x.score]);
                    return { mean: vals.length ? avg(vals) : null, label: unit ? (entries[0] ? ' · #' + entries[0].record + ' ' + entries[0].clock + (vals.length ? '' : ' ' + entries[0].state) : ' absent') : ' · n=' + vals.length };
                });
                return { day, next: set[0].next, cells };
            });
            const box = add(trajectory, 'div', '', 'timeline');
            const rows = table(box, 'Calendar trajectory', ['Evening date', 'Hobby', 'Next date', 'Recovery', 'Work'], values.map(v => { const a = v.cells.map(c => fmt(c.mean) + c.label); return [v.day, a[0], v.next, a[1], a[2]]; }));
            const max = Math.max(0, ...values.flatMap(v => v.cells.map(c => Math.abs(c.mean ?? 0))));
            if (max && values.every(v => v.cells.every(c => (c.mean ?? 0) >= 0))) {
                rows.forEach((tr, j) => values[j].cells.forEach((c, k) => { if (c.mean !== null) {
                    const meter = add(tr.cells[[1, 3, 4][k]], 'meter');
                    meter.max = max;
                    meter.value = c.mean;
                    meter.setAttribute('aria-hidden', 'true');
                } }));
                add(trajectory, 'small', 'Bars range from 0 to ' + fmt(max) + ' in this view. # indicates source record. Compare like measures only.');
            }
        }
        pick.onchange = draw;
        draw();
        const info = detail(body, 'Participant estimates and provenance');
        table(info, 'Individual results', ['ID', 'Pairs', 'Slope', 'Changes', 'Mean change', 'Complete'], out.people.map(u => [u.id, u.hobby.n, u.reason || fmt(u.slope), u.change.n, fmt(u.change.mean), u.work.n]));
        const meta = { source: source.id, mapping, question: saved ? JSON.parse(saved.text).question : q.id, signature, plan, reviewed: true };
        add(info, 'pre', JSON.stringify({ ...meta, sha256: src.sha, dictionary: r }, null, 2));
        const actions = add(body, 'div', '', 'strip');
        if (!saved)
            button(actions, 'Save timeline', async () => {
                const next = append(book, 'panel', uuid(), source.title + ' · ' + plan.zone, JSON.stringify(meta), '', mapping);
                if (new Blob([JSON.stringify(next)]).size > 8388608 || next.events.length > 90000)
                    throw Error('Project limit reached. Export a backup.');
                if (await apply(next))
                    dialog.close();
                else
                    throw Error('Save failed. Check project recovery.');
            }, 'primary');
        button(actions, 'Export timeline JSON', () => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([JSON.stringify({ project: book.id, id: saved?.id, stale: saved ? stale(saved) : false, ...meta, dictionary: r, sha256: src.sha, out }, null, 2)], { type: 'application/json' }));
            a.download = 'timeline.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        });
        dialog.scrollTop = 0;
        top.querySelector('button')?.focus();
    }
}
