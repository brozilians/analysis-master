import { analyze } from './analysis.js';
self.onmessage = e => {
    try {
        const { grid, recipe, spec } = e.data;
        self.postMessage({ result: analyze(grid, recipe, spec) });
    }
    catch (err) {
        self.postMessage({ error: String(err) });
    }
};
