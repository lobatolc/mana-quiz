/*
 * Armazenamento dos quizzes e relatórios.
 * - Sem configuração: arquivos JSON na pasta data/ (bom para rodar no próprio computador).
 * - Com MONGODB_URI: banco MongoDB (necessário em hospedagens grátis que apagam os arquivos, como o Render).
 * Os dados ficam em memória; cada alteração é gravada no disco/banco em seguida.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sanitizeQuiz } = require('../public/js/shared.js');
const sample = require('./sample');

const MAX_REPORTS = 500;
const newId = () => crypto.randomBytes(6).toString('hex');

let quizzes = [];
let reports = [];
let backend = null;

/* ---------- Arquivos JSON ---------- */
function fileBackend() {
  const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
  const QUIZ_FILE = path.join(dir, 'quizzes.json');
  const REPORT_FILE = path.join(dir, 'reports.json');
  const load = (file) => {
    try {
      const v = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(v) ? v : null;
    } catch (e) {
      if (e.code !== 'ENOENT') console.error('Erro lendo', file, e.message);
      return null;
    }
  };
  const save = (file, data) => {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
  };
  return {
    name: 'arquivos em ' + dir,
    async load() {
      fs.mkdirSync(dir, { recursive: true });
      return { quizzes: load(QUIZ_FILE), reports: load(REPORT_FILE) || [] };
    },
    saveQuiz: () => save(QUIZ_FILE, quizzes),
    deleteQuiz: () => save(QUIZ_FILE, quizzes),
    saveReport: () => save(REPORT_FILE, reports),
    deleteReports: () => save(REPORT_FILE, reports)
  };
}

/* ---------- MongoDB ---------- */
function mongoBackend(uri) {
  const { MongoClient } = require('mongodb');
  const client = new MongoClient(uri);
  let qc, rc;
  // grava em fila, na ordem em que as alterações aconteceram
  let queue = Promise.resolve();
  const enqueue = (fn) => {
    queue = queue.then(fn).catch((e) => console.error('Erro gravando no MongoDB:', e.message));
  };
  const strip = ({ _id, ...doc }) => doc;
  return {
    name: 'MongoDB',
    async load() {
      await client.connect();
      const db = client.db(process.env.MONGODB_DB || 'manaquiz');
      qc = db.collection('quizzes');
      rc = db.collection('reports');
      const qs = (await qc.find().toArray()).map(strip);
      const meta = await db.collection('meta').findOneAndUpdate({ _id: 'seeded' }, { $setOnInsert: { at: new Date() } }, { upsert: true, returnDocument: 'before' });
      const rs = (await rc.find().sort({ playedAt: 1 }).toArray()).map(strip);
      return { quizzes: qs.length || meta ? qs : null, reports: rs };
    },
    saveQuiz: (q) => enqueue(() => qc.replaceOne({ _id: q.id }, { _id: q.id, ...q }, { upsert: true })),
    deleteQuiz: (id) => enqueue(() => qc.deleteOne({ _id: id })),
    saveReport: (r) => enqueue(() => rc.replaceOne({ _id: r.id }, { _id: r.id, ...r }, { upsert: true })),
    deleteReports: (ids) => enqueue(() => rc.deleteMany({ _id: { $in: ids } }))
  };
}

function summary(q) {
  return {
    id: q.id,
    title: q.title,
    description: q.description,
    cover: q.cover,
    questionCount: q.questions.length,
    createdAt: q.createdAt,
    updatedAt: q.updatedAt
  };
}

function createQuiz(input) {
  const now = new Date().toISOString();
  const quiz = { ...sanitizeQuiz(input), id: newId(), createdAt: now, updatedAt: now };
  quizzes.push(quiz);
  backend.saveQuiz(quiz);
  return quiz;
}

module.exports = {
  /* Carrega os dados; chame antes de iniciar o servidor. */
  async init() {
    // tolera espaços e aspas colados junto com o endereço
    const uri = String(process.env.MONGODB_URI || '').trim().replace(/^["']+|["']+$/g, '').trim();
    backend = uri ? mongoBackend(uri) : fileBackend();
    const data = await backend.load();
    reports = data.reports;
    if (data.quizzes) quizzes = data.quizzes;
    else createQuiz(sample); // primeira execução: cria o quiz de exemplo
    return backend.name;
  },

  listQuizzes: () => quizzes.map(summary).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)),
  getQuiz: (id) => quizzes.find((q) => q.id === id) || null,
  createQuiz,

  updateQuiz(id, input) {
    const i = quizzes.findIndex((q) => q.id === id);
    if (i < 0) return null;
    const quiz = { ...sanitizeQuiz(input), id, createdAt: quizzes[i].createdAt, updatedAt: new Date().toISOString() };
    quizzes[i] = quiz;
    backend.saveQuiz(quiz);
    return quiz;
  },

  deleteQuiz(id) {
    const before = quizzes.length;
    quizzes = quizzes.filter((q) => q.id !== id);
    if (quizzes.length === before) return false;
    backend.deleteQuiz(id);
    return true;
  },

  listReports: () =>
    reports
      .map((r) => ({ id: r.id, quizTitle: r.quizTitle, playedAt: r.playedAt, playerCount: r.players.length, questionCount: r.questions.length, winner: r.players[0] ? r.players[0].name : '' }))
      .sort((a, b) => (a.playedAt < b.playedAt ? 1 : -1)),
  getReport: (id) => reports.find((r) => r.id === id) || null,

  addReport(report) {
    report.id = newId();
    reports.push(report);
    backend.saveReport(report);
    if (reports.length > MAX_REPORTS) {
      const old = reports.slice(0, reports.length - MAX_REPORTS);
      reports = reports.slice(-MAX_REPORTS);
      backend.deleteReports(old.map((r) => r.id));
    }
    return report.id;
  },

  deleteReport(id) {
    const before = reports.length;
    reports = reports.filter((r) => r.id !== id);
    if (reports.length === before) return false;
    backend.deleteReports([id]);
    return true;
  }
};
