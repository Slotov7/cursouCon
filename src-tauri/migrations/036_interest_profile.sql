CREATE TABLE IF NOT EXISTS interest_profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    areas_json TEXT NOT NULL DEFAULT '[]',
    it_specialties_json TEXT NOT NULL DEFAULT '[]',
    education TEXT,
    preferred_locations_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
