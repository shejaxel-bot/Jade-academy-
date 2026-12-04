# Jaxe Academy Core Foundation v1.1 — Detailed Data Model

**Parent blueprint:** docs/database/BLUEPRINT-v1.md  
**Branch:** docs/database-blueprint-v1  
**Status:** Proposed design informed by a read-only live TiDB inventory; not a canonical schema snapshot or executable SQL  
**Target:** MySQL-compatible TiDB Cloud  
**Safety:** No production schema or data changes are authorized.

## 1. Scope and principles

The read-only live TiDB inventory used for this draft found these current API tables: `users`, `classes`, `students`, `subjects`, `class_subjects`, `grades`, `attendance`, `fee_types`, `fee_payments`, and `events`. Treat live TiDB metadata as authoritative for deployed state and re-inspect it before any migration. The root `database.sql` is a bootstrap/reference script containing sample-data statements, not a verified production-schema snapshot. `database/schema.sql` is a separate legacy design with incompatible table and column names; do not import it into the current API database.

This foundation proposes nine additive tables:
- academic_years
- terms
- staff_profiles
- guardian_relationships
- student_enrollments
- rooms
- timetable_slots
- audit_logs
- schema_migrations

This is a design document only. We will finalize exact SQL and TiDB compatibility during staging tests. No existing table is dropped or rebuilt.

## 2. Conventions

- IDs: INT AUTO_INCREMENT to align with the existing schema.
- School dates: DATE. Timestamps: DATETIME; define timezone behavior at application level.
- Foreign keys and delete actions are intentional; historical records generally use RESTRICT, optional actor references use SET NULL, and CASCADE is limited to dependent data without independent retention value.
- Stable ENUM values only; use validated VARCHAR for policy-configurable labels.
- Never log credentials, password hashes, tokens, or unnecessary personal details.
- File contents live in approved storage, not in these relational tables.
- Existing-table changes are separate migrations and require review.

## 3. Table specifications

### 3.1 academic_years — school year
| Column | Type | Rules |
|---|---|---|
| id | INT AUTO_INCREMENT | Primary key |
| name | VARCHAR(20) | NOT NULL, UNIQUE, display label such as 2026-2027 |
| start_date | DATE | NOT NULL |
| end_date | DATE | NOT NULL, after start_date |
| status | ENUM planned/active/closed | NOT NULL, default planned |
| created_by | INT | Optional FK users.id, SET NULL |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP, auto-update |

Validate dates; index status and dates. Prevent overlapping active years in transactional application logic until TiDB constraint support is confirmed.

### 3.2 terms — school terms/semesters
| Column | Type | Rules |
|---|---|---|
| id | INT AUTO_INCREMENT | Primary key |
| academic_year_id | INT | NOT NULL FK academic_years.id, RESTRICT |
| name | VARCHAR(50) | NOT NULL, school-configurable |
| term_code | VARCHAR(20) | NOT NULL, e.g. TERM1/TERM2/TERM3 |
| start_date | DATE | NOT NULL |
| end_date | DATE | NOT NULL, after start_date |
| status | ENUM planned/active/closed | NOT NULL, default planned |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP, auto-update |

Unique academic_year_id + term_code. Index academic_year_id + start_date. Validate term dates within academic year and prevent overlapping terms.

### 3.3 staff_profiles — employment/profile details
| Column | Type | Rules |
|---|---|---|
| id | INT AUTO_INCREMENT | Primary key |
| user_id | INT | NOT NULL, UNIQUE FK users.id |
| employee_number | VARCHAR(30) | Nullable, UNIQUE when present |
| job_title | VARCHAR(100) | NOT NULL |
| department | VARCHAR(100) | Nullable |
| employment_type | VARCHAR(30) | Nullable, school-defined |
| hire_date | DATE | Nullable |
| end_date | DATE | Nullable |
| status | ENUM active/on_leave/ended | NOT NULL, default active |
| notes | TEXT | Nullable; no sensitive personal notes |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP, auto-update |

Indexes status and department. The linked account must have a permitted staff role; validate in API. Decision pending: whether non-teaching staff need a new account role. Do not alter users.role enum yet.

