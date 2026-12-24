import { materialize, requireOK as ok } from './table.js';
export const engine = 'AM 0.4.0 / jStat 1.9.6 / ml-matrix 6.12.1';
export const methods = { summary: 'Descriptive statistics', frequency: 'Frequencies', cross: 'Cross-tabulation', pearson: 'Pearson correlation', spearman: 'Spearman correlation', welch: 'Welch independent t', paired: 'Paired t', mann: 'Mann–Whitney U', signed: 'Wilcoxon signed rank', chi: 'Pearson chi-square', fisher: 'Fisher exact 2 × 2', anova: 'One-way ANOVA', ols: 'Linear regression', logit: 'Binary logistic regression' };
export const isDesc = (m) => ['summary', 'frequency', 'cross'].includes(m);
export const isPaired = (m) => ['paired', 'signed'].includes(m);
export const groups = (m) => ['welch', 'mann', 'anova'].includes(m);
export const categorical = (m) => ['frequency', 'cross', 'chi', 'fisher'].includes(m);
export const model = (m) => ['ols', 'logit'].includes(m);
export const directional = (m) => ['pearson', 'spearman', 'welch', 'paired', 'mann', 'signed', 'fisher'].includes(m);
export const labels = (r) => [...r.columns.map((c, i) => ({ name: (i + 1) + ' · ' + c.label, type: c.type })), ...(r.calc ? [{ name: 'ƒ · ' + r.calc.label, type: 'number' }] : [])];
export function validateSpec(r, s) {
    const m = s.method, l = labels(r);
    ok(Object.hasOwn(methods, m) && Array.isArray(s.columns) && new Set(s.columns).size === s.columns.length, 'Choose different variables.');
    ok(s.columns.every(i => Number.isInteger(i) && l[i]), 'Choose all required fields.');
    ok(model(m) ? s.columns.length >= 2 && s.columns.length <= 6 : s.columns.length === (m === 'summary' || m === 'frequency' ? 1 : 2), 'Check the number of selected variables.');
    ok([.01, .05, .1].includes(s.alpha) && ['two-sided', 'less', 'greater'].includes(s.alternative) && (directional(m) || s.alternative === 'two-sided'), 'Unsupported alpha or alternative.');
    ok(['strict', 'complete'].includes(s.missing) && ['holm', 'bonferroni'].includes(s.adjust) && Number.isInteger(s.bins) && s.bins >= 3 && s.bins <= 30 && typeof s.overlay === 'boolean', 'Invalid analysis settings.');
    ok(s.reverse === undefined || typeof s.reverse === 'boolean' && (!s.reverse || ['mann', 'welch', 'fisher'].includes(m)), 'Unsupported contrast ordering.');
    ok(['independent', 'paired', 'repeated', 'clustered'].includes(s.design) && typeof s.confirmed === 'boolean', 'Declare the sampling design.');
    if (!categorical(m))
        for (const [j, i] of s.columns.entries()) {
            if (groups(m) && j === 1)
                continue;
            ok(l[i].type === 'number' && i !== r.person && i !== r.session, 'Choose numeric measurements. Review data types in Edit dictionary.');
        }
    if (!isDesc(m)) {
        ok(s.design === (isPaired(m) ? 'paired' : 'independent'), 'Design mismatch. Paired methods need two measurements per independent row. Repeated and clustered inference is unavailable.');
        ok(s.confirmed, 'Confirm the independence of the analysis units first.');
    }
}
export function prepare(g, r, s) {
    validateSpec(r, s);
    const v = materialize(g, r), skip = new Set(v.excluded), seen = new Set();
    let invalid = 0, missing = 0, repeated = 0, unknown = 0;
    const rows = v.rows.map((row, i) => {
        const cells = s.columns.map(j => j === row.length ? v.calculated[i] : row[j]);
        let reason = '', unit = '';
        if (skip.has(i))
            reason = 'Filtered';
        else if (cells.some(c => c.state === 'invalid')) {
            reason = 'Invalid';
            invalid++;
        }
        else if (cells.some(c => c.state !== 'valid')) {
            reason = 'Missing';
            missing++;
        }
        else if (r.person >= 0) {
            const id = String(row[r.person].value ?? '');
            if (!id.trim()) {
                unknown++;
                unit = 'ID missing';
            }
            else if (seen.has(id)) {
                repeated++;
                unit = 'ID repeated';
            }
            else
                seen.add(id);
        }
        return { record: i + 1, unit, raw: cells.map(c => c.raw), values: cells.map(c => c.value), states: cells.map(c => c.state), reason };
    });
    const used = rows.filter(x => !x.reason);
    const warnings = [];
    let block = '';
    if (!used.length)
        block = 'No complete eligible records.';
    if (s.missing === 'strict' && (invalid + missing) > 0)
        block = 'Incomplete or invalid values. Correct the dictionary or select complete records explicitly.';
    if (invalid)
        warnings.push(invalid + ' invalid records excluded. Inspect the record ledger.');
    if (missing)
        warnings.push(missing + ' incomplete records excluded. Check selection bias. No imputation.');
    if (r.person < 0)
        warnings.push('Participant IDs are not mapped. Independence cannot be checked automatically.');
    if (repeated || unknown) {
        const msg = repeated + ' repeated eligible participant records and ' + unknown + ' missing participant IDs. ';
        if (!isDesc(s.method))
            block += (block ? ' ' : '') + msg + 'Inference blocked. Resolve the unit of analysis.';
        else
            warnings.push(msg + 'Summaries describe rows, not independent people.');
    }
    if (!isDesc(s.method))
        warnings.push('The analyst must verify the study design, measurement scale and sampling assumptions. Results do not establish causality.');
    if (s.columns.some(i => [r.person, r.session].includes(i)) && !isDesc(s.method))
        block = 'Do not treat participant or session keys as independent predictors or groups.';
    return { rows, used, warnings, block, excluded: { filtered: skip.size, invalid, missing, repeated, unknown } };
}
