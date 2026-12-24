import { value, colors } from './qual.js';
import { requireOK as check } from './table.js';
export const normalize = (s) => s.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
export const blank = () => ({ author: '', version: '', reference: '' });
export const v2 = 'analysis-master-codebook-2';
function strictJSON(raw) {
    check(new Blob([raw]).size <= 262144, 'Codebook exceeds 256 KiB.');
    const stack = [];
    for (const hit of raw.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]/g)) {
        const token = hit[0];
        if (token === '{' || token === '[') {
            stack.push(new Set());
            check(stack.length <= 6, 'Unexpected nesting.');
        }
        else if (token === '}' || token === ']')
            stack.pop();
        else if (token.endsWith(':')) {
            const name = JSON.parse(token.slice(0, -1));
            const keys = stack.at(-1);
            check(keys && !keys.has(name), 'Duplicate or misplaced JSON field.');
            keys.add(name);
        }
    }
    return JSON.parse(raw);
}
function fields(x, names, extra = '') {
    const keys = names.split(' ');
    check(x && typeof x === 'object' && !Array.isArray(x) && keys.every(k => typeof x[k] === 'string' && x[k].length <= 8000) && Object.keys(x).every(k => [...keys, ...extra.split(' ').filter(Boolean)].includes(k)), 'Missing, unknown or oversized template fields.');
}
export function provenance(x) {
    fields(x, 'author version reference');
    check(x.author.length <= 240 && x.version.length <= 120 && x.reference.length <= 2000, 'Shorten provenance fields.');
    return x;
}
export function parseTemplate(raw, ix) {
    const data = strictJSON(raw), legacy = data?.format === 'analysis-master-codebook-1';
    fields(data, 'format', legacy ? 'codes' : 'codes themes');
    check((legacy || data.format === v2) && Array.isArray(data.codes) && data.codes.length > 0 && data.codes.length <= 200, 'Choose a version 1 or 2 template with 1–200 codes.');
    const names = new Set(ix?.active().map(c => normalize(c.title))), topics = new Set(ix?.list('theme').map(t => normalize(t.title)));
    function name(t, set) {
        const n = normalize(t);
        check(n && t.length <= 240 && t === t.trim() && !/[\r\n\0]/.test(t) && !set.has(n), 'Duplicate, blank or invalid name · ' + t.slice(0, 80));
        set.add(n);
    }
    check(!ix || ix.active().length + data.codes.length <= 200, 'At most 200 active codes per project.');
    const themes = legacy ? [] : data.themes;
    check(Array.isArray(themes) && themes.length <= 100, 'Use at most 100 themes per template.');
    for (const t of themes) {
        fields(t, 'title description', 'provenance');
        name(t.title, topics);
        provenance(t.provenance);
        check(t.description.trim(), 'A theme needs a description.');
    }
    const codes = data.codes.map((item, i) => {
        fields(item, legacy ? 'title definition include exclude color' : 'title definition include exclude color example', legacy ? 'parent' : 'parent theme provenance');
        const c = legacy ? { ...item, theme: -1, example: '', provenance: blank() } : item;
        name(c.title, names);
        provenance(c.provenance);
        check(c.definition.trim() && colors.includes(c.color) && Number.isInteger(c.parent) && c.parent >= -1 && c.parent < i && Number.isInteger(c.theme) && c.theme >= -1 && c.theme < themes.length, 'Invalid definition, color, parent or theme at code ' + (i + 1));
        return c;
    });
    return { format: String(data.format), codes, themes };
}
export function template(ix, examples = false, includeThemes = false) {
    const active = ix.active().sort((a, b) => ix.path(a.key).length - ix.path(b.key).length);
    const themes = includeThemes ? ix.list('theme') : [];
    const data = { format: v2, themes: themes.map(e => {
            const t = value(e);
            return { title: e.title, description: t.description, provenance: t.provenance ?? blank() };
        }), codes: active.map(e => {
            const c = value(e);
            return { title: e.title, definition: c.definition, include: c.include, exclude: c.exclude, color: c.color, parent: c.parent ? active.findIndex(p => p.key === c.parent) : -1, example: examples ? c.example : '', theme: themes.findIndex(t => t.key === c.framework), provenance: c.provenance ?? blank() };
        }) };
    parseTemplate(JSON.stringify(data, null, 2));
    return data;
}
