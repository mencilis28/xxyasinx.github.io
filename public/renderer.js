/* Canvas 2D render: gece stadyumu, çim, ışıklar, gölgeler, parçacıklar, esneyen ağlar */
(function () {
  const TEAM = { red: ['#ff5468', '#a81428'], blue: ['#4ea1ff', '#1048a8'] };
  const ADS = ['GECE MAÇI LİGİ', 'DEPAR AT!  ·  ŞUTU ŞARJ ET', 'KALEYE DOĞRU', 'FALSO ATIŞ SEZONU', 'SON DÜDÜK'];
  let cv, ctx, W = 0, H = 0, dpr = 1, grass, parts = [], rings = [], trail = [], shake = 0, ballRot = 0, time = 0;
  const net = { '-1': 0, '1': 0 };

  function init(canvas) {
    cv = canvas; ctx = cv.getContext('2d');
    const resize = () => { dpr = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; };
    resize(); addEventListener('resize', resize);
    // prosedürel çim dokusu
    const g = document.createElement('canvas'); g.width = g.height = 128; const c = g.getContext('2d');
    for (let i = 0; i < 1800; i++) { c.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.06)'; c.fillRect(Math.random() * 128, Math.random() * 128, 1, 3 + Math.random() * 3); }
    grass = ctx.createPattern(g, 'repeat');
  }

  function burst(x, y, n, o) {
    for (let i = 0; i < n; i++) {
      const a = o.a !== undefined ? o.a + (Math.random() - 0.5) * (o.spread || 1) : Math.random() * 6.283, s = (o.s || 100) * (0.4 + Math.random() * 0.8);
      parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: o.life || 0.6, max: o.life || 0.6, c: Array.isArray(o.c) ? o.c[(Math.random() * o.c.length) | 0] : o.c, r: o.r || 2, g: o.g || 0, add: !!o.add, rot: Math.random() * 6 });
    }
  }

  function event(ev) {
    if (ev.t === 'kick') {
      rings.push({ x: ev.x, y: ev.y, r: 8, life: 0.35, max: 0.35, c: ev.p > 0.6 ? '#ffb347' : '#ffffff' });
      if (ev.p > 0.6) { shake = Math.max(shake, 5 + ev.p * 6); burst(ev.x, ev.y, 18, { a: Math.atan2(ev.ny, ev.nx), spread: 1.2, s: 260, c: ['#ffb347', '#ff6a2a', '#fff2a8'], add: true, life: 0.4 }); }
    } else if (ev.t === 'post') {
      burst(ev.x, ev.y, 22, { s: 240, c: ['#ffe9a0', '#ffffff', '#ffc14d'], add: true, life: 0.5, g: 200 }); shake = Math.max(shake, 4);
    } else if (ev.t === 'net') { net[ev.x > 0 ? '1' : '-1'] = Math.min(28, ev.v / 18); shake = Math.max(shake, 5); }
    else if (ev.t === 'goal') {
      shake = 16; net[ev.x > 0 ? '1' : '-1'] = 30;
      burst(ev.x, ev.y, 90, { s: 420, c: ['#ff5468', '#4ea1ff', '#ffd23f', '#ffffff', '#5dff9e'], r: 3, g: 260, life: 1.6 });
      rings.push({ x: ev.x, y: ev.y, r: 10, life: 0.8, max: 0.8, c: '#ffd23f' });
    }
  }

  function patternFill(c, pat, x, y, r) {
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.clip();
    ctx.fillStyle = c[0]; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = c[1];
    if (pat === 1) for (let i = -2; i < 3; i += 2) ctx.fillRect(x + i * r / 3 - r / 6, y - r, r / 3, r * 2);
    else if (pat === 2) ctx.fillRect(x - r, y - r / 3, r * 2, r * 2 / 3);
    else if (pat === 3) ctx.fillRect(x, y - r, r, r * 2);
    ctx.restore();
  }

  function draw(view, S, meId, dt) {
    time += dt;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#05080f'; ctx.fillRect(0, 0, W, H);
    if (!S) return;
    const hw = S.w / 2, hh = S.h / 2, gh = S.gh / 2, GD = 34;
    const sc = Math.min(W / (S.w + 220), H / (S.h + 190));
    shake = Math.max(0, shake - dt * 40);
    ctx.save();
    ctx.translate(W / 2 + (Math.random() - 0.5) * shake, H / 2 + (Math.random() - 0.5) * shake); ctx.scale(sc, sc);

    // tribün zemini
    const bg = ctx.createRadialGradient(0, 0, S.h / 2, 0, 0, S.w);
    bg.addColorStop(0, '#101a2c'); bg.addColorStop(1, '#04060c');
    ctx.fillStyle = bg; ctx.fillRect(-W / sc, -H / sc, W * 2 / sc, H * 2 / sc);

    // reklam panoları (animasyonlu kayan yazı)
    const adH = 26;
    [-1, 1].forEach(sy => {
      const y = sy < 0 ? -hh - 12 - adH : hh + 12;
      ctx.save(); ctx.beginPath(); ctx.rect(-hw, y, S.w, adH); ctx.clip();
      ctx.fillStyle = '#0b1220'; ctx.fillRect(-hw, y, S.w, adH);
      ctx.font = '700 14px "Arial Narrow", Impact, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      const txt = ADS.join('     ◆     ') + '     ◆     ', tw = ctx.measureText(txt).width, off = (time * 40 * -sy) % tw;
      ctx.fillStyle = '#ffd23f'; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 8;
      for (let k = -1; k < Math.ceil(S.w / tw) + 2; k++) ctx.fillText(txt, -hw + off + k * tw, y + adH / 2);
      ctx.restore();
    });

    // çim şeritleri
    const n = 12, sw = S.w / n;
    for (let i = 0; i < n; i++) { ctx.fillStyle = i % 2 ? '#1c6b34' : '#237a3c'; ctx.fillRect(-hw + i * sw, -hh, sw + 1, S.h); }
    ctx.fillStyle = grass; ctx.globalAlpha = 0.9; ctx.fillRect(-hw, -hh, S.w, S.h); ctx.globalAlpha = 1;

    // kale ağları (esneme)
    [-1, 1].forEach(sx => {
      const fl = net[sx]; net[sx] *= Math.pow(0.04, dt);
      ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1;
      ctx.fillStyle = 'rgba(0,0,0,.35)'; const x0 = sx * hw, x1 = sx * (hw + GD + fl);
      ctx.beginPath(); ctx.moveTo(x0, -gh); ctx.lineTo(x1, -gh + 6); ctx.lineTo(x1, gh - 6); ctx.lineTo(x0, gh); ctx.closePath(); ctx.fill();
      for (let y = -gh; y <= gh; y += 10) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y * 0.93); ctx.stroke(); }
      for (let k = 0; k <= 4; k++) { const x = x0 + sx * (GD + fl) * k / 4; ctx.beginPath(); ctx.moveTo(x, -gh * (1 - 0.07 * k / 4)); ctx.lineTo(x, gh * (1 - 0.07 * k / 4)); ctx.stroke(); }
      ctx.restore();
    });

    // saha çizgileri (hafif parlama)
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3; ctx.shadowColor = '#bfe6ff'; ctx.shadowBlur = 14;
    ctx.strokeRect(-hw, -hh, S.w, S.h);
    ctx.beginPath(); ctx.moveTo(0, -hh); ctx.lineTo(0, hh); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, Math.min(70, S.h * 0.17), 0, 6.283); ctx.stroke();
    const bw = S.w * 0.13; ctx.strokeRect(-hw, -gh - 20, bw, (gh + 20) * 2); ctx.strokeRect(hw - bw, -gh - 20, bw, (gh + 20) * 2);
    ctx.restore();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 6.283); ctx.fill();

    // direkler
    [-1, 1].forEach(sx => [-1, 1].forEach(sy => {
      const g = ctx.createRadialGradient(sx * hw - 2, sy * gh - 2, 1, sx * hw, sy * gh, 7);
      g.addColorStop(0, '#fff'); g.addColorStop(1, '#8896a8');
      ctx.fillStyle = g; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 6; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 4;
      ctx.beginPath(); ctx.arc(sx * hw, sy * gh, 6.5, 0, 6.283); ctx.fill(); ctx.shadowColor = 'transparent'; ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
    }));

    const b = view.b, bsp = Math.hypot(b.vx, b.vy), lift = Math.min(1, bsp / 900);

    // gölgeler: ışık sol-üstte; top hızlandıkça gölge büyür, silikleşir
    ctx.fillStyle = 'rgba(0,0,0,.32)';
    view.p.forEach(p => { ctx.beginPath(); ctx.ellipse(p.x + 7, p.y + 9, 19, 14, 0, 0, 6.283); ctx.fill(); });
    ctx.fillStyle = 'rgba(0,0,0,' + (0.34 - lift * 0.14) + ')';
    ctx.beginPath(); ctx.ellipse(b.x + 5 + lift * 8, b.y + 7 + lift * 10, 10 + lift * 4, 8 + lift * 3, 0, 0, 6.283); ctx.fill();

    // top izi (güç şutu)
    if (bsp > 520) trail.push({ x: b.x, y: b.y, l: 0.35 });
    trail = trail.filter(t => (t.l -= dt) > 0);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    trail.forEach(t => { ctx.fillStyle = 'rgba(255,' + (120 + (t.l * 300) | 0) + ',40,' + t.l * 1.2 + ')'; ctx.beginPath(); ctx.arc(t.x, t.y, 4 + t.l * 14, 0, 6.283); ctx.fill(); });
    ctx.restore();

    // çim tozları / parçacıklar
    view.p.forEach(p => { if (p.sp && Math.random() < 0.6) burst(p.x - p.vx * 0.03, p.y - p.vy * 0.03 + 10, 1, { s: 40, c: 'rgba(190,220,150,.5)', r: 3, life: 0.5 }); });
    parts = parts.filter(q => (q.life -= dt) > 0);
    parts.forEach(q => {
      q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.985;
      ctx.globalAlpha = Math.max(0, q.life / q.max); ctx.fillStyle = q.c;
      ctx.globalCompositeOperation = q.add ? 'lighter' : 'source-over';
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot + q.life * 8); ctx.fillRect(-q.r, -q.r * 0.6, q.r * 2, q.r * 1.2); ctx.restore();
    });
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;

    // oyuncular
    view.p.forEach(p => {
      const col = TEAM[p.team];
      if (p.ch > 0.02) {                                   // şarj halkası
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(255,${200 - p.ch * 110 | 0},80,${0.45 + p.ch * 0.5})`;
        ctx.lineWidth = 3 + p.ch * 3; ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 8 + p.ch * 22;
        ctx.beginPath(); ctx.arc(p.x, p.y, 23 + p.ch * 6, -1.57, -1.57 + 6.283 * p.ch); ctx.stroke(); ctx.restore();
      }
      patternFill(col, p.pat | 0, p.x, p.y, 18);
      const sh = ctx.createRadialGradient(p.x - 6, p.y - 7, 1, p.x, p.y, 19);
      sh.addColorStop(0, 'rgba(255,255,255,.35)'); sh.addColorStop(1, 'rgba(0,0,0,.25)');
      ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(p.x, p.y, 18, 0, 6.283); ctx.fill();
      const rim = ctx.createLinearGradient(p.x - 18, p.y - 18, p.x + 18, p.y + 18);
      rim.addColorStop(0, '#f4f7fb'); rim.addColorStop(0.5, '#7d8794'); rim.addColorStop(1, '#e8edf3');
      ctx.strokeStyle = rim; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, 17, 0, 6.283); ctx.stroke();
      if (p.id === meId) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x, p.y, 21.5, 0, 6.283); ctx.stroke(); }
      ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3; ctx.font = '800 15px "Arial Narrow", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.strokeText(p.num, p.x, p.y + 1); ctx.fillText(p.num, p.x, p.y + 1);
      ctx.font = '600 11px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText(p.name || '', p.x, p.y - 29);
    });

    // top
    ballRot += (b.vx + b.vy) * dt * 0.05;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(ballRot);
    const bgr = ctx.createRadialGradient(-3, -3, 1, 0, 0, 10); bgr.addColorStop(0, '#fff'); bgr.addColorStop(1, '#c9d2dc');
    ctx.fillStyle = bgr; ctx.shadowColor = bsp > 520 ? '#ff9a3c' : 'transparent'; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(0, 0, 10, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#1a2230';
    for (let i = 0; i < 5; i++) { const a = i * 1.2566; ctx.beginPath(); ctx.arc(Math.cos(a) * 6, Math.sin(a) * 6, 2.1, 0, 6.283); ctx.fill(); }
    ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, 6.283); ctx.fill(); ctx.restore();

    // şok dalgaları
    rings = rings.filter(r => (r.life -= dt) > 0);
    rings.forEach(r => { const k = 1 - r.life / r.max; ctx.strokeStyle = r.c; ctx.globalAlpha = 1 - k; ctx.lineWidth = 3 * (1 - k) + 1; ctx.beginPath(); ctx.arc(r.x, r.y, r.r + k * 70, 0, 6.283); ctx.stroke(); });
    ctx.globalAlpha = 1;

    // stadyum projektörleri (köşelerden gelen ışık konileri)
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
      const lx = sx * (hw + 60), ly = sy * (hh + 60), g = ctx.createRadialGradient(lx, ly, 10, lx, ly, S.w * 0.7);
      g.addColorStop(0, 'rgba(255,248,220,.20)'); g.addColorStop(1, 'rgba(255,248,220,0)');
      ctx.fillStyle = g; ctx.fillRect(-hw - 120, -hh - 120, S.w + 240, S.h + 240);
      ctx.fillStyle = 'rgba(255,252,235,.95)'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 30; ctx.beginPath(); ctx.arc(lx, ly, 7, 0, 6.283); ctx.fill();
    });
    ctx.restore();
    ctx.restore();

    // vinyet
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,10,.6)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }

  window.Renderer = { init, draw, event };
})();
