/* Motor do jogo ao vivo. O servidor é a autoridade: controla o tempo, corrige e pontua. */
const crypto = require('crypto');
const store = require('./store');
const { normText } = require('../public/js/shared.js');

const MAX_PLAYERS = Number(process.env.MAX_PLAYERS) || 500;
const RESULT_AUTO_MS = 6000;
const SCOREBOARD_AUTO_MS = 5000;

const rid = (n = 12) => crypto.randomBytes(n).toString('hex');

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function shuffledOrder(n) {
  const base = [...Array(n).keys()];
  if (n < 2) return base;
  let order;
  do order = shuffle([...base]);
  while (order.every((v, i) => v === i));
  return order;
}

class GameManager {
  constructor(io) {
    this.io = io;
    this.games = new Map();
    setInterval(() => this.sweep(), 60 * 1000).unref();
  }
  create(quiz, options) {
    let pin;
    do pin = String(crypto.randomInt(100000, 1000000));
    while (this.games.has(pin));
    const game = new Game(this, pin, quiz, options || {});
    this.games.set(pin, game);
    return game;
  }
  get(pin) {
    return this.games.get(String(pin || '').replace(/\D/g, ''));
  }
  remove(game) {
    game.clearTimer();
    this.games.delete(game.pin);
  }
  sweep() {
    const now = Date.now();
    for (const g of this.games.values()) {
      const idle = now - g.lastActivity;
      if ((g.state === 'podium' && idle > 30 * 60e3) || idle > 4 * 60 * 60e3) this.remove(g);
    }
  }
}

class Game {
  constructor(mgr, pin, quiz, opts) {
    this.mgr = mgr;
    this.io = mgr.io;
    this.pin = pin;
    this.room = 'g:' + pin;
    this.hostRoom = 'h:' + pin;
    this.hostKey = rid();
    this.opts = {
      shuffleQuestions: !!opts.shuffleQuestions,
      shuffleAnswers: !!opts.shuffleAnswers,
      showOnDevice: opts.showOnDevice !== false,
      autoAdvance: !!opts.autoAdvance
    };
    const qs = quiz.questions.map((q) => JSON.parse(JSON.stringify(q)));
    if (this.opts.shuffleQuestions) shuffle(qs);
    if (this.opts.shuffleAnswers) qs.forEach((q) => q.type === 'quiz' && shuffle(q.answers));
    this.quiz = { id: quiz.id, title: quiz.title, questions: qs };
    this.players = new Map();
    this.kicked = new Set();
    this.state = 'lobby';
    this.qIndex = -1;
    this.locked = false;
    this.current = null;
    this.history = [];
    this.timer = null;
    this.reportId = null;
    this.lastActivity = Date.now();
  }

  get question() {
    return this.quiz.questions[this.qIndex];
  }
  get total() {
    return this.quiz.questions.length;
  }
  touch() {
    this.lastActivity = Date.now();
  }
  clearTimer() {
    clearTimeout(this.timer);
    this.timer = null;
  }
  later(ms, fn) {
    this.clearTimer();
    this.timer = setTimeout(fn, ms);
  }

  /* ---------- Jogadores ---------- */

  join(socket, rawName, avatar) {
    if (this.locked) return { error: 'O apresentador trancou a entrada neste jogo.' };
    if (this.state === 'podium') return { error: 'Este jogo já terminou.' };
    const name = String(rawName || '').replace(/\s+/g, ' ').trim().slice(0, 20);
    if (!name) return { error: 'Digite um apelido.' };
    const lower = name.toLowerCase();
    for (const p of this.players.values()) if (p.name.toLowerCase() === lower) return { error: 'Esse apelido já está em uso. Escolha outro.' };
    if (this.players.size >= MAX_PLAYERS) return { error: 'O jogo está cheio.' };
    const p = { id: rid(6), secret: rid(), name, avatar, score: 0, streak: 0, correct: 0, rank: 0, prevRank: 0, lastPoints: 0, socketId: null, connected: false, answers: [] };
    this.players.set(p.id, p);
    this.attachPlayer(socket, p);
    this.touch();
    return { ok: true, playerId: p.id, secret: p.secret, name: p.name };
  }

  rejoin(socket, playerId, secret) {
    if (this.kicked.has(playerId)) return { error: 'Você foi removido deste jogo.' };
    const p = this.players.get(playerId);
    if (!p || p.secret !== secret) return { error: 'Sua sessão neste jogo expirou.' };
    this.attachPlayer(socket, p);
    return { ok: true, playerId: p.id, name: p.name };
  }

