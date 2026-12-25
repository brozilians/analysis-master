import { digest } from './domain.js';
import { fromBook, value, roles } from './qual.js';
import { build, relevant } from './joint.js';
import { panel } from './panel.js';
import { engine, methods, prepare } from './spec.js';
import { analyze } from './analysis.js';
import { crc32 } from './files.js';
import { requireOK as ok } from './table.js';
export const hashResult = (out) => digest(JSON.stringify(out, (_, v) => typeof v === 'number' ? Number(v.toPrecision(10)) : v));
function known(data, keys) {
    ok(Object.keys(data).every(k => keys.split(' ').includes(k)), 'Unexpected parameter. Save a fresh result before exporting.');
}
const supported = ['summary', 'pearson', 'spearman', 'paired', 'signed', 'ols', 'logit'];
export function catalogue(b) {
    const ix = fromBook(b), question = ix.heads.get(b.question), revision = b.events.findLast(e => relevant.includes(e.kind)).id;
    function reason(e) {
        if (!ix.current(e))
            return 'Replaced revision';
        if (e.kind === 'theme')
            return ix.status(e).length ? 'Review stale evidence' : !value(e).links.length ? 'No linked evidence' : '';
        const a = JSON.parse(e.text);
        if (e.kind === 'integration')
            return a.plan.revision !== revision ? 'Recompute joint display' : '';
        if (e.kind === 'analysis' && !supported.includes(a.spec.method))
            return 'Use the dedicated analysis export for this method';
        if (a.question !== question.id || !ix.current(ix.get(a.source)) || !ix.current(ix.get(e.target)))
            return 'Inputs changed · recompute';
        return '';
    }
    const entries = ['theme', 'analysis', 'integration', 'panel'].flatMap(k => b.events.filter(e => e.kind === k).map(e => ({ e, reason: reason(e) })));
    return { ix, question, entries };
}
export async function compile(b, choice) {
    const { ix, question, entries } = catalogue(b);
    ok(choice.ids.length && choice.ids.length <= 20 && new Set(choice.ids).size === choice.ids.length, 'Select 1–20 distinct results.');
    ok(choice.title.trim() && choice.title.length <= 160, 'Give the report a short title.');
    const sections = [], sources = new Map(), maps = new Map(), refs = [], selected = new Set(choice.quotes);
    async function source(id) {
        if (sources.has(id))
            return;
        const s = ix.get(id);
        ok(ix.current(s), 'Revised source.');
        sources.set(id, { revision: id, sha256: s.kind === 'note' ? await digest(s.text) : ix.src(s).sha });
    }
    async function mapping(id) {
        const m = ix.get(id, 'mapping');
        ok(ix.current(m), 'Revised mapping.');
        await source(m.target);
        maps.set(id, { revision: id, source: m.target, dictionaryHash: await digest(m.text) });
        return { grid: ix.src(ix.get(m.target)).grid, r: ix.recipe(m) };
    }
    async function quant(e) {
        const a = JSON.parse(e.text), spec = a.spec, { grid, r } = await mapping(e.target);
        known(a, 'source question engine signature spec');
        known(spec, 'method columns design confirmed alpha alternative missing adjust bins overlay reverse');
        ok(a.question === question.id && a.engine === engine && supported.includes(spec.method), 'Outdated or unsupported analysis.');
        const result = analyze(grid, r, spec);
        ok(await hashResult(result) === a.signature, 'Statistical fingerprint mismatch. Recompute first.');
        return { result, a, spec, audit: prepare(grid, r, spec) };
    }
    for (const id of choice.ids) {
        const item = entries.find(x => x.e.id === id);
        ok(item && !item.reason, 'Unavailable or stale selection. Review the result first.');
        const { e } = item;
        const heading = choice.labels[id]?.trim();
        ok(heading && heading.length <= 160, 'Provide a safe display label with units for each result.');
        const s = { revision: id, kind: e.kind, heading, notes: [], tables: [], quotes: [] };
        const sheet = (caption, head, rows) => s.tables.push({ caption, head, rows });
        const revision = { id, kind: e.kind, hash: await digest(e.text) };
        if (e.kind === 'theme') {
            const t = value(e), evidence = [];
            if (choice.prose)
                s.notes.push(t.description, t.reason);
            const counts = roles.map(k => [k, t.links.filter(l => l.stance === k).length]);
            sheet('Linked excerpts by role', ['Role', 'Assignments'], counts);
            s.notes.push('Counts describe linked assignments. Passages can overlap and one person can contribute more than once.');
            s.bars = counts;
            for (const l of t.links) {
                const a = ix.get(l.assignment, 'assignment'), v = value(a), d = ix.checkAnchor(v);
                ok(!ix.status(a).length && !v.codes.some(c => ix.status(ix.get(c)).length), 'Review changed codes or quotations.');
                await source(v.source);
                if (v.map)
                    await mapping(v.map);
                const included = choice.quotes.includes(a.id);
                selected.delete(a.id);
                evidence.push({ assignment: a.id, source: v.source, mapping: v.map, codes: v.codes, stance: l.stance, included, ...(included ? { record: v.row + 1, column: v.col + 1, start: v.start, end: v.end, sha256: await digest(v.quote) } : {}) });
                if (included)
                    s.quotes.push({ text: v.quote, ref: l.stance + ' · source ' + v.source + ' · ' + (v.map ? 'record ' + (v.row + 1) + ', field ' + (v.col + 1) + ' · ' : '') + 'UTF-16 [' + v.start + ', ' + v.end + ')' + (choice.identifiers && d.person ? ' · ' + d.person : '') });
            }
            refs.push({ ...revision, evidence });
        }
        else if (e.kind === 'analysis') {
            const { result, a, spec, audit } = await quant(e);
            s.notes.push(methods[spec.method] + ' · ' + audit.used.length + ' eligible of ' + audit.rows.length + ' records. Excluded · ' + audit.excluded.filtered + ' filtered, ' + audit.excluded.missing + ' incomplete, ' + audit.excluded.invalid + ' invalid.');
            const names = { n: 'Eligible records', sd: 'Sample SD', mean: 'Mean', lower: 'Interval lower', upper: 'Interval upper', se: 'Standard error', p: 'p value', difference: 'Mean difference', df: 'Degrees of freedom', r: 'Correlation', dz: 'Cohen’s dz', q1: 'First quartile', q3: 'Third quartile' };
            sheet('Statistical estimates', ['Statistic', 'Value'], Object.entries(result.metrics).filter(([k]) => !['lowFence', 'highFence', 'lowWhisker', 'highWhisker'].includes(k)).map(([k, v]) => [names[k] || k, v]));
            for (const t of result.tables.filter(t => t.title === 'Coefficients'))
                sheet(t.title, t.head, t.rows.map((row, i) => [i ? 'Predictor ' + i : 'Intercept', ...row.slice(1)]));
            if (spec.method === 'summary')
                s.notes.push('Sample SD uses n − 1. Summaries describe records. Repeated observations may belong to the same participant.');
            else
                s.notes.push('Alternative · ' + spec.alternative + ' · α ' + spec.alpha + '. Interpret uncertainty under the stated design and sampling assumptions.', ...result.notes.filter(n => !n.startsWith('Box shows')));
            for (const w of result.warnings)
                s.notes.push(w.includes(' · ') ? 'Diagnostic · ' + w.split(' · ').at(-1) : w);
            refs.push({ ...revision, source: a.source, mapping: e.target, spec, signature: a.signature, excluded: audit.excluded });
        }
        else if (e.kind === 'integration') {
            const v = value(e), p = v.plan;
            known(p, 'version unit diary ratings text measure group focus run revision');
            await mapping(p.diary);
            await mapping(p.ratings);
            const x = build(ix, p), t = x.total;
            const linked = p.run ? (await quant(ix.get(p.run, 'analysis'))).a : null;
            if (v.reviews) {
                const review = new Map(v.reviews.map(y => [y.record, y.label]));
                s.notes.push('Human review · ' + v.stance + ' · ' + review.size + ' reviewed of ' + t.paired + ' eligible pairs. One response per participant. No automated judgement.');
                if (choice.prose)
                    s.notes.push(v.note);
                sheet('Question comparison', ['Group', 'People', 'Paired', 'Mean', 'Consistent', 'Contrary', 'Unclear', 'Pending', 'Incomplete'], x.groups.map((g, i) => {
                    const labels = x.rows.filter(r => r.group === g.group).map(r => review.get(r.measureRecord));
                    return [choice.identifiers ? String(g.group ?? 'Unassigned') : 'Group ' + (i + 1), g.participants, g.paired, g.mean, ...['Consistent', 'Contrary', 'Unclear'].map(l => labels.filter(y => y === l).length), g.paired - labels.filter(Boolean).length, g.participants - g.paired];
                }));
                if (choice.identifiers)
                    sheet('Case audit', ['ID', 'Record', 'Value', 'Review'], x.rows.map(r => [r.id, r.measureRecord, r.measure?.state === 'valid' ? Number(r.measure.value) : null, review.get(r.measureRecord) ?? (r.denominator && r.measure?.state === 'valid' ? 'Pending' : 'Incomplete')]));
                refs.push({ ...revision, plan: p, signature: await hashResult(x) });
                sections.push(s);
                continue;
            }
            s.notes.push('Reviewed relationship · ' + v.stance + '. ' + t.present + ' of ' + t.observed + ' participants with usable text had linked evidence. ' + t.excerpts + ' excerpts in ' + t.covered + ' of ' + t.documents + ' diary records.');
            if (choice.prose)
                s.notes.push(v.note);
            sheet('Joint display by group', ['Group', 'People', 'Usable text', 'Evidence', 'Paired n', 'Mean'], x.groups.map((g, i) => [choice.identifiers ? String(g.group ?? 'Unassigned') : 'Group ' + (i + 1), g.participants, g.observed, g.present, g.paired, g.mean]));
            if (choice.identifiers)
                sheet('Participant review', ['ID', 'Group', 'Measure', 'Excerpts', 'Records'], x.rows.map(r => [r.id, String(r.group ?? '—'), r.measure ? String(r.measure.value ?? r.measure.state) : 'Unmatched', r.count, r.denominator]));
            s.notes.push('One contribution per person with usable diary text and a valid measure. Paired mean ' + (t.mean === null ? 'unavailable' : Number(t.mean.toPrecision(5))) + ' across ' + t.paired + ' of ' + t.participants + '. Diary only · ' + x.onlyDiary.length + '. Measure table only · ' + x.onlyMeasure.length + '. Missing text is unknown. Presence includes contrary evidence.');
            refs.push({ ...revision, plan: p, linked, signature: await hashResult(x) });
        }
        else {
            const a = JSON.parse(e.text), { grid, r } = await mapping(e.target), x = panel(grid, r, a.plan), t = x.total;
            ok(await hashResult(x) === a.signature, 'Timeline fingerprint mismatch. Recompute first.');
            s.notes.push(t.participants + ' people · ' + a.plan.zone + ' · next calendar day. Distinct participant, local date and window. No imputation.');
            s.bars = [['Person-days', t.days], ['Evening and morning', t.pairs], ['All three windows', t.complete]];
            sheet('Coverage', ['Sequence', 'Count'], s.bars);
            sheet('Within-person estimates', ['Outcome', 'People', 'Mean', '95% lower', '95% upper', 'p'], [x.slope, x.change].map((z, i) => [i ? 'Morning change' : 'Recovery per hobby point', z.n, z.mean, z.interval?.lower ?? null, z.interval?.upper ?? null, z.interval?.p ?? null]));
            sheet('Between-person summaries', ['Window', 'People', 'Mean', 'Sample SD'], [t.hobby, t.recovery, t.work].map((v, i) => [['Evening hobby', 'Morning recovery', 'After work'][i], v.n, v.mean, v.sd]));
            s.notes.push('Each person has equal weight. Slopes require three pairs and varying hobby scores. Change is recovery after minus before a rated evening. Work uses complete sequences. Missing days and time trends may affect estimates.');
            s.notes.push(a.plan.independent ? 'Exploratory two-sided t intervals and tests assume independent participants and approximately normal participant estimates. No multiplicity adjustment.' : 'Inference disabled.');
            for (const [i, z] of [x.slope, x.change].entries())
                if (z.reason)
                    s.notes.push((i ? 'Change' : 'Slope') + ' · ' + z.reason);
            refs.push({ ...revision, plan: a.plan, signature: a.signature, mapping: e.target, source: a.source });
        }
        sections.push(s);
    }
    ok(!selected.size, 'Choose excerpts only from selected findings.');
    const manifest = { software: 'Analysis Master 0.14.2', engine, modelsUsed: [], project: b.id, questionRevision: question.id, title: choice.title, question: choice.prose ? question.text : '', policy: { prose: choice.prose, identifiers: choice.identifiers, quotations: sections.reduce((n, s) => n + s.quotes.length, 0) }, sources: [...sources.values()], replay: 'Restore the separate project backup. Match immutable revision IDs and mapping fingerprints. Reselect the headings, disclosures and excerpts recorded here. The manifest excludes raw dictionaries.', mappings: [...maps.values()], revisions: refs, sections, omitted: entries.length - sections.length };
    ok(new Blob([JSON.stringify(manifest)]).size < 2000000, 'Choose fewer results or excerpts.');
    return manifest;
}
export function csv(sheet) {
    function escape(v) {
        let text = String(v ?? '');
        if (typeof v === 'string' && /^[\s\p{Cf}]*[=+@\-＝＋－＠]|^[\t\r\n]/u.test(text))
            text = "'" + text;
        return '"' + text.replaceAll('"', '""') + '"';
    }
    return '\ufeff' + [sheet.head, ...sheet.rows].map(row => row.map(escape).join(',')).join('\r\n') + '\r\n';
}
export function archive(files) {
    const parts = [], central = [];
    const enc = new TextEncoder();
    let offset = 0, size = 0;
    const u = (...numbers) => new Uint8Array(numbers.flatMap(n => [n & 255, n >>> 8 & 255]));
    const l = (n) => u(n, n >>> 16);
    const names = Object.keys(files);
    for (const file of names) {
        ok(/^[a-z0-9.-]+$/.test(file), 'Invalid export path.');
        const name = enc.encode(file), body = enc.encode(files[file]), len = body.length;
        const info = [u(20, 0, 0, 0, 33), l(crc32(body)), l(len), l(len), u(name.length, 0)];
        parts.push(l(0x04034b50), ...info, name, body);
        central.push(l(0x02014b50), u(20), ...info, u(0, 0, 0), l(0), l(offset), name);
        offset += 30 + name.length + len;
        size += 46 + name.length;
    }
    return new Blob([...parts, ...central, l(0x06054b50), u(0, 0, names.length, names.length), l(size), l(offset), u(0)], { type: 'application/zip' });
}
