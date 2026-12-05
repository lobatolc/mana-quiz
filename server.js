/* Maná Quiz — servidor HTTP + tempo real (Socket.IO). */
const path = require('path');
const os = require('os');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const store = require('./lib/store');
const auth = require('./lib/auth');
const { GameManager } = require('./lib/game');
const avatar = require('./lib/avatar');
const { quizProblems } = require('./public/js/shared.js');

const PORT = Number(process.env.PORT) || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e6, pingTimeout: 30000 });
const games = new GameManager(io);

app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/vendor/sortable.js', (req, res) => res.sendFile(require.resolve('sortablejs/Sortable.min.js')));

/* ---------- API ---------- */

const bearer = (req) => String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
const requireAdmin = (req, res, next) => (auth.check(bearer(req)) ? next() : res.status(401).json({ error: 'Faça login novamente.' }));

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal) out.push(n.address);
  return out;
}

app.get('/api/config', (req, res) => res.json({ authRequired: auth.required(), lan: lanAddresses(), port: PORT }));

app.post('/api/login', (req, res) => {
  const token = auth.login(req.body && req.body.password);
  if (!token) return res.status(401).json({ error: 'Senha incorreta.' });
  res.json({ token });
});

app.get('/api/quizzes', requireAdmin, (req, res) => res.json(store.listQuizzes()));
app.get('/api/quizzes/:id', requireAdmin, (req, res) => {
  const q = store.getQuiz(req.params.id);
  q ? res.json(q) : res.status(404).json({ error: 'Quiz não encontrado.' });
});
app.post('/api/quizzes', requireAdmin, (req, res) => res.json(store.createQuiz(req.body)));
app.put('/api/quizzes/:id', requireAdmin, (req, res) => {
  const q = store.updateQuiz(req.params.id, req.body);
  q ? res.json(q) : res.status(404).json({ error: 'Quiz não encontrado.' });
});
app.delete('/api/quizzes/:id', requireAdmin, (req, res) => res.json({ ok: store.deleteQuiz(req.params.id) }));

app.get('/api/reports', requireAdmin, (req, res) => res.json(store.listReports()));
app.get('/api/reports/:id', requireAdmin, (req, res) => {
  const r = store.getReport(req.params.id);
  r ? res.json(r) : res.status(404).json({ error: 'Relatório não encontrado.' });
});
app.delete('/api/reports/:id', requireAdmin, (req, res) => res.json({ ok: store.deleteReport(req.params.id) }));

/* Personagens: lista de partes editáveis e o desenho (SVG) de um personagem. */
app.get('/api/avatar/parts', (req, res) => {
  res.set('Cache-Control', 'public, max-age=3600').json(avatar.partsInfo());
});
app.get('/api/avatar.svg', (req, res) => {
  const a = avatar.sanitize(req.query);
  res.type('image/svg+xml').set('Cache-Control', 'public, max-age=31536000, immutable').send(avatar.svg(a));
});

app.get('/api/qr', async (req, res) => {
  try {
    const svg = await QRCode.toString(String(req.query.t || '').slice(0, 300), { type: 'svg', margin: 1, color: { dark: '#1b2440', light: '#ffffff' } });
    res.type('image/svg+xml').set('Cache-Control', 'public, max-age=3600').send(svg);
  } catch {
    res.status(400).end();
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.type === 'entity.too.large' ? 'O quiz ficou grande demais (imagens?).' : 'Erro no servidor.' });
});

/* ---------- Tempo real ---------- */

const reply = (cb, data) => typeof cb === 'function' && cb(data);

