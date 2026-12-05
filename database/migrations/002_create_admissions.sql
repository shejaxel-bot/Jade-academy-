-- Additive admissions workflow for the current Jaxe Academy API schema.
-- Apply once to the existing TiDB/MySQL database. Do not import legacy database/schema.sql.

CREATE TABLE IF NOT EXISTS admission_applications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  application_number VARCHAR(32) NOT NULL UNIQUE,
  student_first_name VARCHAR(80) NOT NULL,
  student_middle_name VARCHAR(80) NULL,
  student_last_name VARCHAR(80) NOT NULL,
  date_of_birth DATE NOT NULL,
  gender ENUM('male','female','other') NOT NULL,
  requested_section ENUM('nursery','primary','secondary','cambridge') NOT NULL,
  requested_class VARCHAR(100) NULL,
  student_address TEXT NULL,
  parent_full_name VARCHAR(120) NOT NULL,
  parent_email VARCHAR(100) NOT NULL,
  parent_phone VARCHAR(20) NOT NULL,
  parent_occupation VARCHAR(100) NULL,
  parent_relationship VARCHAR(50) NULL,
  status ENUM('submitted','under_review','accepted','rejected','withdrawn') NOT NULL DEFAULT 'submitted',
  review_notes TEXT NULL,
  reviewed_by INT NULL,
  reviewed_at DATETIME NULL,
  parent_user_id INT NULL,
  student_id INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_admission_status_created (status, created_at),
  INDEX idx_admission_parent_email (parent_email),
  CONSTRAINT fk_admission_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_admission_parent_user FOREIGN KEY (parent_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_admission_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS account_setup_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_account_setup_user (user_id),
  INDEX idx_account_setup_expiry (expires_at),
  CONSTRAINT fk_account_setup_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
