use crate::application::workspace_service::WorkspaceError;
use crate::domain::interest_profile::{
    normalize_interest_profile_input, InterestProfile, SaveInterestProfileInput,
};

pub trait InterestProfileStore {
    fn get_interest_profile(&self) -> Result<InterestProfile, WorkspaceError>;
    fn save_interest_profile(
        &self,
        input: &SaveInterestProfileInput,
    ) -> Result<InterestProfile, WorkspaceError>;
}

pub struct InterestProfileService<S> {
    store: S,
}

impl<S: InterestProfileStore> InterestProfileService<S> {
    pub fn new(store: S) -> Self {
        Self { store }
    }

    pub fn get(&self) -> Result<InterestProfile, WorkspaceError> {
        self.store.get_interest_profile()
    }

    pub fn save(&self, input: SaveInterestProfileInput) -> Result<InterestProfile, WorkspaceError> {
        let normalized =
            normalize_interest_profile_input(input).map_err(WorkspaceError::InvalidInput)?;
        self.store.save_interest_profile(&normalized)
    }
}
