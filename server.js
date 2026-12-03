const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const P = require('./public/physics.js');

const app = express();
app.use(express.static(__dirname + '/public'));
const srv = http.createServer(app);
const io = new Server(srv);

const rooms = {};
let rid = 1;
const TICK = 1 / 60;

function clean(s, n) { return String(s || '').replace(/[<>]/g, '').slice(0, n); }

function newRoom(hostId, name, st) {
  const r = {
    id: 'R' + rid++, name: clean(name, 24) || 'Oda', host: hostId,
    settings: { size: 'medium', time: 5, goals: 5, bots: true },
    members: {}, phase: 'lobby', score: { red: 0, blue: 0 }, timeLeft: 0, freeze: 0, state: null, tick: 0, touches: [], stats: {}, clock: 0
  };
  applySettings(r, st);
  rooms[r.id] = r;
  return r;
}

function applySettings(r, s) {
  if (!s) return;
  if (P.SIZES[s.size]) r.settings.size = s.size;
  if ([3, 5, 10].includes(+s.time)) r.settings.time = +s.time;
  if (+s.goals >= 1 && +s.goals <= 20) r.settings.goals = +s.goals;
  if (typeof s.bots === 'boolean') r.settings.bots = s.bots;
}

function lobbyInfo(r) {
  return {
    id: r.id, name: r.name, host: r.host, settings: r.settings, phase: r.phase,
    players: Object.values(r.members).map(m => ({ id: m.id, name: m.name, num: m.num, pat: m.pat, team: m.team, bot: !!m.bot }))
  };
}

function listInfo() {
  return Object.values(rooms).map(r => ({
    id: r.id, name: r.name, size: r.settings.size, time: r.settings.time, goals: r.settings.goals,
    count: Object.values(r.members).filter(m => !m.bot).length, phase: r.phase
  }));
}

function broadcastRoom(r) { io.to(r.id).emit('room', lobbyInfo(r)); }
function broadcastList() { io.emit('roomList', listInfo()); }

/* ---- gol / asist istatistiği ---- */
function nameOf(r, id) { return id && r.members[id] ? r.members[id].name : null; }
function addStat(r, id, k) { if (!id) return; const s = r.stats[id] || (r.stats[id] = {}); s[k] = (s[k] || 0) + 1; }
function statsList(r) {
  return Object.values(r.members).filter(m => m.team !== 'spec').map(m => {
    const s = r.stats[m.id] || {};
    return { id: m.id, name: m.name, num: m.num, team: m.team, g: s.g || 0, a: s.a || 0, og: s.og || 0 };
  });
}
function sendStats(r) { io.to(r.id).emit('stats', statsList(r)); }
function trackHits(r) {                                  // topa dokunuş sırası
  const st = r.state;
  for (const id of st.hits) {
    const p = st.players[id]; if (!p) continue;
    const L = r.touches, last = L[L.length - 1];
    if (last && last.id === id) last.t = r.clock;
    else { L.push({ id, team: p.team, t: r.clock }); if (L.length > 4) L.shift(); }
  }
  st.hits.length = 0;
}
function goalCredit(r, team) {
  const L = r.touches, last = L[L.length - 1];
  const out = { scorer: null, assist: null, og: false };
  if (!last) return out;
  out.scorer = nameOf(r, last.id);
  if (last.team === team) {
    addStat(r, last.id, 'g');
    const prev = L[L.length - 2];
    if (prev && prev.team === team && r.clock - prev.t < 6) { addStat(r, prev.id, 'a'); out.assist = nameOf(r, prev.id); }
  } else { addStat(r, last.id, 'og'); out.og = true; }
  return out;
}

function addMember(r, sock, d) {
  const m = { id: sock.id, name: clean(d.name, 14) || 'Oyuncu', num: Math.max(0, Math.min(99, +d.num || 10)), pat: Math.max(0, Math.min(3, +d.pat || 0)), team: 'spec' };
  const cnt = t => Object.values(r.members).filter(x => x.team === t).length;
  m.team = cnt('red') <= cnt('blue') ? 'red' : 'blue';
  r.members[sock.id] = m;
  sock.join(r.id); sock.data.room = r.id;
}

function leave(sock) {
  const r = rooms[sock.data.room]; if (!r) return;
  sock.leave(r.id); sock.data.room = null;
  delete r.members[sock.id];
  if (r.state && r.state.players[sock.id]) delete r.state.players[sock.id];
  const humans = Object.values(r.members).filter(m => !m.bot);
  if (!humans.length) delete rooms[r.id];
  else { if (r.host === sock.id) r.host = humans[0].id; broadcastRoom(r); }
  broadcastList();
}

function startMatch(r) {
  Object.keys(r.members).forEach(k => { if (r.members[k].bot) delete r.members[k]; });
  const n = P.SIZES[r.settings.size].n;
  if (r.settings.bots) {
    ['red', 'blue'].forEach(team => {
      let c = Object.values(r.members).filter(m => m.team === team).length;
      for (let i = 0; c < n; c++, i++) {
        const id = 'bot_' + team + '_' + i;
        r.members[id] = { id, name: 'Bot ' + (i + 1), num: 2 + i * 3, pat: i % 4, team, bot: true };
      }
    });
  }
  r.state = P.createState(r.settings.size);
  Object.values(r.members).forEach(m => { if (m.team !== 'spec') P.addPlayer(r.state, m.id, m.team, m.num); });
  P.resetPositions(r.state);
  r.score = { red: 0, blue: 0 }; r.stats = {}; r.touches = []; r.clock = 0;
  r.timeLeft = r.settings.time * 60;
  r.phase = 'playing'; r.freeze = 2.2;
  io.to(r.id).emit('start', { size: r.settings.size });
  sendStats(r);
  io.to(r.id).emit('ev', [{ t: 'whistle' }]);
  broadcastRoom(r); broadcastList();
}

