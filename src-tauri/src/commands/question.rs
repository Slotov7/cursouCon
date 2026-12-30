use crate::application::question_service::QuestionService;
use crate::commands::error::CommandError;
use crate::commands::workspace::local_workspace_store;
use crate::domain::question::{
    AnswerQuestionInput, AnswerQuestionResult, CreateExternalQuestionBatchInput,
    CreateNotebookInput, CreateQuestionInput, ExternalQuestionBatchSummary, ListQuestionsInput,
    NotebookFilter, NotebookSummary, QuestionAttachmentSourceSummary, QuestionNotebookEntrySummary,
    QuestionOptionInput, QuestionPerformanceSummary, QuestionSummary, ReviseQuestionInput,
    ReviseQuestionResult, SetQuestionContestRelationInput, SetQuestionNotebookInput,
};
use crate::domain::question_transfer::{
    QuestionExportResult, QuestionImportOptions, QuestionImportPreview, QuestionImportResult,
};
use serde::Deserialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionOptionRequest {
    pub key: String,
    pub text: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateQuestionRequest {
    pub question_type: String,
    pub statement_markdown: String,
    pub options: Vec<QuestionOptionRequest>,
    pub answer_key: Option<String>,
    pub explanation_markdown: Option<String>,
    pub source_name: Option<String>,
    pub board: Option<String>,
    pub organization: Option<String>,
    pub role: Option<String>,
    pub exam_year: Option<i64>,
    pub subject_id: Option<String>,
}

impl From<CreateQuestionRequest> for CreateQuestionInput {
    fn from(request: CreateQuestionRequest) -> Self {
        Self {
            question_type: request.question_type,
            statement_markdown: request.statement_markdown,
            options: request
                .options
                .into_iter()
                .map(|option| QuestionOptionInput {
                    key: option.key,
                    text: option.text,
                })
                .collect(),
            answer_key: request.answer_key,
            explanation_markdown: request.explanation_markdown,
            source_name: request.source_name,
            board: request.board,
            organization: request.organization,
            role: request.role,
            exam_year: request.exam_year,
            subject_id: request.subject_id,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateQuestionsBatchRequest {
    pub questions: Vec<CreateQuestionRequest>,
}

#[tauri::command]
pub fn create_questions_batch(
    app: AppHandle,
    request: CreateQuestionsBatchRequest,
) -> Result<usize, CommandError> {
    local_workspace_store(&app)?
        .create_questions_batch(request.questions.into_iter().map(Into::into).collect())
        .map_err(Into::into)
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListQuestionsRequest {
    pub subject_id: Option<String>,
    pub question_type: Option<String>,
    pub status: Option<String>,
    pub board: Option<String>,
    pub exam_year: Option<i64>,
    pub attempt_status: Option<String>,
    pub notebook_id: Option<String>,
    pub search_text: Option<String>,
    pub limit: i64,
    pub offset: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnswerQuestionRequest {
    pub question_id: String,
    pub selected_key: Option<String>,
    pub confidence: String,
    pub elapsed_seconds: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviseQuestionRequest {
    pub question_id: String,
    pub status: String,
    pub answer_key: Option<String>,
    pub reason: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetQuestionContestRelationRequest {
    pub question_id: String,
    pub contest_id: String,
    pub relation_type: String,
    pub included: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GetQuestionAttachmentSourcesRequest {
    pub question_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateExternalQuestionBatchRequest {
    pub preparation_id: String,
    pub subject_id: Option<String>,
    pub source_name: Option<String>,
    pub studied_on: String,
    pub answered_count: i64,
    pub correct_count: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionPerformanceRequest {
    pub as_of_date: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateNotebookRequest {
    pub name: String,
    pub kind: String,
    pub filter: Option<NotebookFilter>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListNotebookEntriesRequest {
    pub notebook_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetQuestionNotebookRequest {
    pub notebook_id: String,
    pub question_id: String,
    pub included: bool,
    pub reason: Option<String>,
    pub observation: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionImportFileRequest {
    pub source_path: String,
    #[serde(default)]
    pub require_answer_key: bool,
    #[serde(default)]
    pub fallback_subject_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportQuestionsRequest {
    pub source_path: String,
    pub expected_file_hash: String,
    #[serde(default)]
    pub require_answer_key: bool,
    #[serde(default)]
    pub fallback_subject_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionImportTextRequest {
    pub json_text: String,
    #[serde(default)]
    pub require_answer_key: bool,
    #[serde(default)]
    pub fallback_subject_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportQuestionsTextRequest {
    pub json_text: String,
    pub expected_file_hash: String,
    #[serde(default)]
    pub require_answer_key: bool,
    #[serde(default)]
    pub fallback_subject_id: Option<String>,
}

#[tauri::command]
pub fn get_questions(
    app: AppHandle,
    request: ListQuestionsRequest,
) -> Result<Vec<QuestionSummary>, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .list(ListQuestionsInput {
            subject_id: request.subject_id,
            question_type: request.question_type,
            status: request.status,
            board: request.board,
            exam_year: request.exam_year,
            attempt_status: request.attempt_status,
            notebook_id: request.notebook_id,
            search_text: request.search_text,
            limit: request.limit,
            offset: request.offset,
        })
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn create_question(
    app: AppHandle,
    request: CreateQuestionRequest,
) -> Result<QuestionSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .create(CreateQuestionInput {
            question_type: request.question_type,
            statement_markdown: request.statement_markdown,
            options: request
                .options
                .into_iter()
                .map(|option| QuestionOptionInput {
                    key: option.key,
                    text: option.text,
                })
                .collect(),
            answer_key: request.answer_key,
            explanation_markdown: request.explanation_markdown,
            source_name: request.source_name,
            board: request.board,
            organization: request.organization,
            role: request.role,
            exam_year: request.exam_year,
            subject_id: request.subject_id,
        })
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn answer_question(
    app: AppHandle,
    request: AnswerQuestionRequest,
) -> Result<AnswerQuestionResult, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .answer(AnswerQuestionInput {
            question_id: request.question_id,
            selected_key: request.selected_key,
            confidence: request.confidence,
            elapsed_seconds: request.elapsed_seconds,
        })
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn revise_question(
    app: AppHandle,
    request: ReviseQuestionRequest,
) -> Result<ReviseQuestionResult, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .revise(ReviseQuestionInput {
            question_id: request.question_id,
            status: request.status,
            answer_key: request.answer_key,
            reason: request.reason,
        })
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn set_question_contest_relation(
    app: AppHandle,
    request: SetQuestionContestRelationRequest,
) -> Result<QuestionSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .set_contest_relation(SetQuestionContestRelationInput {
            question_id: request.question_id,
            contest_id: request.contest_id,
            relation_type: request.relation_type,
            included: request.included,
        })
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn get_question_attachment_sources(
    app: AppHandle,
    request: GetQuestionAttachmentSourcesRequest,
) -> Result<Vec<QuestionAttachmentSourceSummary>, CommandError> {
    let store = local_workspace_store(&app)?;
    let sources = QuestionService::new(store)
        .list_attachment_sources(request.question_id)
        .map_err(CommandError::from)?;
    for source in &sources {
        app.asset_protocol_scope()
            .allow_file(std::path::Path::new(&source.source_path))
            .map_err(|error| {
                CommandError::new(
                    "question_attachment_scope_error",
                    format!("Não foi possível autorizar a imagem da questão: {error}"),
                )
            })?;
    }
    Ok(sources)
}

#[tauri::command]
pub fn create_external_question_batch(
    app: AppHandle,
    request: CreateExternalQuestionBatchRequest,
) -> Result<ExternalQuestionBatchSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .create_external_batch(CreateExternalQuestionBatchInput {
            preparation_id: request.preparation_id,
            subject_id: request.subject_id,
            source_name: request.source_name,
            studied_on: request.studied_on,
            answered_count: request.answered_count,
            correct_count: request.correct_count,
        })
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn get_external_question_batches(
    app: AppHandle,
) -> Result<Vec<ExternalQuestionBatchSummary>, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .list_external_batches()
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn get_question_performance(
    app: AppHandle,
    request: QuestionPerformanceRequest,
) -> Result<QuestionPerformanceSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .performance(&request.as_of_date)
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn get_notebooks(app: AppHandle) -> Result<Vec<NotebookSummary>, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .list_notebooks()
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn create_notebook(
    app: AppHandle,
    request: CreateNotebookRequest,
) -> Result<NotebookSummary, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .create_notebook(CreateNotebookInput {
            name: request.name,
            kind: request.kind,
            filter: request.filter,
        })
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn get_notebook_entries(
    app: AppHandle,
    request: ListNotebookEntriesRequest,
) -> Result<Vec<QuestionNotebookEntrySummary>, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .list_notebook_entries(request.notebook_id)
        .map_err(CommandError::from)
}

#[tauri::command]
pub fn set_notebook_entry(
    app: AppHandle,
    request: SetQuestionNotebookRequest,
) -> Result<bool, CommandError> {
    let store = local_workspace_store(&app)?;
    QuestionService::new(store)
        .set_notebook_entry(SetQuestionNotebookInput {
            notebook_id: request.notebook_id,
            question_id: request.question_id,
            included: request.included,
            reason: request.reason,
            observation: request.observation,
        })
        .map_err(CommandError::from)
}

#[tauri::command]
pub async fn preview_question_import(
    app: AppHandle,
    request: QuestionImportFileRequest,
) -> Result<QuestionImportPreview, CommandError> {
    let store = local_workspace_store(&app)?;
    let source_path = PathBuf::from(request.source_path);
    let options = QuestionImportOptions {
        require_answer_key: request.require_answer_key,
        fallback_subject_id: request.fallback_subject_id,
    };
    tauri::async_runtime::spawn_blocking(move || {
        QuestionService::new(store)
            .preview_import(&source_path, options)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| {
        CommandError::new(
            "question_import_task_error",
            format!("Falha interna ao pré-visualizar importação: {error}"),
        )
    })?
}

#[tauri::command]
pub async fn import_questions(
    app: AppHandle,
    request: ImportQuestionsRequest,
) -> Result<QuestionImportResult, CommandError> {
    let store = local_workspace_store(&app)?;
    let source_path = PathBuf::from(request.source_path);
    let expected_file_hash = request.expected_file_hash;
    let options = QuestionImportOptions {
        require_answer_key: request.require_answer_key,
        fallback_subject_id: request.fallback_subject_id,
    };
    tauri::async_runtime::spawn_blocking(move || {
        QuestionService::new(store)
            .import_questions(&source_path, &expected_file_hash, options)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| {
        CommandError::new(
            "question_import_task_error",
            format!("Falha interna ao importar questões: {error}"),
        )
    })?
}

#[tauri::command]
pub async fn preview_question_import_text(
    app: AppHandle,
    request: QuestionImportTextRequest,
) -> Result<QuestionImportPreview, CommandError> {
    let store = local_workspace_store(&app)?;
    let json_text = request.json_text;
    let options = QuestionImportOptions {
        require_answer_key: request.require_answer_key,
        fallback_subject_id: request.fallback_subject_id,
    };
    tauri::async_runtime::spawn_blocking(move || {
        QuestionService::new(store)
            .preview_import_text(&json_text, options)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| {
        CommandError::new(
            "question_import_task_error",
            format!("Falha interna ao pré-visualizar JSON colado: {error}"),
        )
    })?
}

#[tauri::command]
pub async fn import_questions_text(
    app: AppHandle,
    request: ImportQuestionsTextRequest,
) -> Result<QuestionImportResult, CommandError> {
    let store = local_workspace_store(&app)?;
    let json_text = request.json_text;
    let expected_file_hash = request.expected_file_hash;
    let options = QuestionImportOptions {
        require_answer_key: request.require_answer_key,
        fallback_subject_id: request.fallback_subject_id,
    };
    tauri::async_runtime::spawn_blocking(move || {
        QuestionService::new(store)
            .import_questions_text(&json_text, &expected_file_hash, options)
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| {
        CommandError::new(
            "question_import_task_error",
            format!("Falha interna ao importar JSON colado: {error}"),
        )
    })?
}

#[tauri::command]
pub async fn export_questions(app: AppHandle) -> Result<QuestionExportResult, CommandError> {
    let store = local_workspace_store(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        QuestionService::new(store)
            .export_questions()
            .map_err(CommandError::from)
    })
    .await
    .map_err(|error| {
        CommandError::new(
            "question_export_task_error",
            format!("Falha interna ao exportar questões: {error}"),
        )
    })?
}
