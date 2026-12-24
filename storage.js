import { latest, pack, unpack, uuid } from './domain.js';
export function openStore(version = 1, upgrade) {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open('analysis-master-web:' + new URL('./', import.meta.url).pathname, version);
        let blocked = false, timer = 0;
        req.onblocked = () => { timer = window.setTimeout(() => { blocked = true; reject(Error('Close other tabs and reopen')); }, 2000); };
        req.onupgradeneeded = () => {
            clearTimeout(timer);
            if (blocked) {
                req.transaction.abort();
                return;
            }
            const db = req.result;
            if (!db.objectStoreNames.contains('books')) {
                db.createObjectStore('books');
                db.createObjectStore('index', { keyPath: 'slot' });
            }
            upgrade?.(db, req.transaction);
        };
        req.onerror = () => reject(Error('Storage unavailable. Check browser permissions and version.'));
        req.onsuccess = () => { const db = req.result; db.onversionchange = () => db.close(); if (blocked)
            db.close();
        else
            resolve(db); };
    });
}
function read(r) { return new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
export const list = (db) => read(db.transaction('index').objectStore('index').getAll());
export const raw = (db, slot) => read(db.transaction('books').objectStore('books').get(slot));
export async function load(db, slot) { return unpack(await raw(db, slot)); }
export async function commit(db, b, slot = uuid(), expected = '', interrupt) {
    const data = await pack(b);
    const boundary = expected ? b.events.findIndex(e => e.id === expected) : -1;
    const base = boundary < 0 ? undefined : await pack({ ...b, events: b.events.slice(0, boundary + 1) });
    return new Promise((ok, no) => {
        const tx = db.transaction(['books', 'index'], 'readwrite', { durability: 'strict' });
        const idx = tx.objectStore('index'), books = tx.objectStore('books');
        let reason = '';
        tx.oncomplete = () => ok(slot);
        tx.onabort = () => no(Error(reason || tx.error?.name || 'Save interrupted'));
        const req = books.get(slot);
        req.onsuccess = () => {
            try {
                if (req.result !== base || (expected && !base)) {
                    reason = 'Another tab changed this project. Download recovery, then reopen.';
                    tx.abort();
                    return;
                }
                books.put(data, slot);
                idx.put({ slot, title: latest(b, b.question).title, head: b.events.at(-1).id });
                interrupt?.(tx);
            }
            catch {
                reason = 'Storage write failed';
                tx.abort();
            }
        };
    });
}
// Only demo creation uses a non-UUID storage key.
export const demoKey = 'sample-1';
export async function resetSample(db, sample, previous) {
    const before = await pack(previous), after = await pack(sample);
    await new Promise((resolve, reject) => {
        const tx = db.transaction(['books', 'index'], 'readwrite', { durability: 'strict' });
        tx.onabort = () => reject(Error('Demo changed or storage unavailable. Reopen it before resetting.'));
        tx.oncomplete = () => resolve();
        const books = tx.objectStore('books'), req = books.get(demoKey);
        req.onsuccess = () => {
            if (req.result !== before) {
                tx.abort();
                return;
            }
            books.put(after, demoKey);
            tx.objectStore('index').put({ slot: demoKey, title: latest(sample, sample.question).title, head: sample.events.at(-1).id });
        };
    });
}
