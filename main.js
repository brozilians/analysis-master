import { journey, preparePlan, planText } from './journey.js';
import { reportBuilder } from "./builder.js";
import { diary } from "./diary.js";
import { integrate } from "./integrate.js";
import { local } from "./local.js";
import { lab } from './lab.js';
import { studio } from './studio.js';
import { mount } from './workspace.js';
import { append, empty, latest, link, digest, limit, pack, unpack } from './domain.js';
import { demoKey, resetSample, openStore, list, commit, load, raw } from './storage.js';
const el = (s) => document.getElementById(s);
const input = (s) => el(s);
const txt = (id, value) => el(id).textContent = value;
const dlg = (s) => el(s);
function node(tag, text, parent) {
    const n = document.createElement(tag);
    n.textContent = text;
    parent.append(n);
    return n;
}
function btn(parent, text, action, current = false) {
    const n = node('button', text, parent);
    n.onclick = action;
    if (current)
        n.setAttribute('aria-current', 'true');
    return n;
}
let db, book, slot = '', selected = '', editing, mode = 'new', busy = false, recovery = '', page = 50, logSize = 50;
let projects = [], notes = [];
function download(data, name = 'analysis-master') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = name + '-' + Date.now() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function error(e, data = '') {
    recovery = data;
    el('recover').hidden = !data;
    el('error').hidden = false;
    txt('problem', String(e));
}
el('recover').onclick = () => download(recovery, 'recovery');
el('dismiss').onclick = () => { el('error').hidden = true; recovery = ''; };
function menu() {
    const nav = el('projects');
    nav.replaceChildren();
    for (const p of projects)
        if (p.title.toLowerCase().includes(input('filter').value.toLowerCase()))
            btn(nav, (p.slot === demoKey ? 'Demo · ' : '') + p.title + ' · ' + p.slot.slice(0, 8), () => choose(p.slot), slot === p.slot);
    if (!nav.childElementCount)
        node('small', projects.length ? 'No matches' : 'No projects yet', nav);
}
input('filter').oninput = menu;
async function choose(id) {
    if (busy)
        return;
    busy = true;
    try {
        const b = await load(db, id);
        show(b, id, '');
        el('name').focus();
    }
    catch (e) {
        error(e, await raw(db, id).catch(() => ''));
    }
    finally {
        busy = false;
    }
}
const lastProject = 'analysis-master:last:' + new URL('./', import.meta.url).pathname;
function show(b, id, key) {
    if (slot !== id)
        for (const d of document.querySelectorAll('#dock dialog')) {
            d.close();
            document.body.append(d);
        }
    try {
        sessionStorage.setItem(lastProject, id);
    }
    catch { }
    book = b;
    slot = id;
    guide(b, id);
    selected = key;
    page = logSize = 50;
    const q = latest(b, b.question);
    txt('name', q.title);
    txt('crumb', id.slice(0, 8));
    txt('question', q.text || 'Optional · add a question later with Edit study.');
    txt('method', q.method || 'Undecided');
    txt('state', recovery ? 'Unsaved draft available' : 'Saved locally');
    const bytes = new Blob([JSON.stringify({ app: 'Analysis Master', schema: 1, sha256: '0'.repeat(64), book: b })]).size;
    const near = bytes >= limit * .75 || b.events.length >= 75000;
    txt('capacity', (near ? 'Approaching project limit. Back up now. ' : '') + 'History · ' + (bytes / 1048576).toFixed(2) + ' of 32 MiB · ' + b.events.length.toLocaleString() + ' of 100,000 events · data changes capped at 8 MiB / 90,000 events');
    el('capacity').className = near ? 'warn' : '';
    el('intro').hidden = true;
    el('desk').hidden = false;
    notes = [...new Map(b.events.filter(e => e.kind === 'note').map(e => [e.key, e])).values()].reverse();
    if (!selected)
        selected = notes[0]?.key || '';
    txt('count', 'Source notes · ' + notes.length);
    input('find').value = '';
    input('filter').value = '';
    menu();
    renderNotes();
    detail();
    trail();
    const apply = async (next) => {
        if (book !== b || busy)
            throw Error('Project changed. Reopen the review.');
        await save(next, selected);
        return book === next;
    };
    mount(b, apply);
    studio(b, apply);
    lab(b, apply);
    local(b, apply);
    integrate(b, apply);
    diary(b, apply);
    reportBuilder(b, async () => {
        if (book !== b || slot !== id || (await list(db)).find(p => p.slot === id)?.head !== b.events.at(-1)?.id)
            throw Error('Project changed. Reopen it and review your selections again.');
    });
    journey(b, id, apply);
}
function renderNotes() {
    const box = el('notes');
    box.replaceChildren();
    const query = input('find').value.toLowerCase();
    const matches = notes.filter(n => !query || (n.title + ' ' + n.text).toLowerCase().includes(query));
    txt('results', matches.length + ' matching notes');
    for (const n of matches.slice(0, page))
        btn(box, n.title, () => { selected = n.key; renderNotes(); detail(); el('detail').focus(); }, selected === n.key);
    if (!matches.length)
        node('p', notes.length ? 'No matching notes' : 'Add your first source note.', box);
    el('more').hidden = matches.length <= page;
}
el('more').onclick = () => { page += 50; renderNotes(); };
input('find').oninput = () => { page = 50; renderNotes(); };
function trail() {
    const box = el('trail');
    box.replaceChildren();
    for (const e of book.events.slice(-logSize).reverse()) {
        const li = node('li', e.at + ' · ' + e.actor + ' · ' + e.kind + ' · ' + e.title + ' · ' + e.id + ' ← ' + (e.prior || 'created') + (e.target ? ' → ' + e.target : ''), box);
        if (e.kind === 'project')
            node('pre', e.text + '\nMethod · ' + e.method, li);
    }
    el('older').hidden = book.events.length <= logSize;
}
el('older').onclick = () => { logSize += 50; trail(); };
function detail() {
    const box = el('detail');
    box.replaceChildren();
    box.tabIndex = -1;
    if (!selected) {
        node('p', 'Source text and revision history will appear here.', box);
        return;
    }
    const revs = book.events.filter(e => e.key === selected), n = revs.at(-1);
    node('h3', n.title, box);
    node('pre', n.text, box).tabIndex = 0;
    btn(box, 'Edit note', () => edit('note', n));
    const pin = latest(book, 'link-' + selected), source = book.events.find(e => e.id === pin?.target);
    node('h2', 'Evidence preview', box);
    if (source) {
        const stale = n.id !== source.id;
        node('span', stale ? 'Stale · source changed' : 'Current · linked to source', box).className = stale ? 'warn' : 'badge';
        node('pre', source.text, box).tabIndex = 0;
        node('code', source.id + ' · UTF-16 [0, ' + source.text.length + ')', box);
        if (stale)
            btn(box, 'Relink latest', () => save(link(book, n), selected));
    }
    else
        btn(box, 'Link this revision', () => save(link(book, n), selected));
    const history = node('details', '', box);
    node('summary', 'Revision history · ' + revs.length, history);
    history.ontoggle = () => {
        if (!history.open || history.children.length > 1)
            return;
        for (const r of revs.reverse()) {
            node('p', r.title + ' · ' + r.at, history);
            node('pre', r.text, history).tabIndex = 0;
            const hash = node('code', r.id, history);
            digest(r.text).then(h => hash.textContent += ' · SHA-256 ' + h);
            if (r !== n)
                btn(history, 'Restore as new revision', () => save(append(book, 'note', n.key, r.title, r.text), n.key));
        }
    };
}
async function save(next, key, fresh = false) {
    if (busy)
        return;
    if (recovery && !el('error').hidden && !confirm('Replace the unsaved recovery copy? Cancel to download it first.'))
        return;
    busy = true;
    txt('state', 'Saving…');
    input('save').disabled = true;
    input('cancel').disabled = true;
    try {
        const id = await commit(db, next, fresh ? undefined : slot, fresh ? '' : book.events.at(-1).id);
        projects = [{ slot: id, title: latest(next, next.question).title, head: next.events.at(-1).id }, ...projects.filter(p => p.slot !== id)];
        el('rescue').hidden = true;
        if (dlg('editor').open)
            dlg('editor').close();
        el('error').hidden = true;
        recovery = '';
        show(next, id, key);
        el(key ? 'detail' : 'name').focus();
    }
    catch (e) {
        txt('state', 'Unsaved changes');
        recovery = await pack(next).catch(() => JSON.stringify({ draft: next }));
        if (dlg('editor').open) {
            txt('failure', 'Unsaved · ' + String(e));
            el('rescue').hidden = false;
            el('rescue').focus();
        }
        else
            error('Unsaved · ' + String(e), recovery);
    }
    finally {
        busy = false;
        input('save').disabled = false;
        input('cancel').disabled = false;
    }
}
let approach = 'Mixed';
for (const item of document.querySelectorAll('[data-mode]'))
    item.onclick = () => {
        approach = item.dataset.mode;
        document.querySelectorAll('[data-mode]').forEach(v => v.setAttribute('aria-pressed', String(item === v)));
        txt('choiceTitle', item.querySelector('strong').textContent);
        txt('choiceText', approach === 'Quantitative' ? 'How many hours did each shift report?' : approach === 'Qualitative' ? 'How do people make time for practice?' : 'Do recovery and focus ratings match the morning and workday accounts?');
    };