io.on('connection', (socket) => {
  const hostGame = () => {
    const g = games.get(socket.data.hostPin);
    return g && socket.rooms.has(g.hostRoom) ? g : null;
  };
  const playerGame = () => {
    const g = games.get(socket.data.pin);
    return g && socket.data.playerId && g.players.has(socket.data.playerId) ? g : null;
  };

  /* Apresentador */
  socket.on('host:create', (data, cb) => {
    data = data || {};
    if (!auth.check(data.token)) return reply(cb, { error: 'Faça login no painel novamente.', auth: true });
    const quiz = store.getQuiz(data.quizId);
    if (!quiz) return reply(cb, { error: 'Quiz não encontrado.' });
    const problems = quizProblems(quiz);
    if (problems.length) return reply(cb, { error: 'Este quiz tem perguntas incompletas. Corrija no editor antes de jogar.' });
    const g = games.create(quiz, data.options);
    socket.join(g.hostRoom);
    socket.data.hostPin = g.pin;
    reply(cb, { ok: true, pin: g.pin, hostKey: g.hostKey });
    g.sendHost(socket);
  });

  socket.on('host:rejoin', (data, cb) => {
    data = data || {};
    const g = games.get(data.pin);
    if (!g || g.hostKey !== data.hostKey) return reply(cb, { error: 'Jogo não encontrado.' });
    socket.join(g.hostRoom);
    socket.data.hostPin = g.pin;
    reply(cb, { ok: true, pin: g.pin });
    g.sendHost(socket);
  });

  socket.on('host:next', () => hostGame()?.next());
  socket.on('host:kick', (id) => hostGame()?.kick(String(id)));
  socket.on('host:lock', (v) => hostGame()?.setLocked(v));
  socket.on('host:finish', () => {
    const g = hostGame();
    if (g && g.state !== 'lobby') g.finish();
  });
  socket.on('host:close', () => {
    const g = hostGame();
    if (!g) return;
    io.to(g.room).emit('p:closed');
    games.remove(g);
  });

  /* Jogadores */
  socket.on('player:check', (pin, cb) => {
    const g = games.get(pin);
    if (!g) return reply(cb, { error: 'Não encontramos um jogo com esse PIN.' });
    if (g.state === 'podium') return reply(cb, { error: 'Este jogo já terminou.' });
    if (g.locked) return reply(cb, { error: 'O apresentador trancou a entrada neste jogo.' });
    reply(cb, { ok: true, pin: g.pin, title: g.quiz.title });
  });

  socket.on('player:join', (data, cb) => {
    data = data || {};
    const g = games.get(data.pin);
    if (!g) return reply(cb, { error: 'Não encontramos um jogo com esse PIN.' });
    reply(cb, g.join(socket, data.name, avatar.sanitize(data.avatar)));
  });

  socket.on('player:rejoin', (data, cb) => {
    data = data || {};
    const g = games.get(data.pin);
    if (!g) return reply(cb, { error: 'Este jogo não existe mais.' });
    reply(cb, g.rejoin(socket, String(data.playerId || ''), String(data.secret || '')));
  });

  socket.on('player:answer', (data, cb) => {
    const g = playerGame();
    if (!g) return reply(cb, { error: 'Você não está em um jogo.' });
    reply(cb, g.answer(socket.data.playerId, data));
  });

  socket.on('player:avatar', (data, cb) => {
    const g = playerGame();
    if (!g) return reply(cb, { error: 'Você não está em um jogo.' });
    reply(cb, g.setAvatar(socket.data.playerId, avatar.sanitize(data)));
  });

  socket.on('player:leave', () => {
    const g = playerGame();
    if (g) g.kick(socket.data.playerId);
  });

  socket.on('disconnect', () => {
    const g = games.get(socket.data.pin);
    if (g && socket.data.playerId) g.disconnectPlayer(socket.data.playerId, socket.id);
  });
});

avatar.ready
  .then(() => store.init())
  .then((where) => server.listen(PORT, () => started(where)))
  .catch((e) => {
    console.error('\n  Não foi possível carregar os dados:', e.message);
    if (process.env.MONGODB_URI) console.error('  Confira a variável MONGODB_URI e se o IP do servidor está liberado no MongoDB Atlas.');
    process.exit(1);
  });

function started(where) {
  console.log('\n  Maná Quiz rodando! (dados: ' + where + ')\n');
  console.log(`  Neste computador:   http://localhost:${PORT}`);
  for (const ip of lanAddresses()) console.log(`  Na rede (celulares): http://${ip}:${PORT}`);
  console.log(`  Painel:             http://localhost:${PORT}/admin`);
  if (!auth.required()) console.log('\n  Aviso: o painel está SEM senha. Defina ADMIN_PASSWORD para proteger.');
  console.log('');
}