  attachPlayer(socket, p) {
    if (p.socketId && p.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(p.socketId);
      if (old) {
        old.leave(this.room);
        old.data.playerId = null;
      }
    }
    p.socketId = socket.id;
    p.connected = true;
    socket.join(this.room);
    socket.data.pin = this.pin;
    socket.data.playerId = p.id;
    this.emitPlayers();
    this.sendPlayer(p);
  }

  disconnectPlayer(playerId, socketId) {
    const p = this.players.get(playerId);
    if (!p || p.socketId !== socketId) return;
    p.connected = false;
    this.emitPlayers();
    this.checkAllAnswered();
  }

  kick(playerId) {
    const p = this.players.get(playerId);
    if (!p) return;
    this.players.delete(playerId);
    this.kicked.add(playerId);
    const s = p.socketId && this.io.sockets.sockets.get(p.socketId);
    if (s) {
      s.emit('p:kicked');
      s.leave(this.room);
      s.data.playerId = null;
    }
    this.emitPlayers();
    this.checkAllAnswered();
  }

  setAvatar(playerId, avatar) {
    const p = this.players.get(playerId);
    if (!p) return { error: 'Jogador não encontrado.' };
    p.avatar = avatar;
    this.emitPlayers();
    this.sendPlayer(p);
    return { ok: true };
  }

  setLocked(v) {
    this.locked = !!v;
    this.emitPlayers();
  }

