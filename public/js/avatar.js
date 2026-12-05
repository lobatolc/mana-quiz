/* Personagens: endereço da imagem e editor (sortear, trocar cada parte). */
(function () {
  'use strict';
  var esc = U.esc;
  var KEYS = ['bg', 's', 'h', 'hc', 'e', 'b', 'm', 'g', 'r', 'f'];

  function url(a) {
    if (!a) return '/api/avatar.svg';
    return '/api/avatar.svg?' + KEYS.map(function (k) { return k + '=' + encodeURIComponent(a[k] || ''); }).join('&');
  }
  function img(a, cls) {
    return '<img class="av ' + (cls || '') + '" src="' + esc(url(a)) + '" alt="" loading="lazy" draggable="false">';
  }

  var partsPromise = null;
  function parts() {
    if (!partsPromise) partsPromise = fetch('/api/avatar/parts').then(function (r) { return r.json(); });
    return partsPromise;
  }

  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  function random(ps) {
    var a = {};
    ps.forEach(function (p) {
      var opt = p.values.filter(function (v) { return v; });
      if (p.key === 'g' || p.key === 'r' || p.key === 'f') a[p.key] = Math.random() < 0.2 ? pick(opt) : '';
      else a[p.key] = pick(opt);
    });
    return a;
  }

  /* Monta o editor dentro de "box". onChange recebe o personagem a cada mudança. */
  function editor(box, initial, onChange) {
    var state = { a: null, part: 'h', ps: null };
    box.innerHTML = '<div class="av-editor"><p class="muted">Carregando personagens…</p></div>';

    parts().then(function (ps) {
      state.ps = ps;
      state.a = initial && typeof initial === 'object' ? Object.assign(random(ps), initial) : random(ps);
      draw();
      onChange(state.a);
    });

    function part() { return state.ps.filter(function (p) { return p.key === state.part; })[0]; }

    function label(p, v) {
      if (!v) return 'Nenhum';
      var i = p.values.indexOf(v);
      var count = p.values.filter(function (x) { return x; }).length;
      var n = p.values[0] === '' ? i : i + 1;
      return n + ' de ' + count;
    }

    function draw() {
      var p = part();
      var v = state.a[p.key] || '';
      var html = '<div class="av-editor">' +
        '<div class="av-stage"><button type="button" class="av-arrow" data-step="-1" aria-label="Anterior">‹</button>' +
        '<div class="av-big">' + img(state.a, 'av-xl') + '</div>' +
        '<button type="button" class="av-arrow" data-step="1" aria-label="Próximo">›</button></div>' +
        '<div class="av-now"><b>' + esc(p.label) + ':</b> ' + esc(p.color ? '' : label(p, v)) + '</div>';
      if (p.color) {
        html += '<div class="av-swatches">' + p.values.map(function (c) {
          return '<button type="button" class="av-swatch' + (c === v ? ' on' : '') + '" data-val="' + esc(c) + '" style="background:#' + esc(c) + '" aria-label="Cor"></button>';
        }).join('') + '</div>';
      }
      html += '<div class="av-parts">' + state.ps.map(function (q) {
        return '<button type="button" class="av-part' + (q.key === state.part ? ' on' : '') + '" data-part="' + q.key + '">' + esc(q.label) + '</button>';
      }).join('') + '</div>' +
        '<button type="button" class="btn ghost av-dice" data-dice>🎲 Sortear outro</button></div>';
      box.innerHTML = html;
    }

    function set(key, val) {
      state.a = Object.assign({}, state.a);
      state.a[key] = val;
      draw();
      onChange(state.a);
    }

    box.addEventListener('click', function (e) {
      if (!state.ps) return;
      var b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.part) { state.part = b.dataset.part; draw(); return; }
      if (b.hasAttribute('data-dice')) {
        state.a = random(state.ps);
        draw();
        onChange(state.a);
        return;
      }
      var p = part();
      if (b.dataset.val !== undefined) return set(p.key, b.dataset.val);
      if (b.dataset.step) {
        var i = p.values.indexOf(state.a[p.key] || '');
        var n = (i + Number(b.dataset.step) + p.values.length) % p.values.length;
        set(p.key, p.values[n]);
      }
    });
  }

  /* Personagem salvo neste aparelho (para os próximos jogos). */
  function saved() {
    try { return JSON.parse(localStorage.getItem('mq-avatar') || 'null'); } catch (e) { return null; }
  }
  function save(a) { localStorage.setItem('mq-avatar', JSON.stringify(a)); }

  window.Avatar = { url: url, img: img, editor: editor, saved: saved, save: save };
})();
