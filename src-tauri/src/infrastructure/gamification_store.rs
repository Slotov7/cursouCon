use super::{map_database_error, workspace_store::LocalWorkspaceStore};
use crate::application::gamification_service::GamificationStore;
use crate::application::study_service::StudyStore;
use crate::application::workspace_service::WorkspaceError;
use crate::domain::gamification::{
    evaluate_gamification_milestones, GamificationMetrics, GamificationOverview, MilestoneKind,
    GAMIFICATION_MILESTONES_RULES_VERSION,
};
use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

impl GamificationStore for LocalWorkspaceStore {
    fn sync_and_get_gamification_overview(
        &self,
        as_of_date: &str,
        week_start: &str,
        week_end: &str,
    ) -> Result<GamificationOverview, WorkspaceError> {
        let progress = self.study_progress(as_of_date)?;
        let mut connection = self.active_database()?;
        let transaction = connection
            .transaction()
            .map_err(|error| map_database_error("iniciar sincronização de conquistas", error))?;

        let total_completed_sessions: i64 = transaction
            .query_row(
                "SELECT COUNT(*) FROM study_sessions WHERE status = 'completed'",
                [],
                |row| row.get(0),
            )
            .map_err(|error| map_database_error("contar sessões concluídas", error))?;

        let total_first_attempt_questions: i64 = transaction
            .query_row(
                "WITH ranked AS (
                     SELECT a.question_id, a.result,
                            ROW_NUMBER() OVER (PARTITION BY a.question_id ORDER BY a.answered_at, a.rowid) AS ordinal
                     FROM question_attempts a
                     JOIN questions q ON q.id = a.question_id
                     WHERE q.status <> 'annulled'
                 )
                 SELECT COUNT(*) FROM ranked WHERE ordinal = 1 AND result IN ('correct', 'incorrect')",
                [],
                |row| row.get(0),
            )
            .map_err(|error| map_database_error("contar primeiras tentativas de questões", error))?;

        let total_completed_reviews: i64 = transaction
            .query_row(
                "SELECT COUNT(*) FROM study_reviews WHERE status = 'completed'",
                [],
                |row| row.get(0),
            )
            .map_err(|error| map_database_error("contar revisões concluídas", error))?;

        let weekly_completed_sessions: i64 = transaction
            .query_row(
                "SELECT COUNT(*)
                 FROM study_sessions
                 WHERE status = 'completed'
                   AND date(COALESCE(ended_at, started_at)) BETWEEN ?1 AND ?2",
                params![week_start, week_end],
                |row| row.get(0),
            )
            .map_err(|error| map_database_error("contar sessões da semana", error))?;

