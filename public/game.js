(() => {
  const $ = id => document.getElementById(id);
  const sock = io();
  const TN = { red: 'Kırmızı', blue: 'Mavi' };
  let S = null, room = null, inGame = false, disp = { b: { x: 0, y: 0, vx: 0, vy: 0 }, p: [] }, tgt = null;
  let buf = [], rbuf = null, ridx = 0, rdelay = 0, bannerT = 0, lastSent = '', lastSendAt = 0;

  /* ---------------- Web Audio (harici dosya yok) ---------------- */
  let AC = null, crowdGain = null;
  function audio() {
    if (AC) return AC;
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const len = AC.sampleRate * 2, nb = AC.createBuffer(1, len, AC.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    AC.noise = nb;
    const src = AC.createBufferSource(); src.buffer = nb; src.loop = true;
    const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.6;
    crowdGain = AC.createGain(); crowdGain.gain.value = 0.05;
    src.connect(bp).connect(crowdGain).connect(AC.destination); src.start();
    return AC;
  }
  function noiseBurst(dur, freq, gain) {
    const a = audio(), s = a.createBufferSource(); s.buffer = a.noise;
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = a.createGain(); g.gain.setValueAtTime(gain, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    s.connect(f).connect(g).connect(a.destination); s.start(); s.stop(a.currentTime + dur);
  }
  function tone(type, f0, f1, dur, gain) {
    const a = audio(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const sfx = {
    kick(p) { tone('sine', 170, 45, 0.14, 0.35 + p * 0.5); noiseBurst(0.07, 900, 0.25 + p * 0.3); },
    touch(v) { tone('sine', 120, 55, 0.08, Math.min(0.4, v / 800)); },
    post() { [820, 1330, 1890, 2470].forEach((f, i) => tone('sine', f, f * 0.995, 0.9 - i * 0.12, 0.14)); noiseBurst(0.03, 6000, 0.3); },
    net() { noiseBurst(0.25, 1500, 0.18); },
    whistle(long) {
      const a = audio(), o = a.createOscillator(), l = a.createOscillator(), lg = a.createGain(), g = a.createGain(), t = a.currentTime, dur = long ? 1.2 : 0.45;
      o.type = 'sawtooth'; o.frequency.value = 2850; l.frequency.value = 36; lg.gain.value = 70;
      const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2900; bp.Q.value = 4;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.03); g.gain.setValueAtTime(0.18, t + dur - 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      l.connect(lg).connect(o.frequency); o.connect(bp).connect(g).connect(a.destination); o.start(t); l.start(t); o.stop(t + dur); l.stop(t + dur);
    },
    goal() {
      audio(); const t = AC.currentTime; crowdGain.gain.cancelScheduledValues(t);
      crowdGain.gain.setValueAtTime(crowdGain.gain.value, t); crowdGain.gain.linearRampToValueAtTime(0.5, t + 0.4); crowdGain.gain.exponentialRampToValueAtTime(0.05, t + 4.5);
      [523, 659, 784].forEach((f, i) => setTimeout(() => tone('triangle', f, f, 0.5, 0.12), i * 110));
    }
  };

  /* ---------------- Ekranlar ---------------- */
  function show(name) {
    ['menu', 'lobby'].forEach(n => $(n).classList.toggle('hide', n !== name));
    $('hud').classList.toggle('hide', name !== 'hud');
    $('chat').classList.toggle('hide', name === 'menu');
    if (name === 'menu') $('chatLog').innerHTML = '';
    inGame = name === 'hud';
  }
  const prof = () => ({ name: $('nick').value.trim() || 'Oyuncu', num: +$('num').value || 10, pat: +$('pat').value });
  const sz = { small: 'Küçük 1v1', medium: 'Orta 3v3', large: 'Büyük 5v5' };

  $('solo').onclick = () => { audio(); sock.emit('solo', { ...prof(), size: $('cSize').value }); };
  $('create').onclick = () => { audio(); sock.emit('create', { ...prof(), settings: { size: $('cSize').value, time: +$('cTime').value, goals: +$('cGoals').value, bots: true } }); };
  $('refresh').onclick = () => sock.emit('list');
  $('lLeave').onclick = $('hLeave').onclick = () => { sock.emit('leave'); room = null; S = null; tgt = null; show('menu'); sock.emit('list'); };
  $('start').onclick = () => { audio(); sock.emit('start'); };
  document.querySelectorAll('[data-join]').forEach(b => b.onclick = () => sock.emit('team', b.dataset.join));
  ['sSize', 'sTime', 'sGoals', 'sBots'].forEach(id => $(id).onchange = () =>
    sock.emit('settings', { size: $('sSize').value, time: +$('sTime').value, goals: +$('sGoals').value, bots: $('sBots').checked }));

  sock.on('roomList', list => {
    const el = $('rooms'); el.innerHTML = '';
    if (!list.length) { el.innerHTML = '<p class="text-slate-400 text-sm">Açık oda yok. Bir oda oluştur ya da antrenmana başla.</p>'; return; }
    list.forEach(r => {
      const d = document.createElement('div'); d.className = 'glass rounded-xl p-3 flex items-center justify-between gap-2';
      d.innerHTML = `<div><div class="disp text-xl font-semibold"></div><div class="text-xs text-slate-400">${sz[r.size]} · ${r.time} dk · ${r.goals} gol · ${r.count} oyuncu${r.phase !== 'lobby' ? ' · maçta' : ''}</div></div>`;
      d.querySelector('.disp').textContent = r.name;
      const b = document.createElement('button'); b.className = 'btn btn-go text-sm'; b.textContent = 'Katıl';
      b.onclick = () => { audio(); sock.emit('join', { room: r.id, ...prof() }); };
      d.appendChild(b); el.appendChild(d);
    });
  });

  sock.on('room', r => {
    room = r; if (!inGame) show('lobby');
    $('lName').textContent = r.name;
    ['red', 'blue', 'spec'].forEach(t => {
      const c = $('t-' + t); c.innerHTML = '';
      r.players.filter(p => p.team === t).forEach(p => {
        const d = document.createElement('div'); d.className = 'chip';
        d.innerHTML = `<b class="disp text-lg w-7 text-center"></b><span></span>${p.id === r.host ? '<i class="ml-auto text-xs text-[#ffd23f]">kurucu</i>' : ''}`;
        d.querySelector('b').textContent = p.num; d.querySelector('span').textContent = p.name + (p.bot ? ' (bot)' : '');
        c.appendChild(d);
      });
    });
    const host = r.host === sock.id;
    $('sSize').value = r.settings.size; $('sTime').value = r.settings.time; $('sGoals').value = r.settings.goals; $('sBots').checked = r.settings.bots;
    ['sSize', 'sTime', 'sGoals', 'sBots'].forEach(id => $(id).disabled = !host);
    $('start').classList.toggle('hide', !host);
    $('lInfo').textContent = host ? 'En az bir oyuncu bir takımda olmalı. Botlar eksik yerleri doldurur.' : 'Kurucunun maçı başlatmasını bekle.';
  });

  sock.on('start', d => { S = Physics.SIZES[d.size]; buf = []; rbuf = null; tgt = null; disp.p = []; show('hud'); $('banner').classList.add('hide'); ended = false; renderStats(); });
  sock.on('lobby', () => { S = null; tgt = null; show('lobby'); ended = false; renderStats(); });

  /* ---------------- Olaylar / ağ ---------------- */
  function banner(txt, t) { const b = $('banner'); b.textContent = txt; b.classList.remove('hide'); bannerT = t; }
  sock.on('ev', evs => evs.forEach(ev => {
    if (!inGame) return;
    if (ev.t === 'kick') sfx.kick(ev.p); else if (ev.t === 'touch') sfx.touch(ev.v);
    else if (ev.t === 'post') sfx.post(); else if (ev.t === 'net') sfx.net();
    else if (ev.t === 'whistle') sfx.whistle(ev.long);
    else if (ev.t === 'goal') {
      sfx.goal(); sfx.whistle();
      const who = ev.scorer ? (ev.og ? ev.scorer + ' (kendi kalesine)' : ev.scorer) : TN[ev.team];
      banner('GOL! ' + who + (ev.assist ? ' · asist: ' + ev.assist : ''), 2.6);
      rbuf = buf.slice(-60); ridx = 0; rdelay = 0.5;                // ağır çekim tekrar için son ~2 sn
    }
    Renderer.event(ev);
  }));

  sock.on('snap', s => {
    tgt = s;
    if (ended !== (s.ph === 'ended')) { ended = s.ph === 'ended'; renderStats(); }
    if (s.ph === 'playing' && !s.fr) { buf.push(s); if (buf.length > 90) buf.shift(); }
    $('sRed').textContent = s.sc.red; $('sBlue').textContent = s.sc.blue;
    $('tm').textContent = Math.floor(s.t / 60) + ':' + String(s.t % 60).padStart(2, '0');
    const me = s.p.find(p => p.id === sock.id);
    $('stBar').style.width = (me ? me.st * 100 : 0) + '%';
    $('pwBar').style.width = (me ? me.ch * 100 : 0) + '%';
    if (s.ph === 'ended' && bannerT <= 0) {
      const w = s.sc.red === s.sc.blue ? 'Berabere' : (s.sc.red > s.sc.blue ? 'Kırmızı kazandı' : 'Mavi kazandı');
      banner('MAÇ BİTTİ · ' + w, 6);
    }
  });

  /* ---------------- İstatistik tablosu + sohbet ---------------- */
  let stats = [], showStats = false, ended = false;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function renderStats() {
    const el = $('stats'), vis = inGame && (showStats || ended);
    el.classList.toggle('hide', !vis); if (!vis) return;
    const col = t => `<div><div class="disp text-xl font-semibold mb-1" style="color:${t === 'red' ? '#ff5468' : '#4ea1ff'}">${TN[t]}</div>
      <table class="w-full text-sm"><thead class="text-slate-400"><tr><th class="text-left font-normal">Oyuncu</th><th class="font-normal">Gol</th><th class="font-normal">Asist</th><th class="font-normal">KK</th></tr></thead><tbody>${
      stats.filter(s => s.team === t).sort((a, b) => b.g - a.g || b.a - a.a).map(s =>
        `<tr><td>${esc(s.num)} ${esc(s.name)}</td><td class="text-center">${s.g}</td><td class="text-center">${s.a}</td><td class="text-center">${s.og}</td></tr>`).join('')}</tbody></table></div>`;
    el.innerHTML = `<div class="grid grid-cols-2 gap-6">${col('red')}${col('blue')}</div>`;
  }
  sock.on('stats', s => { stats = s; renderStats(); });

  const chatIn = $('chatIn'), chatLog = $('chatLog');
  sock.on('chat', m => {
    const d = document.createElement('div'); d.className = 'glass rounded-lg px-2 py-1';
    d.style.transition = 'opacity 1s';
    const n = document.createElement('b'); n.style.color = m.team === 'red' ? '#ff5468' : m.team === 'blue' ? '#4ea1ff' : '#aab4c4'; n.textContent = m.name + ': ';
    const t = document.createElement('span'); t.textContent = m.text;
    d.append(n, t); chatLog.appendChild(d);
    while (chatLog.children.length > 7) chatLog.firstChild.remove();
    setTimeout(() => { if (inGame) d.style.opacity = '0.25'; }, 9000);
  });
  chatIn.addEventListener('focus', () => { for (const k in keys) keys[k] = false; });
  chatIn.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.code === 'Enter') { const t = chatIn.value.trim(); if (t) sock.emit('chat', t); chatIn.value = ''; chatIn.blur(); }
    else if (e.code === 'Escape') { chatIn.value = ''; chatIn.blur(); }
  });

  /* ---------------- Kontroller ---------------- */
  const keys = {}; let mouse = false;
  const kmap = { KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', Space: 'k', KeyX: 'k', ShiftLeft: 's', ShiftRight: 's' };
  addEventListener('keydown', e => {
    if (document.activeElement === chatIn) return;
    if (e.code === 'Tab' && inGame) { e.preventDefault(); if (!showStats) { showStats = true; renderStats(); } return; }
    if (e.code === 'Enter' && room) { e.preventDefault(); chatIn.focus(); return; }
    if (!inGame || !kmap[e.code]) return; keys[kmap[e.code]] = true; e.preventDefault();
  });
  addEventListener('keyup', e => {
    if (e.code === 'Tab') { showStats = false; renderStats(); return; }
    if (kmap[e.code]) keys[kmap[e.code]] = false;
  });
  $('c').addEventListener('mousedown', e => { if (e.button === 0) mouse = true; });
  addEventListener('mouseup', () => mouse = false);
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse = false; });

  function sendInput(now) {
    if (!inGame) return;
    const i = { dx: (keys.r ? 1 : 0) - (keys.l ? 1 : 0), dy: (keys.d ? 1 : 0) - (keys.u ? 1 : 0), kick: !!(keys.k || mouse), sprint: !!keys.s };
    const j = JSON.stringify(i);
    if (j !== lastSent || now - lastSendAt > 250) { sock.emit('input', i); lastSent = j; lastSendAt = now; }
  }

  /* ---------------- Döngü: yumuşatma + tekrar ---------------- */
  const L = (a, b, f) => a + (b - a) * f;
  function lerpSnap(a, b, f) {
    return { b: { x: L(a.b.x, b.b.x, f), y: L(a.b.y, b.b.y, f), vx: a.b.vx, vy: a.b.vy },
      p: a.p.map((p, i) => { const q = b.p[i] || p; return { ...p, x: L(p.x, q.x, f), y: L(p.y, q.y, f), ch: 0 }; }) };
  }
  let last = performance.now();
  Renderer.init($('c'));
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    sendInput(now);
    if (bannerT > 0 && (bannerT -= dt) <= 0) $('banner').classList.add('hide');
    let view = null, replaying = false;
    if (rbuf && rbuf.length > 2) {
      if (rdelay > 0) rdelay -= dt; else ridx += dt * 15;          // 30 Hz anlık görüntü x 0.5 hız
      if (rdelay <= 0 && ridx < rbuf.length - 1) { const i = ridx | 0; view = lerpSnap(rbuf[i], rbuf[i + 1], ridx - i); replaying = true; }
      else if (ridx >= rbuf.length - 1) rbuf = null;
    }
    if (!view && tgt) {
      const k = Math.min(1, dt * 24);
      disp.b.x = L(disp.b.x, tgt.b.x, k); disp.b.y = L(disp.b.y, tgt.b.y, k); disp.b.vx = tgt.b.vx; disp.b.vy = tgt.b.vy;
      disp.p = tgt.p.map(p => { const o = disp.p.find(q => q.id === p.id); return o ? { ...p, x: L(o.x, p.x, k), y: L(o.y, p.y, k) } : { ...p }; });
      view = disp;
    }
    if (replaying) banner('TEKRAR', 0.2);
    if (view && S) Renderer.draw(view, S, sock.id, replaying ? dt * 0.5 : dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  sock.emit('list');
})();
