const ns = 'http://www.w3.org/2000/svg';
export function fmt(v) {
    if (v === 0)
        return '0';
    return Math.abs(v) < .0001 || Math.abs(v) >= 1e6 ? v.toExponential(4) : String(Number(v.toPrecision(6)));
}
export const prob = (v) => v < 1e-12 ? '< 1e−12' : fmt(v);
export function plot(c) {
    const svg = document.createElementNS(ns, 'svg');
    const ink = '#1c3740', teal = '#11695c', amber = '#a64419', grid = '#dce4e6';
    const interval = c.kind === 'interval' || c.kind === 'box', scatter = c.kind === 'scatter';
    const W = 760, H = interval ? Math.max(280, c.data.length * 36 + 105) : 350;
    const left = interval ? 197 : 90, right = W - 36, top = 36, bottom = H - 70;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', c.title + '. Values in chart data table.');
    function add(tag, attrs, text = '') {
        const n = document.createElementNS(ns, tag);
        for (const k in attrs)
            n.setAttribute(k, String(attrs[k]));
        if (text)
            n.textContent = text;
        svg.append(n);
        return n;
    }
    function text(x, y, t, align = 'middle') {
        add('text', { x, y, 'text-anchor': align, 'font-family': 'system-ui,sans-serif', 'font-size': 13, fill: ink }, t);
    }
    function line(x1, y1, x2, y2, stroke = grid, width = 1) {
        add('line', { x1, x2, y1, y2, stroke, 'stroke-width': width });
    }
    function mark(x, y, r, label) {
        const circle = add('circle', { cx: x, cy: y, r, fill: teal, opacity: scatter ? .72 : 1 });
        const title = document.createElementNS(ns, 'title');
        title.textContent = label;
        circle.append(title);
    }
    const shorten = (v, l = 24) => v.length > l ? v.slice(0, l - 1) + '…' : v;
    add('rect', { width: W, height: H, fill: '#ffffff', rx: 10 });
    text(15, 21, shorten(c.y, 80), 'start');
    text((left + right) / 2, H - 12, shorten(c.x, 70));
    function scale(values, l, h, zero = false) {
        const min = Math.min(...values), max = Math.max(...values), pad = (max - min) * .06 || Math.max(.1, Math.abs(max) * .05);
        const a = zero ? 0 : min - pad, b = max + pad;
        return { at: (v) => l + (h - l) * (v - a) / (b - a), tick: (i) => a + (b - a) * i / 5 };
    }
    const axes = (s, horizontal) => {
        for (let i = 0; i <= 5; i++) {
            const v = s.tick(i), pos = s.at(v), label = fmt(v);
            if (horizontal) {
                line(pos, top, pos, bottom);
                text(pos, bottom + 22, label);
            }
            else {
                line(left, pos, right, pos);
                text(left - 9, pos + 4, label, 'end');
            }
        }
    };
    if (c.kind === 'box') {
        const x = scale(c.data.flat(), left, right);
        axes(x, true);
        c.data.forEach(([lo, q1, med, q3, hi, ...flags], i) => {
            const y = top + (i + .5) * (bottom - top) / c.data.length;
            text(left - 12, y + 4, shorten(c.labels[i], 22), 'end');
            line(x.at(lo), y, x.at(hi), y, teal, 2);
            for (const edge of [lo, hi])
                line(x.at(edge), y - 7, x.at(edge), y + 7, teal, 2);
            add('rect', { x: x.at(q1), y: y - 12, width: x.at(q3) - x.at(q1), height: 24, fill: '#bfebdf', stroke: teal });
            line(x.at(med), y - 12, x.at(med), y + 12, amber, 3);
            for (const value of flags)
                mark(x.at(value), y, 3, fmt(value));
        });
    }
    else if (interval) {
        const base = c.title.includes('Odds ratio') ? 1 : 0;
        const x = scale([base, ...c.data.flat()], left, right);
        axes(x, true);
        line(x.at(base), top, x.at(base), bottom, amber, 1.6);
        c.data.forEach(([b, l, h], i) => {
            const y = top + (i + .5) * (bottom - top) / c.data.length;
            text(left - 10, y + 4, shorten(c.labels[i], 22), 'end');
            line(x.at(l), y, x.at(h), y, teal, 2.5);
            for (const edge of [l, h])
                line(x.at(edge), y - 5, x.at(edge), y + 5, teal, 2);
            mark(x.at(b), y, 5, c.labels[i] + ' ' + [b, l, h].map(fmt).join(' · '));
        });
    }
    else if (scatter) {
        const xs = c.data.map(r => r[0]), ys = c.data.map(r => r[1]), ends = [Math.min(...xs), Math.max(...xs)];
        const fit = c.line ? ends.map(v => c.line[0] + v * c.line[1]) : [];
        const x = scale(xs, left, right), y = scale([...ys, ...fit], bottom, top);
        axes(x, true);
        axes(y, false);
        c.data.forEach(([a, b], i) => mark(x.at(a), y.at(b), xs.length > 1000 ? 1.9 : 4, c.labels[i] + ' · ' + fmt(a) + ', ' + fmt(b)));
        if (fit.length)
            line(x.at(ends[0]), y.at(fit[0]), x.at(ends[1]), y.at(fit[1]), amber, 2);
    }
    else {
        const y = scale(c.data.map(r => r[1]), bottom, top, true), width = (right - left) / c.data.length;
        axes(y, false);
        c.data.forEach(([, v], i) => {
            const x = left + width * i, space = c.title.startsWith('Histogram') ? 1 : width * .14;
            add('rect', { x: x + space / 2, y: y.at(v), width: width - space, height: bottom - y.at(v), fill: teal });
            if (c.data.length <= 15)
                text(x + width / 2, y.at(v) - 5, String(v));
            if (i % Math.ceil(c.data.length / 9) === 0)
                text(x + width / 2, bottom + 20, c.title.startsWith('Histogram') ? 'Bin ' + (i + 1) : shorten(c.labels[i], Math.max(4, Math.floor(width / 8))));
        });
        line(left, bottom, right, bottom, ink);
    }
    return svg;
}
