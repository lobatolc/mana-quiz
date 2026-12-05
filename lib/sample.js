/* Quiz de exemplo criado na primeira execução. */
module.exports = {
  title: 'Exemplo: Conhecimentos Bíblicos',
  description: 'Um quiz de demonstração com todos os tipos de pergunta. Edite ou apague à vontade.',
  questions: [
    {
      type: 'quiz',
      text: 'Quantos livros tem a Bíblia?',
      time: 20,
      points: 'standard',
      answers: [
        { text: '66', correct: true },
        { text: '73', correct: false },
        { text: '39', correct: false },
        { text: '27', correct: false }
      ]
    },
    {
      type: 'truefalse',
      text: 'Deus abençoou e santificou o sétimo dia logo na Criação (Gênesis 2:3).',
      time: 15,
      points: 'standard',
      answers: [
        { text: 'Verdadeiro', correct: true },
        { text: 'Falso', correct: false }
      ]
    },
    {
      type: 'type',
      text: 'Quem foi lançado na cova dos leões e saiu ileso?',
      time: 30,
      points: 'standard',
      accepted: ['Daniel']
    },
    {
      type: 'quiz',
      text: 'Na estátua do sonho de Nabucodonosor (Daniel 2), de que era feita a cabeça?',
      time: 20,
      points: 'double',
      answers: [
        { text: 'Prata', correct: false },
        { text: 'Ouro', correct: true },
        { text: 'Bronze', correct: false },
        { text: 'Ferro', correct: false }
      ]
    },
    {
      type: 'puzzle',
      text: 'Coloque os primeiros livros da Bíblia na ordem certa.',
      time: 45,
      points: 'standard',
      items: ['Gênesis', 'Êxodo', 'Levítico', 'Números']
    },
    {
      type: 'slider',
      text: 'Quantos anos viveu Matusalém?',
      time: 30,
      points: 'standard',
      slider: { min: 800, max: 1000, step: 1, correct: 969, tolerance: 5, unit: 'anos' }
    },
    {
      type: 'quiz',
      text: 'Quais destes estavam entre os doze discípulos de Jesus?',
      time: 20,
      points: 'standard',
      answers: [
        { text: 'Pedro', correct: true },
        { text: 'Paulo', correct: false },
        { text: 'André', correct: true },
        { text: 'Barnabé', correct: false }
      ]
    },
    {
      type: 'poll',
      text: 'Qual é o seu momento favorito do sábado?',
      time: 20,
      points: 'none',
      answers: [
        { text: 'Escola Sabatina', correct: false },
        { text: 'Culto divino', correct: false },
        { text: 'Almoço com os irmãos', correct: false },
        { text: 'Pôr do sol', correct: false }
      ]
    }
  ]
};
