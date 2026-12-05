// Admissions applications, approval, direct student registration and one-time account setup.
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('./db');

const SECTIONS = new Set(['nursery', 'primary', 'secondary', 'cambridge']);
const GENDERS = new Set(['male', 'female', 'other']);
const PASSWORD_MIN_LENGTH = 10;
const SETUP_TOKEN_HOURS = 72;

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const clean = (value, max, required = false) => {
  if (value === undefined || value === null) return required ? null : '';
  if (typeof value !== 'string') return null;
  const result = value.trim();
  if ((required && !result) || result.length > max) return null;
  return result;
};
const validEmail = (value) => typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    value <= new Date().toISOString().slice(0, 10);
};
const makeCode = (prefix) => prefix + '-' + new Date().getFullYear() + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
const makeSetupToken = () => crypto.randomBytes(32).toString('hex');
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

function validateStudentAndParent(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'A valid application payload is required.' };
  const d = {
    student_first_name: clean(body.student_first_name, 80, true),
    student_middle_name: clean(body.student_middle_name, 80),
    student_last_name: clean(body.student_last_name, 80, true),
    date_of_birth: body.date_of_birth,
    gender: typeof body.gender === 'string' ? body.gender.toLowerCase() : '',
    requested_section: typeof body.requested_section === 'string' ? body.requested_section.toLowerCase() : '',
    requested_class: clean(body.requested_class, 100),
    student_address: clean(body.student_address, 2000),
    parent_full_name: clean(body.parent_full_name, 120, true),
    parent_email: (clean(body.parent_email, 100, true) || '').toLowerCase(),
    parent_phone: clean(body.parent_phone, 20, true),
    parent_occupation: clean(body.parent_occupation, 100),
    parent_relationship: clean(body.parent_relationship, 50),
  };
  if (!d.student_first_name || !d.student_last_name || !d.parent_full_name || !d.parent_email || !d.parent_phone) {
    return { error: 'Please provide valid student and parent details.' };
  }
  if (!validDate(d.date_of_birth)) return { error: 'A valid date of birth (not in the future) is required.' };
  if (!GENDERS.has(d.gender)) return { error: 'gender must be male, female, or other.' };
  if (!SECTIONS.has(d.requested_section)) return { error: 'Choose a valid school section.' };
  if (!validEmail(d.parent_email)) return { error: 'Enter a valid parent or guardian email address.' };
  if (!/^[+0-9()\-\s]{7,20}$/.test(d.parent_phone)) return { error: 'Enter a valid parent or guardian phone number.' };
  if (d.student_middle_name === null || d.requested_class === null || d.student_address === null ||
      d.parent_occupation === null || d.parent_relationship === null) {
    return { error: 'One or more text fields are invalid or too long.' };
  }
  return { data: d };
}

async function issueSetupToken(conn, userId) {
  const token = makeSetupToken();
  const expiresAt = new Date(Date.now() + SETUP_TOKEN_HOURS * 60 * 60 * 1000);
  await conn.execute(
    'INSERT INTO account_setup_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
    [userId, hashToken(token), expiresAt]
  );
  return token;
}

async function createParentAccount(conn, details) {
  const [existing] = await conn.execute(
    'SELECT id, user_code, role, is_active FROM users WHERE email = ? LIMIT 1 FOR UPDATE',
    [details.parent_email]
  );
  if (existing.length) {
    const parent = existing[0];
    if (parent.role !== 'parent') {
      throw httpError(409, 'The parent email is already assigned to a different account role. Resolve the email conflict before approval.');
    }
    if (!parent.is_active) {
      throw httpError(409, 'A parent account with this email exists but is inactive. An administrator must review that account before linking it.');
    }
    return { id: parent.id, user_code: parent.user_code, setup_token: null, created: false };
  }

  const userCode = makeCode('PAR');
  const temporaryPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
  const [result] = await conn.execute(
    'INSERT INTO users (user_code, full_name, email, phone, password, role, is_active) VALUES (?, ?, ?, ?, ?, ?, 0)',
    [userCode, details.parent_full_name, details.parent_email, details.parent_phone, temporaryPassword, 'parent']
  );
  const setup_token = await issueSetupToken(conn, result.insertId);
  return { id: result.insertId, user_code: userCode, setup_token, created: true };
}

