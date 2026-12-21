use crate::application::interest_profile_service::InterestProfileService;
use crate::commands::error::CommandError;
use crate::commands::workspace::local_workspace_store;
use crate::domain::interest_profile::{InterestProfile, ItSpecialty, SaveInterestProfileInput};
use serde::Deserialize;
use tauri::AppHandle;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveInterestProfileRequest {
    pub areas: Vec<String>,
    pub it_specialties: Vec<ItSpecialty>,
    pub education: Option<String>,
    pub preferred_locations: Vec<String>,
}

#[tauri::command]
pub fn get_interest_profile(app: AppHandle) -> Result<InterestProfile, CommandError> {
    let store = local_workspace_store(&app)?;
    InterestProfileService::new(store)
        .get()
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn save_interest_profile(
    app: AppHandle,
    request: SaveInterestProfileRequest,
) -> Result<InterestProfile, CommandError> {
    let store = local_workspace_store(&app)?;
    InterestProfileService::new(store)
        .save(SaveInterestProfileInput {
            areas: request.areas,
            it_specialties: request.it_specialties,
            education: request.education,
            preferred_locations: request.preferred_locations,
        })
        .map_err(CommandError::from)
}
