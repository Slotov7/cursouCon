use serde::{Deserialize, Serialize};
use std::collections::HashSet;

const MAX_LIST_ITEMS: usize = 20;
const MAX_ITEM_CHARS: usize = 80;
const MAX_EDUCATION_CHARS: usize = 120;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ItSpecialty {
    Development,
    Data,
    Security,
    Networks,
    Infrastructure,
    Support,
    Governance,
}

impl ItSpecialty {
    pub const ALL: [ItSpecialty; 7] = [
        ItSpecialty::Development,
        ItSpecialty::Data,
        ItSpecialty::Security,
        ItSpecialty::Networks,
        ItSpecialty::Infrastructure,
        ItSpecialty::Support,
        ItSpecialty::Governance,
    ];
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InterestProfile {
    pub areas: Vec<String>,
    pub it_specialties: Vec<ItSpecialty>,
    pub education: Option<String>,
    pub preferred_locations: Vec<String>,
    pub updated_at: Option<String>,
}

impl InterestProfile {
    pub fn empty() -> Self {
        Self {
            areas: Vec::new(),
            it_specialties: Vec::new(),
            education: None,
            preferred_locations: Vec::new(),
            updated_at: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SaveInterestProfileInput {
    pub areas: Vec<String>,
    pub it_specialties: Vec<ItSpecialty>,
    pub education: Option<String>,
    pub preferred_locations: Vec<String>,
}

pub fn normalize_interest_profile_input(
    input: SaveInterestProfileInput,
) -> Result<SaveInterestProfileInput, String> {
    let areas = normalize_text_list(input.areas, "área de interesse")?;
    let preferred_locations = normalize_text_list(input.preferred_locations, "local desejado")?;
    let education = normalize_optional_text(input.education, "A formação", MAX_EDUCATION_CHARS)?;

    let selected: HashSet<ItSpecialty> = input.it_specialties.into_iter().collect();
    let it_specialties = ItSpecialty::ALL
        .into_iter()
        .filter(|specialty| selected.contains(specialty))
        .collect();

    Ok(SaveInterestProfileInput {
        areas,
        it_specialties,
        education,
        preferred_locations,
    })
}

fn normalize_text_list(values: Vec<String>, label: &str) -> Result<Vec<String>, String> {
    let mut seen = HashSet::new();
    let mut normalized = Vec::new();

    for raw in values {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.chars().count() > MAX_ITEM_CHARS {
            return Err(format!(
                "Cada {label} deve ter no máximo {MAX_ITEM_CHARS} caracteres."
            ));
        }
        let key = trimmed.to_lowercase();
        if seen.insert(key) {
            normalized.push(trimmed.to_string());
        }
        if normalized.len() > MAX_LIST_ITEMS {
            return Err(format!(
                "Informe no máximo {MAX_LIST_ITEMS} itens em {label}."
            ));
        }
    }

    Ok(normalized)
}

fn normalize_optional_text(
    value: Option<String>,
    label: &str,
    max_chars: usize,
) -> Result<Option<String>, String> {
    let Some(raw) = value else {
        return Ok(None);
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed.chars().count() > max_chars {
        return Err(format!(
            "{label} deve ter no máximo {max_chars} caracteres."
        ));
    }
    Ok(Some(trimmed.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_and_deduplicates_interest_profile_input() {
        let normalized = normalize_interest_profile_input(SaveInterestProfileInput {
            areas: vec![
                " TI ".to_string(),
                "ti".to_string(),
                "".to_string(),
                "Fiscal".to_string(),
            ],
            it_specialties: vec![
                ItSpecialty::Governance,
                ItSpecialty::Development,
                ItSpecialty::Development,
                ItSpecialty::Security,
            ],
            education: Some("  Bacharelado em Ciência da Computação  ".to_string()),
            preferred_locations: vec!["DF".to_string(), "df".to_string(), "Nacional".to_string()],
        })
        .expect("entrada válida deve normalizar");

        assert_eq!(normalized.areas, vec!["TI", "Fiscal"]);
        assert_eq!(
            normalized.it_specialties,
            vec![
                ItSpecialty::Development,
                ItSpecialty::Security,
                ItSpecialty::Governance,
            ]
        );
        assert_eq!(
            normalized.education.as_deref(),
            Some("Bacharelado em Ciência da Computação")
        );
        assert_eq!(normalized.preferred_locations, vec!["DF", "Nacional"]);
    }

    #[test]
    fn rejects_excessively_long_area_or_education() {
        let long_area = "a".repeat(MAX_ITEM_CHARS + 1);
        let error = normalize_interest_profile_input(SaveInterestProfileInput {
            areas: vec![long_area],
            it_specialties: Vec::new(),
            education: None,
            preferred_locations: Vec::new(),
        })
        .expect_err("área muito longa deve falhar");
        assert!(error.contains("no máximo"));

        let long_education = "e".repeat(MAX_EDUCATION_CHARS + 1);
        let error = normalize_interest_profile_input(SaveInterestProfileInput {
            areas: Vec::new(),
            it_specialties: Vec::new(),
            education: Some(long_education),
            preferred_locations: Vec::new(),
        })
        .expect_err("formação muito longa deve falhar");
        assert!(error.contains("formação"));
    }
}
