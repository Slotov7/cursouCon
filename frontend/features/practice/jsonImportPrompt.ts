export const EXAMPLE_QUESTIONS_JSON = JSON.stringify(
  {
    banca: "FGV",
    orgao: "Tribunal de Contas",
    cargo: "Analista",
    ano: 2025,
    questoes: [
      {
        numero: 1,
        tipo: "multipla_escolha",
        assunto: "Língua Portuguesa",
        tema: "Crase",
        enunciado: "Assinale a alternativa em que o emprego do sinal indicativo de crase está correto.",
        alternativas: {
          A: "Entregou o relatório à diretoria.",
          B: "Passou à estudar todos os dias.",
          C: "Refiro-me à você.",
          D: "Saiu à pé do trabalho.",
        },
        gabarito: "A",
        comentario: "Usa-se crase antes de substantivo feminino determinado pelo artigo 'a'.",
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
    '4. Preserve enunciados completos em Markdown (use crase para código e tabelas Markdown quando necessário) e adicione um "comentario" curto explicando o gabarito.',
    "",
    "Modelo esperado:",
    "```json",
    EXAMPLE_QUESTIONS_JSON,
    "```",
  ].join("\n");
}
