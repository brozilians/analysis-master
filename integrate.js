import { append, uuid, digest } from './domain.js';
import { fromBook, value } from './qual.js';
import { build, relevant, verdicts } from './joint.js';
import { analyze } from './analysis.js';
const el = (s) => document.getElementById(s);
function add(parent, k, t = '', cls = '') {
    const n = document.createElement(k);
    n.className = cls;
    n.textContent = t;
    parent.append(n);
    return n;
}
const msg = (s) => el(el('longitudinal').open ? 'longStatus' : 'mixStatus').textContent = s;
function button(p, label, fn, cls = '') {
    const b = add(p, 'button', label, cls);
    b.onclick = async () => { b.disabled = true; msg(''); try {
        await fn();
    }
    catch (e) {
        msg(String(e));
        el(el('longitudinal').open ? 'longStatus' : 'mixStatus').scrollIntoView();
    }
    finally {
        b.disabled = false;
    } };
}
function select(p, label, options, active = '') {
    const s = add(add(p, 'label', label), 'select');
    s.setAttribute('aria-label', label);
    for (const [v, t] of options)
        s.add(new Option(t, v, false, v === active));
    return s;
}
function detail(p, title) { const d = add(p, 'details'); add(d, 'summary', title); return d; }
function table(p, title, headers, data) {
    const box = add(p, 'div', '', 'scrollX');
    box.tabIndex = 0;
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', title);
    const t = add(box, 'table'), head = add(add(t, 'thead'), 'tr'), body = add(t, 'tbody');
    for (const h of headers)
        add(head, 'th', h).scope = 'col';
    return data.map(row => { const tr = add(body, 'tr'); for (const c of row)
        add(tr, 'td', String(c)); return tr; });
}
export function integrate(book, apply) {
    const dialog = el('mixed'), body = el('mixBody');
    const revision = book.events.findLast(e => relevant.includes(e.kind)).id;
    const history = book.events.filter(e => e.kind === 'integration' && !value(e).reviews).reverse();
    const stale = (e) => value(e).plan.revision !== revision;
    el('mixCount').textContent = history.length ? history.length + ' revisions · ' + history.filter(stale).length + ' need review' : 'Compare coded diaries with participant measures';
    el('mix').onclick = () => { if (dialog.parentElement === el('dock'))
        dialog.show();
    else
        dialog.showModal(); setup(); };
    el('mixExit').onclick = () => dialog.close();
    function setup(previous) {
        body.replaceChildren();
        msg('');
        const ix = fromBook(book), prior = previous ? value(previous).plan : null;
        if (history.length) {
            const line = add(body, 'div', '', 'strip');
            const saved = select(line, 'Saved displays', history.map(e => [e.id, (stale(e) ? 'Stale · ' : '') + e.title + ' · ' + e.id.slice(0, 6)]), previous?.id);
            const chosen = () => ix.get(saved.value);
            button(line, 'Inspect saved', () => display(value(chosen()).plan, chosen()));
            button(line, 'Recompute', () => setup(chosen()));
        }
        add(body, 'h3', prior ? 'Recompute with current revisions' : '1 · Link by participant');
        add(body, 'p', 'One row per participant. Repeated diaries require unique sessions. Map IDs in Data sources before linking.');
        const maps = ix.list('source').map(e => ix.heads.get('map-' + e.id));
        const options = (type) => maps.filter(m => ix.recipe(m).columns.some(c => c.type === type)).map(m => [m.id, ix.get(m.target).title + ' · ' + m.target.slice(0, 6)]);
        const focuses = [...ix.list('theme'), ...ix.active()].filter(e => !ix.status(e).length);
        if (maps.length < 2 || !focuses.length || !options('number').length || !options('text').length) {
            add(body, 'p', 'Import a diary with text and a separate numeric table. Assign a code in the coding workspace. Try leisure.csv and work.csv.', 'band');
            return;
        }
        const line = add(body, 'div', '', 'strip');
        const diary = select(line, 'Diary table', options('text'), prior?.diary), ratings = select(line, 'Measure table', options('number'), prior?.ratings);
        const focus = select(line, 'Evidence focus', focuses.map(e => [e.id, e.kind + ' · ' + e.title]), prior?.focus);
        const fields = add(body, 'div');
        function update() {
            fields.replaceChildren();
            const d = ix.recipe(ix.get(diary.value)), q = ix.recipe(ix.get(ratings.value));
            const cols = (r, type = '') => r.columns.flatMap((c, i) => !type || c.type === type ? [[String(i), c.label]] : []);
            if (diary.value === ratings.value) {
                add(fields, 'p', 'Select two different tables here. Use the survey view for a single table.');
                return;
            }
            const l = add(fields, 'div', '', 'strip');
            const text = select(l, 'Diary field', cols(d, 'text'), String(prior?.text)), measure = select(l, 'Measure', cols(q, 'number'), String(prior?.measure)), group = select(l, 'Compare groups', [['-1', 'No grouping'], ...cols(q)], String(prior?.group));
            const runs = add(fields, 'div');
            let run;
            function results() {
                runs.replaceChildren();
                const choices = ix.list('analysis').filter(e => { const a = JSON.parse(e.text); return e.target === ratings.value && a.spec.method === 'summary' && a.spec.columns[0] === +measure.value && ix.current(ix.get(a.question)); });
                run = select(runs, 'Saved descriptive result', [['', 'No result linked'], ...choices.map(e => [e.id, e.title + ' · ' + e.id.slice(0, 6)])], prior?.run);
                if (!choices.length)
                    add(runs, 'small', 'Optional · save descriptive statistics for this measure in Quantitative analysis.');
            }
            measure.onchange = results;
            results();
            add(fields, 'p', 'Review all eligible diary cells before treating uncoded text as zero. New or changed sources, mappings and coding require fresh review.');
            button(fields, 'Preview joint display', () => display({ version: 1, unit: 'participant', diary: diary.value, ratings: ratings.value, text: +text.value, measure: +measure.value, group: +group.value, focus: focus.value, run: run.value, revision }, undefined, previous), 'primary');
        }
        diary.onchange = ratings.onchange = update;
        update();
    }
    async function display(plan, saved, previous) {
        const ix = fromBook(saved ? { ...book, events: book.events.slice(0, book.events.indexOf(saved)) } : book);
        const a = build(ix, plan), t = a.total;
        const run = plan.run ? ix.get(plan.run) : null, record = run ? JSON.parse(run.text) : null;
        const result = run ? analyze(ix.src(ix.get(record.source)).grid, ix.recipe(ix.get(run.target)), record.spec) : null;
        if (result && await digest(JSON.stringify(result, (_, v) => typeof v === 'number' ? Number(v.toPrecision(10)) : v)) !== record.signature)
            throw Error('Result fingerprint mismatch. Save a fresh analysis.');
        if (!dialog.open)
            return;
        body.replaceChildren();
        const bar = add(body, 'div', '', 'strip');
        button(bar, 'Change selection', () => setup(previous));
        add(bar, 'h3', a.focus + ' × ' + a.measure + (a.group ? ' by ' + a.group : ''));
        if (saved && stale(saved))
            add(body, 'p', 'Historical · inputs changed. Recompute before using this display.', 'warn');
        add(body, 'p', t.present + ' / ' + t.observed + ' participants with evidence among usable diaries   ·   ' + t.excerpts + ' excerpts   ·   ' + t.covered + ' / ' + t.documents + ' diary records   ·   ' + t.paired + ' complete pairs of ' + t.participants, 'band');
        add(body, 'p', a.diary.name + ' [' + a.diary.key + (a.diary.session ? ' + ' + a.diary.session : '') + '] → ' + a.ratings.name + ' [' + a.ratings.key + '] · exact mapped IDs · ' + (a.diary.filtered.length + a.ratings.filtered.length) + ' filtered records');
        add(body, 'p', 'Diary only · ' + (a.onlyDiary.join(', ') || 'none') + '   /   Measure table only · ' + (a.onlyMeasure.join(', ') || 'none'));
        const help = detail(body, 'Counting rules and source revisions');
        add(help, 'p', 'Presence means at least one included assignment. Count each assignment once, including overlapping passages. A theme counts explicit links of any stance. Read contrary passages separately. Records count distinct eligible diary rows, not independent people. No text means unknown. Zero means reviewed text with no matching assignment. Means use one numeric value per participant with usable diary text, including zero. No imputation.');
        add(help, 'pre', JSON.stringify({ plan, diary: a.diary, ratings: a.ratings, distinctFilesWithEvidence: t.distinctFiles, statistic: record }, null, 2));
        if (a.transformed.length)
            add(body, 'pre', 'Confirm transformed ID matches before saving · ' + JSON.stringify(a.transformed), 'warn');
        if (result)
            add(body, 'p', 'Verified full sample · n = ' + result.metrics.n + ' · mean ' + Number(Number(result.metrics.mean).toPrecision(6)) + ' · ' + run.title + ' · ' + run.id.slice(0, 8));
        if (a.kind === 'theme') {
            const stances = a.rows.flatMap(r => r.evidence.map(e => e.stance));
            add(body, 'p', 'Theme links · ' + ['Support', 'Contrary', 'Uncertain'].map(x => x + ' ' + stances.filter(v => v === x).length).join('   /   ') + ' · presence includes all stances');
        }
        if (plan.group >= 0)
            table(body, 'Group summary', ['Group', 'Present / observed', 'Excerpts', 'Paired n', 'Paired mean'], a.groups.map(g => [String(g.group ?? 'Unassigned'), g.present + ' / ' + g.observed, g.excerpts, g.paired, g.mean === null ? '—' : Number(g.mean.toPrecision(6))]));
        add(body, 'h3', 'Participant evidence');
        const trs = table(body, 'Joint display', ['Participant', 'Group', a.measure, 'Presence', 'Records with evidence / usable', 'Excerpts'], a.rows.map(r => [r.id, String(r.group ?? '—'), r.measure ? String(r.measure.value ?? r.measure.state) : 'Unmatched', r.presence === null ? 'No text' : r.presence ? 'Yes' : 'No', r.denominator ? r.covered + ' / ' + r.denominator : '—', r.count ?? '—']));
        trs.forEach((tr, i) => {
            const r = a.rows[i];
            if (!r.evidence.length)
                return;
            const c = tr.lastElementChild;
            c.replaceChildren();
            const d = detail(c, r.count + ' · ' + (r.evidence.some(e => e.stance === 'Contrary') ? 'Contrary' : 'Inspect'));
            for (const e of r.evidence) {
                add(d, 'b', e.stance + ' · record ' + (e.anchor.row + 1));
                add(d, 'pre', e.anchor.quote);
            }
        });
        if (saved) {
            const v = value(saved);
            add(body, 'h3', v.stance);
            add(body, 'p', v.note);
            button(body, 'Export joint display', () => {
                const link = document.createElement('a');
                link.href = URL.createObjectURL(new Blob([JSON.stringify({ project: book.id, focusRevision: ix.get(plan.focus), question: ix.list('project')[0], review: saved, decision: v, display: a, analysis: record, result, stale: stale(saved) }, null, 2)], { type: 'application/json' }));
                link.download = 'joint-' + saved.id + '.json';
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 2000);
            }, 'primary');
            button(body, 'Recompute this revision', () => setup(saved));
        }
        else {
            add(body, 'h3', '2 · Interpret together');
            const stance = select(body, 'Relationship', [['', 'Choose after review'], ...(t.paired ? verdicts : ['Insufficient evidence']).map(s => [s, s])]);
            const note = add(add(body, 'label', 'Meta-inference and limitations'), 'textarea');
            note.maxLength = 3000;
            const label = add(body, 'label'), check = add(label, 'input');
            check.type = 'checkbox';
            label.append('I reviewed the keys, group assignment, unmatched cases, coding coverage and contrary evidence.');
            button(body, 'Save reviewed display', async () => {
                if (!check.checked || !stance.value || !note.value.trim())
                    throw Error('Review the evidence, select a relationship and explain your interpretation.');
                const next = append(book, 'integration', previous?.key || uuid(), a.focus + ' × ' + a.measure, JSON.stringify({ plan, stance: stance.value, note: note.value, reviewed: true }), '', plan.focus);
                if (new Blob([JSON.stringify(next)]).size > 8388608 || next.events.length > 90000)
                    throw Error('Project limit reached. Export a backup.');
                if (await apply(next)) {
                    dialog.close();
                    if (dialog.parentElement === el('dock'))
                        el('steps').querySelectorAll('button')[3].click();
                }
                else
                    throw Error('Save failed. Check project recovery.');
            }, 'primary');
        }
        dialog.scrollTop = 0;
        bar.querySelector('button')?.focus();
    }
}
export { add, button, select, table, detail, el, msg };
