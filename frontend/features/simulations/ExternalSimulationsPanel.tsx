import { useEffect, useState, type FormEvent } from "react";
import { FiPlus, FiTrash2, FiTrendingUp } from "react-icons/fi";
import { toast } from "sonner";
import {
  createExternalSimulation,
  deleteExternalSimulation,
  getDesktopErrorMessage,
  getExternalSimulations,
  type ExternalSimulationSubjectScore,
  type ExternalSimulationSummary,
} from "../../shared/api";
import { dateKeyForTimezone } from "../../shared/date";
import {
  buttonPrimaryClass,
  buttonQuietClass,
  buttonSecondaryClass,
  Eyebrow,
  fieldClass,
  inputClass,
} from "../../shared/ui/primitives";

type ExternalSimulationsPanelProps = {
  timezone: string;
};

export function ExternalSimulationsPanel({ timezone }: ExternalSimulationsPanelProps) {
  const [items, setItems] = useState<ExternalSimulationSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const setError = (msg: string | null) => {
    if (msg) toast.error(msg);
  };
  const setFeedback = (msg: string | null) => {
    if (msg) toast.success(msg);
  };

  const [title, setTitle] = useState("");
  const [board, setBoard] = useState("");
  const [takenOn, setTakenOn] = useState(() => dateKeyForTimezone(timezone));
  const [totalQuestions, setTotalQuestions] = useState("100");
  const [correctCount, setCorrectCount] = useState("");
  const [wrongCount, setWrongCount] = useState("");
  const [netScore, setNetScore] = useState("");
  const [notes, setNotes] = useState("");
  const [subjects, setSubjects] = useState<Array<{ subjectName: string; total: string; correct: string }>>([]);
  const [isSaving, setIsSaving] = useState(false);

  const loadItems = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const loaded = await getExternalSimulations();
      setItems(loaded);
    } catch (err: unknown) {
      setError(getDesktopErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadItems();
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const total = Number(totalQuestions);
    const correct = Number(correctCount);
    const wrong = Number(wrongCount || 0);
    if (!title.trim()) {
      setError("Informe o nome do simulado.");
      return;
    }
    if (!Number.isInteger(total) || total < 1) {
      setError("Informe um total de questões válido.");
      return;
    }
    if (!Number.isInteger(correct) || correct < 0 || !Number.isInteger(wrong) || wrong < 0 || correct + wrong > total) {
      setError("Confira acertos e erros: a soma não pode ultrapassar o total de questões.");
      return;
    }

    const parsedSubjects: ExternalSimulationSubjectScore[] = subjects
      .filter((s) => s.subjectName.trim() && Number(s.total) > 0)
      .map((s) => ({
        subjectName: s.subjectName.trim(),
        total: Math.round(Number(s.total)),
        correct: Math.min(Math.round(Number(s.total)), Math.max(0, Math.round(Number(s.correct) || 0))),
      }));

    setIsSaving(true);
    setError(null);
    setFeedback(null);
    try {
      await createExternalSimulation({
        title: title.trim(),
        board: board.trim() || null,
        takenOn,
        totalQuestions: total,
        correctCount: correct,
        wrongCount: wrong,
        blankCount: Math.max(0, total - correct - wrong),
        netScore: netScore.trim() ? Number(netScore) : null,
        notes: notes.trim() || null,
        subjects: parsedSubjects,
      });
      setTitle("");
      setBoard("");
      setCorrectCount("");
      setWrongCount("");
      setNetScore("");
      setNotes("");
      setSubjects([]);
      setShowForm(false);
      setFeedback("Simulado externo registrado.");
      await loadItems();
    } catch (err: unknown) {
      setError(getDesktopErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (item: ExternalSimulationSummary) => {
    if (!window.confirm(`Excluir o simulado "${item.title}"?`)) return;
    setError(null);
    try {
      await deleteExternalSimulation(item.id);
      await loadItems();
    } catch (err: unknown) {
      setError(getDesktopErrorMessage(err));
    }
  };

  const evolutionSeries = [...items].reverse().slice(-12);

  return (
    <section className="grid gap-5 rounded-2xl border border-line bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Eyebrow>Simulados de cursinho / PDF</Eyebrow>
          <h3 className="mt-1 font-heading text-lg font-bold text-ink">
            Simulados externos e evolução da nota
          </h3>
          <p className="mt-1 text-xs text-muted">
            Registre resultados de simulados feitos fora do app e acompanhe sua curva de evolução.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((open) => !open)}
          className={`${buttonPrimaryClass} inline-flex items-center gap-1.5 text-xs`}
        >
          <FiPlus className="size-3.5" aria-hidden="true" />
          <span>{showForm ? "Fechar formulário" : "Registrar simulado externo"}</span>
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="grid gap-4 rounded-xl border border-blue-500/30 bg-paper p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={`${fieldClass} sm:col-span-2`}>
              Nome do simulado
              <input
                className={inputClass}
                placeholder="Ex.: 3º Simulado Nacional PF — Estratégia"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isSaving}
              />
            </label>
            <label className={fieldClass}>
              Data
              <input
                className={inputClass}
                type="date"
                value={takenOn}
                onChange={(e) => setTakenOn(e.target.value)}
                disabled={isSaving}
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-5">
            <label className={fieldClass}>
              Banca (opcional)
              <input className={inputClass} placeholder="Cebraspe" value={board} onChange={(e) => setBoard(e.target.value)} disabled={isSaving} />
            </label>
            <label className={fieldClass}>
              Total questões
              <input className={inputClass} type="number" min={1} max={500} value={totalQuestions} onChange={(e) => setTotalQuestions(e.target.value)} disabled={isSaving} />
            </label>
            <label className={fieldClass}>
              Acertos
              <input className={inputClass} type="number" min={0} max={500} value={correctCount} onChange={(e) => setCorrectCount(e.target.value)} disabled={isSaving} />
            </label>
            <label className={fieldClass}>
              Erros
              <input className={inputClass} type="number" min={0} max={500} value={wrongCount} onChange={(e) => setWrongCount(e.target.value)} disabled={isSaving} />
            </label>
            <label className={fieldClass}>
              Nota líquida (opc.)
              <input className={inputClass} type="number" step="0.1" placeholder="Ex.: 74.5" value={netScore} onChange={(e) => setNetScore(e.target.value)} disabled={isSaving} />
            </label>
          </div>

          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted">Desempenho por disciplina (opcional)</span>
              <button
                type="button"
                className={`${buttonSecondaryClass} min-h-7 px-2.5 py-1 text-[11px]`}
                onClick={() => setSubjects((prev) => [...prev, { subjectName: "", total: "10", correct: "0" }])}
              >
                + Adicionar disciplina
              </button>
            </div>
            {subjects.map((sub, idx) => (
              <div key={idx} className="grid gap-2 sm:grid-cols-[1fr_90px_90px_auto]">
                <input
                  className={inputClass}
                  placeholder="Nome da disciplina"
                  value={sub.subjectName}
                  onChange={(e) =>
                    setSubjects((prev) => prev.map((row, i) => (i === idx ? { ...row, subjectName: e.target.value } : row)))
                  }
                />
                <input
                  className={inputClass}
                  type="number"
                  min={1}
                  placeholder="Total"
                  value={sub.total}
                  onChange={(e) =>
                    setSubjects((prev) => prev.map((row, i) => (i === idx ? { ...row, total: e.target.value } : row)))
                  }
                />
                <input
                  className={inputClass}
                  type="number"
                  min={0}
                  placeholder="Acertos"
                  value={sub.correct}
                  onChange={(e) =>
                    setSubjects((prev) => prev.map((row, i) => (i === idx ? { ...row, correct: e.target.value } : row)))
                  }
                />
                <button
                  type="button"
                  onClick={() => setSubjects((prev) => prev.filter((_, i) => i !== idx))}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line text-muted hover:text-red-500 cursor-pointer"
                  aria-label="Remover disciplina"
                >
                  <FiTrash2 className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <label className={fieldClass}>
            Observações (opcional)
            <input className={inputClass} placeholder="Ex.: Faltou tempo no final da prova..." value={notes} onChange={(e) => setNotes(e.target.value)} disabled={isSaving} />
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" className={buttonQuietClass} onClick={() => setShowForm(false)}>Cancelar</button>
            <button type="submit" className={buttonPrimaryClass} disabled={isSaving}>
              {isSaving ? "Salvando..." : "Salvar simulado"}
            </button>
          </div>
        </form>
      )}

      {/* Gráfico de evolução */}
      {evolutionSeries.length >= 2 && (
        <div className="rounded-xl border border-line bg-paper/60 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-ink">
            <FiTrendingUp className="size-4 text-emerald-500" aria-hidden="true" />
            <span>Curva de evolução (% de acertos)</span>
          </div>
          <div className="mt-4 flex items-end gap-2 overflow-x-auto pb-1">
            {evolutionSeries.map((sim) => {
              const pct = Math.round((sim.correctCount / Math.max(1, sim.totalQuestions)) * 100);
              const color = pct >= 80 ? "bg-emerald-500" : pct >= 70 ? "bg-amber-500" : "bg-blue-500";
              return (
                <div key={sim.id} className="grid min-w-14 flex-1 justify-items-center gap-1">
                  <span className="font-mono text-[10px] font-bold text-ink tabular-nums">{pct}%</span>
                  <div className="flex h-24 w-full max-w-10 items-end rounded-lg bg-paper-deep p-1">
                    <div className={`w-full rounded-md ${color}`} style={{ height: `${Math.max(8, pct)}%` }} />
                  </div>
                  <span className="font-mono text-[10px] text-muted">{sim.takenOn.slice(8, 10)}/{sim.takenOn.slice(5, 7)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Lista de simulados */}
      {isLoading ? (
        <p className="py-4 text-center text-xs text-muted">Carregando simulados externos...</p>
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">
          Nenhum simulado externo registrado ainda. Lance seus simulados de cursinho para acompanhar a evolução da nota.
        </p>
      ) : (
        <div className="grid gap-2.5">
          {items.map((sim) => {
            const pct = Math.round((sim.correctCount / Math.max(1, sim.totalQuestions)) * 100);
            return (
              <div key={sim.id} className="rounded-xl border border-line bg-paper/60 p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-ink">{sim.title}</h4>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {sim.takenOn.split("-").reverse().join("/")}
                      {sim.board ? ` · ${sim.board}` : ""}
                      {" · "}
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{sim.correctCount} acertos</span>
                      {" · "}
                      <span className="font-semibold text-red-600 dark:text-red-400">{sim.wrongCount} erros</span>
                      {sim.blankCount > 0 ? ` · ${sim.blankCount} branco` : ""}
                      {sim.netScore !== null ? ` · Nota líquida: ${sim.netScore}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${pct >= 80 ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : pct >= 70 ? "bg-amber-500/15 text-amber-600 dark:text-amber-400" : "bg-blue-500/15 text-blue-600 dark:text-blue-400"}`}>
                      {pct}%
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDelete(sim)}
                      className="text-muted hover:text-red-500 cursor-pointer"
                      aria-label={`Excluir ${sim.title}`}
                    >
                      <FiTrash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {sim.subjects.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-line/60 pt-2">
                    {sim.subjects.map((sub, idx) => (
                      <span key={idx} className="rounded-lg border border-line bg-card px-2 py-0.5 text-[11px] text-muted">
                        <strong className="text-ink">{sub.subjectName}:</strong> {sub.correct}/{sub.total} ({Math.round((sub.correct / Math.max(1, sub.total)) * 100)}%)
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
