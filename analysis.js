import { requireOK as ok } from './table.js';
import { prepare, labels, categorical, groups, model } from './spec.js';
import { describe, avg, sum, variance, correlation, welch, paired, mann, signed, anova, regression, contingency, fisher } from './metrics.js';
export function histogram(values, bins) {
    const lo = Math.min(...values), hi = Math.max(...values);
    if (lo === hi)
        return [[lo, hi, values.length]];
    const step = (hi - lo) / bins;
    const rows = Array.from({ length: bins }, (_, i) => [lo + step * i, i === bins - 1 ? hi : lo + step * (i + 1), 0]);
    for (const x of values) {
        const i = rows.findIndex(row => x < row[1]);
        rows[i < 0 ? bins - 1 : i][2]++;
    }
    return rows;
}
export function analyze(grid, r, s) {
    const audit = prepare(grid, r, s);
    ok(!audit.block, audit.block);
    const { used, warnings } = audit, n = used.length, m = s.method, names = s.columns.map(i => labels(r)[i].name);
    const out = { metrics: { n }, tables: [], charts: [], warnings, notes: [] };
    const metrics = out.metrics, notes = out.notes;
    const table = (title, head, rows) => out.tables.push({ title, head, rows });
    const numbers = (j) => used.map(row => {
        const v = row.values[j];
        ok(typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e10 && (v === 0 || Math.abs(v) >= 1e-10), 'Measurement outside numerical range. Rescale between 1e−10 and 1e10 or zero.');
        return v;
    });
    const cats = (j) => used.map(x => String(x.values[j]));
    function levels(c, limit = 40) {
        const l = [...new Set(c)];
        ok(l.length <= limit && l.every(x => x.length <= 120 && x.trim()), 'Too many, blank or excessively long categories. Recode before continuing.');
        return l;
    }
    function bars(title, names, counts) {
        out.charts.push({ kind: 'bars', title, labels: names, data: counts.map((v, i) => [i, v]), x: 'Category', y: 'Count' });
    }
    function intervals(title, labels, data) {
        out.charts.push({ kind: 'interval', title, labels, data, x: 'Estimate and ' + Math.round(100 * (1 - s.alpha)) + '% CI', y: 'Term' });
    }
    function scatter(title, x, y, xName, yName, line) {
        out.charts.push({ kind: 'scatter', title, labels: used.map(u => 'Record ' + u.record), data: x.map((v, i) => [v, y[i]]), x: xName, y: yName, line });
    }
    function distribution(x, name) {
        const h = histogram(x, s.bins);
        table('Histogram · ' + name, ['From', 'To', 'Count'], h);
        bars('Histogram · ' + name, h.map(([a, b], i) => '[' + Number(a.toPrecision(5)) + ', ' + Number(b.toPrecision(5)) + (i === h.length - 1 ? ']' : ')')), h.map(a => a[2]));
    }
    function boxes(title, keys, samples) {
        out.charts.push({ kind: 'box', title: 'Boxplot · ' + title, x: title, y: 'Group', labels: keys, data: samples.map(x => {
                const d = describe(x);
                return [d.lowWhisker, d.q1, d.median, d.q3, d.highWhisker, ...x.filter(v => v < d.lowFence || v > d.highFence)];
            }) });
        notes.push('Box shows interpolated quartiles and median. Whiskers end at the furthest observations within the 1.5 IQR fences. Dots beyond are retained. Coincident dots can overlap.');
    }
    function diagnostics(x, name) {
        const d = describe(x), flagged = used.filter((_, i) => x[i] < d.lowFence || x[i] > d.highFence);
        table('Distribution · ' + name, ['n', 'Mean', 'Sample SD', 'Min', 'Q1', 'Median', 'Q3', 'Max', 'IQR flags'], [[n, d.mean, d.sd ?? 'Undefined', d.minimum, d.q1, d.median, d.q3, d.maximum, d.outliers]]);
        if (flagged.length) {
            warnings.push(name + ' · ' + flagged.length + ' records beyond the 1.5 IQR fences. Retained for review.');
            table('Flagged records · ' + name, ['Record', 'Value'], x.flatMap((v, i) => v < d.lowFence || v > d.highFence ? [[used[i].record, v]] : []));
        }
        return d;
    }
    if (m === 'summary') {
        const x = numbers(0), desc = diagnostics(x, names[0]);
        Object.assign(metrics, desc);
        distribution(x, names[0]);
        boxes(names[0], ['All'], [x]);
        notes.push('Sample variance uses n − 1. Quartiles use linear interpolation. Outliers are beyond the 1.5 IQR fences. Histogram bins include their left edge and only the last includes the right edge.');
        if (n < 2)
            warnings.push('Sample variance and SD require at least two values.');
    }
    else if (categorical(m)) {
        const x = cats(0), a = levels(x, m === 'frequency' ? 40 : 12);
        if (s.reverse)
            a.reverse();
        if (m === 'frequency') {
            const counts = a.map(k => x.filter(v => k === v).length);
            table(names[0], ['Level', 'Count', 'Proportion'], a.map((k, i) => [k, counts[i], counts[i] / n]));
            bars('Frequency · ' + names[0], a, counts);
        }
        else {
            const y = cats(1), b = levels(y, 12);
            const observed = a.map(() => b.map(() => 0));
            x.forEach((k, i) => observed[a.indexOf(k)][b.indexOf(y[i])]++);
            table('Observed · ' + names.join(' × '), ['Row / column', ...b, 'Total'], a.map((k, i) => [k, ...observed[i], sum(observed[i])]));
            table('Within-row proportions', ['Row / column', ...b], a.map((k, i) => [k, ...observed[i].map(v => v / sum(observed[i]))]));
            for (let j = 0; j < b.length; j++)
                bars('Counts · ' + names[1] + ' = ' + b[j], a, observed.map(row => row[j]));
            if (m === 'chi' || m === 'fisher') {
                const { exp, out: stats } = contingency(observed);
                table('Expected under independence', ['Row / column', ...b], a.map((k, i) => [k, ...exp[i]]));
                if (m === 'chi') {
                    ok(stats.minExpected >= 5, 'Expected count below five. Use Fisher for a 2 × 2 table, otherwise use descriptive cross-tabs or a validated sparse-table method.');
                    Object.assign(metrics, stats);
                    notes.push('Pearson chi-square without continuity correction. Cramér’s V measures association strength. Independent counts and mutually exclusive categories required.');
                }
                else {
                    Object.assign(metrics, fisher(observed, s));
                    notes.push('Fixed-margin hypergeometric probabilities. The displayed first row and column define the top-left cell. Odds ratio compares the odds of column 1 for row 1 versus row 2. Risk difference uses that same direction. Two-sided p sums probabilities no larger than observed.');
                    if (metrics.lower !== undefined) {
                        intervals('Odds ratio · approximate Wald CI', ['OR'], [[metrics.oddsRatio, metrics.lower, metrics.upper]]);
                        notes.push('The odds-ratio interval is log-Wald, not an exact interval. Interpret cautiously for sparse tables.');
                    }
                    else
                        warnings.push('Zero cell. Wald interval omitted. An unbounded odds ratio is not displayed.');
                }
            }
        }
        notes.push((s.reverse ? 'Row order reversed by the analyst. Columns use first eligible appearance.' : 'Categories appear in first eligible record order.') + ' Proportions use eligible counts.');
    }
    else if (groups(m)) {
        const x = numbers(0), category = cats(1), keys = levels(category, 10);
        ok(m === 'anova' || keys.length === 2, 'This comparison requires exactly two observed groups.');
        if (s.reverse)
            keys.reverse();
        const samples = keys.map(k => x.filter((_, i) => category[i] === k));
        table('Group summaries', ['Group', 'n', 'Mean', 'Sample SD', 'Median', 'IQR flags'], samples.map((g, i) => { const d = describe(g); return [keys[i], d.n, d.mean, d.sd ?? 'Undefined', d.median, d.outliers]; }));
        notes.push((s.reverse ? 'Group order reversed by the analyst.' : 'Independent groups in first observed order.') + ' Contrasts use first displayed group minus second. Inspect within-group distributions and unusual values.');
        if (m === 'anova') {
            const a = anova(samples, s);
            Object.assign(metrics, a.out);
            if (!('leveneP' in a.out))
                warnings.push('No estimable within-group variability in absolute median deviations. Spread check unavailable.');
            else if (a.out.leveneP < s.alpha)
                warnings.push('Median-centered Levene test flags unequal spread. Classical F inference may be unreliable.');
            notes.push('Ordinary one-way F test assumes independent, approximately normal errors and comparable group variances. Median-centered Levene is a diagnostic. All pairwise comparisons use Welch with ' + s.adjust + ' p adjustment. CIs are individual.');
            table('Welch contrasts', ['A − B', 'Difference', 'SE', 'df', 't', 'p', 'Adjusted p', 'Lower', 'Upper'], a.pairs.map(p => [keys[p.i] + ' − ' + keys[p.j], p.difference, p.se, p.df, p.t, p.p, p.adjusted, p.lower, p.upper]));
            intervals('Pairwise mean differences', a.pairs.map(p => keys[p.i] + ' − ' + keys[p.j]), a.pairs.map(p => [p.difference, p.lower, p.upper]));
        }
        else {
            const [a, b] = samples;
            if (m === 'welch') {
                Object.assign(metrics, welch(a, b, s));
                intervals('Mean difference', [keys.join(' − ')], [[metrics.difference, metrics.lower, metrics.upper]]);
                notes.push('Welch–Satterthwaite df. Check normality in smaller samples. A raw difference in measurement units is the effect estimate.');
            }
            else {
                Object.assign(metrics, mann(a, b, s));
                notes.push('Asymptotic Mann–Whitney with tie and continuity corrections. Rank-biserial effect is positive when group A tends higher. A location interpretation requires comparable distribution shapes.');
                if (Math.min(a.length, b.length) < 20)
                    warnings.push('Small groups. The normal approximation may be unreliable.');
            }
            notes.push('A = ' + keys[0] + ' · B = ' + keys[1]);
        }
        boxes(names[0], keys, samples);
        for (let i = 0; i < keys.length; i++)
            distribution(samples[i], keys[i]);
    }
    else if (model(m)) {
        const y = numbers(0), xs = names.slice(1).map((_, i) => numbers(i + 1));
        const fit = regression(y, xs, s), terms = ['Intercept', ...names.slice(1)];
        Object.assign(metrics, fit.out);
        const logistic = m === 'logit';
        table('Coefficients', ['Term', 'Estimate', 'SE', logistic ? 'z' : 't', 'p', 'Adjusted p', 'Lower', 'Upper', ...(logistic ? ['OR', 'OR low', 'OR high'] : [])], fit.rows.map((v, i) => [terms[i], v.b, v.se, v.test, v.p, v.adjusted ?? '—', v.lower, v.upper, ...(logistic ? [v.OR, v.ORlow, v.ORhigh] : [])]));
        intervals('Slope estimates', terms.slice(1), fit.rows.slice(1).map(v => [v.b, v.lower, v.upper]));
        scatter('Residuals versus fitted', fit.predicted, fit.residual, 'Fitted', 'Observed − fitted', [0, 0]);
        table('Model diagnostics', ['Record', 'Outcome', 'Fitted', 'Residual'], used.map((u, i) => [u.record, y[i], fit.predicted[i], fit.residual[i]]));
        diagnostics(fit.residual, 'Residuals');
        if (!logistic && xs.length === 1)
            scatter('Linear fit', xs[0], y, names[1], names[0], s.overlay ? [fit.rows[0].b, fit.rows[1].b] : undefined);
        if (fit.out.condition > 30)
            warnings.push('Large standardized design condition number. Review collinearity.');
        notes.push('Predictors entered jointly with intercept. Coefficients are on original scales. ' + s.adjust + ' adjustment across slopes only. Individual two-sided intervals. Condition number uses the standardized, final weighted design.');
        if (logistic) {
            notes.push('Binary logit for outcome 1, maximum likelihood via iteratively reweighted least squares. Wald z tests. Check logit linearity, separation, independent trials and event support. Residuals are raw response differences.');
            if (Math.min(sum(y), n - sum(y)) < 10 * xs.length)
                warnings.push('Limited observations in the smaller class relative to predictors. Estimates may be unstable.');
        }
        else
            notes.push('Ordinary least squares with conventional homoscedastic SEs. Inspect residuals for nonlinearity, changing spread and non-normality. RMSE here uses residual df.');
    }
    else {
        const x = numbers(0), y = numbers(1);
        if (m === 'pearson' || m === 'spearman') {
            Object.assign(metrics, correlation(x, y, s));
            const slope = metrics.r * Math.sqrt(variance(y) / variance(x));
            scatter('Scatterplot', x, y, names[0], names[1], m === 'pearson' && s.overlay ? [avg(y) - slope * avg(x), slope] : undefined);
            if (m === 'pearson') {
                notes.push('Pearson r assumes independent pairs and a linear relationship. Normal-theory t test and approximate Fisher-z interval. Check bivariate normality and influential points.');
                intervals('Correlation', ['Pearson r'], [[metrics.r, metrics.lower, metrics.upper]]);
            }
            else {
                notes.push('Spearman uses average ranks for ties and an approximate t test. Check monotonicity. No rank interval was calculated.');
                if (n <= 500)
                    warnings.push('Small or moderate sample. Spearman p is asymptotic. Consider a validated permutation analysis.');
            }
            diagnostics(x, names[0]);
            diagnostics(y, names[1]);
        }
        else {
            const d = x.map((v, i) => v - y[i]);
            Object.assign(metrics, m === 'paired' ? paired(x, y, s) : signed(x, y, s));
            diagnostics(d, 'Within-row difference');
            distribution(d, 'First − second');
            notes.push('Within-row difference is first minus second. One matched pair per independent unit. Check that the measurements use comparable scales.');
            if (m === 'paired') {
                intervals('Mean paired difference', ['First − second'], [[metrics.difference, metrics.lower, metrics.upper]]);
                notes.push('Inspect the normality of differences. Standardized dz divides the mean difference by its sample SD.');
            }
            else {
                notes.push('No rounding of differences before ranking. Check near ties at your measurement precision. Wilcoxon signed ranks of nonzero differences, average tied ranks, asymptotic normal approximation without continuity correction. Requires symmetric differences. Rank biserial is the signed rank sum divided by total rank.');
                if (metrics.nonzero < 30)
                    warnings.push('Few nonzero pairs. Normal approximation may be unreliable.');
            }
        }
    }
    if (!['summary', 'frequency', 'cross'].includes(s.method))
        notes.push('α = ' + s.alpha + '. Compare p with alpha for the prespecified hypothesis. All intervals, where provided, are two-sided and unadjusted even for directional tests. No automatic adjustment across separate analyses.');
    const check = (v) => { if (typeof v === 'number')
        ok(Number.isFinite(v), 'Undefined or non-finite estimate. Check data and model.'); };
    for (const [k, x] of Object.entries(metrics)) {
        check(x);
        if (['p', 'leveneP'].includes(k))
            ok(x >= 0 && x <= 1, 'Probability outside numerical range.');
    }
    for (const t of out.tables)
        for (const row of t.rows)
            row.forEach(check);
    for (const c of out.charts) {
        c.data.flat().forEach(check);
        c.line?.forEach(check);
    }
    return out;
}
