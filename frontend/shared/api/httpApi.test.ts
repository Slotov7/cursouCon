import { afterEach, describe, expect, it, vi } from "vitest";
import { EXAMPLE_QUESTIONS_JSON } from "../../features/practice/jsonImportPrompt";
import { parseSubject } from "../desktop/contracts";
import { HttpApiError, httpApi, httpRequest, resolveApiBaseUrl } from "./httpApi";
import { getRuntimeMode, isWebRuntime } from "./runtime";

describe("shared/api runtime & httpApi", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sempre opera em modo web/PWA e resolve baseUrl same-origin por padrão", () => {
    expect(getRuntimeMode()).toBe("web");
    expect(isWebRuntime()).toBe(true);
    expect(resolveApiBaseUrl("", false)).toBe("");
    expect(resolveApiBaseUrl("", true)).toBe("");
    expect(resolveApiBaseUrl("https://api.cursoucon.app", false)).toBe("https://api.cursoucon.app");
  });

  it("trata resposta HTML 502 não-JSON com HttpApiError legível", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("<html><body>502 Bad Gateway</body></html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      }),
    );

    await expect(httpRequest("/api/health")).rejects.toMatchObject({
      name: "HttpApiError",
      status: 502,
    });
  });

  it("getCurrentUser retorna null em 401 mas propaga erro em 503", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401 }),
    );
    await expect(httpApi.getCurrentUser()).resolves.toBeNull();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Service Unavailable", { status: 503 }),
    );
    await expect(httpApi.getCurrentUser()).rejects.toBeInstanceOf(HttpApiError);
  });

  it("retorna undefined para HTTP 204 e usa credentials include", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(null, { status: 204 }),
    );

    const result = await httpRequest<void>("/api/auth/logout", { method: "POST" });
    expect(result).toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/api/auth/logout"),
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("envia taskStatus, pausedSeconds, category e stopPoint no finishStudySession", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ session: { id: "s1" }, xpGranted: 30, review: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const res = await httpApi.finishStudySession({
      sessionId: "s1",
      effectiveSeconds: 1800,
      pausedSeconds: 120,
      taskStatus: "completed",
      difficulty: null,
      category: "Questões",
      stopPoint: "Q. 45",
      reviewOn: "2026-12-31",
      summaryMarkdown: "Resumo",
      nextSteps: "Revisar art. 5º",
    });

    expect(res.xpGranted).toBe(30);
    const [, init] = fetchSpy.mock.calls[0] ?? [];
    const sent = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(sent.taskStatus).toBe("completed");
    expect(sent.pausedSeconds).toBe(120);
    expect(sent.category).toBe("Questões");
    expect(sent.stopPoint).toBe("Q. 45");
    expect(sent.nextSteps).toBe("Revisar art. 5º");
  });

  it("parseSubject preserva reviewDone e questionsDone", () => {
    const parsed = parseSubject({
      id: "subj-1",
      preparationId: "prep-1",
      parentId: null,
      name: "Direito Administrativo",
      position: 0,
      priority: 1,
      studyStatus: "in_progress",
      examWeight: 2,
      reviewDone: true,
      questionsDone: false,
    });
    expect(parsed.reviewDone).toBe(true);
    expect(parsed.questionsDone).toBe(false);
  });

  it("previewQuestionImportText valida lote JSON no modo Web", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ preparations: [], subjects: [], subjectCoverage: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const preview = await httpApi.previewQuestionImportText(
      JSON.stringify([
        {
          statementMarkdown: "A Constituição de 1988 adotou a forma federativa.",
          questionType: "true_false",
          options: [
            { key: "C", text: "Certo" },
            { key: "E", text: "Errado" },
          ],
          answerKey: "C",
        },
        {
          statementMarkdown: "Questão com gabarito inválido",
          questionType: "true_false",
          options: [
            { key: "C", text: "Certo" },
            { key: "E", text: "Errado" },
          ],
          answerKey: "Z",
        },
      ]),
    );

    expect(preview.total).toBe(2);
    expect(preview.valid).toBe(1);
    expect(preview.invalid).toBe(1);
    expect(preview.items.map((item) => item.index)).toEqual([0, 1]);
  });

  it("previewQuestionImportText aceita EXAMPLE_QUESTIONS_JSON com fence Markdown, true/false normalizado e unmatchedSubjects", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ preparations: [], subjects: [], subjectCoverage: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const preview = await httpApi.previewQuestionImportText(`\`\`\`json\n${EXAMPLE_QUESTIONS_JSON}\n\`\`\``);
    expect(preview.total).toBeGreaterThanOrEqual(2);
    expect(preview.valid).toBe(preview.total);
    expect(preview.invalid).toBe(0);
    // Verifica preservação de índices únicos (sem React duplicate key)
    const uniqueIndexes = new Set(preview.items.map((item) => item.index));
    expect(uniqueIndexes.size).toBe(preview.items.length);
    // Questão certo_errado deve normalizar answerKey para "true" (compatível com PracticeView)
    const trueFalseItem = preview.items.find((item) => item.questionType === "true_false");
    expect(trueFalseItem?.answerKey).toBe("true");
    // Sem assunto cadastrado no plano, não pode fingir vínculo resolvido
    expect(preview.unmatchedSubjects.length).toBeGreaterThan(0);
    expect(trueFalseItem?.resolvedSubjectName).toBeNull();
  });

  it("previewQuestionImportText aceita JSON nativo true/false e contabiliza missingAnswerKey com requireAnswerKey=true", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ preparations: [], subjects: [], subjectCoverage: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const preview = await httpApi.previewQuestionImportText(
      JSON.stringify([
        {
          statementMarkdown: "Item nativo certo/errado",
          questionType: "true_false",
          options: [
            { key: "true", text: "Certo" },
            { key: "false", text: "Errado" },
          ],
          answerKey: "true",
        },
        {
          statementMarkdown: "Item sem gabarito",
          questionType: "true_false",
          options: [
            { key: "true", text: "Certo" },
            { key: "false", text: "Errado" },
          ],
          answerKey: null,
        },
      ]),
      { requireAnswerKey: true },
    );

    expect(preview.valid).toBe(1);
    expect(preview.invalid).toBe(1);
    expect(preview.missingAnswerKey).toBe(1);
  });

  it("importQuestionsText resolve assunto por nome normalizado e envia subjectId no batch", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            preparations: [],
            subjects: [
              {
                id: "subj-pt",
                preparationId: "prep-1",
                parentId: null,
                name: "Língua Portuguesa",
                position: 0,
                priority: 1,
                studyStatus: "in_progress",
                examWeight: 1,
              },
            ],
            subjectCoverage: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ id: "q-1" }]), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const result = await httpApi.importQuestionsText(
      JSON.stringify({
        questoes: [
          {
            tipo: "certo_errado",
            assunto: "lingua portuguesa",
            enunciado: "A crase é obrigatória antes de verbo.",
            gabarito: "Errado",
          },
        ],
      }),
      "hash",
    );

    expect(result.imported).toBe(1);
    const batchCall = fetchSpy.mock.calls[1];
    const sent = JSON.parse(String(batchCall?.[1]?.body)) as {
      questions: Array<{ subjectId: string | null; answerKey: string | null }>;
    };
    expect(sent.questions[0]?.subjectId).toBe("subj-pt");
    expect(sent.questions[0]?.answerKey).toBe("false");
  });

  it("reviewFlashcard e answerDiscursiveQuestion não enviam id/questionId no body (forbidNonWhitelisted)", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "fc-1" }), { status: 200, headers: { "Content-Type": "application/json" } }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ question: null, attempt: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    await httpApi.reviewFlashcard({
      id: "fc-1",
      rating: "good",
      today: "2026-12-30",
      operationId: "op-1",
    });
    const flashcardBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect("id" in flashcardBody).toBe(false);
    expect(flashcardBody.operationId).toBe("op-1");

    await httpApi.answerDiscursiveQuestion({
      questionId: "dq-1",
      responseMarkdown: "Resposta teste",
      selfAssessment: "strong",
      elapsedSeconds: 120,
    });
    const discursiveBody = JSON.parse(String(fetchSpy.mock.calls[1]?.[1]?.body)) as Record<string, unknown>;
    expect("questionId" in discursiveBody).toBe(false);
    expect(discursiveBody.selfAssessment).toBe("strong");
  });

  it("importQuestionsText resolve textoId (textos compartilhados) e textoApoio em supportTextMarkdown", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ preparations: [], subjects: [], subjectCoverage: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ id: "q-1" }, { id: "q-2" }]), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      );

    await httpApi.importQuestionsText(
      JSON.stringify({
        textos: [{ id: "T1", titulo: "Texto I", conteudo: "Parágrafo base." }],
        questoes: [
          {
            tipo: "certo_errado",
            textoId: "T1",
            enunciado: "Item sobre o texto I.",
            gabarito: "Certo",
          },
          {
            tipo: "certo_errado",
            textoApoio: "Texto exclusivo da questão 2.",
            enunciado: "Item sobre o texto 2.",
            gabarito: "Errado",
          },
        ],
      }),
      "prova-teste.json",
    );

    const batchBody = JSON.parse(String(fetchSpy.mock.calls[1]?.[1]?.body)) as {
      questions: Array<{ supportTextMarkdown?: string | null }>;
    };
    expect(batchBody.questions[0]?.supportTextMarkdown).toBe("**Texto I**\n\nParágrafo base.");
    expect(batchBody.questions[1]?.supportTextMarkdown).toBe("Texto exclusivo da questão 2.");
  });
});
