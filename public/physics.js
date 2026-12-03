/* Paylaşılan fizik: daire-daire / daire-çizgi çarpışma, momentum aktarımı, falso. Sunucu ve istemci aynı dosyayı kullanır. */
(function (root) {
  const SIZES = {
    small:  { w: 700,  h: 340, gh: 120, n: 1 },
    medium: { w: 1000, h: 480, gh: 150, n: 3 },
    large:  { w: 1300, h: 600, gh: 180, n: 5 }
  };
  const PR = 18, BR = 10, POST_R = 6, GD = 34;     // oyuncu, top, direk yarıçapı; kale derinliği
  const MAXV = 300, SPRINTV = 460, BDAMP = 0.9915;   // anlık hız: tuşa basınca tam hız, bırakınca sıfır
  const PM = 3, BM = 1;                              // kütleler

  function createState(size) {
    const S = SIZES[size] || SIZES.medium;
    return { S, ball: { x: 0, y: 0, vx: 0, vy: 0, spin: 0, r: BR }, players: {}, events: [], hits: [], goal: null };
  }

  function addPlayer(st, id, team, num) {
    st.players[id] = { id, team, num, x: 0, y: 0, vx: 0, vy: 0, r: PR, charge: 0, st: 1, cool: 0, held: false, sprinting: false,
      input: { dx: 0, dy: 0, kick: false, sprint: false } };
  }

  function resetPositions(st) {
    const { w, h } = st.S, b = st.ball;
    b.x = b.y = b.vx = b.vy = b.spin = 0;
    ['red', 'blue'].forEach(team => {
      const list = Object.values(st.players).filter(p => p.team === team), k = list.length;
      list.forEach((p, i) => {
        const side = team === 'red' ? -1 : 1;
        p.x = side * (k === 1 ? w * 0.3 : w * (0.18 + 0.2 * (i % 2)));
        p.y = (i - (k - 1) / 2) * (h / (k + 1)) * 0.9;
        p.vx = p.vy = 0; p.charge = 0; p.held = false; p.st = 1;
      });
    });
  }

  // a ve b daireleri arası esnek olmayan çarpışma. im = ters kütle (0 = sabit nesne)
  function collide(a, b, ima, imb, e) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
    if (d >= min || d === 0) return 0;
    const nx = dx / d, ny = dy / d, ov = min - d, tot = ima + imb;
    a.x -= nx * ov * ima / tot; a.y -= ny * ov * ima / tot;
    b.x += nx * ov * imb / tot; b.y += ny * ov * imb / tot;
    const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vn >= 0) return 0;
    const j = -(1 + e) * vn / tot;
    a.vx -= j * ima * nx; a.vy -= j * ima * ny;
    b.vx += j * imb * nx; b.vy += j * imb * ny;
    return -vn;
  }

  function postsOf(S) {
    const out = [];
    [-1, 1].forEach(sx => [-1, 1].forEach(sy => out.push({ x: sx * S.w / 2, y: sy * S.gh / 2, vx: 0, vy: 0, r: POST_R })));
    return out;
  }

  function kickBall(st, p, b, dist) {
    const nx = (b.x - p.x) / dist, ny = (b.y - p.y) / dist, c = Math.max(p.charge, 0.12);
    const power = 380 + c * 640;
    b.vx = b.vx * 0.25 + nx * power + p.vx * 0.45;
    b.vy = b.vy * 0.25 + ny * power + p.vy * 0.45;
    const cross = p.vx * ny - p.vy * nx;                 // yanal hız -> falso
    b.spin = Math.max(-1, Math.min(1, cross / 260)) * (0.4 + c);
    st.events.push({ t: 'kick', x: b.x, y: b.y, p: c, nx, ny });
    p.cool = 0.12; p.charge = 0; st.hits.push(p.id);
  }

  function step(st, dt) {
    const { S, ball: b } = st, hw = S.w / 2, hh = S.h / 2, gh = S.gh / 2, posts = postsOf(S);
    const ids = Object.keys(st.players);

    for (const id of ids) {
      const p = st.players[id], inp = p.input;
      let dx = inp.dx, dy = inp.dy; const m = Math.hypot(dx, dy);
      if (m > 0) { dx /= m; dy /= m; }
      p.sprinting = !!(inp.sprint && m > 0 && p.st > 0.04);
      p.st = Math.max(0, Math.min(1, p.st + (p.sprinting ? -0.32 : 0.18) * dt));
      const sp = p.sprinting ? SPRINTV : MAXV;
      p.vx = dx * sp; p.vy = dy * sp;                      // anlık başlama / anında durma
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.cool = Math.max(0, p.cool - dt);

      // vuruş: tuşu basılı tut -> şarj, bırak -> şut
      if (inp.kick) p.charge = Math.min(1, p.charge + dt / 0.75);
      if (p.held && !inp.kick) {
        const d = Math.hypot(b.x - p.x, b.y - p.y);
        if (p.cool <= 0 && d <= p.r + b.r + 9) kickBall(st, p, b, d || 1);
        p.charge = 0;
      }
      p.held = inp.kick;

      if (p.x < -hw + p.r) { p.x = -hw + p.r; p.vx = Math.max(0, p.vx); }
      if (p.x >  hw - p.r) { p.x =  hw - p.r; p.vx = Math.min(0, p.vx); }
      if (p.y < -hh + p.r) { p.y = -hh + p.r; p.vy = Math.max(0, p.vy); }
      if (p.y >  hh - p.r) { p.y =  hh - p.r; p.vy = Math.min(0, p.vy); }
    }

    // oyuncu - oyuncu
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++)
      collide(st.players[ids[i]], st.players[ids[j]], 1 / PM, 1 / PM, 0.3);
    // oyuncu - direk
    for (const id of ids) for (const po of posts) collide(st.players[id], po, 1 / PM, 0, 0.2);

    // top: falso, sürtünme, hareket
    const ang = b.spin * 3.2 * dt, ca = Math.cos(ang), sa = Math.sin(ang);
    const nvx = b.vx * ca - b.vy * sa; b.vy = b.vx * sa + b.vy * ca; b.vx = nvx;
    b.spin *= Math.pow(0.985, dt * 60);
    const bf = Math.pow(BDAMP, dt * 60); b.vx *= bf; b.vy *= bf;
    b.x += b.vx * dt; b.y += b.vy * dt;

    // oyuncu - top (dokunuş momentum aktarır)
    for (const id of ids) {
      const p = st.players[id];
      const imp = collide(p, b, 1 / PM, 1 / BM, 0.55);
      if (imp > 0) st.hits.push(id);                   // topa dokunan oyuncu (gol/asist takibi)
      if (imp > 140) st.events.push({ t: 'touch', x: b.x, y: b.y, v: imp });
    }
    // direk - top
    for (const po of posts) {
      const imp = collide(po, b, 0, 1, 0.8);
      if (imp > 70) { st.events.push({ t: 'post', x: po.x, y: po.y, v: imp }); b.spin *= 0.5; }
    }

    // duvarlar ve kale ağı
    const bounce = (v, e) => -v * e;
    if (Math.abs(b.x) <= hw) {
      if (b.y < -hh + BR) { b.y = -hh + BR; b.vy = bounce(b.vy, 0.7); }
      if (b.y >  hh - BR) { b.y =  hh - BR; b.vy = bounce(b.vy, 0.7); }
    }
    if (Math.abs(b.x) > hw) {                           // kale içi
      if (b.y < -gh + BR) { b.y = -gh + BR; b.vy = bounce(b.vy, 0.3); }
      if (b.y >  gh - BR) { b.y =  gh - BR; b.vy = bounce(b.vy, 0.3); }
      const lim = hw + GD - BR;
      if (Math.abs(b.x) > lim) {
        if (Math.abs(b.vx) > 80) st.events.push({ t: 'net', x: Math.sign(b.x), v: Math.abs(b.vx) });
        b.vx = bounce(b.vx, 0.2); b.x = Math.sign(b.x) * lim; b.vy *= 0.6;
      }
    } else if (Math.abs(b.y) > gh) {                    // kale ağzı dışında yan çizgi duvarı
      const lim = hw - BR;
      if (b.x > lim) { b.x = lim; b.vx = bounce(b.vx, 0.7); }
      if (b.x < -lim) { b.x = -lim; b.vx = bounce(b.vx, 0.7); }
    }

    if (b.x > hw + BR) st.goal = 'red';                 // kırmızı sağ kaleye atar
    else if (b.x < -hw - BR) st.goal = 'blue';
  }

  // Basit bot yapay zekası
  function botInput(st, p) {
    const b = st.ball, S = st.S, enemyX = p.team === 'red' ? S.w / 2 : -S.w / 2, ownX = -enemyX;
    const mates = Object.values(st.players).filter(q => q.team === p.team);
    let nearest = mates[0];
    mates.forEach(q => { if (Math.hypot(q.x - b.x, q.y - b.y) < Math.hypot(nearest.x - b.x, nearest.y - b.y)) nearest = q; });
    let tx, ty, kick = false;
    if (nearest === p) {
      let ux = enemyX - b.x, uy = -b.y; const m = Math.hypot(ux, uy) || 1; ux /= m; uy /= m;
      tx = b.x - ux * (PR + BR + 3); ty = b.y - uy * (PR + BR + 3);
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      const behind = (b.x - p.x) * ux + (b.y - p.y) * uy > 0;
      if (d < PR + BR + 10 && behind) { tx = b.x; ty = b.y; kick = !(p.held && p.charge >= 0.45); }
    } else {
      tx = ownX * 0.55 + b.x * 0.45; ty = b.y * 0.6 + (p.y > 0 ? 40 : -40);
    }
    const dx = tx - p.x, dy = ty - p.y, m = Math.hypot(dx, dy);
    p.input = { dx: m > 8 ? dx / m : 0, dy: m > 8 ? dy / m : 0, kick, sprint: nearest === p && m > 120 };
  }

  const API = { SIZES, PR, BR, POST_R, GD, createState, addPlayer, resetPositions, step, botInput, postsOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Physics = API;
})(typeof window !== 'undefined' ? window : globalThis);
