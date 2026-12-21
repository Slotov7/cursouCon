use super::{map_database_error, workspace_store::LocalWorkspaceStore};
use crate::application::interest_profile_service::InterestProfileStore;
use crate::application::workspace_service::WorkspaceError;
use crate::domain::interest_profile::{InterestProfile, ItSpecialty, SaveInterestProfileInput};
use rusqlite::{params, OptionalExtension};

impl InterestProfileStore for LocalWorkspaceStore {
    fn get_interest_profile(&self) -> Result<InterestProfile, WorkspaceError> {
        let connection = self.active_database()?;
        let row: Option<(String, String, Option<String>, String, String)> = connection
            .query_row(
                "SELECT areas_json, it_specialties_json, education, preferred_locations_json, updated_at
                 FROM interest_profile
                 WHERE id = 1",
                [],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                    ))
                },
            )
            .optional()
            .map_err(|error| map_database_error("ler perfil de interesse", error))?;

        let Some((
            areas_json,
            it_specialties_json,
            education,
            preferred_locations_json,
            updated_at,
        )) = row
        else {
            return Ok(InterestProfile::empty());
        };

        let areas: Vec<String> = serde_json::from_str(&areas_json).map_err(|error| {
            WorkspaceError::Database(format!("decodificar áreas de interesse: {error}"))
        })?;
        let it_specialties: Vec<ItSpecialty> =
            serde_json::from_str(&it_specialties_json).map_err(|error| {
                WorkspaceError::Database(format!("decodificar especialidades de TI: {error}"))
            })?;
        let preferred_locations: Vec<String> = serde_json::from_str(&preferred_locations_json)
            .map_err(|error| {
                WorkspaceError::Database(format!("decodificar locais desejados: {error}"))
            })?;

        Ok(InterestProfile {
            areas,
            it_specialties,
            education,
            preferred_locations,
            updated_at: Some(updated_at),
        })
    }

    fn save_interest_profile(
        &self,
        input: &SaveInterestProfileInput,
    ) -> Result<InterestProfile, WorkspaceError> {
        let connection = self.active_database()?;
        let areas_json = serde_json::to_string(&input.areas).map_err(|error| {
            WorkspaceError::Database(format!("serializar áreas de interesse: {error}"))
        })?;
        let it_specialties_json =
            serde_json::to_string(&input.it_specialties).map_err(|error| {
                WorkspaceError::Database(format!("serializar especialidades de TI: {error}"))
            })?;
        let preferred_locations_json =
            serde_json::to_string(&input.preferred_locations).map_err(|error| {
                WorkspaceError::Database(format!("serializar locais desejados: {error}"))
            })?;

        connection
            .execute(
                "INSERT INTO interest_profile (
                    id, areas_json, it_specialties_json, education, preferred_locations_json, updated_at
                 )
                 VALUES (1, ?1, ?2, ?3, ?4, CURRENT_TIMESTAMP)
                 ON CONFLICT(id) DO UPDATE SET
                    areas_json = excluded.areas_json,
                    it_specialties_json = excluded.it_specialties_json,
                    education = excluded.education,
                    preferred_locations_json = excluded.preferred_locations_json,
                    updated_at = CURRENT_TIMESTAMP",
                params![
                    areas_json,
                    it_specialties_json,
                    input.education,
                    preferred_locations_json
                ],
            )
            .map_err(|error| map_database_error("salvar perfil de interesse", error))?;

        self.get_interest_profile()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::interest_profile_service::InterestProfileService;
    use crate::application::workspace_service::WorkspaceStore;
    use std::fs;
    use uuid::Uuid;

    #[test]
    fn persists_and_updates_interest_profile_in_sqlite() {
        let workspace_path =
            std::env::temp_dir().join(format!("cursoucon-interest-{}", Uuid::new_v4()));
        let app_data_dir =
            std::env::temp_dir().join(format!("cursoucon-interest-data-{}", Uuid::new_v4()));
        let store = LocalWorkspaceStore::new(app_data_dir.clone());
        store
            .create_workspace(&workspace_path, "Espaço perfil")
            .expect("o espaço deve ser criado");

        let service = InterestProfileService::new(store);
        let initial = service.get().expect("leitura inicial deve funcionar");
        assert!(initial.areas.is_empty());
        assert!(initial.it_specialties.is_empty());
        assert_eq!(initial.updated_at, None);

        let saved = service
            .save(SaveInterestProfileInput {
                areas: vec!["TI".to_string(), "Controle".to_string()],
                it_specialties: ItSpecialty::ALL.to_vec(),
                education: Some("Superior em Sistemas de Informação".to_string()),
                preferred_locations: vec!["DF".to_string(), "Nacional".to_string()],
            })
            .expect("o perfil deve ser salvo");

        assert_eq!(saved.areas, vec!["TI", "Controle"]);
        assert_eq!(saved.it_specialties.len(), 7);
        assert_eq!(
            saved.education.as_deref(),
            Some("Superior em Sistemas de Informação")
        );
        assert_eq!(saved.preferred_locations, vec!["DF", "Nacional"]);
        assert!(saved.updated_at.is_some());

        let reloaded = service.get().expect("o perfil salvo deve persistir");
        assert_eq!(reloaded, saved);

        let _ = fs::remove_dir_all(workspace_path);
        let _ = fs::remove_dir_all(app_data_dir);
    }
}
