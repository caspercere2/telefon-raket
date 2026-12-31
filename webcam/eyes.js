// Worker: finds the player's body, or only the hands, in one webcam picture. Runs beside the page so the game never waits for it.
// The library tries to send usage counts to Google; nothing may leave the computer, so that address is cut off here.
const away = (u) => new URL(u?.url || u, location.href).origin !== location.origin;
const get = self.fetch.bind(self); self.fetch = (u, o) => away(u) ? Promise.resolve(new Response('')) : get(u, o);
const open0 = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...r) { return open0.call(this, m, away(u) ? 'data:,' : u, ...r); };
let lib = null, still = false, cpu = false; const at = (f) => new URL('lib/' + f, location.href).href;
// body: { start: { model, cpu, still } }. hands: { start: { hands: true, cpu, still } }. Both may be started; each picture says which one it is for (hands: true).
const make = { body: (delegate, model) => lib.PoseLandmarker.createFromOptions(files(), { baseOptions: { modelAssetPath: at(model || 'pose_lite.task'), delegate }, runningMode: still ? 'IMAGE' : 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 }),
  hands: (delegate) => lib.HandLandmarker.createFromOptions(files(), { baseOptions: { modelAssetPath: at('hand.task'), delegate }, runningMode: still ? 'IMAGE' : 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4 }) }, files = () => ({ wasmLoaderPath: at('vision_wasm_internal.js'), wasmBinaryPath: at('vision_wasm_internal.wasm') });
const finders = {}; let trying = false;
// On some laptops the processor finds faster than the graphics chip. When the chip is slow, both are timed on the same picture early on and the faster one stays.
async function count(what, F, pic, ms) { if (F.took.length > 40) return; F.took.push(ms); if (F.took.length !== 40) return; const mid = (v) => [...v].sort((a, b) => a - b)[v.length >> 1], chip = mid(F.took.slice(15)); if (chip < 22) return; trying = true;
  const copy = new OffscreenCanvas(pic.width, pic.height); copy.getContext('2d').drawImage(pic, 0, 0); try { const other = await make[what]('CPU', F.model), v = []; for (let i = 0; i < 14; i++) { const t = performance.now(); other.detectForVideo(copy, i * 33 + 1); v.push(performance.now() - t); } if (mid(v.slice(4)) < chip * 0.8) { F.eyes.close(); F.eyes = await make[what]('CPU', F.model); other.close(); F.kind = 'CPU'; } else other.close(); } catch { /* stay with the chip */ } trying = false; }
onmessage = async ({ data: d }) => {
  if (d.start) { const what = d.start.hands ? 'hands' : 'body'; try {
    lib ??= await import(at('vision_bundle.mjs')); still = d.start.still; cpu = d.start.cpu; const F = { took: [], kind: cpu ? 'CPU' : 'GPU', model: d.start.model };
    try { F.eyes = await make[what](F.kind, F.model); } catch (e) { F.kind = 'CPU'; F.eyes = await make[what]('CPU', F.model); }
    finders[what] = F; postMessage({ ready: F.kind, hands: !!d.start.hands });
  } catch (e) { postMessage({ error: String(e?.message || e) }); } return; }
  const what = d.hands ? 'hands' : 'body', F = finders[what]; if (trying || !F) { d.pic.close(); postMessage({ busy: 1 }); return; }
  const t0 = performance.now(); let r = null; try { r = still ? F.eyes.detect(d.pic) : F.eyes.detectForVideo(d.pic, d.t); } catch (e) { postMessage({ error: String(e?.message || e) }); d.pic.close(); return; }
  const ms = performance.now() - t0, out = { t: d.t, w: d.pic.width, h: d.pic.height, ms, kind: F.kind }; if (F.kind === 'GPU' && !still) count(what, F, d.pic, ms);
  if (d.hands) out.hands = (r?.landmarks || []).map((l, i) => ({ flat: l.map((p) => [p.x, p.y]), solid: r.worldLandmarks[i].map((p) => [p.x, p.y, p.z]), side: r.handedness[i]?.[0]?.categoryName, sure: r.handedness[i]?.[0]?.score }));
  else { const body = r?.landmarks?.[0], solid = r?.worldLandmarks?.[0], pack = (v) => v.slice(0, 25).map((p) => [p.x, p.y, p.visibility]); out.body = body && pack(body); out.solid = solid && pack(solid); }
  postMessage(out); d.pic.close();
};
