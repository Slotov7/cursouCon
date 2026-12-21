use crate::application::revision_service::RevisionService;
use crate::commands::error::CommandError;
use crate::commands::workspace::local_workspace_store;
use crate::domain::revision::{RevisionSummary, SyncDestinationSettings};
use crate::domain::workspace::WorkspaceSummary;
use serde::Deserialize;
use std::path::{Path, PathBuf};
use tauri::AppHandle;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListWorkspaceRevisionsRequest {
    pub workspace_path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreWorkspaceRevisionRequest {
    pub workspace_path: String,
    pub revision_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishWorkspaceRevisionRequest {
    pub destination_parent_path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigureSyncDestinationRequest {
    pub enabled: bool,
    pub destination_parent_path: Option<String>,
}

#[tauri::command]
pub async fn create_workspace_revision(app: AppHandle) -> Result<RevisionSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        RevisionService::new(store)
            .publish()
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| CommandError::new("revision_task_error", format!("Falha interna ao preparar revisão: {error}")))?
}

#[tauri::command]
pub async fn publish_workspace_revision(
    app: AppHandle,
    request: PublishWorkspaceRevisionRequest,
) -> Result<RevisionSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    let destination = PathBuf::from(request.destination_parent_path);
    tauri::async_runtime::spawn_blocking(move || {
        RevisionService::new(store)
            .publish_to(&destination)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| CommandError::new("revision_task_error", format!("Falha interna ao publicar revisão: {error}")))?
}

#[tauri::command]
pub async fn publish_configured_workspace_revision(
    app: AppHandle,
) -> Result<RevisionSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        RevisionService::new(store)
            .publish_configured()
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| CommandError::new("revision_task_error", format!("Falha interna ao publicar revisão: {error}")))?
}

#[tauri::command]
pub fn get_sync_destination_settings(
    app: AppHandle,
) -> Result<SyncDestinationSettings, CommandError> {
    let store = local_workspace_store(&app)?;
    RevisionService::new(store)
        .sync_settings()
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn configure_sync_destination(
    app: AppHandle,
    request: ConfigureSyncDestinationRequest,
) -> Result<SyncDestinationSettings, CommandError> {
    let store = local_workspace_store(&app)?;
    let destination_path = request.destination_parent_path.as_deref().map(Path::new);
    RevisionService::new(store)
        .configure_sync(request.enabled, destination_path)
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn get_workspace_revisions(
    app: AppHandle,
    request: ListWorkspaceRevisionsRequest,
) -> Result<Vec<RevisionSummary>, CommandError> {
    let store = local_workspace_store(&app)?;
    RevisionService::new(store)
        .list(Path::new(&request.workspace_path))
        .map_err(CommandError::from)
}

#[tauri::command]
pub async fn restore_workspace_revision(
    app: AppHandle,
    request: RestoreWorkspaceRevisionRequest,
) -> Result<WorkspaceSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    let workspace_path = PathBuf::from(request.workspace_path);
    let revision_id = request.revision_id;
    tauri::async_runtime::spawn_blocking(move || {
        RevisionService::new(store)
            .restore(&workspace_path, &revision_id)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| CommandError::new("revision_task_error", format!("Falha interna ao restaurar revisão: {error}")))?
}
