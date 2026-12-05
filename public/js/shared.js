/* Código compartilhado entre o servidor (Node) e o navegador. */
(function (root) {
  'use strict';

  var TYPES = {
    quiz: { label: 'Múltipla escolha', icon: '☰' },
    truefalse: { label: 'Verdadeiro ou falso', icon: '◐' },
    type: { label: 'Digite a resposta', icon: '⌨' },
    slider: { label: 'Escala numérica', icon: '⇔' },
    puzzle: { label: 'Colocar em ordem', icon: '⇅' },
    poll: { label: 'Enquete (sem pontos)', icon: '▥' }
  };

  var TIMES = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240];

  var POINTS = {
    standard: 'Pontos normais',
    double: 'Pontos em dobro',
    none: 'Sem pontos'
  };

  function str(v, max) {
    return String(v == null ? '' : v).slice(0, max || 500);
  }
  function num(v, def) {
    var n = Number(v);
    return isFinite(n) ? n : def;
  }

  /* Normaliza um quiz vindo do cliente: tipos e tamanhos corretos, sem campos estranhos. */
  function sanitizeQuiz(input) {
    input = input && typeof input === 'object' ? input : {};
    var qs = Array.isArray(input.questions) ? input.questions.slice(0, 200) : [];
    return {
      id: str(input.id, 40),
      title: str(input.title, 120).trim() || 'Quiz sem título',
      description: str(input.description, 600),
      cover: sanitizeImage(input.cover),
      questions: qs.map(sanitizeQuestion)
    };
  }

  function sanitizeImage(v) {
    v = str(v, 3000000);
    if (/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(v)) return v;
    if (/^https?:\/\//i.test(v)) return v.slice(0, 2000);
    return '';
  }

  function sanitizeQuestion(q) {
    q = q && typeof q === 'object' ? q : {};
    var type = TYPES[q.type] ? q.type : 'quiz';
    var out = {
      id: str(q.id, 40) || Math.random().toString(36).slice(2, 10),
      type: type,
      text: str(q.text, 300),
      image: sanitizeImage(q.image),
      time: TIMES.indexOf(Number(q.time)) >= 0 ? Number(q.time) : 20,
      points: POINTS[q.points] ? q.points : 'standard'
    };
    if (type === 'poll') out.points = 'none';
    if (type === 'quiz' || type === 'poll' || type === 'truefalse') {
      var ans = Array.isArray(q.answers) ? q.answers.slice(0, 6) : [];
      out.answers = ans.map(function (a) {
        a = a || {};
        return { text: str(a.text, 120), correct: type === 'poll' ? false : !!a.correct };
      });
      if (type === 'truefalse') {
        var trueCorrect = out.answers[0] ? !!out.answers[0].correct : true;
        out.answers = [
          { text: 'Verdadeiro', correct: trueCorrect },
          { text: 'Falso', correct: !trueCorrect }
        ];
      }
    }
    if (type === 'type') {
      out.accepted = (Array.isArray(q.accepted) ? q.accepted : []).slice(0, 6).map(function (a) {
        return str(a, 40);
      });
    }
    if (type === 'slider') {
      var s = q.slider || {};
      out.slider = {
        min: num(s.min, 0),
        max: num(s.max, 100),
        step: num(s.step, 1),
        correct: num(s.correct, 50),
        tolerance: Math.max(0, num(s.tolerance, 0)),
        unit: str(s.unit, 12)
      };
    }
    if (type === 'puzzle') {
      out.items = (Array.isArray(q.items) ? q.items : []).slice(0, 6).map(function (a) {
        return str(a, 80);
      });
    }
    return out;
  }

  /* Lista de problemas que impedem uma pergunta de ser jogada. */
  function questionProblems(q) {
    var p = [];
    if (!String(q.text || '').trim()) p.push('A pergunta está sem texto.');
    if (q.type === 'quiz' || q.type === 'poll') {
      var filled = (q.answers || []).filter(function (a) { return String(a.text).trim(); });
      if (filled.length < 2) p.push('Preencha pelo menos 2 respostas.');
      if ((q.answers || []).some(function (a) { return !String(a.text).trim(); }))
        p.push('Há respostas em branco (apague-as ou preencha).');
      if (q.type === 'quiz' && !(q.answers || []).some(function (a) { return a.correct && String(a.text).trim(); }))
        p.push('Marque pelo menos uma resposta correta.');
    }
    if (q.type === 'type') {
      var acc = (q.accepted || []).filter(function (a) { return String(a).trim(); });
      if (!acc.length) p.push('Informe pelo menos uma resposta aceita.');
    }
    if (q.type === 'slider') {
      var s = q.slider || {};
      if (!(s.min < s.max)) p.push('O mínimo precisa ser menor que o máximo.');
      if (!(s.step > 0)) p.push('O passo precisa ser maior que zero.');
      else if ((s.max - s.min) / s.step > 10000) p.push('Intervalo grande demais para esse passo.');
      if (s.correct < s.min || s.correct > s.max) p.push('A resposta correta precisa estar entre o mínimo e o máximo.');
    }
    if (q.type === 'puzzle') {
      var items = q.items || [];
      if (items.length < 3) p.push('Use pelo menos 3 itens.');
      if (items.some(function (a) { return !String(a).trim(); })) p.push('Há itens em branco.');
    }
    return p;
  }

  function quizProblems(quiz) {
    var out = [];
    if (!quiz.questions || !quiz.questions.length) out.push({ index: -1, problems: ['O quiz não tem perguntas.'] });
    (quiz.questions || []).forEach(function (q, i) {
      var p = questionProblems(q);
      if (p.length) out.push({ index: i, problems: p });
    });
    return out;
  }

  /* Normaliza texto para comparar respostas digitadas (sem acento, sem maiúsculas). */
  function normText(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* Momentos (ms) da revelação do pódio, iguais no telão e no celular. */
  var PODIUM_TIMES = { third: 2400, second: 4200, first: 8000, rest: 9800 };

  var api = {
    PODIUM_TIMES: PODIUM_TIMES,
    TYPES: TYPES,
    TIMES: TIMES,
    POINTS: POINTS,
    sanitizeQuiz: sanitizeQuiz,
    sanitizeQuestion: sanitizeQuestion,
    questionProblems: questionProblems,
    quizProblems: quizProblems,
    normText: normText
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MQ = api;
})(this);
