// Parent-only access to the students linked to the authenticated parent account.
const db = require('./db');

exports.getMyStudents = async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT s.id, s.reg_number, s.status, s.date_of_birth,
              u.full_name, c.name AS class_name, c.section, c.academic_year
       FROM students s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN classes c ON c.id = s.class_id
       WHERE s.parent_id = ?
       ORDER BY u.full_name`,
      [req.user.id]
    );

    return res.json({ success: true, total: rows.length, data: rows });
  } catch (err) {
    console.error('Get parent students failed:', err);
    return res.status(500).json({ success: false, message: 'Unable to load linked student profiles.' });
  }
};
