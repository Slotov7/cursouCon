use crate::application::workspace_service::WorkspaceError;
use crate::domain::gamification::{week_bounds_for_date, GamificationOverview};

pub trait GamificationStore {
    fn sync_and_get_gamification_overview(
        &self,
        as_of_date: &str,
        week_start: &str,
        week_end: &str,
    ) -> Result<GamificationOverview, WorkspaceError>;
}

pub struct GamificationService<S> {
    store: S,
}

impl<S: GamificationStore> GamificationService<S> {
    pub fn new(store: S) -> Self {
        Self { store }
    }

    pub fn overview(&self, as_of_date: String) -> Result<GamificationOverview, WorkspaceError> {
        let normalized_date = as_of_date.trim().to_string();
        let (week_start, week_end) =
            week_bounds_for_date(&normalized_date).map_err(WorkspaceError::InvalidInput)?;
        self.store
            .sync_and_get_gamification_overview(&normalized_date, &week_start, &week_end)
    }
}
