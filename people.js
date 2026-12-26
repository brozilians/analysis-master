import { append, latest, pack, uuid } from './domain.js';
import { archive, parseFile, maxFile } from './files.js';
import { infer, requireOK as check } from './table.js';
const kinds = ['Interview', 'Diary', 'Field notes', 'Focus group', 'Document'];
const guess = (s) => /diary|journal/i.test(s) ? kinds[1] : /notes?|observ/i.test(s) ? kinds[2] : /focus/i.test(s) ? kinds[3] : kinds[0];
const valid = (s) => !!s && s.trim() === s && s.length <= 120 && !/[\x00-\x1f\u202a-\u202e]/.test(s);
function node(p, k, t = '', cls = '') {
    const n = document.createElement(k);
    n.textContent = t;
    n.className = cls;
    p.append(n);
    return n;
}
function button(p, t, fn, cls = '') {
    const n = node(p, 'button', t, cls);
    n.type = 'button';
    n.onclick = fn;
    return n;
}
function edit(p, name, v, fn) {
    const n = node(node(p, 'label', name), 'input');
    n.value = v;
    n.oninput = () => fn(n.value);
    return n;
}
function choose(p, name, values, v, fn) {
    const n = node(node(p, 'label', name), 'select');
    n.setAttribute('aria-label', name);
    for (const x of values)
        n.add(new Option(x, x));
    n.value = v;
    n.onchange = () => fn(n.value);
    return n;
}
async function dropped(data) {
    const entries = Array.from(data.items).map(i => i.webkitGetAsEntry?.());
    const files = Array.from(data.files);
    if (!entries.some(Boolean))
        return files.map(file => ({ file, path: file.webkitRelativePath || file.name }));
    const out = [];
    let count = 0;
    async function walk(e, prefix, depth) {
        check(e && ++count <= 500 && depth <= 6, 'Unreadable item or folder too deep. Choose a smaller folder.');
        const path = prefix + e.name;
        if (e.isFile) {
            const file = await new Promise((yes, no) => e.file(yes, no));
            out.push({ file, path });
            check(out.length <= 120, 'Choose up to 120 files.');
        }
        else {
            const reader = e.createReader();
            for (;;) {
                const part = await new Promise((yes, no) => reader.readEntries(yes, no));
                if (!part.length)
                    break;
                for (const child of part)
                    await walk(child, path + '/', depth + 1);
            }
        }
    }
    for (const e of entries)
        await walk(e, '', 0);
    return out;
}
const safe = (path) => path.length <= 240 && path.split('/').every(x => x && x.trim() === x && !/^\.|[\\:\x00-\x1f\u202a-\u202e]/.test(x));
async function expand(items) {
    check(items.length > 0 && items.length <= 120, 'Choose 1–120 documents.');
    check(items.reduce((n, x) => n + x.file.size, 0) <= 2097152, 'Choose at most 2 MiB in one batch.');
    if (items.length === 1 && /\.zip$/i.test(items[0].path)) {
        const z = archive(new Uint8Array(await items[0].file.arrayBuffer()));
        items = [];
        let total = 0;
        for (const path of z.entries.keys()) {
            if (path.endsWith('/')) {
                check(safe(path.slice(0, -1)), 'Unsafe folder name.');
                continue;
            }
            check(items.length < 120 && safe(path) && /\.(txt|docx)$/i.test(path), 'ZIP must contain only safe TXT or DOCX paths and up to 120 files.');
            const data = await z.member(path);
            total += data.length;
            check(data.length <= maxFile && total <= 2097152, 'Expanded ZIP exceeds the document limits.');
            items.push({ path, file: new File([data], path.split('/').pop()) });
        }
    }
    check(items.length, 'No documents found.');
    return items.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
export function people(root, b, apply, repeated, planned, qual) {
    root.replaceChildren();
    const legacy = document.getElementById('intake');
    const form = node(root, 'fieldset'), people = [], prior = [];
    const byId = new Map();
    for (const e of b.events)
        if (e.kind === 'source' && latest(b, e.key) === e) {
            for (const r of JSON.parse(e.text).intake || []) {
                prior.push(r);
                if (!byId.has(r.person))
                    byId.set(r.person, { id: r.person, docs: [], saved: [] });
                byId.get(r.person).saved.push(r);
            }
        }
    let active = qual;
    function switchMode() {
        active = !active;
        sync();
    }
    const toggle = button(root, '', switchMode);
    root.prepend(toggle);
    function sync() {
        toggle.textContent = active ? 'Survey & other imports' : 'Add transcripts by participant';
        form.hidden = !active;
        legacy.hidden = active;
        document.getElementById('s2').classList.toggle('people15', active);
    }
    sync();
    const heading = node(form, 'div', '', 'row');
    node(heading, 'h2', 'Participants');
    const totals = node(heading, 'strong');
    totals.setAttribute('aria-live', 'polite');
    node(form, 'p', 'One card per person. Add interviews, notes or diaries to the same card.');
    const drop = node(form, 'div', '', 'pairs15');
    const pick = (p, title, caption, folder = false, target) => {
        const zone = node(p, 'div', '', 'zone15');
        if (caption)
            node(zone, 'strong', caption);
        const input = node(zone, 'input');
        input.type = 'file';
        input.hidden = true;
        input.multiple = true;
        if (folder)
            input.setAttribute('webkitdirectory', 'true');
        else
            input.accept = '.txt,.docx,.zip';
        input.onchange = () => { const items = Array.from(input.files || []).map(file => ({ path: file.webkitRelativePath || file.name, file })); input.value = ''; if (items.length)
            void load(Promise.resolve(items), target); };
        const btn = button(zone, title, () => input.click(), folder ? '' : 'primary');
        if (folder && !('webkitdirectory' in input)) {
            btn.disabled = true;
            node(zone, 'small', 'Select a ZIP via Select files.');
        }
    };
    pick(drop, 'Select files', 'One file per person');
    pick(drop, 'Select folder', 'Group by subfolder', true);
    node(form, 'small', 'Drop here or select TXT, DOCX or a ZIP on mobile. Up to 120 documents · 512 KiB each · 2 MiB total.');
    form.ondragover = e => { e.preventDefault(); e.stopPropagation(); };
    form.ondrop = e => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer && !form.disabled)
        void load(dropped(e.dataTransfer)); };
    const alert = node(form, 'p');
    alert.setAttribute('role', 'alert');
    function fail(e) { alert.textContent = String(e).replace(/^Error: /, '') + ' Nothing saved.'; alert.scrollIntoView({ block: 'nearest' }); }
    const grouping = node(form, 'div'), tools = node(form, 'div', '', 'row'), list = node(form, 'div');
    let proposal = [];
    function newPerson(id = '') { return { id, docs: [], saved: [] }; }
    function addPerson(id = '') {
        const x = newPerson(id);
        people.push(x);
        return x;
    }
    function docs() { return people.flatMap(p => p.docs); }
    function addText(person) {
        if (docs().length >= 120) {
            fail('Batch full.');
            return;
        }
        const label = 'Paste-' + uuid().slice(0, 8);
        person.docs.push({ path: label + '.txt', person: person.id, wave: '', entry: label, kind: kinds[0], paste: '' });
        render();
        list.querySelectorAll('textarea')[docs().filter(d => d.paste !== undefined).indexOf(person.docs.at(-1))]?.focus();
    }
    button(tools, 'Add person', () => { addPerson(); render(); list.querySelectorAll('.identity15 input')[people.length - 1]?.focus(); });
    button(tools, 'Paste text', () => addText(addPerson()));
    if (byId.size) {
        const names = [...byId.keys()];
        const sel = edit(tools, 'Existing participant', '', () => { });
        const suggestions = node(tools, 'datalist');
        suggestions.id = 'knownPeople';
        sel.setAttribute('list', suggestions.id);
        for (const name of names)
            node(suggestions, 'option', name).value = name;
        button(tools, 'Attach sources', () => {
            if (!byId.has(sel.value))
                return fail('Choose a participant first.');
            const id = sel.value;
            if (!people.some(p => p.id === id))
                addPerson(id);
            render();
            list.children[people.findIndex(p => p.id === id)]?.scrollIntoView({ block: 'nearest' });
        });
    }
    const discard = button(tools, 'Discard draft', () => { if (confirm('Discard all unsaved cards and files? Saved sources stay intact.')) {
        proposal = [];
        people.length = 0;
        grouping.replaceChildren();
        render();
    } });
    const bottom = node(form, 'div', '', 'foot15');
    const label = node(bottom, 'label'), ok = node(label, 'input');
    ok.type = 'checkbox';
    label.append(' I checked the people, sources and timing.');
    const save = button(bottom, 'Save reviewed sources', commit, 'primary');
    ok.onchange = () => save.disabled = !ok.checked;
    function refresh() {
        ok.checked = false;
        save.disabled = true;
        const n = docs().length;
        totals.textContent = byId.size + ' saved · ' + people.length + ' draft card' + (people.length === 1 ? '' : 's') + ' · ' + n + ' new source' + (n === 1 ? '' : 's');
        bottom.hidden = !n;
        toggle.disabled = !!people.length || !!proposal.length;
        discard.hidden = !toggle.disabled;
        root.dataset.pending = toggle.disabled ? 'yes' : 'no';
    }
    async function load(items, target) {
        if (form.disabled)
            return;
        form.disabled = true;
        toggle.disabled = true;
        root.dataset.pending = 'yes';
        alert.textContent = '';
        try {
            const files = await expand(await items);
            check(!proposal.length, 'Apply or discard the current grouping first.');
            check(files.length + docs().length <= 120, 'Batch exceeds 120 documents.');
            const next = [];
            for (const { file, path } of files) {
                check(safe(path) && /\.(txt|docx)$/i.test(path), 'Unsupported name or format · ' + path);
                const source = await parseFile(file, 'utf-8', ',', true);
                check(String(source.grid.rows[0][0]).trim(), 'Empty document · ' + path);
                const stem = file.name.replace(/\.[^.]+$/, '');
                next.push({ person: '', wave: '', entry: stem, path, kind: guess(file.name), source });
            }
            check([...docs(), ...next].reduce((n, d) => n + (d.source ? atob(d.source.bytes).length : new Blob([d.paste || '']).size), 0) <= 2097152, 'Combined batch exceeds 2 MiB.');
            if (target) {
                target.docs.push(...next);
                render();
            }
            else {
                proposal = next;
                group();
                refresh();
            }
        }
        catch (e) {
            fail(e);
        }
        finally {
            form.disabled = false;
            refresh();
        }
    }
    function group() {
        grouping.replaceChildren();
        const paths = proposal.map(d => d.path.split('/'));
        const same = paths.every(p => p[0] === paths[0][0] && p.length > 1);
        const nested = paths.some(p => p.length > 2), deep = paths.some(p => p.length > (same ? 3 : 2));
        const modes = ['One file per person', 'All files for one person', 'Participant folders', 'Participant → wave', 'Wave → participant', 'Choose folder order'];
        const panel = node(grouping, 'article');
        node(panel, 'h3', 'Check the grouping · ' + proposal.length + ' selected');
        const order = choose(panel, 'Group files', modes, deep ? 'Choose folder order' : nested ? 'Participant folders' : 'One file per person', preview);
        const single = edit(panel, 'Participant ID', same ? paths[0][0] : '', preview);
        const skip = node(node(panel, 'label'), 'input');
        skip.type = 'checkbox';
        skip.checked = same;
        skip.parentElement.append(' Ignore enclosing folder · ' + paths[0][0]);
        skip.parentElement.hidden = !same;
        skip.onchange = preview;
        const wave = edit(panel, 'Shared wave (optional)', '', preview);
        const out = node(panel, 'div');
        let groups = [];
        function preview() {
            groups = [];
            out.replaceChildren();
            const m = order.selectedIndex;
            single.parentElement.hidden = m !== 1;
            wave.parentElement.hidden = m >= 3;
            skip.parentElement.hidden = !same || m < 2;
            if (m === 5) {
                node(out, 'p', 'Choose which level names the participant and which names the wave. No files have been saved.');
                return;
            }
            const grouped = new Map();
            for (const [i, d] of proposal.entries()) {
                const parts = paths[i].slice(same && skip.checked ? 1 : 0, -1);
                const id = m === 0 ? d.entry : m === 1 ? single.value : parts[m === 4 ? 1 : 0] || '';
                const w = m < 3 ? wave.value : parts[m === 4 ? 0 : 1] || '';
                const key = m === 0 ? String(i) : id;
                if (!grouped.has(key))
                    grouped.set(key, newPerson(id));
                grouped.get(key).docs.push({ ...d, wave: w });
            }
            groups = [...grouped.values()];
            node(out, 'strong', groups.length + ' participant cards · ' + proposal.length + ' sources');
            if (m === 2 && paths.some(p => p.length > (skip.checked ? 3 : 2)))
                node(out, 'p', 'Deeper folders are kept in paths only. Choose a wave order above to map them.');
            const lines = node(out, 'div', '', 'preview15');
            for (const g of groups)
                for (const d of g.docs)
                    node(lines, 'p', d.path + ' → ' + (g.id || 'Choose ID') + (d.wave ? ' / ' + d.wave : ''));
        }
        preview();
        function close() { proposal = []; grouping.replaceChildren(); render(); }
        button(panel, 'Use this grouping', () => {
            if (!groups.length || groups.some(g => !valid(g.id) || order.selectedIndex >= 3 && g.docs.some(d => !d.wave)))
                return fail('Check the folder order, enclosing folder or participant ID.');
            people.push(...groups);
            close();
        }, 'primary');
        button(panel, 'Discard selection', close);
        panel.scrollIntoView({ block: 'nearest' });
    }
    function render() {
        list.replaceChildren();
        alert.textContent = '';
        refresh();
        for (const p of people) {
            const card = node(list, 'article');
            const title = node(card, 'div', '', 'identity15');
            const nameField = edit(title, 'Participant ID', p.id, v => { p.id = v; links(); refresh(); });
            node(title, 'strong', p.docs.length + (p.docs.length === 1 ? ' source' : ' sources'));
            button(title, 'Remove card', () => { if (!p.docs.length || confirm('Remove this unsaved card and its sources?')) {
                people.splice(people.indexOf(p), 1);
                render();
            } });
            const link = node(card, 'div');
            function links() {
                link.replaceChildren();
                p.saved = byId.get(p.id)?.saved || [];
                if (!p.saved.length)
                    return;
                for (const t of card.querySelectorAll('section details:last-child'))
                    t.open = true;
                node(link, 'small', 'Adding to existing participant · ' + p.saved.slice(0, 8).map(r => [r.episode, r.wave].filter(Boolean).join(' / ') || r.entry).join(', ') + (p.saved.length > 8 ? ' …' : ''));
            }
            links();
            for (const d of p.docs) {
                const section = node(card, 'section');
                node(section, 'strong', d.path);
                if (d.paste !== undefined) {
                    const area = node(node(section, 'label', 'Paste source text'), 'textarea');
                    area.value = d.paste;
                    area.oninput = () => { d.paste = area.value; refresh(); };
                }
                else {
                    const detail = node(section, 'details');
                    node(detail, 'summary', 'Read original text');
                    detail.ontoggle = () => { if (detail.open && !detail.querySelector('pre'))
                        node(detail, 'pre', String(d.source.grid.rows[0][0])); };
                }
                const controls = node(section, 'div', '', 'pairs15');
                choose(controls, 'Source type', kinds, d.kind, v => { d.kind = v; refresh(); });
                button(controls, 'Remove source', () => { if (!d.paste || confirm('Discard pasted text?')) {
                    p.docs.splice(p.docs.indexOf(d), 1);
                    render();
                } });
                const timing = node(section, 'details');
                timing.open = repeated || !!d.wave || !!p.saved.length;
                node(timing, 'summary', 'Wave, episode & entry');
                const pairs = [...new Map(p.saved.filter(r => r.episode).map(r => [JSON.stringify([r.episode, r.wave]), r])).values()];
                const keys = node(timing, 'div', '', 'keys14');
                const w = edit(keys, 'Wave', d.wave, v => { d.wave = v; refresh(); });
                w.placeholder = planned.join(', ');
                const episode = edit(keys, 'Episode', d.episode || '', v => { d.episode = v; refresh(); });
                if (pairs.length) {
                    const order = choose(timing, 'Copy timing from the survey', ['Select a record', ...pairs.map((r, i) => (i + 1) + ' · ' + r.episode + ' / ' + r.wave)], 'Select a record', () => {
                        const r = pairs[order.selectedIndex - 1];
                        if (r) {
                            d.wave = w.value = r.wave;
                            d.episode = episode.value = r.episode;
                            refresh();
                        }
                    });
                    timing.insertBefore(order.parentElement, keys);
                    w.addEventListener('input', () => order.selectedIndex = 0);
                    episode.addEventListener('input', () => order.selectedIndex = 0);
                    nameField.addEventListener('input', () => order.parentElement.remove());
                }
                edit(keys, 'Entry', d.entry, v => { d.entry = v; refresh(); });
            }
            const actions = node(card, 'div', '', 'row');
            button(actions, 'Add text source', () => addText(p));
            pick(actions, 'Upload files', '', false, p);
        }
    }
    async function commit() {
        if (!ok.checked || form.disabled)
            return;
        form.disabled = true;
        try {
            check(!proposal.length, 'Finish the grouping first.');
            const seen = new Set(prior.map(r => JSON.stringify([r.person, r.wave, r.entry])));
            const ids = new Set();
            let next = b, bytes = 0;
            for (const p of people) {
                check(valid(p.id) && p.docs.length, 'Each card needs a participant ID and a source.');
                check(!ids.has(p.id), 'Two cards have ID ' + p.id + '. Correct the ID or add the sources on one card.');
                ids.add(p.id);
                const episodes = new Set(p.saved.map(r => r.episode).filter(Boolean));
                for (const d of p.docs) {
                    const entry = d.episode ? JSON.stringify([d.episode, d.entry]) : d.entry;
                    check(valid(entry) && valid(d.entry) && (!d.episode || valid(d.episode)), 'Check entry or episode · ' + d.path);
                    check(!episodes.size || episodes.has(d.episode), 'Choose an existing episode for ' + p.id + ' or use guided intake for new episodes.');
                    check(!p.docs.some(x => x.episode) || d.episode, 'Complete the episode for every source on ' + p.id);
                    check(!(repeated || d.episode) || d.wave, 'Enter a wave for ' + d.path);
                    check(!d.wave || valid(d.wave), 'Check wave · ' + d.path);
                    if (episodes.size)
                        check(p.saved.some(x => x.episode === d.episode && x.wave === d.wave), 'Choose an existing episode and wave for this attachment.');
                    const key = JSON.stringify([p.id, d.wave, entry]);
                    check(!seen.has(key), 'Duplicate entry for ' + p.id + ' · ' + d.path + '. Change Entry in the timing details.');
                    seen.add(key);
                    const s = d.source || await parseFile(new File([d.paste], d.path), 'utf-8', ',', true);
                    check(String(s.grid.rows[0][0]).trim(), 'Paste some text for ' + p.id);
                    bytes += atob(s.bytes).length;
                    check(bytes <= 2097152, 'Batch exceeds 2 MiB.');
                    const row = { person: p.id, wave: d.wave, entry, path: d.path, line: 1, kind: d.kind, ...d.episode ? { episode: d.episode, item: d.entry } : {} };
                    const grid = { headers: ['Text', 'Reviewed participant', 'Reviewed wave', 'Reviewed entry', 'Wave and entry'], rows: [[s.grid.rows[0][0], p.id, d.wave, entry, JSON.stringify([d.wave, entry])]], warning: 'First field is original text. Other fields are reviewed labels.' };
                    const r = infer(grid);
                    r.person = 1;
                    r.session = 4;
                    r.columns.forEach((c, i) => c.type = i ? 'id' : 'text');
                    next = append(next, 'source', uuid(), d.path, JSON.stringify({ ...s, grid, intake: [row], batchVersion: 2 }));
                    const id = next.events.at(-1).id;
                    next = append(next, 'mapping', 'map-' + id, d.path, JSON.stringify(r), '', id);
                }
            }
            check(new Blob([await pack(next)]).size <= 8388608, 'Study would exceed 8 MiB.');
            check(form.isConnected && await apply(next), 'Unable to save. Check storage and reopen your study.');
        }
        catch (e) {
            fail(e);
        }
        finally {
            form.disabled = false;
        }
    }
    render();
    if (byId.size) {
        const history = node(form, 'details');
        node(history, 'summary', 'Saved participants · ' + byId.size);
        history.open = true;
        const page = node(history, 'div'), entries = node(history, 'div');
        function show(start) {
            page.replaceChildren();
            entries.replaceChildren();
            if (start)
                button(page, 'Previous people', () => show(start - 20));
            if (start + 20 < byId.size)
                button(page, 'More people', () => show(start + 20));
            for (const x of [...byId.values()].slice(start, start + 20)) {
                const item = node(entries, 'details');
                node(item, 'summary', x.id + ' · ' + x.saved.length + ' entries');
                item.ontoggle = () => {
                    if (item.open && !item.querySelector('p')) {
                        const lines = node(item, 'div', '', 'preview15');
                        for (const r of x.saved)
                            node(lines, 'p', [r.episode, r.wave, r.item || r.entry, r.kind, r.path].filter(Boolean).join(' · '));
                    }
                };
            }
        }
        show(0);
        button(form, 'Continue to Codebook →', () => document.getElementById('next').click());
    }
}