### 3.4 guardian_relationships — multi-guardian links
| Column | Type | Rules |
|---|---|---|
| id | INT AUTO_INCREMENT | Primary key |
| student_id | INT | NOT NULL FK students.id |
| guardian_user_id | INT | NOT NULL FK users.id |
| relationship_type | VARCHAR(40) | NOT NULL, controlled/validated by API |
| is_primary_contact | BOOLEAN | NOT NULL DEFAULT FALSE |
| can_receive_updates | BOOLEAN | NOT NULL DEFAULT TRUE |
| is_emergency_contact | BOOLEAN | NOT NULL DEFAULT FALSE |
| is_authorized_pickup | BOOLEAN | NOT NULL DEFAULT FALSE |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP, auto-update |

Unique student_id + guardian_user_id. Index both foreign keys. Validate guardian account role is parent. Enforce one primary contact per student through transactional application validation until a safe DB constraint is selected.

This is a transition model, not immediate replacement for students.parent_id. Backfill only verified existing links; retain legacy column while API migration is staged.

### 3.5 student_enrollments — enrollment/class history
| Column | Type | Rules |
|---|---|---|
| id | INT AUTO_INCREMENT | Primary key |
| student_id | INT | NOT NULL FK students.id, RESTRICT |
| class_id | INT | NOT NULL FK classes.id, RESTRICT |
| academic_year_id | INT | NOT NULL FK academic_years.id, RESTRICT |
| term_id | INT | Nullable FK terms.id, RESTRICT |
| start_date | DATE | NOT NULL |
| end_date | DATE | Nullable; NULL while current |
| status | ENUM enrolled/completed/transferred/withdrawn | NOT NULL DEFAULT enrolled |
| change_reason | VARCHAR(255) | Nullable |
| recorded_by | INT | Optional FK users.id, SET NULL |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP |

Indexes student_id + academic_year_id, class_id + academic_year_id, term_id, status. Prevent overlapping enrollment periods and duplicate active enrollment through transactional checks; verify TiDB locking/isolation. A transfer/promotion closes prior enrollment and creates the new row atomically. Keep students.class_id for API compatibility until cutover.

Backfill from current class_id and classes.academic_year only after validating data and defining year dates; do not invent dates from year labels.

### 3.6 rooms — room/location inventory
| Column | Type | Rules |
|---|---|---|
| id | INT AUTO_INCREMENT | Primary key |
| room_code | VARCHAR(30) | NOT NULL UNIQUE |
| name | VARCHAR(100) | Nullable |
| building | VARCHAR(100) | Nullable |
| floor | VARCHAR(30) | Nullable |
| room_type | VARCHAR(40) | Nullable, school-defined |
| capacity | INT | Nullable, positive if provided |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE |
| notes | VARCHAR(500) | Nullable |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP, auto-update |

Index is_active. Inactive rooms must not receive new timetable assignments.

### 3.7 timetable_slots — recurring weekly timetable
| Column | Type | Rules |
|---|---|---|
| id | INT AUTO_INCREMENT | Primary key |
| class_id | INT | NOT NULL FK classes.id, RESTRICT |
| class_subject_id | INT | Nullable FK class_subjects.id, RESTRICT |
| teacher_id | INT | NOT NULL FK users.id, RESTRICT |
| room_id | INT | Nullable FK rooms.id, RESTRICT |
| academic_year_id | INT | NOT NULL FK academic_years.id, RESTRICT |
| term_id | INT | Nullable FK terms.id, RESTRICT |
| weekday | TINYINT | NOT NULL, ISO weekday 1-7 |
| start_time | TIME | NOT NULL |
| end_time | TIME | NOT NULL, after start |
| effective_from | DATE | Nullable |
| effective_to | DATE | Nullable |
| is_active | BOOLEAN | NOT NULL DEFAULT TRUE |
| created_by | INT | Optional FK users.id, SET NULL |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP, auto-update |

Indexes class/year/term/weekday, teacher/weekday, room/weekday. Validate subject belongs to class and teacher is assigned/authorized. Detect class, teacher and room time conflicts transactionally. This represents a recurring weekly schedule; substitutions, holidays, and one-off changes require a future exceptions model.

### 3.8 audit_logs — administrative/security audit trail
| Column | Type | Rules |
|---|---|---|
| id | BIGINT AUTO_INCREMENT | Primary key; confirm TiDB support during testing |
| actor_user_id | INT | Nullable FK users.id, SET NULL |
| action | VARCHAR(80) | NOT NULL, controlled action code |
| entity_type | VARCHAR(80) | NOT NULL |
| entity_id | VARCHAR(64) | Nullable |
| occurred_at | DATETIME | NOT NULL DEFAULT CURRENT_TIMESTAMP |
| request_id | VARCHAR(64) | Nullable correlation ID |
| ip_address | VARCHAR(45) | Nullable; subject to privacy policy |
| details_json | JSON | Nullable; allowlisted safe metadata only |

