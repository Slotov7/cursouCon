use super::{map_database_error, map_io_error, workspace_store::LocalWorkspaceStore};
use crate::application::workspace_service::{WorkspaceError, WorkspaceStore};
use crate::domain::workspace::WorkspaceManifest;
use rusqlite::{params, Connection, OptionalExtension};
use std::fs;
use std::path::Path;

pub(crate) const CURRENT_SCHEMA_VERSION: i64 = 37;

impl LocalWorkspaceStore {
    pub(crate) fn prepare_active_database(
        &self,
        manifest: &WorkspaceManifest,
    ) -> Result<(), WorkspaceError> {
        let database_file = self.active_database_file(manifest.workspace_id);
        let database_directory = database_file.parent().ok_or_else(|| {
            WorkspaceError::Database(
                "Não foi possível determinar a pasta do banco local.".to_string(),
            )
        })?;

        fs::create_dir_all(database_directory)
            .map_err(|error| map_io_error("criar o banco local", error))?;
        let mut connection = Connection::open(&database_file)
            .map_err(|error| WorkspaceError::Database(format!("abrir o banco local: {error}")))?;
        enable_foreign_keys(&connection)?;
        ensure_pre_migration_recovery(&connection, database_directory)?;
        apply_migrations(&mut connection)?;
        ensure_workspace_metadata(&connection, manifest)
    }

    pub(crate) fn active_database(&self) -> Result<Connection, WorkspaceError> {
        let record = self
            .active_workspace()?
            .ok_or(WorkspaceError::NoActiveWorkspace)?;
        let database_file = self.active_database_file(record.manifest.workspace_id);
        let connection = Connection::open(database_file)
            .map_err(|error| WorkspaceError::Database(format!("abrir o banco local: {error}")))?;
        enable_foreign_keys(&connection)?;

        Ok(connection)
    }
}

fn enable_foreign_keys(connection: &Connection) -> Result<(), WorkspaceError> {
    connection
        .busy_timeout(std::time::Duration::from_secs(5))
        .map_err(|error| map_database_error("configurar espera do banco local", error))?;
    connection
        .execute_batch("PRAGMA foreign_keys = ON;")
        .map_err(|error| map_database_error("ativar integridade", error))
}

const PRE_MIGRATION_RECOVERY_DIRECTORY: &str = "recovery";
const PRE_MIGRATION_RECOVERY_LIMIT: usize = 5;

/// Copia o banco para `recovery/` antes de aplicar qualquer migração pendente.
///
/// A cópia usa `VACUUM INTO`, que gera um arquivo SQLite consistente sem copiar
/// o banco aberto byte a byte. O arquivo é independente do banco ativo e serve
/// como recuperação caso uma migração futura falhe.
fn ensure_pre_migration_recovery(
    connection: &Connection,
    database_directory: &Path,
) -> Result<(), WorkspaceError> {
    let has_migrations_table: i64 = connection
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master
             WHERE type = 'table' AND name = 'schema_migrations'",
            [],
            |row| row.get(0),
        )
        .map_err(|error| map_database_error("verificar controle de migração", error))?;
    if has_migrations_table == 0 {
        // Banco novo: não há dados a preservar antes da primeira migração.
        return Ok(());
    }

    let current_version: i64 = connection
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )
        .map_err(|error| map_database_error("ler versão do esquema", error))?;
    if current_version >= CURRENT_SCHEMA_VERSION {
        return Ok(());
    }

    let recovery_directory = database_directory.join(PRE_MIGRATION_RECOVERY_DIRECTORY);
    fs::create_dir_all(&recovery_directory)
        .map_err(|error| map_io_error("criar pasta de recuperação", error))?;
    let created_at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0);
    let recovery_file = recovery_directory.join(format!(
        "pre-migration-v{current_version}-{created_at}.sqlite3"
    ));
    let recovery_path = recovery_file.to_string_lossy().to_string();

    connection
        .execute("VACUUM INTO ?1", params![recovery_path])
        .map_err(|error| map_database_error("criar recuperação antes da migração", error))?;

    prune_old_recovery_files(&recovery_directory);
    Ok(())
}

