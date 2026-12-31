import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { FiCheck, FiCode, FiCopy, FiDownload, FiFileText, FiUpload, FiX } from "react-icons/fi";
import { toast } from "sonner";
import {
  createPreparation,
  createSubject,
  getDesktopErrorMessage,
  savePreparationExamConfig,
} from "../../shared/api";
import type { PreparationSummary, SubjectSummary } from "../../shared/desktop/contracts";
import {
  buttonPrimaryClass,
  buttonQuietClass,
  buttonSecondaryClass,
  Eyebrow,
  textareaClass,
} from "../../shared/ui/primitives";
import {
  EXAMPLE_NOTICE_JSON,
  NOTICE_AI_PROMPT,
  parseNoticeJson,
  type ParsedNoticeImport,
} from "./noticeJsonImport";

type NoticeTemplate = {
  id: string;
  name: string;
  category: string;
  board: string;
  role: string;
  disciplines: Array<{ name: string; topics: string[] }>;
};

export const NOTICE_TEMPLATES: NoticeTemplate[] = [
  {
    id: "inss",
    name: "INSS — Técnico do Seguro Social",
    category: "Previdenciário",
    board: "Cebraspe",
    role: "Técnico do Seguro Social",
    disciplines: [
      { name: "Direito Previdenciário", topics: ["Seguridade Social", "Regime Geral (RGPS)", "Segurados e Dependentes", "Custeio", "Benefícios e Aposentadorias"] },
      { name: "Língua Portuguesa", topics: ["Compreensão e Interpretação", "Morfologia", "Sintaxe e Concordância", "Crase e Regência", "Redação Oficial"] },
      { name: "Direito Constitucional", topics: ["Direitos e Garantias Fundamentais", "Administração Pública", "Organização do Estado"] },
      { name: "Direito Administrativo", topics: ["Princípios e Poderes", "Atos Administrativos", "Agentes Públicos (Lei 8.112)", "Improbidade Administrativa"] },
      { name: "Raciocínio Lógico-Matemático", topics: ["Proposições e Conectivos", "Tabela-Verdade", "Porcentagem e Conjuntos"] },
      { name: "Informática", topics: ["Sistemas Operacionais", "Redes e Internet", "Segurança da Informação", "Pacote Office"] },
      { name: "Ética no Serviço Público", topics: ["Decreto nº 1.171/1994", "Decreto nº 6.029/2007"] },
    ],
  },
  {
    id: "pf",
    name: "Polícia Federal — Agente",
    category: "Policial",
    board: "Cebraspe",
    role: "Agente de Polícia Federal",
    disciplines: [
      { name: "Informática / TI", topics: ["Redes de Computadores", "Segurança da Informação", "Banco de Dados", "Python e R", "Teoria da Informação"] },
      { name: "Contabilidade Geral", topics: ["Patrimônio e Escrituração", "Balanço Patrimonial", "DRE", "CPC e Pronunciamentos"] },
      { name: "Língua Portuguesa", topics: ["Interpretação de Texto", "Reescrita de Frases", "Sintaxe", "Redação Oficial"] },
      { name: "Estatística", topics: ["Estatística Descritiva", "Probabilidade", "Distribuições", "Inferência Estatística"] },
      { name: "Raciocínio Lógico", topics: ["Lógica Proposicional", "Análise Combinatória", "Probabilidade"] },
      { name: "Direito Penal e Processual Penal", topics: ["Inquérito Policial", "Ação Penal", "Prisões", "Crimes contra a Administração"] },
      { name: "Legislação Especial", topics: ["Lei de Drogas", "Organizações Criminosas", "Lavagem de Dinheiro", "Estatuto do Desarmamento"] },
      { name: "Direito Administrativo e Constitucional", topics: ["Direitos Fundamentais", "Poderes Administrativos", "Responsabilidade Civil do Estado"] },
    ],
  },
  {
    id: "prf",
    name: "PRF — Policial Rodoviário Federal",
    category: "Policial",
    board: "Cebraspe",
    role: "Policial Rodoviário Federal",
    disciplines: [
      { name: "Legislação de Trânsito", topics: ["Código de Trânsito Brasileiro (CTB)", "Resoluções do CONTRAN", "Infrações e Penalidades", "Crimes de Trânsito"] },
      { name: "Língua Portuguesa", topics: ["Interpretação de Textos", "Gramática Aplicada", "Redação Oficial"] },
      { name: "Raciocínio Lógico-Matemático", topics: ["Funções e Gráficos", "Porcentagem", "Geometria Básica", "Análise Combinatória"] },
      { name: "Física", topics: ["Cinemática", "Leis de Newton", "Trabalho, Energia e Impulso"] },
      { name: "Direito Penal e Processual Penal", topics: ["Teoria do Crime", "Inquérito Policial", "Prisões e Provas"] },
      { name: "Direito Administrativo e Constitucional", topics: ["Direitos Fundamentais", "Segurança Pública", "Atos e Poderes Administrativos"] },
      { name: "Direitos Humanos e Cidadania", topics: ["Teoria Geral", "DUDH", "Abuso de Autoridade"] },
    ],
  },
  {
    id: "tribunais",
    name: "Tribunais (TJ / TRT / TRE) — Técnico Judiciário",
    category: "Tribunais",
    board: "FCC / FGV",
    role: "Técnico Judiciário",
    disciplines: [
      { name: "Língua Portuguesa", topics: ["Interpretação de Textos", "Concordância e Regência", "Pontuação", "Coesão e Coerência"] },
      { name: "Direito Constitucional", topics: ["Direitos Fundamentais", "Poder Judiciário", "Organização dos Poderes"] },
      { name: "Direito Administrativo", topics: ["Princípios", "Atos Administrativos", "Licitações (Lei 14.133)", "Servidores Públicos"] },
      { name: "Direito Civil e Processual Civil", topics: ["Pessoas e Bens", "Atos Processuais", "Prazos e Recursos"] },
      { name: "Direito Penal e Processual Penal", topics: ["Crimes contra a Administração", "Inquérito e Ação Penal", "Citações e Intimações"] },
      { name: "Raciocínio Lógico e Informática", topics: ["Lógica Proposicional", "Segurança e Planilhas"] },
    ],
  },
  {
    id: "receita",
    name: "Receita Federal — Auditor-Fiscal",
    category: "Fiscal",
    board: "FGV",
    role: "Auditor-Fiscal da Receita Federal",
    disciplines: [
      { name: "Direito Tributário", topics: ["Sistema Tributário Nacional", "CTN e Obrigação Tributária", "Crédito Tributário", "Impostos Federais"] },
      { name: "Contabilidade Geral e Pública", topics: ["Pronunciamentos CPC", "Demonstrações Contábeis", "Consolidação", "MCASP"] },
      { name: "Auditoria", topics: ["Normas NBC TA", "Riscos e Controles Internos", "Amostragem e Relatórios"] },
      { name: "Legislação Tributária e Aduaneira", topics: ["IRPF / IRPJ / CSLL", "PIS / COFINS / IPI", "Regimes Aduaneiros"] },
      { name: "Direito Constitucional e Administrativo", topics: ["Repartição de Competências", "Controle de Constitucionalidade", "Processo Administrativo"] },
      { name: "Língua Portuguesa e Raciocínio Lógico", topics: ["Interpretação FGV", "Matemática Financeira", "Estatística"] },
    ],
  },
  {
    id: "oab",
    name: "Exame da Ordem (OAB — 1ª Fase)",
    category: "Jurídica",
    board: "FGV",
    role: "Advogado",
    disciplines: [
      { name: "Ética Profissional", topics: ["Estatuto da OAB", "Código de Ética", "Honorários e Sociedade de Advogados"] },
      { name: "Direito Constitucional", topics: ["Direitos Fundamentais", "Controle de Constitucionalidade", "Processo Legislativo"] },
      { name: "Direito Civil", topics: ["Obrigações e Contratos", "Responsabilidade Civil", "Família e Sucessões"] },
      { name: "Processo Civil", topics: ["Procedimento Comum", "Tutelas Provisórias", "Recursos e Execução"] },
      { name: "Direito Penal e Processo Penal", topics: ["Teoria do Crime e Penas", "Crimes em Espécie", "Provas, Prisões e Recursos"] },
      { name: "Direito do Trabalho e Processo do Trabalho", topics: ["Contrato de Trabalho", "Jornada e Verbas", "Recursos Trabalhistas"] },
      { name: "Direito Administrativo e Tributário", topics: ["Atos, Licitações e Servidores", "Princípios Tributários e Espécies"] },
    ],
  },
  {
    id: "enem",
    name: "ENEM — Completo (4 Áreas + Redação)",
    category: "Vestibular",
    board: "INEP",
    role: "Vestibulando",
    disciplines: [
      { name: "Redação", topics: ["Competências 1 a 5", "Estrutura Dissertativa", "Repertório Sociocultural", "Proposta de Intervenção"] },
      { name: "Matemática", topics: ["Razão, Proporção e Porcentagem", "Funções", "Geometria Plana e Espacial", "Estatística e Probabilidade"] },
      { name: "Linguagens e Códigos", topics: ["Interpretação de Texto", "Literatura Brasileira", "Gêneros Textuais", "Inglês / Espanhol"] },
      { name: "Ciências Humanas", topics: ["História do Brasil e Geral", "Geografia Física e Humana", "Filosofia e Sociologia"] },
      { name: "Ciências da Natureza", topics: ["Biologia (Ecologia, Genética, Citologia)", "Química (Geral, Orgânica, Físico-Química)", "Física (Mecânica, Eletricidade, Ondulatória)"] },
    ],
  },
];

