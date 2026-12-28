// =====================================================================
// TENNOVA CHALLENGE — configuração
// Este é o único ficheiro que precisas de editar.
// =====================================================================

export const CONFIG = {
  // Supabase → botão "Connect" (ou Project Settings → API Keys)
  SUPABASE_URL: 'https://eozeoavtjqeloegddnvo.supabase.co',            // ex.: https://abcdefgh.supabase.co
  SUPABASE_ANON_KEY: 'sb_publishable_bvO3Xe8eRlR6KazIRvXAoA_trlZS3xi',   // a "Publishable key" (sb_publishable_...). NUNCA a "Secret key" (sb_secret_...)

  CLUB_NAME: 'Clube da Praia',
  CLUB_CITY: 'Póvoa de Varzim',

  // Turmas que aparecem no registo e nos filtros
  // Cada atleta pode escolher várias (quem treina com mais do que um treinador).
  // "Outra / sem turma" tem de ficar sempre em último lugar.
  TURMAS: ['Turmas da Valéria', 'Turmas do Gonçalo (sábado)', 'Turmas do Frank', 'Outra / sem turma'],

  // Campos disponíveis para marcar jogos
  CAMPOS: ['Campo Indoor 1', 'Campo Indoor 2', 'Campo Outdoor 1', 'Campo Outdoor 2', 'A combinar'],

  // Mínimo de jogos confirmados no mês para entrar no sorteio
  RAFFLE_MIN_GAMES: 30, // jogos no ano para entrar no sorteio do pack de bolas

  // Desafio semanal extra (jogos confirmados com atletas de outra turma, de segunda a domingo)
  WEEKLY_CHALLENGE: { text: 'Joga 2 vezes com atletas de outra turma', goal: 2 },

  // Divisões / categorias (pelo nível de cada atleta, que muda com os resultados).
  // `start` = nível com que entra quem escolhe esta categoria ao criar conta.
  LEAGUES: [
    { name: 'Elite',      desc: 'Joga torneios e competições',          min: 5.0, start: 5.5, color: '#FFB38A', bg: '#3A2618' },
    { name: 'Competição', desc: 'Joga sets completos com serviço regular', min: 4.0, start: 4.5, color: '#8AB8FF', bg: '#182A44' },
    { name: 'Intermédio', desc: 'Mantém trocas de bola e joga pontos',  min: 3.0, start: 3.5, color: '#9BE08A', bg: '#1A3318' },
    { name: 'Iniciante',  desc: 'Ainda está a aprender as pancadas',    min: 0,   start: 2.5, color: '#D5DDD7', bg: '#2A302B' },
  ],
  // Três prémios, todos anuais (entregues no fim da época, a 31 de dezembro)
  PRIZES: [
    { when: 'Ano', title: 'Aula particular grátis',    desc: 'Jogador do ano: mais jogos confirmados no ano' },
    { when: 'Ano', title: 'Medalha TENNOVA CHALLENGE', desc: '1.º do ranking de pontos a 31 de dezembro' },
    { when: 'Ano', title: 'Pack de bolas',             desc: 'Sorteio no fim do ano entre quem fizer pelo menos 30 jogos' },
  ],
};
