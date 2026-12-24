import { stats, Matrix, SVD } from './numerics.js';
import { requireOK as ok } from './table.js';
export const sum = (x) => x.reduce((a, b) => a + b, 0);
export const avg = (x) => x[0] + sum(x.map(v => v - x[0])) / x.length;
const centered = (x) => { const m = avg(x); return x.map(v => v - m); };
const ss = (x) => sum(x.map(t => t * t));
const dot = (x, y) => sum(x.map((t, i) => t * y[i]));
export const variance = (x) => ss(centered(x)) / (x.length - 1);
const sd = (x) => Math.sqrt(variance(x));
const sorted = (x) => [...x].sort((a, b) => a - b);
function quantile(order, p) {
    const i = (order.length - 1) * p, l = Math.floor(i);
    return order[l] + (order[Math.ceil(i)] - order[l]) * (i - l);
}
function usable(x) {
    ok(x.length >= 2 && sd(x) > Math.max(1e-12, Math.max(...x.map(Math.abs)) * 1e-11), 'A constant or numerically unstable variable prevents this calculation. Rescale or choose another field.');
}
export function describe(x) {
    const o = sorted(x), q1 = quantile(o, .25), q3 = quantile(o, .75), iqr = q3 - q1;
    const low = q1 - 1.5 * iqr, high = q3 + 1.5 * iqr, inside = o.filter(v => v >= low && v <= high);
    const out = { n: x.length, mean: avg(x), minimum: o[0], q1, median: quantile(o, .5), q3, maximum: o.at(-1), iqr, lowFence: low, highFence: high, lowWhisker: inside[0], highWhisker: inside.at(-1), outliers: o.length - inside.length };
    if (x.length >= 2) {
        out.variance = variance(x);
        out.sd = sd(x);
    }
    return out;
}
const beta = (x, a, b) => stats.ibeta(x, a, b);
const tTail = (t, df) => .5 * beta(df / (df + t * t), df / 2, .5);
const fTail = (f, d1, d2) => beta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2);
const zTail = (t) => stats.erfc(Math.abs(t) / Math.SQRT2) / 2;
function pvalue(stat, tail, alt) {
    const right = stat >= 0 ? tail : 1 - tail;
    return alt === 'two-sided' ? 2 * tail : alt === 'greater' ? right : stat <= 0 ? tail : 1 - tail;
}
function critical(df, alpha) {
    let lo = 0, hi = 100;
    for (let i = 0; i < 55; i++) {
        const mid = (lo + hi) / 2;
        if (tTail(mid, df) > alpha / 2)
            lo = mid;
        else
            hi = mid;
    }
    ok(hi < 99.99, 'Critical value outside supported range.');
    return hi;
}
const zcrit = (alpha) => stats.normal.inv(1 - alpha / 2, 0, 1);
export function adjusted(p, method) {
    if (method === 'bonferroni')
        return p.map(v => Math.min(1, v * p.length));
    const result = p.slice(), order = p.map((_, i) => i).sort((a, b) => p[a] - p[b]);
    let floor = 0;
    order.forEach((k, i) => { floor = Math.min(1, Math.max(floor, p[k] * (p.length - i))); result[k] = floor; });
    return result;
}
function ranks(x) {
    const order = x.map((_, i) => i).sort((a, b) => x[a] - x[b]), r = Array(x.length).fill(0);
    let ties = 0;
    for (let i = 0; i < x.length;) {
        let j = i + 1;
        while (j < x.length && x[order[j]] === x[order[i]])
            j++;
        const n = j - i;
        ties += n ** 3 - n;
        for (let a = i; a < j; a++)
            r[order[a]] = (i + 1 + j) / 2;
        i = j;
    }
    return { r, ties };
}
export function correlation(x, y, s) {
    usable(x);
    usable(y);
    const rank = s.method === 'spearman', n = x.length;
    ok(n >= 4, 'Correlation requires at least four complete observations.');
    const a = centered(rank ? ranks(x).r : x), b = centered(rank ? ranks(y).r : y);
    const r = dot(a, b) / Math.sqrt(ss(a) * ss(b));
    ok(Math.abs(r) < 1 - 1e-12, 'Perfect or near-perfect association. Conventional inference withheld.');
    const df = n - 2, t = r * Math.sqrt(df / (1 - r * r)), out = { r, df, t, p: pvalue(t, tTail(t, df), s.alternative) };
    if (!rank) {
        const mid = Math.atanh(r), width = zcrit(s.alpha) / Math.sqrt(n - 3);
        out.lower = Math.tanh(mid - width);
        out.upper = Math.tanh(mid + width);
    }
    return out;
}
export function difference(delta, se, df, alpha, alt) {
    ok(se > 0 && df >= 1 - 1e-10, 'Zero or undefined standard error.');
    const t = delta / se, w = critical(df, alpha) * se;
    return { difference: delta, se, df, t, p: pvalue(t, tTail(t, df), alt), lower: delta - w, upper: delta + w };
}
export function welch(x, y, s, alt = s.alternative) {
    usable(x);
    usable(y);
    const n = x.length, m = y.length, a = variance(x) / n, b = variance(y) / m;
    return { ...difference(avg(x) - avg(y), Math.sqrt(a + b), (a + b) ** 2 / (a * a / (n - 1) + b * b / (m - 1)), s.alpha, alt), meanA: avg(x), meanB: avg(y) };
}
export function paired(x, y, s) {
    const d = x.map((v, i) => v - y[i]);
    usable(d);
    return { ...difference(avg(d), sd(d) / Math.sqrt(d.length), d.length - 1, s.alpha, s.alternative), dz: avg(d) / sd(d) };
}
export function mann(x, y, s) {
    const a = x.length, b = y.length, n = a + b;
    ok(Math.min(a, b) >= 5, 'Rank comparison needs at least five observations per group.');
    const { r, ties } = ranks([...x, ...y]), U = sum(r.slice(0, a)) - a * (a + 1) / 2;
    const se = Math.sqrt(a * b / 12 * (n + 1 - ties / (n * (n - 1))));
    ok(se > 0, 'All observations are tied.');
    const d = U - a * b / 2, alt = s.alternative;
    const z = (d - (alt === 'two-sided' ? Math.sign(d) : alt === 'greater' ? 1 : -1) * .5) / se;
    return { U, z, p: pvalue(z, zTail(z), alt), rankBiserial: 2 * U / (a * b) - 1 };
}
export function signed(x, y, s) {
    const d = x.map((v, i) => v - y[i]).filter(v => v !== 0), n = d.length;
    ok(n >= 10, 'Signed rank needs at least ten nonzero differences.');
    const { r, ties } = ranks(d.map(Math.abs));
    const positive = sum(r.filter((_, i) => d[i] > 0)), total = n * (n + 1) / 2;
    const se = Math.sqrt((n * (n + 1) * (2 * n + 1) - ties / 2) / 24), z = (positive - total / 2) / se;
    return { nonzero: n, zeroDropped: x.length - n, positive, W: s.alternative === 'two-sided' ? Math.min(positive, total - positive) : positive, z, p: pvalue(z, zTail(z), s.alternative), rankBiserial: 2 * positive / total - 1 };
}
function omnibus(groups) {
    const all = groups.flat(), center = avg(all), k = groups.length, df1 = k - 1, df2 = all.length - k;
    const between = sum(groups.map(g => g.length * (avg(g) - center) ** 2)), within = sum(groups.map(g => ss(centered(g))));
    ok(within > 0 && df2 > 0, 'No residual variance for this comparison.');
    const F = between / df1 / (within / df2);
    return { df1, df2, F, p: fTail(F, df1, df2), etaSquared: between / (between + within) };
}
export function anova(groups, s) {
    ok(groups.length >= 3 && groups.length <= 10, 'Choose a factor with 3–10 observed groups.');
    groups.forEach(usable);
    const out = omnibus(groups);
    const deviations = groups.map(g => { const median = quantile(sorted(g), .5); return g.map(v => Math.abs(v - median)); });
    if (sum(deviations.map(g => ss(centered(g)))) > 1e-20) {
        const test = omnibus(deviations);
        out.leveneF = test.F;
        out.leveneP = test.p;
    }
    const pairs = [];
    for (let i = 0; i < groups.length; i++)
        for (let j = i + 1; j < groups.length; j++)
            pairs.push({ i, j, ...welch(groups[i], groups[j], s, 'two-sided') });
    const padj = adjusted(pairs.map(p => p.p), s.adjust);
    return { out, pairs: pairs.map((p, i) => ({ ...p, adjusted: padj[i] })) };
}
export function contingency(obs) {
    const a = obs.length, b = obs[0].length;
    ok(a >= 2 && b >= 2, 'At least two observed levels on each axis are required.');
    const rows = obs.map(sum), cols = obs[0].map((_, j) => sum(obs.map(row => row[j]))), n = sum(rows);
    const exp = rows.map(x => cols.map(y => x * y / n));
    const chi2 = sum(obs.map((row, i) => sum(row.map((x, j) => (x - exp[i][j]) ** 2 / exp[i][j])))), df = (a - 1) * (b - 1);
    const p = 1 - stats.lowRegGamma(df / 2, chi2 / 2);
    return { exp, out: { chi2, df, p, cramerV: Math.sqrt(chi2 / (n * Math.min(a - 1, b - 1))), minExpected: Math.min(...exp.flat()) } };
}
export function fisher(t, s) {
    ok(t.length === 2 && t[0].length === 2, 'Fisher exact requires a 2 × 2 table.');
    const [[a, b], [c, d]] = t, n = a + b + c + d, row = a + b, col = a + c;
    const lo = Math.max(0, row + col - n), hi = Math.min(row, col);
    const values = [0];
    for (let i = lo; i < hi; i++)
        values.push(values.at(-1) + Math.log((row - i) * (col - i) / ((i + 1) * (n - row - col + i + 1))));
    const max = Math.max(...values), weights = values.map(v => Math.exp(v - max));
    const p = sum(weights.filter((_, j) => s.alternative === 'less' ? j + lo <= a : s.alternative === 'greater' ? j + lo >= a : values[j] <= values[a - lo] + 1e-10)) / sum(weights);
    const out = { p, riskDifference: a / (a + b) - c / (c + d) };
    if (b * c)
        out.oddsRatio = a * d / (b * c);
    if (a * b * c * d) {
        const w = zcrit(s.alpha) * Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d);
        out.lower = Math.exp(Math.log(out.oddsRatio) - w);
        out.upper = Math.exp(Math.log(out.oddsRatio) + w);
    }
    return out;
}
export function regression(y, xs, s) {
    const binary = s.method === 'logit', n = y.length, k = xs.length + 1, df = n - k;
    ok(n > k + 1, 'Insufficient residual degrees of freedom for this model.');
    xs.forEach(usable);
    usable(y);
    if (binary) {
        ok(y.every(v => v === 0 || v === 1), 'Logistic outcome must contain only numeric 0 and 1.');
        ok(Math.min(sum(y), n - sum(y)) >= 5, 'At least five outcomes of each class required.');
    }
    const means = xs.map(avg), scales = xs.map(sd);
    const X = y.map((_, i) => [1, ...xs.map((col, j) => (col[i] - means[j]) / scales[j])]);
    const unscale = Matrix.eye(k);
    for (let j = 1; j < k; j++) {
        unscale.set(0, j, -means[j - 1] / scales[j - 1]);
        unscale.set(j, j, 1 / scales[j - 1]);
    }
    function fit(weights) {
        const svd = new SVD(new Matrix(X.map((row, i) => row.map(x => x * Math.sqrt(weights[i])))));
        ok(svd.rank === k && svd.condition < 1e6, 'Rank deficient or ill-conditioned model. Check redundant predictors or separation.');
        return svd;
    }
    let beta = Array(k).fill(0), iterations = 0;
    const estimate = () => X.map(row => dot(row, beta));
    const probabilities = () => estimate().map(t => 1 / (1 + Math.exp(-t)));
    const ones = y.map(() => 1);
    if (binary) {
        for (iterations = 1; iterations <= 60; iterations++) {
            const mu = probabilities(), w = mu.map(p => p * (1 - p));
            ok(Math.min(...w) > 1e-12, 'Extreme fitted probabilities or separation. Inference withheld.');
            const change = fit(w).solve(Matrix.columnVector(y.map((v, i) => (v - mu[i]) / Math.sqrt(w[i])))).to1DArray();
            beta = beta.map((v, i) => v + change[i]);
            if (Math.max(...change.map(Math.abs)) < 1e-10)
                break;
        }
        ok(iterations <= 60, 'Logistic model did not converge.');
    }
    else
        beta = fit(ones).solve(Matrix.columnVector(y)).to1DArray();
    const predicted = binary ? probabilities() : estimate(), residual = y.map((v, i) => v - predicted[i]);
    const weights = binary ? predicted.map(p => p * (1 - p)) : ones;
    const svd = fit(weights), inverse = svd.inverse();
    const scaled = unscale.mmul(inverse);
    const residualSS = ss(residual), total = ss(centered(y));
    ok(binary || residualSS > total * 1e-14, 'Near-perfect fit. Standard errors are unreliable.');
    const cov = scaled.mmul(scaled.transpose()).mul(binary ? 1 : residualSS / df);
    const coefficients = unscale.mmul(Matrix.columnVector(beta)).to1DArray();
    const criticalValue = binary ? zcrit(s.alpha) : critical(df, s.alpha);
    const rows = coefficients.map((b, i) => {
        const se = Math.sqrt(cov.get(i, i)), test = b / se;
        const p = 2 * (binary ? zTail(test) : tTail(test, df));
        const lower = b - criticalValue * se, upper = b + criticalValue * se;
        const row = { b, se, test, p, lower, upper };
        if (binary) {
            row.OR = Math.exp(b);
            row.ORlow = Math.exp(lower);
            row.ORhigh = Math.exp(upper);
            ok(row.ORlow > 0 && Number.isFinite(row.ORhigh), 'Odds ratio range exceeds numerical limits. Rescale predictors.');
        }
        return row;
    });
    const corrected = adjusted(rows.slice(1).map(v => v.p), s.adjust);
    rows.slice(1).forEach((r, i) => r.adjusted = corrected[i]);
    const out = { df, condition: svd.condition };
    if (binary) {
        const ll = sum(y.map((v, i) => v ? Math.log(predicted[i]) : Math.log1p(-predicted[i])));
        const base = avg(y), ll0 = n * (base * Math.log(base) + (1 - base) * Math.log1p(-base));
        Object.assign(out, { logLikelihood: ll, AIC: 2 * k - 2 * ll, McFadden: 1 - ll / ll0, iterations });
    }
    else {
        const R2 = 1 - residualSS / total, F = (total - residualSS) / (k - 1) / (residualSS / df);
        ok(F >= 0, 'No estimable model improvement.');
        Object.assign(out, { R2, adjustedR2: 1 - (1 - R2) * (n - 1) / df, rmse: Math.sqrt(residualSS / df), F, df1: k - 1, p: fTail(F, k - 1, df) });
    }
    return { out, rows, predicted, residual };
}
