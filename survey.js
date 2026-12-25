import { append, uuid, pack } from './domain.js';
import { fromBook, value } from './qual.js';
import { build, relevant, verdicts } from './joint.js';
function add(p, k, t = '') {
    const a = document.createElement(k);
    a.textContent = t;
    p.append(a);
    return a;
}
function select(p, title, items) {
    const s = add(add(p, 'label', title), 'select');
    s.setAttribute('aria-label', title);
    for (const [key, name] of items)
        s.add(new Option(name, key));
    return s;
}
const el = (k) => document.getElementById(k);
const labels = ['Consistent', 'Contrary', 'Unclear', 'Pending', 'Incomplete'];
const num = (x) => x === null ? '—' : String(Number(x.toPrecision(4)));
let cleanup = new AbortController();
let remembered;
export function survey(book, save, slot) {
    cleanup.abort();
    cleanup = new AbortController();
    const ix = fromBook(book), root = el('survey'), q = ix.heads.get(book.question);
    const revision = book.events.findLast(e => relevant.includes(e.kind)).id;
    const maps = ix.list('source').map(s => ix.heads.get('map-' + s.id)).filter(m => {
        const r = ix.recipe(m);
        return (ix.list('source').length === 1 || value(ix.get(m.target)).intake || r.columns.some(c => c.type === 'text' && /comment|account|response|prompt|explain|text|diary/i.test(c.label))) && r.columns.some(c => c.type === 'number') && r.columns.some((c, i) => c.type === 'text' && ![r.person, r.session].includes(i));
    });
    if (!maps.length)
        return false;
    const history = ix.list('integration').filter(e => { const d = value(e); return d.reviews && d.plan.revision === revision; });
    add(root, 'h3', q.text || 'Do scores and responses agree?');
    const controls = add(root, 'article');
    controls.className = 'pairFields';
    const file = select(controls, 'Survey', maps.map(m => [m.id, m.title]));
    const measure = select(controls, 'Question / rating', []), prompt = select(controls, 'Open response', []), group = select(controls, 'Compare by', []);
    const area = add(root, 'div');
    if (slot === 'sample-1' || slot === 'example-survey')
        add(root, 'p', 'Fictional practice labels · 1 low, 7 high. Select a count to review the original words.');
    let dirty = false;
    function setFields(p) {
        if (p)
            file.value = p.diary;
        const r = ix.recipe(ix.get(file.value));
        for (const s of [measure, prompt, group])
            s.replaceChildren();
        group.add(new Option('Whole study', '-1'));
        r.columns.forEach((c, i) => {
            if ([r.person, r.session].includes(i))
                return;
            if (c.type === 'number')
                measure.add(new Option(c.label, String(i)));
            if (c.type === 'text') {
                prompt.add(new Option(c.label, String(i)));
                group.add(new Option(c.label, String(i)));
            }
        });
        if (p) {
            measure.value = String(p.measure);
            prompt.value = String(p.text);
            group.value = String(p.group);
        }
        else {
            const by = r.columns.findIndex(c => c.type === 'text' && /^(group|shift|team|activity|arm)$/i.test(c.label));
            if (by >= 0)
                group.value = String(by);
            const first = Array.from(prompt.options).find(x => x.value !== group.value);
            if (first)
                prompt.value = first.value;
        }
    }
    function paint() {
        const plan = { version: 1, unit: 'participant', diary: file.value, ratings: file.value, text: +prompt.value, measure: +measure.value, group: +group.value, focus: q.id, run: '', revision };
        remembered = { slot, plan };
        dirty = false;
        area.replaceChildren();
        try {
            if (!measure.value || !prompt.value || group.value === prompt.value)
                throw Error('Choose a numeric rating, a response and a different grouping field.');
            const j = build(ix, plan), grid = ix.src(ix.get(j.diary.id)).grid;
            const existing = history.findLast(e => { const p = value(e).plan; return p.diary === plan.diary && p.measure === plan.measure && p.text === plan.text && p.group === plan.group; });
            const d = existing && value(existing);
            const reviews = new Map(d?.reviews?.map(x => [x.record, x.label]));
            const status = (r) => !r.denominator || r.measure?.state !== 'valid' ? 'Incomplete' : reviews.get(r.measureRecord) || 'Pending';
            if (ix.list('integration').some(e => { const d = value(e); return d.reviews && d.plan.revision !== revision && d.plan.measure === plan.measure && d.plan.text === plan.text; }))
                add(area, 'p', 'Earlier evidence has changed. Check previous decisions in the audit trail before reviewing again.').className = 'warn';
            const band = add(area, 'div');
            band.className = 'surveyBand';
            const gridBox = add(area, 'article');
            const head = add(gridBox, 'div');
            head.className = 'row';
            add(head, 'h2', 'How do answers compare?');
            const scope = select(head, 'Show cases', ['All', ...labels].map(x => [x, x]));
            const groupList = add(gridBox, 'div'), cases = add(area, 'div');
            let current = -1, page = 0;
            const note = add(area, 'article');
            add(note, 'h2', 'Record your interpretation');
            const verdict = select(note, 'Overall evidence', verdicts.map(x => [x, x]));
            verdict.value = d?.stance || 'Insufficient evidence';
            const rationale = add(add(note, 'label', 'Interpretation and limits'), 'textarea');
            rationale.value = d?.note || '';
            rationale.maxLength = 3000;
            note.oninput = () => dirty = true;
            add(note, 'p', 'Save before switching projects or coding. A change to source data, study design or coding makes earlier comparisons historical. Backups containing survey reviews require 0.13.1 or later.');
            const submit = add(note, 'button', 'Save reviewed comparison');
            submit.className = 'primary';
            const feedback = add(note, 'p', d ? 'Saved review · ' + existing.id.slice(0, 8) : 'No review saved. Unrated pairs stay pending.');
            feedback.setAttribute('role', 'status');
            submit.onclick = async () => {
                try {
                    if (!rationale.value.trim() || !reviews.size)
                        throw Error('Review at least one complete response and describe the limits.');
                    if (!confirm('Save these human decisions and interpretation for this question pair? Pending responses remain unreviewed.'))
                        return;
                    submit.disabled = true;
                    const data = { plan, reviewed: true, stance: verdict.value, note: rationale.value, reviews: Array.from(reviews, ([record, label]) => ({ record, label })) };
                    const next = append(book, 'integration', existing?.key || uuid(), (j.measure + ' × ' + j.text).slice(0, 200), JSON.stringify(data), '', q.id);
                    if (new Blob([await pack(next)]).size > 8388608 || !await save(next))
                        throw Error('Could not save. Check project size and recovery.');
                }
                catch (e) {
                    feedback.textContent = String(e);
                }
                finally {
                    submit.disabled = false;
                }
            };
            function draw() {
                band.replaceChildren();
                groupList.replaceChildren();
                cases.replaceChildren();
                const totals = labels.map(x => j.rows.filter(r => status(r) === x).length);
                add(band, 'b', j.total.paired + ' / ' + j.total.participants + ' complete pairs');
                add(band, 'span', reviews.size + ' human reviews');
                add(band, 'span', totals[1] + ' contrary');
                add(band, 'span', totals[4] + ' incomplete');
                const table = add(groupList, 'table');
                add(table, 'caption', 'Click a group or count to inspect the linked responses. Means use complete pairs only.');
                const tr = add(add(table, 'thead'), 'tr');
                for (const k of [j.group || 'Scope', 'Paired', 'Mean', ...labels])
                    add(tr, 'th', k);
                const body = add(table, 'tbody');
                for (const [i, g] of [...j.groups, { group: 'All people', ...j.total }].entries()) {
                    const idx = i === j.groups.length ? -1 : i;
                    const rows = j.rows.filter(r => idx < 0 || r.group === g.group);
                    const line = add(body, 'tr');
                    function drill(name, filter, k) {
                        const btn = add(add(line, 'td'), 'button', name);
                        btn.setAttribute('aria-label', String(g.group ?? 'Missing group') + ' · ' + filter + ' · ' + name);
                        if (k >= 0)
                            btn.className = 'review' + k;
                        btn.onclick = () => { current = idx; scope.value = filter; page = 0; draw(); cases.scrollIntoView({ block: 'nearest' }); };
                    }
                    drill(String(g.group ?? 'Missing group'), 'All', -1);
                    add(line, 'td', g.paired + ' / ' + g.participants);
                    add(line, 'td', num(g.mean));
                    labels.forEach((x, k) => drill(String(rows.filter(r => status(r) === x).length), x, k));
                }
                const filtered = j.rows.filter(r => (current < 0 || r.group === j.groups[current].group) && (scope.value === 'All' || scope.value === status(r)));
                const top = add(cases, 'div');
                top.className = 'row';
                add(top, 'h2', (current < 0 ? 'All groups' : String(j.groups[current].group ?? 'Missing group')) + ' · ' + scope.value + ' · ' + filtered.length + ' people');
                add(top, 'button', 'Reset filters').onclick = () => { current = -1; page = 0; scope.value = 'All'; draw(); };
                if (page >= filtered.length)
                    page = 0;
                for (const row of filtered.slice(page, page + 10)) {
                    const n = row.measureRecord, raw = grid.rows[n - 1][plan.text], state = status(row);
                    const line = add(cases, 'article');
                    line.className = 'response13';
                    const left = add(line, 'div');
                    add(left, 'b', row.id + ' · ' + String(row.group ?? '—'));
                    add(left, 'div', j.measure + ' · ' + (row.measure?.state === 'valid' ? row.measure.value : row.measure?.state));
                    add(left, 'small', j.diary.name + ' / row ' + n);
                    const mid = add(line, 'div');
                    add(mid, 'b', j.text);
                    add(mid, 'p', row.denominator ? String(raw) : 'Missing response');
                    if (row.denominator)
                        add(mid, 'button', 'Code response').onclick = () => {
                            if (dirty && !confirm('Saving new coding can discard unsaved comparison edits. Continue?'))
                                return;
                            el('coding').dataset.cell = JSON.stringify({ source: j.diary.id, map: plan.diary, row: n - 1, col: plan.text });
                            el('coding').click();
                        };
                    if (state === 'Incomplete')
                        add(line, 'b', 'Incomplete · excluded');
                    else {
                        const rate = select(line, 'Review ' + row.id, labels.slice(0, 4).map(x => [x, x]));
                        rate.value = state;
                        rate.className = 'review' + labels.indexOf(state);
                        rate.onchange = () => { if (rate.value === 'Pending')
                            reviews.delete(n);
                        else
                            reviews.set(n, rate.value); dirty = true; feedback.textContent = 'Unsaved decisions · save the comparison below.'; draw(); };
                    }
                }
                if (page)
                    add(cases, 'button', 'Previous 10').onclick = () => { page -= 10; draw(); };
                if (page + 10 < filtered.length)
                    add(cases, 'button', 'Next 10').onclick = () => { page += 10; draw(); };
            }
            groupList.className = 'scroll';
            groupList.tabIndex = 0;
            scope.onchange = () => { page = 0; draw(); };
            draw();
        }
        catch (e) {
            add(area, 'article', String(e) + ' Check the dictionary in Load data. Use one row per person.');
        }
    }
    function open(p) { setFields(p); paint(); }
    function proceed() {
        if (!dirty || confirm('Discard unsaved comparison edits?'))
            return true;
        setFields(remembered.plan);
        return false;
    }
    file.onchange = () => { if (proceed())
        open(); };
    measure.onchange = () => {
        if (!proceed())
            return;
        const key = measure.selectedOptions[0].text.split(/[ _]/)[0].toLowerCase();
        const match = Array.from(prompt.options).find(x => x.text.toLowerCase().startsWith(key) && x.value !== group.value);
        if (match)
            prompt.value = match.value;
        paint();
    };
    prompt.onchange = group.onchange = () => { if (proceed())
        paint(); };
    root.addEventListener('review', e => { const item = history.find(x => x.id === e.detail); if (item && proceed())
        open(value(item).plan); }, { signal: cleanup.signal });
    open(remembered?.slot === slot && remembered.plan.revision === revision ? remembered.plan : history.length ? value(history[0]).plan : undefined);
    return true;
}
