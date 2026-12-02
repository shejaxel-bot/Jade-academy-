// controllers/userController.js
const db = require('./db');

// GET /api/users — administrator account directory (never returns password hashes)
exports.getUsers = async (req, res) => {
  try {
    const { search, role, status } = req.query || {};
    const roles = ['student', 'parent', 'teacher', 'admin'];
    const conditions = [];
    const params = [];

    if (role) {
      if (!roles.includes(role)) return res.status(400).json({ success: false, message: 'Invalid account role.' });
      conditions.push('u.role = ?');
      params.push(role);
    }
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

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';
    const [rows] = await db.execute(
      `SELECT u.id, u.user_code, u.full_name, u.email, u.phone, u.role, u.is_active, u.created_at
       FROM users u ${where}
       ORDER BY u.created_at DESC, u.id DESC
       LIMIT 500`,
      params
    );
    res.json({ success: true, total: rows.length, data: rows });
  } catch (err) {
    console.error('Get user accounts failed:', err);
    res.status(500).json({ success: false, message: 'Unable to load user accounts.' });
  }
};

// PATCH /api/users/:id/status — change account availability without altering credentials or role
exports.updateUserStatus = async (req, res) => {
  let conn;
  try {
    const id = Number(req.params.id);
    const { is_active: isActive } = req.body || {};
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'Invalid user ID.' });
    }
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ success: false, message: 'is_active must be true or false.' });
    }
    if (id === Number(req.user.id) && !isActive) {
      return res.status(400).json({ success: false, message: 'You cannot deactivate your own administrator account.' });
    }

    conn = await db.getConnection();
    await conn.beginTransaction();
    const [users] = await conn.execute('SELECT id, role, is_active FROM users WHERE id = ? FOR UPDATE', [id]);
    if (!users.length) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'User account not found.' });
    }
    const target = users[0];

    if (target.role === 'admin' && target.is_active && !isActive) {
      const [admins] = await conn.execute(
        "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND is_active = 1"
      );
      if (Number(admins[0].total) <= 1) {
        await conn.rollback();
        return res.status(409).json({ success: false, message: 'The last active administrator account cannot be deactivated.' });
      }
    }

    await conn.execute('UPDATE users SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, id]);
    await conn.commit();
    res.json({ success: true, message: `Account ${isActive ? 'activated' : 'deactivated'} successfully.` });
  } catch (err) {
    if (conn) {
      try { await conn.rollback(); } catch (rollbackError) { console.error('User status rollback failed:', rollbackError); }
    }
    console.error('Update user status failed:', err);
    res.status(500).json({ success: false, message: 'Unable to update account status.' });
  } finally {
    if (conn) conn.release();
  }
};
