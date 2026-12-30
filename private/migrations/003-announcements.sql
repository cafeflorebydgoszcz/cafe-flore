-- Additive migration. Run only on an explicitly selected and backed-up Cafe Flore database.
CREATE TABLE IF NOT EXISTS flore_announcements (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(120) NOT NULL,
  message VARCHAR(1000) NOT NULL,
  weekdays TINYINT UNSIGNED NOT NULL,
  starts_on DATE NOT NULL,
  ends_on DATE DEFAULT NULL,
  show_from CHAR(5) CHARACTER SET ascii NOT NULL,
  show_until CHAR(5) CHARACTER SET ascii NOT NULL,
  active TINYINT UNSIGNED NOT NULL DEFAULT 0,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  created_by VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at VARCHAR(30) NOT NULL,
  updated_at VARCHAR(30) NOT NULL,
  PRIMARY KEY (id),
  KEY announcement_schedule (active, starts_on, ends_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS flore_announcement_acks (
  announcement_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  revision INT UNSIGNED NOT NULL,
  occurrence_day DATE NOT NULL,
  acknowledged_by VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  acknowledged_at VARCHAR(30) NOT NULL,
  title_snapshot VARCHAR(120) NOT NULL,
  message_snapshot VARCHAR(1000) NOT NULL,
  PRIMARY KEY (announcement_id, revision, occurrence_day),
  KEY ack_recent (acknowledged_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
