# Jaxe Academy Database Blueprint v1

**Status:** Planning draft informed by a read-only inspection of the live TiDB database; not a canonical production-schema snapshot.
**Branch:** docs/database-blueprint-v1
**Target:** MySQL-compatible TiDB Cloud.
**Scope:** School-management database foundation. This is design guidance, not executable SQL.

## 1. Design goals
- Preserve existing production data and current API contracts.
- Keep one authoritative place for each fact.
- Preserve academic, enrollment, attendance, finance, borrowing, and administrative history.
- Enforce relational integrity; use transactions for multi-table workflows.
- Use least-privilege server-side authorization.
- Add versioned, reviewed migrations; never re-import the full schema into the live DB.
- Test TiDB compatibility and migration behavior in a disposable/staging database.
- Collect only sensitive data the school actually needs.

## 2. Existing baseline (do not recreate)
The live TiDB database is the authority for the deployed schema. The read-only inventory used for this draft found these existing tables: `users`, `classes`, `students`, `subjects`, `class_subjects`, `grades`, `attendance`, `fee_types`, `fee_payments`, and `events`. The checked-in root `database.sql` is a bootstrap/reference script and includes sample INSERT statements; it must not be treated as a verified snapshot of the live database or re-run against production. `database/schema.sql` is a separate legacy design with incompatible table and column names and must not be imported into the current API database. Re-inspect live TiDB metadata before designing or applying any migration.

| Existing table | Purpose | Review notes |
|---|---|---|
| users | Login identities, roles, active state | Role enum currently student/parent/teacher/admin; staff-role decision pending |
| classes | Class groups and academic year | No separate class history |
| students | Student profile/current class/parent link | Only one parent link; class is current-state |
| subjects | Subject catalogue | Section can be null |
| class_subjects | Class/subject/teacher map | Unique class/subject pair may constrain team-teaching |
| grades | CAT/exam and generated totals/letters | Fixed 40/60 formula; term/year values embedded |
| attendance | Daily student attendance | Unique student/date; correction audit needs review |
| fee_types | Fee definitions | Not student-specific invoice |
| fee_payments | Payment transactions | No invoice allocation, refund, or adjustment workflow |
| events | Basic event fields | No publishing/audience/cancel/archive workflow |

Do not drop or rebuild these tables as part of expansion. Existing-table changes require separate reviewed migrations.

## 3. Proposed table inventory

Table names are proposals. Column definitions, indexes, FK delete behavior, constraints, and enums must be finalized in module designs.

### 3.1 People and access
| Proposed table | Purpose |
|---|---|
| staff_profiles | Staff/teacher employment and professional details associated with a user |
| guardian_relationships | Many-to-many student–guardian relationship, relationship type, primary/authorized contact flags; replace single-parent shortcut for new functionality after migration |
| student_documents | Student document metadata; files stored outside DB unless needed |
| user_roles / role_permissions | Optional normalized role-permission model if current role enum is insufficient; decide before changing authentication |

### 3.2 Academic year, terms, enrollment
| Proposed table | Purpose |
|---|---|
| academic_years | Year label, boundaries, lifecycle/current marker |
| terms | Terms within an academic year, boundaries, state |
| student_enrollments | Student class enrollment history, dates, status and transition reason |
| class_subject_teacher_assignments | Effective-dated teacher assignments if current mapping is insufficient |
| timetable_slots | Class/subject/teacher/room, weekday/time, year/term |
| rooms | Rooms, capacity, type/location metadata |

### 3.3 Assessment and reporting
| Proposed table | Purpose |
|---|---|
| assessment_types | Assessment categories and configurable weighting rules |
| assessments | Class/subject/term/year assessment definition, date and maximum score |
| assessment_results | Per-student result, validation, remarks and recorded-by |
| grading_scales | Grade boundaries by curriculum/section/year |
| report_cards | Report publication workflow and period snapshot if required |
| report_card_comments | Structured teacher comments with access control |

Existing grades remains the current API's source until a coordinated migration is approved. Do not create two competing final-grade sources.

### 3.4 Finance
| Proposed table | Purpose |
|---|---|
| student_invoices | Student bill, invoice number, due date, status and academic period |
| invoice_items | Itemized charges and adjustments |
| payment_allocations | Allocate payments across invoices/items; partial payments supported |
| fee_discounts | Approved discount, reason, approver, dates and scope |
| scholarships / student_scholarships | Scholarship definitions and student awards, if required by policy |
| financial_adjustments | Audited credit/debit adjustments with reason and approver |
| payment_reversals | Reversal/refund records; do not silently delete posted payments |

Keep fee_types and fee_payments while the invoicing/ledger model is developed. Migration must reconcile existing payments and balances.

### 3.5 Library
| Proposed table | Purpose |
|---|---|
| book_categories | Category names/descriptions and active status |
| books | Title-level metadata: author, ISBN, publisher, year, description, optional cover reference |
| book_copies | Individually tracked copy/barcode, condition and state |
| book_loans | Loan, student, issuing staff, due/return dates, receiving staff, state and notes |

A title may have many physical copies. Checkout/return must be transactional and lock or conditionally update the copy to prevent double checkout. Preserve closed-loan history. Loan policy (duration, limit, renewals, fines, staff permissions) must be approved/configurable.

### 3.6 Events, calendar and communication
| Proposed table | Purpose |
|---|---|
| academic_calendar_entries | Term dates, holidays, exams, deadlines, meetings and activities, independent from event promotion |
| event_publication or reviewed additive events fields | Publish/unpublish, audience, cancel/archive state, optional media reference and editor audit; avoid duplicate event sources |
| announcements | Notices with author, publication window, audience and state |
| announcement_reads | Optional per-user read tracking if needed |

