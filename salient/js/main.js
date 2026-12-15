'use strict';
// Boot: prepare art, wire up input and the interface, then start the frame loop.
(function boot() {
  const cv = document.getElementById('game');
  Art.init();
  Render.init(cv);
  G.canvas = cv;
  G.bindInput(cv);
  UI.init();
  // Keep the hovered unit up to date for highlighting and cursors.
  const origFrame = Render.frame.bind(Render);
  Render.frame = function (dt) {
    if (G.running && G.frame % 4 === 0 && G.map) G.hover = UI.overUI ? null : G.unitAt(G.mouse.wx, G.mouse.wy, (u) => u.side === G.player || u.vis[G.player]);
    origFrame(dt);
  };
  requestAnimationFrame((t) => G.loop(t));
  window.G = G;
})();
