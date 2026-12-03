/* 시나브로 지식맵: 끌어서 돌리는 3D 구름 지도. 항목이 둥둥 떠다니고 설명이 함께 보인다. 의존성 없음.
   KnowledgeMap.mount(el, { center:{label,href}, nodes:[{id,label,hint,href,parent,also}], height, onNavigate, onSelect, title, open })
   nodes는 사이트의 목록·API에서 받아 넘기므로, 글이나 자료가 늘면 다음에 열 때 지도에도 함께 늘어난다.
   주제를 누르면 그 주제가 가운데로 오고 속한 항목이 둘레에 펼쳐진다. 항목을 누르면 그 주소로 간다. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var COLORS = ['#c2410c', '#1a4d8c', '#1e6b3a', '#845400', '#6b3fa0', '#b3321b', '#0f6b6b', '#4a5568'];
  var MAX_LEAVES = 80, DOTS_PER_HUB = 7;

  function store(key, val) {
    try { if (val === undefined) return localStorage.getItem(key); localStorage.setItem(key, val); } catch (e) { return null; }
  }
  function mk(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function clip(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; }
  /** 공 표면에 고르게 흩어 놓는다 */
  function sphere(i, n) {
    if (n === 1) return [0, 0, 1];
    if (n <= 8) { var t = i / n * 6.2832 + 0.5; return [Math.cos(t), Math.sin(t * 2 + i) * 0.42, Math.sin(t)]; }  // 적으면 고리로 펼친다
    var y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.399963;
    return [Math.cos(a) * r, y * 0.86, Math.sin(a) * r];
  }

  function mount(el, opt) {
    el.classList.add('km');
    var key = 'km-open:' + location.host, saved = store(key);
    var open = opt.open !== undefined ? !!opt.open : saved !== null ? saved === '1' : window.innerWidth >= 720;
    var nodes = opt.nodes || [];
    var hubs = nodes.filter(function (n) { return !n.parent; });
    var kidsOf = {};
    nodes.forEach(function (n) { if (n.parent) (kidsOf[n.parent] = kidsOf[n.parent] || []).push(n); });
    hubs.forEach(function (h, i) { h._color = COLORS[i % COLORS.length]; });
    function hintOf(n) {
      var plain = function (s) { return String(s || '').replace(/[\s·.,:()\-]/g, ''); };
      if (n.hint && plain(n.hint) !== plain(n.label)) return n.hint;
      var k = kidsOf[n.id] || [];
      return k.length ? k.length + '개 항목: ' + k.slice(0, 3).map(function (x) { return x.label; }).join(' · ') + (k.length > 3 ? ' 등' : '') : '';
    }
    var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

    var btn = mk('button', 'km-toggle'); btn.type = 'button';
    var btnText = mk('span', '', btn), btnSign = mk('span', 'km-sign', btn);
    btnSign.setAttribute('aria-hidden', 'true');
    var body = mk('div', 'km-body');
    var stage = mk('div', 'km-stage', body);
    stage.setAttribute('role', 'group');
    stage.setAttribute('aria-label', (opt.center && opt.center.label || '지식맵') + ' 지식맵. 끌어서 돌리거나 화살표 키로 돌릴 수 있습니다.');
    stage.tabIndex = 0;
    for (var m = 0; m < 12; m++) {
      var mote = mk('i', 'km-mote', stage);
      mote.style.left = (m * 83 % 100) + '%';
      mote.style.top = (m * 37 % 100) + '%';
      mote.style.animationDelay = (-m * 1.7) + 's';
      mote.style.animationDuration = (11 + m % 6 * 2) + 's';
    }
    var lines = document.createElementNS(NS, 'svg');
    lines.setAttribute('class', 'km-lines'); lines.setAttribute('aria-hidden', 'true');
    stage.appendChild(lines);
    var layer = mk('div', 'km-layer', stage);
    var back = mk('button', 'km-back', stage, '← 전체 지도'); back.type = 'button'; back.hidden = true;
    var tip = mk('p', 'km-tip', stage, calm ? '끌어서 돌려 보세요' : '끌어서 휙 돌려 보세요');
    tip.setAttribute('aria-hidden', 'true');
    var card = mk('div', 'km-card', body);
    card.setAttribute('aria-live', 'polite');
    var cardText = mk('p', 'km-note', card);
    var cardGo = mk('button', 'km-open', card); cardGo.type = 'button'; cardGo.hidden = true;
    el.append(btn, body);

    var focus = null, alive = true, visible = true, raf = 0, last = 0;
    var W = 640, H = 420, R = 150, stretch = 1;
    var yaw = 0.5, pitch = -0.18, spin = calm ? 0 : 0.16, vy = 0, vp = 0, goalYaw = null, goalPitch = null;
    var items = [], edges = [], hover = null, selected = null, dragging = false, moved = 0, born = 0, px = 0, py = 0, pid = null;
    var count = nodes.length;

    function go(n) { if (opt.onNavigate) opt.onNavigate(n); else if (n.href) location.href = n.href; }
    function act(n) { if (n === focus || n === opt.center || n._isCenter) { if (focus) setFocus(null); else if (n.href) go(n); return; } if (!n.parent && (kidsOf[n.id] || []).length) setFocus(n); else go(n); }
    function say(n) {
      if (!n) {
        cardText.textContent = focus ? (hintOf(focus) ? focus.label + ' — ' + hintOf(focus) + ' ' : '') + '항목을 누르면 그 페이지로 가요.' : '주제를 누르면 속한 항목이 펼쳐져요.';
        cardGo.hidden = true; return;
      }
      cardText.textContent = '';
      mk('b', '', cardText, n.label);
      var h = hintOf(n); if (h) cardText.append(' — ' + h);
      var canOpen = (!n.parent && (kidsOf[n.id] || []).length) || n.href || opt.onNavigate;
      cardGo.hidden = !canOpen || n._isCenter && !n.href;
      cardGo.textContent = !n.parent && (kidsOf[n.id] || []).length ? '펼치기 →' : '열기 →';
      cardGo.onclick = function () { act(n); };
    }

    function addItem(n, base, cls, color, opts) {
      opts = opts || {};
      var b = mk('button', 'km-n ' + cls, layer); b.type = 'button';
      if (color) b.style.setProperty('--c', color);
      var it = { n: n, el: b, base: base, phase: (items.length * 2.1) % 6.28, amp: cls === 'km-c' ? 3 : 7 + (items.length % 4) * 2, labelled: !opts.dot, x: 0, y: 0, z: 0, s: 1 };
      if (opts.dot) { b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); b.title = n.label; }
      else {
        var dot = cls === 'km-c' ? null : mk('i', 'km-pin', b);
        var txt = mk('span', 'km-txt', b);
        mk('b', '', txt, clip(n.label, cls === 'km-c' ? 14 : 24));
        var h = hintOf(n);
        if (h && cls.indexOf('km-c') !== 0) mk('small', '', txt, clip(h, opts.short || 26));
        b.setAttribute('aria-label', n.label + (h ? ' — ' + h : ''));
      }
      b.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') { hover = it; say(n); kick(); } });
      b.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'touch' && hover === it) { hover = null; say(selected); kick(); } });
      b.addEventListener('focus', function () { if (b.matches(':focus-visible')) { hover = it; say(n); faceFront(it); kick(); } });
      b.addEventListener('blur', function () { if (hover === it) hover = null; kick(); });
      b.addEventListener('click', function (e) {
        if (moved > 6) { e.preventDefault(); return; }
        // 손가락으로 처음 누르면 설명부터 보여 주고, 한 번 더 누르면 들어간다
        if (b._touch && selected !== n && !n._isCenter) { selected = n; say(n); faceFront(it); return; }
        act(n);
      });
      b.addEventListener('pointerdown', function (e) { b._touch = e.pointerType === 'touch'; });
      items.push(it);
      return it;
    }
    function edge(a, b, cls) {
      var l = document.createElementNS(NS, 'line');
      l.setAttribute('class', cls || '');
      if (b.n && b.n._color) l.style.stroke = b.n._color;
      else if (a.n && a.n._color) l.style.stroke = a.n._color;
      lines.appendChild(l);
      edges.push({ a: a, b: b, el: l });
    }
    function clear() { layer.textContent = ''; while (lines.firstChild) lines.removeChild(lines.firstChild); items = []; edges = []; hover = null; }

    function draw() {
      if (!alive || !open) return;
      W = Math.max(280, stage.clientWidth || el.clientWidth || 640);
      var narrow = W < 520;
      H = Math.max(narrow ? 400 : 420, Math.min(opt.height || 460, 560));
      stage.style.height = H + 'px';
      lines.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      R = Math.min(W * 0.36, H * 0.37);
      stretch = Math.min(2, Math.max(1, (W / H) * 0.95));
      clear();
      back.hidden = !focus;
      if (focus) {
        var center = addItem({ id: focus.id, label: focus.label, hint: focus.hint, _isCenter: true, _color: focus._color }, [0, 0, 0], 'km-c km-c-focus', focus._color);
        var kids = (kidsOf[focus.id] || []).slice(0, MAX_LEAVES);
        kids.forEach(function (n, i) {
          var p = sphere(i, kids.length);
          var it = addItem(n, [p[0] * R * 1.08, p[1] * R * 1.08, p[2] * R * 1.08], 'km-l', focus._color, { short: narrow ? 16 : 24 });
          it.frontOnly = kids.length > 14;
          edge(center, it, 'km-e');
        });
      } else {
        var c = addItem({ id: '_c', label: (opt.center && opt.center.label) || '지식맵', href: opt.center && opt.center.href, hint: opt.center && opt.center.hint, _isCenter: true }, [0, 0, 0], 'km-c');
        var made = {};
        hubs.forEach(function (h, i) {
          var p = sphere(i, hubs.length);
          var hit = addItem(h, [p[0] * R, p[1] * R, p[2] * R], 'km-h', h._color, { short: narrow ? 18 : 26 });
          made[h.id] = hit;
          edge(c, hit, 'km-e');
          var kids = (kidsOf[h.id] || []).slice(0, DOTS_PER_HUB);
          kids.forEach(function (k, j) {
            var a = j / kids.length * 6.283, s = R * 0.3;
            var ux = -p[2], uz = p[0], un = Math.hypot(ux, uz) || 1; ux /= un; uz /= un;
            var vx = p[1] * uz, vy2 = p[2] * ux - p[0] * uz, vz = -p[1] * ux;
            var d = addItem(k, [p[0] * R * 1.2 + (ux * Math.cos(a) + vx * Math.sin(a)) * s, p[1] * R * 1.2 + vy2 * Math.sin(a) * s, p[2] * R * 1.2 + (uz * Math.cos(a) + vz * Math.sin(a)) * s], 'km-d', h._color, { dot: true });
            edge(hit, d, 'km-e km-e-thin');
          });
        });
        var pairs = {};
        nodes.forEach(function (n) { (n.also || []).forEach(function (o) { if (n.parent && made[o] && made[n.parent] && o !== n.parent) pairs[[n.parent, o].sort().join('|')] = [n.parent, o]; }); });
        var extra = Object.keys(pairs);
        if (extra.length <= hubs.length) extra.forEach(function (k) { edge(made[pairs[k][0]], made[pairs[k][1]], 'km-e km-also'); });
      }
      born = performance.now();
      say(selected = null);
      kick();
    }

    function faceFront(it) {
      var b = it.base;
      if (!b[0] && !b[1] && !b[2]) return;
      goalYaw = yaw + wrap(Math.atan2(-b[0], b[2]) - yaw);
      goalPitch = Math.max(-0.8, Math.min(0.8, Math.atan2(b[1], Math.hypot(b[0], b[2])) * 0.9));
      vy = vp = 0;
    }
    function wrap(a) { while (a > Math.PI) a -= 6.2832; while (a < -Math.PI) a += 6.2832; return a; }

    function frame(t) {
      raf = 0;
      if (!alive || !open || !visible || document.hidden) return;
      var dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); last = t;
      if (!dragging) {
        if (goalYaw !== null) {
          yaw += (goalYaw - yaw) * Math.min(1, dt * 7); pitch += (goalPitch - pitch) * Math.min(1, dt * 7);
          if (Math.abs(goalYaw - yaw) < 0.004 && Math.abs(goalPitch - pitch) < 0.004) goalYaw = goalPitch = null;
        } else {
          yaw += (vy + (hover || selected ? 0 : spin)) * dt;
          pitch += vp * dt;
          var drag = Math.pow(0.08, dt); vy *= drag; vp *= drag;
          if (!hover && !selected) pitch += (-0.16 - pitch) * dt * 0.25;
        }
      }
      pitch = Math.max(-1, Math.min(1, pitch));
      render(t);
      if (!calm || dragging || goalYaw !== null || Math.abs(vy) > 0.01 || Math.abs(vp) > 0.01 || t - born < 700) raf = requestAnimationFrame(frame);
    }
    function kick() { if (!raf && open && alive && visible && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }

    function render(t) {
      var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      var k = Math.min(1, (t - born) / 650); k = 1 - Math.pow(1 - k, 3);
      var cam = R * 3.4, front = cam / (cam - R), time = calm ? 0 : t / 1000, cx = W / 2, cyy = H / 2 - (focus ? 0 : 4);
      items.forEach(function (it) {
        var b = it.base, f = it.amp;
        var x = b[0] * k + Math.sin(time * 0.7 + it.phase) * f, y = b[1] * k + Math.cos(time * 0.9 + it.phase * 1.3) * f, z = b[2] * k + Math.sin(time * 0.5 + it.phase * 0.7) * f;
        var x1 = x * cy + z * sy, z1 = -x * sy + z * cy, y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
        var s = cam / (cam - z2);
        it.x = cx + x1 * s * stretch; it.y = cyy + y1 * s; it.z = z2; it.s = s;
        var depth = Math.max(0, Math.min(1, (z2 + R) / (2 * R)));
        var on = hover === it || (selected && selected === it.n);
        var op = it.base[0] === 0 && it.base[2] === 0 && it.base[1] === 0 ? 1 : it.frontOnly && !on ? (depth > 0.5 ? (depth - 0.5) * 3.2 : 0) : (it.labelled ? 0.55 : 0.35) + depth * 0.65;
        var sc = (s / front) * (on ? 1.08 : 1) * (0.5 + 0.5 * k);  // 앞쪽이 원래 크기여야 글자가 또렷하다
        // 가장자리를 넘지 않게 살짝 안쪽으로
        var pad = it.labelled ? Math.min(W * 0.2, 76) : 12;
        it.x = Math.max(pad, Math.min(W - pad, it.x)); it.y = Math.max(24, Math.min(H - 24, it.y));
        it.el.style.transform = 'translate3d(' + it.x.toFixed(1) + 'px,' + it.y.toFixed(1) + 'px,0) translate(-50%,-50%) scale(' + sc.toFixed(3) + ')';
        it.el.style.opacity = (on ? 1 : Math.min(1, op) * k).toFixed(2);
        it.el.style.zIndex = on ? 3000 : Math.round(1500 + z2);
        it.el.style.pointerEvents = op < 0.15 ? 'none' : '';
      });
      edges.forEach(function (e) {
        var l = e.el;
        l.setAttribute('x1', e.a.x.toFixed(1)); l.setAttribute('y1', e.a.y.toFixed(1));
        l.setAttribute('x2', e.b.x.toFixed(1)); l.setAttribute('y2', e.b.y.toFixed(1));
        var hot = hover && (hover === e.a || hover === e.b);
        var fade = e.b.frontOnly ? Math.max(0, (e.b.z / R + 0.1)) : 0.5 + (e.b.z / R) * 0.4;
        l.style.opacity = hot ? 0.95 : Math.max(0, Math.min(0.7, fade * 0.7)).toFixed(2);
      });
    }

    /* 끌어서 돌리기: 손을 떼면 관성으로 더 돈다 */
    stage.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      px = e.clientX; py = e.clientY; moved = 0; pid = e.pointerId; dragging = false; goalYaw = goalPitch = null; vy = vp = 0;
      tip.classList.add('km-tip-off');
    });
    stage.addEventListener('pointermove', function (e) {
      if (pid !== e.pointerId) return;
      var dx = e.clientX - px, dy = e.clientY - py;
      moved += Math.abs(dx) + Math.abs(dy);
      if (!dragging && moved > 6) { dragging = true; stage.classList.add('km-grab'); try { stage.setPointerCapture(pid); } catch (x) {} kick(); }
      if (!dragging) return;
      var rate = 3.4 / Math.max(320, W);
      yaw += dx * rate; vy = vy * 0.6 + dx * rate * 22;
      if (e.pointerType !== 'touch') { pitch += dy * rate; vp = vp * 0.6 + dy * rate * 22; }
      px = e.clientX; py = e.clientY;
      if (calm) kick();
    });
    function endDrag(e) { if (pid !== e.pointerId) return; pid = null; dragging = false; stage.classList.remove('km-grab'); kick(); setTimeout(function () { moved = 0; }, 30); }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('keydown', function (e) {
      var a = { ArrowLeft: [-0.3, 0], ArrowRight: [0.3, 0], ArrowUp: [0, -0.2], ArrowDown: [0, 0.2] }[e.key];
      if (e.key === 'Escape' && focus) { setFocus(null); return; }
      if (!a) return;
      e.preventDefault(); goalYaw = yaw + a[0]; goalPitch = Math.max(-1, Math.min(1, pitch + a[1])); kick();
    });
    back.addEventListener('click', function () { setFocus(null); });

    function setFocus(h) {
      focus = h;
      if (typeof opt.onSelect === 'function') opt.onSelect(h);
      draw();
    }
    function setOpen(v) {
      open = v;
      body.hidden = !v;
      btn.setAttribute('aria-expanded', String(v));
      btnText.textContent = (opt.title || '지식맵') + ' · ' + count + '개';
      btnSign.textContent = v ? '접기' : '펼치기';
      if (opt.open === undefined) store(key, v ? '1' : '0');
      if (v) draw();
    }
    btn.addEventListener('click', function () { setOpen(!open); });
    var ro = window.ResizeObserver ? new ResizeObserver(function () { if (open) { var w = stage.clientWidth; if (w && Math.abs(w - W) > 8) draw(); } }) : null;
    if (ro) ro.observe(stage);
    var io = window.IntersectionObserver ? new IntersectionObserver(function (en) { visible = en[0].isIntersecting; kick(); }) : null;
    if (io) io.observe(stage);
    var onVis = function () { kick(); };
    document.addEventListener('visibilitychange', onVis);
    setOpen(open);

    return {
      focus: function (id) { var h = hubs.filter(function (x) { return x.id === id; })[0] || null; if (!open) setOpen(true); setFocus(h); },
      open: function () { setOpen(true); },
      destroy: function () { alive = false; if (raf) cancelAnimationFrame(raf); if (ro) ro.disconnect(); if (io) io.disconnect(); document.removeEventListener('visibilitychange', onVis); el.replaceChildren(); }
    };
  }
  window.KnowledgeMap = { mount: mount };
})();
