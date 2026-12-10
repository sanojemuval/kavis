-- KAVIS Partners MySQL schema
CREATE DATABASE IF NOT EXISTS kavis CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE kavis;

CREATE TABLE IF NOT EXISTS site_settings (
  id VARCHAR(32) NOT NULL PRIMARY KEY,
  public_content JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT site_settings_main CHECK (id = 'main')
);

INSERT INTO site_settings (id, public_content)
VALUES ('main', JSON_OBJECT())
ON DUPLICATE KEY UPDATE id = id;

CREATE TABLE IF NOT EXISTS contact_messages (
  id CHAR(36) NOT NULL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(200) NOT NULL,
  organization VARCHAR(200) NULL,
  subject VARCHAR(160) NULL,
  message TEXT NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'general',
  service_id VARCHAR(120) NULL,
  service_name VARCHAR(200) NULL,
  channel VARCHAR(40) NOT NULL DEFAULT 'contact_form',
  read_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_contact_created (created_at DESC),
  INDEX idx_contact_email_created (email, created_at)
);

CREATE TABLE IF NOT EXISTS daily_visitors (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  visit_date DATE NOT NULL,
  visitor_id CHAR(36) NOT NULL,
  page_path VARCHAR(255) NOT NULL DEFAULT '/',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_daily_visitor_page (visit_date, visitor_id, page_path),
  INDEX idx_daily_created (created_at DESC)
);

CREATE TABLE IF NOT EXISTS admins (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(40) NOT NULL,
  password_hash VARCHAR(200) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_admins_username (username)
);
