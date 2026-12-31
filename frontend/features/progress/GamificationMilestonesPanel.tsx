import type {
  GamificationMilestone,
  GamificationOverview,
} from "../../shared/desktop/contracts";
import { Eyebrow } from "../../shared/ui/primitives";

type GamificationMilestonesPanelProps = {
  overview: GamificationOverview | null;
  isLoading: boolean;
  error: string | null;
};

export function GamificationMilestonesPanel({
  overview,
  isLoading,
  error,
}: GamificationMilestonesPanelProps) {
  const completedMissions = overview?.weeklyMissions.filter((item) => item.completed).length ?? 0;
  const totalMissions = overview?.weeklyMissions.length ?? 0;
  const completedAchievements = overview?.achievements.filter((item) => item.completed).length ?? 0;
  const totalAchievements = overview?.achievements.length ?? 0;

  return (
    <details
      className="glass-card rounded-2xl p-5 shadow-xs lg:p-6"
      aria-labelledby="gamification-milestones-title"
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-start justify-between gap-3 marker:hidden">
        <div>
          <Eyebrow>Conquistas e missões semanais</Eyebrow>
          <h3 id="gamification-milestones-title" className="mt-1 font-heading text-base font-bold text-ink">
            Marcos de constância
            {overview ? ` · ${completedMissions}/${totalMissions} missões · ${completedAchievements}/${totalAchievements} conquistas` : ""}
          </h3>
          <p className="mt-1 text-xs text-muted">
            {overview
              ? `Semana ${overview.weekStart} a ${overview.weekEnd} · Regras v${overview.rulesVersion}. Clique para ver detalhes.`
              : "Regras transparentes e concessão única de XP por marco."}
          </p>
        </div>
        {overview && overview.newlyAwardedXp > 0 && (
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            +{overview.newlyAwardedXp} XP concedidos agora
          </span>
        )}
      </summary>

      <div className="mt-4 grid gap-5 border-t border-line pt-4">

      {isLoading ? (
        <p className="text-sm text-muted" aria-live="polite">Carregando conquistas e missões...</p>
      ) : error ? (
        <p className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-xs text-danger" role="alert">
          {error}
        </p>
      ) : overview ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="grid content-start gap-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted">
              Missões da semana
            </h4>
            {overview.weeklyMissions.map((mission) => (
              <MilestoneCard key={mission.id} milestone={mission} />
            ))}
          </div>
          <div className="grid content-start gap-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted">
              Conquistas permanentes
            </h4>
            {overview.achievements.map((achievement) => (
              <MilestoneCard key={achievement.id} milestone={achievement} />
            ))}
          </div>
        </div>
      ) : null}
      </div>
    </details>
  );
}

function MilestoneCard({ milestone }: { milestone: GamificationMilestone }) {
  const percent =
    milestone.target > 0
      ? Math.min(100, Math.round((milestone.progress / milestone.target) * 100))
      : 0;

  return (
    <article className="rounded-xl border border-line bg-paper/60 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h5 className="text-sm font-bold text-ink">{milestone.title}</h5>
          <p className="mt-1 text-xs leading-relaxed text-muted">{milestone.ruleDescription}</p>
        </div>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
            milestone.awarded
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
          }`}
        >
          {milestone.awarded ? `Concluído · +${milestone.rewardXp} XP` : `+${milestone.rewardXp} XP`}
        </span>
      </div>
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full border border-line bg-paper-deep">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            milestone.completed ? "bg-emerald-500" : "bg-blue-500"
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted">
        <span className="font-mono tabular-nums">
          {milestone.progress} / {milestone.target}
        </span>
        <span>
          {milestone.awarded
            ? "Prêmio já concedido (não duplica)"
            : `${percent}% concluído`}
        </span>
      </div>
    </article>
  );
}
