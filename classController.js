// controllers/classController.js
const db = require('./db');

const SECTIONS = ['nursery', 'primary', 'secondary', 'cambridge'];
const validAcademicYear = value => typeof value === 'string' && /^\d{4}-\d{4}$/.test(value) &&
  Number(value.slice(5)) === Number(value.slice(0, 4)) + 1;

async function validateTeacher(teacherId) {
  if (teacherId === null || teacherId === undefined || teacherId === '') return null;
  const id = Number(teacherId);
  if (!Number.isSafeInteger(id) || id < 1) return false;
  const [rows] = await db.execute(
    "SELECT id FROM users WHERE id = ? AND role = 'teacher' AND is_active = TRUE LIMIT 1",
    [id]
  );
  return rows.length ? id : false;
}

// GET /api/classes — administrator class register
exports.getClasses = async (req, res) => {
  try {
    const { section, academic_year: academicYear, search } = req.query;
    const conditions = [];
    const params = [];

    // Teachers see only classes where they are homeroom teachers or have a subject assignment.
    if (req.user?.role === 'teacher') {
      conditions.push('(c.teacher_id = ? OR EXISTS (SELECT 1 FROM class_subjects cs WHERE cs.class_id = c.id AND cs.teacher_id = ?))');
      params.push(req.user.id, req.user.id);
    }

    if (section) {
      if (!SECTIONS.includes(section)) {
        return res.status(400).json({ success: false, message: 'Invalid class section.' });
      }
      conditions.push('c.section = ?');
      params.push(section);
    }
    if (academicYear) {
      if (!validAcademicYear(academicYear)) {
        return res.status(400).json({ success: false, message: 'Academic year must use YYYY-YYYY format with consecutive years.' });
      }
      conditions.push('c.academic_year = ?');
      params.push(academicYear);
    }
    if (search) {
      if (typeof search !== 'string' || search.length > 80) {
        return res.status(400).json({ success: false, message: 'Search must be at most 80 characters.' });
      }
      conditions.push('(c.name LIKE ? OR u.full_name LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const [rows] = await db.execute(
      `SELECT c.id, c.name, c.section, c.teacher_id, c.academic_year, c.created_at,
              u.full_name AS teacher_name, COUNT(s.id) AS student_count
       FROM classes c
       LEFT JOIN users u ON u.id = c.teacher_id
       LEFT JOIN students s ON s.class_id = c.id
       ${where}
       GROUP BY c.id, c.name, c.section, c.teacher_id, c.academic_year, c.created_at, u.full_name
       ORDER BY c.section, c.name, c.academic_year DESC`,
      params
    );
    res.json({ success: true, total: rows.length, data: rows });
  } catch (err) {
    console.error('Get classes failed:', err);
    res.status(500).json({ success: false, message: 'Unable to load classes.' });
  }
};

// GET /api/classes/teachers — active teacher accounts for class assignment
exports.getTeachers = async (req, res) => {
  try {
    const [rows] = await db.execute(
      "SELECT id, full_name, email FROM users WHERE role = 'teacher' AND is_active = TRUE ORDER BY full_name"
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('Get class teachers failed:', err);
    res.status(500).json({ success: false, message: 'Unable to load teacher accounts.' });
  }
};

// POST /api/classes — create a class
exports.createClass = async (req, res) => {
  try {
    const { name, section, academic_year: academicYear, teacher_id: teacherId } = req.body;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 50) {
      return res.status(400).json({ success: false, message: 'Class name is required and must be 50 characters or fewer.' });
    }
    if (!SECTIONS.includes(section)) {
      return res.status(400).json({ success: false, message: 'Choose a valid school section.' });
    }
    if (!validAcademicYear(academicYear)) {
      return res.status(400).json({ success: false, message: 'Academic year must be consecutive years in YYYY-YYYY format.' });
    }
    const teacher = await validateTeacher(teacherId);
    if (teacher === false) {
      return res.status(400).json({ success: false, message: 'Select an active teacher account or leave the teacher unassigned.' });
    }

    const [duplicate] = await db.execute(
      'SELECT id FROM classes WHERE LOWER(name) = LOWER(?) AND section = ? AND academic_year = ? LIMIT 1',
      [name.trim(), section, academicYear]
    );
    if (duplicate.length) {
      return res.status(409).json({ success: false, message: 'A class with this name, section and academic year already exists.' });
    }

    const [result] = await db.execute(
      'INSERT INTO classes (name, section, teacher_id, academic_year) VALUES (?, ?, ?, ?)',
      [name.trim(), section, teacher, academicYear]
    );
    res.status(201).json({ success: true, message: 'Class created successfully.', data: { id: result.insertId } });
  } catch (err) {
    console.error('Create class failed:', err);
    res.status(500).json({ success: false, message: 'Unable to create class.' });
  }
};

// PUT /api/classes/:id — update class details without deleting student links
exports.updateClass = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'Invalid class ID.' });
    }
    const { name, section, academic_year: academicYear, teacher_id: teacherId } = req.body;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 50) {
      return res.status(400).json({ success: false, message: 'Class name is required and must be 50 characters or fewer.' });
    }
    if (!SECTIONS.includes(section)) {
      return res.status(400).json({ success: false, message: 'Choose a valid school section.' });
    }
    if (!validAcademicYear(academicYear)) {
      return res.status(400).json({ success: false, message: 'Academic year must be consecutive years in YYYY-YYYY format.' });
    }
    const teacher = await validateTeacher(teacherId);
    if (teacher === false) {
      return res.status(400).json({ success: false, message: 'Select an active teacher account or leave the teacher unassigned.' });
    }

    const [existing] = await db.execute('SELECT id FROM classes WHERE id = ? LIMIT 1', [id]);
    if (!existing.length) return res.status(404).json({ success: false, message: 'Class not found.' });

    const [duplicate] = await db.execute(
      'SELECT id FROM classes WHERE LOWER(name) = LOWER(?) AND section = ? AND academic_year = ? AND id <> ? LIMIT 1',
      [name.trim(), section, academicYear, id]
    );
    if (duplicate.length) {
      return res.status(409).json({ success: false, message: 'Another class already uses this name, section and academic year.' });
    }

    await db.execute(
      'UPDATE classes SET name = ?, section = ?, teacher_id = ?, academic_year = ? WHERE id = ?',
      [name.trim(), section, teacher, academicYear, id]
    );
    res.json({ success: true, message: 'Class updated successfully.' });
  } catch (err) {
    console.error('Update class failed:', err);
    res.status(500).json({ success: false, message: 'Unable to update class.' });
  }
};
