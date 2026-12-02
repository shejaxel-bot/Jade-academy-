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


// PUT /api/teachers/:id — update contact details or account status (password is never changed here)
exports.updateTeacher = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'Invalid teacher ID.' });
    }
    const { full_name, email, phone, is_active: isActive } = req.body || {};
    if (typeof full_name !== 'string' || !full_name.trim() || full_name.trim().length > 100) {
      return res.status(400).json({ success: false, message: 'Teacher name is required and must be 100 characters or fewer.' });
    }
    if (email !== undefined && email !== null && email !== '' &&
        (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
    }
    if (phone !== undefined && phone !== null && (typeof phone !== 'string' || phone.length > 20)) {
      return res.status(400).json({ success: false, message: 'Phone must be 20 characters or fewer.' });
    }
    if (typeof isActive !== 'boolean' && isActive !== 0 && isActive !== 1) {
      return res.status(400).json({ success: false, message: 'Account status must be active or inactive.' });
    }

    const [existing] = await db.execute(
      "SELECT id FROM users WHERE id = ? AND role = 'teacher' LIMIT 1", [id]
    );
    if (!existing.length) return res.status(404).json({ success: false, message: 'Teacher account not found.' });

    await db.execute(
      'UPDATE users SET full_name = ?, email = ?, phone = ?, is_active = ? WHERE id = ?',
      [full_name.trim(), email || null, phone || null, isActive ? 1 : 0, id]
    );
    return res.json({ success: true, message: 'Teacher account updated successfully.' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ success: false, message: 'That email address is already used by another account.' });
    }
    console.error('Update teacher failed:', err);
    return res.status(500).json({ success: false, message: 'Unable to update teacher account.' });
  }
};
