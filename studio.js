import { score, agreement } from './agreement.js';
import { template, parseTemplate, blank } from './exchange.js';
import { append, pack, uuid, digest } from './domain.js';
import { roles, colors, categories, kinds, fromBook, exact, summary, value, sameDoc } from './qual.js';
import { cell, requireOK as check } from './table.js';
const el = (id) => document.getElementById(id);
function add(p, k, text = '', cls = '') {
    const n = document.createElement(k);
    n.textContent = text;
    n.className = cls;
    p.append(n);
    return n;
}
const dialog = () => el('studio');
const stage = () => el('stage');
let locked = false, tab = 'Read & code', ref, selection;
let project = '', filter = '', query = '', review = 'All decisions';
function tell(msg, bad = false) {
    const n = el('feedback');
    n.className = bad ? 'warn' : '';
    n.textContent = msg;
    if (bad)
        n.scrollIntoView({ block: 'nearest' });
}
function button(p, label, action, cls = '') {
    const n = add(p, 'button', label, cls);
    n.onclick = async () => { if (locked)
        return; try {
        tell('');
        await action();
    }
    catch (e) {
        tell(String(e), true);
    } };
    return n;
}
function input(p, label, initial = '', multi = false) {
    const l = add(p, 'label', label);
    const n = multi ? add(l, 'textarea') : add(l, 'input');
    n.value = initial;
    return n;
}
function select(p, label, choices, initial = '') {
    const l = add(p, 'label', label), n = add(l, 'select');
    n.setAttribute('aria-label', label);
    for (const [key, title] of choices)
        n.add(new Option(title, key));
    if (choices.some(a => a[0] === initial))
        n.value = initial;
    return n;
}
function group(p, heading) {
    const d = add(p, 'details');
    add(d, 'summary', heading);
    return d;
}
const byName = (a) => a.map(x => [x, x]);
const code = (e) => value(e), assign = (e) => value(e);
function tick(p, t) {
    const l = add(p, 'label'), c = add(l, 'input');
    c.type = 'checkbox';
    l.append(t);
    return c;
}
function attribution(p, v = blank()) {
    const author = input(p, 'Author or source', v.author), version = input(p, 'Template version', v.version), reference = input(p, 'Theory or reference', v.reference, true);
    return () => author.value || version.value || reference.value ? { author: author.value, version: version.value, reference: reference.value } : undefined;
}
function quote(p, a) { return add(p, 'blockquote', a.quote); }
function sourceLabel(ix, a) {
    const d = ix.resolve(a);
    const meta = a.map ? ix.src(ix.get(a.source)).intake?.[a.row] : null;
    return [d.label, d.person && 'ID ' + d.person, ...(meta ? [meta.episode, meta.wave, meta.item || meta.entry] : [d.session && 'Session ' + d.session])].filter(Boolean).join(' · ');
}
function download(name, data) {
    const n = document.createElement('a');
    n.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    n.download = name + '.json';
    n.click();
    setTimeout(() => URL.revokeObjectURL(n.href), 30000);
}
function revise(b, kind, title, payload, target = '', key = uuid()) {
    return append(b, kind, key, title, JSON.stringify(payload), '', target);
}
export function studio(book, save) {
    const ix = fromBook(book);
    const decisions = ix.list('assignment');
    if (project !== book.id || !dialog().open) {
        project = book.id;
        ref = undefined;
        selection = undefined;
        tab = 'Read & code';
        filter = query = '';
        review = 'All decisions';
    }
    el('qcount').textContent = 'Active codes · ' + ix.active().length + ' / Decisions · ' + decisions.length + ' / Themes · ' + ix.list('theme').length;
    el('coding').onclick = () => {
        ref = undefined;
        selection = undefined;
        tab = 'Read & code';
        if (dialog().parentElement === el('dock'))
            dialog().show();
        else
            dialog().showModal();
        const target = el('coding').dataset.assignment;
        const cell = el('coding').dataset.cell;
        if (cell) {
            ref = JSON.parse(cell);
            delete el('coding').dataset.cell;
        }
        delete el('coding').dataset.assignment;
        if (target) {
            const a = value(ix.get(target));
            ref = { source: a.source, map: a.map, row: a.row, col: a.col };
            selection = a;
        }
        draw();
    };
    el('manage').onclick = () => { dialog().showModal(); draw('Codebook'); };
    el('exchange13').onclick = () => { el('manage').click(); const t = stage().querySelector('details'); if (t) {
        t.open = true;
        t.scrollIntoView();
    } };
    el('decisions').onclick = () => { dialog().showModal(); draw('Memos'); };
    el('raters').onclick = () => { dialog().showModal(); draw('Compare'); compareRatings(); };
    el('cards').onclick = e => { const id = e.target.dataset.edit; if (id) {
        dialog().showModal();
        draw('Codebook');
        stage().replaceChildren();
        codebook(ix.get(id));
    } };
    el('leave').onclick = () => { if (!locked)
        dialog().close(); };
    dialog().oncancel = e => { if (locked)
        e.preventDefault(); };
    const active = ix.active();
    const label = (c) => ix.path(c.key).reverse().map(id => ix.get(id).title).join(' / ');
    const choices = active.map(e => [e.key, label(e)]).sort((a, b) => a[1].localeCompare(b[1]));
    async function commit(b, msg) {
        locked = true;
        tell('Saving locally…');
        try {
            const packed = await pack(b);
            check(new Blob([packed]).size <= 8 * 1048576 && b.events.length <= 90000, 'Coding history exceeds the safe limit. Nothing was written. Export and retain your current project.');
            check(await save(b), 'Unsaved. Return to the project for recovery options.');
            tell(msg);
        }
        finally {
            locked = false;
        }
    }
    function draw(next = tab) {
        tab = next;
        const tools = el('tools');
        tools.replaceChildren();
        stage().replaceChildren();
        tell('');
        el('studyName').textContent = ix.heads.get(book.question).title;
        for (const name of ['Read & code', 'Codebook', 'Results', 'Retrieve', 'Themes', 'Compare', 'Memos', 'Export']) {
            const btn = button(tools, name, () => draw(name));
            if (tab === name)
                btn.setAttribute('aria-current', 'page');
        }
        el('qlimit').textContent = 'Synthetic studies only · 8 MiB project ceiling for coding · ' + book.events.filter(e => kinds.includes(e.kind)).length.toLocaleString() + ' / 2,500 qualitative events · 200 active codes · unencrypted';
        dialog().scrollTop = 0;
        if (tab === 'Read & code')
            reader();
        if (tab === 'Codebook')
            codebook();
        if (tab === 'Results')
            results();
        if (tab === 'Retrieve')
            retrieve();
        if (tab === 'Themes')
            themes();
        if (tab === 'Compare')
            compare();
        if (tab === 'Memos')
            memos();
        if (tab === 'Export')
            exportsView();
    }
    function inspect(a) { ref = { source: a.source, map: a.map, row: a.row, col: a.col }; selection = a; draw('Read & code'); }
    function annotate(p, target, category = 'Annotation') {
        const box = group(p, 'Add linked memo');
        const type = select(box, 'Memo type', byName(categories), category), text = input(box, 'Researcher note', '', true);
        button(box, 'Save memo', () => commit(revise(book, 'memo', type.value, { category: type.value, body: text.value }, target), 'Memo linked to this revision.'));
    }
    function reader() {
        const docs = [...ix.list('source'), ...ix.list('note')];
        if (!docs.length) {
            add(stage(), 'h3', 'Start with a source');
            add(stage(), 'p', 'Return to your project to add a note or import a text document or table.');
            return;
        }
        function initial(s) {
            if (s.kind === 'note')
                return { source: s.id, map: '', row: 0, col: 0 };
            const map = ix.heads.get('map-' + s.id), recipe = ix.recipe(map), g = ix.src(s).grid;
            let col = g.headers.findIndex((h, i) => recipe.columns[i].type === 'text' && /comment|diary|transcript|text|response/i.test(h));
            if (col < 0)
                col = recipe.columns.findIndex(c => c.type === 'text');
            if (col < 0)
                col = 0;
            return { source: s.id, map: map.id, col, row: Math.max(0, g.rows.findIndex(r => typeof r[col] === 'string' && String(r[col]).trim())) };
        }
        if (!ref || !ix.ids.has(ref.source))
            ref = initial(docs[0]);
        const a = ref, s = ix.get(a.source);
        const revisions = book.events.filter(e => e.key === s.key);
        const nav = add(stage(), 'div', '', 'qnav');
        function move(doc) { if (locked)
            return; ref = doc; selection = undefined; readerRefresh(); }
        const doc = select(nav, 'Document', docs.map(e => {
            const r = e.kind === 'source' ? ix.src(e).intake : undefined;
            const item = r?.length === 1 ? r[0] : undefined;
            return [e.id, [item?.person, item?.episode, item?.wave, item?.kind, e.title, e.key.slice(0, 5)].filter(Boolean).join(' · ')];
        }), ix.heads.get(s.key).id);
        doc.onchange = () => move(initial(ix.get(doc.value)));
        const rev = select(nav, 'Source revision', revisions.map((e, i) => [e.id, 'v' + (i + 1) + ' · ' + e.at.slice(0, 10) + (ix.current(e) ? ' · latest' : '')]), s.id);
        rev.onchange = () => move(initial(ix.get(rev.value)));
        if (s.kind === 'source') {
            const g = ix.src(s).grid;
            const col = select(nav, 'Text field', g.headers.map((h, i) => [String(i), (i + 1) + ' · ' + h]), String(a.col));
            col.onchange = () => move({ ...a, col: +col.value });
            const row = input(nav, 'Record of ' + g.rows.length, String(a.row + 1));
            row.type = 'number';
            row.min = '1';
            row.max = String(g.rows.length);
            button(nav, 'Go', () => { check(row.checkValidity() && row.value, 'Choose a record in range.'); move({ ...a, row: +row.value - 1 }); });
            button(nav, 'Previous', () => move({ ...a, row: a.row - 1 })).disabled = a.row === 0;
            button(nav, 'Next', () => move({ ...a, row: a.row + 1 })).disabled = a.row === g.rows.length - 1;
            const search = input(nav, 'Find in column');
            button(nav, 'Find next', () => {
                check(search.value, 'Enter search text.');
                for (let i = 1; i <= g.rows.length; i++) {
                    const row = (a.row + i) % g.rows.length;
                    if (typeof g.rows[row][a.col] === 'string' && String(g.rows[row][a.col]).toLowerCase().includes(search.value.toLowerCase())) {
                        move({ ...a, row });
                        return;
                    }
                }
                tell('No match in this field.');
            });
            if (typeof g.rows[a.row][a.col] !== 'string') {
                add(stage(), 'p', 'This cell is missing or not raw text. Choose another field or record.');
                return;
            }
        }
        const d = ix.resolve(a);
        const layout = add(stage(), 'div', '', 'qsplit'), left = add(layout, 'article'), right = add(layout, 'article');
        add(left, 'h2', sourceLabel(ix, a));
        if (d.stale || d.filtered)
            add(left, 'p', 'Read only · historical source, changed mapping or filtered record.', 'warn');
        const pre = add(left, 'pre', '', 'transcript');
        pre.tabIndex = 0;
        pre.id = 'transcript';
        const here = decisions.filter(e => sameDoc(a, assign(e)));
        const start = input(left, 'Start offset', '0'), end = input(left, 'End offset', '0');
        for (const n of [start, end]) {
            n.type = 'number';
            n.min = '0';
            n.max = String(d.text.length);
            n.parentElement.className = 'offset';
        }
        const chosen = add(left, 'p', '', 'selection');
        function paint() {
            pre.replaceChildren();
            const pin = selection && sameDoc(a, selection) ? selection : undefined;
            const visible = here.filter(e => !ix.status(e).length).map(assign);
            const cuts = [...new Set([0, d.text.length, ...visible.flatMap(x => [x.start, x.end]), ...(pin ? [pin.start, pin.end] : [])])].sort((x, y) => x - y);
            for (let i = 1; i < cuts.length; i++) {
                const l = cuts[i - 1], r = cuts[i], count = visible.filter(x => x.start <= l && x.end >= r).length;
                const current = pin && pin.start <= l && pin.end >= r;
                add(pre, 'span', d.text.slice(l, r), current ? 'pinned' : count > 1 ? 'shared' : count ? 'marked' : '');
            }
            if (pin) {
                start.value = String(pin.start);
                end.value = String(pin.end);
                chosen.textContent = 'Selected [' + pin.start + ', ' + pin.end + ') · ' + pin.quote;
            }
            else
                chosen.textContent = 'Select text above or enter half-open UTF-16 offsets. Green marks show coding, amber marks show overlaps.';
        }
        function take(l, r) {
            selection = undefined;
            try {
                const q = exact(d.text, l, r);
                selection = { ...a, start: l, end: r, quote: q };
                tell('Selection verified.');
            }
            finally {
                paint();
            }
        }
        function capture() {
            const selected = window.getSelection();
            if (!selected?.rangeCount || selected.isCollapsed) {
                selection = undefined;
                paint();
                return;
            }
            const range = selected.getRangeAt(0);
            if (!pre.contains(range.startContainer) || !pre.contains(range.endContainer)) {
                selection = undefined;
                paint();
                tell('Select text within one document.', true);
                return;
            }
            const before = document.createRange();
            before.selectNodeContents(pre);
            before.setEnd(range.startContainer, range.startOffset);
            const offset = before.toString().length;
            try {
                take(offset, offset + range.toString().length);
            }
            catch (e) {
                tell(String(e), true);
            }
        }
        pre.onmouseup = capture;
        pre.ontouchend = () => setTimeout(() => { if (pre.isConnected)
            capture(); }, 100);
        start.oninput = end.oninput = () => { selection = undefined; chosen.textContent = 'Confirm offsets before coding.'; };
        button(left, 'Confirm offsets', () => take(start.valueAsNumber, end.valueAsNumber));
        paint();
        const info = group(left, 'Source provenance');
        add(info, 'code', s.id + ' · ' + s.at + ' · mapping ' + (a.map || 'none') + ' · ' + d.sha);
        annotate(left, s.id, 'Analytic memo');
        add(right, 'h2', 'Apply a code');
        const pick = select(right, 'Code', [['', 'Choose a code'], ...choices]);
        if (!choices.length) {
            pick.disabled = true;
            button(right, 'Create a code in Codebook', () => codebook());
        }
        const help = add(right, 'p');
        pick.onchange = () => { help.textContent = pick.value ? code(ix.heads.get(pick.value)).definition : ''; };
        function anchor() {
            check(selection && sameDoc(a, selection), 'Select and verify a quotation first.');
            ix.checkAnchor(selection);
            return selection;
        }
        function coded(b, codes) {
            const span = anchor();
            return revise(b, 'assignment', 'Coded excerpt', { source: a.source, map: a.map, row: a.row, col: a.col, start: span.start, end: span.end, quote: span.quote, codes, included: true, reason: 'Initial coding' }, a.source);
        }
        button(right, 'Assign code', () => {
            check(pick.value, 'Choose a code.');
            return commit(coded(book, ix.path(pick.value)), 'Code assigned. Selection retained for overlapping coding.');
        }, 'primary').disabled = d.stale || d.filtered || !choices.length;
        button(right, 'Code in vivo', () => {
            const span = anchor();
            check(span.quote.trim() && span.quote.length <= 240, 'Select a nonblank in-vivo name up to 240 units.');
            const next = revise(book, 'code', span.quote, { definition: 'In vivo · exact words of this source', include: '', exclude: '', example: span.quote, color: colors[0], parent: '', successors: [], origin: { ...a, start: span.start, end: span.end, quote: span.quote }, reason: 'In vivo' });
            return commit(coded(next, [next.events.at(-1).id]), 'In-vivo code and assignment saved together.');
        }).disabled = d.stale || d.filtered;
        button(right, 'New code', () => draw('Codebook'));
        add(right, 'h2', 'This passage · ' + here.length + ' decisions');
        for (const e of here.slice(-50).reverse())
            card(right, e, false);
        if (here.length > 50)
            add(right, 'p', 'Latest 50 shown. Retrieve lists all decisions.');
    }
    function readerRefresh() { stage().replaceChildren(); reader(); }
    function codebook(edit) {
        stage().replaceChildren();
        const split = add(stage(), 'div', '', 'qsplit'), list = add(split, 'article'), form = add(split, 'article');
        add(list, 'h2', 'Codebook · ' + active.length + ' active');
        const exchange = group(list, 'Reuse a codebook');
        add(exchange, 'p', 'Version 2 shares active definitions, rules, hierarchy and provenance. Check names, in-vivo wording and references before sharing. No assignments, origins or decision history.');
        const examples = tick(exchange, 'Include examples'), includeThemes = tick(exchange, 'Include themes and code groupings');
        button(exchange, 'Export template', () => {
            check(active.length, 'Create a code first.');
            download('codebook-template', template(ix, examples.checked, includeThemes.checked));
        });
        const file = input(exchange, 'Template file');
        file.type = 'file';
        file.accept = '.json';
        const preview = add(exchange, 'div');
        file.onchange = () => preview.replaceChildren();
        button(exchange, 'Import template', async () => {
            preview.replaceChildren();
            const picked = file.files?.[0];
            check(picked && picked.size <= 262144, 'Choose a template up to 256 KiB.');
            const raw = new TextDecoder('utf-8', { fatal: true }).decode(await picked.arrayBuffer());
            const data = parseTemplate(raw, ix), hash = await digest(raw);
            if (!file.isConnected || file.files?.[0] !== picked)
                return;
            const keys = data.codes.map(() => uuid()), topics = data.themes.map(() => uuid());
            let b = book;
            const reason = 'Imported · ' + data.format + ' · SHA-256 ' + hash;
            data.themes.forEach((t, i) => {
                b = revise(b, 'theme', t.title, { description: t.description, provenance: t.provenance, reason, links: [] }, '', topics[i]);
            });
            data.codes.forEach((c, i) => {
                b = revise(b, 'code', c.title, { definition: c.definition, include: c.include, exclude: c.exclude, color: c.color, parent: keys[c.parent] || '', example: c.example, origin: null, successors: [], reason, framework: topics[c.theme] || '', provenance: c.provenance }, '', keys[i]);
            });
            await pack(b);
            if (!file.isConnected || file.files?.[0] !== picked)
                return;
            preview.replaceChildren();
            const heading = add(preview, 'h3', 'Review · ' + keys.length + ' codes and ' + topics.length + ' themes');
            heading.tabIndex = -1;
            add(preview, 'p', data.format + ' · New identities only. Themes start without evidence. Review each definition and its source.');
            for (const t of data.themes) {
                const d = group(preview, 'Theme · ' + t.title);
                add(d, 'p', t.description);
                add(d, 'pre', JSON.stringify(t.provenance, null, 2));
            }
            for (const c of data.codes) {
                const d = group(preview, c.title + ' · ' + (data.themes[c.theme]?.title || 'No theme'));
                add(d, 'p', c.definition);
                for (const [field, text] of [['Parent', data.codes[c.parent]?.title], ['Include', c.include], ['Exclude', c.exclude], ['Example', c.example], ['Color', c.color]])
                    if (text)
                        add(d, 'p', field + ' · ' + text);
                add(d, 'pre', JSON.stringify(c.provenance, null, 2));
            }
            const accept = tick(preview, 'I reviewed the template and have permission to reuse it.');
            button(preview, 'Apply reviewed template', async () => {
                check(accept.checked && file.files?.[0] === picked, 'Review the selected template first.');
                await commit(b, 'Codebook imported with new identities.');
            }, 'primary');
            button(preview, 'Cancel import', () => { preview.replaceChildren(); file.value = ''; file.focus(); });
            heading.focus();
        });
        exchange.append(preview);
        for (const [k, name] of choices) {
            const e = ix.heads.get(k), v = code(e);
            const box = add(list, 'section', '', 'item ' + v.color);
            button(box, name, () => codebook(e));
            add(box, 'p', v.definition);
            if (v.framework)
                add(box, 'p', 'Framework · ' + ix.heads.get(v.framework).title);
            if (v.origin)
                button(box, 'View in-vivo origin', () => inspect(v.origin));
            const h = group(box, 'Version history');
            for (const version of book.events.filter(x => x.key === k).reverse()) {
                add(h, 'p', version.at + ' · ' + version.title + ' · ' + code(version).reason);
                add(h, 'pre', JSON.stringify(code(version), null, 2));
            }
        }
        const retired = group(list, 'Retired codes and successors');
        for (const c of ix.list('code').filter(c => code(c).successors.length))
            add(retired, 'p', c.title + ' → ' + code(c).successors.map(k => ix.heads.get(k).title).join(' / ') + ' · ' + code(c).reason);
        add(form, 'h2', edit ? 'Edit code · ' + edit.title : 'Create a code');
        const v = edit ? code(edit) : undefined;
        const name = input(form, 'Code name', edit?.title), parent = select(form, 'Parent', [['', 'Top level'], ...choices.filter(([k]) => k !== edit?.key)], v?.parent);
        const definition = input(form, 'Definition', v?.definition, true);
        const include = input(form, 'Include when', v?.include), exclude = input(form, 'Exclude when', v?.exclude);
        const example = input(form, 'Example', v?.example, true);
        const color = select(form, 'Color', byName(colors), v?.color);
        const reason = input(form, 'Decision reason', edit ? '' : 'Initial definition');
        const extra = group(form, 'Theme grouping and provenance'), meta = attribution(extra, v?.provenance);
        const framework = select(extra, 'Framework theme', [['', 'No theme'], ...ix.list('theme').map(t => [t.key, t.title])], v?.framework);
        add(extra, 'p', 'A grouping is a template label only. Link evidence separately in Themes.');
        function data() {
            return { provenance: meta(), framework: framework.value || undefined, definition: definition.value, include: include.value, exclude: exclude.value, example: example.value, color: color.value, parent: parent.value, successors: [], origin: v?.origin || null, reason: reason.value };
        }
        button(form, edit ? 'Save code revision' : 'Create code', () => commit(revise(book, 'code', name.value.trim(), data(), '', edit?.key), 'Code saved. Earlier assignments keep their original definition.'), 'primary');
        if (edit && v) {
            button(form, 'Cancel edit', () => codebook());
            const retire = group(form, 'Merge or split this code');
            add(retire, 'p', 'For a leaf code only. Retire the saved version and record its successors. Previous coding becomes stale. Reassign each excerpt explicitly in Retrieve. Unsaved edits above are ignored except the decision reason.');
            const target = select(retire, 'Merge into', [['', 'Choose another code'], ...choices.filter(([k]) => k !== edit.key)]);
            function end(b, successors) {
                return commit(revise(b, 'code', edit.title, { ...v, successors, reason: reason.value }, '', edit.key), 'Retired. Review earlier assignments in Retrieve.');
            }
            button(retire, 'Merge into selected', () => { check(target.value, 'Choose a target.'); return end(book, [target.value]); });
            if (target.options.length < 2) {
                target.disabled = true;
                target.parentElement.nextElementSibling.disabled = true;
                add(retire, 'p', 'Create another code before merging.');
            }
            const names = [1, 2].map(i => [input(retire, 'New name ' + i), input(retire, 'New definition ' + i)]);
            button(retire, 'Split into two', () => {
                let b = book;
                const children = names.map(([n, def]) => {
                    b = revise(b, 'code', n.value.trim(), { ...v, origin: null, definition: def.value, reason: 'Split from ' + edit.title + ' · ' + reason.value });
                    return b.events.at(-1).key;
                });
                return end(b, children);
            });
        }
        if (edit)
            name.focus();
    }
    function card(p, e, editable = true) {
        const a = assign(e), old = ix.get(a.codes[0]), issues = ix.status(e);
        const b = add(p, 'section', '', 'item ' + code(old).color);
        add(b, 'b', old.title);
        add(b, 'span', issues.length ? ' · ' + issues.join(' · ') : ' · Included', issues.length ? 'warn' : '');
        quote(b, a);
        add(b, 'p', sourceLabel(ix, a) + ' · [' + a.start + ', ' + a.end + ')');
        button(b, 'View source', () => inspect(a));
        if (!editable)
            return;
        const past = group(b, 'Interpretation and history');
        add(past, 'p', 'Pinned definition · ' + code(old).definition);
        for (const r of book.events.filter(x => x.key === e.key).reverse()) {
            const x = assign(r);
            add(past, 'p', r.at + ' · ' + ix.get(x.codes[0]).title + ' · ' + (x.included ? 'included' : 'excluded') + ' · ' + x.reason);
        }
        const d = ix.resolve(a);
        if (!d.stale && !d.filtered && choices.length) {
            const edit = group(b, 'Review decision');
            const sel = select(edit, 'Reviewed code', [['', 'Choose a successor'], ...choices], old.key);
            const included = select(edit, 'Disposition', byName(['Include', 'Exclude']), a.included ? 'Include' : 'Exclude');
            const why = input(edit, 'Reason');
            button(edit, 'Save decision', () => {
                check(sel.value, 'Choose an active code.');
                return commit(revise(book, 'assignment', 'Coding review', { ...a, codes: ix.path(sel.value), reason: why.value, included: included.value === 'Include' }, a.source, e.key), 'Decision saved. Related theme links require review.');
            });
        }
        else
            add(b, 'p', 'Historical or filtered evidence stays pinned. Select current source text to code again.');
        annotate(b, e.id);
    }
    function retrieve() {
        add(stage(), 'h2', 'Retrieve coded evidence');
        const bar = add(stage(), 'div', '', 'qnav');
        const text = input(bar, 'Search quote, source or ID', query);
        const codes = [...new Map(decisions.map(e => { const c = ix.get(assign(e).codes[0]); return [c.key, [c.key, c.title]]; })).values()];
        const sel = select(bar, 'Direct code', [['', 'All codes'], ...codes], filter);
        const state = select(bar, 'Status', byName(['All decisions', 'Included', 'Excluded', 'Needs review']), review);
        const found = add(stage(), 'div');
        function render(limit = 25) {
            found.replaceChildren();
            filter = sel.value;
            query = text.value;
            review = state.value;
            const matches = decisions.filter(e => {
                const a = assign(e), status = ix.status(e), c = ix.get(a.codes[0]);
                return (!filter || filter === c.key) &&
                    (review === 'All decisions' || review === 'Included' && !status.length || review === 'Excluded' && !a.included || review === 'Needs review' && status.some(s => s !== 'excluded')) &&
                    [a.quote, sourceLabel(ix, a), c.title, a.reason].join(' ').toLowerCase().includes(query.toLowerCase());
            });
            add(found, 'p', matches.length + ' of ' + decisions.length + ' latest decisions').role = 'status';
            for (const e of matches.slice(0, limit))
                card(found, e);
            if (matches.length > limit)
                button(found, 'Show more', () => render(limit + 25));
        }
        text.oninput = sel.onchange = state.onchange = () => render();
        render();
    }
    function themes(edit) {
        stage().replaceChildren();
        const layout = add(stage(), 'div', '', 'qsplit'), list = add(layout, 'article'), form = add(layout, 'article');
        add(list, 'h2', 'Themes · ' + ix.list('theme').length);
        for (const t of ix.list('theme')) {
            const v = value(t), box = add(list, 'section', '', 'item');
            button(box, t.title, () => themes(t));
            add(box, 'p', v.description);
            if (ix.status(t).length)
                add(box, 'p', 'Stale evidence · review before interpretation', 'warn');
            if (!v.links.some(l => l.stance === 'Contrary' && !ix.status(ix.get(l.assignment)).length))
                add(box, 'p', 'No current contrary evidence linked. Review negative cases.', 'warn');
            for (const l of v.links) {
                const e = ix.get(l.assignment), a = assign(e);
                add(box, 'b', l.stance + ' · ' + ix.get(a.codes[0]).title + ' ' + ix.status(e).join(', '));
                quote(box, a);
                button(box, 'Inspect evidence', () => inspect(a));
            }
            annotate(box, t.id, 'Negative case');
            const h = group(box, 'Decision history');
            for (const x of book.events.filter(e => e.key === t.key))
                add(h, 'p', x.at + ' · ' + x.title + ' · ' + value(x).reason);
        }
        const prior = edit ? value(edit) : undefined;
        add(form, 'h2', edit ? 'Revise theme' : 'Develop a theme');
        const name = input(form, 'Theme name', edit?.title), description = input(form, 'Interpretation', prior?.description, true);
        const meta = attribution(group(form, 'Theme provenance'), prior?.provenance);
        const reason = input(form, 'Decision and counterevidence review', '', true);
        add(form, 'p', 'Only current, included assignments are selectable. Saving a revision omits stale links. Earlier versions remain in history.');
        const options = add(form, 'div', '', 'evidenceList');
        const links = decisions.filter(e => !ix.status(e).length).map(e => {
            const a = assign(e), box = add(options, 'div', '', 'item');
            quote(box, a);
            const sel = select(box, ix.get(a.codes[0]).title + ' · ' + sourceLabel(ix, a), [['', 'Unlinked'], ...byName(roles)], prior?.links.find(l => l.assignment === e.id)?.stance);
            return { id: e.id, sel };
        });
        button(form, edit ? 'Save theme revision' : 'Create theme', () => {
            const data = { provenance: meta(), description: description.value, reason: reason.value, links: links.filter(l => l.sel.value).map(l => ({ assignment: l.id, stance: l.sel.value })) };
            return commit(revise(book, 'theme', name.value.trim(), data, '', edit?.key), 'Theme and evidence decisions recorded.');
        }, 'primary');
        if (edit)
            button(form, 'Cancel edit', () => themes());
    }
    function compareRatings() {
        stage().replaceChildren();
        const root = add(stage(), 'article', '', 'agreement');
        button(root, 'Back to comparisons', () => draw('Compare'));
        add(root, 'h2', 'Two-rater agreement');
        add(root, 'p', 'Use only for independent nominal decisions under a shared codebook and fixed units. Reflexive thematic analysis does not require agreement. Use memos to explore differing interpretations.');
        independent(root);
        add(root, 'h3', 'Already rated a table?');
        const help = group(root, 'Prepare the ratings table');
        add(help, 'p', 'Import one row per agreed unit in Data sources. Use distinct text fields for unit ID, verbatim text and each rater. Use exact active code titles, UNCODED for an explicit absence, or an empty cell for missing. Never align different extracts by position. Try fixtures/ratings.csv with fixtures/framework.json.');
        const history = ix.list('agreement').reverse();
        if (history.length) {
            const list = group(root, 'Saved comparisons · ' + history.length);
            for (const e of history) {
                const p = value(e);
                const past = fromBook({ ...book, events: book.events.slice(0, book.events.indexOf(e)) });
                const stale = !ix.current(ix.get(p.source)) || !ix.current(ix.get(p.mapping)) || JSON.stringify(p.codes) !== JSON.stringify(active.map(c => c.id)) || active.some(c => ix.status(c).length);
                button(list, (stale ? 'Historical · ' : '') + e.title + ' · ' + e.id.slice(0, 8), () => show(agreement(past, p), e, stale));
            }
        }
        const form = add(root, 'section'), view = add(root, 'section');
        const sources = ix.list('source');
        if (!active.length || !sources.length) {
            add(form, 'p', 'First create or reuse a codebook and import a common ratings table.');
            return;
        }
        const source = select(form, 'Ratings table', sources.map(e => [e.id, e.title + ' · ' + e.id.slice(0, 8)]), sources.find(e => ix.src(e).grid.headers.includes('unit_id'))?.id);
        const controls = add(form, 'div');
        function setup() {
            controls.replaceChildren();
            view.replaceChildren();
            const m = ix.heads.get('map-' + source.value), r = ix.recipe(m);
            const nav = add(controls, 'div', '', 'qnav');
            const opts = r.columns.map((c, i) => [String(i), c.label]);
            const pick = (name, key) => select(nav, name, [['', 'Choose field'], ...opts], opts.find(x => x[1] === key)?.[0]);
            const unit = pick('Common unit ID', 'unit_id'), text = pick('Unit text', 'text'), a = pick('First rating', 'rater_a'), b = pick('Second rating', 'rater_b');
            const labels = add(controls, 'div', '', 'qnav');
            const first = input(labels, 'First rater alias'), second = input(labels, 'Second rater alias');
            const confirm = tick(controls, 'Two distinct raters independently rated these same units with this codebook.');
            controls.oninput = e => { if (e.target !== confirm)
                confirm.checked = false; };
            button(controls, 'Compare ratings', () => {
                check(confirm.checked && [unit, text, a, b].every(x => x.value !== ''), 'Choose all fields and confirm the common units.');
                const p = { version: 1, source: source.value, mapping: m.id, unit: +unit.value, text: +text.value, a: +a.value, b: +b.value, first: first.value.trim(), second: second.value.trim(), confirmed: true, codes: active.map(c => c.id) };
                show(agreement(ix, p));
            }, 'primary');
        }
        source.onchange = setup;
        setup();
        function show(data, saved, stale = false) {
            form.hidden = true;
            view.replaceChildren();
            const p = data.settings, x = data.results;
            const h = add(view, 'h3', (saved ? (stale ? 'Historical' : 'Saved') + ' · ' : '') + p.first + ' and ' + p.second);
            h.tabIndex = -1;
            if (stale)
                add(view, 'p', 'Source, mapping or codebook changed. These are original revisions.', 'warn');
            const cards = add(view, 'div', '', 'agreementGrid');
            for (const [name, result] of [['Paired units', x.n + ' / ' + x.total], ['Raw agreement', x.observed === null ? 'Undefined' : (100 * x.observed).toFixed(1) + '%'], ['Cohen’s κ', x.kappa === null ? 'Undefined' : String(Number(x.kappa.toFixed(4)))]]) {
                const card = add(cards, 'div');
                add(card, 'span', name);
                add(card, 'strong', result);
            }
            add(view, 'p', x.matches + ' matches · ' + (x.n - x.matches) + ' differences · ' + (x.total - x.n) + ' incomplete · ' + data.filtered.length + ' filtered');
            add(view, 'p', 'Missing ratings · ' + p.first + ' ' + x.missingA + ' / ' + p.second + ' ' + x.missingB + ' / both ' + x.bothMissing + '. UNCODED counts as a decision.');
            if (!x.n)
                add(view, 'p', 'No complete pairs. Both measures are undefined.', 'warn');
            else {
                add(view, 'p', 'Expected agreement from marginal frequencies · ' + (100 * x.expected).toFixed(1) + '%. Kappa is sensitive to prevalence and does not establish validity.');
                if (x.kappa === null)
                    add(view, 'p', 'Kappa is undefined because expected agreement is 100%.', 'warn');
                const box = add(view, 'div', '', 'scroll');
                box.tabIndex = 0;
                const t = add(box, 'table');
                add(t, 'caption', 'Paired units · rows ' + p.first + ', columns ' + p.second);
                const hd = add(add(t, 'thead'), 'tr');
                add(hd, 'th', 'Code');
                for (const c of x.categories)
                    add(hd, 'th', c).scope = 'col';
                const body = add(t, 'tbody');
                x.matrix.forEach((row, i) => {
                    const tr = add(body, 'tr');
                    add(tr, 'th', x.categories[i]).scope = 'row';
                    row.forEach((count, j) => add(tr, 'td', String(count), i === j ? 'matchCell' : ''));
                });
            }
            const audit = group(view, 'Inspect units and exact evidence');
            add(audit, 'p', 'Source ' + p.source + ' · mapping ' + p.mapping);
            const filter = select(audit, 'Unit subset', byName(['All units', 'Differences', 'Incomplete']));
            const rows = add(audit, 'div', '', 'scroll');
            rows.tabIndex = 0;
            function render() {
                rows.replaceChildren();
                for (const row of data.rows) {
                    const [a, b] = row.pair;
                    if (filter.value === 'Differences' && (!a || !b || a === b) || filter.value === 'Incomplete' && a && b)
                        continue;
                    const line = add(rows, 'div', '', 'item');
                    add(line, 'b', row.unit + ' · record ' + row.record + ' · ' + (a ?? 'Missing') + ' / ' + (b ?? 'Missing'));
                    add(line, 'blockquote', row.text);
                    if (saved && a && b && a !== b) {
                        const link = 'Agreement ' + saved.id + ' / record ' + row.record + ' / ' + row.unit + ' · ';
                        const box = group(line, 'Reconcile this difference');
                        for (const m of ix.list('memo').filter(x => x.target === p.source && value(x).body.startsWith(link)))
                            add(box, 'p', value(m).body.slice(link.length));
                        if (!stale) {
                            const reason = input(box, 'Resolution and rationale · original ratings remain unchanged', '', true);
                            button(box, 'Record decision', () => { check(reason.value.trim(), 'Enter the decision and reason.'); return commit(revise(book, 'memo', 'Decision', { category: 'Decision', body: link + reason.value }, p.source), 'Resolution recorded in decision memos.'); });
                        }
                    }
                }
            }
            filter.onchange = render;
            render();
            button(view, 'Change comparison', () => { view.replaceChildren(); form.hidden = false; setup(); source.focus(); });
            if (!saved)
                button(view, 'Save comparison', () => commit(revise(book, 'agreement', p.first + ' / ' + p.second, p, p.mapping), 'Agreement saved. Reopen under Compare.'), 'primary');
            button(view, 'Export agreement', () => download('agreement', { project: book.id, revision: saved?.id, stale, ...data, codebook: p.codes.map(id => ({ id, title: ix.get(id).title })) }));
            add(view, 'p', 'Export includes aliases, unit IDs and verbatim source text. Keep it private.');
            h.focus();
        }
    }
    function evidence() {
        return decisions.filter(e => !ix.status(e).length).map(e => {
            const a = assign(e), d = ix.resolve(a);
            const meta = a.map ? (ix.src(ix.get(a.source)).intake?.[a.row]) : null;
            return { a, id: e.id, c: a.codes[0], who: d.person.trim() ? d.person : '', wave: String(meta?.wave || ''), where: [d.label, meta?.episode, meta?.wave, meta?.item || meta?.entry, '[' + a.start + ', ' + a.end + ')'].filter(Boolean).join(' · ') };
        });
    }
    function results() {
        const root = stage(), items = evidence(), waves = new Set(), people = new Set();
        const observations = [];
        for (const s of ix.list('source')) {
            const m = ix.heads.get('map-' + s.id), r = ix.recipe(m), data = ix.src(s);
            if (r.person < 0)
                continue;
            const cols = r.columns.flatMap((c, j) => c.type === 'text' && j !== r.person && j !== r.session ? [j] : []);
            data.grid.rows.forEach((row, i) => {
                const read = (j) => cell(row[j], r.columns[j], r.decimal).value;
                const who = String(read(r.person) ?? ''), f = r.filter;
                if (!who.trim() || f && (read(f.field) === null || String(read(f.field)) !== f.equals))
                    return;
                const wave = String(data.intake?.[i]?.wave || '');
                people.add(who);
                if (wave)
                    waves.add(wave);
                observations.push({ who, wave, text: cols.some(j => typeof row[j] === 'string' && String(row[j]).trim() !== '') });
            });
        }
        add(root, 'h2', 'Where does the evidence appear?');
        const bar = add(root, 'div', '', 'row'), wave = select(bar, 'Wave', [['', 'All waves'], ...byName([...waves])]);
        const person = select(bar, 'Participant', [['', 'All participants'], ...byName([...people])]);
        const focus = select(bar, 'Direct code', [['', 'All codes'], ...active.map(e => [e.id, label(e)])]);
        const view = add(root, 'div'), passages = add(root, 'div');
        function render() {
            view.replaceChildren();
            const rows = items.filter(x => (!wave.value || x.wave === wave.value) && (!person.value || person.value === x.who));
            const obs = observations.filter(x => !wave.value || x.wave === wave.value);
            const codes = active.filter(e => !focus.value || focus.value === e.id);
            const filtered = rows.filter(x => !focus.value || x.c === focus.value);
            const ids = [...people].filter(x => !person.value || person.value === x);
            function show(list, title, move = true) {
                passages.replaceChildren();
                const h = add(passages, 'h3', title + ' · ' + list.length + ' assignments');
                h.tabIndex = -1;
                if (!list.length)
                    add(passages, 'p', 'No current coding in this selection. Choose Read & code to assign passages.');
                if (move)
                    h.focus();
                let start = 0;
                function page() {
                    for (const x of list.slice(start, start + 20)) {
                        const box = add(passages, 'article');
                        add(box, 'strong', (x.who || 'No participant ID') + ' · ' + label(ix.get(x.c)));
                        add(box, 'p', x.where);
                        quote(box, x.a);
                        button(box, 'Open in transcript', () => inspect(x.a));
                    }
                    start += 20;
                    if (start < list.length) {
                        const more = button(passages, 'Show more passages', () => { more.remove(); page(); });
                    }
                }
                page();
            }
            add(view, 'p', filtered.length + ' of ' + rows.length + ' current assignments in scope · ' + new Set(filtered.map(x => x.who).filter(Boolean)).size + ' identified participants · ' + (decisions.length - items.length) + ' stale or excluded across the project.');
            add(view, 'p', 'Each direct assignment counts once, including overlaps. No parent totals. Frequency does not establish importance. Unidentified passages appear below only.');
            const strip = add(view, 'div', '', 'row');
            for (const c of codes) {
                const matches = rows.filter(x => x.c === c.id);
                button(strip, c.title + ' · ' + matches.length, () => show(matches, label(c)));
            }
            add(view, 'h3', 'Participants × codes');
            add(view, 'p', '— No nonblank mapped text observed in this wave. 0 Text present without this code, possibly unread. Select a count to inspect it. Rows follow first appearance across imported sources.');
            const area = add(view, 'div', '', 'scroll');
            area.tabIndex = 0;
            const table = add(area, 'table'), tr = add(table, 'tr');
            for (const t of ['Participant', ...codes.map(e => e.title)])
                add(tr, 'th', t);
            const seen = new Set(), trend = group(view, 'Code discovery in row order');
            add(trend, 'p', 'First appearance of direct codes in the displayed participant order. Order affects the result. This cannot establish theoretical saturation.');
            const present = new Set(obs.filter(o => o.text).map(o => o.who));
            let i = 0;
            function next() {
                const end = Math.min(i + Math.min(40, Math.floor(2000 / Math.max(1, codes.length))), ids.length);
                for (; i < end; i++) {
                    const id = ids[i], line = add(table, 'tr'), mine = filtered.filter(x => x.who === id);
                    add(line, 'th', id).scope = 'row';
                    for (const c of codes) {
                        const matches = mine.filter(x => x.c === c.id), td = add(line, 'td');
                        if (matches.length)
                            button(td, String(matches.length), () => show(matches, id + ' · ' + label(c))).setAttribute('aria-label', id + ' · ' + c.title + ' · ' + matches.length);
                        else
                            td.textContent = present.has(id) || mine.length ? '0' : '—';
                    }
                    const fresh = mine.filter(x => !seen.has(x.c));
                    for (const x of fresh)
                        seen.add(x.c);
                    if (fresh.length)
                        button(trend, id + ' · ' + new Set(fresh.map(x => x.c)).size + ' new · ' + seen.size + ' / ' + codes.length + ' cumulative', () => show(fresh, id + ' · newly observed codes'));
                    else
                        add(trend, 'p', id + ' · ' + (present.has(id) ? '0 new' : 'no text') + ' · ' + seen.size + ' / ' + codes.length);
                }
                more.hidden = i >= ids.length;
            }
            const more = button(view, 'More participants', next);
            next();
            if (!ids.length)
                add(view, 'p', 'No participant IDs mapped. Inspect the source passages below or review the participant field in Load data.');
            const themes = group(view, 'Theme evidence · ' + ix.list('theme').length);
            for (const t of ix.list('theme')) {
                add(themes, 'h3', t.title + (ix.status(t).length ? ' · review changes' : ''));
                for (const role of roles) {
                    const links = value(t).links.filter(l => l.stance === role);
                    const found = filtered.filter(x => links.some(l => l.assignment === x.id));
                    button(themes, role + ' · ' + found.length, () => show(found, t.title + ' · ' + role));
                }
            }
            const pairs = group(view, 'Codes on the same passage');
            add(pairs, 'p', 'Same source revision, row, field and exact boundaries. Each span counts once per pair. Includes partners of the selected code.');
            const spans = new Map(), both = new Map();
            for (const x of rows) {
                const a = x.a, k = JSON.stringify([a.source, a.map, a.row, a.col, a.start, a.end]);
                if (!spans.has(k))
                    spans.set(k, []);
                spans.get(k).push(x);
            }
            for (const span of spans.values()) {
                const keys = [...new Set(span.map(x => x.c))].sort();
                for (const [j, k] of keys.entries())
                    for (const l of keys.slice(j + 1)) {
                        if (focus.value && ![k, l].includes(focus.value))
                            continue;
                        const pair = k + '|' + l;
                        if (!both.has(pair))
                            both.set(pair, []);
                        both.get(pair).push(span);
                    }
            }
            if (!both.size)
                add(pairs, 'p', 'No shared spans.');
            for (const [key, sets] of [...both].sort((a, b) => b[1].length - a[1].length).slice(0, 50)) {
                const keys = key.split('|'), title = keys.map(k => ix.get(k).title).join(' × ');
                button(pairs, title + ' · ' + sets.length + ' / ' + spans.size + ' coded spans', () => show(sets.flat().filter(x => keys.includes(x.c)), title));
            }
            if (both.size > 50)
                add(pairs, 'p', 'Top 50 pairs shown. Filter by code to narrow.');
            show(filtered, 'Passages', false);
        }
        wave.onchange = person.onchange = focus.onchange = render;
        render();
    }
    function independent(root) {
        const panel = add(root, 'section', '', 'review16');
        add(panel, 'h3', 'Review the same passages independently');
        add(panel, 'p', 'Give each coder a copy of the same synthetic project backup. Each chooses one direct code per fixed span and downloads a separate rating file. Compare both files here. The screen hides previous labels during rating. Anyone with project access can inspect prior coding. Independence requires separate work.');
        const unique = new Map();
        for (const { a } of evidence()) {
            const { source, map, row, col, start, end, quote } = a;
            unique.set(JSON.stringify([source, map, row, col, start, end]), { source, map, row, col, start, end, quote });
        }
        const units = [...unique.values()], codes = active.map(e => e.id);
        add(panel, 'p', units.length + ' shared units · ' + codes.length + ' code revisions · current included spans only. Identical boundaries collapse. This checks classification on selected excerpts, not segmentation or uncoded material.');
        if (!units.length || !codes.length || units.length > 200 || active.some(c => ix.status(c).length)) {
            add(panel, 'p', 'Use 1–200 distinct current passages and a current codebook. For other units use the table below.');
            return;
        }
        const spec = { format: 'AM-ratings-1', project: book.id, codes, units }, fingerprint = digest(JSON.stringify(spec));
        const options = [['', 'Unreviewed'], ['-', 'Skip · missing'], ['UNCODED', 'Reviewed · no code'], ...active.map(c => [c.id, label(c)])];
        const name = (id) => options.find(x => x[0] === id)[1];
        const list = group(panel, 'Check units and codebook revisions');
        for (const c of active)
            add(list, 'p', label(c) + ' · ' + c.id);
        units.forEach((a, i) => add(list, 'p', (i + 1) + ' · ' + sourceLabel(ix, a) + ' · ' + a.start + '–' + a.end + ' · ' + a.quote.slice(0, 120)));
        button(panel, 'Rate independently', () => {
            const screen = add(document.body, 'dialog', '', 'rate16');
            screen.onclose = () => screen.remove();
            screen.showModal();
            const alias = input(screen, 'Coder alias'), answers = units.map(() => ''), box = add(screen, 'div');
            let i = 0;
            function paint() {
                box.replaceChildren();
                const a = units[i];
                add(box, 'h2', 'Passage ' + (i + 1) + ' of ' + units.length);
                add(box, 'p', answers.filter(Boolean).length + ' completed including skips · close discards unsaved ratings.');
                quote(box, a);
                const pick = select(box, 'Your rating', options, answers[i]), hint = add(box, 'p');
                function update() {
                    answers[i] = pick.value;
                    hint.textContent = codes.includes(pick.value) ? code(ix.get(pick.value)).definition : '';
                    done.disabled = !answers.every(Boolean) || !alias.value.trim() || alias.value.length > 80;
                    next.disabled = !answers[i] || i === units.length - 1;
                    box.querySelector('p').textContent = answers.filter(Boolean).length + ' completed including skips · close discards unsaved ratings.';
                }
                const prev = button(box, 'Previous unit', () => { i--; paint(); });
                prev.disabled = !i;
                const next = button(box, 'Next unit', () => { i++; paint(); });
                const done = button(box, 'Download my ratings', async () => {
                    const file = { fingerprint: await fingerprint, alias: alias.value.trim(), answers };
                    download('ratings-' + uuid(), file);
                    screen.close();
                }, 'primary');
                pick.onchange = alias.oninput = update;
                update();
                if (alias.value)
                    pick.focus();
            }
            paint();
            button(screen, 'Discard and close', () => screen.close());
        }, 'primary');
        function file(title) {
            const l = add(panel, 'label', title), f = add(l, 'input');
            f.type = 'file';
            f.accept = '.json';
            f.onchange = () => out.replaceChildren();
            return f;
        }
        const first = file('First rating file'), second = file('Second rating file');
        const confirm = tick(panel, 'These two people rated independently before discussing their decisions.');
        confirm.onchange = () => out.replaceChildren();
        async function read(f) {
            const blob = f.files?.[0];
            check(blob && blob.size <= 100000, 'Choose a completed rating file under 100 KB for each coder.');
            const { fingerprint: key, alias, answers } = JSON.parse(await blob.text());
            check(key === await fingerprint, 'Different project, passages or codebook. Use the same backup for both coders.');
            check(typeof alias === 'string' && alias.trim() && alias.length <= 80 && Array.isArray(answers) && answers.length === units.length && answers.every(x => x && options.some(o => o[0] === x)), 'Unknown or unfinished ratings. Complete each unit or explicitly skip it.');
            return { alias: alias.trim(), answers: answers };
        }
        button(panel, 'Reveal differences', async () => {
            out.replaceChildren();
            check(confirm.checked, 'Confirm independent work before comparing.');
            const files = [first.files?.[0], second.files?.[0]];
            const [a, b] = await Promise.all([read(first), read(second)]);
            check(a.alias.normalize('NFKC').toLowerCase() !== b.alias.normalize('NFKC').toLowerCase(), 'Choose different coders.');
            const pairs = a.answers.map((x, i) => [x === '-' ? null : x, b.answers[i] === '-' ? null : b.answers[i]]);
            const x = score(pairs), key = await fingerprint;
            check(confirm.checked && files[0] === first.files?.[0] && files[1] === second.files?.[0], 'Files changed. Compare again.');
            add(out, 'h3', x.n + ' / ' + x.total + ' paired · ' + x.matches + ' matches · κ ' + (x.kappa === null ? 'undefined' : x.kappa.toFixed(3)));
            add(out, 'p', 'Raw agreement ' + (x.n ? (100 * x.observed).toFixed(1) + '%' : 'undefined') + ' · ' + (x.total - x.n) + ' skipped by either coder. No code is a category. κ is undefined without pairs or when expected agreement is 100%. Prevalence matters.');
            const decisions = [];
            pairs.forEach(([l, r], i) => {
                const title = 'Unit ' + (i + 1) + ' · ' + a.alias + ' / ' + name(a.answers[i]) + ' · ' + b.alias + ' / ' + name(b.answers[i]);
                const diff = l && r && l !== r;
                const d = group(out, title);
                d.open = !!diff;
                add(d, 'p', sourceLabel(ix, units[i]) + ' · ' + units[i].start + '–' + units[i].end);
                quote(d, units[i]);
                if (diff)
                    decisions.push({ unit: i + 1, choice: select(d, 'Resolution ' + (i + 1), [['', 'Unresolved'], ...options.slice(2)]), note: input(d, 'Reason ' + (i + 1)) });
            });
            function record() {
                const resolution = decisions.map(({ unit, choice, note }) => ({ unit, decision: choice.value, reason: note.value.trim() }));
                check(resolution.every(d => !d.decision || d.reason), 'Add a reason for each resolution.');
                return { ...spec, fingerprint: key, first: a, second: b, results: x, resolution, labels: active.map(c => label(c)) };
            }
            add(out, 'p', 'Resolutions are separate decisions. Original ratings, project coding and agreement remain unchanged. Export includes exact quotes. Saved snapshots remain historical in Memos.');
            button(out, 'Export review', () => download('independent-review', record()));
            button(out, 'Save review snapshot', () => commit(revise(book, 'memo', 'Independent review · ' + a.alias + ' / ' + b.alias, { category: 'Decision', body: JSON.stringify(record()) }, ix.heads.get(book.question).id), 'Review preserved in Memos.'));
        });
        const out = add(panel, 'div');
    }
    function compare() {
        button(stage(), 'Two-rater agreement', compareRatings);
        const s = summary(ix), themes = ix.list('theme');
        add(stage(), 'h2', 'Case by theme');
        add(stage(), 'p', 'Cells count support / contrary / uncertain links to current included assignments. Rows group exact participant IDs across sources and sessions. Without an ID, each document record stands alone. An empty cell means no linked evidence.');
        const area = add(stage(), 'div', '', 'scroll');
        area.tabIndex = 0;
        const table = add(area, 'table'), head = add(add(table, 'thead'), 'tr');
        add(head, 'th', 'Case');
        for (const t of themes)
            add(head, 'th', t.title + (ix.status(t).length ? ' · partial' : ''));
        const rows = add(table, 'tbody');
        for (const c of s.matrix) {
            const tr = add(rows, 'tr');
            add(tr, 'td', c.name);
            for (const t of themes)
                add(tr, 'td', c.counts[t.id]?.join(' / ') || '—');
        }
        add(stage(), 'h2', 'Direct code counts');
        add(stage(), 'p', s.denominator + ' current included assignments / ' + s.total + ' latest decisions. Overlapping assignments count separately. No parent rollup. Counts do not measure importance.');
        for (const e of active)
            add(stage(), 'p', label(e) + ' · ' + (s.counts[e.id] || 0) + ' / ' + s.denominator);
        add(stage(), 'h2', 'Overlapping pairs');
        add(stage(), 'p', 'One pair per two distinct-code assignments sharing at least one UTF-16 unit within one record, field and revision. Touching endpoints do not overlap.');
        for (const [k, n] of Object.entries(s.overlap))
            add(stage(), 'p', k.split('|').map(id => ix.get(id).title).join(' × ') + ' · ' + n);
    }
    function memos() {
        const grid = add(stage(), 'div', '', 'qsplit'), form = add(grid, 'article'), history = add(grid, 'article');
        add(form, 'h2', 'Record a reflection');
        const type = select(form, 'Memo category', byName(categories), 'Reflexivity');
        const target = select(form, 'Link to', [['', 'Project'], ...['code', 'theme', 'assignment', 'note', 'source'].flatMap(k => ix.list(k).map(e => [e.id, k + ' · ' + (k === 'assignment' ? assign(e).quote.slice(0, 55) : e.title) + ' · ' + e.id.slice(0, 5)]))]);
        const text = input(form, 'Memo text', '', true);
        button(form, 'Add memo', () => commit(revise(book, 'memo', type.value, { category: type.value, body: text.value }, target.value || book.events.find(e => e.kind === 'project').id), 'Memo saved.'), 'primary');
        const search = input(history, 'Search memos'), items = add(history, 'div');
        function render() {
            items.replaceChildren();
            for (const m of ix.list('memo').reverse().filter(m => m.text.toLowerCase().includes(search.value.toLowerCase()))) {
                const e = ix.get(m.target), v = value(m);
                if (m.title.startsWith('Independent review · ')) {
                    try {
                        const rec = JSON.parse(v.body);
                        check(rec.format === 'AM-ratings-1' && rec.project === book.id && Array.isArray(rec.units) && rec.units.length <= 200, 'Invalid snapshot');
                        const text = rec.resolution.map((r) => 'Unit ' + r.unit + ' · ' + (!r.decision ? 'Unresolved' : r.decision === 'UNCODED' ? 'No code' : rec.labels[rec.codes.indexOf(r.decision)]) + ' · ' + r.reason);
                        const stats = rec.results;
                        add(items, 'h2', m.title);
                        add(items, 'p', 'Historical snapshot · ' + stats.matches + ' matches / ' + stats.n + ' paired of ' + stats.total + ' · κ ' + (stats.kappa === null ? 'undefined' : Number(stats.kappa).toFixed(3)));
                        for (const t of text)
                            add(items, 'p', t);
                        button(items, 'Download original review', () => download('historical-review', rec));
                    }
                    catch {
                        add(items, 'pre', v.body);
                    }
                }
                else {
                    add(items, 'h2', v.category + ' · ' + e.title);
                    add(items, 'pre', v.body);
                }
                add(items, 'code', m.at + ' · ' + e.id);
                if (ix.status(m).length)
                    add(items, 'p', 'Linked revision needs review', 'warn');
                if (e.kind === 'assignment')
                    button(items, 'View excerpt', () => inspect(assign(e)));
            }
        }
        search.oninput = render;
        render();
    }
    function exportsView() {
        add(stage(), 'h3', 'Export research decisions');
        add(stage(), 'p', 'These unencrypted JSON files may contain identifiers, earlier versions and excluded material. Use Export backup in the project to restore all original sources.');
        button(stage(), 'Download codebook', () => download('codebook', { project: book.id, revisions: book.events.filter(e => e.kind === 'code').map(e => ({ ...e, text: code(e) })) }));
        button(stage(), 'Download evidence', () => {
            const history = book.events.filter(e => kinds.includes(e.kind)).map(e => {
                const data = value(e);
                if (e.kind !== 'assignment')
                    return { ...e, text: data, status: ix.status(e) };
                const d = ix.checkAnchor(data);
                return { ...e, text: { ...data, quote: d.text.slice(data.start, data.end) }, status: ix.status(e), participant: d.person, session: d.session, document: d.label, originalSHA256: d.sha };
            });
            download('qualitative-evidence', { project: book.id, offsets: 'UTF-16 [start,end), zero-based rows and columns', history, summary: summary(ix), matrixOrder: roles, log: book.events.map(({ text, ...e }) => e) });
        }, 'primary');
    }
    if (dialog().open)
        draw();
}
