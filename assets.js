const root = 'https://huggingface.co/KirillPo/sentiboard-models/resolve/9a956e320dfc9fbefd5d71725589ffa02b310889/distilbert-1.0-onnx-int8/';
export const assets = [
    { url: root + 'model.onnx', size: 67361323, hash: '46d83de03b437d1c2be1e034d060105c0c3836b82d16d5d3a64c7c6c2e9d5126' },
    { url: root + 'tokenizer.json', size: 711494, hash: '79ea220416a57ca8acdf069d71875d5d2ddadef66021aeb6c120a7c546c04344' },
    { url: new URL('./ort-wasm-simd-threaded.wasm', import.meta.url).href, size: 11210254, hash: '71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4' }
];
export const total = assets.reduce((n, a) => n + a.size, 0);
export const cacheKey = 'analysis-master:sentiboard:' + new URL('./', import.meta.url).href + 'q8-v1';
export const entry = new URL('./verified-sentiboard-v1', import.meta.url).href;
export async function verify(bytes, asset) {
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice())), x => x.toString(16).padStart(2, '0')).join('');
    if (bytes.length !== asset.size || hash !== asset.hash)
        throw Error('Asset integrity check failed. Remove any damaged copy and enable again.');
}
export async function acquire(signal, progress, cached) {
    if (cached && Number(cached.headers.get('Content-Length')) !== total)
        throw Error('Cached size mismatch. Remove and enable again.');
    const bytes = new Uint8Array(total);
    let pos = 0;
    if (cached) {
        const saved = await cached.arrayBuffer();
        if (saved.byteLength !== total)
            throw Error('Incomplete cache. Remove and enable again.');
        bytes.set(new Uint8Array(saved));
    }
    for (const asset of assets) {
        signal.throwIfAborted();
        const end = pos + asset.size;
        if (!cached) {
            const r = await fetch(asset.url, { method: 'GET', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal });
            const u = new URL(r.url);
            if (!r.ok || !r.body || !(r.url === asset.url || (asset === assets[0] && u.origin === 'https://us.aws.cdn.hf.co') || (asset === assets[1] && u.origin === 'https://huggingface.co' && u.pathname.startsWith('/api/resolve-cache/models/KirillPo/sentiboard-models/9a956e320dfc9fbefd5d71725589ffa02b310889/'))))
                throw Error('Unexpected asset response. No changes saved.');
            const reader = r.body.getReader();
            while (true) {
                const part = await reader.read();
                if (part.done)
                    break;
                if (pos + part.value.length > end) {
                    await reader.cancel();
                    throw Error('Oversized asset. No changes saved.');
                }
                bytes.set(part.value, pos);
                pos += part.value.length;
                progress(pos);
            }
            if (pos !== end)
                throw Error('Incomplete asset. Check your connection and try again.');
        }
        await verify(bytes.subarray(end - asset.size, end), asset);
        pos = end;
    }
    signal.throwIfAborted();
    return bytes.buffer;
}