        let weekly_first_attempt_questions: i64 = transaction
            .query_row(
                "WITH ranked AS (
                     SELECT a.question_id, a.result, date(a.answered_at) AS answered_date,
                            ROW_NUMBER() OVER (PARTITION BY a.question_id ORDER BY a.answered_at, a.rowid) AS ordinal
                     FROM question_attempts a
                     JOIN questions q ON q.id = a.question_id
                     WHERE q.status <> 'annulled'
                 )
                 SELECT COUNT(*)
                 FROM ranked
                 WHERE ordinal = 1
                   AND result IN ('correct', 'incorrect')
                   AND answered_date BETWEEN ?1 AND ?2",
                params![week_start, week_end],
                |row| row.get(0),
            )
            .map_err(|error| map_database_error("contar questões inéditas da semana", error))?;

        let weekly_completed_reviews: i64 = transaction
            .query_row(
                "SELECT COUNT(*)
                 FROM study_reviews
                 WHERE status = 'completed'
                   AND date(COALESCE(completed_at, due_date)) BETWEEN ?1 AND ?2",
                params![week_start, week_end],
                |row| row.get(0),
            )
            .map_err(|error| map_database_error("contar revisões da semana", error))?;

        let metrics = GamificationMetrics {
            total_completed_sessions,
            total_first_attempt_questions,
            total_completed_reviews,
            longest_streak_days: progress.streak.longest_planned_days,
            weekly_completed_sessions,
            weekly_first_attempt_questions,
            weekly_completed_reviews,
        };

        let mut drafts = evaluate_gamification_milestones(metrics, week_start);
        let mut newly_awarded_xp = 0_i64;

        for draft in &mut drafts {
            if draft.milestone.completed {
                let inserted = transaction
                    .execute(
                        "INSERT OR IGNORE INTO xp_events (id, source_type, source_id, points, rules_version)
                         VALUES (?1, ?2, ?3, ?4, ?5)",
                        params![
                            Uuid::new_v4().to_string(),
                            draft.source_type,
                            &draft.source_id,
                            draft.milestone.reward_xp,
                            GAMIFICATION_MILESTONES_RULES_VERSION,
                        ],
                    )
                    .map_err(|error| map_database_error("conceder XP de marco", error))?;
                if inserted > 0 {
                    newly_awarded_xp += draft.milestone.reward_xp;
                }
            }

            let awarded_at: Option<String> = transaction
                .query_row(
                    "SELECT created_at
                     FROM xp_events
                     WHERE source_type = ?1 AND source_id = ?2",
                    params![draft.source_type, &draft.source_id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|error| map_database_error("consultar concessão de marco", error))?;

            if let Some(timestamp) = awarded_at {
                draft.milestone.awarded = true;
                draft.milestone.awarded_at = Some(timestamp);
            }
        }

        transaction
            .commit()
            .map_err(|error| map_database_error("confirmar sincronização de conquistas", error))?;

        let mut achievements = Vec::new();
        let mut weekly_missions = Vec::new();
        for draft in drafts {
            match draft.milestone.kind {
                MilestoneKind::Achievement => achievements.push(draft.milestone),
                MilestoneKind::WeeklyMission => weekly_missions.push(draft.milestone),
            }
        }

        Ok(GamificationOverview {
            as_of_date: as_of_date.to_string(),
            week_start: week_start.to_string(),
            week_end: week_end.to_string(),
            rules_version: GAMIFICATION_MILESTONES_RULES_VERSION,
            newly_awarded_xp,
            achievements,
            weekly_missions,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::gamification_service::GamificationService;
    use crate::application::study_plan_service::StudyPlanStore;
    use crate::application::workspace_service::WorkspaceStore;
    use crate::domain::study::CreateManualStudyInput;
    use crate::domain::study_plan::CreatePreparationInput;
    use std::fs;

    #[test]
    fn awards_milestone_xp_once_and_never_duplicates() {
        let workspace_path =
            std::env::temp_dir().join(format!("cursoucon-gamification-{}", Uuid::new_v4()));
        let app_data_dir =
            std::env::temp_dir().join(format!("cursoucon-gamification-data-{}", Uuid::new_v4()));
        let store = LocalWorkspaceStore::new(app_data_dir.clone());
        store
            .create_workspace(&workspace_path, "Espaço conquistas")
            .expect("o espaço deve ser criado");
        let preparation = store
            .create_preparation(&CreatePreparationInput {
                name: "Concurso TI".to_string(),
                organization: None,
                role: None,
                board: None,
                exam_date: None,
                make_primary: true,
            })
            .expect("a preparação deve ser criada");

        store
            .create_manual_study(&CreateManualStudyInput {
                preparation_id: preparation.id,
                subject_id: None,
                title: "Estudo inicial".to_string(),
                studied_on: "2026-12-20".to_string(),
                effective_seconds: 1800,
                summary_markdown: None,
                difficulty: None,
                next_steps: None,
            })
            .expect("o estudo manual deve ser salvo");

        let service = GamificationService::new(store);
        let first = service
            .overview("2026-12-20".to_string())
            .expect("primeira avaliação deve funcionar");
        assert_eq!(first.newly_awarded_xp, 20);
        let first_session = first
            .achievements
            .iter()
            .find(|item| item.id == "first_session")
            .expect("conquista first_session deve existir");
        assert!(first_session.completed);
        assert!(first_session.awarded);

        let second = service
            .overview("2026-12-20".to_string())
            .expect("segunda avaliação deve ser idempotente");
        assert_eq!(second.newly_awarded_xp, 0);

        let _ = fs::remove_dir_all(workspace_path);
        let _ = fs::remove_dir_all(app_data_dir);
    }
}