  playerList() {
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, score: p.score, connected: p.connected }));
  }

  emitPlayers() {
    this.io.to(this.hostRoom).emit('h:players', { players: this.playerList(), locked: this.locked });
  }

  /* ---------- Fluxo ---------- */

  next() {
    this.touch();
    switch (this.state) {
      case 'lobby':
        if (!this.players.size) return;
        return this.startQuestion(0);
      case 'intro':
        return this.openQuestion();
      case 'question':
        return this.close();
      case 'result':
        if (this.qIndex >= this.total - 1) return this.finish();
        this.state = 'scoreboard';
        this.broadcast();
        if (this.opts.autoAdvance) this.later(SCOREBOARD_AUTO_MS, () => this.next());
        return;
      case 'scoreboard':
        return this.startQuestion(this.qIndex + 1);
    }
  }

  startQuestion(i) {
    if (i >= this.total) return this.finish();
    this.qIndex = i;
    const q = this.question;
    this.state = 'intro';
    this.current = {
      answers: new Map(),
      puzzleOrder: q.type === 'puzzle' ? shuffledOrder(q.items.length) : null,
      introEndsAt: 0,
      startedAt: 0,
      endsAt: 0
    };
    const ms = 3500 + Math.min(q.text.length * 35, 3500);
    this.current.introEndsAt = Date.now() + ms;
    this.broadcast();
    this.later(ms, () => this.openQuestion());
  }

  openQuestion() {
    if (this.state !== 'intro') return;
    const q = this.question;
    const now = Date.now();
    this.state = 'question';
    this.current.startedAt = now;
    this.current.endsAt = now + q.time * 1000;
    this.broadcast();
    this.later(q.time * 1000 + 400, () => this.close());
  }

  answer(playerId, data) {
    if (this.state !== 'question') return { error: 'Tempo esgotado.' };
    const p = this.players.get(playerId);
    if (!p) return { error: 'Jogador não encontrado.' };
    const cur = this.current;
    if (cur.answers.has(p.id)) return { error: 'Você já respondeu.' };
    const now = Date.now();
    if (now > cur.endsAt + 600) return { error: 'Tempo esgotado.' };
    const ev = this.evaluate(this.question, data);
    if (!ev) return { error: 'Resposta inválida.' };
    cur.answers.set(p.id, { ...ev, elapsed: Math.max(0, now - cur.startedAt) });
    this.touch();
    this.sendPlayer(p);
    this.io.to(this.hostRoom).emit('h:answers', { count: cur.answers.size });
    this.checkAllAnswered();
    return { ok: true };
  }

  checkAllAnswered() {
    if (this.state !== 'question') return;
    const active = [...this.players.values()].filter((p) => p.connected);
    if (active.length && active.every((p) => this.current.answers.has(p.id))) this.later(500, () => this.close());
  }

  evaluate(q, data) {
    switch (q.type) {
      case 'quiz':
      case 'truefalse':
      case 'poll': {
        const i = Number(data);
        if (!Number.isInteger(i) || i < 0 || i >= q.answers.length) return null;
        return { value: i, label: q.answers[i].text, correct: q.type === 'poll' ? null : !!q.answers[i].correct };
      }
      case 'type': {
        const s = String(data == null ? '' : data).trim().slice(0, 40);
        if (!s) return null;
        const n = normText(s);
        return { value: s, label: s, correct: q.accepted.some((a) => a.trim() && normText(a) === n) };
      }
      case 'slider': {
        const v = Number(data);
        const s = q.slider;
        if (!Number.isFinite(v) || v < s.min || v > s.max) return null;
        return { value: v, label: String(v), correct: Math.abs(v - s.correct) <= s.tolerance + 1e-9 };
      }
      case 'puzzle': {
        if (!Array.isArray(data) || data.length !== q.items.length) return null;
        const arr = data.map(Number);
        if (new Set(arr).size !== arr.length || arr.some((x) => !Number.isInteger(x) || x < 0 || x >= arr.length)) return null;
        return { value: arr, label: arr.map((i) => q.items[i]).join(' → '), correct: arr.every((x, i) => x === i) };
      }
    }
    return null;
  }

  close() {
    if (this.state !== 'question') return;
    this.clearTimer();
    const q = this.question;
    const cur = this.current;
    const T = q.time * 1000;
    const mult = q.points === 'double' ? 2 : q.points === 'none' ? 0 : 1;

    for (const p of this.players.values()) {
      const a = cur.answers.get(p.id);
      let pts = 0;
      if (a && a.correct === true) {
        p.streak++;
        p.correct++;
        if (mult) {
          const ratio = Math.min(a.elapsed / T, 1);
          pts = Math.round(1000 * (1 - ratio / 2)) * mult + Math.min((p.streak - 1) * 100, 500);
        }
      } else if (q.type !== 'poll') {
        p.streak = 0;
      }
      if (a) a.points = pts;
      p.score += pts;
      p.lastPoints = pts;
      p.answers[this.qIndex] = a ? { label: a.label, correct: a.correct, points: pts, time: a.elapsed } : null;
    }
    this.rank();
    this.history[this.qIndex] = this.stats(q, cur);
    this.state = 'result';
    this.broadcast();
    if (this.opts.autoAdvance) this.later(RESULT_AUTO_MS, () => this.next());
  }

  rank() {
    const sorted = this.sortedPlayers();
    sorted.forEach((p, i) => {
      p.prevRank = p.rank || i + 1;
      p.rank = i + 1;
    });
  }

  sortedPlayers() {
    return [...this.players.values()].sort((a, b) => b.score - a.score || b.correct - a.correct || a.name.localeCompare(b.name));
  }

  stats(q, cur) {
    const answers = [...cur.answers.values()];
    const out = {
      answered: answers.length,
      players: this.players.size,
      correctCount: answers.filter((a) => a.correct === true).length
    };
    if (q.type === 'quiz' || q.type === 'truefalse' || q.type === 'poll') {
      out.counts = q.answers.map((_, i) => answers.filter((a) => a.value === i).length);
    } else if (q.type === 'type') {
      const groups = new Map();
      for (const a of answers) {
        const k = normText(a.value);
        const g = groups.get(k) || { text: a.value, count: 0, correct: a.correct };
        g.count++;
        groups.set(k, g);
      }
      out.top = [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 8);
    } else if (q.type === 'slider') {
      const vals = answers.map((a) => a.value);
      out.average = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
      const { min, max } = q.slider;
      const bins = 10;
      out.bins = Array(bins).fill(0);
      for (const v of vals) out.bins[Math.min(bins - 1, Math.floor(((v - min) / (max - min)) * bins))]++;
    }
    return out;
  }

  finish() {
    this.clearTimer();
    this.rank();
    this.state = 'podium';
    if (this.qIndex >= 0 && !this.reportId) this.saveReport();
    this.broadcast();
  }

  saveReport() {
    const played = this.history.length;
    const players = this.sortedPlayers().map((p) => ({
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      rank: p.rank,
      correct: p.correct,
      answers: this.quiz.questions.slice(0, played).map((_, i) => p.answers[i] || null)
    }));
    const questions = this.quiz.questions.slice(0, played).map((q, i) => ({
      text: q.text,
      type: q.type,
      answers: q.answers ? q.answers.map((a) => ({ text: a.text, correct: a.correct })) : undefined,
      accepted: q.accepted,
      slider: q.slider,
      items: q.items,
      stats: this.history[i] || null
    }));
    try {
      this.reportId = store.addReport({
        quizId: this.quiz.id,
        quizTitle: this.quiz.title,
        pin: this.pin,
        playedAt: new Date().toISOString(),
        players,
        questions
      });
    } catch (e) {
      console.error('Falha ao salvar relatório:', e.message);
    }
  }

  /* ---------- Envio de estado ---------- */

  broadcast() {
    this.io.to(this.hostRoom).emit('h:state', this.hostState());
    for (const p of this.players.values()) this.sendPlayer(p);
  }

  sendHost(socket) {
    socket.emit('h:state', this.hostState());
    socket.emit('h:players', { players: this.playerList(), locked: this.locked });
  }

  hostState() {
    const s = {
      pin: this.pin,
      title: this.quiz.title,
      state: this.state,
      opts: this.opts,
      locked: this.locked,
      index: this.qIndex,
      total: this.total
    };
    const now = Date.now();
    if (['intro', 'question', 'result'].includes(this.state)) {
      s.question = this.question;
      s.puzzleOrder = this.current.puzzleOrder;
      s.answeredCount = this.current.answers.size;
    }
    if (this.state === 'intro') s.remaining = Math.max(0, this.current.introEndsAt - now);
    if (this.state === 'question') s.remaining = Math.max(0, this.current.endsAt - now);
    if (this.state === 'result') s.result = this.history[this.qIndex];
    if (this.state === 'scoreboard') {
      // top 5 de agora e de antes desta pergunta: o telão anima quem sobe, desce, entra e sai
      s.scoreboard = this.sortedPlayers()
        .filter((p) => p.rank <= 5 || p.prevRank <= 5)
        .slice(0, 10)
        .map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, score: p.score, lastPoints: p.lastPoints, rank: p.rank, prevRank: p.prevRank, streak: p.streak }));
    }
    if (this.state === 'podium') {
      s.podium = this.sortedPlayers().slice(0, 10).map((p) => ({ name: p.name, avatar: p.avatar, score: p.score, rank: p.rank, correct: p.correct }));
      s.reportId = this.reportId;
      s.playerCount = this.players.size;
    }
    return s;
  }

  sendPlayer(p) {
    if (!p.connected || !p.socketId) return;
    this.io.to(p.socketId).emit('p:state', this.playerState(p));
  }

  playerState(p) {
    const s = {
      pin: this.pin,
      title: this.quiz.title,
      state: this.state,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      index: this.qIndex,
      total: this.total
    };
    const now = Date.now();
    const show = this.opts.showOnDevice;
    if (this.state === 'intro' || this.state === 'question') {
      const q = this.question;
      const view = { type: q.type, time: q.time, points: q.points, text: show ? q.text : '' };
      if (q.answers) view.answers = q.answers.map((a) => (show || q.type === 'truefalse' ? a.text : ''));
      if (q.type === 'slider') view.slider = { min: q.slider.min, max: q.slider.max, step: q.slider.step, unit: q.slider.unit };
      if (q.type === 'puzzle') view.items = this.current.puzzleOrder.map((i) => ({ id: i, text: q.items[i] }));
      s.question = view;
    }
    if (this.state === 'intro') s.remaining = Math.max(0, this.current.introEndsAt - now);
    if (this.state === 'question') {
      s.remaining = Math.max(0, this.current.endsAt - now);
      const a = this.current.answers.get(p.id);
      s.answered = !!a;
    }
    if (this.state === 'result' || this.state === 'scoreboard') {
      const a = this.current.answers.get(p.id);
      const sorted = this.sortedPlayers();
      const above = p.rank > 1 ? sorted[p.rank - 2] : null;
      s.feedback = {
        type: this.question.type,
        answered: !!a,
        correct: a ? a.correct : false,
        points: p.lastPoints,
        streak: p.streak,
        rank: p.rank,
        players: this.players.size,
        above: above ? { name: above.name, gap: above.score - p.score } : null
      };
    }
    if (this.state === 'podium') {
      s.final = { rank: p.rank, players: this.players.size, correct: p.correct, played: this.history.length };
    }
    return s;
  }
}

module.exports = { GameManager };
