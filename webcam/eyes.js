// Worker: finds the player's body in one webcam picture. Runs beside the page so the game never waits for it.
// The library tries to send usage counts to Google; nothing may leave the computer, so that address is cut off here.
const away = (u) => new URL(u?.url || u, location.href).origin !== location.origin;
const get = self.fetch.bind(self); self.fetch = (u, o) => away(u) ? Promise.resolve(new Response('')) : get(u, o);
const open0 = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...r) { return open0.call(this, m, away(u) ? 'data:,' : u, ...r); };
let eyes = null, still = false;
onmessage = async ({ data: d }) => {
  if (d.start) { try {
    const { PoseLandmarker } = await import(new URL('lib/vision_bundle.mjs', location.href).href), at = (f) => new URL('lib/' + f, location.href).href; still = d.start.still;
    const make = (delegate) => PoseLandmarker.createFromOptions({ wasmLoaderPath: at('vision_wasm_internal.js'), wasmBinaryPath: at('vision_wasm_internal.wasm') }, { baseOptions: { modelAssetPath: at(d.start.model), delegate }, runningMode: still ? 'IMAGE' : 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    let kind = d.start.cpu ? 'CPU' : 'GPU'; try { eyes = await make(kind); } catch (e) { kind = 'CPU'; eyes = await make(kind); }
    postMessage({ ready: kind });
  } catch (e) { postMessage({ error: String(e?.message || e) }); } return; }
  const t0 = performance.now(); let r = null; try { r = still ? eyes.detect(d.pic) : eyes.detectForVideo(d.pic, d.t); } catch (e) { postMessage({ error: String(e?.message || e) }); }
  const body = r?.landmarks?.[0], solid = r?.worldLandmarks?.[0], pack = (v) => v.slice(0, 25).map((p) => [p.x, p.y, p.visibility]);
  postMessage({ t: d.t, w: d.pic.width, h: d.pic.height, ms: performance.now() - t0, body: body && pack(body), solid: solid && pack(solid) }); d.pic.close();
};
