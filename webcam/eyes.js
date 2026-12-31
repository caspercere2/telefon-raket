// Worker: finds the player's body in one webcam picture. Runs beside the page so the game never waits for it.
// The library tries to send usage counts to Google; nothing may leave the computer, so that address is cut off here.
const away = (u) => new URL(u?.url || u, location.href).origin !== location.origin;
const get = self.fetch.bind(self); self.fetch = (u, o) => away(u) ? Promise.resolve(new Response('')) : get(u, o);
const open0 = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...r) { return open0.call(this, m, away(u) ? 'data:,' : u, ...r); };
let eyes = null, still = false, kind = '', make = null, trying = false; const took = [];
// On some laptops the processor finds the body faster than the graphics chip. When the chip is slow, both are timed on the same picture early on and the faster one stays.
async function count(pic, ms) { if (took.length > 40) return; took.push(ms); if (took.length !== 40) return; const mid = (v) => [...v].sort((a, b) => a - b)[v.length >> 1], chip = mid(took.slice(15)); if (chip < 22) return; trying = true;
  const copy = new OffscreenCanvas(pic.width, pic.height); copy.getContext('2d').drawImage(pic, 0, 0); try { const other = await make('CPU'), v = []; for (let i = 0; i < 14; i++) { const t = performance.now(); other.detectForVideo(copy, i * 33 + 1); v.push(performance.now() - t); } if (mid(v.slice(4)) < chip * 0.8) { eyes.close(); eyes = await make('CPU'); other.close(); kind = 'CPU'; } else other.close(); } catch { /* stay with the chip */ } trying = false; }
onmessage = async ({ data: d }) => {
  if (d.start) { try {
    const { PoseLandmarker } = await import(new URL('lib/vision_bundle.mjs', location.href).href), at = (f) => new URL('lib/' + f, location.href).href; still = d.start.still;
    make = (delegate) => PoseLandmarker.createFromOptions({ wasmLoaderPath: at('vision_wasm_internal.js'), wasmBinaryPath: at('vision_wasm_internal.wasm') }, { baseOptions: { modelAssetPath: at(d.start.model), delegate }, runningMode: still ? 'IMAGE' : 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    kind = d.start.cpu ? 'CPU' : 'GPU'; try { eyes = await make(kind); } catch (e) { kind = 'CPU'; eyes = await make(kind); }
    postMessage({ ready: kind });
  } catch (e) { postMessage({ error: String(e?.message || e) }); } return; }
  if (trying) { d.pic.close(); postMessage({ busy: 1 }); return; }
  const t0 = performance.now(); let r = null; try { r = still ? eyes.detect(d.pic) : eyes.detectForVideo(d.pic, d.t); } catch (e) { postMessage({ error: String(e?.message || e) }); }
  const ms = performance.now() - t0; if (kind === 'GPU') count(d.pic, ms); const body = r?.landmarks?.[0], solid = r?.worldLandmarks?.[0], pack = (v) => v.slice(0, 25).map((p) => [p.x, p.y, p.visibility]);
  postMessage({ t: d.t, w: d.pic.width, h: d.pic.height, ms, kind, body: body && pack(body), solid: solid && pack(solid) }); d.pic.close();
};
