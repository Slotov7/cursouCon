export const EXAMPLE_QUESTIONS_JSON = JSON.stringify(
  {
    banca: "FGV",
    orgao: "Tribunal de Contas",
    cargo: "Analista",
    ano: 2025,
    textos: [
      {
        id: "T1",
        titulo: "Texto I — Leitura e interpretação",
        conteudo:
          "A clareza na comunicação institucional não depende apenas do domínio gramatical, mas da capacidade de organizar ideias de modo objetivo para o leitor.",
      },
    ],
    questoes: [
      {
        numero: 1,
        tipo: "multipla_escolha",
        assunto: "Língua Portuguesa",
        tema: "Interpretação de Texto",
        textoId: "T1",
        enunciado: "De acordo com o Texto I, a clareza na comunicação institucional exige:",
        alternativas: {
          A: "Apenas domínio rigoroso das regras gramaticais.",
          B: "Organização objetiva das ideias aliada ao domínio gramatical.",
          C: "Uso exclusivo de linguagem técnica e rebuscada.",
          D: "Redução de parágrafos independentemente do público leitor.",
        },
        gabarito: "B",
        comentario: "O texto afirma que a clareza não depende apenas da gramática, mas também da organização objetiva das ideias.",
      },
      {
        numero: 2,
        tipo: "certo_errado",
        assunto: "Direito Constitucional",
        tema: "Direitos Fundamentais",
        enunciado: "A casa é asilo inviolável do indivíduo, ninguém nela podendo penetrar sem consentimento do morador, salvo em caso de flagrante delito ou desastre, ou para prestar socorro, ou, durante o dia, por determinação judicial.",
        gabarito: "Certo",
        comentario: "Texto literal do art. 5º, inciso XI, da Constituição Federal.",
      },
    ],
  },
  null,
  2,
);

export function buildAiExtractionPrompt(subjectNames: string[]): string {
  const uniqueSubjects = Array.from(
    new Set(subjectNames.map((name) => name.trim()).filter(Boolean)),
  );
  const subjectsBlock =
    uniqueSubjects.length > 0
      ? `\nUse EXATAMENTE um destes nomes no campo "assunto" quando corresponder à matéria da questão:\n${uniqueSubjects.map((name) => `- ${name}`).join("\n")}\n`
      : `\nPreencha o campo "assunto" com o nome da disciplina/assunto da questão.\n`;

  return [
    "Extraia as questões do PDF desta prova (e associe o gabarito oficial) retornando APENAS um JSON válido, sem texto fora do JSON.",
    subjectsBlock.trim(),
    "Regras obrigatórias:",
    '1. Toda questão DEVE incluir o campo "gabarito" preenchido ("A", "B", "C", "D" ou "E" para multipla_escolha; "Certo" ou "Errado" para certo_errado). Não omita o gabarito.',
    '2. Em "tipo", use "multipla_escolha" ou "certo_errado".',
    '3. Em "alternativas", inclua apenas as letras existentes (A-E) para "multipla_escolha". Para "certo_errado", omita "alternativas".',
    '4. Para questões de interpretação de texto ou com texto-base compartilhado entre várias questões, coloque o texto completo no array "textos" (com "id", "titulo" e "conteudo") e referencie-o com "textoId" em cada questão ligada a ele — NÃO repita o texto longo dentro de "enunciado". Se o texto for exclusivo de uma única questão, você pode usar "textoApoio" diretamente na questão.',
    '5. Preserve enunciados completos em Markdown (use crase para código e tabelas Markdown quando necessário) e adicione um "comentario" curto explicando o gabarito.',
    "",
    "Modelo esperado:",
    "```json",
    EXAMPLE_QUESTIONS_JSON,
    "```",
  ].join("\n");
}
