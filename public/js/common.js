/* Utilidades usadas pelas três telas. */
(function () {
  'use strict';

  var $ = function (sel, el) { return (el || document).querySelector(sel); };
  var $$ = function (sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var toastTimer;
  function toast(msg, bad) {
    var old = $('.toast');
    if (old) old.remove();
    var t = document.createElement('div');
    t.className = 'toast' + (bad ? ' bad' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.remove(); }, 3200);
  }

  var LETTERS = 'ABCDEF';

  function fmt(n) { return Number(n || 0).toLocaleString('pt-BR'); }

  /* ---------- Sons gerados (Web Audio), sem arquivos externos ---------- */
  var Sound = {
    ctx: null,
    muted: localStorage.getItem('mq-muted') === '1',
    loopTimer: null,
    ensure: function () {
      if (!this.ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    tone: function (freq, dur, type, vol, delay) {
      if (this.muted) return;
      var ctx = this.ensure();
      if (!ctx) return;
      var t = ctx.currentTime + (delay || 0);
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.05);
    },
    tick: function (urgent) { this.tone(urgent ? 1200 : 900, 0.06, 'square', urgent ? 0.06 : 0.035); },
    pop: function () { this.tone(660, 0.12, 'triangle', 0.12); this.tone(990, 0.12, 'triangle', 0.08, 0.05); },
    good: function () { var s = this; [523, 659, 784, 1047].forEach(function (f, i) { s.tone(f, 0.3, 'triangle', 0.14, i * 0.08); }); },
    bad: function () { this.tone(330, 0.25, 'sawtooth', 0.06); this.tone(247, 0.4, 'sawtooth', 0.06, 0.18); },
    reveal: function () { var s = this; [392, 523, 659].forEach(function (f, i) { s.tone(f, 0.35, 'sine', 0.14, i * 0.12); }); },
    fanfare: function () {
      var s = this;
      [[523, 0], [523, 0.15], [523, 0.3], [659, 0.45], [784, 0.75], [659, 1.0], [784, 1.15], [1047, 1.4]].forEach(function (n) {
        s.tone(n[0], 0.45, 'triangle', 0.16, n[1]);
        s.tone(n[0] / 2, 0.45, 'sine', 0.08, n[1]);
      });
    },
    /* Rufar de tambor que vai crescendo, por "ms" milissegundos. */
    drumroll: function (ms) {
      if (this.muted || !(ms > 0)) return;
      var n = Math.floor(ms / 55);
      for (var i = 0; i < n; i++) {
        var k = i / n;
        this.tone(70 + Math.random() * 25, 0.07, 'triangle', 0.05 + k * 0.12, i * 0.055);
        if (i % 2) this.tone(180 + Math.random() * 40, 0.03, 'square', 0.01 + k * 0.02, i * 0.055);
      }
      this.tone(110, 0.5, 'sine', 0.2, n * 0.055);
    },
    /* Música de fundo suave: arpejo em loop. */
    loop: function (kind) {
      this.stopLoop();
      if (this.muted) return;
      var s = this;
      var chords = kind === 'lobby'
        ? [[262, 330, 392, 523], [220, 262, 330, 440], [175, 220, 262, 349], [196, 247, 294, 392]]
        : [[220, 262, 330, 262], [196, 247, 294, 247], [175, 220, 262, 220], [196, 247, 294, 247]];
      var step = 0;
      var ms = kind === 'lobby' ? 230 : 190;
      this.loopTimer = setInterval(function () {
        var c = chords[Math.floor(step / 8) % chords.length];
        s.tone(c[step % 4] * (step % 8 < 4 ? 1 : 2), 0.22, 'triangle', 0.035);
        if (step % 8 === 0) s.tone(c[0] / 2, 0.9, 'sine', 0.05);
        step++;
      }, ms);
    },
    stopLoop: function () { clearInterval(this.loopTimer); this.loopTimer = null; },
    toggle: function () {
      this.muted = !this.muted;
      localStorage.setItem('mq-muted', this.muted ? '1' : '0');
      if (this.muted) this.stopLoop();
      return this.muted;
    }
  };

  /* ---------- Confete ---------- */
  function confetti(duration) {
    var c = document.getElementById('confetti');
    if (!c) {
      c = document.createElement('canvas');
      c.id = 'confetti';
      document.body.appendChild(c);
    }
    var ctx = c.getContext('2d');
    c.width = innerWidth;
    c.height = innerHeight;
    var colors = ['#f2b134', '#0e9f8e', '#e2574c', '#7b5cd6', '#2f8fd8', '#ffffff'];
    var parts = [];
    for (var i = 0; i < 180; i++) {
      parts.push({
        x: Math.random() * c.width, y: -20 - Math.random() * c.height * 0.6,
        w: 6 + Math.random() * 8, h: 8 + Math.random() * 10, vy: 2 + Math.random() * 3, vx: -1.5 + Math.random() * 3,
        r: Math.random() * 6, vr: -0.2 + Math.random() * 0.4, col: colors[i % colors.length]
      });
    }
    var end = Date.now() + (duration || 6000);
    (function frame() {
      ctx.clearRect(0, 0, c.width, c.height);
      parts.forEach(function (p) {
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        if (p.y > c.height + 20 && Date.now() < end) { p.y = -20; p.x = Math.random() * c.width; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.col;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      });
      if (parts.some(function (p) { return p.y < c.height + 20; })) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, c.width, c.height);
    })();
  }

  /* Reduz uma imagem enviada para caber no quiz (JPEG, máx. 1000px). */
  function resizeImage(file, max) {
    max = max || 1000;
    return new Promise(function (resolve, reject) {
      if (!/^image\//.test(file.type)) return reject(new Error('Escolha um arquivo de imagem.'));
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Não foi possível ler a imagem.')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('Imagem inválida.')); };
        img.onload = function () {
          var scale = Math.min(1, max / Math.max(img.width, img.height));
          var cv = document.createElement('canvas');
          cv.width = Math.round(img.width * scale);
          cv.height = Math.round(img.height * scale);
          var cx = cv.getContext('2d');
          cx.fillStyle = '#fff';
          cx.fillRect(0, 0, cv.width, cv.height);
          cx.drawImage(img, 0, 0, cv.width, cv.height);
          resolve(cv.toDataURL('image/jpeg', 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* Contagem regressiva local a partir do tempo restante enviado pelo servidor. */
  function countdown(remainingMs, onTick) {
    var end = performance.now() + remainingMs;
    var id = null;
    function run() {
      var left = Math.max(0, end - performance.now());
      onTick(left);
      if (left > 0) id = requestAnimationFrame(run);
    }
    run();
    return function stop() { cancelAnimationFrame(id); };
  }

  window.U = { $: $, $$: $$, esc: esc, toast: toast, fmt: fmt, LETTERS: LETTERS, Sound: Sound, confetti: confetti, resizeImage: resizeImage, countdown: countdown };
})();