el('home').onclick = () => { if (!busy) {
    el('desk').hidden = true;
    el('intro').hidden = false;
    window.scrollTo(0, 0);
    el('demo').focus();
} };
el('importPlan').onclick = () => { edit('new'); if (dlg('editor').open)
    input('planFile').click(); };
function edit(type, e) {
    if (busy)
        return;
    mode = type;
    editing = e;
    pasted = '';
    txt('heading', type === 'new' ? 'New study' : type === 'note' ? e ? 'Edit source note' : 'New source note' : 'Edit project');
    txt('caption', type === 'note' ? 'Source text' : 'Research question (optional)');
    input('title').value = e?.title || '';
    input('body').value = e?.text || '';
    preparePlan(type === 'note', e?.method ?? approach);
    input('body').rows = type === 'note' ? 7 : 2;
    input('body').required = type === 'note';
    el('methodLabel').hidden = type === 'note';
    txt('hint', type === 'note' ? 'Revisions retain the original text. A new note starts with a linked evidence preview.' : 'Your project stays in this browser.');
    txt('failure', '');
    el('rescue').hidden = true;
    dlg('editor').showModal();
}
el('create').onclick = el('start').onclick = () => edit('new');
el('edit').onclick = () => edit('project', latest(book, book.question));
el('setupImport').onclick = () => { el('edit').click(); if (dlg('editor').open)
    input('planFile').click(); };
