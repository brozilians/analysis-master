import { digest } from './domain.js';
import { catalogue, compile, archive, csv } from './report.js';
import { value } from './qual.js';
import { methods } from './spec.js';
import { add, el, detail } from './integrate.js';
const kind = { theme: 'Qualitative finding', analysis: 'Quantitative analysis', integration: 'Mixed methods', panel: 'Longitudinal analysis' };
function chart(bars, i) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    function shape(tag, attr, text = '') {
        const n = document.createElementNS(svg.namespaceURI, tag);
        for (const [k, v] of Object.entries(attr))
            n.setAttribute(k, String(v));
        n.textContent = text;
        svg.append(n);
    }
    svg.setAttribute('viewBox', '0 0 640 ' + (bars.length * 38 + 18));
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-labelledby', 'title' + i + ' desc' + i);
    shape('title', { id: 'title' + i }, i + ' · ' + bars.map(b => b[0]).join(', '));
    shape('desc', { id: 'desc' + i }, bars.map(([k, v]) => k + ' ' + v).join('. ') + '. Bars start at zero.');
    shape('rect', { width: '100%', height: '100%', fill: '#f2f7f6' });
    const max = Math.max(1, ...bars.map(b => b[1]));
    bars.forEach(([name, count], j) => {
        const y = 14 + 38 * j, w = count / max * 380;
        const font = { 'font-size': 15, 'font-family': 'sans-serif', fill: '#173642', y: y + 16 };
        shape('text', { ...font, x: 14 }, name);
        shape('rect', { x: 184, y, width: w, height: 21, fill: name === 'Contrary' ? '#9c4926' : '#127367', rx: 2 });
        shape('text', { ...font, x: 194 + w }, String(count));
    });
    return svg;
}
function render(data) {
    const files = {}, paper = document.createElement('article');
    paper.className = 'paper';
    add(paper, 'div', 'Analysis Master   /   Research report', 'eyebrow');
    add(paper, 'h1', data.title);
    if (data.question)
        add(paper, 'p', data.question, 'lede');
    add(paper, 'p', 'Synthetic study · ' + data.sections.length + ' reviewed sections · ' + data.sources.length + ' source revisions · ' + data.policy.quotations + ' selected excerpts', 'fine');
    add(paper, 'p', 'Analyses describe associations only. Samples and denominators may differ by section. The builder excludes sentiment suggestions.');
    data.sections.forEach((section, i) => {
        const part = add(paper, 'section', '', 'result'), number = i + 1;
        add(part, 'div', String(number).padStart(2, '0') + '   /   ' + kind[section.kind], 'eyebrow');
        add(part, 'h2', section.heading);
        section.notes.forEach((t, j) => add(part, 'p', t, j ? 'fine' : ''));
        if (section.bars) {
            const svg = chart(section.bars, number);
            part.append(svg);
            files['figure-' + number + '.svg'] = new XMLSerializer().serializeToString(svg);
        }
        section.tables.forEach((sheet, j) => {
            const wrap = add(part, 'div', '', 'wrap');
            wrap.tabIndex = 0;
            wrap.setAttribute('role', 'region');
            wrap.setAttribute('aria-label', sheet.caption);
            const t = add(wrap, 'table');
            add(t, 'caption', sheet.caption);
            const row = add(add(t, 'thead'), 'tr');
            for (const h of sheet.head)
                add(row, 'th', h).scope = 'col';
            const body = add(t, 'tbody');
            for (const line of sheet.rows) {
                const tr = add(body, 'tr');
                for (const v of line)
                    add(tr, 'td', v === null ? '—' : typeof v === 'number' ? String(Number(v.toPrecision(5))) : v);
            }
            files['table-' + number + '-' + (j + 1) + '.csv'] = csv(sheet);
        });
        for (const q of section.quotes) {
            add(part, 'blockquote', q.text);
            add(part, 'p', q.ref, 'fine');
        }
        add(part, 'p', 'Result revision · ' + section.revision, 'fine');
    });
    const foot = add(paper, 'section', '', 'scope');
    add(foot, 'h2', 'Scope and reproduction');
    add(foot, 'p', data.omitted + ' other saved results omitted. ' + (data.policy.prose ? 'Analyst text included. ' : 'Analyst text withheld. ') + (data.policy.identifiers ? 'Participant or group labels enabled.' : 'Participant and group fields suppressed.') + ' Selected excerpts and prose may still identify people. Review small cells before sharing.');
    add(foot, 'p', 'Dashes denote unavailable values. Numbers are shown to five significant digits. Use the CSV tables for full precision and the manifest with the separate project backup for replay.', 'fine');
    add(foot, 'p', data.software + ' · ' + data.engine, 'fine');
    return { paper, files };
}
function action(p, text, fn, primary = false) {
    const b = add(p, 'button', text, primary ? 'primary' : '');
    b.onclick = async () => { b.disabled = true; el('reportStatus').textContent = ''; try {
        await fn();
    }
    catch (e) {
        el('reportStatus').textContent = String(e);
        el('builder').scrollTop = 0;
    }
    finally {
        b.disabled = false;
    } };
    return b;
}
function check(p, text) {
    const l = add(p, 'label'), c = add(l, 'input');
    c.type = 'checkbox';
    l.append(text);
    return c;
}
function field(p, text, initial) {
    const c = add(add(p, 'label', text), 'input');
    c.type = 'text';
    c.value = initial;
    c.maxLength = 160;
    return c;
}
function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
export function reportBuilder(b, current) {
    const dlg = el('builder');
    el('reports').onclick = () => {
        const form = el('reportOptions'), view = el('paper'), delivery = el('delivery');
        form.replaceChildren();
        form.hidden = false;
        view.replaceChildren();
        delivery.replaceChildren();
        el('reportStatus').textContent = '';
        dlg.showModal();
        dlg.scrollTop = 0;
        el('exitReport').onclick = () => dlg.close();
        const { entries, ix } = catalogue(b);
        const title = field(form, 'Report title', 'Research findings');
        add(form, 'h3', '1 · Choose findings');
        add(form, 'p', 'Select current results and give each a shareable heading. Include the measure, units and comparison order. Project labels stay here unless explicitly included.');
        const picks = [];
        const excluded = entries.filter(x => x.reason);
        if (excluded.length) {
            const list = detail(form, excluded.length + ' unavailable revisions');
            excluded.forEach(({ e, reason }) => add(list, 'p', e.title + ' · ' + reason));
        }
        for (const { e, reason } of entries) {
            if (reason)
                continue;
            const item = add(form, 'div', '', 'option'), box = check(item, kind[e.kind] + ' · ' + e.title + ' · ' + e.id.slice(0, 8)), sub = add(item, 'div', '', 'nested');
            sub.hidden = true;
            box.onchange = () => sub.hidden = !box.checked;
            const label = field(sub, 'Public heading and units', e.kind === 'analysis' ? methods[JSON.parse(e.text).spec.method] : kind[e.kind]);
            const quotes = [];
            if (e.kind === 'theme') {
                const list = detail(sub, 'Optional exact excerpts · may contain identifiers');
                for (const l of value(e).links) {
                    const a = ix.get(l.assignment), v = value(a);
                    quotes.push({ id: a.id, box: check(list, l.stance + ' · ' + v.quote.slice(0, 120) + (v.quote.length > 120 ? '…' : '')) });
                }
            }
            picks.push({ id: e.id, box, label, quotes });
        }
        if (!picks.length) {
            add(form, 'p', 'Save a statistical analysis, a theme linked to evidence, a reviewed joint display or a timeline first.');
            return;
        }
        add(form, 'h3', '2 · Choose disclosures');
        const privacy = add(form, 'div', '', 'optional');
        add(privacy, 'p', 'The default exports aggregates and technical revision IDs. Small groups, headings, prose or excerpts may identify people. No automatic anonymisation.');
        const prose = check(privacy, 'Include the question, theme interpretations and reviewed meta-inferences');
        const identifiers = check(privacy, 'Include participant IDs and group values in mixed displays and IDs on excerpts');
        action(form, 'Preview report', async () => {
            const active = picks.filter(v => v.box.checked);
            const choice = { ids: active.map(x => x.id), labels: Object.fromEntries(active.map(x => [x.id, x.label.value])), quotes: [...new Set(active.flatMap(x => x.quotes.filter(q => q.box.checked).map(q => q.id)))], identifiers: identifiers.checked, prose: prose.checked, title: title.value };
            await current();
            const data = await compile(b, choice);
            const { paper, files } = render(data);
            const css = await fetch('./print.css').then(r => { if (!r.ok)
                throw Error('Report stylesheet unavailable'); return r.text(); });
            if (!dlg.open)
                return;
            const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;;style-src &#39;unsafe-inline&#39;;base-uri &#39;none&#39;;form-action &#39;none&#39;"><title>Research report</title><style>' + css + '</style></head><body>' + paper.outerHTML + '</body></html>';
            files['report.html'] = html;
            const hashes = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([name, text]) => [name, await digest(text)])));
            if (!dlg.open)
                return;
            form.hidden = true;
            action(view, 'Edit selections', () => { view.replaceChildren(); delivery.replaceChildren(); form.hidden = false; title.focus(); });
            view.append(paper);
            add(delivery, 'h3', '3 · Review and export');
            const confirm = check(delivery, 'I reviewed the numbers, wording, exact excerpts and privacy of all selected findings.');
            add(delivery, 'p', 'Open the HTML locally to print or save a PDF. The package also includes editable tables, available charts and a reproducibility manifest. Keep the project backup separate.');
            const verify = () => { if (!dlg.open || !delivery.contains(confirm) || !confirm.checked)
                throw Error('Review and confirm the preview before export.'); };
            const save = action(delivery, 'Download report package', async () => {
                await current();
                verify();
                const manifest = JSON.stringify({ ...data, reviewed: true, sha256: hashes }, null, 2);
                download('research-report.zip', archive({ ...files, 'manifest.json': manifest }));
            }, true);
            const print = action(delivery, 'Download print HTML', async () => { await current(); verify(); download('report.html', new Blob([html], { type: 'text/html;charset=utf-8' })); });
            save.disabled = print.disabled = true;
            confirm.onchange = () => save.disabled = print.disabled = !confirm.checked;
            dlg.scrollTop = 0;
            view.querySelector('button')?.focus();
        }, true);
    };
}