/// Mantém apenas as recuperações mais recentes; falhas de limpeza não impedem
/// a abertura do espaço nem apagam a cópia recém-criada.
fn prune_old_recovery_files(recovery_directory: &Path) {
    let Ok(entries) = fs::read_dir(recovery_directory) else {
        return;
    };
    let mut recovery_files: Vec<_> = entries
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.extension()
                .is_some_and(|extension| extension.to_string_lossy() == "sqlite3")
                && path
                    .file_name()
                    .is_some_and(|name| name.to_string_lossy().starts_with("pre-migration-"))
        })
        .collect();
    if recovery_files.len() <= PRE_MIGRATION_RECOVERY_LIMIT {
        return;
    }

    recovery_files.sort_by_key(|path| parse_recovery_sort_key(path));
    let excess = recovery_files.len() - PRE_MIGRATION_RECOVERY_LIMIT;
    for path in recovery_files.into_iter().take(excess) {
        let _ = fs::remove_file(path);
    }
}

fn parse_recovery_sort_key(path: &Path) -> (u64, u128, String) {
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let parsed = file_name
        .strip_prefix("pre-migration-v")
        .and_then(|rest| rest.strip_suffix(".sqlite3"))
        .and_then(|rest| rest.split_once('-'))
        .and_then(|(version, timestamp)| {
            Some((version.parse::<u64>().ok()?, timestamp.parse::<u128>().ok()?))
        });
    match parsed {
        Some((version, timestamp)) => (version, timestamp, file_name),
        None => (0, 0, file_name),
    }
}

