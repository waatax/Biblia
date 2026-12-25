/* Share a single transform between the map and its labels. Offsets are
   fractions of the viewport so that rotation and resizing preserve focus. */
window.BibliaMapView = function (frame, layers, view = { k: 1, x: 0, y: 0 }) {
  const plane = document.createElement('div');
  plane.className = 'map-plane';
  frame.prepend(plane);
  plane.append(...layers);
  frame.classList.add('map-frame');
  frame.tabIndex = 0;
  frame.setAttribute('role', 'group');
  frame.setAttribute('aria-label', '地圖，加減鍵縮放，方向鍵移動，0 還原');
  const bar = document.createElement('div');
  bar.className = 'map-tools';
  bar.innerHTML = '<button type="button" aria-label="縮小">−</button><output></output><button type="button" aria-label="放大">＋</button><button type="button">看全圖</button><small>放大後拖曳移動</small>';
  frame.before(bar);
  const [minus, plus, reset] = bar.querySelectorAll('button');
  function draw() {
    const limit = (view.k - 1) / 2;
    const clamp = n => Math.max(-limit, Math.min(limit, n));
    view.x = clamp(view.x);
    view.y = clamp(view.y);
    plane.style.transform = 'translate(' + view.x * 100 + '%, ' + view.y * 100 + '%) scale(' + view.k + ')';
    frame.classList.toggle('map-detail', view.k > 1);
    minus.disabled = reset.disabled = view.k === 1;
    plus.disabled = view.k === 6;
    bar.querySelector('output').value = Math.round(view.k * 100) + '%';
  }
  function zoom(factor, x = 0, y = 0) {
    const next = Math.min(6, Math.max(1, view.k * factor));
    view.x = x + (view.x - x) * next / view.k;
    view.y = y + (view.y - y) * next / view.k;
    view.k = next;
    draw();
  }
  minus.onclick = () => zoom(1 / 1.5);
  plus.onclick = () => zoom(1.5);
  reset.onclick = () => zoom(0);
  frame.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const r = plane.getBoundingClientRect();
    zoom(Math.exp(-e.deltaY * .004),
      view.x + ((e.clientX - r.left) / r.width - .5) * view.k,
      view.y + ((e.clientY - r.top) / r.height - .5) * view.k);
  }, { passive: false });
  frame.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const delta = {ArrowUp:[0,.12], ArrowDown:[0,-.12], ArrowLeft:[.12,0], ArrowRight:[-.12]}[e.key];
    if (delta && view.k > 1) {
      view.x += delta[0]; view.y += delta[1]; draw();
    } else if (['+', '=', '-', '0'].includes(e.key)) {
      zoom(e.key === '0' ? 0 : e.key === '-' ? 1 / 1.5 : 1.5);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
  let start, dragged = false;
  frame.addEventListener('dragstart', e => e.preventDefault());
  frame.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    dragged = false;
    if (view.k > 1) start = { id:e.pointerId, x:e.clientX, y:e.clientY, a:view.x, b:view.y };
  });
  frame.addEventListener('pointermove', e => {
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!dragged && Math.hypot(dx, dy) < 5) return;
    if (!dragged) frame.setPointerCapture(e.pointerId);
    dragged = true;
    view.x = start.a + dx / plane.offsetWidth;
    view.y = start.b + dy / plane.offsetHeight;
    draw();
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture','pointerleave']) {
    frame.addEventListener(type, e => {
      if (start && start.id === e.pointerId && !(type === 'pointerleave' && dragged)) start = null;
    });
  }
  frame.addEventListener('click', e => {
    if (dragged && e.detail) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  draw();
  return function reveal(pin) {
    if (!pin || !frame.clientWidth || !frame.clientHeight || view.k === 1) return;
    const r = frame.getBoundingClientRect(), p = pin.getBoundingClientRect();
    const dx = (r.left + r.right - p.left - p.right) / (2 * r.width);
    const dy = (r.top + r.bottom - p.top - p.bottom) / (2 * r.height);
    if (Math.abs(dx) > .41 || Math.abs(dy) > .41) {
      view.x += dx; view.y += dy; draw();
    }
  };
};