el('add').onclick = () => edit('note');
el('rescue').onclick = () => download(recovery, 'recovery');
el('editor').oncancel = e => { if (busy)
    e.preventDefault(); };
el('editor').onclose = () => {
    if (!el('rescue').hidden && recovery)
        error('Unsaved draft. Download recovery before switching projects or saving again.', recovery);
};
el('cancel').onclick = () => dlg('editor').close();
el('form').onsubmit = e => {
    e.preventDefault();
    const b = mode === 'new' ? empty() : book, title = input('title').value;
    const text = editing && editing.text.replace(/\r\n?/g, '\n') === input('body').value ? editing.text : pasted && pasted.replace(/\r\n?/g, '\n') === input('body').value ? pasted : input('body').value;
    if (mode === 'note') {
        const key = editing?.key || crypto.randomUUID(), next = append(b, 'note', key, title, text);
        save(editing ? next : link(next, next.events.at(-1)), key);
    }
    else {
        const waves = input('p7').value.split(',').map(w => w.trim());
        if (input('p6').value === 'Repeated waves' && input('p7').value && (!waves.every(w => w && w.length <= 120) || new Set(waves).size !== waves.length || waves.length > 60)) {
            txt('failure', 'Use up to 60 distinct wave labels, separated by commas.');
            return;
        }
        save(append(b, 'project', b.question, title, text, planText()), mode === 'new' ? '' : selected, mode === 'new');
    }
};
el('backup').onclick = async () => { try {
    download(await pack(book));
}
catch (e) {
    error(e);
} };
el('restore').onclick = () => { if (!busy)
    input('file').click(); };
