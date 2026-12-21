export type MotivationalQuote = {
  text: string;
  author: string;
};

export const MOTIVATIONAL_QUOTES: readonly MotivationalQuote[] = [
  {
    text: "Nós somos aquilo que fazemos repetidamente. A excelência, portanto, não é um ato, mas um hábito.",
    author: "Aristóteles",
  },
  {
    text: "Não é porque as coisas são difíceis que não ousamos; é porque não ousamos que elas são difíceis.",
    author: "Sêneca",
  },
  {
    text: "A disciplina é a ponte entre metas e realizações.",
    author: "Jim Rohn",
  },
  {
    text: "Sempre parece impossível até que seja feito.",
    author: "Nelson Mandela",
  },
  {
    text: "O sucesso é a soma de pequenos esforços repetidos dia após dia.",
    author: "Robert Collier",
  },
  {
    text: "Não importa o quão devagar você vá, desde que não pare.",
    author: "Confúcio",
  },
  {
    text: "A persistência é o caminho do êxito.",
    author: "Charles Chaplin",
  },
  {
    text: "Recria tua vida, sempre, sempre. Remove pedras e planta roseiras e faz doces. Recomeça.",
    author: "Cora Coralina",
  },
  {
    text: "O correr da vida embrulha tudo. A vida é assim: esquenta e esfria, aperta e daí afrouxa, sossega e depois desinquieta. O que ela quer da gente é coragem.",
    author: "Guimarães Rosa",
  },
  {
    text: "Ninguém ignora tudo. Ninguém sabe tudo. Todos nós sabemos alguma coisa. Todos nós ignoramos alguma coisa. Por isso aprendemos sempre.",
    author: "Paulo Freire",
  },
  {
    text: "Você tem poder sobre sua mente, não sobre eventos externos. Perceba isso e encontrará força.",
    author: "Marco Aurélio",
  },
  {
    text: "Nada na vida deve ser temido, somente compreendido. Agora é hora de compreender mais para temer menos.",
    author: "Marie Curie",
  },
  {
    text: "O gênio é 1% inspiração e 99% transpiração.",
    author: "Thomas Edison",
  },
  {
    text: "A educação é a arma mais poderosa que você pode usar para mudar o mundo.",
    author: "Nelson Mandela",
  },
  {
    text: "A mente que se abre a uma nova ideia jamais voltará ao seu tamanho original.",
    author: "Albert Einstein",
  },
  {
    text: "Não tema crescer lentamente; tema apenas permanecer parado.",
    author: "Provérbio chinês",
  },
  {
    text: "Primeiro diga a si mesmo o que você seria; e então faça o que tem que fazer.",
    author: "Epicteto",
  },
  {
    text: "O segredo de progredir é começar.",
    author: "Mark Twain",
  },
  {
    text: "Grandes obras são executadas não pela força, mas pela perseverança.",
    author: "Samuel Johnson",
  },
  {
    text: "Não é a carga que o derruba, mas a maneira como você a carrega.",
    author: "Lou Holtz",
  },
  {
    text: "O aprendizado nunca esgota a mente.",
    author: "Leonardo da Vinci",
  },
  {
    text: "A coragem não é a ausência do medo, mas o triunfo sobre ele.",
    author: "Nelson Mandela",
  },
  {
    text: "Cada dia é uma nova oportunidade para construir a aprovação que você deseja.",
    author: "CursouCon",
  },
  {
    text: "A constância vence o talento quando o talento não tem constância.",
    author: "Provérbio popular",
  },
];

export function getDailyQuote(dateKey: string, offset = 0): MotivationalQuote {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i += 1) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  const count = MOTIVATIONAL_QUOTES.length;
  const normalizedOffset = ((offset % count) + count) % count;
  const index = (hash + normalizedOffset) % count;
  return MOTIVATIONAL_QUOTES[index];
}
