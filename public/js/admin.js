/* Painel de gerenciamento: quizzes, editor e relatórios. */
(function () {
  'use strict';
  var $ = U.$, $$ = U.$$, esc = U.esc, toast = U.toast, fmt = U.fmt, LETTERS = U.LETTERS;
  var app = $('#app');

  var token = localStorage.getItem('mq-token') || '';
  var config = { authRequired: false };
  var editing = null; // quiz em edição
  var sel = 0; // pergunta selecionada
  var dirty = false;
  var addMenuOpen = false;
  var imgTarget = null;

  /* ---------- API ---------- */
  function api(method, url, body) {
    return fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (data) {
        if (r.status === 401) {
          showLogin();
          throw new Error((data && data.error) || 'Faça login.');
        }
        if (!r.ok) throw new Error((data && data.error) || 'Erro ' + r.status);
        return data;
      });
    });
  }
  function fail(e) { toast(e.message || String(e), true); }

  /* ---------- Rotas ---------- */
  function route() {
    var h = location.hash.replace(/^#/, '') || 'list';
    var parts = h.split('/');
    $('#nav').hidden = false;
    $$('#nav button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.nav === parts[0] || (parts[0] === 'report' && b.dataset.nav === 'reports'));
    });
    if (parts[0] === 'edit' && parts[1]) return openEditor(parts[1]);
    if (parts[0] === 'new') return newQuiz();
    if (parts[0] === 'reports') return showReports();
    if (parts[0] === 'report' && parts[1]) return showReport(parts[1]);
    return showList();
  }

  var lastHash = location.hash;
  window.addEventListener('hashchange', function () {
    if (dirty && !confirm('Há alterações não salvas no quiz. Sair mesmo assim?')) {
      history.replaceState(null, '', lastHash || '#list');
      return;
    }
    dirty = false;
    lastHash = location.hash;
    route();
  });
  window.addEventListener('beforeunload', function (e) {
    if (dirty) { e.preventDefault(); e.returnValue = ''; }
  });
  $('#nav').addEventListener('click', function (e) {
    var b = e.target.closest('[data-nav]');
    if (!b) return;
    if (location.hash.replace(/^#/, '') === b.dataset.nav) route();
    else location.hash = b.dataset.nav;
  });
  $('#logout').addEventListener('click', function () {
    localStorage.removeItem('mq-token');
    token = '';
    showLogin();
  });

  /* ---------- Login ---------- */
  function showLogin() {
    $('#nav').hidden = true;
    $('#logout').hidden = true;
    app.innerHTML =
      '<div class="wrap" style="max-width:420px;padding-top:80px">' +
      '<form class="card" id="login"><h2 style="margin-top:0">Entrar no painel</h2>' +
      '<label class="field"><span>Senha</span><input class="input" type="password" id="pw" autofocus></label>' +
      '<p class="err" id="login-err"></p><button class="btn" style="width:100%">Entrar</button></form></div>';
    $('#login').addEventListener('submit', function (e) {
      e.preventDefault();
      fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#pw').value }) })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (!res.ok) { $('#login-err').textContent = res.d.error || 'Senha incorreta.'; return; }
          token = res.d.token;
          localStorage.setItem('mq-token', token);
          $('#logout').hidden = false;
          route();
        })
        .catch(fail);
    });
  }

  /* ---------- Lista de quizzes ---------- */
  function showList() {
    editing = null;
    app.innerHTML = '<div class="wrap"><p class="muted">Carregando…</p></div>';
    api('GET', '/api/quizzes').then(function (list) {
      var html = '<div class="wrap">';
      if (!config.authRequired)
        html += '<div class="banner">⚠️ O painel está <b>sem senha</b>. Se for publicar na internet, defina a variável <code>ADMIN_PASSWORD</code> no servidor (veja o LEIA-ME).</div>';
      html += '<div class="row"><h1 class="page">Meus quizzes</h1><span class="spacer"></span>' +
        '<button class="btn ghost" data-act="import">⬆ Importar</button>' +
        '<a class="btn gold" href="#new">＋ Novo quiz</a></div>';
      if (!list.length) {
        html += '<div class="empty"><p style="font-size:48px;margin:0">📖</p><p>Você ainda não tem quizzes.</p><a class="btn" href="#new">Criar o primeiro</a></div>';
      } else {
        html += '<div class="grid">' + list.map(function (q) {
          var cover = q.cover ? ' style="background-image:url(\'' + esc(q.cover) + '\')"' : '';
          return '<article class="qcard"><div class="cover"' + cover + '><span class="n">' + q.questionCount + ' pergunta' + (q.questionCount === 1 ? '' : 's') + '</span></div>' +
            '<div class="body"><h3>' + esc(q.title) + '</h3><p>' + esc(q.description || 'Sem descrição') + '</p></div>' +
            '<div class="actions">' +
            '<button class="btn gold sm" data-act="play" data-id="' + q.id + '">▶ Jogar</button>' +
            '<a class="btn sm" href="#edit/' + q.id + '">Editar</a>' +
            '<button class="btn ghost sm" data-act="dup" data-id="' + q.id + '" title="Duplicar">⧉</button>' +
            '<button class="btn ghost sm" data-act="export" data-id="' + q.id + '" title="Exportar arquivo">⬇</button>' +
            '<button class="btn ghost sm" data-act="del" data-id="' + q.id + '" title="Excluir">🗑</button>' +
            '</div></article>';
        }).join('') + '</div>';
      }
      app.innerHTML = html + '</div>';
    }).catch(fail);
  }

  function getQuiz(id) { return api('GET', '/api/quizzes/' + encodeURIComponent(id)); }

  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function fileName(s) { return (s || 'quiz').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'quiz'; }

  function listAction(act, id) {
    if (act === 'play') return launch(id);
    if (act === 'dup') return getQuiz(id).then(function (q) {
      q.title = q.title + ' (cópia)';
      return api('POST', '/api/quizzes', q);
    }).then(function () { toast('Quiz duplicado.'); showList(); }).catch(fail);
    if (act === 'export') return getQuiz(id).then(function (q) {
      var out = { format: 'mana-quiz', version: 1, title: q.title, description: q.description, cover: q.cover, questions: q.questions };
      download(fileName(q.title) + '.json', JSON.stringify(out, null, 2));
    }).catch(fail);
    if (act === 'del') {
      if (!confirm('Excluir este quiz? Isso não pode ser desfeito (os relatórios continuam).')) return;
      return api('DELETE', '/api/quizzes/' + id).then(function () { toast('Quiz excluído.'); showList(); }).catch(fail);
    }
    if (act === 'import') return $('#file-json').click();
  }

  $('#file-json').addEventListener('change', function () {
    var f = this.files[0];
    this.value = '';
    if (!f) return;
    f.text().then(function (txt) {
      var data = JSON.parse(txt);
      var list = Array.isArray(data) ? data : [data];
      if (!list.length || !list.every(function (q) { return q && Array.isArray(q.questions); })) throw new Error('Arquivo não reconhecido como quiz.');
      return Promise.all(list.map(function (q) { return api('POST', '/api/quizzes', q); }));
    }).then(function (res) {
      toast(res.length === 1 ? 'Quiz importado!' : res.length + ' quizzes importados!');
      showList();
    }).catch(function (e) { fail(e instanceof SyntaxError ? new Error('O arquivo não é um JSON válido.') : e); });
  });

  /* ---------- Iniciar jogo ---------- */
  function launch(id) {
    getQuiz(id).then(function (q) {
      var probs = MQ.quizProblems(q);
      if (probs.length) {
        if (confirm('Este quiz tem perguntas incompletas. Abrir no editor para corrigir?')) location.hash = 'edit/' + id;
        return;
      }
      var saved = {};
      try { saved = JSON.parse(localStorage.getItem('mq-opts') || '{}'); } catch (e) { /* ignora */ }
      var opt = function (k, def) { return saved[k] === undefined ? def : saved[k]; };
      var bg = document.createElement('div');
      bg.className = 'modal-bg';
      bg.innerHTML = '<form class="modal"><h2>Jogar “' + esc(q.title) + '”</h2>' +
        '<label class="check"><input type="checkbox" name="showOnDevice"' + (opt('showOnDevice', true) ? ' checked' : '') + '><div>Mostrar pergunta e respostas no celular<small>Bom quando nem todos enxergam o telão.</small></div></label>' +
        '<label class="check"><input type="checkbox" name="shuffleQuestions"' + (opt('shuffleQuestions', false) ? ' checked' : '') + '><div>Embaralhar a ordem das perguntas</div></label>' +
        '<label class="check"><input type="checkbox" name="shuffleAnswers"' + (opt('shuffleAnswers', false) ? ' checked' : '') + '><div>Embaralhar as alternativas<small>Só nas perguntas de múltipla escolha.</small></div></label>' +
        '<label class="check"><input type="checkbox" name="autoAdvance"' + (opt('autoAdvance', false) ? ' checked' : '') + '><div>Avançar automaticamente<small>Mostra resultado e placar e segue sozinho.</small></div></label>' +
        '<div class="row" style="margin-top:14px"><span class="spacer"></span><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn gold">Abrir o telão ▶</button></div></form>';
      document.body.appendChild(bg);
      bg.addEventListener('click', function (e) { if (e.target === bg || e.target.hasAttribute('data-close')) bg.remove(); });
      $('form', bg).addEventListener('submit', function (e) {
        e.preventDefault();
        var o = {};
        $$('input[type=checkbox]', bg).forEach(function (c) { o[c.name] = c.checked; });
        localStorage.setItem('mq-opts', JSON.stringify(o));
        var qs = 'quiz=' + encodeURIComponent(id) + '&sd=' + (o.showOnDevice ? 1 : 0) + '&sq=' + (o.shuffleQuestions ? 1 : 0) + '&sa=' + (o.shuffleAnswers ? 1 : 0) + '&aa=' + (o.autoAdvance ? 1 : 0);
        window.open('/host?' + qs, '_blank');
        bg.remove();
      });
    }).catch(fail);
  }

  /* ---------- Editor ---------- */
  function newQuestion(type, from) {
    var q = { id: Math.random().toString(36).slice(2, 10), type: type, text: from ? from.text : '', image: from ? from.image : '', time: from ? from.time : 20, points: 'standard' };
    if (from && type !== 'poll') q.points = from.points === 'none' ? 'standard' : from.points;
    if (type === 'quiz') q.answers = [{ text: '', correct: true }, { text: '', correct: false }, { text: '', correct: false }, { text: '', correct: false }];
    if (type === 'truefalse') q.answers = [{ text: 'Verdadeiro', correct: true }, { text: 'Falso', correct: false }];
    if (type === 'poll') { q.answers = [{ text: '', correct: false }, { text: '', correct: false }, { text: '', correct: false }]; q.points = 'none'; }
    if (type === 'type') q.accepted = [''];
    if (type === 'slider') q.slider = { min: 0, max: 100, step: 1, correct: 50, tolerance: 0, unit: '' };
    if (type === 'puzzle') q.items = ['', '', '', ''];
    // aproveita as alternativas ao trocar entre múltipla escolha e enquete
    if (from && from.answers && (type === 'quiz' || type === 'poll') && from.type !== 'truefalse') {
      q.answers = from.answers.map(function (a, i) { return { text: a.text, correct: type === 'quiz' ? (from.type === 'poll' ? i === 0 : a.correct) : false }; });
    }
    return q;
  }

  function newQuiz() {
    editing = { id: '', title: '', description: '', cover: '', questions: [newQuestion('quiz')] };
    sel = 0;
    dirty = false;
    renderEditor();
  }

  function openEditor(id) {
    app.innerHTML = '<div class="wrap"><p class="muted">Carregando…</p></div>';
    getQuiz(id).then(function (q) {
      editing = q;
      sel = 0;
      dirty = false;
      renderEditor();
    }).catch(function (e) { fail(e); location.hash = 'list'; });
  }

  function cur() { return editing.questions[sel]; }

  function renderEditor() {
    if (sel >= editing.questions.length) sel = editing.questions.length - 1;
    if (sel < 0) sel = 0;
    app.innerHTML = '<div class="editor"><aside class="ed-side" id="ed-side"></aside><section class="ed-main" id="ed-main"></section><aside class="ed-right" id="ed-right"></aside></div>';
    renderSide();
    renderMain();
    renderRight();
  }

  function renderSide() {
    var html = '<div class="sec-title" style="margin-top:0">Perguntas <small class="muted" style="text-transform:none;font-weight:600">· arraste para reordenar</small></div><div id="qlist">';
    editing.questions.forEach(function (q, i) {
      var bad = MQ.questionProblems(q).length > 0;
      html += '<div class="qitem' + (i === sel ? ' on' : '') + '" data-act="sel" data-i="' + i + '">' +
        '<span class="grip" title="Arraste">⠿</span><span class="num">' + (i + 1) + '</span><span title="' + esc(MQ.TYPES[q.type].label) + '">' + MQ.TYPES[q.type].icon + '</span>' +
        '<span class="t">' + (esc(q.text) || '<i class="muted">Sem texto</i>') + '</span>' + (bad ? '<span class="warn" title="Incompleta">!</span>' : '') + '</div>';
    });
    html += '</div><button class="btn sm" style="width:100%;margin-top:6px" data-act="add-menu">＋ Adicionar pergunta</button>';
    if (addMenuOpen) {
      html += '<div class="type-menu" style="margin-top:8px">' + Object.keys(MQ.TYPES).map(function (t) {
        return '<button data-act="add" data-type="' + t + '">' + MQ.TYPES[t].icon + '  ' + MQ.TYPES[t].label + '</button>';
      }).join('') + '</div>';
    }
    $('#ed-side').innerHTML = html;
    sortable($('#qlist'), function (from, to) {
      var qs = editing.questions;
      var selected = qs[sel];
      qs.splice(to, 0, qs.splice(from, 1)[0]);
      sel = qs.indexOf(selected);
      markDirty();
      renderEditor();
    });
  }

  /* Arrastar e soltar (SortableJS). Sempre redesenha a partir dos dados depois de soltar. */
  function sortable(el, onMove, handle) {
    if (!el || !window.Sortable) return;
    Sortable.create(el, {
      animation: 160,
      handle: handle,
      ghostClass: 'drag-ghost',
      chosenClass: 'drag-chosen',
      forceFallback: true,
      fallbackTolerance: 4,
      onEnd: function (e) {
        if (e.oldIndex !== e.newIndex) onMove(e.oldIndex, e.newIndex);
      }
    });
  }

  function renderProblems() {
    var box = $('#problems');
    if (!box) return;
    var p = MQ.questionProblems(cur());
    box.hidden = !p.length;
    box.innerHTML = '<b>Falta pouco para esta pergunta ficar pronta:</b><ul>' + p.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
  }

  function imageBox(src, target) {
    if (src) {
      return '<div class="img-drop"><img src="' + esc(src) + '" alt=""><div class="row">' +
        '<button class="btn ghost sm" data-act="img-upload" data-target="' + target + '">Trocar</button>' +
        '<button class="btn ghost sm" data-act="img-rm" data-target="' + target + '">Remover</button></div></div>';
    }
    return '<div class="img-drop"><span>Imagem (opcional)</span><div class="row">' +
      '<button class="btn sm" data-act="img-upload" data-target="' + target + '">Enviar imagem</button>' +
      '<button class="btn ghost sm" data-act="img-url" data-target="' + target + '">Usar link</button></div></div>';
  }

  function renderMain() {
    var q = cur();
    var html = '<div class="problems" id="problems" hidden></div>';
    html += '<textarea class="textarea ed-qtext" data-f="text" maxlength="300" placeholder="Digite a pergunta">' + esc(q.text) + '</textarea>';
    html += imageBox(q.image, 'q');

    if (q.type === 'quiz' || q.type === 'poll') {
      html += '<div class="ed-answers">' + q.answers.map(function (a, i) {
        return '<div class="ed-answer c' + i + '"><span class="letter">' + LETTERS[i] + '</span>' +
          '<input type="text" data-f="ans" data-i="' + i + '" maxlength="120" placeholder="Resposta ' + (i + 1) + '" value="' + esc(a.text) + '">' +
          (q.type === 'quiz' ? '<button class="ok' + (a.correct ? ' on' : '') + '" data-act="correct" data-i="' + i + '" title="Marcar como correta">✓</button>' : '') +
          (q.answers.length > 2 ? '<button class="rm" data-act="ans-rm" data-i="' + i + '" title="Remover">✕</button>' : '') + '</div>';
      }).join('') + '</div>';
      if (q.answers.length < 6) html += '<p><button class="btn ghost sm" data-act="ans-add">＋ Adicionar alternativa</button></p>';
      if (q.type === 'quiz') html += '<p class="muted">Clique no ✓ para marcar a(s) resposta(s) certa(s). Se marcar mais de uma, qualquer uma delas vale ponto.</p>';
      else html += '<p class="muted">Enquete não tem resposta certa nem pontos: serve para conhecer a opinião do grupo.</p>';
    }
    if (q.type === 'truefalse') {
      html += '<div class="ed-answers">' + q.answers.map(function (a, i) {
        return '<div class="ed-answer c' + i + '"><span class="letter">' + LETTERS[i] + '</span><input type="text" value="' + esc(a.text) + '" disabled>' +
          '<button class="ok' + (a.correct ? ' on' : '') + '" data-act="tf" data-i="' + i + '" title="Esta é a correta">✓</button></div>';
      }).join('') + '</div><p class="muted">Marque qual das duas é a correta.</p>';
    }
    if (q.type === 'type') {
      html += '<div class="card"><div class="sec-title" style="margin-top:0">Respostas aceitas</div><div class="ed-list">' + q.accepted.map(function (a, i) {
        return '<div class="row"><input class="input" data-f="acc" data-i="' + i + '" maxlength="40" placeholder="Ex.: Daniel" value="' + esc(a) + '">' +
          (q.accepted.length > 1 ? '<button class="btn ghost icon" data-act="acc-rm" data-i="' + i + '">✕</button>' : '') + '</div>';
      }).join('') + '</div>' +
        (q.accepted.length < 6 ? '<p><button class="btn ghost sm" data-act="acc-add">＋ Outra forma aceita</button></p>' : '') +
        '<p class="muted">Acentos, maiúsculas e pontuação são ignorados na correção. Cadastre variações (ex.: “Moisés” e “Moises” já contam iguais, mas “Pedro” e “Simão Pedro” não).</p></div>';
    }
    if (q.type === 'slider') {
      var s = q.slider;
      var f = function (k, label) { return '<label class="field"><span>' + label + '</span><input class="input" type="number" data-f="sl" data-k="' + k + '" value="' + esc(s[k]) + '"></label>'; };
      html += '<div class="card"><div class="slider-grid">' + f('min', 'Mínimo') + f('max', 'Máximo') + f('step', 'Passo') + f('correct', 'Resposta correta') + f('tolerance', 'Margem aceita (±)') +
        '<label class="field"><span>Unidade (opcional)</span><input class="input" data-f="sl-unit" maxlength="12" value="' + esc(s.unit) + '" placeholder="anos"></label></div>' +
        '<p class="muted">O jogador escolhe um número na régua. Acerta quem ficar dentro da margem.</p></div>';
    }
    if (q.type === 'puzzle') {
      html += '<div class="card"><div class="sec-title" style="margin-top:0">Itens na ordem correta <small class="muted" style="text-transform:none;font-weight:600">· arraste pelo ⠿ para reordenar</small></div><div class="ed-list" id="items">' + q.items.map(function (a, i) {
        return '<div class="row"><span class="grip item-grip" title="Arraste">⠿</span><b style="width:22px">' + (i + 1) + '.</b><input class="input" data-f="item" data-i="' + i + '" maxlength="80" value="' + esc(a) + '" placeholder="Item ' + (i + 1) + '">' +
          (q.items.length > 3 ? '<button class="btn ghost icon" data-act="item-rm" data-i="' + i + '">✕</button>' : '') + '</div>';
      }).join('') + '</div>' +
        (q.items.length < 6 ? '<p><button class="btn ghost sm" data-act="item-add">＋ Adicionar item</button></p>' : '') +
        '<p class="muted">No jogo os itens aparecem embaralhados e cada um tem que colocar na ordem.</p></div>';
    }
    $('#ed-main').innerHTML = html;
    if (q.type === 'puzzle') {
      sortable($('#items'), function (from, to) {
        q.items.splice(to, 0, q.items.splice(from, 1)[0]);
        markDirty();
        renderMain();
        renderSide();
      }, '.item-grip');
    }
    renderProblems();
  }

  function renderRight() {
    var q = cur();
    var opts = function (obj, val) {
      return Object.keys(obj).map(function (k) { return '<option value="' + k + '"' + (k === val ? ' selected' : '') + '>' + esc(obj[k].label || obj[k]) + '</option>'; }).join('');
    };
    var times = MQ.TIMES.map(function (t) { return '<option value="' + t + '"' + (t === q.time ? ' selected' : '') + '>' + (t < 60 ? t + ' segundos' : t / 60 + ' minuto' + (t >= 120 ? 's' : '')) + '</option>'; }).join('');
    var html =
      '<button class="btn gold" data-act="save">💾 Salvar' + (dirty ? ' *' : '') + '</button>' +
      '<button class="btn ghost" data-act="back">← Voltar</button>' +
      (editing.id ? '<button class="btn ghost" data-act="play-now">▶ Jogar</button>' : '') +
      '<div class="sec-title">Quiz</div>' +
      '<label class="field"><span>Título</span><input class="input" data-f="title" maxlength="120" value="' + esc(editing.title) + '" placeholder="Ex.: Lição 10 — A fé de Abraão"></label>' +
      '<label class="field"><span>Descrição</span><textarea class="textarea" data-f="desc" maxlength="600" rows="2">' + esc(editing.description) + '</textarea></label>' +
      '<label class="field"><span>Capa</span></label>' +
      (editing.cover ? '<img src="' + esc(editing.cover) + '" style="border-radius:10px;margin-bottom:6px" alt=""><div class="row"><button class="btn ghost sm" data-act="img-upload" data-target="cover">Trocar</button><button class="btn ghost sm" data-act="img-rm" data-target="cover">Remover</button></div>'
        : '<div class="row"><button class="btn ghost sm" data-act="img-upload" data-target="cover">Enviar</button><button class="btn ghost sm" data-act="img-url" data-target="cover">Link</button></div>') +
      '<div class="sec-title">Pergunta ' + (sel + 1) + '</div>' +
      '<label class="field"><span>Tipo</span><select class="select" data-f="type">' + opts(MQ.TYPES, q.type) + '</select></label>' +
      '<label class="field"><span>Tempo para responder</span><select class="select" data-f="time">' + times + '</select></label>' +
      (q.type === 'poll' ? '' : '<label class="field"><span>Pontuação</span><select class="select" data-f="points">' + opts(MQ.POINTS, q.points) + '</select></label>') +
      '<div class="row" style="gap:6px">' +
      '<button class="btn ghost sm" data-act="q-up" title="Mover para cima"' + (sel === 0 ? ' disabled' : '') + '>▲</button>' +
      '<button class="btn ghost sm" data-act="q-down" title="Mover para baixo"' + (sel === editing.questions.length - 1 ? ' disabled' : '') + '>▼</button>' +
      '<button class="btn ghost sm" data-act="q-dup" title="Duplicar">⧉</button>' +
      '<button class="btn ghost sm" data-act="q-del" title="Excluir pergunta"' + (editing.questions.length < 2 ? ' disabled' : '') + '>🗑</button></div>';
    $('#ed-right').innerHTML = html;
    $$('#ed-right .btn').forEach(function (b) { if (b.closest('.row')) b.style.width = 'auto'; });
  }

  function markDirty() {
    if (!dirty) {
      dirty = true;
      var b = $('[data-act=save]');
      if (b) b.textContent = '💾 Salvar *';
    }
  }

  app.addEventListener('input', function (e) {
    if (!editing) return;
    var el = e.target, f = el.dataset.f;
    if (!f) return;
    var q = cur(), i = Number(el.dataset.i);
    switch (f) {
      case 'text': q.text = el.value; break;
      case 'ans': q.answers[i].text = el.value; break;
      case 'acc': q.accepted[i] = el.value; break;
      case 'item': q.items[i] = el.value; break;
      case 'sl': q.slider[el.dataset.k] = el.value === '' ? NaN : Number(el.value); break;
      case 'sl-unit': q.slider.unit = el.value; break;
      case 'title': editing.title = el.value; break;
      case 'desc': editing.description = el.value; break;
      default: return;
    }
    markDirty();
    renderProblems();
    if (f === 'text' || f === 'ans' || f === 'acc' || f === 'item' || f === 'sl') renderSide();
  });

  app.addEventListener('change', function (e) {
    if (!editing) return;
    var el = e.target, f = el.dataset.f, q = cur();
    if (f === 'type' && el.value !== q.type) {
      editing.questions[sel] = newQuestion(el.value, q);
      markDirty();
      return renderEditor();
    }
    if (f === 'time') { q.time = Number(el.value); markDirty(); }
    if (f === 'points') { q.points = el.value; markDirty(); }
  });

  app.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    var act = b.dataset.act;
    if (!editing) return listAction(act, b.dataset.id);
    var q = cur(), i = Number(b.dataset.i), qs = editing.questions;
    switch (act) {
      case 'sel': sel = i; addMenuOpen = false; return renderEditor();
      case 'add-menu': addMenuOpen = !addMenuOpen; return renderSide();
      case 'add':
        qs.splice(sel + 1, 0, newQuestion(b.dataset.type));
        sel++; addMenuOpen = false; markDirty(); renderEditor();
        var t = $('.ed-qtext'); if (t) t.focus();
        return;
      case 'correct': q.answers[i].correct = !q.answers[i].correct; break;
      case 'tf': q.answers.forEach(function (a, k) { a.correct = k === i; }); break;
      case 'ans-add': q.answers.push({ text: '', correct: false }); break;
      case 'ans-rm': q.answers.splice(i, 1); break;
      case 'acc-add': q.accepted.push(''); break;
      case 'acc-rm': q.accepted.splice(i, 1); break;
      case 'item-add': q.items.push(''); break;
      case 'item-rm': q.items.splice(i, 1); break;
      case 'item-up': q.items.splice(i - 1, 0, q.items.splice(i, 1)[0]); break;
      case 'q-up': qs.splice(sel - 1, 0, qs.splice(sel, 1)[0]); sel--; break;
      case 'q-down': qs.splice(sel + 1, 0, qs.splice(sel, 1)[0]); sel++; break;
      case 'q-dup': var c = JSON.parse(JSON.stringify(q)); c.id = Math.random().toString(36).slice(2, 10); qs.splice(sel + 1, 0, c); sel++; break;
      case 'q-del':
        if (!confirm('Excluir a pergunta ' + (sel + 1) + '?')) return;
        qs.splice(sel, 1); break;
      case 'img-upload': imgTarget = b.dataset.target; return $('#file-img').click();
      case 'img-url':
        var url = prompt('Cole o endereço (link) da imagem, começando com https://');
        if (!url) return;
        if (!/^https?:\/\//i.test(url.trim())) return toast('O link precisa começar com http:// ou https://', true);
        setImage(b.dataset.target, url.trim()); return;
      case 'img-rm': setImage(b.dataset.target, ''); return;
      case 'save': return saveQuiz();
      case 'back': location.hash = 'list'; return;
      case 'play-now':
        if (dirty) return toast('Salve antes de jogar.', true);
        return launch(editing.id);
      default: return;
    }
    markDirty();
    renderEditor();
  });

  function setImage(target, src) {
    if (target === 'cover') editing.cover = src;
    else cur().image = src;
    markDirty();
    renderEditor();
  }

  $('#file-img').addEventListener('change', function () {
    var f = this.files[0];
    this.value = '';
    if (!f || !editing) return;
    U.resizeImage(f, imgTarget === 'cover' ? 800 : 1000).then(function (data) { setImage(imgTarget, data); }).catch(fail);
  });

  document.addEventListener('keydown', function (e) {
    if (editing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveQuiz();
    }
  });

  function saveQuiz() {
    if (!editing.title.trim()) {
      toast('Dê um título ao quiz.', true);
      var t = $('[data-f=title]'); if (t) t.focus();
      return;
    }
    var isNew = !editing.id;
    var p = isNew ? api('POST', '/api/quizzes', editing) : api('PUT', '/api/quizzes/' + editing.id, editing);
    p.then(function (saved) {
      editing = saved;
      dirty = false;
      var probs = MQ.quizProblems(saved);
      toast(probs.length ? 'Salvo! (ainda há perguntas incompletas)' : 'Salvo!');
      if (isNew) {
        history.replaceState(null, '', '#edit/' + saved.id);
        lastHash = location.hash;
      }
      renderEditor();
    }).catch(fail);
  }

  /* ---------- Relatórios ---------- */
  function fmtDate(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function showReports() {
    editing = null;
    api('GET', '/api/reports').then(function (list) {
      var html = '<div class="wrap"><div class="row"><h1 class="page">Relatórios</h1></div><p class="muted">Cada jogo concluído gera um relatório com o desempenho de cada participante.</p>';
      if (!list.length) html += '<div class="empty">Nenhum jogo concluído ainda.</div>';
      else {
        html += '<table class="tbl"><thead><tr><th>Data</th><th>Quiz</th><th>Jogadores</th><th>Perguntas</th><th>1º lugar</th></tr></thead><tbody>' +
          list.map(function (r) {
            return '<tr class="click" data-report="' + r.id + '"><td>' + fmtDate(r.playedAt) + '</td><td><b>' + esc(r.quizTitle) + '</b></td><td>' + r.playerCount + '</td><td>' + r.questionCount + '</td><td>🏆 ' + esc(r.winner) + '</td></tr>';
          }).join('') + '</tbody></table>';
      }
      app.innerHTML = html + '</div>';
    }).catch(fail);
  }

  app.addEventListener('click', function (e) {
    var tr = e.target.closest('[data-report]');
    if (tr) location.hash = 'report/' + tr.dataset.report;
  });

  function pct(a, b) { return b ? Math.round((a / b) * 100) : 0; }

  function showReport(id) {
    editing = null;
    api('GET', '/api/reports/' + encodeURIComponent(id)).then(function (r) {
      var nQ = r.questions.length, nP = r.players.length;
      var scorable = r.questions.filter(function (q) { return q.type !== 'poll'; }).length;
      var totalCorrect = r.players.reduce(function (s, p) { return s + p.correct; }, 0);
      var html = '<div class="wrap"><div class="row"><a class="btn ghost sm" href="#reports">← Relatórios</a><span class="spacer"></span>' +
        '<button class="btn sm" id="csv">⬇ Exportar planilha (CSV)</button><button class="btn danger sm" id="del-report">Excluir</button></div>' +
        '<h1 class="page" style="margin-top:16px">' + esc(r.quizTitle) + '</h1><p class="muted">' + fmtDate(r.playedAt) + ' · PIN ' + esc(r.pin) + '</p>' +
        '<div class="stats">' +
        '<div class="stat"><b>' + nP + '</b><span>Jogadores</span></div>' +
        '<div class="stat"><b>' + nQ + '</b><span>Perguntas</span></div>' +
        '<div class="stat"><b>' + pct(totalCorrect, nP * scorable) + '%</b><span>Média de acertos</span></div>' +
        '<div class="stat"><b>🏆 ' + esc(r.players[0] ? r.players[0].name : '—') + '</b><span>1º lugar</span></div></div>';

      html += '<h2>Jogadores</h2><div class="scroll-x"><table class="tbl"><thead><tr><th>#</th><th>Nome</th><th>Pontos</th><th>Acertos</th><th></th></tr></thead><tbody>' +
        r.players.map(function (p) {
          return '<tr><td>' + p.rank + '</td><td><b>' + esc(p.name) + '</b></td><td>' + fmt(p.score) + '</td><td>' + p.correct + ' / ' + scorable + '</td>' +
            '<td><div class="meter"><i style="width:' + pct(p.correct, scorable) + '%"></i></div></td></tr>';
        }).join('') + '</tbody></table></div>';

      html += '<h2>Perguntas</h2><div class="scroll-x"><table class="tbl"><thead><tr><th>#</th><th>Pergunta</th><th>Tipo</th><th>Responderam</th><th>Acertos</th><th></th></tr></thead><tbody>' +
        r.questions.map(function (q, i) {
          var s = q.stats || { answered: 0, correctCount: 0 };
          var poll = q.type === 'poll';
          var hint = pct(s.correctCount, nP) < 35 && !poll ? ' title="Pergunta difícil: vale revisar com a turma"' : '';
          return '<tr' + hint + '><td>' + (i + 1) + '</td><td>' + esc(q.text) + '</td><td>' + esc(MQ.TYPES[q.type].label) + '</td><td>' + s.answered + ' / ' + nP + '</td>' +
            '<td>' + (poll ? '—' : pct(s.correctCount, nP) + '%') + '</td><td>' + (poll ? '' : '<div class="meter"><i style="width:' + pct(s.correctCount, nP) + '%"></i></div>') + '</td></tr>';
        }).join('') + '</tbody></table></div>';

      html += '<h2>Respostas de cada jogador</h2><div class="scroll-x"><table class="tbl"><thead><tr><th>Nome</th>' +
        r.questions.map(function (q, i) { return '<th title="' + esc(q.text) + '">P' + (i + 1) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        r.players.map(function (p) {
          return '<tr><td><b>' + esc(p.name) + '</b></td>' + p.answers.map(function (a) {
            if (!a) return '<td class="muted">—</td>';
            var cls = a.correct === true ? 'ok' : a.correct === false ? 'no' : '';
            return '<td class="' + cls + '" title="' + esc(a.label) + ' · ' + fmt(a.points) + ' pts">' + esc(a.label.length > 14 ? a.label.slice(0, 13) + '…' : a.label) + '</td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table></div></div>';

      app.innerHTML = html;
      $('#csv').addEventListener('click', function () { exportCsv(r); });
      $('#del-report').addEventListener('click', function () {
        if (!confirm('Excluir este relatório?')) return;
        api('DELETE', '/api/reports/' + r.id).then(function () { location.hash = 'reports'; }).catch(fail);
      });
    }).catch(function (e) { fail(e); location.hash = 'reports'; });
  }

  function exportCsv(r) {
    var cell = function (v) { v = String(v == null ? '' : v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var head = ['Posição', 'Nome', 'Pontos', 'Acertos'];
    r.questions.forEach(function (q, i) { head.push('P' + (i + 1) + ' resposta', 'P' + (i + 1) + ' certo?', 'P' + (i + 1) + ' pontos'); });
    var rows = [head];
    r.players.forEach(function (p) {
      var row = [p.rank, p.name, p.score, p.correct];
      p.answers.forEach(function (a) {
        row.push(a ? a.label : '', a ? (a.correct === true ? 'sim' : a.correct === false ? 'não' : '') : '', a ? a.points : 0);
      });
      rows.push(row);
    });
    rows.push([]);
    rows.push(['Pergunta', 'Texto']);
    r.questions.forEach(function (q, i) { rows.push(['P' + (i + 1), q.text]); });
    var csv = '﻿' + rows.map(function (row) { return row.map(cell).join(';'); }).join('\r\n');
    download(fileName(r.quizTitle) + '-' + r.playedAt.slice(0, 10) + '.csv', csv, 'text/csv;charset=utf-8');
  }

  /* ---------- Início ---------- */
  fetch('/api/config').then(function (r) { return r.json(); }).then(function (c) {
    config = c;
    if (c.authRequired && !token) return showLogin();
    $('#logout').hidden = !c.authRequired;
    route();
  }).catch(function () { app.innerHTML = '<div class="wrap"><p class="err">Não foi possível falar com o servidor.</p></div>'; });
})();
