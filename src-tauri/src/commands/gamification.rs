use crate::application::gamification_service::GamificationService;
use crate::commands::error::CommandError;
use crate::commands::workspace::local_workspace_store;
use crate::domain::gamification::GamificationOverview;
use serde::Deserialize;
use tauri::AppHandle;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GetGamificationOverviewRequest {
    pub as_of_date: String,
}

#[tauri::command]
pub fn get_gamification_overview(
    app: AppHandle,
    request: GetGamificationOverviewRequest,
) -> Result<GamificationOverview, CommandError> {
    let store = local_workspace_store(&app)?;
    GamificationService::new(store)
        .overview(request.as_of_date)
        .map_err(CommandError::from)
}
