import { append, latest, uuid, pack } from './domain.js';
import { infer, types, cleaners, materialize, compare, requireOK } from './table.js';
import { parseFile, decode } from './files.js';
const by = (id) => document.getElementById(id);
const dialog = () => by('review');
const body = () => by('reviewBody'), actions = () => by('reviewActions');
let locked = false, generation = 0;
function add(parent, tag, text = '') {
    const x = document.createElement(tag);
    x.textContent = text;
    parent.append(x);
    return x;
}
function issue(e) { by('issue').textContent = String(e); by('issue').scrollIntoView({ block: 'nearest' }); }
function button(parent, text, fn, primary = false) {
    const b = add(parent, 'button', text);
    if (primary)
        b.className = 'primary';
    b.onclick = async () => { if (locked)
        return; try {
        by('issue').textContent = '';
        await fn();
    }
    catch (e) {
        issue(e);
    } };
    return b;
}
function field(p, title, val, choices) {
    const label = title ? add(p, 'label', title) : p;
    if (choices) {
        const sel = add(label, 'select');
        if (title)
            sel.setAttribute('aria-label', title);
        for (const v of choices)
            sel.add(new Option(v, v));
        sel.value = val;
        return sel;
    }
    const input = add(label, 'input');
    input.value = val;
    return input;
}
function table(parent, headers) {
    const box = add(parent, 'div');
    box.className = 'scroll';
    box.tabIndex = 0;
    const t = add(box, 'table'), head = add(add(t, 'thead'), 'tr');
    for (const name of headers)
        add(head, 'th', name).scope = 'col';
    return add(t, 'tbody');
}
function open(title) {
    generation++;
    body().replaceChildren();
    actions().replaceChildren();
    by('reviewTitle').textContent = title;
    by('issue').textContent = '';
    if (!dialog().open)
        dialog().showModal();
    dialog().scrollTop = 0;
}
function download(name, data, bytes = false) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes ? data : JSON.stringify(data)], { type: bytes ? 'application/octet-stream' : 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function paged(parent, headers, length, get) {
    const controls = add(parent, 'div'), rows = table(parent, headers);
    let page = 0;
    const prev = button(controls, 'Previous', () => { page--; render(); }), next = button(controls, 'Next', () => { page++; render(); });
    const status = add(controls, 'span');
    status.role = 'status';
    function render() {
        rows.replaceChildren();
        const start = page * 25, end = Math.min(start + 25, length);
        prev.disabled = page === 0;
        next.disabled = end >= length;
        status.textContent = ' ' + (start + 1) + '–' + end + ' of ' + length;
        for (let i = start; i < end; i++) {
            const row = add(rows, 'tr');
            for (const text of get(i))
                add(row, 'td', text);
        }
    }
    render();
}
const sourceOf = (s) => JSON.parse(s.text);
const recipeOf = (m) => JSON.parse(m.text);
function diagnostics(parent, view) {
    const counts = new Map();
    for (const row of view.rows)
        for (const c of row)
            counts.set(c.state, (counts.get(c.state) || 0) + 1);
    const status = add(parent, 'p', view.included.length + ' included / ' + view.excluded.length + ' filtered · all cells · ' + [...counts].map(([k, v]) => v + ' ' + k).join(' · ') + ' · ' + (view.assigned ? view.duplicates.length + ' duplicate keys · ' + view.missing.length + ' missing keys' : 'No identity assigned'));
    if (view.duplicates.length || view.missing.length || counts.has('invalid'))
        status.className = 'warn';
    const warnings = [];
    for (const [k, ids] of view.duplicates)
        warnings.push('Duplicate ' + k + ' · records ' + ids.map(i => i + 1).join(', '));
    if (view.missing.length)
        warnings.push('No usable key · records ' + view.missing.map(i => i + 1).join(', '));
    view.rows.forEach((row, i) => row.forEach((c, j) => { if (c.state === 'invalid')
        warnings.push('Invalid · record ' + (i + 1) + ' / column ' + (j + 1) + ' · ' + JSON.stringify(c.raw)); }));
    if (warnings.length) {
        const d = add(parent, 'details');
        add(d, 'summary', 'Inspect issues · records retained');
        add(d, 'pre', warnings.join('\n')).tabIndex = 0;
    }
}
function inspect(parent, src, r) {
    const view = materialize(src.grid, r);
    diagnostics(parent, view);
    if (!view.included.length) {
        add(parent, 'p', 'No matching rows. Original records remain available.');
        return;
    }
    paged(parent, ['Record', ...(r.calc ? [r.calc.label + ' · derived'] : []), ...r.columns.map((c, i) => (i + 1) + ' · ' + c.label + ' (' + c.type + ')')], view.included.length, j => {
        const i = view.included[j], calc = view.calculated[i];
        return [String(i + 1), ...(calc ? [String(calc.value ?? calc.state)] : []), ...view.rows[i].map(c => JSON.stringify(c.raw) + ' → ' + (c.state === 'valid' ? JSON.stringify(c.value) : c.state))];
    });
}
export function mount(book, save) {
    const versions = book.events.filter(e => e.kind === 'source');
    const sources = versions.filter(e => latest(book, e.key) === e);
    const revisions = new Map(book.events.map(e => [e.id, e]));
    const current = (s) => latest(book, 'map-' + s.id);
    const mapped = (m) => materialize(sourceOf(revisions.get(m.target)).grid, recipeOf(m));
    const inventory = by('inventory'), joins = by('joins');
    inventory.replaceChildren();
    joins.replaceChildren();
    by('exitReview').onclick = () => { if (!locked) {
        generation++;
        dialog().close();
    } };
    dialog().oncancel = e => { if (locked)
        e.preventDefault();
    else
        generation++; };
    async function commit(next) {
        locked = true;
        try {
            const raw = await pack(next);
            requireOK(new Blob([raw]).size <= 8 * 1048576 && next.events.length <= 90000, 'Data changes limited to 8 MiB of total project history and 90,000 events. No changes made. Export a backup and use a smaller separate study.');
            if (await save(next)) {
                dialog().close();
                by('importData').focus();
            }
            else
                issue('Save failed. Close review to inspect recovery options. Original study retained.');
        }
        finally {
            locked = false;
        }
    }
    function mapping(title, src, source, previous, replace) {
        open(source ? 'Revise dictionary' : 'Review import');
        const g = src.grid, r = previous ? recipeOf(previous) : infer(g);
        if (replace)
            add(body(), 'p', 'New version of ' + replace.title + '. Review a fresh dictionary. Prior files and joins remain available.').className = 'warn';
        add(body(), 'h4', title + ' · ' + g.rows.length + ' records · ' + g.headers.length + ' fields');
        add(body(), 'p', g.warning || '');
        if (new Set(g.headers).size < g.headers.length || g.headers.some(h => !h.trim()))
            add(body(), 'p', 'Repeated or blank headers. All fields are kept by position. Review labels and key assignments.').className = 'warn';
        add(body(), 'code', 'SHA-256 ' + src.sha);
        add(body(), 'p', 'Check all fields. Labels are separate from original headers. Missing and N/A tokens match exactly after cleaning. Blank strings stay empty. IDs use exact text. Numeric bounds use a decimal point.');
        const names = ['Unassigned', ...g.headers.map((h, i) => (i + 1) + ' · ' + h)];
        const person = field(body(), 'Participant', names[r.person + 1], names);
        const session = field(body(), 'Session', names[r.session + 1], names);
        const decimal = field(body(), 'Decimal mark', r.decimal, ['.', ',']);
        const options = add(body(), 'details');
        add(options, 'summary', 'Filter, calculate and recode');
        if (r.filter || r.calc)
            options.open = true;
        add(options, 'p', 'Recode uses one exact pair per field after cleaning and missing checks, before typing. Filtering matches the exact valid typed value. Filtered records stay in exports but do not join. Calculations use two valid numbers only.');
        const filter = field(options, 'Keep records where', names[(r.filter?.field ?? -1) + 1], names);
        const equals = field(options, 'Equals', r.filter?.equals || '');
        const op = field(options, 'Calculation', r.calc?.op || 'none', ['none', 'sum', 'difference', 'mean']);
        const a = field(options, 'First operand', names[(r.calc?.a ?? -1) + 1], names);
        const b = field(options, 'Second operand', names[(r.calc?.b ?? -1) + 1], names);
        const label = field(options, 'Calculated label', r.calc?.label || '');
        const props = ['label', 'type', 'clean', 'missing', 'na', 'min', 'max', 'from', 'to'];
        const titles = ['Label', 'Type', 'Clean', 'Missing', 'N/A', 'Minimum', 'Maximum', 'Recode from', 'Recode to'];
        const rows = table(body(), ['Original', ...titles]);
        const controls = r.columns.map((c, i) => {
            const row = add(rows, 'tr');
            add(row, 'td', (i + 1) + ' · ' + JSON.stringify(g.headers[i]));
            return props.map((k, j) => {
                const inp = field(add(row, 'td'), '', c[k] || '', k === 'type' ? types : k === 'clean' ? cleaners : undefined);
                inp.setAttribute('aria-label', titles[j] + ' ' + (i + 1));
                return inp;
            });
        });
        const preview = add(body(), 'section');
        const status = add(body(), 'div');
        body().insertBefore(status, options);
        const refresh = button(actions(), 'Review values', () => render());
        let accepted = '';
        const apply = button(actions(), source ? 'Save revision' : 'Import reviewed table', async () => {
            requireOK(accepted && accepted === JSON.stringify(read()), 'Review values after changing the mapping.');
            const next = source ? book : append(book, 'source', replace?.key || uuid(), title, JSON.stringify(src));
            const origin = source || next.events.at(-1);
            await commit(append(next, 'mapping', 'map-' + origin.id, title, accepted, '', origin.id));
        }, true);
        function read() {
            r.person = person.selectedIndex - 1;
            r.session = session.selectedIndex - 1;
            r.decimal = decimal.value;
            if (filter.selectedIndex)
                r.filter = { field: filter.selectedIndex - 1, equals: equals.value };
            else
                delete r.filter;
            if (op.value !== 'none')
                r.calc = { a: a.selectedIndex - 1, b: b.selectedIndex - 1, op: op.value, label: label.value };
            else
                delete r.calc;
            controls.forEach((fields, i) => fields.forEach((x, j) => r.columns[i][props[j]] = x.value));
            return r;
        }
        function render() {
            apply.disabled = true;
            accepted = '';
            preview.replaceChildren();
            status.replaceChildren();
            inspect(preview, src, read());
            status.append(preview.firstChild);
            accepted = JSON.stringify(r);
            apply.disabled = false;
            refresh.textContent = 'Review values';
        }
        body().oninput = () => { accepted = ''; apply.disabled = true; status.textContent = 'Mapping changed. Review values to continue.'; preview.replaceChildren(); };
        try {
            render();
        }
        catch (e) {
            issue(e);
        }
    }
    by('importData').onclick = () => importDialog();
    by('s2').ondragover = e => e.preventDefault();
    by('s2').ondrop = e => {
        e.preventDefault();
        importDialog();
        const files = e.dataTransfer?.files;
        if (files?.length !== 1) {
            issue('Drop one file at a time.');
            return;
        }
        const input = by('sourceFile');
        input.files = files;
        input.dispatchEvent(new Event('change'));
    };
    function importDialog(replace) {
        open('Import data');
        body().oninput = null;
        add(body(), 'p', 'Local files up to 512 KiB. CSV, TSV, JSON records, single-sheet XLSX, TXT and simple DOCX. PDF extraction unavailable. Data changes stop at 8 MiB total history.');
        const file = field(body(), 'Source file', '');
        file.type = 'file';
        file.id = 'sourceFile';
        const enc = field(body(), 'Text encoding', 'utf-8', ['utf-8', 'windows-1252', 'utf-16le', 'utf-16be']);
        const names = ['Comma', 'Semicolon', 'Tab', 'Pipe'], delim = field(body(), 'Delimiter', 'Comma', names);
        file.onchange = () => { if (file.files?.length)
            delim.value = /\.tsv$/i.test(file.files[0].name) ? 'Tab' : 'Comma'; };
        const read = button(actions(), 'Preview file', async () => {
            const f = file.files?.[0];
            requireOK(f, 'Choose a file first.');
            const current = generation;
            read.disabled = true;
            read.textContent = 'Reading…';
            try {
                const src = await parseFile(f, enc.value, [',', ';', '\t', '|'][delim.selectedIndex]);
                if (generation === current)
                    mapping(f.name, src, undefined, undefined, replace);
            }
            finally {
                read.disabled = false;
                read.textContent = 'Preview file';
            }
        }, true);
    }
    function show(s, m = current(s)) {
        open(s.title);
        body().oninput = null;
        const src = sourceOf(s), r = recipeOf(m);
        add(body(), 'p', 'Typed JSON contains every raw record, including filtered rows and identifiers. Handle the original in a trusted viewer.').className = 'warn';
        add(body(), 'p', 'Mapping ' + m.id + ' · ' + m.at + ' · ' + src.encoding + ' ' + src.grid.warning);
        add(body(), 'code', 'Original SHA-256 ' + src.sha);
        const history = add(body(), 'details');
        add(history, 'summary', 'Mapping history and settings');
        for (const entry of book.events.filter(e => e.key === m.key).reverse()) {
            button(history, entry.at + (entry.id === current(s).id ? ' · latest' : ''), () => show(s, entry));
        }
        add(history, 'pre', JSON.stringify(r, null, 2)).tabIndex = 0;
        const files = add(body(), 'details');
        add(files, 'summary', 'Source versions');
        for (const v of versions.filter(e => e.key === s.key).reverse())
            button(files, v.title + ' · ' + v.at + (v.id === latest(book, s.key)?.id ? ' · latest' : ''), () => show(v));
        inspect(body(), src, r);
        if (s === latest(book, s.key))
            button(actions(), 'Add source version', () => importDialog(s));
        if (r.person >= 0)
            button(actions(), 'Coded subset', () => subset(s, m));
        button(actions(), 'Original file', () => download('source-' + s.id + '.' + src.format, decode(src.bytes), true));
        button(actions(), 'Export typed JSON', () => {
            const { rows, included, excluded, calculated } = mapped(m);
            download('typed-' + m.id + '.json', { project: book.id, source: s.id, sha256: src.sha, mapping: m.id, headers: src.grid.headers, recipe: r, indexBase: 0, rows, included, excluded, calculated });
        });
        if (current(s).id !== m.id)
            button(actions(), 'Restore mapping as revision', () => commit(append(book, 'mapping', m.key, s.title, m.text, '', s.id)), true);
        else
            button(actions(), 'Edit dictionary', () => mapping(s.title, src, s, m), true);
    }
    if (!sources.length)
        add(inventory, 'p', 'Import a table or document to inspect original and typed values.');
    for (const s of sources)
        button(inventory, s.title + ' · ' + sourceOf(s).grid.rows.length + ' records · ' + s.id.slice(0, 6), () => show(s));
    function subset(s, m) {
        open('Coded subset');
        body().oninput = null;
        const r = recipeOf(m), v = mapped(m);
        add(body(), 'p', 'Choose numeric fields only. Review them for identifiers. This export uses new random participant and session codes each time. It omits raw identifiers, field labels, text and excluded rows. It is not anonymous. No crosswalk is saved.');
        const indexes = [];
        r.columns.forEach((col, i) => {
            if (col.type !== 'number')
                return;
            const check = field(body(), (i + 1) + ' · ' + col.label + ' ', '');
            check.type = 'checkbox';
            check.onchange = () => { if (check.checked)
                indexes.push(i);
            else
                indexes.splice(indexes.indexOf(i), 1); };
        });
        const missing = new Set(v.missing), usable = v.included.filter(i => !missing.has(i));
        add(body(), 'p', usable.length + ' records eligible. ' + v.missing.length + ' missing keys and ' + v.excluded.length + ' filtered records excluded.');
        button(actions(), 'Back', () => show(s, m));
        button(actions(), 'Download coded JSON', () => {
            requireOK(indexes.length && usable.length, 'Select at least one numeric field and ensure usable keys.');
            const codes = new Map();
            function code(k) { if (!codes.has(k))
                codes.set(k, uuid()); return codes.get(k); }
            const rows = usable.map(i => {
                const row = v.rows[i], person = row[r.person].value;
                return { participant: code(JSON.stringify([person])), session: r.session < 0 ? null : code(JSON.stringify([person, row[r.session].value])), values: indexes.map(j => ({ state: row[j].state, value: row[j].value })) };
            });
            download('coded-subset.json', { columns: indexes.map(i => i + 1), rows });
        }, true);
    }
    function joinView(saved) {
        open(saved ? 'Saved join' : 'Join tables');
        body().oninput = null;
        add(body(), 'p', 'Exact participant IDs, plus session when mapped on both sides. Missing keys never match. Inner join only. Unmatched records stay in the source tables. No date offset is inferred.');
        const spec = saved ? JSON.parse(saved.text) : null;
        const available = saved ? versions : sources;
        const names = available.map((s, i) => (i + 1) + ' · ' + s.title + ' · ' + s.id.slice(0, 6));
        const left = field(body(), 'Left source', names[0], names);
        const right = field(body(), 'Right source', names[1], names);
        if (saved) {
            left.selectedIndex = available.findIndex(s => s.id === revisions.get(saved.target).target);
            right.selectedIndex = available.findIndex(s => s.id === revisions.get(spec.right).target);
            left.disabled = right.disabled = true;
        }
        const panel = add(body(), 'section');
        function recalc() {
            panel.replaceChildren();
            actions().replaceChildren();
            by('issue').textContent = '';
            try {
                const l = available[left.selectedIndex], r = available[right.selectedIndex];
                requireOK(l !== r, 'Choose different tables.');
                const a = saved ? revisions.get(saved.target) : current(l), z = saved ? revisions.get(spec.right) : current(r);
                const av = mapped(a), zv = mapped(z), info = compare(av, zv);
                if (a !== current(l) || z !== current(r) || !sources.includes(l) || !sources.includes(r))
                    add(panel, 'p', 'Stale · source or mapping changed. This join retains its original revisions.').className = 'warn';
                add(panel, 'h4', info.kind + ' · ' + info.count.toLocaleString() + ' pairs');
                add(panel, 'p', 'Left unmatched ' + info.left.length + ' · right unmatched ' + info.right.length + ' · duplicate keys ' + av.duplicates.length + ' left / ' + zv.duplicates.length + ' right');
                const details = add(panel, 'details');
                add(details, 'summary', 'Inspect keys, exclusions and provenance');
                for (const [name, view, excluded, m] of [['Left', av, info.left, a], ['Right', zv, info.right, z]]) {
                    add(details, 'p', name + ' · mapping ' + m.id + ' · filtered out ' + view.excluded.map(i => i + 1).join(', ') + ' · unmatched records ' + excluded.map(i => i + 1).join(', '));
                    diagnostics(details, view);
                }
                requireOK(info.count && info.count <= 10000, 'Join needs 1–10,000 pairs. Change keys before expanding.');
                if (saved) {
                    add(panel, 'p', 'Join export contains both complete tables including excluded records.').className = 'warn';
                    const pairs = info.pairs(spec.approved);
                    const output = (v, i) => v.rows[i].map(c => c.value);
                    paged(panel, ['Left record', 'Right record', 'Left values', 'Right values'], pairs.length, i => {
                        const [x, y] = pairs[i];
                        return [String(x + 1), String(y + 1), JSON.stringify(output(av, x)), JSON.stringify(output(zv, y))];
                    });
                    button(actions(), 'Export join JSON', () => download('join-' + saved.id + '.json', { project: book.id, join: saved.id, kind: info.kind, approved: spec.approved, indexBase: 0, left: { source: l.id, mapping: a.id, recipe: recipeOf(a), rows: av.rows, calculated: av.calculated, filtered: av.excluded, unmatched: info.left }, right: { source: r.id, mapping: z.id, recipe: recipeOf(z), rows: zv.rows, calculated: zv.calculated, filtered: zv.excluded, unmatched: info.right }, pairs }));
                }
                else {
                    const consent = info.many ? field(panel, 'I approve many-to-many expansion of ' + info.count + ' pairs ', '') : null;
                    if (consent)
                        consent.type = 'checkbox';
                    const saveJoin = button(actions(), 'Save join', async () => {
                        const approved = !!consent?.checked;
                        info.pairs(approved);
                        await commit(append(book, 'join', uuid(), l.title + ' × ' + r.title, JSON.stringify({ right: z.id, count: info.count, approved }), '', a.id));
                    }, true);
                    if (consent) {
                        saveJoin.disabled = true;
                        consent.onchange = () => saveJoin.disabled = !consent.checked;
                    }
                }
            }
            catch (e) {
                issue(e);
            }
        }
        left.onchange = right.onchange = recalc;
        recalc();
    }
    by('join').hidden = sources.length < 2;
    by('join').onclick = () => joinView();
    for (const j of book.events.filter(e => e.kind === 'join')) {
        const spec = JSON.parse(j.text);
        const stale = [j.target, spec.right].some(id => latest(book, revisions.get(id).key)?.id !== id || !sources.includes(revisions.get(revisions.get(id).target)));
        button(joins, (stale ? 'Stale · ' : '') + j.title + ' · ' + spec.count + ' pairs', () => joinView(j));
    }
}
