import { people } from './people.js';
import { append, uuid } from './domain.js';
import { intake } from './intake.js';
import { parseFile } from './files.js';
import { materialize } from './table.js';
import { catalogue, compile } from './report.js';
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
const keys = ['Hypotheses', 'Participant key', 'Session key', 'Variables and scales', 'Open prompts', 'Intended analysis', 'Study structure', 'Waves in order', 'Group field', 'Entry key', 'Time field', 'Observation unit'];
const ids = ['title', 'body', 'design', ...keys.map((_, i) => 'p' + i)];
const names = ['title', 'question', 'method', ...keys];
function decode(s) {
    const lines = s.split('\n');
    return [7, 13].includes(lines.length) && keys.slice(0, lines.length - 1).every((k, i) => lines[i + 1].startsWith(k + ' · ')) ? [lines[0], ...keys.slice(0, lines.length - 1).map((k, i) => lines[i + 1].slice(k.length + 3))] : [s];
}
export function planText() {
    const vals = ids.slice(3).map(id => id === 'p7' && field('p6').value !== 'Repeated waves' ? '' : field(id).value);
    return field('design').value + (vals.some(Boolean) ? keys.map((k, i) => '\n' + k + ' · ' + vals[i]).join('') : '');
}
export function preparePlan(note, s) {
    el('protocol').hidden = note;
    const a = decode(s);
    field('design').value = a[0];
    el('fields').replaceChildren();
    const extra = add(el('fields'), 'details');
    add(extra, 'summary', 'Optional identifiers, questions and analysis plan');
    for (const i of [6, 7, 1, 2, 9, 10, 11, 8, 3, 4, 0, 5]) {
        const l = add(i === 6 || i === 7 ? el('fields') : extra, 'label', i === 2 ? 'Wave or session column' : i === 7 ? 'Waves in order (comma separated)' : keys[i]);
        const x = i === 6 ? add(l, 'select') : add(l, 'input');
        if (i === 6)
            for (const name of ['Single time point', 'Repeated waves'])
                add(x, 'option', name);
        x.id = 'p' + i;
        x.setAttribute('aria-label', keys[i]);
        x.value = a[i + 1] || (i === 6 ? 'Single time point' : '');
        if (i === 7)
            x.placeholder = 'Baseline, Week 2, Follow-up';
    }
    const guide = add(el('fields'), 'small', 'For a recurring diary, use the same episode_id across waves, even after midnight. Add entry_id for multiple responses in one wave.');
    guide.style.gridColumn = '1/-1';
    el('fields').append(extra);
    const sync = () => { guide.hidden = field('p7').parentElement.hidden = field('p6').value !== 'Repeated waves'; };
    field('p6').onchange = sync;
    sync();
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
            if (/\.(csv|xlsx)$/i.test(f.name)) {
                const g = (await parseFile(f, 'utf-8', ',')).grid;
                const seen = new Set(), open = [], scales = [];
                for (const row of g.rows) {
                    const get = (k) => String(row[g.headers.indexOf(k)] ?? '').trim();
                    const id = get('variable_id'), type = get('response_type'), word = get('question_wording'), lo = get('min'), hi = get('max');
                    if (!id || seen.has(id) || !word || !['text', 'category', 'numeric', 'rating'].includes(type) || /[\r\n]/.test(row.join('')) || ((lo || hi) && (!lo || !hi || !Number.isFinite(+lo) || !Number.isFinite(+hi) || +lo > +hi)))
                        throw Error();
                    seen.add(id);
                    (type === 'text' ? open : scales).push(id + ' · ' + word + ' (' + type + (lo ? ' ' + lo + '–' + hi : '') + ')');
                }
                if (file.files?.[0] !== f)
                    return;
                field('p3').value = scales.join(' | ');
                field('p4').value = open.join(' | ');
                extra.open = true;
                sync();
                ok.required = true;
                ok.checked = false;
                el('confirmPlan').hidden = false;
                el('failure').textContent = 'Review replacement prompts and scales. Only ID, wording, type and bounds are imported. Enter the study title and question separately.';
                return;
            }
            const d = JSON.parse(await f.text());
            if (d.version === 1 && Object.keys(d).length === 10 && names.slice(0, 9).every(k => typeof d[k] === "string"))
                for (const k of keys.slice(6))
                    d[k] = k === keys[6] ? 'Single time point' : '';
            if (file.files?.[0] !== f)
                return;
            if (!d || ![1, 2].includes(d.version) || Object.keys(d).length !== 16 || !['Repeated waves', 'Single time point'].includes(d[keys[6]]) || names.some(k => typeof d[k] !== 'string' || (k !== 'question' && /[\r\n]/.test(d[k]))) || !d.title.trim() || !d.question.trim() || !['Mixed', 'Qualitative', 'Quantitative'].includes(d.method) || d['Participant key'].trim() && d['Participant key'].trim() === d['Session key'].trim())
                throw Error();
            ids.forEach((id, i) => field(id).value = d[names[i]]);
            sync();
            extra.open = true;
            ok.required = true;
            ok.checked = false;
            el('confirmPlan').hidden = false;
            el('failure').textContent = 'Review imported fields above before saving.';
        }
        catch {
            el('failure').textContent = 'Invalid setup. Use a setup JSON or questionnaire template up to 64 KiB with distinct keys, question and method. Fields unchanged.';
            file.value = '';
        }
    };
}
let slot = '', step = 1;
import { survey } from './survey.js';
export function journey(b, id, apply) {
    if (slot !== id) {
        step = 1;
        slot = id;
    }
    const { ix, question: q, entries } = catalogue(b), codes = ix.active(), a = decode(q.method), pure = a[0].trim().toLowerCase() === 'quantitative';
    intake(el('intake'), b, apply, a);
    el('questions').onclick = () => { const x = document.createElement('a'); x.href = URL.createObjectURL(new Blob(['variable_id,question_wording,response_type,min,max\nenergy,How rested are you?,numeric,0,7\nactivity,Which activity?,category,,\ncomment,What helped?,text,,'])); x.download = 'questions.csv'; x.click(); setTimeout(() => URL.revokeObjectURL(x.href), 1000); };
    el('method').replaceChildren();
    add(el('method'), 'strong', a[0] || 'Undecided');
    keys.forEach((k, i) => { if (a[i + 1]) {
        const p = add(el('method'), 'span');
        add(p, 'b', k);
        add(p, 'span', a[i + 1]);
    } });
    el('template').onclick = () => {
        const data = Object.fromEntries(names.map((k, i) => [k, [q.title, q.text || 'Enter question', ...a][i] || '']));
        data[keys[6]] ||= "Single time point";
        if (!['Mixed', 'Qualitative', 'Quantitative'].includes(data.method))
            data.method = 'Mixed';
        const x = document.createElement('a');
        x.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 2, ...data }, null, 2)]));
        x.download = 'study-setup.json';
        x.click();
        setTimeout(() => URL.revokeObjectURL(x.href), 5000);
    };
    el('survey').replaceChildren();
    const primary = pure ? 'quant' : a[0].trim().toLowerCase() === 'qualitative' ? 'coding' : 'mix';
    el('people').hidden = pure;
    people(el('people'), b, apply, a[7] === 'Repeated waves', (a[8] || '').split(',').map(x => x.trim()).filter(Boolean), primary === 'coding');
    const options = entries.filter(x => x.e.kind === 'integration' && !x.reason);
    const combined = primary === 'mix' && survey(b, apply, id);
    const handlers = new Map();
    const dock = el('dock');
    el('crumb').textContent = (a[0] || 'Study') + ' · ' + id.slice(0, 8);
    el('raters').textContent = 'Compare manual coders · Cohen’s κ';
    el('s5').classList.toggle('numericOnly', pure);
    el('s4').classList.toggle('numericOnly', pure);
    el('s2').querySelector(':scope > p').textContent = 'Advanced import · for other encodings, JSON or independent tables, choose Import data. ' + (primary === 'mix' ? 'Use one survey with ID, numeric and text columns, or two tables matched on participant ID. Map ID and field types before importing.' : pure ? 'Check numeric types and missing values.' : 'Map open responses as text and preserve participant IDs.');
    el('s4').querySelector('.paths').setAttribute('aria-label', 'Other workspaces');
    const tools = ['coding', 'quant', 'mix', 'long'];
    const labels = ['Coding workspace', 'Statistics', 'Link two tables', 'Diary timelines'];
    tools.forEach((k, i) => { el(k).textContent = labels[i]; });
    function undock() {
        for (const d of dock.querySelectorAll('dialog')) {
            if (d.id === 'lab')
                el('labExit').click();
            else
                d.close();
            document.body.append(d);
        }
    }
    for (const k of ['coding', 'quant', 'mix']) {
        const btn = el(k), fn = btn.onclick;
        btn.onclick = function (e) { undock(); return fn.call(this, e); };
        btn.classList.toggle('primary', k === primary && !combined);
        handlers.set(k, () => fn.call(btn, new PointerEvent('click')));
        btn.parentElement.style.order = k === primary ? '-1' : '0';
    }
    function embed() {
        if (primary === 'mix' && (combined || options.length))
            return;
        const btn = el(primary), d = el(primary === 'quant' ? 'lab' : primary === 'coding' ? 'studio' : 'mixed');
        dock.append(d);
        handlers.get(primary)();
    }
    const names5 = ['Study setup', 'Load data', 'Codebook', 'Analyse', 'Evaluate'];
    const findings = entries.filter(x => x.reason !== 'No linked evidence');
    const status = [q.text ? 'Question saved' : 'Add question', ix.list('source').length + ix.list('note').length + ' sources', pure ? 'Optional' : codes.length + ' active codes', findings.length + ' saved results', findings.filter(x => x.reason).length + ' flagged'];
    const tips = ['Check the question and design. Use Edit study to review or import the protocol.', 'Choose files, check the preview and save your entries.', 'Define what counts before coding passages.', primary === 'mix' ? 'Match each measure to the same person’s words.' : primary === 'quant' ? 'Check the sample and exclusions before interpreting a result.' : 'Select text, assign a code and review the exact passage.', 'Check discrepancies, assumptions and source links before export.'];
    function go(n, focus = true) {
        if (focus && step === 2 && n !== 2 && el('people').dataset.pending === 'yes') {
            alert('Save your reviewed sources or remove the draft cards before continuing.');
            return;
        }
        if (focus || n !== 4)
            undock();
        if (n === 5)
            void refreshSummary();
        if (n === 4 && !document.querySelector('dialog:modal') && !dock.querySelector('dialog[open]'))
            embed();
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
        el('next').classList.toggle('primary', n !== 2 || ix.list('source').length > 0);
        el('next').hidden = n === 5;
        el('reports').hidden = n !== 5;
        el('next').textContent = (names5[next - 1] || '') + ' →';
        el('next').onclick = () => go(next);
        if (focus) {
            el('now').focus();
            window.scrollTo(0, 0);
        }
    }
    el('skipCode').textContent = pure ? 'Quantitative study · no codes required. Continue to Analyse.' : 'Browse the current definitions. Edits retain previous revisions.';
    const top = el('book15'), exchangeButton = el('exchange13');
    top.replaceChildren();
    top.className = 'pairs15';
    const shelf = add(top, 'article'), guide = add(top, 'article');
    add(shelf, 'h2', 'Codebook');
    add(shelf, 'p', codes.length ? 'Project book · ' + codes.length + ' active codes. Coding and exports use this version.' : 'Start blank, import a book or explore a fictional example.');
    const view = add(shelf, 'button', codes.length ? 'View project book' : 'Start blank');
    view.onclick = () => { if (codes.length)
        field('lookup').focus();
    else
        el('manage').click(); };
    view.className = 'primary';
    shelf.append(exchangeButton);
    el('exchange13').textContent = 'Import or export codebook';
    if (!codes.length) {
        const example = add(shelf, 'details');
        add(example, 'summary', 'Fictional starter · After practice');
        add(example, 'p', 'Adds four editable definitions across two themes. No evidence or assignments will be created.');
        const use = add(example, 'button', 'Use fictional starter'), message = add(example, 'p');
        use.onclick = async () => {
            use.disabled = true;
            try {
                let next = b;
                const reason = 'Fictional starter · After practice';
                for (const [title, color, pairs] of [
                    ['Practice experience', 'Teal', [['Mastery', 'A skill feels more manageable.', 'Specific progress', 'Winning alone', 'My serve is more consistent.'], ['Challenge', 'Effort or difficulty during practice.', 'A demanding task', 'Time alone', 'I struggled to keep pace.']]],
                    ['Recovery experience', 'Plum', [['Rest', 'A sense of feeling restored.', 'Explicit energy or calm', 'Sleep duration alone', 'I woke feeling rested.'], ['Fatigue', 'Lingering tiredness.', 'An explicit description of tiredness', 'A low score alone', 'My legs felt heavy all morning.']]]
                ]) {
                    const framework = uuid();
                    if (ix.list('theme').some(e => e.title.toLowerCase() === title.toLowerCase()))
                        throw Error('A matching theme exists. Import a reviewed template instead.');
                    next = append(next, 'theme', framework, title, JSON.stringify({ description: reason, reason, links: [] }));
                    for (const [name, definition, include, exclude, example] of pairs)
                        next = append(next, 'code', uuid(), name, JSON.stringify({ definition, include, exclude, example, framework, color, parent: '', successors: [], origin: null, reason, provenance: { author: 'Fictional example', version: '1', reference: 'Illustrative only' } }));
                }
                if (!await apply(next))
                    throw Error('Unable to save the starter.');
            }
            catch (e) {
                message.textContent = String(e);
                use.disabled = false;
            }
        };
    }
    add(guide, 'h2', 'Method guidance');
    const methods = ['Choose a reading lens', 'Thematic analysis', 'Grounded theory', 'IPA', 'Content analysis', 'Narrative analysis', 'Framework analysis', 'Discourse analysis'];
    const advice = ['Optional prompts for your reading. No automatic analysis or project changes.', 'Look for patterned meaning and note your role in interpreting it. Agreement scoring is optional.', 'Compare new incidents with earlier examples and memo exceptions.', 'Read one person’s account in detail before comparing cases.', 'Define a common unit and coding rules before counting.', 'Preserve sequence and turning points across the whole account.', 'Map each case to a shared framework and retain links to passages.', 'Attend to language choices, context and who is speaking.'];
    const lens = add(guide, 'select');
    lens.setAttribute('aria-label', 'Method guidance');
    methods.forEach(t => add(lens, 'option', t));
    const hint = add(guide, 'p', advice[0]);
    hint.setAttribute('aria-live', 'polite');
    lens.onchange = () => hint.textContent = advice[lens.selectedIndex];
    const filters = el('themes13');
    filters.replaceChildren();
    let selectedGroup = '';
    function groupOf(e) {
        let c = value(e), root = e;
        while (c.parent) {
            root = ix.heads.get(c.parent);
            c = value(root);
        }
        return ix.heads.get(c.framework || '') || root;
    }
    for (const [key, title] of new Map([['', 'All codes'], ...codes.map(e => [groupOf(e).key, groupOf(e).title])])) {
        const btn = add(filters, 'button', title + ' · ' + codes.filter(e => !key || groupOf(e).key === key).length);
        btn.setAttribute('aria-pressed', String(!key));
        btn.onclick = () => { selectedGroup = key; for (const x of filters.children)
            x.setAttribute('aria-pressed', String(x === btn)); cards(); };
    }
    function cards() {
        const root = el('cards');
        root.replaceChildren();
        for (const e of codes) {
            const c = value(e), group = groupOf(e);
            if (selectedGroup && group.key !== selectedGroup)
                continue;
            if (![e.title, c.definition, group.title, c.include, c.exclude, c.example].join(' ').toLowerCase().includes(field('lookup').value.toLowerCase()))
                continue;
            const box = add(root, 'article');
            box.className = c.color;
            const d = add(box, 'details'), summary = add(d, 'summary');
            add(summary, 'strong', e.title);
            add(summary, 'small', (group === e ? 'Independent' : group.title) + ' · v' + b.events.filter(x => x.key === e.key).length);
            add(d, 'p', c.definition);
            for (const [k, v] of [['Example', c.example], ['Include', c.include], ['Exclude', c.exclude], ['Reference', c.provenance?.reference], ['Decision', c.reason]])
                if (v) {
                    add(d, 'b', k);
                    add(d, 'p', v);
                }
            add(d, 'button', 'Edit ' + e.title).dataset.edit = e.id;
        }
        if (!root.children.length)
            add(root, 'p', codes.length ? 'No matching codes. Clear your search or choose All codes.' : 'Add your first definition or import a book above.');
    }
    field('lookup').value = '';
    field('lookup').oninput = cards;
    cards();
    const records = el('dataRows');
    records.replaceChildren();
    const sources = ix.list('source');
    if (sources.length) {
        const file = add(add(records, 'label', 'Preview table'), 'select');
        for (const source of sources)
            add(file, 'option', source.title).value = source.id;
        const box = add(records, 'article');
        function preview() {
            box.replaceChildren();
            const g = ix.src(ix.get(file.value)).grid, m = ix.recipe(ix.heads.get('map-' + file.value)), t = materialize(g, m);
            add(box, 'b', t.included.length + ' included / ' + g.rows.length + ' records · ' + t.excluded.length + ' filtered');
            add(box, 'p', m.person < 0 ? 'Participant key unmapped' : m.columns[m.person].label + (m.session >= 0 ? ' + ' + m.columns[m.session].label : '') + ' · ' + t.duplicates.length + ' duplicate keys · ' + t.missing.length + ' missing keys');
            const find = add(add(box, 'label', 'Find a participant or response'), 'input');
            const area = add(box, 'div');
            area.className = 'scroll';
            area.tabIndex = 0;
            function rows() {
                area.replaceChildren();
                const table = add(area, 'table'), tr = add(add(table, 'thead'), 'tr');
                for (const c of m.columns)
                    add(tr, 'th', c.label + ' · ' + c.type);
                const body = add(table, 'tbody');
                const hits = t.included.filter(i => !find.value || g.rows[i].some(v => String(v).toLowerCase().includes(find.value.toLowerCase())));
                for (const i of hits.slice(0, 25)) {
                    const row = add(body, 'tr');
                    t.rows[i].forEach(c => add(row, 'td', c.state === 'valid' ? String(c.value).slice(0, 280) : c.state));
                }
                add(table, 'caption', 'First ' + Math.min(25, hits.length) + ' of ' + hits.length + ' matches · up to 280 characters per cell');
            }
            find.oninput = rows;
            rows();
        }
        file.onchange = preview;
        preview();
    }
    const definitions = el('definitions');
    definitions.replaceChildren();
    if (sources.length) {
        add(definitions, 'h2', 'Questionnaire & mapped fields');
        for (const e of sources) {
            const r = ix.recipe(ix.heads.get('map-' + e.id));
            const cards = add(definitions, 'div');
            cards.className = 'tiles';
            for (const [j, c] of r.columns.slice(0, 12).entries()) {
                const card = add(cards, 'article');
                add(card, 'h2', e.title);
                add(card, 'b', c.label);
                add(card, 'p', j === r.person ? 'Participant key' : j === r.session ? 'Session key' : c.type + (c.min || c.max ? ' · ' + (c.min || 'unbounded') + ' to ' + (c.max || 'unbounded') : ''));
            }
            if (r.columns.length > 12)
                add(definitions, 'p', 'Showing the first 12 fields. Open Load data for the full dictionary.');
        }
    }
    const summary = el('summary13');
    summary.replaceChildren();
    if (primary === 'mix' && options.length) {
        for (const { e: last } of options.slice(-4)) {
            const d = value(last), j = build(ix, d.plan);
            const box = add(summary, 'article');
            add(box, 'h2', last.title + ' · ' + d.stance);
            add(box, 'p', d.note);
            add(box, 'b', 'Paired mean · ' + j.measure + ' = ' + (j.total.mean === null ? 'unavailable' : Number(j.total.mean.toPrecision(6))) + ' · ' + j.total.paired + ' of ' + j.total.participants + ' participants');
            if (d.reviews)
                add(box, 'p', d.reviews.length + ' reviewed · ' + d.reviews.filter(x => x.label === 'Contrary').length + ' contrary · ' + (j.total.paired - d.reviews.length) + ' pending · ' + (j.total.participants - j.total.paired) + ' incomplete');
            else
                add(box, 'p', 'This joint display includes people with usable diary text and a valid measure. Statistics below follow their own table and exclusion rules.');
        }
    }
    const theme = entries.find(x => !x.reason && x.e.kind === 'theme');
    if (theme && primary !== 'quant') {
        const t = value(theme.e), box = add(summary, 'article');
        add(box, 'h2', theme.e.title);
        add(box, 'p', t.description);
        for (const l of t.links.slice(0, 4)) {
            const x = value(ix.get(l.assignment)), d = ix.checkAnchor(x);
            const btn = add(box, 'button', l.stance + ' · ' + (d.person || d.label) + ' — ' + x.quote);
            btn.onclick = () => { el('coding').dataset.assignment = l.assignment; el('coding').click(); };
        }
    }
    if (primary === 'quant') {
        const box = add(summary, 'article');
        add(box, 'h2', 'Unit and missingness review');
        for (const e of sources) {
            const m = ix.recipe(ix.heads.get('map-' + e.id)), t = materialize(ix.src(e).grid, m);
            const ids = t.included.map(i => m.person < 0 ? null : t.rows[i][m.person].value).filter(x => x !== null);
            add(box, 'p', e.title + ' · ' + t.included.length + ' records · ' + (m.person < 0 ? 'no participant key' : new Set(ids).size + ' distinct participant values · ' + (ids.length - new Set(ids).size) + ' repeated records') + ' · ' + t.missing.length + ' missing keys');
            for (const [j, c] of m.columns.entries())
                if (c.type === 'number') {
                    const n = t.included.filter(i => t.rows[i][j].state === 'valid').length;
                    add(box, 'b', c.label + ' · ' + n + ' usable / ' + t.included.length + ' included');
                }
        }
        add(box, 'p', 'Repeated records need a paired or diary design. Inspect exclusions and assumptions before including results.');
    }
    async function refreshSummary() {
        const linked = primary === 'mix' && options.length ? value(options[options.length - 1].e).plan.run : '';
        const e = entries.findLast(x => !x.reason && x.e.kind === 'analysis' && (!linked || x.e.id === linked))?.e;
        if (!e || primary === 'coding' || summary.querySelector('.replay'))
            return;
        const box = add(summary, 'article');
        box.className = 'replay';
        add(box, 'h2', 'Checking saved analysis…');
        try {
            const m = await compile(b, { title: 'Internal review', ids: [e.id], quotes: [], prose: false, identifiers: false, labels: { [e.id]: 'Estimate' } });
            const result = m.sections[0];
            box.replaceChildren();
            add(box, 'h2', 'Reproduced · ' + e.title);
            for (const note of result.notes)
                add(box, 'p', note);
            const line = add(box, 'div');
            line.className = 'tiles';
            for (const [name, v] of result.tables[0].rows.slice(0, 6)) {
                const cell = add(line, 'article');
                add(cell, 'h2', String(name));
                add(cell, 'strong', typeof v === 'number' ? String(Number(v.toPrecision(5))) : String(v ?? 'Undefined'));
            }
        }
        catch (err) {
            box.textContent = 'Reproduction unavailable. ' + String(err);
        }
    }
    const checks = el('checks');
    checks.replaceChildren();
    if (!findings.length)
        add(checks, 'p', 'No findings yet. Save a theme, statistical result or joint display in Analyse.');
    for (const { e, reason } of findings) {
        const box = add(checks, 'article');
        add(box, 'b', e.title);
        add(box, 'p', reason || { theme: 'Check exact excerpts and negative cases', analysis: 'Check eligibility, design and assumptions', panel: 'Check alignment and missing periods', integration: value(e).stance + ' · ' + value(e).note }[e.kind]);
        const target = { theme: 'coding', analysis: 'quant', panel: 'long', integration: 'mix' }[e.kind];
        if (e.kind === 'integration' && value(e).reviews) {
            if (!reason)
                add(box, 'button', 'Review this question').onclick = () => { go(4); el('survey').dispatchEvent(new CustomEvent('review', { detail: e.id })); };
        }
        else
            add(box, 'button', 'Review ' + e.kind + ' workspace').onclick = () => el(target).click();
    }
    const root = el('matrix');
    root.replaceChildren();
    go(step, false);
    for (const k of ['coding', 'quant', 'mix'])
        el(k).classList.toggle('primary', k === primary && !combined);
    if (primary !== 'mix' || combined && !options.some(x => !value(x.e).reviews))
        return;
    if (!options.length) {
        if (sources.length) {
            const box = add(root, 'article');
            add(box, 'h2', 'Prepare the comparison');
            add(box, 'p', sources.length + ' source tables · ' + ix.list('assignment').length + ' coding decisions · ' + ix.list('analysis').length + ' statistical runs');
            add(box, 'p', 'Use Coding workspace to mark the passages. Save a summary for the numeric variable in Statistics. Then link the tables below by participant, selecting the exact comment field and matching measure.');
        }
        return;
    }
    add(root, 'h3', q.text || 'How do measures and comments compare?');
    const pick = add(add(root, 'label', 'Saved comparison'), 'select'), pane = add(root, 'div');
    for (const { e } of [...options].reverse().filter(x => !value(x.e).reviews))
        add(pick, 'option', e.title + ' · ' + e.id.slice(0, 6)).value = e.id;
    function display() {
        pane.replaceChildren();
        const d = value(ix.get(pick.value)), j = build(ix, d.plan);
        const group = add(add(pane, 'label', 'Filter group'), 'select');
        add(group, 'option', 'All groups');
        j.groups.forEach(g => add(group, 'option', String(g.group ?? 'Missing')));
        const stance = add(add(pane, 'label', 'Evidence'), 'select');
        for (const item of ['All participants', 'Support', 'Contrary', 'Uncertain', 'No text'])
            add(stance, 'option', item);
        const rows = add(pane, 'div');
        const review = add(pane, 'details');
        add(review, 'summary', 'Linkage and counting rules');
        add(review, 'p', j.text + ' × ' + j.measure + ' · ' + j.focus + ' · source revisions ' + j.diary.id + ' / ' + j.ratings.id);
        add(review, 'p', 'Each participant contributes one valid measure to the paired mean if any eligible text is available. The stance filter selects participants, retaining all their excerpts. Overlapping assignments count separately. A zero count means no linked excerpts. Missing text has no count.');
        add(review, 'p', 'Text table only · ' + (j.onlyDiary.join(', ') || 'none') + ' / Numeric table only · ' + (j.onlyMeasure.join(', ') || 'none') + ' / Summary result · ' + (d.plan.run || 'none'));
        function draw() {
            rows.replaceChildren();
            const filtered = j.rows.filter(r => (!group.selectedIndex || r.group === j.groups[group.selectedIndex - 1].group) && (!stance.selectedIndex || (stance.value === 'No text' ? r.count === null : r.evidence.some(x => x.stance === stance.value))));
            const valid = filtered.filter(r => r.measure?.state === 'valid' && r.denominator);
            const n = valid.length, mean = n ? valid.reduce((s, r) => s + Number(r.measure.value) / n, 0) : null;
            const max = Math.max(1, ...j.rows.map(r => Math.abs(Number(r.measure?.value) || 0)));
            const band = add(rows, 'div');
            band.className = 'tiles';
            for (const [title, val] of [['People', filtered.length], ['Paired with text', n], ['Mean ' + j.measure, mean === null ? '—' : Number(mean.toPrecision(5))], ['Contrary excerpts', filtered.flatMap(r => r.evidence).filter(x => x.stance === 'Contrary').length]]) {
                const card = add(band, 'article');
                add(card, 'h2', String(title));
                add(card, 'strong', String(val));
            }
            add(rows, 'p', j.diary.name + ' × ' + j.ratings.name + ' · matched on ' + j.diary.key + ' · mean uses one valid measure per person with usable text');
            for (const r of filtered) {
                if (group.selectedIndex && r.group !== j.groups[group.selectedIndex - 1].group)
                    continue;
                const line = add(rows, 'article');
                line.className = 'caseLine';
                add(line, 'b', r.id + ' · ' + (r.group ?? '—'));
                add(line, 'strong', j.measure + ' · ' + (r.measure?.state === 'valid' ? r.measure.value : r.measure?.state || 'unmatched'));
                if (r.measure?.state === 'valid' && j.rows.every(y => y.measure?.state !== 'valid' || Number(y.measure.value) >= 0)) {
                    const bar = add(line.querySelector('strong'), 'meter');
                    bar.max = max;
                    bar.value = Number(r.measure.value);
                    bar.setAttribute('aria-label', j.measure + ' for ' + r.id);
                }
                const col = add(line, 'div');
                add(col, 'b', j.focus + ' · ' + (r.count ?? 'No text'));
                for (const x of r.evidence) {
                    const btn = add(col, 'button', x.anchor.quote + '  ·  ' + x.stance + ' / row ' + (x.anchor.row + 1));
                    if (x.stance === 'Contrary')
                        btn.className = 'contrary';
                    btn.onclick = () => { el('coding').dataset.assignment = x.assignment; el('coding').click(); };
                }
                for (const rec of r.records.filter(x => x.usable)) {
                    const full = add(col, 'details');
                    full.open = r.evidence.some(x => x.anchor.row + 1 === rec.record && x.stance === 'Contrary');
                    add(full, 'summary', 'Full response · row ' + rec.record);
                    add(full, 'p', String(ix.src(ix.get(j.diary.id)).grid.rows[rec.record - 1][d.plan.text]));
                }
            }
        }
        stance.onchange = group.onchange = draw;
        draw();
        add(pane, 'p', 'Overall · ' + d.stance + ' — ' + d.note);
    }
    pick.onchange = display;
    display();
}
