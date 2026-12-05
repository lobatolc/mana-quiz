/* Senha opcional do painel. Defina a variável de ambiente ADMIN_PASSWORD para ativar. */
const crypto = require('crypto');

const PASSWORD = process.env.ADMIN_PASSWORD || '';
const TOKEN = PASSWORD ? crypto.createHmac('sha256', PASSWORD).update('mana-quiz-admin').digest('hex') : 'open';

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = {
  required: () => !!PASSWORD,
  login: (password) => (!PASSWORD || safeEqual(password || '', PASSWORD) ? TOKEN : null),
  check: (token) => !PASSWORD || safeEqual(token || '', TOKEN)
};
