use crate::application::workspace_service::WorkspaceError;
use crate::domain::study_plan::{
    normalize_material_id, normalize_move_subject_input, normalize_preparation_exam_config_input,
    normalize_preparation_id, normalize_preparation_input, normalize_study_planning_input,
    normalize_subject_input, normalize_subject_study_status_input, normalize_update_subject_input,
    CreatePreparationInput, CreateSubjectInput, MoveSubjectInput, PreparationSummary,
    ReferenceDocumentStatus, ReuseSubjectInput, ReuseSubjectResult,
    SavePreparationExamConfigInput, SaveStudyPlanningInput,
    SetPrimaryPreparationInput, SetSubjectStudyStatusInput, StudyPlan, StudyPlanningSummary,
    SubjectSummary, UpdateSubjectInput,
};

pub trait StudyPlanStore {
    fn study_plan(&self) -> Result<StudyPlan, WorkspaceError>;
    fn create_preparation(
        &self,
        input: &CreatePreparationInput,
    ) -> Result<PreparationSummary, WorkspaceError>;
    fn create_preparation_with_reference(
        &self,
        input: &CreatePreparationInput,
        reference_material_id: &str,
        reference_document_status: ReferenceDocumentStatus,
    ) -> Result<PreparationSummary, WorkspaceError>;
    fn set_primary_preparation(
        &self,
        input: &SetPrimaryPreparationInput,
    ) -> Result<PreparationSummary, WorkspaceError>;
    fn create_subject(&self, input: &CreateSubjectInput) -> Result<SubjectSummary, WorkspaceError>;
    fn reuse_subject(
        &self,
        input: &ReuseSubjectInput,
    ) -> Result<ReuseSubjectResult, WorkspaceError>;
    fn update_subject(&self, input: &UpdateSubjectInput) -> Result<SubjectSummary, WorkspaceError>;
    fn move_subject(&self, input: &MoveSubjectInput) -> Result<SubjectSummary, WorkspaceError>;
    fn archive_subject(&self, subject_id: &str) -> Result<(), WorkspaceError>;
    fn save_preparation_exam_config(
        &self,
        input: &SavePreparationExamConfigInput,
    ) -> Result<PreparationSummary, WorkspaceError>;
    fn set_subject_study_status(
        &self,
        input: &SetSubjectStudyStatusInput,
    ) -> Result<SubjectSummary, WorkspaceError>;
    fn study_planning(&self, preparation_id: &str) -> Result<StudyPlanningSummary, WorkspaceError>;
    fn save_study_planning(
        &self,
        input: &SaveStudyPlanningInput,
    ) -> Result<StudyPlanningSummary, WorkspaceError>;
    fn advance_study_cycle(
        &self,
        preparation_id: &str,
    ) -> Result<StudyPlanningSummary, WorkspaceError>;
}

pub struct StudyPlanService<S> {
    store: S,
}

impl<S: StudyPlanStore> StudyPlanService<S> {
    pub fn new(store: S) -> Self {
        Self { store }
    }

    pub fn load(&self) -> Result<StudyPlan, WorkspaceError> {
        self.store.study_plan()
    }

    pub fn create_preparation(
        &self,
        input: CreatePreparationInput,
    ) -> Result<PreparationSummary, WorkspaceError> {
        let normalized =
            normalize_preparation_input(input).map_err(WorkspaceError::InvalidInput)?;
        self.store.create_preparation(&normalized)
    }

    pub fn create_preparation_with_reference(
        &self,
        input: CreatePreparationInput,
        reference_material_id: String,
        reference_document_status: ReferenceDocumentStatus,
    ) -> Result<PreparationSummary, WorkspaceError> {
        let normalized =
            normalize_preparation_input(input).map_err(WorkspaceError::InvalidInput)?;
        let reference_material_id =
            normalize_material_id(&reference_material_id).map_err(WorkspaceError::InvalidInput)?;
        self.store.create_preparation_with_reference(
            &normalized,
            &reference_material_id,
            reference_document_status,
        )
    }

