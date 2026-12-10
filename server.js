function chat(ws, m, t) {
  const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!text) return;
  if (/^\/clear\b/i.test(text)) return clearChat(ws);
  if (ws.user.mutedUntil > Date.now()) return err(ws, 'You are muted for ' + Math.ceil((ws.user.mutedUntil - Date.now()) / 60000) + ' more minute(s).');
  const now = Date.now();
  ws.chatTimes = (ws.chatTimes || []).filter((x) => now - x < 10000);
  if (ws.chatTimes.length >= 5) return err(ws, 'Slow down: 5 messages every 10 seconds.');
  ws.chatTimes.push(now);
  const base = { type: 'chat', from: ws.user.name, role: ws.user.role, text };
  const table = t || tables.get(ws.watching);
  if (m.scope === 'table' && table && table.phase === 'playing') return broadcastTable(table, Object.assign({ scope: 'table' }, base));
  if (!ws.hall) return;
  const s = JSON.stringify(Object.assign({ scope: 'lobby' }, base));
  halls[ws.hall].forEach((c) => { if (c.readyState === 1) c.send(s); });
  saveChat(ws.hall, ws.user.name, ws.user.role, text);
}
async function rematch(ws, m) {
  const id = Number(m.match), g = after.get(id), uid = ws.user.id;
  if (!g || !g.ids.includes(uid)) return err(ws, 'That rematch has expired.');
  if (userTable.has(uid)) return;
  g.want.add(uid);
  const otherId = g.ids[0] === uid ? g.ids[1] : g.ids[0];
  if (g.want.size < 2) return send(userSock.get(otherId), { type: 'rematchOffer', from: ws.user.name, match: id });
  after.delete(id);
  const [a, b] = await Promise.all([getUser(g.ids[0]), getUser(g.ids[1])]);
  const sa = a && userSock.get(a.id), sb = b && userSock.get(b.id);
  if (!sa || !sb || userTable.has(a.id) || userTable.has(b.id)) return err(ws, 'Your opponent is no longer available.');
  [sa, sb].forEach((s) => {
    stopWatching(s);
    if (s.hall !== g.hall) { leaveHall(s); s.hall = g.hall; halls[g.hall].add(s); send(s, { type: 'entered', room: g.hall }); sendHistory(s, g.hall); }
  });
  const t = newTable(g.hall, g.opts, [seat(a, sa), seat(b, sb)]);
  t.players.forEach((p) => userTable.set(p.id, t.id));
  startTable(t);
}
async function invite(ws, m) {
  const name = String(m.to || '').toLowerCase();
  let target = null;
  userSock.forEach((s) => { if (s.user && s.user.name.toLowerCase() === name) target = s; });
  if (!target || target === ws) return err(ws, 'That player is not online.');
  if (!ws.hall || target.hall !== ws.hall) return err(ws, 'That player is in another room.');
  if (userTable.has(target.user.id)) return err(ws, target.user.name + ' is already at a table.');
  await createTable(ws, { opts: Object.assign({}, m.opts, { bot: '' }) });
  const t = tables.get(userTable.get(ws.user.id));
  if (t && t.phase === 'waiting') send(target, { type: 'invite', from: ws.user.name, table: t.id, opts: t.opts });
}
setInterval(() => { const now = Date.now(); after.forEach((g, id) => { if (now - g.at > 900000) after.delete(id); }); }, 60000);

