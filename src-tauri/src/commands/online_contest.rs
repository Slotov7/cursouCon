use crate::application::online_contest_service::OnlineContestService;
use crate::commands::error::CommandError;
use crate::commands::workspace::local_workspace_store;
use crate::domain::online_contest::{
    OnlineContestRefreshResult, OnlineContestSnapshot, ACHE_CONCURSOS_SOURCE_NAME,
    ACHE_CONCURSOS_SOURCE_URL,
};
use crate::infrastructure::contest_source::{fetch_ache_concursos, fetch_ache_notice};
use serde::Deserialize;
use tauri::AppHandle;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetOnlineContestFavoriteRequest {
    pub opportunity_id: String,
    pub is_favorite: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveOnlineContestNoticeRequest {
    pub opportunity_id: String,
}

#[tauri::command]
pub fn get_online_contests(app: AppHandle) -> Result<OnlineContestSnapshot, CommandError> {
    let store = local_workspace_store(&app)?;
    OnlineContestService::new(store)
        .list()
        .map_err(CommandError::from)
}

#[tauri::command]
pub async fn refresh_online_contests(
    app: AppHandle,
) -> Result<OnlineContestRefreshResult, CommandError> {
    let store = local_workspace_store(&app)?;
    let fetched = match fetch_ache_concursos().await {
        Ok(fetched) => fetched,
        Err(error) => {
            let message = error.to_string();
            let _ = tauri::async_runtime::spawn_blocking(move || {
                OnlineContestService::new(store).record_failure(
                    ACHE_CONCURSOS_SOURCE_NAME,
                    ACHE_CONCURSOS_SOURCE_URL,
                    &message,
                )
            })
            .await;
            return Err(CommandError::from(error));
        }
    };
    tauri::async_runtime::spawn_blocking(move || {
        OnlineContestService::new(store)
            .refresh(
                ACHE_CONCURSOS_SOURCE_NAME,
                ACHE_CONCURSOS_SOURCE_URL,
                fetched,
            )
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| {
        CommandError::new(
            "online_contest_task_error",
            format!("Falha interna ao salvar busca online: {error}"),
        )
    })?
}

#[tauri::command]
pub fn set_online_contest_favorite(
    app: AppHandle,
    request: SetOnlineContestFavoriteRequest,
) -> Result<OnlineContestSnapshot, CommandError> {
    let store = local_workspace_store(&app)?;
    OnlineContestService::new(store)
        .set_favorite(request.opportunity_id, request.is_favorite)
        .map_err(CommandError::from)
}

#[tauri::command]
pub async fn save_online_contest_notice(
    app: AppHandle,
    request: SaveOnlineContestNoticeRequest,
) -> Result<OnlineContestSnapshot, CommandError> {
    let store_for_url = local_workspace_store(&app)?;
    let opportunity_id_for_url = request.opportunity_id.clone();
    let source_url = tauri::async_runtime::spawn_blocking(move || {
        OnlineContestService::new(store_for_url)
            .source_url(&opportunity_id_for_url)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| {
        CommandError::new(
            "online_contest_task_error",
            format!("Falha interna ao ler URL do concurso: {error}"),
        )
    })??;
    let notice = fetch_ache_notice(&source_url)
        .await
        .map_err(CommandError::from)?;
    let store_for_save = local_workspace_store(&app)?;
    let opportunity_id = request.opportunity_id;
    tauri::async_runtime::spawn_blocking(move || {
        OnlineContestService::new(store_for_save)
            .save_notice(opportunity_id, notice)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| {
        CommandError::new(
            "online_contest_task_error",
            format!("Falha interna ao salvar edital baixado: {error}"),
        )
    })?
}
