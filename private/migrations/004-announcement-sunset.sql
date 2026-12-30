-- Additive migration for the existing announcements table only.
-- Run once on a selected and backed-up database, independently from the app update.
-- Re-running after success fails safely with duplicate column, no destructive statements.
ALTER TABLE flore_announcements
  ADD COLUMN schedule_mode VARCHAR(12) CHARACTER SET ascii NOT NULL DEFAULT 'fixed',
  ADD COLUMN sunset_offset SMALLINT DEFAULT NULL,
  ADD COLUMN sunset_duration SMALLINT UNSIGNED DEFAULT NULL;
