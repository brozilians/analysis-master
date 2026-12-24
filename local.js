import { acquire, cacheKey, entry, total } from './assets.js';
import { append, uuid, meanScores, sentiboard as model, languages, labels } from './domain.js';
import { fromBook, exact } from './qual.js';
const get = (id) => document.getElementById(id);
const field = (id) => get(id);
const status = (s) => get('aiStatus').textContent = s;
export function local(book, apply) {
    get('sent').onclick = () => {
        const ai = get('ai'), ix = fromBook(book), docs = [...ix.list('note'), ...ix.list('source')];
        const doc = get('aiDoc'), col = get('aiCol'), row = field('aiRow'), body = field('passage');
        const current = () => docs[doc.selectedIndex];
        const ref = () => ({ source: current().id, map: ix.heads.get('map-' + current().id)?.id || '', row: +row.value - 1, col: +col.value });
        function read() {
            body.value = '';
            if (!docs.length) {
                status('Add a note or import text first.');
                return;
            }
            try {
                const d = ix.resolve(ref());
                if (d.filtered || d.stale)
                    throw Error('Excluded source.');
                body.value = d.text;
                status('Check the language before running.');
            }
            catch (e) {
                status(String(e));
            }
        }
        doc.replaceChildren(...docs.map(e => new Option(e.title, e.id)));
        get('language').replaceChildren(...languages.map(x => new Option(new Intl.DisplayNames('en', { type: 'language' }).of(x), x)));
        function choose() {
            const table = current()?.kind === 'source';
            get('rowLabel').hidden = get('colLabel').hidden = !table;
            row.value = '1';
            col.replaceChildren(...(table ? ix.src(current()).grid.headers : ['Note']).map((s, i) => new Option(s, String(i))));
            read();
        }
        doc.onchange = choose;
        col.onchange = row.onchange = read;
        choose();
        const history = ix.list('sentiment').reverse();
        get('reviewCount').textContent = 'Review history · ' + history.length + ' (latest 50 shown)';
        get('past').replaceChildren(...history.slice(0, 50).map(e => {
            const v = JSON.parse(e.text), p = document.createElement('pre'), d = ix.resolve(v.anchor);
            p.textContent = (d.stale ? 'Historical · ' : '') + d.label + ' · ' + e.at + ' · ' + v.decision + '\n' + JSON.stringify(v, null, 2);
            return p;
        }));
        let serial = 0, w, controller, installed = false, writing = false;
        const meter = get('transfer');
        const manager = get('manager');
        meter.max = total;
        manager.open = true;
        function show(ready) {
            installed = ready;
            get('enable').hidden = ready;
            get('verifyAI').hidden = get('deleteAI').hidden = !ready;
            field('pick').disabled = !ready;
        }
        async function available() {
            const q = await navigator.storage.estimate();
            const free = q.quota === undefined ? undefined : q.quota - (q.usage ?? 0);
            get('room').textContent = free === undefined ? 'Free storage unknown.' : Math.floor(free / 1000000) + ' MB estimated space available.';
            return free;
        }
        function busy(b) {
            for (const id of ['pick', 'enable', 'verifyAI', 'deleteAI'])
                field(id).disabled = b;
            field('pick').disabled = b || !installed;
            get('stopAI').hidden = !b;
            field('doneAI').disabled = writing;
        }
        function reset() {
            serial++;
            controller?.abort();
            w?.terminate();
            w = undefined;
            meter.hidden = true;
            busy(false);
            get('prediction').hidden = true;
            field('verdict').value = field('rationale').value = '';
        }
        show(false);
        reset();
        ai.showModal();
        ai.oncancel = e => { if (writing)
            e.preventDefault(); };
        void available().catch(() => get('room').textContent = 'Space estimate unavailable.');
        const initial = serial;
        caches.open(cacheKey).then(c => c.match(entry)).then(r => {
            if (initial !== serial)
                return;
            show(!!r);
            manager.open = !r;
            status(r ? 'Saved on this device · verified again before analysis.' : 'Optional download required before analysis.');
        }).catch(() => status('Browser storage unavailable.'));
        ai.onclose = reset;
        get('doneAI').onclick = () => ai.close();
        get('stopAI').onclick = get('discardAI').onclick = () => { reset(); status('Cancelled. No review saved.'); };
        async function run(action) {
            const n = ++serial;
            busy(true);
            try {
                const c = await caches.open(cacheKey);
                if (n !== serial)
                    return;
                if (action === 'delete') {
                    writing = true;
                    busy(true);
                    get('stopAI').hidden = true;
                    await c.delete(entry);
                    show(false);
                    status('Download removed. Saved decisions retained.');
                    return;
                }
                controller = new AbortController();
                const signal = controller.signal;
                const install = action === 'install';
                if (install) {
                    if (!navigator.serviceWorker?.controller)
                        throw Error('Wait for offline readiness and reopen the app before enabling.');
                    const free = await available();
                    if (free !== undefined && free < 160000000)
                        throw Error('Free at least 160 MB before enabling.');
                    signal.throwIfAborted();
                    meter.value = 0;
                    meter.hidden = false;
                    status('Connecting to the model host…');
                }
                else
                    status('Checking saved assets…');
                const saved = install ? undefined : await c.match(entry);
                if (!install && !saved) {
                    show(false);
                    manager.open = true;
                    throw Error('Saved assets unavailable. Enable again while online.');
                }
                let last = -1;
                const b = await acquire(signal, count => {
                    const step = Math.floor(count * 100 / total);
                    if (n !== serial || last === step)
                        return;
                    last = step;
                    meter.value = count;
                    status(step === 100 ? 'Verifying assets…' : 'Downloading · ' + step + '%');
                }, saved);
                if (n !== serial)
                    return;
                if (install) {
                    writing = true;
                    busy(true);
                    get('stopAI').hidden = true;
                    status('Saving verified assets…');
                    await c.put(entry, new Response(b, { headers: { 'Content-Length': String(total) } }));
                    show(true);
                    manager.open = false;
                }
                if (action !== 'infer') {
                    status('Verified · ready offline');
                    return;
                }
                if (!docs.length)
                    throw Error('Add a note or import data first.');
                const a = ref(), d = ix.resolve(a), s = body.selectionStart, t = body.selectionEnd;
                const offset = (i) => Array.from(d.text.matchAll(/\r\n/g)).reduce((x, m) => m.index < x ? x + 1 : x, i);
                const start = s === t ? 0 : offset(s), end = s === t ? d.text.length : offset(t);
                const anchor = { ...a, start, end, quote: exact(d.text, start, end) };
                if (d.stale || d.filtered || !anchor.quote.trim())
                    throw Error('Choose active text.');
                status('Running DistilBERT on this CPU…');
                w = new Worker('./neural.js', { type: 'module' });
                const worker = w;
                worker.onerror = e => { reset(); status(e.message || 'Runtime unavailable'); };
                worker.onmessage = ({ data }) => {
                    if (n !== serial)
                        return;
                    worker.terminate();
                    if (data.error) {
                        reset();
                        status(data.error);
                        return;
                    }
                    const v = { model, language: field('language').value, anchor, ...data.results[0] };
                    const scores = meanScores(v), sorted = [...scores].sort((a, b) => b - a), top = labels[scores.indexOf(sorted[0])];
                    get('winner').textContent = 'Suggestion · ' + top;
                    get('excerpt').textContent = anchor.quote;
                    get('bars').replaceChildren(...scores.map((x, i) => {
                        const div = document.createElement('div'), bar = document.createElement('progress');
                        bar.value = x;
                        bar.setAttribute('aria-label', labels[i]);
                        div.append(labels[i], bar, (100 * x).toFixed(1) + '%');
                        return div;
                    }));
                    get('uncertainty').textContent = 'Uncalibrated scores. Top-two gap ' + ((sorted[0] - sorted[1]) * 100).toFixed(1) + ' points indicates separation only. Irony and mixed feelings need context.';
                    get('origin').textContent = JSON.stringify(v, null, 2);
                    status(v.tokens + ' tokens · ' + v.chunks.length + ' chunk(s) · token-weighted mean · no truncation');
                    get('stopAI').hidden = true;
                    get('prediction').hidden = false;
                    get('winner').tabIndex = -1;
                    get('winner').focus();
                    get('keep').onclick = async () => {
                        const decision = field('verdict').value, reason = field('rationale').value.trim();
                        if (!decision || !reason) {
                            status('Select a decision and give a reason.');
                            return;
                        }
                        try {
                            const next = append(book, 'sentiment', uuid(), top + ' · ' + decision, JSON.stringify({ ...v, decision, reason }), '', a.source);
                            if (new Blob([JSON.stringify(next)]).size > 8388608 || next.events.length > 90000)
                                throw Error('Data limit reached. Export a backup.');
                            if (await apply(next))
                                ai.close();
                            else
                                status('Save failed. Check project recovery.');
                        }
                        catch (e) {
                            status(String(e));
                        }
                    };
                };
                worker.postMessage({ pack: b, texts: [anchor.quote] }, [b]);
            }
            catch (e) {
                if (n === serial) {
                    manager.open = true;
                    status(e instanceof TypeError ? 'Download unavailable. Check the connection and retry. No text was sent.' : String(e));
                }
            }
            finally {
                if (n === serial && (action !== 'infer' || !w)) {
                    writing = false;
                    meter.hidden = true;
                    busy(false);
                }
            }
        }
        get('enable').onclick = () => run('install');
        get('verifyAI').onclick = () => run('verify');
        get('deleteAI').onclick = () => run('delete');
        get('infer').onclick = () => run('infer');
    };
}
