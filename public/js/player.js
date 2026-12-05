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
  var editingAvatar = false;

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
    var chosen = Avatar.saved();
    screen.innerHTML = '<div class="center" style="justify-content:flex-start;padding-top:8px"><p class="pill">' + esc(title) + '</p>' +
      '<p class="msg-big" style="font-size:22px;margin:0">Escolha seu personagem</p><div id="av-box" class="join-card"></div>' +
      '<form class="join-card" id="f-name"><input class="input" id="nick" maxlength="20" autocomplete="off" placeholder="Seu apelido" value="' + esc(localStorage.getItem('mq-nick') || '') + '">' +
      '<button class="btn gold">Pronto, vamos lá!</button><p class="err" id="err" style="color:#ffd0c8">' + esc(err || '') + '</p></form>' +
      '<p class="credit">Personagens “Adventurer” de Lisa Wischofsky (CC BY 4.0), via DiceBear</p></div>';
    Avatar.editor($('#av-box'), chosen, function (a) { chosen = a; });
    $('#f-name').addEventListener('submit', function (e) {
      e.preventDefault();
      if (joining) return;
      var name = $('#nick').value.trim();
      if (!name) { $('#err').textContent = 'Digite um apelido.'; $('#nick').focus(); return; }
      joining = true;
      Sound.ensure();
      if (chosen) Avatar.save(chosen);
      localStorage.setItem('mq-nick', name);
      socket.emit('player:join', { pin: pin, name: name, avatar: chosen }, function (res) {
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
    $('#me').innerHTML = Avatar.img(s.avatar, 'av-sm') + '<span>' + esc(s.name) + '</span>';    $('#score').textContent = fmt(s.score);
    var key = s.state + ':' + s.index + ':' + (s.answered ? 1 : 0);
    if (key === shownKey) return;
    shownKey = key;
    if (stopCountdown) { stopCountdown(); stopCountdown = null; }
    sending = false;
    ({ lobby: renderLobby, intro: renderIntro, question: renderQuestion, result: renderFeedback, scoreboard: renderFeedback, podium: renderFinal })[s.state]();
  });

  function renderLobby() {
    editingAvatar = false;
    screen.innerHTML = '<div class="center">' + Avatar.img(S.avatar, 'av-xl') + '<p class="msg-big">Você está dentro! 🎉</p><p class="msg">Procure seu nome no telão.<br>O jogo vai começar em instantes.</p>' +
      '<p class="pill">' + esc(S.title) + '</p><button class="btn light" id="edit-av">✏️ Trocar personagem</button>' +
      '<button class="btn light sm" id="leave" style="margin-top:20px">Sair do jogo</button></div>';
    $('#edit-av').addEventListener('click', editAvatarInLobby);
    $('#leave').addEventListener('click', function () {
      if (!confirm('Sair deste jogo?')) return;
      socket.emit('player:leave');
      saveSession(null);
      showPin();
    });
  }

  function editAvatarInLobby() {
    editingAvatar = true;
    var chosen = S.avatar;
    screen.innerHTML = '<div class="center" style="justify-content:flex-start;padding-top:8px"><p class="msg-big" style="font-size:22px;margin:0">Trocar personagem</p>' +
      '<div id="av-box" class="join-card"></div><div class="join-card"><button class="btn gold" id="av-ok">Pronto</button></div></div>';
    Avatar.editor($('#av-box'), chosen, function (a) { chosen = a; });
    $('#av-ok').addEventListener('click', function () {
      Avatar.save(chosen);
      socket.emit('player:avatar', chosen, function (res) {
        if (res && res.error) U.toast(res.error, true);
        if (S && S.state === 'lobby') { shownKey = 'lobby:-1:0'; S.avatar = chosen; renderLobby(); }
      });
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
      screen.innerHTML = head + '<p class="drag-hint">☝️ Segure e arraste para colocar na ordem</p><ol class="puzzle" id="plist">' +
        q.items.map(function (it, i) {
          return '<li data-id="' + it.id + '" class="c' + i + '"><span class="num"></span><span class="t">' + esc(it.text) + '</span><span class="grip">⠿</span></li>';
        }).join('') + '</ol><button class="btn gold lg" id="send" style="margin-top:14px">Enviar ordem</button>';
      var list = $('#plist');
      var renumber = function () { $$('.num', list).forEach(function (n, i) { n.textContent = i + 1; }); };
      renumber();
      new Sortable(list, {
        animation: 180,
        ghostClass: 'drag-ghost',
        chosenClass: 'drag-chosen',
        forceFallback: true, // mesmo comportamento no celular e no computador
        fallbackTolerance: 3,
        onSort: renumber
      });
      $('#send').addEventListener('click', function () {
        send($$('li', list).map(function (li) { return Number(li.dataset.id); }));
      });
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
    var T = MQ.PODIUM_TIMES;
    var at = f.rank === 1 ? T.first : f.rank === 2 ? T.second : f.rank === 3 ? T.third : T.rest;
    // suspense: mesma hora em que o telão revela esta posição
    screen.innerHTML = '<div class="center"><div class="drum">🥁</div><p class="msg-big">Olhe para o telão!</p><p class="msg">Revelando o pódio…</p></div>';
    var timer = setTimeout(showFinal, at);
    stopCountdown = function () { clearTimeout(timer); };
  }

  function showFinal() {
    var f = S.final;
    var medal = ['', '🥇', '🥈', '🥉'][f.rank] || '';
    var big = f.rank === 1 ? '🏆 Campeão!' : f.rank <= 3 ? medal + ' Você está no pódio!' : 'Fim de jogo!';
    if (f.rank <= 3) {
      U.confetti(f.rank === 1 ? 7000 : 4000);
      if (f.rank === 1) Sound.fanfare(); else Sound.good();
      if (navigator.vibrate) navigator.vibrate([80, 60, 80, 60, 200]);
    }
    screen.innerHTML = '<div class="center final-reveal">' + Avatar.img(S.avatar, 'av-xl') + '<p class="msg-big">' + big + '</p>' +
      '<p class="msg">Você terminou em <b>' + ordinal(f.rank) + '</b> de ' + f.players + ' com <b>' + fmt(S.score) + '</b> pontos e ' + f.correct + ' acerto' + (f.correct === 1 ? '' : 's') + '.</p>' +
      '<button class="btn gold" id="again" style="margin-top:20px">Entrar em outro jogo</button></div>';
    $('#again').addEventListener('click', function () { saveSession(null); showPin(); });
  }
})();
