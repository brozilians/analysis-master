import { catalogue } from './report.js';
import { build } from './joint.js';
import { value } from './qual.js';
const el = (id) => document.getElementById(id);
const field = (id) => el(id);
function add(p, k, t = '') {
    const a = document.createElement(k);
    a.textContent = t;
    p.append(a);
    return a;
}
const keys = ['Hypotheses', 'Participant key', 'Session key', 'Variables and scales', 'Open prompts', 'Intended analysis'];
const ids = ['title', 'body', 'design', ...keys.map((_, i) => 'p' + i)];
const names = ['title', 'question', 'method', ...keys];
function decode(s) {
    const lines = s.split('\n');
    return lines.length === 7 && keys.every((k, i) => lines[i + 1].startsWith(k + ' · ')) ? [lines[0], ...keys.map((k, i) => lines[i + 1].slice(k.length + 3))] : [s];
}
export function planText() {
    const vals = ids.slice(3).map(id => field(id).value);
    return field('design').value + (vals.some(Boolean) ? keys.map((k, i) => '\n' + k + ' · ' + vals[i]).join('') : '');
}
export function preparePlan(note, s) {
    el('protocol').hidden = note;
    const a = decode(s);
    field('design').value = a[0];
    el('fields').replaceChildren();
    keys.forEach((k, i) => { const x = add(add(el('fields'), 'label', k), 'input'); x.id = 'p' + i; x.value = a[i + 1] || ''; });
    const file = field('planFile'), ok = field('approved');
    file.value = '';
    ok.required = ok.checked = false;
    el('confirmPlan').hidden = true;
    file.onchange = async () => {
        const f = file.files?.[0];
        if (!f)
            return;
        try {
            if (f.size > 65536)
                throw Error();
            const d = JSON.parse(await f.text());
            if (file.files?.[0] !== f)
                return;
            if (!d || d.version !== 1 || Object.keys(d).length !== 10 || names.some(k => typeof d[k] !== 'string' || (k !== 'question' && /[\r\n]/.test(d[k]))) || !d.title.trim() || !d.question.trim() || !['Mixed', 'Qualitative', 'Quantitative'].includes(d.method) || d['Participant key'].trim() && d['Participant key'].trim() === d['Session key'].trim())
                throw Error();
            ids.forEach((id, i) => field(id).value = d[names[i]]);
            ok.required = true;
            ok.checked = false;
            el('confirmPlan').hidden = false;
            el('failure').textContent = 'Review imported fields above before saving.';
        }
        catch {
            el('failure').textContent = 'Invalid setup. Use a version 1 JSON template up to 64 KiB with distinct keys, question and method. Fields unchanged.';
            file.value = '';
        }
    };
}
let slot = '', step = 1;
export function journey(b, id) {
    if (slot !== id) {
        step = 1;
        slot = id;
    }
    const { ix, question: q, entries } = catalogue(b), codes = ix.active(), a = decode(q.method), pure = a[0] === 'Quantitative';
    el('method').replaceChildren();
    add(el('method'), 'strong', a[0] || 'Undecided');
    keys.forEach((k, i) => { if (a[i + 1]) {
        const p = add(el('method'), 'span');
        add(p, 'b', k);
        add(p, 'span', a[i + 1]);
    } });
    el('template').onclick = () => {
        const data = Object.fromEntries(names.map((k, i) => [k, [q.title, q.text || 'Enter question', ...a][i] || '']));
        if (!['Mixed', 'Qualitative', 'Quantitative'].includes(data.method))
            data.method = 'Mixed';
        const x = document.createElement('a');
        x.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, ...data }, null, 2)]));
        x.download = 'study-setup.json';
        x.click();
        setTimeout(() => URL.revokeObjectURL(x.href), 5000);
    };
    const names5 = ['Study setup', 'Load data', 'Codebook', 'Analyse', 'Evaluate'];
    const status = [q.text ? 'Question saved' : 'Add question', ix.list('source').length + ix.list('note').length + ' sources', pure ? 'Optional' : codes.length + ' active codes', entries.length + ' saved results', entries.filter(x => x.reason).length + ' flagged'];
    const tips = ['Check the question and design. Edit project to import a setup.', 'Confirm keys and missing values for each source.', 'Define what counts before coding passages.', 'Select a workspace to inspect or create evidence.', 'Check discrepancies, assumptions and source links before export.'];
    function go(n, focus = true) {
        step = n;
        el('steps').replaceChildren();
        names5.forEach((name, i) => {
            const btn = add(el('steps'), 'button', (i + 1) + '   ' + name);
            add(btn, 'small', status[i]);
            btn.onclick = () => go(i + 1);
            if (i + 1 === n)
                btn.setAttribute('aria-current', 'step');
            el('s' + (i + 1)).hidden = i + 1 !== n;
        });
        el('now').textContent = n + ' / 5   ·   ' + names5[n - 1];
        el('tip').textContent = tips[n - 1];
        el('prev').hidden = n === 1;
        el('prev').onclick = () => go(n === 4 && pure ? 2 : n - 1);
        const next = n === 2 && pure ? 4 : n + 1;
        el('next').hidden = n === 5;
        el('reports').hidden = n !== 5;
        el('next').textContent = (names5[next - 1] || '') + ' →';
        el('next').onclick = () => go(next);
        if (focus) {
            el('now').focus();
            window.scrollTo(0, 0);
        }
    }
    go(step, false);
    el('skipCode').textContent = pure ? 'Quantitative study · no codes required. Continue to Analyse.' : 'Browse the current definitions. Edits retain previous revisions.';
    function cards() {
        const root = el('cards');
        root.replaceChildren();
        for (const e of codes) {
            const c = value(e), group = ix.heads.get(c.parent || c.framework || '')?.title || 'Independent code';
            if (![e.title, c.definition, group].join(' ').toLowerCase().includes(field('lookup').value.toLowerCase()))
                continue;
            const box = add(root, 'article');
            box.className = c.color;
            add(box, 'h2', group + ' · v' + b.events.filter(x => x.key === e.key).length);
            add(box, 'h3', e.title);
            add(box, 'p', c.definition);
            for (const [k, v] of [['Include', c.include], ['Exclude', c.exclude], ['Example', c.example], ['Reference', c.provenance?.reference]])
                if (v) {
                    add(box, 'b', k);
                    add(box, 'p', v);
                }
            add(box, 'button', 'Edit ' + e.title).dataset.edit = e.id;
        }
        if (!root.children.length)
            add(root, 'p', codes.length ? 'No matching codes.' : 'Add your first definition or import a version 2 codebook.');
    }
    field('lookup').value = '';
    field('lookup').oninput = cards;
    cards();
    const checks = el('checks');
    checks.replaceChildren();
    if (!entries.length)
        add(checks, 'p', 'No findings yet. Save a theme, statistical result or joint display in Analyse.');
    for (const { e, reason } of entries) {
        const box = add(checks, 'article');
        add(box, 'b', e.title);
        add(box, 'p', reason || { theme: 'Check exact excerpts and negative cases', analysis: 'Check eligibility, design and assumptions', panel: 'Check alignment and missing periods', integration: value(e).stance + ' · ' + value(e).note }[e.kind]);
        const target = { theme: 'coding', analysis: 'quant', panel: 'long', integration: 'mix' }[e.kind];
        add(box, 'button', 'Review ' + e.kind + ' workspace').onclick = () => el(target).click();
    }
    const root = el('matrix');
    root.replaceChildren();
    const options = entries.filter(x => x.e.kind === 'integration' && !x.reason);
    const primary = pure ? 'quant' : a[0] === 'Qualitative' ? 'coding' : 'mix';
    for (const k of ['coding', 'quant', 'mix'])
        el(k).classList.toggle('primary', k === primary);
    if (!options.length)
        return;
    add(root, 'h2', 'How do measures and comments compare?');
    const pick = add(add(root, 'label', 'Saved comparison'), 'select'), pane = add(root, 'div');
    for (const { e } of options.reverse())
        add(pick, 'option', e.title + ' · ' + e.id.slice(0, 6)).value = e.id;
    function display() {
        pane.replaceChildren();
        const d = value(ix.get(pick.value)), j = build(ix, d.plan);
        const group = add(add(pane, 'label', 'Filter group'), 'select');
        add(group, 'option', 'All groups');
        j.groups.forEach(g => add(group, 'option', String(g.group ?? 'Missing')));
        const rows = add(pane, 'div');
        function draw() {
            rows.replaceChildren();
            for (const r of j.rows) {
                if (group.selectedIndex && r.group !== j.groups[group.selectedIndex - 1].group)
                    continue;
                const line = add(rows, 'article');
                line.className = 'caseLine';
                add(line, 'b', r.id + ' · ' + (r.group ?? '—'));
                add(line, 'strong', j.measure + ' · ' + (r.measure?.state === 'valid' ? r.measure.value : r.measure?.state || 'unmatched'));
                const col = add(line, 'div');
                add(col, 'b', j.focus + ' · ' + (r.count ?? 'No text'));
                for (const x of r.evidence)
                    add(col, 'div', x.anchor.quote + '  ·  ' + x.stance + ' / row ' + (x.anchor.row + 1));
            }
        }
        group.onchange = draw;
        draw();
        add(pane, 'p', 'Overall · ' + d.stance + ' — ' + d.note);
    }
    pick.onchange = display;
    display();
}