    pub fn set_primary_preparation(
        &self,
        input: SetPrimaryPreparationInput,
    ) -> Result<PreparationSummary, WorkspaceError> {
        let preparation_id = normalize_preparation_id(&input.preparation_id)
            .map_err(WorkspaceError::InvalidInput)?;
        self.store
            .set_primary_preparation(&SetPrimaryPreparationInput { preparation_id })
    }

    pub fn create_subject(
        &self,
        input: CreateSubjectInput,
    ) -> Result<SubjectSummary, WorkspaceError> {
        let normalized = normalize_subject_input(input).map_err(WorkspaceError::InvalidInput)?;
        self.store.create_subject(&normalized)
    }

    pub fn reuse_subject(
        &self,
        input: ReuseSubjectInput,
    ) -> Result<ReuseSubjectResult, WorkspaceError> {
        let source_subject_id =
            crate::domain::study_plan::normalize_subject_id(&input.source_subject_id)
                .map_err(WorkspaceError::InvalidInput)?;
        let target_preparation_id = normalize_preparation_id(&input.target_preparation_id)
            .map_err(WorkspaceError::InvalidInput)?;
        let target_parent_id = match input.target_parent_id {
            Some(value) if !value.trim().is_empty() => Some(
                crate::domain::study_plan::normalize_subject_id(&value)
                    .map_err(WorkspaceError::InvalidInput)?,
            ),
            _ => None,
        };
        self.store.reuse_subject(&ReuseSubjectInput {
            source_subject_id,
            target_preparation_id,
            target_parent_id,
        })
    }

    pub fn update_subject(
        &self,
        input: UpdateSubjectInput,
    ) -> Result<SubjectSummary, WorkspaceError> {
        let normalized =
            normalize_update_subject_input(input).map_err(WorkspaceError::InvalidInput)?;
        self.store.update_subject(&normalized)
    }

    pub fn move_subject(&self, input: MoveSubjectInput) -> Result<SubjectSummary, WorkspaceError> {
        let normalized =
            normalize_move_subject_input(input).map_err(WorkspaceError::InvalidInput)?;
        self.store.move_subject(&normalized)
    }

    pub fn archive_subject(&self, subject_id: &str) -> Result<(), WorkspaceError> {
        let normalized = crate::domain::study_plan::normalize_subject_id(subject_id)
            .map_err(WorkspaceError::InvalidInput)?;
        self.store.archive_subject(&normalized)
    }

    pub fn save_preparation_exam_config(
        &self,
        input: SavePreparationExamConfigInput,
    ) -> Result<PreparationSummary, WorkspaceError> {
        let normalized =
            normalize_preparation_exam_config_input(input).map_err(WorkspaceError::InvalidInput)?;
        self.store.save_preparation_exam_config(&normalized)
    }

    pub fn set_subject_study_status(
        &self,
        input: SetSubjectStudyStatusInput,
    ) -> Result<SubjectSummary, WorkspaceError> {
        let normalized =
            normalize_subject_study_status_input(input).map_err(WorkspaceError::InvalidInput)?;
        self.store.set_subject_study_status(&normalized)
    }

    pub fn planning(&self, preparation_id: &str) -> Result<StudyPlanningSummary, WorkspaceError> {
        let normalized =
            normalize_preparation_id(preparation_id).map_err(WorkspaceError::InvalidInput)?;
        self.store.study_planning(&normalized)
    }

    pub fn save_planning(
        &self,
        input: SaveStudyPlanningInput,
    ) -> Result<StudyPlanningSummary, WorkspaceError> {
        let normalized =
            normalize_study_planning_input(input).map_err(WorkspaceError::InvalidInput)?;
        self.store.save_study_planning(&normalized)
    }

    pub fn advance_cycle(
        &self,
        preparation_id: &str,
    ) -> Result<StudyPlanningSummary, WorkspaceError> {
        let normalized =
            normalize_preparation_id(preparation_id).map_err(WorkspaceError::InvalidInput)?;
        self.store.advance_study_cycle(&normalized)
    }
}
