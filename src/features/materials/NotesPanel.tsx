import { useEffect, useId, useState } from "react";
import { deleteNote, getDesktopErrorMessage, getNotes, saveNote } from "../../shared/desktop/commands";
import type { MaterialSummary, NoteSummary, StudyPlan } from "../../shared/desktop/contracts";
import {
  buttonPrimaryClass,
  buttonQuietClass,
  Eyebrow,
  fieldClass,
  inputClass,
  selectClass,
  textareaClass,
} from "../../shared/ui/primitives";

type NotesPanelProps = {
  plan: StudyPlan | null;
  materials: MaterialSummary[];
  refreshKey: number;
  onNotesChanged?: (notes: NoteSummary[]) => void;
  contextMaterialId?: string | null;
  contextSubjectId?: string | null;
  onDirtyChange?: (dirty: boolean) => void;
  compact?: boolean;
};

const feedbackClass = "rounded-[10px] border border-danger-line bg-danger-soft px-3.5 py-3 text-sm leading-relaxed text-danger";

export function NotesPanel({ plan, materials, refreshKey, onNotesChanged, contextMaterialId, contextSubjectId, onDirtyChange, compact = false }: NotesPanelProps) {
  const uid = useId();
  const notesTitleId = `${uid}-notes-title`;
  const noteTitleId = `${uid}-note-title`;
  const noteMaterialId = `${uid}-note-material`;
  const noteSubjectId = `${uid}-note-subject`;
  const noteContentId = `${uid}-note-content`;
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [contentMarkdown, setContentMarkdown] = useState("");
  const [materialId, setMaterialId] = useState(contextMaterialId ?? "");
  const [subjectId, setSubjectId] = useState(contextSubjectId ?? "");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);

    getNotes()
      .then((loadedNotes) => {
        if (!cancelled) {
          setNotes(loadedNotes);
          onNotesChanged?.(loadedNotes);
          setError(null);
        }
      })
      .catch((operationError: unknown) => {
        if (!cancelled) {
          setError(getDesktopErrorMessage(operationError));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [onNotesChanged, refreshKey]);

  useEffect(() => {
    if (selectedNoteId && !notes.some((note) => note.id === selectedNoteId)) {
      setSelectedNoteId(null);
      setTitle("");
      setContentMarkdown("");
      setMaterialId(contextMaterialId ?? "");
      setSubjectId(contextSubjectId ?? "");
    }
  }, [contextMaterialId, contextSubjectId, notes, selectedNoteId]);

  const visibleNotes = contextMaterialId || contextSubjectId
    ? notes.filter((note) =>
        (contextMaterialId && note.materialId === contextMaterialId) ||
        (contextSubjectId && note.subjectId === contextSubjectId),
      )
    : notes;

  const selectedNote = notes.find((note) => note.id === selectedNoteId) ?? null;
  const hasUnsavedChanges = selectedNote
    ? title !== selectedNote.title || contentMarkdown !== selectedNote.contentMarkdown ||
      materialId !== (selectedNote.materialId ?? "") || subjectId !== (selectedNote.subjectId ?? "")
    : Boolean(title.trim() || contentMarkdown.trim() ||
      materialId !== (contextMaterialId ?? "") || subjectId !== (contextSubjectId ?? ""));

  useEffect(() => {
    onDirtyChange?.(hasUnsavedChanges || isSaving);
    return () => onDirtyChange?.(false);
  }, [hasUnsavedChanges, isSaving, onDirtyChange]);

  const confirmDiscardChanges = () =>
    !hasUnsavedChanges || window.confirm("Descartar as alterações desta nota que ainda não foram salvas?");

  const startNewNote = () => {
    if (!confirmDiscardChanges()) return;
    setSelectedNoteId(null);
    setTitle("");
    setContentMarkdown("");
    setMaterialId(contextMaterialId ?? "");
    setSubjectId(contextSubjectId ?? "");
    setError(null);
    setMessage(null);
  };

  const selectNote = (note: NoteSummary) => {
    if (note.id === selectedNoteId || !confirmDiscardChanges()) return;
    setSelectedNoteId(note.id);
    setTitle(note.title);
    setContentMarkdown(note.contentMarkdown);
    setMaterialId(note.materialId ?? "");
    setSubjectId(note.subjectId ?? "");
    setError(null);
    setMessage(null);
  };

  const handleSave = async () => {
    setError(null);
    setMessage(null);
    setIsSaving(true);

    try {
      const savedNote = await saveNote({
        id: selectedNoteId,
        title,
        contentMarkdown,
        materialId: materialId || null,
        subjectId: subjectId || null,
      });
      const updatedNotes = [savedNote, ...notes.filter((note) => note.id !== savedNote.id)];
      setNotes(updatedNotes);
      onNotesChanged?.(updatedNotes);
      setSelectedNoteId(savedNote.id);
      setTitle(savedNote.title);
      setContentMarkdown(savedNote.contentMarkdown);
      setMaterialId(savedNote.materialId ?? "");
      setSubjectId(savedNote.subjectId ?? "");
      setMessage(savedNote.materialId ? "Nota salva neste material." : "Nota salva em Anotações.");
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setIsSaving(false);
    }
  };

  useEffect(() => {
    setConfirmingDelete(false);
  }, [selectedNoteId]);

  const handleDeleteNote = async () => {
    if (!selectedNoteId || isDeleting || isSaving) return;
    setIsDeleting(true);
    setError(null);
    setMessage(null);
    try {
      await deleteNote(selectedNoteId);
      const nextNotes = notes.filter((note) => note.id !== selectedNoteId);
      setNotes(nextNotes);
      onNotesChanged?.(nextNotes);
      setSelectedNoteId(null);
      setTitle("");
      setContentMarkdown("");
      setMaterialId(contextMaterialId ?? "");
      setSubjectId(contextSubjectId ?? "");
      setConfirmingDelete(false);
      setMessage("Nota excluída.");
    } catch (operationError: unknown) {
      setError(getDesktopErrorMessage(operationError));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <section className={`rounded-[20px] border border-line bg-card ${compact ? "p-4" : "p-5 lg:p-7"}`} aria-labelledby={notesTitleId}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>Anotações</Eyebrow>
          <h3 id={notesTitleId} className={`mt-2 font-extrabold tracking-[-.05em] text-forest-ink ${compact ? "text-lg" : "text-2xl"}`}>Anotações de estudo</h3>
        </div>
        <button className={`${buttonQuietClass} min-h-9 px-3 text-xs`} type="button" onClick={startNewNote} disabled={isSaving || isDeleting}>
          Nova nota
        </button>
      </div>

      <p className="mt-3 max-w-[64ch] text-xs leading-relaxed text-muted sm:text-sm">
        Guarde pontos importantes, dúvidas e lembretes. Vincule a nota a pelo menos um material ou assunto.
      </p>

      {error ? <p className={`${feedbackClass} mt-5`} role="alert">{error}</p> : null}
      {message ? <p className="mt-5 rounded-[10px] border border-success-line bg-success-soft px-3.5 py-3 text-sm leading-relaxed text-forest-ink" role="status">{message}</p> : null}

      <div className={`mt-5 grid gap-5 ${compact ? "" : "xl:grid-cols-[minmax(190px,.42fr)_minmax(0,1fr)]"}`}>
        <aside className={`border-b border-line pb-4 ${compact ? "max-h-44 overflow-y-auto" : "xl:border-b-0 xl:border-r xl:pb-0 xl:pr-6"}`} aria-label="Notas salvas">
          {isLoading ? <p className="text-sm text-muted">Lendo notas...</p> : null}
          {!isLoading && visibleNotes.length === 0 ? <p className="text-sm leading-relaxed text-muted">Nenhuma nota neste contexto ainda.</p> : null}
          <div className="grid gap-1">
            {visibleNotes.map((note) => (
              <button
                className={`rounded-[10px] px-3 py-2.5 text-left transition ${selectedNoteId === note.id ? "bg-paper-deep text-forest-ink" : "text-muted hover:bg-paper hover:text-ink"}`}
                key={note.id}
                type="button"
                disabled={isSaving || isDeleting}
                onClick={() => selectNote(note)}
              >
                <strong className="block truncate text-sm">{note.title}</strong>
            <span className="mt-1 block truncate text-xs">{note.subjectName ?? note.materialName ?? "Sem vínculo"}</span>
              </button>
            ))}
          </div>
        </aside>

        <div
          className="grid gap-4"
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
              event.preventDefault();
              if (!isSaving && !isDeleting && hasUnsavedChanges) void handleSave();
            }
          }}
        >
          <div className={`grid gap-4 ${compact ? "" : "sm:grid-cols-2"}`}>
            <label className={fieldClass} htmlFor={noteTitleId}>
              Título
              <input className={inputClass} id={noteTitleId} type="text" value={title} maxLength={160} placeholder="Ex.: Pontos para revisar" onChange={(event) => setTitle(event.target.value)} disabled={isSaving || isDeleting} />
            </label>
            <label className={fieldClass} htmlFor={noteMaterialId}>
              Material <span className="font-normal text-muted">(ou assunto)</span>
              <select className={selectClass} id={noteMaterialId} value={materialId} onChange={(event) => setMaterialId(event.target.value)} disabled={isSaving || isDeleting}>
                <option value="">Sem material</option>
                {materials.map((material) => <option key={material.id} value={material.id}>{material.originalName}</option>)}
              </select>
            </label>
          </div>

          <label className={fieldClass} htmlFor={noteSubjectId}>
            Assunto <span className="font-normal text-muted">(ou material)</span>
            <select className={selectClass} id={noteSubjectId} value={subjectId} onChange={(event) => setSubjectId(event.target.value)} disabled={isSaving || isDeleting}>
              <option value="">Sem assunto</option>
              {(plan?.subjects ?? []).map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
            </select>
          </label>

          <label className={fieldClass} htmlFor={noteContentId}>
            Anotação
            <textarea className={`${textareaClass} min-h-[190px]`} id={noteContentId} value={contentMarkdown} placeholder="Escreva aqui o que você quer lembrar ou revisar depois." onChange={(event) => setContentMarkdown(event.target.value)} disabled={isSaving || isDeleting} rows={8} />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              className={buttonPrimaryClass}
              type="button"
              onClick={handleSave}
              disabled={isSaving || isDeleting || (!title.trim() && !contentMarkdown.trim())}
            >
              {isSaving ? "Salvando..." : "Salvar nota"}
            </button>
            {selectedNote && !confirmingDelete && (
              <button
                type="button"
                className={`${buttonQuietClass} text-xs text-danger hover:bg-danger-soft`}
                onClick={() => setConfirmingDelete(true)}
                disabled={isSaving || isDeleting}
              >
                Excluir nota
              </button>
            )}
            {selectedNote && confirmingDelete && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-danger-line bg-danger-soft px-3 py-1.5 text-xs" role="alert">
                <span className="font-semibold text-danger">Excluir esta nota?</span>
                <button
                  type="button"
                  className={`${buttonPrimaryClass} min-h-8 bg-red-600 hover:bg-red-500 px-2.5 py-1 text-xs`}
                  onClick={() => void handleDeleteNote()}
                  disabled={isDeleting}
                >
                  {isDeleting ? "Excluindo..." : "Confirmar"}
                </button>
                <button
                  type="button"
                  className={`${buttonQuietClass} min-h-8 px-2 py-1 text-xs`}
                  onClick={() => setConfirmingDelete(false)}
                  disabled={isDeleting}
                >
                  Cancelar
                </button>
              </div>
            )}
            {hasUnsavedChanges && (
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300" role="status">
                Alterações não salvas
              </span>
            )}
            <span className="text-[11px] text-muted">Atalho: Ctrl+S</span>
          </div>
        </div>
      </div>
    </section>
  );
}
