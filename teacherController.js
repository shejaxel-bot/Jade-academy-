// controllers/teacherController.js
const db = require('./db');

// GET /api/teachers — administrator teacher-account register
exports.getTeachers = async (req, res) => {
  try {
    const { search, status } = req.query;
    const conditions = ["u.role = 'teacher'"];
    const params = [];

    if (status === 'active') conditions.push('u.is_active = 1');
    else if (status === 'inactive') conditions.push('u.is_active = 0');
    else if (status) return res.status(400).json({ success: false, message: 'Status must be active or inactive.' });

    if (search) {
      if (typeof search !== 'string' || search.length > 100) {
        return res.status(400).json({ success: false, message: 'Search must be at most 100 characters.' });
      }
      conditions.push('(u.full_name LIKE ? OR u.email LIKE ? OR u.user_code LIKE ?)');
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const [rows] = await db.execute(
      `SELECT u.id, u.user_code, u.full_name, u.email, u.phone, u.is_active, u.created_at,
              COUNT(DISTINCT c.id) AS assigned_classes
       FROM users u
       LEFT JOIN classes c ON c.teacher_id = u.id
       WHERE ${conditions.join(' AND ')}
       GROUP BY u.id, u.user_code, u.full_name, u.email, u.phone, u.is_active, u.created_at
       ORDER BY u.full_name`,
      params
    );
    res.json({ success: true, total: rows.length, data: rows });
  } catch (err) {
    console.error('Get teachers failed:', err);
    res.status(500).json({ success: false, message: 'Unable to load teacher accounts.' });
  }
};