fn apply_migrations(connection: &mut Connection) -> Result<(), WorkspaceError> {
    let transaction = connection
        .transaction()
        .map_err(|error| map_database_error("iniciar migração", error))?;
    transaction
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );",
        )
        .map_err(|error| map_database_error("criar controle de migração", error))?;

    let current_version: i64 = transaction
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )
        .map_err(|error| map_database_error("ler versão do esquema", error))?;

    if current_version > CURRENT_SCHEMA_VERSION {
        return Err(WorkspaceError::Database(
            "o banco local foi criado por uma versão mais nova".to_string(),
        ));
    }

    let migrations = [
        (1_i64, include_str!("../../migrations/001_initial.sql")),
        (
            2_i64,
            include_str!("../../migrations/002_study_plan_indexes.sql"),
        ),
        (
            3_i64,
            include_str!("../../migrations/003_study_tasks_indexes.sql"),
        ),
        (
            4_i64,
            include_str!("../../migrations/004_study_session_pause.sql"),
        ),
        (5_i64, include_str!("../../migrations/005_materials.sql")),
        (6_i64, include_str!("../../migrations/006_notes.sql")),
        (
            7_i64,
            include_str!("../../migrations/007_material_reading.sql"),
        ),
        (8_i64, include_str!("../../migrations/008_questions.sql")),
        (
            9_i64,
            include_str!("../../migrations/009_question_content_hash.sql"),
        ),
        (
            10_i64,
            include_str!("../../migrations/010_question_attachments.sql"),
        ),
        (
            11_i64,
            include_str!("../../migrations/011_question_error_notebook.sql"),
        ),
        (
            12_i64,
            include_str!("../../migrations/012_dynamic_notebook_filters.sql"),
        ),
        (
            13_i64,
            include_str!("../../migrations/013_manual_contests.sql"),
        ),
        (
            14_i64,
            include_str!("../../migrations/014_study_reviews.sql"),
        ),
        (
            15_i64,
            include_str!("../../migrations/015_subject_study_status.sql"),
        ),
        (
            16_i64,
            include_str!("../../migrations/016_study_planning.sql"),
        ),
        (
            17_i64,
            include_str!("../../migrations/017_study_review_reserve.sql"),
        ),
        (
            18_i64,
            include_str!("../../migrations/018_study_cycle_step.sql"),
        ),
        (
            19_i64,
            include_str!("../../migrations/019_cycle_slot_subject_scope.sql"),
        ),
        (
            20_i64,
            include_str!("../../migrations/020_study_session_reflection.sql"),
        ),
        (
            21_i64,
            include_str!("../../migrations/021_material_tags.sql"),
        ),
        (
            22_i64,
            include_str!("../../migrations/022_material_links.sql"),
        ),
        (
            23_i64,
            include_str!("../../migrations/023_manual_study_duration_corrections.sql"),
        ),
        (
            24_i64,
            include_str!("../../migrations/024_preparation_exam_config.sql"),
        ),
        (
            25_i64,
            include_str!("../../migrations/025_manual_contest_notice.sql"),
        ),
        (
            26_i64,
            include_str!("../../migrations/026_preparation_reference_status.sql"),
        ),
        (
            27_i64,
            include_str!("../../migrations/027_preparation_board.sql"),
        ),
        (
            28_i64,
            include_str!("../../migrations/028_study_task_material.sql"),
        ),
        (
            29_i64,
            include_str!("../../migrations/029_external_question_batches.sql"),
        ),
        (
            30_i64,
            include_str!("../../migrations/030_question_revisions.sql"),
        ),
        (
            31_i64,
            include_str!("../../migrations/031_question_contest_relations.sql"),
        ),
        (
            32_i64,
            include_str!("../../migrations/032_discursive_questions.sql"),
        ),
        (33_i64, include_str!("../../migrations/033_simulations.sql")),
        (
            34_i64,
            include_str!("../../migrations/034_online_contests.sql"),
        ),
        (35_i64, include_str!("../../migrations/035_flashcards.sql")),
        (
            36_i64,
            include_str!("../../migrations/036_interest_profile.sql"),
        ),
        (
            37_i64,
            include_str!("../../migrations/037_subject_reuse.sql"),
        ),
    ];

    for (version, sql) in migrations {
        if current_version >= version {
            continue;
        }

        transaction
            .execute_batch(sql)
            .map_err(|error| map_database_error(&format!("executar migração {version}"), error))?;
        transaction
            .execute(
                "INSERT INTO schema_migrations (version) VALUES (?1)",
                params![version],
            )
            .map_err(|error| map_database_error(&format!("registrar migração {version}"), error))?;
    }

    transaction
        .commit()
        .map_err(|error| map_database_error("confirmar migração", error))
}

