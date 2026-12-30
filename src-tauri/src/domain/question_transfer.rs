use super::question::{
    normalize_create_question_input, CreateQuestionInput, QuestionOptionInput, QuestionSummary,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::path::Path;

pub const QUESTION_TRANSFER_SCHEMA_VERSION: u32 = 1;
pub const QUESTION_TRANSFER_KIND: &str = "cursoucon.questions";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionTransferOption {
    pub key: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionTransferItem {
    #[serde(default)]
    pub external_id: Option<String>,
    pub question_type: String,
    pub statement_markdown: String,
    pub options: Vec<QuestionTransferOption>,
    #[serde(default)]
    pub answer_key: Option<String>,
    #[serde(default)]
    pub explanation_markdown: Option<String>,
    #[serde(default)]
    pub source_name: Option<String>,
    #[serde(default)]
    pub board: Option<String>,
    #[serde(default)]
    pub organization: Option<String>,
    #[serde(default)]
    pub role: Option<String>,
    #[serde(default)]
    pub exam_year: Option<i64>,
    #[serde(default)]
    pub subject_id: Option<String>,
    #[serde(default)]
    pub subject_name: Option<String>,
    #[serde(default)]
    pub attachment_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionAttachmentReference {
    pub id: String,
    pub sha256: String,
    pub relative_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionExportDocument {
    pub schema_version: u32,
    pub kind: &'static str,
    pub collection_id: String,
    pub source: String,
    pub attachments: Vec<QuestionAttachmentReference>,
    pub questions: Vec<QuestionTransferItem>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawQuestionDocument {
    schema_version: u32,
    kind: String,
    collection_id: String,
    #[serde(default)]
    source: String,
    #[serde(default)]
    attachments: Vec<QuestionAttachmentReference>,
    questions: Vec<Value>,
}

#[derive(Debug)]
pub struct ParsedQuestionDocument {
    pub schema_version: u32,
    pub attachments: Vec<QuestionAttachmentReference>,
    pub legacy_discipline: Option<String>,
    pub questions: Vec<Result<QuestionTransferItem, String>>,
}

#[derive(Debug, Clone, Default)]
pub struct QuestionImportOptions {
    pub require_answer_key: bool,
    pub fallback_subject_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionImportIssue {
    pub index: i64,
    pub kind: String,
    pub external_id: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionImportPreviewItem {
    pub index: i64,
    pub status: String,
    pub question_type: Option<String>,
    pub statement_preview: String,
    pub answer_key: Option<String>,
    pub subject_name: Option<String>,
    pub resolved_subject_name: Option<String>,
    pub board: Option<String>,
    pub exam_year: Option<i64>,
    pub issue_message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionImportPreview {
    pub schema_version: u32,
    pub total: i64,
    pub valid: i64,
    pub invalid: i64,
    pub duplicates: i64,
    pub missing_answer_key: i64,
    pub file_hash: String,
    pub unmatched_subjects: Vec<String>,
    pub issues: Vec<QuestionImportIssue>,
    pub items: Vec<QuestionImportPreviewItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionImportResult {
    pub imported: i64,
    pub skipped_invalid: i64,
    pub skipped_duplicates: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuestionExportResult {
    pub path: String,
    pub exported: i64,
    pub schema_version: u32,
}

pub fn normalize_subject_match_key(value: &str) -> String {
    let mut normalized = String::with_capacity(value.len());
    let mut last_was_space = true;
    for ch in value.trim().chars() {
        for lower in ch.to_lowercase() {
            let mapped = match lower {
                'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
                'é' | 'è' | 'ê' | 'ë' => 'e',
                'í' | 'ì' | 'î' | 'ï' => 'i',
                'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
                'ú' | 'ù' | 'û' | 'ü' => 'u',
                'ç' => 'c',
                'ñ' => 'n',
                c if c.is_whitespace() => ' ',
                c => c,
            };
            if mapped == ' ' {
                if !last_was_space {
                    normalized.push(' ');
                    last_was_space = true;
                }
            } else {
                normalized.push(mapped);
                last_was_space = false;
            }
        }
    }
    normalized.trim_end().to_string()
}

pub fn strip_markdown_json_fences(bytes: &[u8]) -> &[u8] {
    let Ok(text) = std::str::from_utf8(bytes) else {
        return bytes;
    };
    let trimmed = text.trim_start_matches('\u{feff}').trim();
    if let Some(after_open) = trimmed.strip_prefix("```") {
        if let Some(newline_pos) = after_open.find('\n') {
            let body = &after_open[newline_pos + 1..];
            if let Some(stripped) = body.trim_end().strip_suffix("```") {
                return stripped.trim().as_bytes();
            }
        }
    }
    trimmed.as_bytes()
}

pub fn parse_question_document(bytes: &[u8]) -> Result<ParsedQuestionDocument, String> {
    let clean_bytes = strip_markdown_json_fences(bytes);
    let value: Value = serde_json::from_slice(clean_bytes)
        .map_err(|error| format!("O arquivo JSON de questões é inválido: {error}"))?;
    if value.is_array() {
        return parse_flexible_question_array(value);
    }
    let is_official = value
        .get("kind")
        .and_then(Value::as_str)
        .is_some_and(|kind| kind == QUESTION_TRANSFER_KIND);
    if !is_official
        && (value.get("questoes").is_some()
            || value.get("questões").is_some()
            || (value.get("questions").is_some() && value.get("schemaVersion").is_none()))
    {
        return parse_legacy_question_document(value);
    }
    let raw: RawQuestionDocument = serde_json::from_value(value)
        .map_err(|error| format!("O arquivo JSON de questões é inválido: {error}"))?;
    if raw.schema_version != QUESTION_TRANSFER_SCHEMA_VERSION {
        return Err(format!(
            "A versão JSON {} não é compatível; esperada {}.",
            raw.schema_version, QUESTION_TRANSFER_SCHEMA_VERSION
        ));
    }
    if raw.kind != QUESTION_TRANSFER_KIND {
        return Err("O arquivo JSON não é um conjunto de questões do CursouCon.".to_string());
    }
    let collection_id = raw.collection_id.trim();
    if collection_id.is_empty() {
        return Err("O conjunto JSON precisa de um identificador.".to_string());
    }
    if collection_id.chars().count() > 240 || collection_id.chars().any(char::is_control) {
        return Err("O identificador do conjunto JSON é inválido ou longo demais.".to_string());
    }
    if raw.source.chars().count() > 240 || raw.source.chars().any(char::is_control) {
        return Err("A origem do conjunto JSON é inválida ou longa demais.".to_string());
    }
    if raw.questions.len() > 10_000 {
        return Err("O arquivo JSON excede o limite de 10.000 questões.".to_string());
    }
    if !raw.attachments.is_empty() {
        let mut attachment_ids = HashSet::new();
        for attachment in &raw.attachments {
            validate_attachment_reference(attachment)?;
            if !attachment_ids.insert(attachment.id.as_str()) {
                return Err("O pacote JSON contém identificadores de anexos repetidos.".to_string());
            }
        }
    }

    let questions = raw
        .questions
        .into_iter()
        .map(|value| {
            serde_json::from_value(value)
                .map_err(|error| format!("A estrutura da questão é inválida: {error}"))
        })
        .collect();

    Ok(ParsedQuestionDocument {
        schema_version: raw.schema_version,
        attachments: raw.attachments,
        legacy_discipline: None,
        questions,
    })
}

#[derive(Default)]
struct FlexibleRootDefaults {
    board: Option<String>,
    organization: Option<String>,
    role: Option<String>,
    exam_year: Option<i64>,
    discipline: Option<String>,
    source: Option<String>,
}

fn parse_flexible_question_array(value: Value) -> Result<ParsedQuestionDocument, String> {
    let items = value
        .as_array()
        .ok_or_else(|| "A lista de questões precisa ser um array JSON.".to_string())?;
    if items.len() > 10_000 {
        return Err("O arquivo JSON excede o limite de 10.000 questões.".to_string());
    }
    let defaults = FlexibleRootDefaults::default();
    let questions = items
        .iter()
        .map(|question| legacy_question_to_transfer(question, &defaults))
        .collect();
    Ok(ParsedQuestionDocument {
        schema_version: QUESTION_TRANSFER_SCHEMA_VERSION,
        attachments: Vec::new(),
        legacy_discipline: None,
        questions,
    })
}

fn parse_legacy_question_document(value: Value) -> Result<ParsedQuestionDocument, String> {
    let object = value
        .as_object()
        .ok_or_else(|| "O arquivo JSON de questões precisa ser um objeto.".to_string())?;
    let legacy_questions = object
        .get("questoes")
        .or_else(|| object.get("questões"))
        .or_else(|| object.get("questions"))
        .and_then(Value::as_array)
        .ok_or_else(|| "O campo 'questoes' precisa ser uma lista.".to_string())?;
    if legacy_questions.len() > 10_000 {
        return Err("O arquivo JSON excede o limite de 10.000 questões.".to_string());
    }

    let defaults = FlexibleRootDefaults {
        board: first_optional_text(object, &["banca_referencia", "banca", "board"])?,
        organization: first_optional_text(object, &["orgao", "órgão", "organization"])?,
        role: first_optional_text(object, &["cargo", "role"])?,
        exam_year: first_optional_year(object, &["ano", "exam_year", "examYear"])?,
        discipline: first_optional_text(
            object,
            &["disciplina", "assunto", "materia", "matéria", "subject_name", "subjectName"],
        )?,
        source: first_optional_text(object, &["origem", "prova", "source", "source_name", "sourceName"])?,
    };
    let questions = legacy_questions
        .iter()
        .map(|question| legacy_question_to_transfer(question, &defaults))
        .collect();

    Ok(ParsedQuestionDocument {
        schema_version: QUESTION_TRANSFER_SCHEMA_VERSION,
        attachments: Vec::new(),
        legacy_discipline: defaults.discipline,
        questions,
    })
}

fn legacy_question_to_transfer(
    value: &Value,
    defaults: &FlexibleRootDefaults,
) -> Result<QuestionTransferItem, String> {
    let object = value
        .as_object()
        .ok_or_else(|| "A questão precisa ser um objeto.".to_string())?;
    let statement = first_optional_text(
        object,
        &[
            "enunciado",
            "statement_markdown",
            "statementMarkdown",
            "statement",
            "pergunta",
        ],
    )?
    .ok_or_else(|| "O campo 'enunciado' é obrigatório e precisa ser um texto.".to_string())?;

    let raw_type = first_optional_text(object, &["tipo", "question_type", "questionType"])?;
    let raw_alternatives = object.get("alternativas").or_else(|| object.get("options"));
    let raw_answer = object
        .get("gabarito")
        .or_else(|| object.get("answer_key"))
        .or_else(|| object.get("answerKey"))
        .or_else(|| object.get("resposta"));

    let question_type = resolve_flexible_question_type(raw_type.as_deref(), raw_alternatives)?;
    let options = parse_flexible_options(&question_type, raw_alternatives)?;
    let answer_key = parse_flexible_answer_key(&question_type, raw_answer)?;

    let external_id = object
        .get("id")
        .or_else(|| object.get("external_id"))
        .or_else(|| object.get("externalId"))
        .or_else(|| object.get("numero"))
        .or_else(|| object.get("número"))
        .and_then(|value| match value {
            Value::String(text) => Some(text.clone()),
            Value::Number(number) => Some(number.to_string()),
            _ => None,
        });
    let explanation = first_optional_text(
        object,
        &[
            "comentario",
            "comentário",
            "explicacao",
            "explicação",
            "explanation_markdown",
            "explanationMarkdown",
            "justificativa",
        ],
    )?;
    let item_subject = first_optional_text(
        object,
        &[
            "assunto",
            "disciplina",
            "materia",
            "matéria",
            "subject_name",
            "subjectName",
        ],
    )?;
    let topic = first_optional_text(object, &["tema", "topico", "tópico"])?;
    let board = first_optional_text(object, &["banca", "banca_referencia", "board"])?
        .or_else(|| defaults.board.clone());
    let organization = first_optional_text(object, &["orgao", "órgão", "organization"])?
        .or_else(|| defaults.organization.clone());
    let role =
        first_optional_text(object, &["cargo", "role"])?.or_else(|| defaults.role.clone());
    let exam_year = first_optional_year(object, &["ano", "exam_year", "examYear"])?
        .or(defaults.exam_year);
    let explicit_source =
        first_optional_text(object, &["origem", "prova", "source_name", "sourceName"])?
            .or_else(|| defaults.source.clone());

    let subject_name = item_subject.or_else(|| defaults.discipline.clone());
    let source_name = if let Some(explicit) = explicit_source {
        Some(explicit)
    } else {
        let parts = [
            board.as_deref(),
            subject_name.as_deref(),
            topic.as_deref(),
        ]
        .into_iter()
        .flatten()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .collect::<Vec<_>>();
        if parts.is_empty() {
            Some("JSON externo".to_string())
        } else {
            Some(parts.join(" · "))
        }
    };

    Ok(QuestionTransferItem {
        external_id,
        question_type,
        statement_markdown: statement,
        options,
        answer_key,
        explanation_markdown: explanation,
        source_name,
        board,
        organization,
        role,
        exam_year,
        subject_id: first_optional_text(object, &["subject_id", "subjectId"])?,
        subject_name,
        attachment_ids: Vec::new(),
    })
}

fn resolve_flexible_question_type(
    raw_type: Option<&str>,
    raw_alternatives: Option<&Value>,
) -> Result<String, String> {
    if let Some(kind) = raw_type {
        let normalized = normalize_subject_match_key(kind);
        return match normalized.as_str() {
            "multipla_escolha" | "multipla escolha" | "multiple_choice" | "objetiva" => {
                Ok("multiple_choice".to_string())
            }
            "certo_errado"
            | "certo/errado"
            | "certo ou errado"
            | "true_false"
            | "verdadeiro_falso"
            | "verdadeiro/falso"
            | "ce"
            | "vf" => Ok("true_false".to_string()),
            _ => Err(format!(
                "O campo 'tipo' ('{kind}') não é válido. Use 'multipla_escolha' ou 'certo_errado'."
            )),
        };
    }

    let has_alternatives = match raw_alternatives {
        None | Some(Value::Null) => false,
        Some(Value::Object(map)) => !map.is_empty(),
        Some(Value::Array(list)) => !list.is_empty(),
        Some(_) => true,
    };
    if has_alternatives {
        Ok("multiple_choice".to_string())
    } else {
        Ok("true_false".to_string())
    }
}

fn parse_flexible_options(
    question_type: &str,
    raw_alternatives: Option<&Value>,
) -> Result<Vec<QuestionTransferOption>, String> {
    if question_type == "true_false" {
        return Ok(vec![
            QuestionTransferOption {
                key: "true".to_string(),
                text: "Certo".to_string(),
            },
            QuestionTransferOption {
                key: "false".to_string(),
                text: "Errado".to_string(),
            },
        ]);
    }

    let Some(alternatives) = raw_alternatives else {
        return Err("O campo 'alternativas' é obrigatório para questões de múltipla escolha.".to_string());
    };
    match alternatives {
        Value::Object(map) => {
            let mut options = Vec::new();
            for key in ["A", "B", "C", "D", "E"] {
                let entry = map
                    .get(key)
                    .or_else(|| map.get(&key.to_lowercase()));
                if let Some(value) = entry {
                    let text = value
                        .as_str()
                        .ok_or_else(|| format!("A alternativa {key} precisa ser um texto."))?;
                    options.push(QuestionTransferOption {
                        key: key.to_string(),
                        text: text.to_string(),
                    });
                }
            }
            Ok(options)
        }
        Value::Array(list) => {
            let mut options = Vec::new();
            for item in list {
                let obj = item.as_object().ok_or_else(|| {
                    "Cada item em 'alternativas' precisa ser um objeto com letra/key e texto/text."
                        .to_string()
                })?;
                let key = first_optional_text(obj, &["key", "letra", "chave"])?
                    .ok_or_else(|| "Cada alternativa precisa informar 'key' ou 'letra'.".to_string())?
                    .trim()
                    .to_ascii_uppercase();
                let text = first_optional_text(obj, &["text", "texto", "descricao", "descrição"])?
                    .ok_or_else(|| "Cada alternativa precisa informar 'text' ou 'texto'.".to_string())?;
                options.push(QuestionTransferOption { key, text });
            }
            Ok(options)
        }
        _ => Err("O campo 'alternativas' precisa ser um objeto (ex.: {\"A\": \"...\"}) ou lista.".to_string()),
    }
}

fn parse_flexible_answer_key(
    question_type: &str,
    raw_answer: Option<&Value>,
) -> Result<Option<String>, String> {
    let Some(value) = raw_answer else {
        return Ok(None);
    };
    match value {
        Value::Null => Ok(None),
        Value::Bool(flag) if question_type == "true_false" => {
            Ok(Some(if *flag { "true" } else { "false" }.to_string()))
        }
        Value::String(text) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                return Ok(None);
            }
            if question_type == "true_false" {
                let normalized = normalize_subject_match_key(trimmed);
                match normalized.as_str() {
                    "certo" | "c" | "true" | "verdadeiro" | "v" => Ok(Some("true".to_string())),
                    "errado" | "e" | "false" | "falso" | "f" => Ok(Some("false".to_string())),
                    _ => Err(format!(
                        "O gabarito '{trimmed}' não é válido para Certo/Errado. Use 'Certo' ou 'Errado'."
                    )),
                }
            } else {
                Ok(Some(trimmed.to_ascii_uppercase()))
            }
        }
        _ => Err("O campo 'gabarito' precisa ser um texto (ex.: 'A' ou 'Certo').".to_string()),
    }
}

fn first_optional_text(
    object: &serde_json::Map<String, Value>,
    keys: &[&str],
) -> Result<Option<String>, String> {
    for key in keys {
        if let Some(value) = object.get(*key) {
            return match value {
                Value::Null => Ok(None),
                Value::String(text) => {
                    let trimmed = text.trim();
                    Ok((!trimmed.is_empty()).then(|| trimmed.to_string()))
                }
                _ => Err(format!("O campo '{key}' precisa ser um texto.")),
            };
        }
    }
    Ok(None)
}

fn first_optional_year(
    object: &serde_json::Map<String, Value>,
    keys: &[&str],
) -> Result<Option<i64>, String> {
    for key in keys {
        if let Some(value) = object.get(*key) {
            return match value {
                Value::Null => Ok(None),
                Value::Number(num) => num
                    .as_i64()
                    .map(Some)
                    .ok_or_else(|| format!("O campo '{key}' precisa ser um ano inteiro.")),
                Value::String(text) => {
                    let trimmed = text.trim();
                    if trimmed.is_empty() {
                        Ok(None)
                    } else {
                        trimmed
                            .parse::<i64>()
                            .map(Some)
                            .map_err(|_| format!("O campo '{key}' precisa ser um ano válido."))
                    }
                }
                _ => Err(format!("O campo '{key}' precisa ser um ano inteiro.")),
            };
        }
    }
    Ok(None)
}

pub fn transfer_item_to_input(item: &QuestionTransferItem) -> Result<CreateQuestionInput, String> {
    normalize_create_question_input(CreateQuestionInput {
        question_type: item.question_type.clone(),
        statement_markdown: item.statement_markdown.clone(),
        options: item
            .options
            .iter()
            .map(|option| QuestionOptionInput {
                key: option.key.clone(),
                text: option.text.clone(),
            })
            .collect(),
        answer_key: item.answer_key.clone(),
        explanation_markdown: item.explanation_markdown.clone(),
        source_name: item.source_name.clone(),
        board: item.board.clone(),
        organization: item.organization.clone(),
        role: item.role.clone(),
        exam_year: item.exam_year,
        subject_id: item.subject_id.clone(),
    })
}

pub fn validate_attachment_reference(
    reference: &QuestionAttachmentReference,
) -> Result<(), String> {
    let attachment_id = reference.id.trim();
    if attachment_id.is_empty()
        || attachment_id.chars().count() > 240
        || attachment_id.chars().any(char::is_control)
    {
        return Err("O identificador do anexo é inválido ou longo demais.".to_string());
    }
    if reference.sha256.len() != 64
        || !reference
            .sha256
            .chars()
            .all(|character| character.is_ascii_hexdigit())
    {
        return Err("O SHA-256 do anexo é inválido.".to_string());
    }
    let relative_path = reference.relative_path.trim();
    let path = Path::new(relative_path);
    if relative_path.is_empty()
        || relative_path.contains('\\')
        || relative_path.contains(':')
        || path.is_absolute()
        || path.components().any(|component| {
            matches!(
                component,
                std::path::Component::ParentDir
                    | std::path::Component::RootDir
                    | std::path::Component::Prefix(_)
            )
        })
    {
        return Err(
            "O caminho do anexo precisa ser relativo e não pode escapar do pacote.".to_string(),
        );
    }
    Ok(())
}

pub fn normalize_external_id(value: Option<String>) -> Result<Option<String>, String> {
    let Some(value) = value else {
        return Ok(None);
    };
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err("O identificador externo não pode ser vazio.".to_string());
    }
    if trimmed.chars().count() > 240 || trimmed.chars().any(char::is_control) {
        return Err("O identificador externo é inválido ou longo demais.".to_string());
    }
    Ok(Some(trimmed.to_string()))
}

pub fn question_content_hash(input: &CreateQuestionInput) -> Result<String, String> {
    #[derive(Serialize)]
    struct HashOption<'a> {
        key: &'a str,
        text: &'a str,
    }

    #[derive(Serialize)]
    struct HashPayload<'a> {
        question_type: &'a str,
        statement_markdown: &'a str,
        options: Vec<HashOption<'a>>,
        answer_key: Option<&'a str>,
        explanation_markdown: Option<&'a str>,
        source_name: Option<&'a str>,
        board: Option<&'a str>,
        organization: Option<&'a str>,
        role: Option<&'a str>,
        exam_year: Option<i64>,
        subject_id: Option<&'a str>,
    }

    let payload = HashPayload {
        question_type: &input.question_type,
        statement_markdown: &input.statement_markdown,
        options: input
            .options
            .iter()
            .map(|option| HashOption {
                key: &option.key,
                text: &option.text,
            })
            .collect(),
        answer_key: input.answer_key.as_deref(),
        explanation_markdown: input.explanation_markdown.as_deref(),
        source_name: input.source_name.as_deref(),
        board: input.board.as_deref(),
        organization: input.organization.as_deref(),
        role: input.role.as_deref(),
        exam_year: input.exam_year,
        subject_id: input.subject_id.as_deref(),
    };
    let serialized = serde_json::to_vec(&payload)
        .map_err(|error| format!("não foi possível normalizar a questão: {error}"))?;
    Ok(format!("{:x}", Sha256::digest(serialized)))
}

pub fn export_item_from_summary(summary: &QuestionSummary) -> QuestionTransferItem {
    QuestionTransferItem {
        external_id: Some(summary.id.clone()),
        question_type: summary.question_type.clone(),
        statement_markdown: summary.statement_markdown.clone(),
        options: summary
            .options
            .iter()
            .map(|option| QuestionTransferOption {
                key: option.key.clone(),
                text: option.text.clone(),
            })
            .collect(),
        answer_key: summary.answer_key.clone(),
        explanation_markdown: summary.explanation_markdown.clone(),
        source_name: summary.source_name.clone(),
        board: summary.board.clone(),
        organization: summary.organization.clone(),
        role: summary.role.clone(),
        exam_year: summary.exam_year,
        subject_id: summary.subject_id.clone(),
        subject_name: summary.subject_name.clone(),
        attachment_ids: Vec::new(),
    }
}

pub fn new_export_document(
    questions: Vec<QuestionTransferItem>,
    attachments: Vec<QuestionAttachmentReference>,
) -> QuestionExportDocument {
    QuestionExportDocument {
        schema_version: QUESTION_TRANSFER_SCHEMA_VERSION,
        kind: QUESTION_TRANSFER_KIND,
        collection_id: uuid::Uuid::new_v4().to_string(),
        source: "CursouCon".to_string(),
        attachments,
        questions,
    }
}

pub fn duplicate_external_id(
    seen_external_ids: &mut HashSet<String>,
    external_id: Option<String>,
) -> Result<(), String> {
    let Some(external_id) = normalize_external_id(external_id)? else {
        return Ok(());
    };
    if !seen_external_ids.insert(external_id) {
        return Err("O identificador externo aparece mais de uma vez no lote.".to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_legacy_question_json_without_cursoucon_schema() {
        let json = r#"{
            "banca_referencia": "FGV",
            "disciplina": "Língua Portuguesa",
            "questoes": [{
                "id": 1,
                "tema": "Semântica",
                "enunciado": "Assinale a alternativa correta.",
                "alternativas": { "A": "Uma", "B": "Duas", "C": "Três" },
                "gabarito": "C",
                "comentario": "A terceira alternativa está correta."
            }]
        }"#;

        let document =
            parse_question_document(json.as_bytes()).expect("o formato legado deve ser aceito");
        assert_eq!(document.schema_version, QUESTION_TRANSFER_SCHEMA_VERSION);
        assert_eq!(
            document.legacy_discipline.as_deref(),
            Some("Língua Portuguesa")
        );
        assert_eq!(document.questions.len(), 1);

        let item = document.questions[0]
            .as_ref()
            .expect("a questão deve ser convertida");
        let input = transfer_item_to_input(item).expect("a questão convertida deve ser válida");
        assert_eq!(input.question_type, "multiple_choice");
        assert_eq!(input.board.as_deref(), Some("FGV"));
        assert_eq!(
            input.source_name.as_deref(),
            Some("FGV · Língua Portuguesa · Semântica")
        );
        assert_eq!(input.answer_key.as_deref(), Some("C"));
        assert_eq!(input.options.len(), 3);
    }

    #[test]
    fn legacy_questions_with_malformed_fields_are_reported_per_item() {
        let json = r#"{
            "questoes": [
                { "enunciado": "Válida", "alternativas": { "A": "Sim", "B": "Não" } },
                { "enunciado": "Sem alternativas", "tipo": "multipla_escolha", "alternativas": "invalido" }
            ]
        }"#;

        let document =
            parse_question_document(json.as_bytes()).expect("a lista deve ser analisada");
        assert!(document.questions[0].is_ok());
        assert!(document.questions[1].is_err());
    }

    #[test]
    fn parses_markdown_fenced_ai_exam_json_with_multiple_subjects_and_true_false() {
        let raw = r#"```json
{
  "banca": "Cebraspe",
  "orgao": "PF",
  "cargo": "Agente",
  "ano": "2024",
  "questoes": [
    {
      "numero": 1,
      "tipo": "certo_errado",
      "assunto": "Direito Constitucional",
      "enunciado": "A casa é asilo inviolável do indivíduo.",
      "gabarito": "Certo",
      "comentario": "Art. 5º, XI, da CF/88."
    },
    {
      "numero": 2,
      "tipo": "multipla_escolha",
      "assunto": "Língua Portuguesa",
      "enunciado": "Assinale a opção correta.",
      "alternativas": [
        { "letra": "a", "texto": "Primeira" },
        { "letra": "b", "texto": "Segunda" }
      ],
      "gabarito": "b"
    }
  ]
}
```"#;

        let document = parse_question_document(raw.as_bytes())
            .expect("JSON dentro de bloco markdown deve ser aceito");
        assert_eq!(document.questions.len(), 2);

        let q1 = document.questions[0].as_ref().expect("questão 1 válida");
        assert_eq!(q1.question_type, "true_false");
        assert_eq!(q1.answer_key.as_deref(), Some("true"));
        assert_eq!(q1.subject_name.as_deref(), Some("Direito Constitucional"));
        assert_eq!(q1.board.as_deref(), Some("Cebraspe"));
        assert_eq!(q1.organization.as_deref(), Some("PF"));
        assert_eq!(q1.role.as_deref(), Some("Agente"));
        assert_eq!(q1.exam_year, Some(2024));
        assert_eq!(q1.options.len(), 2);

        let q2 = document.questions[1].as_ref().expect("questão 2 válida");
        assert_eq!(q2.question_type, "multiple_choice");
        assert_eq!(q2.answer_key.as_deref(), Some("B"));
        assert_eq!(q2.subject_name.as_deref(), Some("Língua Portuguesa"));
        assert_eq!(q2.options.len(), 2);
    }

    #[test]
    fn parses_top_level_question_array_and_folds_accents_for_subject_matching() {
        let json = r#"[
            {
                "enunciado": "O princípio da legalidade vincula a administração.",
                "gabarito": "E"
            }
        ]"#;
        let document = parse_question_document(json.as_bytes()).expect("array deve ser aceito");
        let q1 = document.questions[0].as_ref().expect("item válido");
        assert_eq!(q1.question_type, "true_false");
        assert_eq!(q1.answer_key.as_deref(), Some("false"));

        assert_eq!(
            normalize_subject_match_key("  Língua   Portuguesa  "),
            normalize_subject_match_key("lingua portuguesa")
        );
    }
}