async function doAuth(ws, m) {
  const uid = verify(m.token), u = uid ? await getUser(uid) : null;
  if (!u) return send(ws, { type: 'autherror' });
  if (isBanned(u)) { send(ws, { type: 'removed', text: 'Your account is banned ' + banText(u.banned_until, u.ban_reason) }); return ws.close(); }
  const old = userSock.get(u.id);
  if (old && old !== ws) { send(old, { type: 'kicked' }); leaveHall(old); try { old.close(); } catch (e) { /* ignore */ } }
  ws.user = { id: u.id, name: u.username, avatar: u.avatar, role: u.role, wins: u.wins, losses: u.losses, rating: u.rating,
    mutedUntil: u.muted_until ? new Date(u.muted_until).getTime() : 0 };
  userSock.set(u.id, ws);
  db.query('UPDATE users SET last_seen = now() WHERE id = $1', [u.id]).catch(() => {});
  const t = tables.get(userTable.get(u.id));
  let h = 0;
  if (t) h = t.hall;
  else { const want = Number(m.room); if (want >= 1 && want <= ROOM_COUNT && halls[want].size < ROOM_LIMIT) h = want; }
  if (h) { ws.hall = h; halls[h].add(ws); touch(h); }
  send(ws, { type: 'authed', room: h, counts: roomCounts(), inTable: !!t });
  if (h) { send(ws, lobbySnapshot(h)); sendHistory(ws, h); }
  if (t) attach(t, ws);
}
async function handle(ws, m) {
  if (!m || typeof m !== 'object' || m.type === 'ping') return;
  if (m.type === 'auth') return doAuth(ws, m);
  if (!ws.user) return err(ws, 'Please log in again.');
  const t = tables.get(userTable.get(ws.user.id)) || null;
  const idx = t ? t.players.findIndex((p) => p.id === ws.user.id) : -1;
  switch (m.type) {
    case 'enter': return enterHall(ws, Number(m.room));
    case 'exit':
      if (t) return err(ws, 'Leave your table first.');
      leaveHall(ws); return send(ws, { type: 'exited' });
    case 'chat': return chat(ws, m, t);
    case 'create': return createTable(ws, m);
    case 'sit': return sitTable(ws, m);
    case 'watch': return watchTable(ws, m);
    case 'rematch': return rematch(ws, m);
    case 'invite': return invite(ws, m);
    case 'leave':
      if (ws.watching) { stopWatching(ws); return send(ws, { type: 'left' }); }
      if (!t) return send(ws, { type: 'left' });
      if (t.phase === 'waiting') { deleteTable(t); return send(ws, { type: 'left' }); }
      if (t.phase === 'playing') return finishGame(t, 1 - idx, t.players[idx].name + ' resigned.');
      return;
    case 'aim': {
      if (!t || t.phase !== 'playing' || t.state.cur !== idx) return;
      const now = Date.now();
      if (now - (ws.lastAim || 0) < 50 || now < t.animUntil) return;
      ws.lastAim = now;
      const a = Number(m.a), x = Number(m.x), y = Number(m.y), p = Number(m.p) || 0;
      if (!isFinite(a) || !isFinite(x) || !isFinite(y) || !isFinite(p)) return;
      const out = JSON.stringify({ type: 'aim', a, x, y, p: Math.min(1, Math.max(0, p)) });
      const opp = t.players[1 - idx].ws;
      if (opp && opp.readyState === 1) opp.send(out);
      t.watchers.forEach((w) => { if (w.readyState === 1) w.send(out); });
      return;
    }
    case 'shoot':
      if (!t || t.phase !== 'playing') return err(ws, 'Game not found.');
      if (t.state.cur !== idx) return err(ws, 'It is not your turn.');
      if (Date.now() < t.animUntil - 1000) return err(ws, 'Wait for the balls to stop.');
      if (!doShot(t, idx, m)) return err(ws, 'Bad shot.');
      return;
  }
}
function onClose(ws) {
  if (!ws.user) return;
  const uid = ws.user.id;
  if (userSock.get(uid) === ws) { userSock.delete(uid); db.query('UPDATE users SET last_seen = now() WHERE id = $1', [uid]).catch(() => {}); }
  leaveHall(ws);
  const t = tables.get(userTable.get(uid));
  if (!t) return;
  const idx = t.players.findIndex((p) => p.id === uid), p = t.players[idx];
  if (!p || p.ws !== ws) return;
  p.ws = null;
  if (t.phase === 'playing') broadcastTable(t, { type: 'presence', online: online(t) });
  p.dcTimer = setTimeout(() => {
    if (!tables.has(t.id) || p.ws) return;
    if (t.phase === 'waiting') deleteTable(t);
    else if (t.phase === 'playing') finishGame(t, 1 - idx, p.name + ' left the game.').catch((e) => console.error(e));
  }, RECONNECT_MS);
}
wss.on('connection', (ws) => {
  ws.isAlive = true; ws.hall = 0; ws.watching = 0;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (data) => {
    let m;
    try { m = JSON.parse(data.toString()); } catch (e) { return; }
    handle(ws, m).catch((e) => { console.error(e); err(ws, 'Server error. Please try again.'); });
  });
  ws.on('close', () => onClose(ws));
});
setInterval(() => {
  wss.clients.forEach((c) => {
    if (c.isAlive === false) return c.terminate();
    c.isAlive = false;
    try { c.ping(); } catch (e) { /* ignore */ }
  });
}, 30000);
process.on('SIGTERM', () => {
  for (const t of tables.values()) if (t.phase === 'playing') broadcastTable(t, { type: 'error', error: 'The server is restarting. Please start a new game in a minute.' });
  setTimeout(() => process.exit(0), 300);
});
initDb()
  .then(() => server.listen(PORT, () => console.log('8 Ball Pool server running on port ' + PORT)))
  .catch((e) => { console.error('Could not connect to the database. Check DATABASE_URL.', e.message); process.exit(1); });