fn ensure_workspace_metadata(
    connection: &Connection,
    manifest: &WorkspaceManifest,
) -> Result<(), WorkspaceError> {
    let existing: Option<(String, String, i64)> = connection
        .query_row(
            "SELECT workspace_id, name, format_version FROM workspace_metadata LIMIT 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()
        .map_err(|error| map_database_error("ler metadados do espaço", error))?;

    if let Some((workspace_id, name, format_version)) = existing {
        let expected_id = manifest.workspace_id.to_string();
        if workspace_id != expected_id
            || name != manifest.name
            || format_version != i64::from(manifest.format_version)
        {
            return Err(WorkspaceError::InvalidWorkspace(
                "o banco local não corresponde ao manifesto".to_string(),
            ));
        }
        return Ok(());
    }

    connection
        .execute(
            "INSERT INTO workspace_metadata (workspace_id, name, format_version) VALUES (?1, ?2, ?3)",
            params![manifest.workspace_id.to_string(), &manifest.name, manifest.format_version],
        )
        .map_err(|error| map_database_error("gravar metadados do espaço", error))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::application::study_plan_service::StudyPlanStore;
    use crate::application::workspace_service::WorkspaceStore;
    use crate::domain::study_plan::CreatePreparationInput;
    use uuid::Uuid;

    fn fixture_store(
        prefix: &str,
    ) -> (LocalWorkspaceStore, std::path::PathBuf, std::path::PathBuf) {
        let workspace_path = std::env::temp_dir().join(format!("{prefix}-{}", Uuid::new_v4()));
        let app_data_dir = std::env::temp_dir().join(format!("{prefix}-data-{}", Uuid::new_v4()));
        let store = LocalWorkspaceStore::new(app_data_dir.clone());
        (store, workspace_path, app_data_dir)
    }

    fn set_older_schema(store: &LocalWorkspaceStore) {
        let connection = store
            .active_database()
            .expect("o banco ativo deve abrir para preparar a fixture");
        connection
            .execute_batch(
                "DROP INDEX IF EXISTS idx_subjects_shared_from;
                 ALTER TABLE subjects DROP COLUMN shared_from_subject_id;
                 DROP TABLE IF EXISTS interest_profile;
                 DROP TABLE IF EXISTS flashcard_reviews;
                 DROP TABLE IF EXISTS flashcards;
                 DROP TABLE IF EXISTS discursive_attempts;
                 DROP TABLE IF EXISTS discursive_question_details;
                 DROP TABLE IF EXISTS simulation_diagnostics;
                 DROP TABLE IF EXISTS simulation_results;
                 DROP TABLE IF EXISTS simulation_answers;
                 DROP TABLE IF EXISTS simulation_questions;
                 DROP TABLE IF EXISTS simulations;
                 DROP TABLE IF EXISTS online_contest_source_state;
                 DROP TABLE IF EXISTS online_contest_history;
                 DROP TABLE IF EXISTS online_contest_opportunities;
                 ALTER TABLE questions DROP COLUMN is_discursive;
                 DELETE FROM schema_migrations WHERE version >= 32;",
            )
            .expect("a fixture deve voltar ao esquema anterior");
    }

    #[test]
    fn new_workspace_does_not_create_a_pre_migration_recovery() {
        let (store, workspace_path, app_data_dir) = fixture_store("cursoucon-recovery-new");
        let record = store
            .create_workspace(&workspace_path, "Espaço novo")
            .expect("o espaço deve ser criado");
        let recovery_directory = store
            .active_database_file(record.manifest.workspace_id)
            .parent()
            .expect("o banco deve ter uma pasta")
            .join(PRE_MIGRATION_RECOVERY_DIRECTORY);

        assert!(!recovery_directory.exists());
        let _ = fs::remove_dir_all(workspace_path);
        let _ = fs::remove_dir_all(app_data_dir);
    }

    #[test]
    fn creates_a_consistent_recovery_before_applying_pending_migrations() {
        let (store, workspace_path, app_data_dir) = fixture_store("cursoucon-recovery");
        let record = store
            .create_workspace(&workspace_path, "Espaço antigo")
            .expect("o espaço deve ser criado");
        store
            .create_preparation(&CreatePreparationInput {
                name: "Preparação preservada".to_string(),
                organization: None,
                role: None,
                board: None,
                exam_date: None,
                make_primary: true,
            })
            .expect("a preparação deve ser criada");
        set_older_schema(&store);
        let database_file = store.active_database_file(record.manifest.workspace_id);

        store
            .open_workspace(&workspace_path)
            .expect("a migração pendente deve ser aplicada");

        let recovery_directory = database_file
            .parent()
            .expect("o banco deve ter uma pasta")
            .join(PRE_MIGRATION_RECOVERY_DIRECTORY);
        let recovery_files: Vec<_> = fs::read_dir(&recovery_directory)
            .expect("a pasta de recuperação deve existir")
            .filter_map(Result::ok)
            .collect();
        assert_eq!(recovery_files.len(), 1);

        let recovery_connection =
            Connection::open(recovery_files[0].path()).expect("a cópia de recuperação deve abrir");
        let preparation_count: i64 = recovery_connection
            .query_row("SELECT COUNT(*) FROM preparations", [], |row| row.get(0))
            .expect("os dados anteriores devem estar na cópia");
        assert_eq!(preparation_count, 1);

        let _ = fs::remove_dir_all(workspace_path);
        let _ = fs::remove_dir_all(app_data_dir);
    }
}