function endMatch(r) {
  r.phase = 'ended'; r.freeze = 6; sendStats(r);
  io.to(r.id).emit('ev', [{ t: 'whistle', long: true }]);
}

io.on('connection', sock => {
  sock.emit('roomList', listInfo());
  sock.on('list', () => sock.emit('roomList', listInfo()));

  sock.on('create', d => {
    leave(sock);
    const r = newRoom(sock.id, d.roomName || (clean(d.name, 14) + ' odası'), d.settings);
    addMember(r, sock, d); broadcastRoom(r); broadcastList();
  });
  sock.on('solo', d => {
    leave(sock);
    const r = newRoom(sock.id, 'Antrenman', { size: d.size || 'small', time: 3, goals: 5, bots: true });
    addMember(r, sock, d); r.members[sock.id].team = 'red'; startMatch(r);
  });
  sock.on('join', d => {
    const r = rooms[d.room]; if (!r) return;
    leave(sock); addMember(r, sock, d);
    broadcastRoom(r); broadcastList();
    if (r.phase === 'playing' || r.phase === 'goal') { sock.emit('start', { size: r.settings.size }); sock.emit('stats', statsList(r)); }
  });
  sock.on('team', t => {
    const r = rooms[sock.data.room]; if (!r || !r.members[sock.id] || !['red', 'blue', 'spec'].includes(t)) return;
    r.members[sock.id].team = t; broadcastRoom(r);
  });
  sock.on('settings', s => {
    const r = rooms[sock.data.room]; if (!r || r.host !== sock.id || r.phase !== 'lobby') return;
    applySettings(r, s); broadcastRoom(r); broadcastList();
  });
  sock.on('start', () => {
    const r = rooms[sock.data.room]; if (!r || r.host !== sock.id || r.phase !== 'lobby') return;
    if (Object.values(r.members).some(m => !m.bot && m.team !== 'spec')) startMatch(r);
  });
  sock.on('input', i => {
    const r = rooms[sock.data.room]; if (!r || !r.state) return;
    const p = r.state.players[sock.id]; if (!p || !i) return;
    p.input = { dx: Math.max(-1, Math.min(1, +i.dx || 0)), dy: Math.max(-1, Math.min(1, +i.dy || 0)), kick: !!i.kick, sprint: !!i.sprint };
  });
  sock.on('chat', t => {
    const r = rooms[sock.data.room]; const m = r && r.members[sock.id]; if (!m) return;
    const now = Date.now(); if (now - (sock.data.lastChat || 0) < 600) return; sock.data.lastChat = now;
    const text = clean(t, 120).trim(); if (!text) return;
    io.to(r.id).emit('chat', { name: m.name, team: m.team, text });
  });
  sock.on('leave', () => leave(sock));
  sock.on('disconnect', () => leave(sock));
});

function snapshot(r) {
  const st = r.state;
  return {
    b: { x: st.ball.x, y: st.ball.y, vx: st.ball.vx, vy: st.ball.vy },
    p: Object.values(st.players).map(p => {
      const m = r.members[p.id] || {};
      return { id: p.id, x: p.x, y: p.y, vx: p.vx, vy: p.vy, team: p.team, num: p.num, name: m.name, pat: m.pat, ch: p.charge, st: p.st, sp: p.sprinting };
    }),
    sc: r.score, t: Math.ceil(r.timeLeft), ph: r.phase, fr: r.freeze > 0
  };
}

setInterval(() => {
  for (const r of Object.values(rooms)) {
    if (!r.state) continue;
    const st = r.state;
    if (r.freeze > 0) {
      r.freeze -= TICK;
      if (r.freeze <= 0) {
        if (r.phase === 'goal') { P.resetPositions(st); r.touches = []; r.phase = 'playing'; r.freeze = 1.2; io.to(r.id).emit('ev', [{ t: 'whistle' }]); }
        else if (r.phase === 'ended') { r.phase = 'lobby'; r.state = null; io.to(r.id).emit('lobby'); broadcastRoom(r); broadcastList(); continue; }
      }
    } else if (r.phase === 'playing') {
      Object.values(st.players).forEach(p => { if (p.id.startsWith('bot_')) P.botInput(st, p); });
      P.step(st, TICK);
      r.clock += TICK; r.timeLeft -= TICK;
      trackHits(r);
      if (st.goal) {
        const gc = goalCredit(r, st.goal);
        r.score[st.goal]++;
        io.to(r.id).emit('ev', [{ t: 'goal', team: st.goal, x: st.ball.x, y: st.ball.y, scorer: gc.scorer, assist: gc.assist, og: gc.og }]);
        sendStats(r);
        st.goal = null;
        if (r.score.red >= r.settings.goals || r.score.blue >= r.settings.goals) endMatch(r);
        else { r.phase = 'goal'; r.freeze = 4.6; }
      } else if (r.timeLeft <= 0) { r.timeLeft = 0; endMatch(r); }
    }
    if (st.events.length) { io.to(r.id).emit('ev', st.events); st.events = []; }
    if (++r.tick % 2 === 0) io.to(r.id).volatile.emit('snap', snapshot(r));
  }
}, TICK * 1000);

const PORT = process.env.PORT || 3000;
srv.listen(PORT, () => console.log('Gece Maçı hazır: http://localhost:' + PORT));
