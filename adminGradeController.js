// controllers/adminGradeController.js
const db = require('./db');

// GET /api/grades/classes/:classId/subjects
exports.getClassSubjects = async (req, res) => {
  try {
    const classId = Number(req.params.classId);
    if (!Number.isSafeInteger(classId) || classId < 1) {
      return res.status(400).json({ success: false, message: 'Invalid class ID.' });
    }
    const [classes] = await db.execute('SELECT id FROM classes WHERE id = ? LIMIT 1', [classId]);
    if (!classes.length) return res.status(404).json({ success: false, message: 'Class not found.' });

    const subjectFilter = Array.isArray(req.teacherSubjectIds)
      ? ` AND cs.subject_id IN (${req.teacherSubjectIds.map(() => '?').join(',')})`
      : '';
    const params = [classId, ...(req.teacherSubjectIds || [])];
    const [rows] = await db.execute(
      `SELECT sub.id, sub.name, sub.code, cs.teacher_id, u.full_name AS teacher_name
       FROM class_subjects cs
       JOIN subjects sub ON sub.id = cs.subject_id
       LEFT JOIN users u ON u.id = cs.teacher_id
       WHERE cs.class_id = ?${subjectFilter}
       ORDER BY sub.name`,
      params
    );
    res.json({ success: true, total: rows.length, data: rows });
  } catch (err) {
    console.error('Get class subjects for grading failed:', err);
    res.status(500).json({ success: false, message: 'Unable to load subjects for this class.' });
  }
};

// GET /api/grades/classes/:classId/students
exports.getClassStudents = async (req, res) => {
  try {
    const classId = Number(req.params.classId);
    if (!Number.isSafeInteger(classId) || classId < 1) {
      return res.status(400).json({ success: false, message: 'Invalid class ID.' });
    }
    const [rows] = await db.execute(
      `SELECT s.id AS student_id, s.reg_number, u.full_name AS student_name
       FROM students s
       JOIN users u ON u.id = s.user_id
       WHERE s.class_id = ?
       ORDER BY u.full_name`,
      [classId]
    );
    res.json({ success: true, total: rows.length, data: rows });
  } catch (err) {
    console.error('Get class students for grading failed:', err);
    res.status(500).json({ success: false, message: 'Unable to load students for this class.' });
  }
};