input('file').onchange = async () => {
    const file = input('file').files?.[0];
    input('file').value = '';
    if (!file)
        return;
    try {
        if (file.size > limit)
            throw Error('Backup exceeds 32 MiB');
        const b = await unpack(await file.text());
        if (confirm('Restore “' + latest(b, b.question).title + '” as a separate copy? ' + b.events.length + ' events. Existing projects stay intact.'))
            await save(b, '', true);
    }
    catch (e) {
        error('Restore stopped. No changes. ' + String(e));
    }
};
async function quota() {
    try {
        const s = await navigator.storage.estimate();
        txt('quota', Math.round((s.usage || 0) / 1024) + ' KiB used of about ' + Math.round((s.quota || 0) / 1048576) + ' MiB. Persistent storage ' + (await navigator.storage.persisted() ? 'granted' : 'not granted'));
    }
    catch {
        txt('quota', 'Storage estimate unavailable. Keep a backup.');
    }
}
el('settings').onclick = () => { dlg('privacy').showModal(); quota(); };
el('close').onclick = () => dlg('privacy').close();
el('persist').onclick = async () => { try {
    await navigator.storage.persist();
    await quota();
}
catch {
    txt('quota', 'Persistence unavailable.');
} };
const pendingPeople = () => el('people').dataset.pending === 'yes';
document.addEventListener('click', e => {
    if (pendingPeople() && e.target instanceof Element && e.target.closest('#projects button,#home,#create,#restore,#resetDemo')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        alert('Save your sources or discard the draft before leaving this study.');
    }
}, true);
window.onbeforeunload = e => { if (pendingPeople() || busy || dlg('builder').open || dlg('longitudinal').open || dlg('mixed').open || dlg('editor').open || dlg('studio').open || dlg('lab').open || dlg('review').open || recovery) {
    e.preventDefault();
    e.returnValue = true;
} };
async function init() {
    try {
        db = await openStore();
        projects = await list(db);
        menu();
        if (projects.length) {
            let last = '';
            try {
                last = sessionStorage.getItem(lastProject) || '';
            }
            catch { }
            await choose(projects.find(p => p.slot === last)?.slot || projects[0].slot);
        }
    }
    catch (e) {
        error(String(e) + ' Save drafts via Download draft.');
        txt('state', 'Storage unavailable');
    }
}
async function offline() {
    if (!('serviceWorker' in navigator))
        return txt('offline', 'Online only · offline storage unsupported');
    try {
        const reg = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
        const signal = () => {
            if (reg.waiting && reg.active)
                txt('offline', 'Update ready · finish edits, close all app tabs and reopen.');
            else if (reg.active)
                txt('offline', '✓ Offline shell ready');
            else
                txt('offline', 'Preparing offline access…');
        };
        const observe = () => {
            const worker = reg.installing;
            worker?.addEventListener('statechange', () => {
                if (worker.state === 'redundant')
                    txt('offline', reg.active ? 'Update incomplete · previous version retained' : 'Offline setup failed · reload online');
                else
                    signal();
            });
        };
        reg.addEventListener('updatefound', observe);
        observe();
        signal();
        await navigator.serviceWorker.ready;
        signal();
    }
    catch {
        txt('offline', 'Online only · offline access unavailable');
    }
}
if (window.top === window.self && isSecureContext) {
    init();
    void offline();
}
else
    document.body.textContent = 'Open the secure Analysis Master link directly in your browser.';
let pasted = '';
input('body').onpaste = e => {
    const t = input('body');
    if (t.selectionStart === 0 && t.selectionEnd === t.value.length)
        pasted = e.clipboardData?.getData('text/plain') || '';
};
input('body').oninput = e => { if (e.inputType !== 'insertFromPaste')
    pasted = ''; };
function guide(b, id) {
    const demo = id === demoKey;
    el('sample').hidden = !demo;
    el('tour').hidden = true;
}
async function tour(reset = false) {
    if (!busy && !reset && approach !== 'Mixed') {
        const which = approach;
        busy = true;
        try {
            const key = 'example-' + which;
            const b = await unpack(await (await fetch('./' + which + '.json')).text());
            if (!(await list(db)).some(x => x.slot === key))
                await commit(db, b, key);
            projects = await list(db);
            show(await load(db, key), key, '');
            el('name').focus();
        }
        catch (e) {
            error(e);
        }
        finally {
            busy = false;
        }
        return;
    }
    if (busy)
        return;
    if (reset && (slot !== demoKey || !confirm('Replace this synthetic demo and all its edits with the original sample? Export a backup first to keep changes. Other projects are unaffected.')))
        return;
    if (!reset && projects.some(p => p.slot === demoKey)) {
        const previous = await load(db, demoKey);
        if (previous.events.some(e => e.kind === 'source' && e.title === 'survey.csv'))
            return choose(demoKey);
        const extra = 'example-survey';
        if (!projects.some(p => p.slot === extra)) {
            try {
                await commit(db, await unpack(await (await fetch('./demo.json')).text()), extra);
                projects = await list(db);
            }
            catch (e) {
                error(e);
                return;
            }
        }
        return choose(extra);
    }
    busy = true;
    try {
        const sample = await unpack(await (await fetch('./demo.json')).text());
        if (reset)
            await resetSample(db, sample, book);
        else
            await commit(db, sample, demoKey);
        projects = await list(db);
        show(sample, demoKey, '');
        el('name').focus();
    }
    catch (e) {
        error('Demo unavailable. Reopen the workspace and try again. ' + String(e));
    }
    finally {
        busy = false;
    }
}
el('demo').onclick = () => tour();
el('tour').onclick = () => el('home').click();
el('resetDemo').onclick = () => tour(true);
