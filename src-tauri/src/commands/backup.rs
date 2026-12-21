use crate::application::backup_service::BackupService;
use crate::commands::error::CommandError;
use crate::commands::workspace::local_workspace_store;
use crate::domain::backup::{BackupInspectionSummary, BackupSettings, BackupSummary};
use crate::domain::workspace::WorkspaceSummary;
use serde::Deserialize;
use std::path::PathBuf;
use tauri::AppHandle;

#[tauri::command]
pub fn get_backup_settings(app: AppHandle) -> Result<BackupSettings, CommandError> {
    local_workspace_store(&app)?
        .backup_settings()
        .map_err(Into::into)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateBackupRequest {
    pub destination_parent_path: String,
    pub keep_last: Option<u32>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoreBackupRequest {
    pub backup_path: String,
    pub destination_parent_path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectBackupRequest {
    pub backup_path: String,
}

#[tauri::command]
pub async fn create_workspace_backup(
    app: AppHandle,
    request: CreateBackupRequest,
) -> Result<BackupSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    let destination = PathBuf::from(request.destination_parent_path);
    let keep_last = request.keep_last;
    tauri::async_runtime::spawn_blocking(move || {
        BackupService::new(store)
            .create(&destination, keep_last)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| CommandError::new("backup_task_error", format!("Falha interna ao criar backup: {error}")))?
}

#[tauri::command]
pub async fn inspect_workspace_backup(
    app: AppHandle,
    request: InspectBackupRequest,
) -> Result<BackupInspectionSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    let backup_path = PathBuf::from(request.backup_path);
    tauri::async_runtime::spawn_blocking(move || {
        BackupService::new(store)
            .inspect(&backup_path)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| CommandError::new("backup_task_error", format!("Falha interna ao inspecionar backup: {error}")))?
}

#[tauri::command]
pub async fn restore_workspace_backup(
    app: AppHandle,
    request: RestoreBackupRequest,
) -> Result<WorkspaceSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    let backup_path = PathBuf::from(request.backup_path);
    let destination = PathBuf::from(request.destination_parent_path);
    tauri::async_runtime::spawn_blocking(move || {
        BackupService::new(store)
            .restore(&backup_path, &destination)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| CommandError::new("backup_task_error", format!("Falha interna ao restaurar backup: {error}")))?
}
