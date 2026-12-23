// ---- headless DOM/canvas stubs (test harness only) ----
const handlers = {};
global.window = { addEventListener: (t, f) => { handlers[t] = f; } };
function makeCtx() {
  return new Proxy({}, {
    get(t, p) {
      if (p === 'measureText') return () => ({ width: 10 });
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => ({ addColorStop() {} });
      return function () {};
    },
    set() { return true; }
  });
}
const canvasStub = {
  getContext: () => makeCtx(),
  addEventListener: (t, f) => { handlers['cvs:' + t] = f; },
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 640 }),
  width: 960, height: 640
};
global.document = {
  getElementById: () => canvasStub,
  createElement: () => ({
    getContext: () => makeCtx(),
    width: 0, height: 0
  })
};
let rafCb = null;
global.requestAnimationFrame = cb => { rafCb = cb; };
global.localStorage = { getItem: () => null, setItem() {} };
// ---- game code is concatenated after this file ----