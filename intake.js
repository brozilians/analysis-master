import { append, uuid, latest, pack } from './domain.js';
import { infer, types, materialize, requireOK as ok } from './table.js';
import { archive, parseFile, maxFile } from './files.js';
function add(p, t, s = '') {
    const x = document.createElement(t);
    x.textContent = s;
    p.append(x);
    return x;
}
function button(p, t, f) {
    const x = add(p, 'button', t);
    x.onclick = f;
    return x;
}
function choose(p, title, items) {
    const x = add(add(p, 'label', title), 'select');
    x.setAttribute('aria-label', title);
    items.forEach((s, i) => x.add(new Option(s, String(i))));
    return x;
}
function input(p, title, v = '') {
    const x = add(add(p, 'label', title), 'input');
    x.value = v;
    return x;
}
const stored = (r) => r.episode ? { ...r, item: r.entry, entry: JSON.stringify([r.episode, r.entry]) } : r;
const key = (r) => JSON.stringify([r.person, r.wave, stored(r).entry]);
const unit = (r) => JSON.stringify([r.person, r.episode || '']);
const safe = (s) => s.length <= 240 && s.split('/').every(x => x && x.trim() === x && !/^\.|[\\:\x00-\x1f\u202a-\u202e]/.test(x));
function coverage(p, rows, planned) {
    if (!rows.length)
        return;
    const people = [...new Set(rows.map(unit))], episodes = rows.some(r => r.episode), waves = [...new Set([...planned, ...rows.map(r => r.wave)])];
    const count = (n, label) => n + ' ' + (n === 1 ? label : label === 'entry' ? 'entries' : label + 's');
    add(p, 'h3', [count(new Set(rows.map(r => r.person)).size, 'participant'), ...(episodes ? [count(new Set(rows.filter(r => r.episode).map(unit)).size, 'episode')] : []), count(waves.filter(Boolean).length, 'wave'), count(rows.length, 'entry')].join(' · '));
    if (episodes)
        add(p, 'p', 'Each row follows one person and episode across waves. Missing means no entry was imported. Expand counts for source details.');
    if (waves.length > 60) {
        add(p, 'p', 'More than 60 waves · inspect the source rows instead.');
        return;
    }
    const pages = add(p, 'div');
    const grid = add(add(p, 'div'), 'table');
    grid.className = 'coverage142';
    grid.parentElement.style.overflow = 'auto';
    const groups = new Map();
    for (const r of rows) {
        const k = JSON.stringify([unit(r), r.wave]);
        if (!groups.has(k))
            groups.set(k, []);
        groups.get(k).push(r);
    }
    let page = 0;
    function render() {
        grid.replaceChildren();
        pages.replaceChildren();
        if (people.length > 15) {
            button(pages, 'Previous participants', () => { page -= 15; render(); }).disabled = !page;
            add(pages, 'span', ' ' + (page + 1) + '–' + Math.min(page + 15, people.length) + ' of ' + people.length + ' ');
            button(pages, 'Next participants', () => { page += 15; render(); }).disabled = page + 15 >= people.length;
        }
        const head = add(grid, 'tr');
        for (const name of [episodes ? 'ID / Episode' : 'Participant', ...waves])
            add(head, 'th', name || 'No wave');
        for (const id of people.slice(page, page + 15)) {
            const tr = add(grid, 'tr');
            const [person, episode] = JSON.parse(id);
            add(tr, 'th', person + (episodes ? ' / ' + (episode || 'Unassigned') : ''));
            for (const w of waves) {
                const set = groups.get(JSON.stringify([id, w])) || [], td = add(tr, 'td');
                if (!set.length) {
                    td.textContent = episodes ? 'Missing' : '—';
                    continue;
                }
                const d = add(td, 'details');
                add(d, 'summary', String(set.length));
                d.ontoggle = () => {
                    if (!d.open || d.children.length > 1)
                        return;
                    const detail = add(d, 'pre');
                    detail.textContent = set.map(r => r.entry + ' · ' + r.path + ' · row ' + r.line).join('\n');
                };
            }
        }
    }
    render();
}
export function intake(root, b, apply, a) {
    root.replaceChildren();
    const repeated = a[7] === 'Repeated waves', planned = repeated ? (a[8] || '').split(',').map(s => s.trim()).filter(Boolean) : [];
    const existing = [];
    const scopes = add(root, 'div');
    let legacy = 0;
    for (const e of b.events)
        if (e.kind === 'source' && latest(b, e.key) === e) {
            const src = JSON.parse(e.text);
            if (!Array.isArray(src.intake)) {
                legacy++;
                continue;
            }
            const map = latest(b, 'map-' + e.id), r = JSON.parse(map.text);
            const waves = [...new Set(src.intake.map((x) => x.wave).filter(Boolean))];
            if (waves.length > 1) {
                const scope = add(scopes, 'article');
                add(scope, 'h3', e.title + ' · analysis scope');
                const col = r.columns.length - 3;
                if (r.filter && r.filter.field !== col)
                    add(scope, 'p', 'A different filter is active. Review it in the dictionary first.');
                else {
                    const filter = choose(scope, 'Include in analysis', ['All waves', ...waves]);
                    filter.selectedIndex = r.filter ? waves.indexOf(r.filter.equals) + 1 : 0;
                    add(scope, 'p', 'One wave per mixed comparison. If a person has multiple entries in that wave, select a single entry in the dictionary. Dated observations need alignment in Longitudinal analysis.');
                    button(scope, 'Apply wave filter', async () => {
                        if (busy || !confirm('Save a new mapping? Earlier analysis and coding will need review. The source keeps every row.'))
                            return;
                        const next = JSON.parse(map.text);
                        if (filter.selectedIndex)
                            next.filter = { field: col, equals: waves[filter.selectedIndex - 1] };
                        else
                            delete next.filter;
                        busy = true;
                        try {
                            if (!await apply(append(b, 'mapping', map.key, e.title, JSON.stringify(next), '', e.id)))
                                throw Error('Filter not saved.');
                        }
                        catch (e) {
                            error.textContent = String(e);
                        }
                        finally {
                            busy = false;
                        }
                    });
                }
            }
            existing.push(...src.intake.map((r) => ({ ...r, entry: r.item ?? r.entry, path: r.path + ' · ' + e.id.slice(0, 6) })));
        }
    const box = add(root, 'article');
    root.append(scopes);
    if (legacy)
        add(root, 'small', legacy + ' other sources in Sources & mappings. Coverage and collision checks include guided imports only.');
    add(box, 'h2', 'What are you loading?');
    const bar = add(box, 'div');
    bar.className = 'loadbar';
    const panel = add(box, 'div'), error = add(box, 'p');
    error.setAttribute('role', 'alert');
    if (existing.length) {
        add(root, 'h2', 'Entry coverage');
        add(root, 'small', 'Reviewed imports before filters. Expand a count for files and rows.');
        coverage(root, existing, planned);
    }
    let token = 0, busy = false;
    for (const [mode, name] of ['Survey', 'Interviews', 'One wave folder', 'Nested folders'].entries()) {
        const btn = button(bar, name, () => open(mode));
        if (!mode)
            btn.className = 'primary';
    }
    function open(mode) {
        if (busy)
            return;
        const round = ++token;
        Array.from(bar.children).forEach((x, i) => x.classList.toggle('primary', mode === i));
        panel.replaceChildren();
        box.append(error);
        error.textContent = '';
        add(panel, 'p', [
            'CSV or XLSX · one row per entry, one column per answer. Keep repeated waves in separate rows. Reshape wide wave blocks first.',
            'Select one or more TXT or DOCX interviews. Confirm each participant before saving.',
            'One file per person, such as P01.txt. Choose a folder, multiple files or a ZIP. Add a wave for repeated studies.',
            'Choose a folder or ZIP. Use two levels above each document, for example P01 / Baseline / morning.txt.'
        ][mode]);
        const layout = mode === 3 ? choose(panel, 'Folder order', ['Choose order', 'Participant → wave', 'Wave → participant']) : null;
        const wave = mode === 1 || mode === 2 ? input(panel, 'Wave for these files' + (!repeated ? ' (optional)' : ''), planned.length === 1 ? planned[0] : '') : null;
        const files = input(panel, mode ? 'Select documents or ZIP' : 'Select survey');
        files.type = 'file';
        files.multiple = !!mode;
        files.accept = mode ? '.txt,.docx,.zip' : '.csv,.xlsx';
        let folder;
        if (mode >= 2 && 'webkitdirectory' in files) {
            folder = input(panel, 'Choose folder');
            folder.type = 'file';
            folder.setAttribute('webkitdirectory', '');
            folder.multiple = true;
        }
        add(panel, 'small', mode ? 'Up to 120 documents · 512 KiB each · 2 MiB combined. Split larger folders by participant. Each batch needs separate confirmation.' : 'Up to 3,000 entries · CSV 1 MiB or XLSX 512 KiB · 100,000 cells including four reviewed fields. Split larger tables by participant and keep headers.');
        if (!mode) {
            const guide = add(panel, 'details');
            add(guide, 'summary', 'How to format your survey');
            add(guide, 'p', 'Use participant_id, wave and one column per question. Add entry for multiple observations within a wave. Keep every ID as text. Empty means missing, 0 is a score.');
            add(guide, 'p', 'For wide blocks such as clarity_before and clarity_after, stack the blocks as two rows. Copy the participant ID, set wave to Before or After and rename each matching field to clarity. For one answer per row, pivot question IDs into columns using participant, wave and entry as the row key. Keep the answer as the value. Resolve duplicate cells first without summing or averaging. Keep the untouched original separately.');
            button(panel, 'Download response template', () => { const a = add(guide, 'a'); a.download = 'responses.csv'; a.href = URL.createObjectURL(new Blob(['participant_id,wave,entry,clarity,effort,duration,comment\nP01,Before,1,2,8,30,Instructions were unclear\nP01,After,1,5,0,20,Practice helped'])); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); });
        }
        const progress = add(panel, 'p');
        progress.setAttribute('role', 'status');
        const preview = add(panel, 'section');
        const sample = button(panel, 'Try fictional files', () => {
            files.value = '';
            if (folder)
                folder.value = '';
            const demo = (name, text) => new File([text], name);
            if (!mode) {
                const csv = 'participant_id,wave,entry,energy,comment\nP01,Before,1,0,I was too tired to practise.\nP02,Before,1,5,A walk helped me relax.\nP01,After,1,6,I woke ready to train.\nP02,After,1,,I forgot my rating.';
                void read(files, [demo('Energy.csv', csv)]);
            }
            else {
                if (wave)
                    wave.value = 'Before';
                if (layout)
                    layout.selectedIndex = 1;
                const names = layout ? ['P01/Before/interview', 'P01/After/interview', 'P01/After/reflection', 'P02/Before/interview'] : ['P01', 'P02'];
                void read(files, names.map((n, i) => demo(n + '.txt', ['I felt tired after work.', 'Training cleared my mind.', 'I slept poorly despite the walk.', 'The group helped me stay active.'][i])));
            }
        });
        progress.before(sample);
        let seq = 0;
        async function read(input, demo) {
            const id = ++seq;
            box.append(error);
            preview.replaceChildren();
            error.textContent = '';
            try {
                const picked = demo || Array.from(input.files || []);
                ok(mode || picked.length === 1, 'Drop one survey at a time.');
                const size = picked.reduce((n, f) => n + f.size, 0);
                progress.textContent = picked.length + ' selected · ' + Math.ceil(size / 1024) + ' KiB';
                ok(picked.length && picked.length <= 120 && size <= 2097152, 'Choose up to 120 documents totalling 2 MiB. Nothing saved.');
                const tick = () => new Promise(resolve => setTimeout(resolve, 0));
                let list = picked.map(f => ({ path: f.webkitRelativePath || f.name, f }));
                if (mode && picked.length === 1 && /\.zip$/i.test(picked[0].name)) {
                    const zip = archive(new Uint8Array(await picked[0].arrayBuffer()));
                    list = [];
                    let size = 0;
                    for (const path of zip.entries.keys()) {
                        if (path.endsWith('/')) {
                            ok(safe(path.slice(0, -1)), 'Unsafe directory');
                            continue;
                        }
                        ok(safe(path) && /\.(txt|docx)$/i.test(path) && list.length < 120, 'Use safe paths and up to 120 TXT or DOCX files only.');
                        if (round !== token || id !== seq)
                            return;
                        const data = await zip.member(path);
                        size += data.length;
                        ok(data.length <= maxFile && size <= 2097152, 'Expanded documents exceed 512 KiB each or 2 MiB combined.');
                        list.push({ path, f: new File([data], path.split('/').pop()) });
                    }
                }
                ok(list.length, 'No documents found.');
                const batch = [];
                let expanded = 0;
                for (const { path, f } of list) {
                    if (round !== token || id !== seq)
                        return;
                    if (batch.length % 5 === 0) {
                        progress.textContent = 'Reading ' + (batch.length + 1) + ' of ' + list.length;
                        await tick();
                    }
                    ok(safe(path) && (mode ? /\.(txt|docx)$/i : /\.(csv|xlsx)$/i).test(path), 'Check filename or format · ' + path);
                    const s = await parseFile(f, 'utf-8', ',', true);
                    ok(s.grid.rows.length <= (mode ? 1 : 3000) && s.grid.headers.length <= 96 && s.grid.rows.length * (s.grid.headers.length + 4) <= 100000, 'Use up to 3,000 rows, 96 columns and 100,000 cells including four reviewed fields.');
                    expanded += new Blob([JSON.stringify(s)]).size;
                    ok(expanded <= 5500000, 'Expanded source data too large. Split by participant. Nothing saved.');
                    batch.push({ path, s });
                }
                if (round !== token || id !== seq)
                    return;
                progress.textContent = list.length + (list.length === 1 ? ' file · ' : ' files · ') + Math.ceil(list.reduce((n, f) => n + f.f.size, 0) / 1024) + ' KiB · ' + batch.reduce((n, x) => n + x.s.grid.rows.length, 0) + ' entries · not saved';
                review(batch);
            }
            catch (e) {
                if (round === token && id === seq) {
                    box.append(error);
                    preview.replaceChildren();
                    progress.textContent = "Nothing saved";
                    error.textContent = String(e);
                }
            }
        }
        files.onchange = () => { if (folder)
            folder.value = ''; void read(files); };
        if (folder)
            folder.onchange = () => { files.value = ''; void read(folder); };
        box.ondrop = e => {
            e.preventDefault();
            e.stopPropagation();
            const items = e.dataTransfer;
            if (!items)
                return;
            if ([...items.items].some(x => x.webkitGetAsEntry?.()?.isDirectory)) {
                error.textContent = 'Use Choose folder or select a ZIP to retain subfolders.';
                return;
            }
            files.value = '';
            if (folder)
                folder.value = '';
            void read(files, Array.from(items.files));
        };
        function review(batch) {
            const g = batch[0].s.grid, h = g.headers, config = add(preview, 'div');
            const roles = ['Participant', 'Wave', 'Entry', 'Episode'];
            if (!mode)
                add(config, 'h3', 'Check the suggested columns');
            const selectors = mode ? [] : roles.map((label, j) => {
                const x = choose(config, label + ' column', ['Unmapped', ...h]);
                const matches = h.flatMap((v, i) => v === [a[2], a[3], a[10]][j] || [/^(participant(_id)?|pid|id)$/i, /^(wave|occasion|session)$/i, /^entry[ _-]?(id)?$/i, /^episode([ _-]?id)?$/i][j].test(v) ? [i] : []);
                if (matches.length === 1)
                    x.selectedIndex = matches[0] + 1;
                if (matches.length > 1)
                    x.dataset.ambiguous = 'yes';
                return x;
            });
            if (!mode) {
                config.classList.add('mapping');
                add(config, 'small', 'Episode connects waves for the same person. Entry separates responses within a wave and defaults to 1. No date matching.');
            }
            if (mode && existing.some(r => r.episode))
                add(config, 'p', 'To link an interview, enter the same participant, episode and wave as the survey. Keep a separate entry for the transcript.');
            const dict = infer(g);
            if (!mode && h.some((v, i) => !v.trim() || h.findIndex(w => w.trim().toLowerCase() === v.trim().toLowerCase()) !== i))
                throw Error('Give each survey column a distinct, non-empty heading before importing.');
            if (!mode && h.some(v => /^(wave|entry|session)/i.test(v)) && !repeated)
                add(config, 'p', 'This study is set up for one time point. Confirm the wave mapping and edit Study setup if these are repeated observations.');
            if (!mode) {
                const d = add(config, 'details');
                add(d, 'summary', 'Review field types · ' + h.length + ' columns');
                dict.columns.forEach(c => { const x = choose(d, c.label, types); x.selectedIndex = types.indexOf(c.type); x.onchange = () => { c.type = types[x.selectedIndex]; validate(); }; });
            }
            add(preview, 'small', 'Changing column or folder choices regenerates the suggestions and replaces row edits. Check path suggestions carefully.');
            const note = add(preview, 'p'), list = add(preview, 'div'), summary = add(preview, 'div');
            list.className = 'entrylist';
            list.before(summary);
            summary.before(error);
            const paging = add(preview, 'div');
            list.before(paging);
            const check = input(preview, ' I confirm these participants, waves, entries and field types.');
            check.type = 'checkbox';
            check.parentElement.prepend(check);
            const commit = button(preview, 'Save reviewed entries', async () => {
                if (!check.checked || busy)
                    return;
                busy = true;
                commit.disabled = true;
                try {
                    const next = pending;
                    ok(new Blob([await pack(next)]).size <= 8 * 1024 * 1024, 'Project exceeds the 8 MiB import limit. Back up and split into smaller studies.');
                    if (!await apply(next))
                        throw Error('Save failed. Check storage and retry.');
                }
                catch (e) {
                    error.textContent = String(e);
                    commit.disabled = false;
                }
                finally {
                    busy = false;
                }
            });
            commit.className = 'primary';
            let rows = [], valid = false, pending, delay = 0;
            check.onchange = () => commit.disabled = !valid || !check.checked;
            function build() {
                let next = b, missing = 0, invalid = 0, zeros = 0;
                for (const [i, { s, path }] of batch.entries()) {
                    const entries = (mode ? [rows[i]] : rows).map(stored), n = s.grid.headers.length;
                    const grid = { headers: [...s.grid.headers, 'Reviewed participant', 'Reviewed wave', 'Reviewed entry', 'Wave and entry'], rows: s.grid.rows.map((v, j) => { const r = entries[j]; return [...v, r.person, r.wave, r.entry, JSON.stringify([r.wave, r.entry])]; }), warning: s.grid.warning + ' · Last four fields are reviewed labels, not original cells.' };
                    const r = infer(grid);
                    r.person = n;
                    r.session = n + 3;
                    r.columns.forEach((c, k) => { if (k >= n || selectors.some(x => x.selectedIndex === k + 1))
                        c.type = 'id';
                    else
                        c.type = mode ? 'text' : dict.columns[k].type; });
                    const m = materialize(grid, r);
                    for (const row of m.rows)
                        for (const c of row.slice(0, n)) {
                            if (c.state === 'missing')
                                missing++;
                            if (c.state === 'invalid')
                                invalid++;
                            if (c.value === 0)
                                zeros++;
                        }
                    next = append(next, 'source', uuid(), path, JSON.stringify({ ...s, grid, intake: entries, batchVersion: 2 }));
                    const origin = next.events.at(-1);
                    next = append(next, 'mapping', 'map-' + origin.id, path, JSON.stringify(r), '', origin.id);
                }
                note.textContent = missing + ' missing · ' + zeros + ' zeros · ' + invalid + ' invalid. ' + (mode ? 'Filename and folder suggestions need confirmation.' : 'Header matches are suggestions. Check each row and field type.');
                ok(!invalid, 'Correct invalid field types in Review field types.');
                return next;
            }
            function validate() {
                clearTimeout(delay);
                if (!preview.contains(list))
                    return;
                check.checked = false;
                check.disabled = true;
                commit.disabled = true;
                valid = false;
                summary.replaceChildren();
                error.textContent = '';
                try {
                    const selected = selectors.map(s => s.selectedIndex).filter(Boolean);
                    ok(new Set(selected).size === selected.length, 'Choose different columns for each key.');
                    ok(!layout || layout.selectedIndex, 'Choose which folder level identifies participants.');
                    ok(!selectors.some(x => x.dataset.ambiguous && !x.selectedIndex), 'Multiple possible keys. Select the intended column.');
                    const seen = new Set(existing.map(key));
                    const assigned = new Set([...existing, ...rows].filter(r => r.episode).map(r => r.person));
                    for (const [i, r] of rows.entries()) {
                        if (assigned.has(r.person) || (!mode && selectors[3].selectedIndex))
                            ok(r.episode, 'Missing episode at item ' + (i + 1) + '. Enter its ID before saving.');
                        ok(!r.episode || !!r.wave, 'Add the wave for episode ' + r.episode + ' at item ' + (i + 1) + '.');
                        ok(r.person && r.entry && (!(repeated || mode === 3) || r.wave), 'Missing identity at item ' + (i + 1) + '. Check participant, wave and entry.');
                        ok([r.person, r.wave, r.entry, r.episode || '', stored(r).entry].every(x => x === x.trim() && x.length <= 120 && !/[\x00-\x1f]/.test(x)), 'Check spaces, length or line breaks in identity ' + (i + 1));
                        ok(!seen.has(key(r)), 'Duplicate participant, wave and entry at item ' + (i + 1) + '. Check Episode column or give repeated entries distinct IDs.');
                        seen.add(key(r));
                    }
                    pending = build();
                    const bytes = new Blob([JSON.stringify(pending)]).size + 256;
                    note.textContent += ' Project after save ≈ ' + (bytes / 1048576).toFixed(2) + ' of 8 MiB.';
                    ok(bytes <= 8388608, 'This batch would exceed project capacity. Nothing saved. Export a backup and use a separate project or a smaller batch.');
                    const unplanned = [...new Set(rows.map(r => r.wave).filter(w => planned.length && w && !planned.includes(w)))];
                    if (unplanned.length)
                        add(summary, 'p', 'Check labels outside the plan · ' + unplanned.join(', '));
                    coverage(summary, rows, planned);
                    if (new Set(rows.map(r => r.person)).size < rows.length)
                        add(summary, 'p', 'Repeated observations · use dated alignment for longitudinal analysis. For mixed comparison filter the dictionary to one entry per person first.');
                    valid = true;
                    check.disabled = false;
                }
                catch (e) {
                    error.textContent = String(e).replace(/^Error: /, '');
                }
            }
            let page = 0;
            function renderRows() {
                paging.replaceChildren();
                list.replaceChildren();
                list.scrollTop = 0;
                if (rows.length > 20) {
                    button(paging, 'Previous entries', () => { page -= 20; renderRows(); }).disabled = !page;
                    add(paging, 'span', ' ' + (page + 1) + '–' + Math.min(rows.length, page + 20) + ' of ' + rows.length + ' ');
                    button(paging, 'Next entries', () => { page += 20; renderRows(); }).disabled = page + 20 >= rows.length;
                    const jump = input(paging, 'Go to entry');
                    jump.type = 'number';
                    jump.min = '1';
                    jump.max = String(rows.length);
                    jump.onchange = () => { if (jump.checkValidity() && jump.value) {
                        page = 20 * Math.floor((+jump.value - 1) / 20);
                        renderRows();
                    } };
                }
                for (const [index, r] of rows.slice(page, page + 20).entries()) {
                    const { path, s } = batch[mode ? page + index : 0], line = r.line - 1, v = s.grid.rows[line];
                    const card = add(list, 'article');
                    add(card, 'strong', 'Item ' + (page + index + 1) + ' · ' + path + ' · row ' + (line + 1));
                    const inputs = add(card, 'div');
                    inputs.className = 'keys14';
                    for (const k of ['person', 'wave', 'episode', 'entry']) {
                        const x = input(inputs, k === 'episode' ? 'Episode' : k === 'person' ? 'Participant' : k === 'wave' ? 'Wave' : 'Entry', r[k] || '');
                        if (k === 'episode') {
                            x.placeholder = 'Optional';
                        }
                        x.oninput = () => { r[k] = x.value; valid = false; commit.disabled = true; check.checked = false; check.disabled = true; clearTimeout(delay); if (rows.length > 40)
                            delay = window.setTimeout(validate, 250);
                        else
                            validate(); };
                    }
                    const d = add(card, 'details');
                    add(d, 'summary', v.map(x => String(x ?? '')).join(' · ').slice(0, 85) || 'Empty');
                    for (const [j, val] of v.entries())
                        add(d, 'pre', s.grid.headers[j] + '\n' + String(val ?? ''));
                }
            }
            function suggest() {
                list.replaceChildren();
                rows = [];
                note.textContent = '';
                error.textContent = '';
                const paths = batch.map(x => x.path.split('/'));
                const expected = mode === 3 ? 3 : 1;
                const wrapper = paths.every(x => x.length === expected + 1 && x[0] === paths[0][0]);
                for (const [i, { path, s }] of batch.entries()) {
                    const parts = paths[i].slice(wrapper ? 1 : 0), stem = parts.at(-1).replace(/\.[^.]+$/, '');
                    for (const [line, v] of s.grid.rows.entries()) {
                        const get = (i) => String(v[selectors[i].selectedIndex - 1] ?? '');
                        const known = parts.length === expected;
                        const r = { person: mode ? (known ? (layout ? parts[layout.selectedIndex === 2 ? 1 : 0] : stem) : '') : get(0), wave: mode ? (layout ? (known ? parts[layout.selectedIndex === 2 ? 0 : 1] : '') : wave.value) : get(1), entry: mode ? (layout ? stem : '1') : selectors[2].selectedIndex ? get(2) : '1', path, line: line + 1 };
                        if (!mode && selectors[3].selectedIndex)
                            r.episode = get(3);
                        if (mode && existing.some(x => x.episode) && !layout)
                            r.entry = stem;
                        rows.push(r);
                    }
                }
                page = 0;
                renderRows();
                validate();
                const confidence = mode ? 'Check filename guesses · low confidence' : selectors.map((x, i) => roles[i] + (x.selectedIndex ? ' · header match' : ' · no column')).join(' / ');
                config.setAttribute('data-confidence', confidence);
                config.classList.add('hints14');
            }
            let lastWave = wave?.value;
            if (wave)
                wave.onchange = () => { if (wave.value !== lastWave) {
                    lastWave = wave.value;
                    suggest();
                } };
            for (const x of [...selectors, layout])
                if (x)
                    x.onchange = suggest;
            suggest();
        }
    }
    open(a[0]?.toLowerCase() === 'qualitative' ? 1 : 0);
}
