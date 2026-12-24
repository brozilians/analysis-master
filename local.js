import { fromBook } from './qual.js';
const get = (id) => document.getElementById(id);
export function local(book) {
    const ix = fromBook(book);
    const history = ix.list('sentiment').reverse();
    get('reviewCount').textContent = 'Review history · ' + history.length + ' (latest 50 shown)';
    get('past').replaceChildren(...history.slice(0, 50).map(e => {
        const v = JSON.parse(e.text), p = document.createElement('pre'), d = ix.resolve(v.anchor);
        p.textContent = (d.stale ? 'Historical · ' : '') + d.label + ' · ' + e.at + ' · ' + v.decision + '\n' + JSON.stringify(v, null, 2);
        return p;
    }));
}
