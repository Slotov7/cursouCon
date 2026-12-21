ALTER TABLE subjects ADD COLUMN shared_from_subject_id TEXT REFERENCES subjects(id);
CREATE INDEX IF NOT EXISTS idx_subjects_shared_from ON subjects (shared_from_subject_id);