async function createStudentAccount(conn, details, classId) {
  const parent = await createParentAccount(conn, details);
  const userCode = makeCode('STU');
  const temporaryPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
  const fullName = [details.student_first_name, details.student_middle_name, details.student_last_name].filter(Boolean).join(' ');
  const [userResult] = await conn.execute(
    'INSERT INTO users (user_code, full_name, email, phone, password, role, is_active) VALUES (?, ?, NULL, NULL, ?, ?, 0)',
    [userCode, fullName, temporaryPassword, 'student']
  );
  const [studentResult] = await conn.execute(
    "INSERT INTO students (user_id, reg_number, class_id, parent_id, date_of_birth, gender, address, admission_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_DATE, 'active')",
    [userResult.insertId, userCode, classId, parent.id, details.date_of_birth, details.gender, details.student_address || null]
  );
  const studentSetupToken = await issueSetupToken(conn, userResult.insertId);
  return {
    student_id: studentResult.insertId,
    parent_user_id: parent.id,
    student: { user_code: userCode, full_name: fullName, setup_token: studentSetupToken },
    parent: { user_code: parent.user_code, setup_token: parent.setup_token, account_created: parent.created },
  };
}

async function validateClass(conn, classId, section) {
  const id = Number(classId);
  if (!Number.isSafeInteger(id) || id < 1) throw httpError(400, 'Select a valid class.');
  const [rows] = await conn.execute('SELECT id, name, section FROM classes WHERE id = ? LIMIT 1 FOR UPDATE', [id]);
  if (!rows.length) throw httpError(400, 'The selected class does not exist.');
  if (rows[0].section !== section) throw httpError(400, 'The selected class does not belong to the applicant\'s school section.');
  return rows[0];
}

function sendError(res, err, label) {
  if (err.statusCode) return res.status(err.statusCode).json({ success: false, message: err.message });
  if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ success: false, message: 'A duplicate account or reference was detected. Please retry.' });
  console.error(label, err);
  return res.status(500).json({ success: false, message: 'The request could not be completed. Please try again later.' });
}

exports.submitApplication = async (req, res) => {
  const validated = validateStudentAndParent(req.body);
  if (validated.error) return res.status(400).json({ success: false, message: validated.error });
  const d = validated.data;
  const applicationNumber = makeCode('APP');
  try {
    const [result] = await db.execute(
      'INSERT INTO admission_applications (application_number, student_first_name, student_middle_name, student_last_name, date_of_birth, gender, requested_section, requested_class, student_address, parent_full_name, parent_email, parent_phone, parent_occupation, parent_relationship) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [applicationNumber, d.student_first_name, d.student_middle_name || null, d.student_last_name, d.date_of_birth, d.gender, d.requested_section, d.requested_class || null, d.student_address || null, d.parent_full_name, d.parent_email, d.parent_phone, d.parent_occupation || null, d.parent_relationship || null]
    );
    return res.status(201).json({
      success: true,
      message: 'Your admission application has been received. Keep the application number for your records.',
      application_number: applicationNumber,
      application_id: result.insertId,
    });
  } catch (err) {
    return sendError(res, err, 'Submit admission application failed:');
  }
};

exports.listApplications = async (req, res) => {
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 25);
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const statuses = new Set(['submitted', 'under_review', 'accepted', 'rejected', 'withdrawn']);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    return res.status(400).json({ success: false, message: 'page must be positive and limit must be between 1 and 100.' });
  }
  if (status && !statuses.has(status)) return res.status(400).json({ success: false, message: 'Invalid application status.' });
  try {
    const where = status ? 'WHERE status = ?' : '';
    const params = status ? [status] : [];
    const countResult = await db.execute('SELECT COUNT(*) AS total FROM admission_applications ' + where, params);
    const rowsResult = await db.execute(
      'SELECT id, application_number, student_first_name, student_middle_name, student_last_name, date_of_birth, gender, requested_section, requested_class, student_address, parent_full_name, parent_email, parent_phone, parent_occupation, parent_relationship, status, review_notes, created_at, student_id FROM admission_applications ' +
      where + ' ORDER BY created_at DESC, id DESC LIMIT ' + limit + ' OFFSET ' + ((page - 1) * limit),
      params
    );
    return res.json({ success: true, total: Number(countResult[0][0]?.total || 0), page, limit, data: rowsResult[0] });
  } catch (err) {
    return sendError(res, err, 'List admission applications failed:');
  }
};

