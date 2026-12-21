use serde::Serialize;

pub const GAMIFICATION_MILESTONES_RULES_VERSION: i64 = 1;
pub const ACHIEVEMENT_SOURCE_TYPE: &str = "achievement";
pub const WEEKLY_MISSION_SOURCE_TYPE: &str = "weekly_mission";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MilestoneKind {
    Achievement,
    WeeklyMission,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GamificationMilestone {
    pub id: String,
    pub kind: MilestoneKind,
    pub title: String,
    pub rule_description: String,
    pub progress: i64,
    pub target: i64,
    pub reward_xp: i64,
    pub completed: bool,
    pub awarded: bool,
    pub awarded_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GamificationOverview {
    pub as_of_date: String,
    pub week_start: String,
    pub week_end: String,
    pub rules_version: i64,
    pub newly_awarded_xp: i64,
    pub achievements: Vec<GamificationMilestone>,
    pub weekly_missions: Vec<GamificationMilestone>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct GamificationMetrics {
    pub total_completed_sessions: i64,
    pub total_first_attempt_questions: i64,
    pub total_completed_reviews: i64,
    pub longest_streak_days: i64,
    pub weekly_completed_sessions: i64,
    pub weekly_first_attempt_questions: i64,
    pub weekly_completed_reviews: i64,
}

pub struct MilestoneDraft {
    pub source_type: &'static str,
    pub source_id: String,
    pub milestone: GamificationMilestone,
}

pub fn evaluate_gamification_milestones(
    metrics: GamificationMetrics,
    week_start: &str,
) -> Vec<MilestoneDraft> {
    let mut drafts = Vec::with_capacity(8);

    // Conquistas permanentes (source_type = "achievement")
    drafts.push(make_draft(
        ACHIEVEMENT_SOURCE_TYPE,
        "first_session".to_string(),
        MilestoneKind::Achievement,
        "Primeira sessão concluída",
        "Conclua 1 sessão de estudo registrada neste espaço.",
        metrics.total_completed_sessions,
        1,
        20,
    ));
    drafts.push(make_draft(
        ACHIEVEMENT_SOURCE_TYPE,
        "sessions_10".to_string(),
        MilestoneKind::Achievement,
        "Ritmo consistente",
        "Conclua 10 sessões de estudo acumuladas.",
        metrics.total_completed_sessions,
        10,
        50,
    ));
    drafts.push(make_draft(
        ACHIEVEMENT_SOURCE_TYPE,
        "questions_50".to_string(),
        MilestoneKind::Achievement,
        "Prática constante",
        "Responda 50 questões objetivas em primeira tentativa (excluindo anuladas).",
        metrics.total_first_attempt_questions,
        50,
        60,
    ));
    drafts.push(make_draft(
        ACHIEVEMENT_SOURCE_TYPE,
        "reviews_10".to_string(),
        MilestoneKind::Achievement,
        "Memória ativa",
        "Conclua 10 revisões de assunto agendadas.",
        metrics.total_completed_reviews,
        10,
        40,
    ));
    drafts.push(make_draft(
        ACHIEVEMENT_SOURCE_TYPE,
        "streak_7".to_string(),
        MilestoneKind::Achievement,
        "Semana planejada",
        "Alcance uma sequência de 7 dias planejados com estudo concluído ou parcial.",
        metrics.longest_streak_days,
        7,
        70,
    ));

    // Missões semanais (source_type = "weekly_mission", chave vinculada à semana)
    drafts.push(make_draft(
        WEEKLY_MISSION_SOURCE_TYPE,
        format!("week:{week_start}:sessions_3"),
        MilestoneKind::WeeklyMission,
        "3 sessões na semana",
        "Conclua 3 sessões de estudo entre segunda e domingo desta semana.",
        metrics.weekly_completed_sessions,
        3,
        25,
    ));
    drafts.push(make_draft(
        WEEKLY_MISSION_SOURCE_TYPE,
        format!("week:{week_start}:questions_20"),
        MilestoneKind::WeeklyMission,
        "20 questões inéditas na semana",
        "Resolva 20 questões em primeira tentativa nesta semana (excluindo anuladas).",
        metrics.weekly_first_attempt_questions,
        20,
        30,
    ));
    drafts.push(make_draft(
        WEEKLY_MISSION_SOURCE_TYPE,
        format!("week:{week_start}:reviews_3"),
        MilestoneKind::WeeklyMission,
        "3 revisões na semana",
        "Conclua 3 revisões de assunto agendadas nesta semana.",
        metrics.weekly_completed_reviews,
        3,
        20,
    ));

    drafts
}

#[allow(clippy::too_many_arguments)]
fn make_draft(
    source_type: &'static str,
    source_id: String,
    kind: MilestoneKind,
    title: &str,
    rule_description: &str,
    raw_progress: i64,
    target: i64,
    reward_xp: i64,
) -> MilestoneDraft {
    let clamped_progress = raw_progress.max(0).min(target);
    let completed = raw_progress >= target;
    MilestoneDraft {
        source_type,
        source_id: source_id.clone(),
        milestone: GamificationMilestone {
            id: source_id,
            kind,
            title: title.to_string(),
            rule_description: rule_description.to_string(),
            progress: clamped_progress,
            target,
            reward_xp,
            completed,
            awarded: false,
            awarded_at: None,
        },
    }
}

/// Calcula o intervalo segunda-feira..domingo (YYYY-MM-DD) que contém `iso_date`.
pub fn week_bounds_for_date(iso_date: &str) -> Result<(String, String), String> {
    let (year, month, day) = parse_iso_date(iso_date)?;
    let days = days_from_civil(year, month, day);
    // 1970-01-01 foi quinta-feira (índice 3 considerando segunda = 0).
    let weekday_from_monday = (days + 3).rem_euclid(7);
    let monday = days - weekday_from_monday;
    let sunday = monday + 6;
    Ok((format_civil_date(monday), format_civil_date(sunday)))
}

fn parse_iso_date(value: &str) -> Result<(i64, u32, u32), String> {
    let trimmed = value.trim();
    let parts: Vec<&str> = trimmed.split('-').collect();
    if parts.len() != 3 || parts[0].len() != 4 || parts[1].len() != 2 || parts[2].len() != 2 {
        return Err("Informe uma data válida no formato AAAA-MM-DD.".to_string());
    }
    let year: i64 = parts[0]
        .parse()
        .map_err(|_| "Ano inválido na data informada.".to_string())?;
    let month: u32 = parts[1]
        .parse()
        .map_err(|_| "Mês inválido na data informada.".to_string())?;
    let day: u32 = parts[2]
        .parse()
        .map_err(|_| "Dia inválido na data informada.".to_string())?;
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return Err("Data fora do intervalo de calendário.".to_string());
    }
    let days = days_from_civil(year, month, day);
    if format_civil_date(days) != trimmed {
        return Err("Data inexistente no calendário.".to_string());
    }
    Ok((year, month, day))
}

fn days_from_civil(year: i64, month: u32, day: u32) -> i64 {
    let y = year - i64::from(month <= 2);
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let m = i64::from(month);
    let d = i64::from(day);
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn format_civil_date(days: i64) -> String {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    let year = y + i64::from(m <= 2);
    format!("{year:04}-{m:02}-{d:02}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_monday_to_sunday_week_bounds() {
        assert_eq!(
            week_bounds_for_date("2026-12-20").expect("domingo válido"),
            ("2026-12-14".to_string(), "2026-12-20".to_string())
        );
        assert_eq!(
            week_bounds_for_date("2026-12-14").expect("segunda válida"),
            ("2026-12-14".to_string(), "2026-12-20".to_string())
        );
        assert!(week_bounds_for_date("2026-02-30").is_err());
    }

    #[test]
    fn evaluates_achievements_and_weekly_missions_deterministically() {
        let drafts = evaluate_gamification_milestones(
            GamificationMetrics {
                total_completed_sessions: 12,
                total_first_attempt_questions: 45,
                total_completed_reviews: 10,
                longest_streak_days: 7,
                weekly_completed_sessions: 3,
                weekly_first_attempt_questions: 10,
                weekly_completed_reviews: 0,
            },
            "2026-12-14",
        );

        let completed_ids: Vec<&str> = drafts
            .iter()
            .filter(|draft| draft.milestone.completed)
            .map(|draft| draft.source_id.as_str())
            .collect();
        assert_eq!(
            completed_ids,
            vec![
                "first_session",
                "sessions_10",
                "reviews_10",
                "streak_7",
                "week:2026-12-14:sessions_3",
            ]
        );
    }
}
