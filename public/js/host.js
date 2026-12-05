/* Telão do apresentador. */
(function () {
  'use strict';
  var $ = U.$, esc = U.esc, fmt = U.fmt, LETTERS = U.LETTERS, Sound = U.Sound;
  var screen = $('#screen'), nextBtn = $('#next');

  var params = new URLSearchParams(location.search);
  var socket = io();
  var S = null; // estado atual vindo do servidor
  var players = [];
  var shownKey = '';
  var stopCountdown = null;
  var joinBase = location.origin;
  var created = false;

  /* Endereço que os celulares devem usar (troca "localhost" pelo IP da rede). */
  fetch('/api/config').then(function (r) { return r.json(); }).then(function (c) {
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && c.lan && c.lan.length) {
      joinBase = location.protocol + '//' + c.lan[0] + (location.port ? ':' + location.port : '');
    }
    if (S && S.state === 'lobby') renderLobby();
  }).catch(function () {});

  /* ---------- Conexão ---------- */
  socket.on('connect', function () {
    var pin = params.get('pin');
    var key = pin && sessionStorage.getItem('mq-host-' + pin);
    if (pin && key) {
      socket.emit('host:rejoin', { pin: pin, hostKey: key }, function (res) {
        if (res.error) fatal(res.error);
      });
    } else if (params.get('quiz') && !created) {
      created = true;
      socket.emit('host:create', {
        token: localStorage.getItem('mq-token') || '',
        quizId: params.get('quiz'),
        options: {
          showOnDevice: params.get('sd') !== '0',
          shuffleQuestions: params.get('sq') === '1',
          shuffleAnswers: params.get('sa') === '1',
          autoAdvance: params.get('aa') === '1'
        }
      }, function (res) {
        if (res.error) return fatal(res.error);
        sessionStorage.setItem('mq-host-' + res.pin, res.hostKey);
        params = new URLSearchParams('pin=' + res.pin);
        history.replaceState(null, '', '/host?pin=' + res.pin);
      });
    } else {
      fatal('Abra um jogo pelo painel.');
    }
  });

  socket.on('disconnect', function () { U.toast('Conexão perdida. Reconectando…', true); });

  function fatal(msg) {
    nextBtn.hidden = true;
    $('#finish').hidden = true;
    screen.innerHTML = '<div class="center"><p class="msg-big">' + esc(msg) + '</p><a class="btn gold" href="/admin">Ir para o painel</a></div>';
  }

  socket.on('h:players', function (d) {
    var before = players.length;
    players = d.players;
    if (S) S.locked = d.locked;
    if (S && S.state === 'lobby') {
      renderPlayers();
      if (players.length > before) Sound.pop();
      updateNext();
    }
  });

  socket.on('h:answers', function (d) {
    var el = $('#answered');
    if (el) el.textContent = d.count;
    Sound.tone(700 + Math.random() * 300, 0.05, 'sine', 0.04);
  });

  socket.on('h:state', function (s) {
    var key = s.state + ':' + s.index;
    S = s;
    $('#title').textContent = s.title;
    document.title = s.title + ' · PIN ' + s.pin;
    var prog = $('#progress');
    prog.hidden = s.index < 0 || s.state === 'podium';
    prog.textContent = 'Pergunta ' + (s.index + 1) + ' de ' + s.total;
    $('#finish').hidden = s.state === 'lobby' || s.state === 'podium';
    updateNext();
    if (key === shownKey) return; // reconexão: já está na tela
    shownKey = key;
    if (stopCountdown) { stopCountdown(); stopCountdown = null; }
    clearFx();
    ({ lobby: renderLobby, intro: renderIntro, question: renderQuestion, result: renderResult, scoreboard: renderScoreboard, podium: renderPodium })[s.state]();
  });

  /* ---------- Controles ---------- */
  function updateNext() {
    if (!S) return;
    var labels = {
      lobby: 'Começar ▶',
      intro: 'Pular ⏭',
      question: 'Encerrar tempo ⏭',
      result: S.index >= S.total - 1 ? 'Ver pódio 🏆' : 'Placar ▶',
      scoreboard: 'Próxima pergunta ▶'
    };
    nextBtn.hidden = !labels[S.state];
    nextBtn.textContent = labels[S.state] || '';
    nextBtn.disabled = S.state === 'lobby' && !players.length;
  }

  function next() {
    if (nextBtn.hidden || nextBtn.disabled) return;
    Sound.ensure();
    socket.emit('host:next');
  }
  nextBtn.addEventListener('click', next);
  document.addEventListener('keydown', function (e) {
    if ((e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') && !/INPUT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) {
      e.preventDefault();
      next();
    }
  });
  $('#finish').addEventListener('click', function () {
    if (confirm('Encerrar o jogo agora e ir para o pódio?')) socket.emit('host:finish');
  });
  function muteIcon() { $('#mute').textContent = Sound.muted ? '🔇' : '🔊'; }
  muteIcon();
  $('#mute').addEventListener('click', function () {
    Sound.toggle();
    muteIcon();
    if (!Sound.muted && S && S.state === 'lobby') Sound.loop('lobby');
  });
  $('#fs').addEventListener('click', function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(function () {});
  });
  // navegadores só liberam áudio depois de um clique
  document.addEventListener('pointerdown', function first() {
    document.removeEventListener('pointerdown', first);
    Sound.ensure();
    if (S && S.state === 'lobby' && !Sound.loopTimer) Sound.loop('lobby');
  });

  /* ---------- Lobby ---------- */
  function renderLobby() {
    var url = joinBase + '/?pin=' + S.pin;
    var host = joinBase.replace(/^https?:\/\//, '');
    screen.innerHTML =
      '<div class="lobby-head"><div class="join-box"><div class="how">Entre em <b>' + esc(host) + '</b><br>ou aponte a câmera para o QR</div>' +
      '<div><div class="pin-label">PIN do jogo</div><div class="pin">' + esc(S.pin.slice(0, 3) + ' ' + S.pin.slice(3)) + '</div></div></div>' +
      '<div class="qr"><img src="/api/qr?t=' + encodeURIComponent(url) + '" alt="QR code para entrar"></div></div>' +
      '<div class="lobby-bar"><div class="count">👥 <b id="pcount">0</b> <span>jogadores</span></div><span class="spacer" style="flex:1"></span>' +
      '<button class="btn light sm" id="lock"></button></div>' +
      '<div class="players" id="players"></div>';
    $('#lock').addEventListener('click', function () { socket.emit('host:lock', !S.locked); });
    renderPlayers();
    Sound.loop('lobby');
  }

  function renderPlayers() {
    var box = $('#players');
    if (!box) return;
    $('#pcount').textContent = players.length;
    $('#lock').textContent = S.locked ? '🔒 Entrada trancada' : '🔓 Trancar entrada';
    if (!players.length) {
      box.innerHTML = '<div class="waiting">Aguardando jogadores…<br><small>Clique em um nome para remover o jogador.</small></div>';
      return;
    }
    box.innerHTML = players.slice().reverse().map(function (p) {
      return '<button class="player-chip' + (p.connected ? '' : ' off') + '" data-id="' + p.id + '" data-name="' + esc(p.name) + '" title="Remover">' + Avatar.img(p.avatar, 'av-md') + '<span>' + esc(p.name) + '</span></button>';
    }).join('');
  }

  screen.addEventListener('click', function (e) {
    var chip = e.target.closest('.player-chip');
    if (chip && confirm('Remover “' + chip.dataset.name + '” do jogo?')) socket.emit('host:kick', chip.dataset.id);
  });

  /* ---------- Pergunta ---------- */
  function typeHint(q) {
    return { type: '⌨ Digite a resposta no celular', slider: '⇔ Escolha o número no celular', puzzle: '⇅ Coloque na ordem no celular', poll: '▥ Enquete: sem resposta certa' }[q.type] || '';
  }

  function renderIntro() {
    Sound.stopLoop();
    var q = S.question;
    var pts = q.points === 'double' ? '<p class="pill" style="background:var(--gold);color:var(--ink)">⭐ Pontos em dobro!</p>' : '';
    screen.innerHTML = '<div class="center"><p class="pill">' + esc(MQ.TYPES[q.type].label) + '</p>' + pts +
      '<div class="big-q">' + esc(q.text) + '</div><div class="intro-bar"><i id="ibar"></i></div></div>';
    var total = S.remaining;
    Sound.reveal();
    stopCountdown = U.countdown(S.remaining, function (left) {
      var bar = $('#ibar');
      if (bar) bar.style.width = (100 - (left / total) * 100) + '%';
    });
  }

  function answerTiles(q, dimFn) {
    return '<div class="answers">' + q.answers.map(function (a, i) {
      var dim = dimFn && dimFn(a, i);
      var mark = dimFn && q.type !== 'poll' ? (a.correct ? '✓' : '✕') : '';
      return '<div class="answer c' + i + (dim ? ' dim' : '') + '"><span class="letter">' + LETTERS[i] + '</span><span class="txt">' + esc(a.text) + '</span><span class="mark">' + mark + '</span></div>';
    }).join('') + '</div>';
  }

  function media(q, fallback) {
    if (q.image) return '<img src="' + esc(q.image) + '" alt="">';
    return fallback || '';
  }

  function renderQuestion() {
    var q = S.question;
    var bottom = '';
    if (q.answers) bottom = answerTiles(q);
    else if (q.type === 'puzzle') {
      bottom = '<div class="answers">' + S.puzzleOrder.map(function (idx, i) {
        return '<div class="answer c' + i + '"><span class="letter">' + LETTERS[i] + '</span><span class="txt">' + esc(q.items[idx]) + '</span></div>';
      }).join('') + '</div>';
    }
    var center = media(q, '<div class="type-badge">' + typeHint(q) +
      (q.type === 'slider' ? '<br><b>' + fmt(q.slider.min) + ' a ' + fmt(q.slider.max) + ' ' + esc(q.slider.unit) + '</b>' : '') + '</div>');
    screen.innerHTML = '<div class="q-title">' + esc(q.text) + '</div>' +
      '<div class="q-body"><div class="timer" id="timer"><span id="tnum">' + q.time + '</span></div><div class="q-media">' + center + '</div>' +
      '<div class="answered-box"><b id="answered">' + (S.answeredCount || 0) + '</b>respostas</div></div>' + bottom;
    var total = q.time * 1000, lastSec = -1;
    Sound.loop('question');
    stopCountdown = U.countdown(S.remaining, function (left) {
      var sec = Math.ceil(left / 1000);
      var t = $('#timer');
      if (!t) return;
      t.style.setProperty('--p', left / total);
      t.classList.toggle('low', sec <= 5);
      if (sec !== lastSec) {
        lastSec = sec;
        $('#tnum').textContent = sec;
        if (sec <= 5 && sec > 0) Sound.tick(true);
      }
    });
  }

  /* ---------- Resultado ---------- */
  function renderResult() {
    Sound.stopLoop();
    Sound.reveal();
    var q = S.question, r = S.result || {};
    var body = '';
    if (q.answers) {
      var max = Math.max(1, Math.max.apply(null, r.counts || [0]));
      body = '<div class="q-body" style="grid-template-columns:1fr"><div class="chart">' + q.answers.map(function (a, i) {
        var n = (r.counts || [])[i] || 0;
        var dim = q.type !== 'poll' && !a.correct;
        return '<div class="bar c' + i + (dim ? ' dim' : '') + '"><span class="v">' + n + '</span><div class="col" style="height:0" data-h="' + (n / max) * 100 + '"></div>' +
          '<div class="foot"><span class="letter" style="font-size:14px">' + LETTERS[i] + '</span>' + (q.type !== 'poll' && a.correct ? '✓' : '') + '</div></div>';
      }).join('') + '</div></div>' + answerTiles(q, function (a) { return q.type !== 'poll' && !a.correct; });
    } else if (q.type === 'type') {
      var acc = q.accepted.filter(function (a) { return a.trim(); });
      body = '<div class="center"><p class="msg-big">Resposta: ' + esc(acc.join(' / ')) + '</p><div class="result-list">' +
        ((r.top || []).length ? r.top.map(function (t) {
          return '<div class="result-row' + (t.correct ? ' good' : '') + '">' + (t.correct ? '✓' : '✕') + ' ' + esc(t.text) + '<span class="n">' + t.count + '</span></div>';
        }).join('') : '<p>Ninguém respondeu.</p>') + '</div></div>';
    } else if (q.type === 'slider') {
      var s = q.slider;
      var bmax = Math.max(1, Math.max.apply(null, r.bins || [0]));
      body = '<div class="center"><div class="big-number">' + fmt(s.correct) + ' <small style="font-size:32px">' + esc(s.unit) + '</small></div>' +
        (s.tolerance ? '<p>Valia de ' + fmt(s.correct - s.tolerance) + ' a ' + fmt(s.correct + s.tolerance) + '</p>' : '') +
        '<div class="chart" style="height:160px;min-height:0;gap:6px">' + (r.bins || []).map(function (n) {
          return '<div class="bar c4" style="width:40px"><span class="v" style="font-size:16px">' + (n || '') + '</span><div class="col" style="height:0" data-h="' + (n / bmax) * 100 + '"></div></div>';
        }).join('') + '</div><p>' + fmt(s.min) + ' ←→ ' + fmt(s.max) + (r.average != null ? ' · média das respostas: <b>' + fmt(Math.round(r.average * 10) / 10) + '</b>' : '') + '</p></div>';
    } else if (q.type === 'puzzle') {
      body = '<div class="center"><ol class="order-list">' + q.items.map(function (t, i) { return '<li><b>' + (i + 1) + '</b>' + esc(t) + '</li>'; }).join('') + '</ol></div>';
    }
    var summary = q.type === 'poll'
      ? r.answered + ' de ' + r.players + ' responderam'
      : '✓ ' + r.correctCount + ' acertaram · ' + r.answered + ' de ' + r.players + ' responderam';
    screen.innerHTML = '<div class="q-title">' + esc(q.text) + '</div><p style="text-align:center;font-weight:700;margin:10px 0 0">' + summary + '</p>' + body;
    requestAnimationFrame(function () {
      setTimeout(function () {
        Array.prototype.forEach.call(screen.querySelectorAll('.col[data-h]'), function (c) { c.style.height = c.dataset.h + '%'; });
      }, 50);
    });
  }

  /* ---------- Animações: temporizadores cancelados quando a tela muda ---------- */
  var fxTimers = [];
  function fx(ms, fn) { fxTimers.push(setTimeout(fn, ms)); }
  function clearFx() {
    fxTimers.forEach(clearTimeout);
    fxTimers = [];
  }

  /* Conta um número de "from" até "to" dentro do elemento. */
  function countUp(el, from, to, ms) {
    var start = performance.now();
    (function tick(now) {
      var t = Math.min(1, (now - start) / ms);
      var ease = 1 - Math.pow(1 - t, 3);
      el.textContent = fmt(Math.round(from + (to - from) * ease));
      if (t < 1 && el.isConnected) requestAnimationFrame(tick);
    })(start);
  }

  /* ---------- Placar: começa na ordem anterior e cada um desliza para a nova posição ---------- */
  var ROW = 76; // altura da linha + espaço, em px

  function renderScoreboard() {
    var list = S.scoreboard || [];
    if (!list.length) {
      screen.innerHTML = '<div class="stage-title">Placar</div><p class="waiting">Sem jogadores.</p>';
      return;
    }
    screen.innerHTML = '<div class="stage-title">Placar</div><div class="board anim" id="board" style="height:' + 5 * ROW + 'px"></div>';
    var board = $('#board');
    var before = list.slice().sort(function (a, b) { return a.prevRank - b.prevRank || a.rank - b.rank; });
    var els = {};
    before.forEach(function (p, i) {
      var el = document.createElement('div');
      el.className = 'board-row abs' + (i === 0 ? ' first' : '');
      el.innerHTML = '<span class="pos">' + (i + 1) + '</span>' + Avatar.img(p.avatar, 'av-md') +
        '<span class="nm">' + esc(p.name) + '</span>' +
        (p.streak >= 3 ? '<span class="streak">🔥 ' + p.streak + '</span>' : '') +
        '<span class="move"></span>' +
        (p.lastPoints > 0 ? '<span class="gain">+' + fmt(p.lastPoints) + '</span>' : '') +
        '<span class="sc">' + fmt(p.score - p.lastPoints) + '</span>';
      place(el, i < 5 ? i : 5, i < 5);
      board.appendChild(el);
      els[p.id] = el;
    });
    Sound.tone(523, 0.2, 'triangle', 0.1);

    // 1) mostra quanto cada um ganhou e soma os pontos
    fx(900, function () {
      before.forEach(function (p) {
        var el = els[p.id];
        el.classList.add('gained');
        if (p.lastPoints > 0) countUp(el.querySelector('.sc'), p.score - p.lastPoints, p.score, 900);
      });
      if (before.some(function (p) { return p.lastPoints > 0; })) Sound.tone(880, 0.15, 'triangle', 0.08);
    });

    // 2) troca de posições
    fx(2100, function () {
      var moved = false;
      list.forEach(function (p) {
        var el = els[p.id];
        var up = p.prevRank - p.rank;
        el.querySelector('.pos').textContent = p.rank;
        el.classList.toggle('first', p.rank === 1);
        place(el, p.rank <= 5 ? p.rank - 1 : 5, p.rank <= 5);
        if (up !== 0) moved = true;
        if (up > 0 && p.rank <= 5) {
          el.querySelector('.move').textContent = '▲ ' + up;
          el.classList.add('rose');
        }
      });
      if (moved) {
        Sound.tone(392, 0.12, 'sine', 0.08);
        Sound.tone(587, 0.18, 'sine', 0.08, 0.12);
      }
    });
  }

  function place(el, index, visible) {
    el.style.transform = 'translateY(' + index * ROW + 'px)' + (visible ? '' : ' scale(0.9)');
    el.style.opacity = visible ? 1 : 0;
  }

  /* ---------- Pódio ---------- */
  function renderPodium() {
    Sound.stopLoop();
    var p = S.podium || [];
    var T = MQ.PODIUM_TIMES;
    var step = function (pl, n) {
      if (!pl) return '<div class="pstep p' + n + ' empty"></div>';
      return '<div class="pstep p' + n + '" id="step' + n + '">' +
        '<div class="who-wrap">' + (n === 1 ? '<div class="rays"></div><div class="crown">👑</div>' : '') +
        Avatar.img(pl.avatar, 'av-podium') + '</div>' +
        '<div class="block"><div class="medal">' + n + '</div><div class="who">' + esc(pl.name) + '</div>' +
        '<div class="pts"><b data-score="' + pl.score + '">0</b> pts</div><div class="acc">' + pl.correct + ' acerto' + (pl.correct === 1 ? '' : 's') + '</div></div></div>';
    };
    var rest = p.slice(3).map(function (pl) {
      return '<div class="finalist"><span class="fpos">' + pl.rank + '</span>' + Avatar.img(pl.avatar, 'av-md') + '<span class="nm">' + esc(pl.name) + '</span><span class="fsc">' + fmt(pl.score) + '</span></div>';
    }).join('');
    screen.innerHTML = '<div class="stage-title podium-title" id="ptitle">🥁 E os melhores foram…</div>' +
      '<div class="podium2">' + step(p[1], 2) + step(p[0], 1) + step(p[2], 3) + '</div>' +
      (rest ? '<div class="finalists" id="finalists"><div class="ftitle">Finalistas</div><div class="flist">' + rest + '</div></div>' : '') +
      '<div class="row podium-actions" id="pactions">' +
      (S.reportId ? '<a class="btn light" href="/admin#report/' + S.reportId + '" target="_blank">📊 Ver relatório</a>' : '') +
      '<button class="btn gold" id="close-game">Fechar jogo</button></div>';
    $('#close-game').addEventListener('click', function () {
      socket.emit('host:close');
      sessionStorage.removeItem('mq-host-' + S.pin);
      location.href = '/admin';
    });

    function reveal(n) {
      var el = $('#step' + n);
      if (!el) return;
      el.classList.add('show');
      var b = el.querySelector('[data-score]');
      fx(500, function () { countUp(b, 0, Number(b.dataset.score), 1100); });
    }

    Sound.drumroll(T.third - 200);
    fx(T.third, function () { reveal(3); Sound.pop(); });
    fx(T.second, function () { reveal(2); Sound.pop(); });
    fx(T.second + 1200, function () {
      if (!p[0]) return;
      $('#ptitle').textContent = '🥁 E o grande campeão é…';
      Sound.drumroll(T.first - T.second - 1300);
    });
    fx(T.first, function () {
      reveal(1);
      $('#ptitle').textContent = '🏆 Pódio';
      Sound.fanfare();
      U.confetti(9000);
    });
    fx(T.rest, function () {
      var f = $('#finalists');
      if (f) f.classList.add('show');
      $('#pactions').classList.add('show');
    });
  }
})();
