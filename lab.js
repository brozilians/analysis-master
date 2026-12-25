import { append, latest, pack, digest, uuid } from './domain.js';
import { requireOK as ok } from './table.js';
import { methods, labels, prepare, groups, isDesc, isPaired, model, directional, categorical, engine } from './spec.js';
import { plot, fmt, prob } from './plot.js';
const el = (s) => document.getElementById(s);
const dialog = () => el('lab');
function add(parent, k, t = '', cls = '') {
    const n = document.createElement(k);
    n.className = cls;
    n.textContent = t;
    parent.append(n);
    return n;
}
function msg(t, bad = false) { el('labStatus').textContent = t; el('labStatus').className = bad ? 'warn' : ''; }
function button(p, label, fn, cls = '') {
    const n = add(p, 'button', label, cls);
    n.onclick = async () => { try {
        await fn();
    }
    catch (e) {
        msg(String(e), true);
    } };
    return n;
}
function option(p, title, options, value = '') {
    const label = add(p, 'label', title), box = add(label, 'select');
    box.setAttribute('aria-label', title);
    for (const [k, v] of options)
        box.add(new Option(v, k));
    if (options.some(o => o[0] === value))
        box.value = value;
    return box;
}
function check(p, title, value = false) {
    const l = add(p, 'label', '', 'checkField'), box = add(l, 'input');
    box.type = 'checkbox';
    box.checked = value;
    l.append(' ' + title);
    return box;
}
function details(p, title) { const d = add(p, 'details'); add(d, 'summary', title); return d; }
function table(parent, head, rows) {
    const div = add(parent, 'div', '', 'scroll');
    div.tabIndex = 0;
    const t = add(div, 'table'), h = add(add(t, 'thead'), 'tr');
    head.forEach(v => add(h, 'th', v).scope = 'col');
    const body = add(t, 'tbody');
    let offset = 0;
    function page() {
        body.replaceChildren();
        for (const row of rows.slice(offset, offset + 50)) {
            const tr = add(body, 'tr');
            row.forEach((v, i) => add(tr, 'td', typeof v !== 'number' ? v : head[i] === 'p' || head[i] === 'Adjusted p' ? prob(v) : fmt(v)));
        }
    }
    page();
    if (rows.length > 50) {
        const nav = add(parent, 'div');
        button(nav, 'Previous 50', () => { offset = Math.max(0, offset - 50); update(); });
        button(nav, 'Next 50', () => { if (offset + 50 < rows.length)
            offset += 50; update(); });
        const status = add(nav, 'span');
        function update() { page(); status.textContent = (offset + 1) + '–' + Math.min(offset + 50, rows.length) + ' of ' + rows.length; div.scrollTop = 0; }
        update();
    }
}
function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
const titles = { r: 'Correlation', n: 'Eligible n', mean: 'Mean', p: 'p value', lower: 'CI lower', upper: 'CI upper', sd: 'Sample SD', difference: 'Mean difference', condition: 'Condition number', minExpected: 'Minimum expected', chi2: 'χ²', cramerV: 'Cramér’s V', rankBiserial: 'Rank biserial', dz: 'Cohen’s dz', etaSquared: 'η²', R2: 'R²', adjustedR2: 'Adjusted R²', rmse: 'Residual SD', leveneF: 'Levene F', leveneP: 'Levene p', McFadden: 'McFadden pseudo-R²', oddsRatio: 'Odds ratio', riskDifference: 'Risk difference', logLikelihood: 'Log likelihood', df1: 'Numerator df', df2: 'Residual df', se: 'SE' };
function advice(s) {
    if (s.design === 'clustered' || s.design === 'repeated')
        return 'Use descriptive summaries only. A clustered or longitudinal model is required for inference. Rows are not independent.';
    if (s.design === 'paired')
        return 'Two comparable measurements in the same row? Use paired t for approximately normal differences, or signed rank for symmetric differences. Long-format pairs are unsupported.';
    if (s.method === 'summary' || s.method === 'frequency')
        return 'Choose summaries for measurements and frequencies for categories. Confirm units, scale direction and missing codes in the dictionary.';
    if (categorical(s.method))
        return 'Two categorical variables? Inspect counts first. Use chi-square for adequate expected cells or Fisher for sparse 2 × 2 tables.';
    if (model(s.method))
        return 'Use linear regression for a continuous outcome and logistic only for a binary 0/1 outcome. Select prespecified numeric predictors. No automatic variable selection.';
    if (groups(s.method))
        return 'Use Welch for two independent means. Use Mann–Whitney for rank ordering. Compare three or more means with ANOVA only when spread and design support it.';
    return 'Use Pearson for linear association and Spearman for monotone ranks. Inspect shape and influential observations. Neither establishes causation.';
}
function recommendations(p, s) {
    const d = details(p, 'Design advisor');
    const goal = option(d, 'Research goal', [['describe', 'Describe one measure'], ['association', 'Relate two measures'], ['difference', 'Compare scores'], ['categories', 'Compare category counts'], ['model', 'Model an outcome']]);
    const scale = option(d, 'Measurement scale', [['numeric', 'Continuous'], ['rank', 'Ordinal'], ['group', 'Categorical'], ['binary', 'Binary 0/1']]);
    const count = option(d, 'Number of groups', [['two', 'Two'], ['many', 'Three or more']]);
    const answer = add(d, 'p', advice(s));
    answer.role = 'status';
    function suggest() {
        const paired = s.design === 'paired', numeric = scale.value === 'numeric', ordinal = scale.value === 'rank';
        let rec = '';
        if (goal.value === 'describe')
            rec = numeric ? 'Descriptive statistics. Inspect spread and outlier flags.' : 'Frequencies. Keep the observed category counts.';
        else if (s.design === 'clustered' || s.design === 'repeated')
            rec = 'Descriptive summaries only. Use a validated clustered or repeated-measures model for inference.';
        else if (paired && goal.value !== 'difference')
            rec = 'This workspace supports matched pairs for differences only. Check the study design.';
        else if (goal.value === 'association')
            rec = numeric ? 'Pearson for a linear association. Check the scatterplot first. Spearman is an option for a monotone association.' : ordinal ? 'Spearman correlation after a documented numeric ordering.' : 'Try a descriptive cross-tabulation.';
        else if (goal.value === 'difference') {
            if (!numeric && !ordinal)
                rec = 'Categorical outcomes require a different procedure. Matched categorical tests are unavailable.';
            else if (paired)
                rec = count.value === 'many' ? 'More than two repeated measures require another model.' : numeric ? 'Paired t if differences are approximately normal. Check that each row contains exactly one matched pair.' : 'Signed rank for symmetric, meaningfully ranked differences. Otherwise seek a validated alternative.';
            else if (count.value === 'many')
                rec = numeric ? 'One-way ANOVA if errors have comparable variance. Review spread and use adjusted comparisons.' : 'An ordinal multi-group test is unavailable.';
            else
                rec = numeric ? 'Welch independent t for a mean difference. Check each group’s distribution.' : 'Mann–Whitney for rank ordering with independent observations.';
        }
        else if (goal.value === 'model')
            rec = numeric ? 'Linear regression. Check linearity, residual spread and influential observations.' : scale.value === 'binary' ? 'Binary logistic regression. Check event counts and separation.' : 'No validated model for this outcome type here.';
        else
            rec = 'Cross-tabulate first. Use Pearson chi-square for adequate expected counts or Fisher for a sparse 2 × 2 table.';
        answer.textContent = rec + ' Select and confirm the method yourself.';
    }
    goal.onchange = scale.onchange = count.onchange = suggest;
    button(d, 'Suggest method', suggest);
}
const specOf = (e) => JSON.parse(e.text);
const signature = (out) => digest(JSON.stringify(out, (_, v) => typeof v === 'number' ? Number(v.toPrecision(10)) : v));
let running;
export function lab(book, save) {
    const sources = book.events.filter(e => e.kind === 'source' && latest(book, e.key) === e);
    const runs = book.events.filter(e => e.kind === 'analysis').reverse();
    const events = new Map(book.events.map(e => [e.id, e]));
    const q = latest(book, book.question);
    function stale(e) {
        const a = specOf(e), source = events.get(a.source), mapping = events.get(e.target);
        return latest(book, source.key) !== source || latest(book, mapping.key) !== mapping || a.question !== q.id;
    }
    el('savedN').textContent = runs.length + ' saved · ' + runs.filter(stale).length + ' stale';
    let locked = false;
    const stop = () => { running?.terminate(); running = undefined; };
    el('labExit').onclick = () => { if (!locked) {
        stop();
        dialog().close();
    } };
    dialog().oncancel = e => { if (locked)
        e.preventDefault();
    else
        stop(); };
    const preferred = sources.find(s => {
        const r = JSON.parse(latest(book, 'map-' + s.id).text);
        return labels(r).some((c, i) => c.type === 'number' && i !== r.person && i !== r.session);
    });
    el('quant').onclick = () => {
        if (dialog().parentElement === el('dock')) {
            dialog().show();
            setup(runs.find(e => !stale(e) && specOf(e).spec.method === "summary"));
        }
        else {
            dialog().showModal();
            setup();
        }
    };
    function setup(saved, source = preferred ?? sources[0], method = 'summary', keep = []) {
        stop();
        msg('');
        const cfg = el('controls'), display = el('result');
        cfg.replaceChildren();
        display.replaceChildren();
        el('labProject').textContent = q.title;
        const review = () => { stop(); dialog().close(); el('steps').querySelectorAll('button')[1].click(); };
        if (!sources.length) {
            add(cfg, 'p', 'Import a table and map your measurement as Number.');
            button(cfg, 'Review fields or import data', review);
            return;
        }
        if (runs.length) {
            const history = option(cfg, 'Saved analyses', [['', 'New analysis'], ...runs.map(e => [e.id, (stale(e) ? 'Stale · ' : '') + e.title + ' · ' + e.id.slice(0, 6)])], saved?.id);
            history.onchange = () => setup(events.get(history.value));
        }
        const savedRun = saved ? specOf(saved) : undefined, stored = savedRun?.spec;
        if (savedRun) {
            source = events.get(savedRun.source);
            method = savedRun.spec.method;
        }
        const mapping = saved ? events.get(saved.target) : latest(book, 'map-' + source.id);
        const src = JSON.parse(source.text), recipe = JSON.parse(mapping.text);
        const cols = labels(recipe);
        const sourceField = option(cfg, 'Table', (saved ? [source] : sources).map(e => [e.id, e.title + ' · ' + e.id.slice(0, 6)]), source.id);
        sourceField.onchange = () => setup(undefined, events.get(sourceField.value), method);
        const methodField = option(cfg, 'Method', Object.entries(methods), method);
        methodField.onchange = () => setup(undefined, source, methodField.value, [x.value, y?.value ?? ""]);
        const inputs = add(cfg, 'section');
        const numeric = cols.map((c, i) => ({ c, i })).filter(o => o.c.type === 'number' && ![recipe.person, recipe.session].includes(o.i)).map(o => [String(o.i), o.c.name]);
        const all = cols.map((c, i) => [String(i), c.name + ' · ' + c.type]).sort(([a], [b]) => Number([recipe.person, recipe.session].includes(+a)) - Number([recipe.person, recipe.session].includes(+b)));
        const factors = all.filter(([k]) => ![recipe.person, recipe.session].includes(+k) && cols[+k].type !== 'number');
        const first = categorical(method) ? all : numeric;
        const second = groups(method) || categorical(method) ? all : numeric;
        const x = option(inputs, model(method) || groups(method) ? 'Outcome' : 'First variable', [['', 'Choose a field'], ...first], String(stored?.columns[0] ?? first.find(c => c[0] === keep[0])?.[0] ?? first[0]?.[0] ?? ''));
        const y = method === 'summary' || method === 'frequency' || model(method) ? null : option(inputs, groups(method) ? 'Group' : 'Second variable', [['', 'Choose a field'], ...second], String(stored?.columns[1] ?? second.find(c => c[0] === keep[1] && c[0] !== x.value)?.[0] ?? (groups(method) ? factors : second).find(c => c[0] !== x.value)?.[0] ?? ''));
        const predictors = new Map();
        if (model(method)) {
            add(inputs, 'h2', 'Predictors · choose 1–5');
            for (const [i, name] of numeric)
                predictors.set(+i, check(inputs, name, !!stored?.columns.slice(1).includes(+i)));
        }
        const design = option(inputs, 'Observation design', [['independent', 'Independent records'], ['paired', 'Paired · one pair per row'], ['repeated', 'Repeated within person'], ['clustered', 'Clustered records']], stored?.design ?? (isPaired(method) ? 'paired' : 'independent'));
        const example = method === 'summary' && src.sha === 'cfb7e12b9ae2dbf537c6bca2adc62d3e7a61740b6f807d6d8e14370b8b2d5f05' && mapping === book.events.find(e => e.key === mapping.key);
        const missing = option(inputs, 'Incomplete records', [['strict', 'Stop on missing or invalid'], ['complete', 'Exclude explicitly · complete cases']], stored?.missing ?? (example ? 'complete' : 'strict'));
        if (example)
            add(inputs, 'p', 'Sample hours · one blank. Complete cases exclude it and retain zero.');
        const extra = details(inputs, 'Inference and display settings');
        const alpha = option(extra, 'Alpha', [['0.01', '0.01 · 99% CI'], ['0.05', '0.05 · 95% CI'], ['0.1', '0.10 · 90% CI']], String(stored?.alpha ?? .05));
        const alt = option(extra, 'Alternative', [['two-sided', 'Two-sided'], ['less', 'Less'], ['greater', 'Greater']], stored?.alternative);
        alt.disabled = !directional(method);
        if (!directional(method))
            alt.parentElement.hidden = true;
        const reverse = check(extra, 'Reverse groups or Fisher rows', stored?.reverse ?? false);
        reverse.parentElement.hidden = !['welch', 'mann', 'fisher'].includes(method);
        const adj = option(extra, 'Multiplicity', [['holm', 'Holm'], ['bonferroni', 'Bonferroni']], stored?.adjust);
        adj.parentElement.hidden = !(method === 'anova' || model(method));
        const bins = option(extra, 'Histogram bins', [3, 5, 8, 10, 15, 20, 30].map(n => [String(n), String(n)]), String(stored?.bins ?? 8));
        bins.parentElement.hidden = !(groups(method) || isPaired(method) || method === 'summary');
        const overlay = check(extra, 'Show fitted line', stored?.overlay ?? true);
        overlay.parentElement.hidden = method !== 'pearson' && method !== 'ols';
        const confirm = check(inputs, 'I confirm independent units across rows', stored?.confirmed ?? false);
        confirm.parentElement.hidden = isDesc(method);
        const read = () => ({ method, columns: [x.value === '' ? -1 : +x.value, ...(y ? [y.value === '' ? -1 : +y.value] : []), ...[...predictors].filter(([, c]) => c.checked).map(([i]) => i)], design: design.value, alpha: +alpha.value, alternative: alt.value, missing: missing.value, adjust: adj.value, bins: +bins.value, overlay: overlay.checked, reverse: reverse.checked, confirmed: confirm.checked });
        const hint = add(cfg, 'p', '', 'warn');
        hint.setAttribute('role', 'status');
        const fix = button(cfg, 'Review fields or import data', review);
        const run = button(cfg, saved ? 'Reproduce analysis' : 'Run analysis', () => execute(), 'primary');
        const cancel = button(cfg, 'Cancel run', () => { stop(); run.disabled = false; cancel.hidden = true; msg('Cancelled. No result was saved.'); });
        cancel.hidden = true;
        const adviceBox = add(cfg, 'div');
        add(cfg, 'p', 'Computes on this device · 8 MiB project limit for new analysis saves.', 'labHelp');
        const preview = () => {
            stop();
            run.disabled = false;
            cancel.hidden = true;
            display.replaceChildren();
            msg('');
            const spec = read();
            const absent = !first.length;
            const pair = !!y || model(method);
            const short = pair && !second.some(c => c[0] !== x.value && !([recipe.person, recipe.session].includes(+c[0]) && !isDesc(method)));
            x.disabled = !!saved || absent;
            if (absent)
                x.options[0].text = 'No numeric measurement';
            if (y)
                y.disabled = !!saved || short || absent;
            let reason = '';
            if (absent)
                reason = source.title + ' has no numeric measurements. ' + (preferred ? 'Select ' + preferred.title + ' above or choose Frequencies for categories.' : 'Map a measurement as Number or choose Frequencies for categories.');
            else if (short)
                reason = groups(method) ? 'Add a separate group field or change method.' : 'Choose a table with two distinct eligible fields or change method.';
            else if (model(method) && spec.columns.length === 1)
                reason = 'Select at least one predictor different from the outcome.';
            else
                try {
                    reason = prepare(src.grid, recipe, spec).block;
                }
                catch (e) {
                    reason = e.message;
                }
            run.disabled = !!reason;
            hint.hidden = !reason;
            hint.textContent = reason;
            fix.hidden = !reason || (!short && !absent && !/eligible|invalid|blocked/.test(reason));
            adviceBox.replaceChildren();
            recommendations(adviceBox, spec);
            if (saved && stale(saved))
                add(display, 'p', 'Stale · pinned to an earlier source, mapping or research question. Reproduction uses the original revisions.', 'warn');
            add(display, 'h3', methods[method]);
            add(display, 'p', advice(spec));
            add(display, 'p', 'Check the table, measures and assumptions before running. Only saved analyses persist.');
            add(display, 'p', src.grid.rows.length + ' source records · ' + cols.length + ' fields · ' + source.title);
            const peek = src.grid.rows.slice(0, 5);
            table(display, ['Record', ...src.grid.headers], peek.map((row, i) => [i + 1, ...row.map(v => v === null ? 'Missing' : String(v).slice(0, 90))]));
        };
        inputs.oninput = preview;
        if (saved) {
            for (const c of cfg.querySelectorAll('input,select'))
                if (c.getAttribute('aria-label') !== 'Saved analyses')
                    c.disabled = true;
            button(cfg, 'New analysis', () => setup());
            cfg.prepend(cfg.lastElementChild);
        }
        function execute() {
            if (locked)
                return;
            const spec = read();
            stop();
            display.replaceChildren();
            msg('');
            add(display, 'h3', methods[method]);
            if (saved && stale(saved))
                add(display, 'p', 'Stale · original data and settings only.', 'warn');
            const audit = prepare(src.grid, recipe, spec);
            const names = spec.columns.map(i => cols[i].name);
            add(display, 'p', names.join('  /  '), 'labFields');
            if (!isDesc(method))
                add(display, 'p', 'α ' + spec.alpha + ' · ' + (directional(method) ? spec.alternative : method === 'chi' || method === 'anova' ? 'upper-tail omnibus' : 'two-sided coefficients') + ' · ' + (spec.alpha === .1 ? 90 : spec.alpha === .05 ? 95 : 99) + '% individual intervals where available' + (model(method) || method === 'anova' ? ' · ' + spec.adjust + ' adjustment' : ''), 'labHelp');
            const info = add(display, 'div', '', 'labAudit');
            for (const s of [audit.used.length + ' eligible of ' + audit.rows.length, audit.excluded.filtered + ' filtered', audit.excluded.missing + ' incomplete', audit.excluded.invalid + ' invalid'])
                add(info, 'span', s);
            const section = add(display, 'section');
            const ledger = details(display, 'Underlying records and exclusions');
            add(ledger, 'p', 'One-based source record numbers. Each cell shows raw → typed or eligibility state. ID checks use eligible records only.');
            table(ledger, ['Record', 'Eligibility', 'Unit check', ...names], audit.rows.map(row => [row.record, row.reason || 'Eligible', row.unit || '—', ...row.values.map((v, i) => (spec.columns[i] === recipe.columns.length ? 'Derived' : JSON.stringify(row.raw[i])) + ' → ' + (v === null ? row.states[i] : String(v)))]));
            const provenance = details(display, 'Settings and evidence');
            add(provenance, 'pre', JSON.stringify({ engine, project: book.id, source: source.id, sha256: src.sha, question: savedRun?.question ?? q.id, mapping: mapping.id, spec, dictionary: recipe }, null, 2));
            if (audit.block) {
                add(section, 'p', audit.block, 'warn');
                ledger.open = true;
                return;
            }
            msg('Computing locally…');
            run.disabled = true;
            cancel.hidden = false;
            const worker = new Worker('./compute.js', { type: 'module' });
            running = worker;
            const finish = () => { worker.terminate(); running = undefined; run.disabled = false; cancel.hidden = true; };
            worker.onerror = () => { if (worker === running) {
                finish();
                msg('Local analysis worker failed to load. Reopen with the launcher.', true);
            } };
            worker.onmessage = async (e) => {
                if (running !== worker)
                    return;
                finish();
                msg('');
                try {
                    if (e.data.error) {
                        add(section, 'p', e.data.error, 'warn');
                        return;
                    }
                    const result = e.data.result;
                    const sig = await signature(result);
                    if (!section.isConnected)
                        return;
                    if (savedRun && savedRun.signature !== sig) {
                        add(section, 'p', 'Reproduction differs from the stored result fingerprint. Review the engine and inputs.', 'warn');
                        return;
                    }
                    if (savedRun)
                        msg('Reproduced · output fingerprint matches.');
                    render(section, result);
                    const actions = add(section, 'div', '', 'labActions');
                    if (!saved) {
                        const keep = button(actions, 'Save analysis', async () => {
                            if (locked)
                                return;
                            const record = { source: source.id, question: q.id, spec, engine, signature: sig };
                            const next = append(book, 'analysis', uuid(), methods[method] + ' · ' + names.join(' / '), JSON.stringify(record), '', mapping.id);
                            locked = true;
                            keep.disabled = true;
                            try {
                                ok(new Blob([await pack(next)]).size <= 8388608 && next.events.length <= 90000, 'Project too large. Export this result without saving to history.');
                                ok(await save(next), 'Save failed. Return to the project for recovery options.');
                                if (dialog().parentElement === el('dock')) {
                                    el('steps').querySelectorAll('button')[4].click();
                                }
                                else {
                                    dialog().close();
                                    el('quant').focus();
                                }
                            }
                            finally {
                                locked = false;
                                keep.disabled = false;
                            }
                        }, 'primary');
                    }
                    button(actions, 'Export result JSON', () => download('analysis-result.json', new Blob([JSON.stringify({ engine, project: book.id, question: savedRun?.question ?? q.id, source: source.id, sha256: src.sha, mapping: mapping.id, analysis: saved?.id, stale: saved ? stale(saved) : false, signature: sig, spec, names, rows: audit.rows, result, precision: 'Treat probability values below 1e-12 as below reporting precision.' })], { type: 'application/json' })));
                    add(section, 'p', 'Exports include selected values and excluded records. Keep private. Probabilities below 1e−12 are beneath reporting precision.', 'labHelp');
                }
                catch (error) {
                    msg(String(error), true);
                }
            };
            worker.postMessage({ grid: src.grid, recipe, spec });
        }
        preview();
        if (dialog().parentElement === el("dock") && method === "summary" && x.value !== "")
            run.click();
    }
}
function render(section, result) {
    const tiles = add(section, 'div', '', 'metricList');
    for (const [key, value] of Object.entries(result.metrics)) {
        const pair = add(tiles, 'div');
        add(pair, 'span', titles[key] || key);
        add(pair, 'strong', ['p', 'leveneP'].includes(key) ? prob(value) : fmt(value));
    }
    for (const text of result.warnings)
        add(section, 'p', text, 'warn');
    if (result.charts.length) {
        const selector = option(section, 'Chart', result.charts.map((c, i) => [String(i), c.title]));
        const container = add(section, 'section');
        function draw() {
            container.replaceChildren();
            const c = result.charts[+selector.value], svg = plot(c);
            container.append(svg);
            const data = details(container, 'Chart data · accessible table');
            if (c.kind === 'box')
                table(data, ['Group', 'Lower whisker', 'Q1', 'Median', 'Q3', 'Upper whisker', 'Beyond fences'], c.data.map((v, i) => [c.labels[i], ...v.slice(0, 5), v.slice(5).map(fmt).join(', ') || 'None']));
            else
                table(data, c.kind === 'interval' ? ['Term', 'Estimate', 'Lower', 'Upper'] : c.kind === 'scatter' ? ['Source', c.x, c.y] : ['Bin or category', 'Count'], c.data.map((v, i) => [c.labels[i], ...(c.kind === 'bars' ? [v[1]] : v)]));
            if (c.title.startsWith('Histogram'))
                add(container, 'p', 'Bin numbers run from low to high. Open the chart data for bounds.', 'labHelp');
            if (c.line)
                add(data, 'p', 'Overlay · intercept ' + fmt(c.line[0]) + ', slope ' + fmt(c.line[1]));
            button(container, 'Download SVG', () => download('analysis.svg', new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })));
        }
        selector.onchange = draw;
        draw();
    }
    const notes = add(section, 'article');
    add(notes, 'h2', 'Assumptions and interpretation');
    for (const note of result.notes)
        add(notes, 'p', note);
    for (const t of result.tables) {
        const box = details(section, t.title);
        box.open = t.title === 'Coefficients' || t.title === 'Welch contrasts' || t.title.startsWith('Observed') || t.title === 'Group summaries';
        table(box, t.head, t.rows);
    }
}
