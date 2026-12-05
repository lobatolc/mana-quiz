/* Tela do jogador (celular). */
(function () {
  'use strict';
  var $ = U.$, $$ = U.$$, esc = U.esc, fmt = U.fmt, LETTERS = U.LETTERS, Sound = U.Sound;
  var screen = $('#screen');
  var socket = io();
  var KEY = 'mq-player';
  var session = null;
  try { session = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { session = null; }
  var S = null;
  var shownKey = '';
  var stopCountdown = null;
  var sending = false;
  var joining = false;

  var urlPin = (new URLSearchParams(location.search).get('pin') || '').replace(/\D/g, '');

  function saveSession(s) {
    session = s;
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  }

  /* ---------- Entrada ---------- */
  function showPin(err) {
    S = null; shownKey = '';
    $('#bar').hidden = true;
    screen.innerHTML = '<div class="center"><div class="join-title"><span class="logo"><span class="mark">M</span> Maná Quiz</span></div>' +
      '<form class="join-card" id="f-pin"><input class="input" id="pin" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="PIN do jogo" value="' + esc(urlPin) + '">' +
      '<button class="btn gold">Entrar</button><p class="err" id="err" style="color:#ffd0c8">' + esc(err || '') + '</p></form></div>';
    var input = $('#pin');
    input.addEventListener('input', function () { input.value = input.value.replace(/\D/g, '').slice(0, 6); });
    $('#f-pin').addEventListener('submit', function (e) {
      e.preventDefault();
      var pin = input.value.replace(/\D/g, '');
      if (pin.length !== 6) { $('#err').textContent = 'O PIN tem 6 números.'; return; }
      socket.emit('player:check', pin, function (res) {
        if (res.error) { $('#err').textContent = res.error; return; }
        showName(res.pin, res.title);
      });
    });
    if (!urlPin) input.focus();
  }

  function showName(pin, title, err) {
    screen.innerHTML = '<div class="center"><p class="pill">' + esc(title) + '</p>' +
      '<form class="join-card" id="f-name"><input class="input" id="nick" maxlength="20" autocomplete="off" placeholder="Seu apelido">' +
      '<button class="btn gold">Pronto, vamos lá!</button><p class="err" id="err" style="color:#ffd0c8">' + esc(err || '') + '</p></form></div>';
    $('#nick').focus();
    $('#f-name').addEventListener('submit', function (e) {
      e.preventDefault();
      if (joining) return;
      var name = $('#nick').value.trim();
      if (!name) { $('#err').textContent = 'Digite um apelido.'; return; }
      joining = true;
      Sound.ensure();
      socket.emit('player:join', { pin: pin, name: name }, function (res) {
        joining = false;
        if (res.error) { $('#err').textContent = res.error; return; }
        saveSession({ pin: pin, playerId: res.playerId, secret: res.secret });
        history.replaceState(null, '', '/');
        urlPin = '';
      });
    });
  }

  socket.on('connect', function () {
    if (session) {
      socket.emit('player:rejoin', session, function (res) {
        if (res.error) {
          saveSession(null);
          showPin(urlPin ? '' : res.error);
        }
      });
    } else if (!S) {
      showPin();
    }
  });

  socket.on('disconnect', function () { if (session) U.toast('Sem conexão. Tentando de novo…', true); });

  socket.on('p:kicked', function () {
    saveSession(null);
    end('Você saiu do jogo', 'O apresentador removeu você deste jogo.');
  });
  socket.on('p:closed', function () {
    saveSession(null);
    end('Jogo encerrado', 'Obrigado por participar!');
  });

  function end(title, msg) {
    if (stopCountdown) stopCountdown();
    S = null; shownKey = '';
    $('#bar').hidden = true;
    screen.innerHTML = '<div class="center"><p class="msg-big">' + esc(title) + '</p><p class="msg">' + esc(msg) + '</p><button class="btn gold" id="again">Entrar em outro jogo</button></div>';
    $('#again').addEventListener('click', function () { showPin(); });
  }

  /* ---------- Estado do jogo ---------- */
  socket.on('p:state', function (s) {
    S = s;
    $('#bar').hidden = false;
    $('#me').textContent = s.name;
    $('#score').textContent = fmt(s.score);
    var key = s.state + ':' + s.index + ':' + (s.answered ? 1 : 0);
    if (key === shownKey) return;
    shownKey = key;
    if (stopCountdown) { stopCountdown(); stopCountdown = null; }
    sending = false;
    ({ lobby: renderLobby, intro: renderIntro, question: renderQuestion, result: renderFeedback, scoreboard: renderFeedback, podium: renderFinal })[s.state]();
  });

  function renderLobby() {
    screen.innerHTML = '<div class="center"><p class="msg-big">Você está dentro! 🎉</p><p class="msg">Procure seu nome no telão.<br>O jogo vai começar em instantes.</p>' +
      '<p class="pill">' + esc(S.title) + '</p><button class="btn light sm" id="leave" style="margin-top:30px">Sair do jogo</button></div>';
    $('#leave').addEventListener('click', function () {
      if (!confirm('Sair deste jogo?')) return;
      socket.emit('player:leave');
      saveSession(null);
      showPin();
    });
  }

  function renderIntro() {
    var q = S.question;
    screen.innerHTML = '<div class="center"><p class="pill">Pergunta ' + (S.index + 1) + ' de ' + S.total + '</p>' +
      (q.text ? '<p class="msg-big">' + esc(q.text) + '</p>' : '<p class="msg-big">Olhe para o telão!</p>') +
      '<p class="msg">' + esc(MQ.TYPES[q.type].label) + (q.points === 'double' ? ' · ⭐ pontos em dobro' : '') + '</p><p class="msg">Prepare-se…</p></div>';
  }

  function timerBar() {
    var total = S.question.time * 1000;
    stopCountdown = U.countdown(S.remaining, function (left) {
      var i = $('#ptimer');
      if (i) i.style.width = (left / total) * 100 + '%';
    });
  }

  function send(value) {
    if (sending) return;
    sending = true;
    if (navigator.vibrate) navigator.vibrate(30);
    socket.emit('player:answer', value, function (res) {
      if (res && res.error) {
        sending = false;
        U.toast(res.error, true);
      }
    });
  }

  function renderQuestion() {
    var q = S.question;
    if (S.answered) {
      screen.innerHTML = '<div class="center"><p class="msg-big">Resposta enviada! ✓</p><p class="msg">Aguarde os outros jogadores…</p></div>';
      return;
    }
    var head = '<div class="p-timer"><i id="ptimer"></i></div>' + (q.text ? '<div class="p-q">' + esc(q.text) + '</div>' : '');
    var html = '';
    if (q.answers) {
      var oneCol = q.text && q.answers.some(function (a) { return a.length > 28; });
      html = '<div class="p-answers' + (oneCol ? ' one-col' : '') + '">' + q.answers.map(function (a, i) {
        return '<button class="p-answer c' + i + '" data-i="' + i + '"><span class="letter">' + LETTERS[i] + '</span>' + (a ? '<span>' + esc(a) + '</span>' : '') + '</button>';
      }).join('') + '</div>';
      screen.innerHTML = head + html;
      $$('.p-answer').forEach(function (b) {
        b.addEventListener('click', function () { send(Number(b.dataset.i)); });
      });
    } else if (q.type === 'type') {
      screen.innerHTML = head + '<form class="stack" id="f-type"><input class="input" id="typed" maxlength="40" autocomplete="off" placeholder="Sua resposta" style="font-size:22px;text-align:center;font-weight:800;padding:16px">' +
        '<button class="btn gold lg">Enviar</button></form>';
      $('#typed').focus();
      $('#f-type').addEventListener('submit', function (e) {
        e.preventDefault();
        var v = $('#typed').value.trim();
        if (v) send(v);
      });
    } else if (q.type === 'slider') {
      var s = q.slider;
      var start = s.min + Math.round((s.max - s.min) / 2 / s.step) * s.step;
      screen.innerHTML = head + '<div class="slider-wrap"><div class="val"><span id="sv">' + fmt(start) + '</span> <small style="font-size:20px">' + esc(s.unit) + '</small></div>' +
        '<input type="range" id="range" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + start + '">' +
        '<div class="ends"><span>' + fmt(s.min) + '</span><span>' + fmt(s.max) + '</span></div>' +
        '<div class="steppers"><button class="btn ghost" data-d="-1">−</button><button class="btn ghost" data-d="1">＋</button></div></div>' +
        '<button class="btn gold lg" id="send" style="margin-top:14px">Enviar</button>';
      var range = $('#range');
      var show = function () { $('#sv').textContent = fmt(Number(range.value)); };
      range.addEventListener('input', show);
      $$('[data-d]').forEach(function (b) {
        b.addEventListener('click', function () {
          var v = Number(range.value) + Number(b.dataset.d) * s.step;
          range.value = Math.min(s.max, Math.max(s.min, Math.round(v * 1e6) / 1e6));
          show();
        });
      });
      $('#send').addEventListener('click', function () { send(Number(range.value)); });
    } else if (q.type === 'puzzle') {
      var order = q.items.slice();
      var draw = function () {
        $('#plist').innerHTML = order.map(function (it, i) {
          return '<li><span class="num">' + (i + 1) + '</span><span class="t">' + esc(it.text) + '</span>' +
            '<button data-m="' + i + ':-1"' + (i === 0 ? ' disabled' : '') + '>▲</button><button data-m="' + i + ':1"' + (i === order.length - 1 ? ' disabled' : '') + '>▼</button></li>';
        }).join('');
      };
      screen.innerHTML = head + '<ol class="puzzle" id="plist"></ol><button class="btn gold lg" id="send" style="margin-top:14px">Enviar ordem</button>';
      draw();
      $('#plist').addEventListener('click', function (e) {
        var b = e.target.closest('[data-m]');
        if (!b || b.disabled) return;
        var m = b.dataset.m.split(':').map(Number);
        var j = m[0] + m[1];
        var tmp = order[m[0]]; order[m[0]] = order[j]; order[j] = tmp;
        draw();
      });
      $('#send').addEventListener('click', function () { send(order.map(function (it) { return it.id; })); });
    }
    timerBar();
  }

  function ordinal(n) { return n + 'º'; }

  function renderFeedback() {
    var f = S.feedback;
    var cls, icon, title;
    if (f.type === 'poll') {
      cls = 'neutral'; icon = '🗳️'; title = f.answered ? 'Obrigado pela resposta!' : 'Você não votou';
    } else if (!f.answered) {
      cls = 'bad'; icon = '⏰'; title = 'Tempo esgotado';
    } else if (f.correct) {
      cls = 'good'; icon = '✔'; title = 'Correto!';
    } else {
      cls = 'bad'; icon = '✖'; title = 'Não foi dessa vez';
    }
    var isScore = S.state === 'scoreboard';
    if (!isScore) {
      if (cls === 'good') Sound.good();
      else if (cls === 'bad') Sound.bad();
    }
    var html = '<div class="fb ' + (isScore ? 'neutral' : cls) + '">';
    if (!isScore) {
      html += '<div class="icon">' + icon + '</div><div class="msg-big">' + title + '</div>';
      if (f.type !== 'poll') html += '<div class="points">+ ' + fmt(f.points) + '</div>';
      if (f.correct && f.streak >= 2) html += '<p class="msg">🔥 Sequência de ' + f.streak + ' acertos!</p>';
    } else {
      html += '<p class="msg-big">Placar no telão!</p>';
    }
    html += '<p class="msg">Você está em <b>' + ordinal(f.rank) + '</b> lugar de ' + f.players + '</p>';
    if (f.above) html += '<p class="msg">' + (f.above.gap > 0 ? 'Faltam ' + fmt(f.above.gap) + ' pontos para alcançar ' : 'Empatado com ') + '<b>' + esc(f.above.name) + '</b></p>';
    else if (f.rank === 1) html += '<p class="msg">🏆 Você está na liderança!</p>';
    screen.innerHTML = html + '</div>';
  }

  function renderFinal() {
    var f = S.final;
    var big = f.rank === 1 ? '🏆 Campeão!' : f.rank <= 3 ? '🥇 Você está no pódio!' : 'Fim de jogo!';
    if (f.rank <= 3) setTimeout(function () { U.confetti(5000); Sound.fanfare(); }, 2600);
    screen.innerHTML = '<div class="center"><p class="msg-big">' + big + '</p>' +
      '<p class="msg">Você terminou em <b>' + ordinal(f.rank) + '</b> de ' + f.players + ' com <b>' + fmt(S.score) + '</b> pontos e ' + f.correct + ' acerto' + (f.correct === 1 ? '' : 's') + '.</p>' +
      '<button class="btn gold" id="again" style="margin-top:20px">Entrar em outro jogo</button></div>';
    $('#again').addEventListener('click', function () { saveSession(null); showPin(); });
  }
})();
