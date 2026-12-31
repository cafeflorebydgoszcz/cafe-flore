-- Run once on a selected and backed-up database, independently from the app update.
-- No data deletion. Existing notices default to hidden on POS and existing confirmations to employee.
ALTER TABLE flore_announcements
  ADD COLUMN pos_visible TINYINT UNSIGNED NOT NULL DEFAULT 0;
ALTER TABLE flore_announcement_acks
  ADD COLUMN acknowledged_source VARCHAR(12) CHARACTER SET ascii NOT NULL DEFAULT 'employee',
  MODIFY COLUMN acknowledged_by VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL;