exports.reviewApplication = async (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status;
  const notes = clean(req.body?.review_notes, 2000);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ success: false, message: 'Invalid application ID.' });
  if (!['under_review', 'rejected'].includes(status)) return res.status(400).json({ success: false, message: 'Choose under_review or rejected.' });
  if (notes === null || (status === 'rejected' && !notes)) {
    return res.status(400).json({ success: false, message: 'A rejection reason is required and review notes must be at most 2,000 characters.' });
  }
  let conn;
  try {
    conn = await db.getConnection();
    await conn.beginTransaction();
    const [rows] = await conn.execute('SELECT id, status FROM admission_applications WHERE id = ? LIMIT 1 FOR UPDATE', [id]);
    if (!rows.length) throw httpError(404, 'Application not found.');
    if (!['submitted', 'under_review'].includes(rows[0].status)) throw httpError(409, 'This application has already been decided and cannot be changed.');
    await conn.execute(
      'UPDATE admission_applications SET status = ?, review_notes = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?',
      [status, notes || null, req.user.id, id]
    );
    await conn.commit();
    return res.json({ success: true, message: status === 'rejected' ? 'Application rejected.' : 'Application marked as under review.' });
  } catch (err) {
    if (conn) { try { await conn.rollback(); } catch (rollbackError) { console.error('Admission review rollback failed:', rollbackError); } }
    return sendError(res, err, 'Review admission application failed:');
  } finally {
    if (conn) conn.release();
  }
};

exports.approveApplication = async (req, res) => {
  const id = Number(req.params.id);
  const classId = Number(req.body?.class_id);
  const notes = clean(req.body?.review_notes, 2000);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ success: false, message: 'Invalid application ID.' });
  if (!Number.isSafeInteger(classId) || classId < 1) return res.status(400).json({ success: false, message: 'Select a valid class.' });
  if (notes === null) return res.status(400).json({ success: false, message: 'Review notes must be at most 2,000 characters.' });

  let conn;
  try {
    conn = await db.getConnection();
    await conn.beginTransaction();
    const [rows] = await conn.execute('SELECT * FROM admission_applications WHERE id = ? LIMIT 1 FOR UPDATE', [id]);
    if (!rows.length) throw httpError(404, 'Application not found.');
    const application = rows[0];
    if (!['submitted', 'under_review'].includes(application.status)) throw httpError(409, 'This application has already been decided.');
    await validateClass(conn, classId, application.requested_section);
    const details = {
      student_first_name: application.student_first_name,
      student_middle_name: application.student_middle_name || '',
      student_last_name: application.student_last_name,
      date_of_birth: application.date_of_birth,
      gender: application.gender,
      requested_section: application.requested_section,
      student_address: application.student_address || '',
      parent_full_name: application.parent_full_name,
      parent_email: application.parent_email,
      parent_phone: application.parent_phone,
    };
    const created = await createStudentAccount(conn, details, classId);
    await conn.execute(
      "UPDATE admission_applications SET status = 'accepted', review_notes = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, parent_user_id = ?, student_id = ? WHERE id = ?",
      [notes || null, req.user.id, created.parent_user_id, created.student_id, id]
    );
    await conn.commit();
    return res.status(201).json({
      success: true,
      message: 'Application approved. Student and parent account setup links are shown once; share them securely.',
      application_number: application.application_number,
      student: created.student,
      parent: created.parent,
    });
  } catch (err) {
    if (conn) { try { await conn.rollback(); } catch (rollbackError) { console.error('Admission approval rollback failed:', rollbackError); } }
    return sendError(res, err, 'Approve admission application failed:');
  } finally {
    if (conn) conn.release();
  }
};

