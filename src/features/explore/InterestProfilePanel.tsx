import { useEffect, useState, type FormEvent } from "react";
import type {
  InterestProfile,
  ItSpecialty,
  SaveInterestProfileRequest,
} from "../../shared/desktop/contracts";
import {
  buttonPrimaryClass,
  buttonQuietClass,
  buttonSecondaryClass,
  Eyebrow,
  fieldClass,
  inputClass,
} from "../../shared/ui/primitives";
import {
  COMMON_CONTEST_AREAS,
  getItSpecialtyLabel,
  hasConfiguredInterestProfile,
  IT_SPECIALTY_OPTIONS,
  parseCommaSeparatedList,
} from "./interestProfile";

type InterestProfilePanelProps = {
  profile: InterestProfile | null;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  onSave: (request: SaveInterestProfileRequest) => Promise<void>;
};

export function InterestProfilePanel({
  profile,
  isLoading,
  isSaving,
  error,
  onSave,
}: InterestProfilePanelProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [selectedAreas, setSelectedAreas] = useState<string[]>([]);
  const [customAreasText, setCustomAreasText] = useState("");
  const [selectedSpecialties, setSelectedSpecialties] = useState<ItSpecialty[]>([]);
  const [education, setEducation] = useState("");
  const [locationsText, setLocationsText] = useState("");

  useEffect(() => {
    if (!profile) return;
    const commonSet = new Set<string>(COMMON_CONTEST_AREAS);
    const commonSelected = profile.areas.filter((area) => commonSet.has(area));
    const customSelected = profile.areas.filter((area) => !commonSet.has(area));
    setSelectedAreas(commonSelected);
    setCustomAreasText(customSelected.join(", "));
    setSelectedSpecialties(profile.itSpecialties);
    setEducation(profile.education ?? "");
    setLocationsText(profile.preferredLocations.join(", "));
  }, [profile]);

  const toggleArea = (area: string) => {
    setSelectedAreas((previous) =>
      previous.includes(area)
        ? previous.filter((item) => item !== area)
        : [...previous, area],
    );
  };

  const toggleSpecialty = (specialty: ItSpecialty) => {
    const exists = selectedSpecialties.includes(specialty);
    setSelectedSpecialties((previous) =>
      previous.includes(specialty)
        ? previous.filter((item) => item !== specialty)
        : [...previous, specialty],
    );
    if (!exists) {
      setSelectedAreas((areas) => (areas.includes("TI") ? areas : [...areas, "TI"]));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const customAreas = parseCommaSeparatedList(customAreasText);
    const preferredLocations = parseCommaSeparatedList(locationsText);
    const mergedAreas = parseCommaSeparatedList([...selectedAreas, ...customAreas].join(","));
    try {
      await onSave({
        areas: mergedAreas,
        itSpecialties: selectedSpecialties,
        education: education.trim() || null,
        preferredLocations,
      });
      setIsEditing(false);
    } catch {
      // Erro já exibido pelo componente pai via prop `error`.
    }
  };

  const configured = hasConfiguredInterestProfile(profile);

  return (
    <section
      className="rounded-2xl border border-line bg-card p-4 shadow-xs lg:p-5"
      aria-labelledby="interest-profile-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Eyebrow>Perfil de interesse</Eyebrow>
          <h3 id="interest-profile-title" className="mt-1 font-heading text-base font-bold text-ink">
            Áreas e especialidades acompanhadas
          </h3>
          {isLoading ? (
            <p className="mt-1 text-xs text-muted">Carregando perfil salvo...</p>
          ) : configured && profile ? (
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              {profile.areas.map((area) => (
                <span key={area} className="rounded-full border border-blue-500/25 bg-blue-500/10 px-2.5 py-0.5 font-semibold text-blue-700 dark:text-blue-300">
                  {area}
                </span>
              ))}
              {profile.itSpecialties.map((specialty) => (
                <span key={specialty} className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                  TI · {getItSpecialtyLabel(specialty)}
                </span>
              ))}
              {profile.education && (
                <span className="rounded-full border border-line bg-paper px-2.5 py-0.5 text-muted">
                  Formação: {profile.education}
                </span>
              )}
              {profile.preferredLocations.map((location) => (
                <span key={location} className="rounded-full border border-line bg-paper px-2.5 py-0.5 text-muted">
                  Local: {location}
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted">
              Defina suas áreas, especialidades de TI, formação e locais desejados para filtrar oportunidades com um clique.
            </p>
          )}
        </div>
        <button
          type="button"
          className={buttonSecondaryClass}
          onClick={() => setIsEditing((value) => !value)}
          disabled={isLoading || isSaving}
        >
          {isEditing ? "Fechar edição" : configured ? "Editar perfil" : "Configurar perfil"}
        </button>
      </div>

      {error && (
        <p className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">
          {error}
        </p>
      )}

      {isEditing && (
        <form className="mt-4 grid gap-4 border-t border-line pt-4" onSubmit={handleSubmit}>
          <fieldset className="grid gap-2">
            <legend className="text-xs font-semibold text-ink">Áreas de interesse</legend>
            <div className="flex flex-wrap gap-2">
              {COMMON_CONTEST_AREAS.map((area) => {
                const checked = selectedAreas.includes(area);
                return (
                  <label
                    key={area}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      checked
                        ? "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300"
                        : "border-line bg-paper text-ink"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-blue-600"
                      checked={checked}
                      onChange={() => toggleArea(area)}
                      disabled={isSaving}
                    />
                    <span>{area}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="grid gap-2">
            <legend className="text-xs font-semibold text-ink">
              Especialidades de TI <span className="font-normal text-muted">(opcional)</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {IT_SPECIALTY_OPTIONS.map((option) => {
                const checked = selectedSpecialties.includes(option.value);
                return (
                  <label
                    key={option.value}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      checked
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-line bg-paper text-ink"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-emerald-600"
                      checked={checked}
                      onChange={() => toggleSpecialty(option.value)}
                      disabled={isSaving}
                    />
                    <span>{option.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className={fieldClass}>
              Outras áreas <span className="font-normal text-muted">(separadas por vírgula)</span>
              <input
                className={inputClass}
                value={customAreasText}
                onChange={(event) => setCustomAreasText(event.target.value)}
                placeholder="Ex.: Engenharia, Jurídica"
                disabled={isSaving}
              />
            </label>
            <label className={fieldClass}>
              Formação <span className="font-normal text-muted">(opcional)</span>
              <input
                className={inputClass}
                value={education}
                onChange={(event) => setEducation(event.target.value)}
                maxLength={120}
                placeholder="Ex.: Superior em TI"
                disabled={isSaving}
              />
            </label>
            <label className={fieldClass}>
              Locais desejados <span className="font-normal text-muted">(separados por vírgula)</span>
              <input
                className={inputClass}
                value={locationsText}
                onChange={(event) => setLocationsText(event.target.value)}
                placeholder="Ex.: DF, SP, Nacional"
                disabled={isSaving}
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 border-t border-line pt-3">
            <button
              type="button"
              className={buttonQuietClass}
              onClick={() => setIsEditing(false)}
              disabled={isSaving}
            >
              Cancelar
            </button>
            <button type="submit" className={buttonPrimaryClass} disabled={isSaving}>
              {isSaving ? "Salvando..." : "Salvar perfil"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