Indexes entity_type + entity_id + occurred_at, actor_user_id + occurred_at, occurred_at, and action. App should append only; no ordinary edit/delete endpoints. Restrict viewing. Exclude credentials, JWTs, password hashes, full request bodies and sensitive details. Set retention and audit-failure behavior before enabling.

### 3.9 schema_migrations — migration ledger
| Column | Type | Rules |
|---|---|---|
| version | VARCHAR(100) | Primary key |
| description | VARCHAR(255) | NOT NULL |
| checksum | VARCHAR(64) | NOT NULL, content checksum |
| applied_at | DATETIME | NOT NULL DEFAULT CURRENT_TIMESTAMP |
| applied_by | VARCHAR(100) | Nullable execution identity, no secrets |

Migration runner must serialize runs/lock, verify checksums, execute in order, record only confirmed success, and handle TiDB DDL auto-commit carefully. Do not assume DDL is transactional. If interrupted, inspect actual schema and recover explicitly rather than blindly retrying. Released migrations are immutable.

## 4. Relationship map (plain-language)

- Academic year → many terms.
- Academic year → many student enrollments and timetable slots.
- Student → many enrollments across years/classes.
- Class → many enrollment records and timetable slots.
- Student ↔ guardian user: many-to-many through guardian_relationships.
- User → optional staff profile.
- Class-subject assignment → timetable slot (optional link).
- Room → timetable slots.
- User → audit records as actor (optional, preserved when user is deleted).

## 5. Transitional compatibility map

| Existing field | New structure | Transition |
|---|---|---|
| classes.academic_year string | academic_years row | Validate matching names and dates before backfill; keep old field |
| students.class_id | student_enrollments history | Backfill only verified current enrollment; retain column |
| students.parent_id | guardian_relationships | Backfill valid parent accounts; keep legacy field |
| class_subjects | future effective-dated assignment model if needed | Avoid duplicate mappings until requirement is clear |
| grades | assessment/result/grading-scale model | Preserve current grade API until separate migration |
| fee_payments | invoices/payment allocations | Reconcile before cutover |

## 6. Permissions recommendation

Current users.role enum is student/parent/teacher/admin. Existing protect and authorize middleware uses these roles.

Recommendation for initial foundation: keep existing enum, auth middleware and login behavior unchanged. Use current roles and assignment-scoped authorization. Decide staff-role support before registering non-teaching employees. Normalized roles/permissions tables are a later option only if custom permissions or multiple roles per account are confirmed requirements. Never change the enum without coordinated DB, JWT, middleware, registration and UI work.

## 7. Validation and workflow rules

- Academic-year and term boundaries must be valid; terms belong inside year; no overlapping active periods.
- Staff profile account role must be valid.
- Guardian must be a parent user; student/guardian pair unique.
- Enrollment class/year must match; no overlapping enrollment; class move is atomic.
- Timetable weekday 1-7; end after start; no conflicting class/teacher/room slots; subject and teacher assignment verified.
- Audit important actions; decide whether failure blocks the underlying action or uses reliable transactional/outbox logging.
- Parameterized SQL, validated input, and authorization checks for all operations.

## 8. Policy decisions still needed

1. Exact academic year names and dates; terms naming and dates.
2. Promotion/transfer/withdrawal and mid-year class change rules.
3. Guardian relationship types, update recipients, emergency and pickup permissions.
4. Whether non-teaching staff require a new role; staff profile requirements.
5. Timetable school weekdays, period lengths, breaks, room policies, curriculum variations.
6. Which actions require audit, who may view audit, retention duration.
7. Document types, file-storage provider, and private access rules.

Do not infer policy from sample/demo data.

## 9. Staging and migration checklist

- [ ] Approve this design and policy questions.
- [ ] Inspect live TiDB version, tables, columns, indexes, FK metadata, and row counts read-only.
- [ ] Establish migration workflow and ledger; test on disposable TiDB-compatible DB.
- [ ] Apply DDL in staging and inspect constraints/indexes.
- [ ] Develop backfill separately; validate counts and orphan links before/after.
- [ ] Test interrupted migration recovery and duplicate-run behavior.
- [ ] Run API tests and authorization regression tests.
- [ ] Back up production and verify restore.
- [ ] Production migration only with explicit approval and maintenance plan.

## 10. Next step

Design the migration runner and read-only live TiDB reconciliation. Then test on a disposable database. This document itself performs no database changes.