exports.registerStudentDirectly = async (req, res) => {
  const validated = validateStudentAndParent(req.body);
  if (validated.error) return res.status(400).json({ success: false, message: validated.error });
  const classId = Number(req.body.class_id);
  if (!Number.isSafeInteger(classId) || classId < 1) return res.status(400).json({ success: false, message: 'Select a valid class.' });
  let conn;
  try {
    conn = await db.getConnection();
    await conn.beginTransaction();
    await validateClass(conn, classId, validated.data.requested_section);
    const created = await createStudentAccount(conn, validated.data, classId);
    await conn.commit();
    return res.status(201).json({
      success: true,
      message: 'Student registered. Account setup links are shown once; share them securely.',
      student: created.student,
      parent: created.parent,
    });
  } catch (err) {
    if (conn) { try { await conn.rollback(); } catch (rollbackError) { console.error('Direct student registration rollback failed:', rollbackError); } }
    return sendError(res, err, 'Direct student registration failed:');
  } finally {
    if (conn) conn.release();
  }
};

// POST /api/admissions/accounts/setup-link — issue a fresh link for an inactive student/parent account.
exports.reissueAccountSetup = async (req, res) => {
  const userCode = typeof req.body?.user_code === 'string' ? req.body.user_code.trim() : '';
  if (!userCode || userCode.length > 30) return res.status(400).json({ success: false, message: 'Enter a valid student or parent user code.' });
  let conn;
  try {
    conn = await db.getConnection();
    await conn.beginTransaction();
    const [rows] = await conn.execute(
      'SELECT id, user_code, role, is_active FROM users WHERE user_code = ? LIMIT 1 FOR UPDATE',
      [userCode]
    );
    if (!rows.length) throw httpError(404, 'Account not found.');
    const account = rows[0];
    if (!['student', 'parent'].includes(account.role)) throw httpError(400, 'Setup links can only be reissued for student or parent accounts.');
    if (account.is_active) throw httpError(409, 'This account is already active. Use the normal password reset process instead.');
    await conn.execute('DELETE FROM account_setup_tokens WHERE user_id = ? AND used_at IS NULL', [account.id]);
    const setup_token = await issueSetupToken(conn, account.id);
    await conn.commit();
    return res.json({
      success: true,
      message: 'A fresh one-time setup link has been created. Share it privately.',
      user_code: account.user_code,
      role: account.role,
      setup_token,
    });
  } catch (err) {
    if (conn) { try { await conn.rollback(); } catch (rollbackError) { console.error('Reissue setup link rollback failed:', rollbackError); } }
    return sendError(res, err, 'Reissue account setup link failed:');
  } finally {
    if (conn) conn.release();
  }
};

exports.completeAccountSetup = async (req, res) => {
  const token = req.body?.token;
  const password = req.body?.password;
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) ||
      typeof password !== 'string' || password.length < PASSWORD_MIN_LENGTH || password.length > 128) {
    return res.status(400).json({ success: false, message: 'A valid setup link and a password between 10 and 128 characters are required.' });
  }
  let conn;
  try {
    conn = await db.getConnection();
    await conn.beginTransaction();
    const [rows] = await conn.execute(
      'SELECT t.id AS token_id, t.user_id, u.user_code, u.role FROM account_setup_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND t.used_at IS NULL AND t.expires_at > CURRENT_TIMESTAMP LIMIT 1 FOR UPDATE',
      [hashToken(token)]
    );
    if (!rows.length) throw httpError(400, 'This setup link is invalid, expired, or has already been used.');
    const account = rows[0];
    const hashedPassword = await bcrypt.hash(password, 12);
    await conn.execute('UPDATE users SET password = ?, is_active = 1 WHERE id = ?', [hashedPassword, account.user_id]);
    await conn.execute('UPDATE account_setup_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = ? AND used_at IS NULL', [account.user_id]);
    await conn.commit();
    return res.json({
      success: true,
      message: 'Your password has been set. You can now sign in.',
      user_code: account.user_code,
      role: account.role,
    });
  } catch (err) {
    if (conn) { try { await conn.rollback(); } catch (rollbackError) { console.error('Account setup rollback failed:', rollbackError); } }
    return sendError(res, err, 'Complete account setup failed:');
  } finally {
    if (conn) conn.release();
  }
};
