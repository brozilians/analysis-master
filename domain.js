import { agreement } from './agreement.js';
import { checkPanel } from './panel.js';
import { build, relevant, verdicts } from './joint.js';
import { validateSpec, engine } from './spec.js';
import { index, kinds } from './qual.js';
import { review, gridOK, materialize, compare } from './table.js';
import { decode, sha, maxFile } from './files.js';
export const uuid = () => crypto.randomUUID();
export const empty = () => ({ id: uuid(), question: uuid(), events: [] });
export const latest = (b, key) => b.events.findLast(e => e.key === key);
export function append(b, kind, key, title, text, method = '', target = '') {
    const e = { id: uuid(), project: b.id, at: new Date().toISOString(), actor: 'Local analyst', kind, key, prior: latest(b, key)?.id || '', title, text, method, target };
    return { ...b, events: [...b.events, e] };
}
export const link = (b, n) => append(b, 'link', 'link-' + n.key, 'Evidence preview', '', '', n.id);
export const digest = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), n => n.toString(16).padStart(2, '0')).join('');
export function validate(b) {
    const fail = () => { throw Error('Invalid project history or reference'); };
    const id = (s) => typeof s === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
    if (!id(b.id) || !id(b.question) || b.id === b.question || !Array.isArray(b.events) || !b.events.length || b.events.length > 100000 || Object.keys(b).length !== 3)
        fail();
    let revision = '', integrations = 0, comparisons = 0;
    const ix = index();
    const seen = new Map(), heads = new Map(), sources = new Set();
    for (const e of b.events) {
        const keys = ['project', 'id', 'at', 'actor', 'kind', 'key', 'prior', 'title', 'text', 'method', 'target'];
        if (Object.keys(e).length !== keys.length || keys.some(k => typeof e[k] !== 'string') || !id(e.id) || seen.has(e.id) || e.project !== b.id || e.prior !== (heads.get(e.key) || '') || !e.title.trim() || e.actor !== 'Local analyst' || new Date(e.at).toISOString() !== e.at)
            fail();
        if (e.kind === 'project') {
            if (e.key !== b.question || e.target)
                fail();
        }
        else {
            if (!heads.has(b.question) || e.method)
                fail();
            if (e.kind === 'agreement') {
                const ratings = JSON.parse(e.text);
                if (++comparisons > 40 || !id(e.key) || e.key === b.question || heads.has(e.key) || ratings.mapping !== e.target)
                    fail();
                agreement(ix, ratings);
            }
            else if (e.kind === 'panel') {
                const a = JSON.parse(e.text), m = ix.get(e.target, 'mapping'), s = ix.get(m.target, 'source');
                checkPanel(ix.recipe(m), a.plan);
                if (!id(e.key) || heads.has(e.key) || e.key === b.question || !ix.current(m) || !ix.current(s) || a.source !== s.id || a.question !== heads.get(b.question) || a.plan.version !== 1 || a.plan.lag !== 1 || a.reviewed !== true || typeof a.signature !== 'string' || !/^[a-f0-9]{64}$/.test(a.signature))
                    fail();
            }
            else if (e.kind === 'integration') {
                const v = JSON.parse(e.text);
                if (++integrations > 40 || !id(e.key) || e.key === b.question || e.prior && seen.get(e.prior)?.kind !== 'integration' || v.plan.revision !== revision || e.target !== v.plan.focus || !verdicts.includes(v.stance) || typeof v.note !== 'string' || !v.note.trim() || v.note.length > 3000 || v.reviewed !== true)
                    fail();
                const display = build(ix, v.plan);
                if (v.plan.diary === v.plan.ratings) {
                    if (!Array.isArray(v.reviews) || v.reviews.length > 300 || new Set(v.reviews.map(x => x.record)).size !== v.reviews.length)
                        fail();
                    for (const x of v.reviews) {
                        const r = display.rows.find(r => r.measureRecord === x.record);
                        if (!r?.denominator || r.measure?.state !== 'valid' || !['Consistent', 'Contrary', 'Unclear'].includes(x.label))
                            fail();
                    }
                }
                else if (v.reviews !== undefined)
                    fail();
                if (!display.total.paired && v.stance !== 'Insufficient evidence')
                    fail();
            }
            else if (e.kind === 'sentiment') {
                const v = JSON.parse(e.text), d = ix.checkAnchor(v.anchor);
                if (!id(e.key) || e.prior || e.target !== v.anchor.source || d.filtered || d.stale || !validReview(v))
                    fail();
            }
            else if (e.kind === 'analysis') {
                const a = JSON.parse(e.text), mapping = seen.get(e.target);
                if (!mapping || mapping.kind !== 'mapping' || heads.get(mapping.key) !== mapping.id || !id(e.key) || heads.has(e.key) || e.key === b.question || !a || a.engine !== engine || a.question !== heads.get(b.question) || typeof a.signature !== 'string' || !/^[a-f0-9]{64}$/.test(a.signature))
                    throw Error('Invalid saved analysis revision or engine.');
                const source = seen.get(mapping.target);
                if (!source || source.kind !== 'source' || heads.get(source.key) !== source.id || a.source !== source.id)
                    throw Error('Detached analysis data.');
                validateSpec(JSON.parse(mapping.text), a.spec);
            }
            else if (kinds.includes(e.kind)) {
                if (!id(e.key) || e.key === b.question)
                    fail();
                ix.verify(e);
            }
            else if (e.kind === 'source') {
                if (!id(e.key) || e.target || e.key === b.question || e.prior && seen.get(e.prior)?.kind !== 'source')
                    fail();
                const src = JSON.parse(e.text);
                if (typeof src.bytes !== 'string' || src.bytes.length > (Array.isArray(src.intake) && src.format === 'csv' ? 1398104 : 700000) || !src.bytes || !['csv', 'tsv', 'json', 'xlsx', 'txt', 'docx'].includes(src.format) || typeof src.encoding !== 'string' || typeof src.delimiter !== 'string')
                    fail();
                gridOK(src.grid);
                sources.add(e.id);
                const rows = src.intake;
                if (rows !== undefined) {
                    if (!Array.isArray(rows) || rows.length !== src.grid.rows.length || rows.length > 3000 || src.grid.headers.length < 5)
                        fail();
                    for (const [i, r] of rows.entries()) {
                        if (r && ('episode' in r || 'item' in r) && !(r.episode === '' && r.item === undefined)) {
                            if (!r.wave || ![r.episode, r.item].every(x => typeof x === 'string' && x && x.trim() === x && !/[\x00-\x1f]/.test(x)) || JSON.stringify([r.episode, r.item]) !== r.entry)
                                fail();
                        }
                        if (!r || r.path !== e.title || r.line !== i + 1 || ![r.person, r.wave, r.entry].every(x => typeof x === 'string' && x.length <= 120 && x === x.trim()) || !r.person || !r.entry ||
                            JSON.stringify(src.grid.rows[i].slice(-4)) !== JSON.stringify([r.person, r.wave, r.entry, JSON.stringify([r.wave, r.entry])]))
                            fail();
                    }
                }
            }
            else if (e.kind === 'mapping') {
                const source = seen.get(e.target);
                if (!source || source.kind !== 'source' || e.key !== 'map-' + source.id)
                    throw Error('Invalid source reference');
                review(JSON.parse(source.text).grid, JSON.parse(e.text));
                sources.delete(source.id);
            }
            else if (e.kind === 'join') {
                const spec = JSON.parse(e.text);
                const a = seen.get(e.target), z = seen.get(spec.right);
                if (!a || !z || a.kind !== 'mapping' || z.kind !== 'mapping' || a.key === z.key || heads.get(a.key) !== a.id || heads.get(z.key) !== z.id || typeof spec.approved !== 'boolean' || !id(e.key) || heads.has(e.key) || e.key === b.question)
                    throw Error('Invalid join versions');
                const typed = (m) => materialize(JSON.parse(seen.get(m.target).text).grid, JSON.parse(m.text));
                const info = compare(typed(a), typed(z));
                if (info.pairs(spec.approved).length !== spec.count)
                    fail();
            }
            else if (e.kind === 'note') {
                if (!id(e.key) || e.key === b.question || e.target || e.prior && seen.get(e.prior)?.kind !== 'note')
                    fail();
            }
            else if (e.kind === 'link') {
                const n = seen.get(e.target);
                if (!n || n.kind !== 'note' || e.key !== 'link-' + n.key || heads.get(n.key) !== n.id || e.text)
                    fail();
            }
            else
                fail();
        }
        if (relevant.includes(e.kind))
            revision = e.id;
        if (!kinds.includes(e.kind))
            ix.add(e);
        heads.set(e.key, e.id);
        seen.set(e.id, e);
    }
    if (sources.size)
        fail();
}
export const limit = 32 * 1024 * 1024;
export async function pack(book) {
    validate(book);
    const schema = book.events.some(e => e.kind === 'source' && JSON.parse(e.text).batchVersion === 2) ? 11 : book.events.some(e => e.kind === "integration" && JSON.parse(e.text).reviews) ? 10 : book.events.some(e => e.kind === 'sentiment' && JSON.parse(e.text).model === sentiboard) ? 9 : book.events.some(e => e.kind === 'agreement' || (e.kind === 'code' || e.kind === 'theme') && (JSON.parse(e.text).provenance || JSON.parse(e.text).framework)) ? 8 : book.events.some(e => e.kind === 'panel') ? 7 : book.events.some(e => e.kind === 'integration') ? 6 : book.events.some(e => e.kind === 'sentiment') ? 5 : book.events.some(e => e.kind === 'analysis') ? 4 : book.events.some(e => kinds.includes(e.kind)) ? 3 : book.events.some(e => e.kind === 'source') ? 2 : 1;
    const raw = JSON.stringify({ app: 'Analysis Master', schema, sha256: await digest(JSON.stringify(book)), book });
    if (new Blob([raw]).size > limit)
        throw Error('Project exceeds 32 MiB. Download your draft and shorten it before saving.');
    return raw;
}
export async function unpack(raw) {
    if (new Blob([raw]).size > limit)
        throw Error('Backup exceeds 32 MiB');
    const data = JSON.parse(raw);
    if (data.app !== 'Analysis Master' || ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].includes(data.schema))
        throw Error('Unsupported backup version');
    if (await pack(data.book) !== JSON.stringify(data))
        throw Error('Backup integrity check failed');
    for (const e of data.book.events)
        if (e.kind === 'source') {
            const src = JSON.parse(e.text), bytes = decode(src.bytes);
            if (bytes.length > (Array.isArray(src.intake) && src.format === 'csv' ? 1048576 : maxFile) || await sha(bytes) !== src.sha)
                throw Error('Original file digest mismatch');
        }
    return data.book;
}
const oldWeights = '9570fdd726d952dbaf559ba0b9f38a523554f08a8038d62d9263a90dcbb3cd3e';
const oldModel = 'Xenova/distilbert-base-multilingual-cased-sentiments-student@9d9ac661fd7b0b48535a1fc99b20ae6947629e65 · q8 ' + oldWeights + ' · ORT Web 1.22.0 WASM CPU · HF tokenizers 0.1.1 · mean softmax 510 v1';
const oldLanguages = 'en ar de es fr ja zh id hi it ms pt'.split(' ');
export const labels = ['positive', 'neutral', 'negative'];
export function meanScores(v) {
    const width = v.model === sentiboard ? 126 : 510;
    return labels.map((_, i) => v.chunks.reduce((s, c, j) => s + c[i] * Math.min(width, v.tokens - j * width) / v.tokens, 0));
}
function validReview(v) {
    return (((v.model === model || v.model === sentiboard) && languages.includes(v.language)) || (v.model === oldModel && oldLanguages.includes(v.language))) && typeof v.reason === 'string' && v.reason.trim() && v.reason.length <= 1000 && ['Accept', 'Reject', 'Abstain', ...labels.map(x => 'Change to ' + x)].includes(v.decision) && Number.isInteger(v.tokens) && v.tokens > 0 && v.tokens <= (v.model === sentiboard ? 504 : 2040) && Array.isArray(v.chunks) && v.chunks.length === Math.ceil(v.tokens / (v.model === sentiboard ? 126 : 510)) && v.chunks.every((c) => Array.isArray(c) && c.length === 3 && c.every(x => Number.isFinite(x) && x >= 0 && x <= 1) && Math.abs(c.reduce((a, b) => a + b) - 1) < 1e-6);
}
export const weights = '046f7e4cc46b399558fa9b2de966f6b0d42c69e4b01f582bfb4099b01a0bb5d7';
export const model = 'Xenova/twitter-roberta-base-sentiment-latest@f3ec4d0925f90c3ca7ee7814f52d6ee7cf180445 · q8 ' + weights + ' · ORT Web 1.22.0 WASM CPU · HF tokenizers 0.1.1 · mean softmax 510 v1 · positive neutral negative';
export const languages = ['en'];
export const sentiboard = 'KirillPo/sentiboard-models@9a956e320dfc9fbefd5d71725589ffa02b310889 · distilbert-1.0-onnx-int8 · SHA-256 46d83de03b437d1c2be1e034d060105c0c3836b82d16d5d3a64c7c6c2e9d5126 · tokenizer 79ea220416a57ca8acdf069d71875d5d2ddadef66021aeb6c120a7c546c04344 · ORT Web 1.22.0 CPU · HF tokenizers 0.1.1 · token-weighted mean softmax 126 v1 · positive neutral negative';