type NoticeTemplatesPanelProps = {
  selectedPreparation: PreparationSummary | null;
  existingSubjects: SubjectSummary[];
  initialTab?: "templates" | "json";
  onClose: () => void;
  onApplied: (preparationId: string, message: string) => void;
};

export function NoticeTemplatesPanel({
  selectedPreparation,
  existingSubjects,
  initialTab = "templates",
  onClose,
  onApplied,
}: NoticeTemplatesPanelProps) {
  const [activeTab, setActiveTab] = useState<"templates" | "json">(initialTab);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [jsonText, setJsonText] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPreparationId = selectedPreparation?.id ?? null;

  const jsonPreview = useMemo<{ data: ParsedNoticeImport | null; error: string | null }>(() => {
    if (!jsonText.trim()) return { data: null, error: null };
    try {
      return { data: parseNoticeJson(jsonText), error: null };
    } catch (err: unknown) {
      return { data: null, error: getDesktopErrorMessage(err) };
    }
  }, [jsonText]);

  const applyNoticeImport = async (
    payload: ParsedNoticeImport,
    busyKey: string,
    asNewPreparation: boolean,
  ) => {
    if (applyingId) return;
    setApplyingId(busyKey);
    try {
      let targetPrepId = asNewPreparation ? null : selectedPreparationId;
      if (!targetPrepId) {
        const createdPrep = await createPreparation({
          name: payload.name,
          organization: payload.organization,
          role: payload.role,
          board: payload.board,
          examDate: payload.examDate,
          makePrimary: true,
        });
        targetPrepId = createdPrep.id;
      }

      const existingRoots = new Map<string, SubjectSummary>();
      const existingTopicsByParent = new Map<string, Set<string>>();
      if (!asNewPreparation && selectedPreparationId === targetPrepId) {
        for (const sub of existingSubjects) {
          if (!sub.parentId) {
            existingRoots.set(sub.name.trim().toLocaleLowerCase("pt-BR"), sub);
          } else {
            const set = existingTopicsByParent.get(sub.parentId) ?? new Set<string>();
            set.add(sub.name.trim().toLocaleLowerCase("pt-BR"));
            existingTopicsByParent.set(sub.parentId, set);
          }
        }
      }

      let createdDisciplines = 0;
      let createdTopics = 0;
      const subjectExamWeights: Array<{ subjectId: string; examWeight: number | null }> = [];

      for (const disc of payload.disciplines) {
        const key = disc.name.trim().toLocaleLowerCase("pt-BR");
        let parent = existingRoots.get(key);
        if (!parent) {
          parent = await createSubject({
            preparationId: targetPrepId,
            name: disc.name,
            parentId: null,
          });
          existingRoots.set(key, parent);
          createdDisciplines += 1;
        }
        if (disc.officialWeight !== null) {
          subjectExamWeights.push({
            subjectId: parent.id,
            examWeight: disc.officialWeight,
          });
        }
        const knownTopics = existingTopicsByParent.get(parent.id) ?? new Set<string>();
        for (const topic of disc.topics) {
          const topicKey = topic.trim().toLocaleLowerCase("pt-BR");
          if (knownTopics.has(topicKey)) continue;
          await createSubject({
            preparationId: targetPrepId,
            name: topic,
            parentId: parent.id,
          });
          knownTopics.add(topicKey);
          createdTopics += 1;
        }
        existingTopicsByParent.set(parent.id, knownTopics);
      }

      if (payload.examRulesMarkdown || subjectExamWeights.length > 0) {
        const preserveExisting = !asNewPreparation && selectedPreparation?.id === targetPrepId;
        await savePreparationExamConfig({
          preparationId: targetPrepId,
          referenceMaterialId: preserveExisting ? selectedPreparation.referenceMaterialId : null,
          referenceDocumentStatus: preserveExisting ? selectedPreparation.referenceDocumentStatus : "reference",
          examRulesMarkdown:
            payload.examRulesMarkdown ??
            (preserveExisting ? selectedPreparation.examRulesMarkdown : null),
          subjectExamWeights,
        });
      }

      onApplied(
        targetPrepId,
        `"${payload.name}" importado: ${createdDisciplines} disciplina(s) e ${createdTopics} assunto(s) criados.`,
      );
    } catch (err: unknown) {
      toast.error(getDesktopErrorMessage(err));
    } finally {
      setApplyingId(null);
    }
  };

  const handleImportTemplate = async (template: NoticeTemplate, asNewPreparation: boolean) => {
    await applyNoticeImport(
      {
        name: template.name,
        organization: template.category,
        role: template.role,
        board: template.board,
        examDate: null,
        examRulesMarkdown: null,
        disciplines: template.disciplines.map((d) => ({
          name: d.name,
          officialWeight: null,
          topics: d.topics,
        })),
      },
      template.id,
      asNewPreparation,
    );
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(NOTICE_AI_PROMPT);
      toast.success("Prompt copiado. Cole na sua IA junto com o PDF ou texto do edital.");
    } catch {
      toast.error("Não foi possível copiar automaticamente. Copie o exemplo manualmente.");
    }
  };

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const content = await file.text();
      setJsonText(content);
      toast.info(`Arquivo "${file.name}" carregado para prévia.`);
    } catch (err: unknown) {
      toast.error(getDesktopErrorMessage(err));
    }
  };

  const previewTopicCount =
    jsonPreview.data?.disciplines.reduce((sum, d) => sum + d.topics.length, 0) ?? 0;

  return (
    <section className="grid gap-4 rounded-2xl border border-blue-500/30 bg-card p-5 shadow-xs" aria-label="Importação rápida de editais">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
        <div>
          <Eyebrow>Importação rápida</Eyebrow>
          <h3 className="mt-1 font-heading text-lg font-bold text-ink">
            Modelos prontos ou JSON gerado por IA
          </h3>
          <p className="mt-1 text-xs text-muted">
            Use um modelo base ou cole o JSON estruturado do seu edital (gerado no ChatGPT, Gemini ou Claude) para criar tudo em 1 clique.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className={`${buttonQuietClass} inline-flex items-center gap-1 text-xs`}
        >
          <FiX className="size-3.5" aria-hidden="true" />
          <span>Fechar</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Modo de importação">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "templates"}
          onClick={() => setActiveTab("templates")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
            activeTab === "templates"
              ? "bg-blue-600 text-white shadow-xs"
              : "border border-line bg-paper text-muted hover:text-ink"
          }`}
        >
          <FiFileText className="size-3.5" aria-hidden="true" />
          <span>Modelos prontos ({NOTICE_TEMPLATES.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "json"}
          onClick={() => setActiveTab("json")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
            activeTab === "json"
              ? "bg-blue-600 text-white shadow-xs"
              : "border border-line bg-paper text-muted hover:text-ink"
          }`}
        >
          <FiCode className="size-3.5" aria-hidden="true" />
          <span>Importar JSON (IA)</span>
        </button>
      </div>

      {activeTab === "templates" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {NOTICE_TEMPLATES.map((template) => {
            const isBusy = applyingId === template.id;
            const totalTopics = template.disciplines.reduce((sum, d) => sum + d.topics.length, 0);
            return (
              <div key={template.id} className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-paper/60 p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-blue-500/10 px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                      {template.category}
                    </span>
                    <span className="text-[11px] text-muted">{template.board}</span>
                  </div>
                  <h4 className="mt-2 font-heading text-sm font-bold text-ink">{template.name}</h4>
                  <p className="mt-1 text-[11px] text-muted">
                    {template.disciplines.length} disciplinas · {totalTopics} assuntos principais
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-line/60 pt-2">
                  <button
                    type="button"
                    disabled={applyingId !== null}
                    onClick={() => void handleImportTemplate(template, true)}
                    className={`${buttonPrimaryClass} inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 px-3 py-1 text-xs`}
                  >
                    {isBusy ? (
                      <span>Importando...</span>
                    ) : (
                      <>
                        <FiDownload className="size-3.5" aria-hidden="true" />
                        <span>Criar concurso</span>
                      </>
                    )}
                  </button>
                  {selectedPreparationId && (
                    <button
                      type="button"
                      disabled={applyingId !== null}
                      onClick={() => void handleImportTemplate(template, false)}
                      className={`${buttonQuietClass} inline-flex min-h-8 items-center gap-1 px-2.5 py-1 text-[11px]`}
                      title="Adicionar disciplinas na preparação atual"
                    >
                      <FiCheck className="size-3" aria-hidden="true" />
                      <span>No atual</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper/70 px-3.5 py-2.5">
            <p className="text-xs text-muted">
              1. Copie o prompt e envie junto com o edital na sua IA. 2. Cole o JSON retornado abaixo.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                className={`${buttonSecondaryClass} inline-flex min-h-8 items-center gap-1.5 px-3 py-1 text-xs`}
              >
                <FiCopy className="size-3.5" aria-hidden="true" />
                <span>Copiar prompt para IA</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`${buttonQuietClass} inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 text-xs`}
              >
                <FiUpload className="size-3.5" aria-hidden="true" />
                <span>Arquivo .json</span>
              </button>
              <button
                type="button"
                onClick={() => setJsonText(EXAMPLE_NOTICE_JSON)}
                className={`${buttonQuietClass} inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 text-xs`}
              >
                <FiCode className="size-3.5" aria-hidden="true" />
                <span>Usar exemplo</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json,text/plain"
                className="sr-only"
                onChange={(event) => void handleFileUpload(event)}
              />
            </div>
          </div>

          <label className="grid gap-1.5 text-xs font-semibold text-ink">
            <span>JSON do edital</span>
            <textarea
              className={`${textareaClass} min-h-44 font-mono text-xs`}
              value={jsonText}
              onChange={(event) => setJsonText(event.target.value)}
              placeholder='Cole aqui o JSON gerado pela IA (ex.: { "name": "Concurso...", "disciplines": [...] })'
              disabled={applyingId !== null}
            />
          </label>

          {jsonPreview.error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400" role="alert">
              {jsonPreview.error}
            </p>
          )}

          {jsonPreview.data && (
            <div className="grid gap-3 rounded-xl border border-blue-500/25 bg-paper/80 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-3">
                <div>
                  <h4 className="font-heading text-sm font-bold text-ink">{jsonPreview.data.name}</h4>
                  <p className="mt-0.5 text-xs text-muted">
                    {[
                      jsonPreview.data.organization,
                      jsonPreview.data.role,
                      jsonPreview.data.board ? `Banca: ${jsonPreview.data.board}` : null,
                      jsonPreview.data.examDate ? `Prova: ${jsonPreview.data.examDate}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Pronto para importação"}
                  </p>
                </div>
                <span className="rounded-lg bg-blue-500/10 px-2.5 py-1 text-xs font-bold text-blue-600 dark:text-blue-400">
                  {jsonPreview.data.disciplines.length} disciplinas · {previewTopicCount} assuntos
                </span>
              </div>

              {jsonPreview.data.examRulesMarkdown && (
                <p className="rounded-lg border border-line bg-card px-3 py-2 text-xs text-muted">
                  <strong className="text-ink">Regras da prova:</strong> {jsonPreview.data.examRulesMarkdown}
                </p>
              )}

              <div className="grid max-h-56 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {jsonPreview.data.disciplines.map((disc) => (
                  <div key={disc.name} className="rounded-lg border border-line bg-card px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-bold text-ink">{disc.name}</span>
                      <span className="shrink-0 text-[11px] text-muted">
                        {disc.officialWeight !== null ? `Peso ${disc.officialWeight} · ` : ""}
                        {disc.topics.length} assunto(s)
                      </span>
                    </div>
                    {disc.topics.length > 0 && (
                      <p className="mt-1 line-clamp-2 text-[11px] text-muted">
                        {disc.topics.join(" · ")}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
                {selectedPreparationId && (
                  <button
                    type="button"
                    disabled={applyingId !== null}
                    onClick={() => void applyNoticeImport(jsonPreview.data!, "json-current", false)}
                    className={`${buttonSecondaryClass} inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 text-xs`}
                  >
                    <FiCheck className="size-3.5" aria-hidden="true" />
                    <span>
                      {applyingId === "json-current" ? "Importando..." : "Adicionar no concurso atual"}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={applyingId !== null}
                  onClick={() => void applyNoticeImport(jsonPreview.data!, "json-new", true)}
                  className={`${buttonPrimaryClass} inline-flex min-h-9 items-center gap-1.5 px-4 py-1.5 text-xs`}
                >
                  <FiDownload className="size-3.5" aria-hidden="true" />
                  <span>
                    {applyingId === "json-new" ? "Importando..." : "Criar concurso"}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