Extend the existing events table only through a reviewed migration, or use a companion table if necessary. Do not create a second events catalogue without defining synchronization.

### 3.7 Student support and operations (optional/restricted)
| Proposed table | Purpose / caution |
|---|---|
| student_medical_records | Minimal health details; restricted access, audit and retention rules |
| student_incidents | Factual incident records with restricted access, audit and retention |
| student_achievements | Awards and achievement history |
| transport_routes | Route, schedule, stops, assigned vehicle/driver |
| transport_vehicles | Vehicle registration, capacity and status |
| transport_route_stops | Ordered route stops |
| student_transport_assignments | Student route membership with effective dates |
| school_assets | Equipment/furniture inventory, location and condition |
| asset_maintenance | Repair and maintenance history |

Sensitive medical, counseling, disciplinary, and safeguarding data requires policy/access/retention approval before implementation.

### 3.8 Audit and settings
| Proposed table | Purpose |
|---|---|
| audit_logs | Actor, action, entity, entity ID, timestamp, correlation ID, safe change metadata; exclude secrets |
| school_settings | School-wide DB-backed configuration where appropriate |
| file_metadata | Optional metadata for externally stored files; access-controlled file delivery |

## 4. High-level relationships
- A user may have a staff profile; guardians may link to multiple students through guardian_relationships.
- Students have enrollment history by academic year/term/class; current students.class_id remains a compatibility shortcut during transition.
- Academic years contain terms. Terms scope enrollments, timetable, assessments and reports.
- Class/subject assignments connect teaching; assessments belong to class/subject/period and have student results.
- Invoices have items; payments are allocated to invoices; adjustments and reversals are separately recorded.
- Book titles have physical copies; each copy has loan history; an active loan belongs to one student and copy.
- Calendar entries are academic/school dates; events are promoted activities. Keep them distinct but define any shared display logic.
- Assets can have maintenance records; transport routes have ordered stops and student assignments.
- Audit records cover important admin actions.

## 5. Integrity, security and operational standards
1. Foreign keys and deliberate delete behavior for all relationships.
2. Unique identifiers where appropriate: student registration, user code/email, copy barcode, invoice number, payment reference; ISBN uniqueness only when populated/valid.
3. Index real query paths and common joins/filter combinations.
4. Transactions for checkout/return, invoice posting, payment allocation, enrollment changes and multi-record workflows.
5. Preserve academic, finance, attendance, loan and audit history; archive or reverse instead of destructive deletion.
6. Authorization and ownership checks at the API layer; never rely on UI hiding.
7. Teachers are scoped to assigned classes/subjects where policy requires; parent access only to linked children; student access to own data.
8. Audit high-impact/sensitive actions; never store passwords, tokens, or secret payloads in logs.
9. Parameterized SQL and validation of IDs, dates, numeric amounts, enums and request sizes.
10. Define timezone behavior for timestamps, school dates and timetable slots.
11. Minimize sensitive information and enforce privacy controls.
12. Migrations tracked in a schema-version ledger and designed/tested before production.
13. Do not execute demo/sample inserts against cloud DB by default.
14. Test in disposable/staging TiDB-compatible DB before production.

## 6. Implementation sequence
| Stage | Scope | Exit criteria |
|---|---|---|
| 0 | Current schema/API inventory and live schema drift | Baseline reviewed; no unplanned changes |
| 1 | Core decisions: staff/guardians, years/terms/enrollment, permissions, migrations, audit | Decisions approved and detailed ERD/columns reviewed |
| 2 | Enrollment history and timetable | Integrity tests and API compatibility |
| 3 | Assessments and reporting | Grade compatibility and test coverage |
| 4 | Invoice/allocation ledger | Reconciliation and transactional posting |
| 5 | Library | Copy inventory, safe checkout/return, permissions and retained history |
| 6 | Events/calendar/announcements | Publication, audience, date handling and integration |
| 7 | Operations modules | Scope and privacy review |
| 8 | Reporting/hardening | Authorization tests, backup/restore, performance and recovery plan |

## 7. Decisions required before migrations
- Staff role: current role enum plus staff metadata, or normalized roles/permissions?
- Guardian: migration from one parent shortcut to multi-guardian links; custody/contact permissions?
- Academic-year/term dates, labels, enrollment transitions and promotion rules.
- Assessment weights and grading scales per curriculum (current grade calculation fixed 40/60).
- Invoicing, partial payments, discounts/scholarships, refunds/reversals and reconciliation rules.
- Library loan duration/limit, renewal, fine, copy conditions and staff privileges.
- Event/calendar audience, publishing, media storage and timezone behavior.
- Which student-support data is necessary, who can access it, and retention.
- File storage model, audit retention, backups, staging and production migration process.

## 8. Safe migration strategy
1. Read-only inventory of the live schema.
2. Establish migration ledger and runner; validate on disposable database.
3. Make small, reviewed additive migrations.
4. Run staging checks, inspect schema/FKs/indexes and tests.
5. Back up production and verify restoration.
6. Apply production changes during approved maintenance.
7. Verify schema, counts, constraints and application health.
8. Deploy compatible API code with a recovery plan.
9. Never reinitialize the live DB by running root `database.sql`; it is a bootstrap/reference script containing sample-data statements, not a production snapshot.

## 9. Next design artifact
Prepare Core Foundation v1.1 at column level: staff/guardian relationship, academic years/terms/enrollment, permissions, audit, migration ledger/runner, ERD and precise constraints. Review before SQL. **No live DB changes are authorized by this blueprint.**
