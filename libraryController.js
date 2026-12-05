// Digital Library resource management. Files are served only through authenticated downloads.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const db = require('./db');

const CATEGORIES = new Set(['books','past-papers','video-lessons','journals','lesson-resources','online-databases']);
const UPLOAD_DIR = process.env.LIBRARY_UPLOAD_DIR || path.join(__dirname, 'uploads', 'library');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const allowedTypes = new Map([
  ['.pdf', ['application/pdf']], ['.doc', ['application/msword','application/octet-stream']],
  ['.docx', ['application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/octet-stream']],
  ['.ppt', ['application/vnd.ms-powerpoint','application/octet-stream']],
  ['.pptx', ['application/vnd.openxmlformats-officedocument.presentationml.presentation','application/octet-stream']],
  ['.xls', ['application/vnd.ms-excel','application/octet-stream']],
  ['.xlsx', ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/octet-stream']],
  ['.txt', ['text/plain']], ['.jpg', ['image/jpeg']], ['.jpeg', ['image/jpeg']],
  ['.png', ['image/png']], ['.webp', ['image/webp']], ['.mp4', ['video/mp4']], ['.webm', ['video/webm']]
]);
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase())
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const types = allowedTypes.get(path.extname(file.originalname).toLowerCase());
    if (!types || !types.includes(file.mimetype)) return cb(new Error('Unsupported file type. Upload PDF, Office documents, images, TXT, MP4 or WEBM only.'));
    cb(null, true);
  }
}).single('file');

exports.uploadResource = (req, res) => upload(req, res, async (uploadError) => {
  if (uploadError) return res.status(uploadError.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ success: false, message: uploadError.message });
  if (!req.file) return res.status(400).json({ success: false, message: 'Choose a file to upload.' });
  const { title, description, category } = req.body || {};
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 180 || !CATEGORIES.has(category) ||
      (description !== undefined && (typeof description !== 'string' || description.length > 1000))) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ success: false, message: 'Provide a title, valid collection and description (maximum 1,000 characters).' });
  }
  try {
    const [result] = await db.execute(
      `INSERT INTO library_resources (title, description, category, original_filename, stored_filename, mime_type, file_size, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [title.trim(), (description || '').trim(), category, path.basename(req.file.originalname), req.file.filename, req.file.mimetype, req.file.size, req.user.id]
    );
    return res.status(201).json({ success: true, message: 'Resource uploaded and published.', resource: { id: result.insertId, title: title.trim(), category } });
  } catch (err) {
    fs.unlink(req.file.path, () => {});
    console.error('Library upload database error:', err);
    return res.status(500).json({ success: false, message: 'Could not save resource details.' });
  }
});


exports.requireLibraryAccess = async (req, res, next) => {
  if (req.user?.role === 'admin') return next();
  if (req.user?.role !== 'student') {
    return res.status(403).json({ success: false, message: 'Library access is limited to active students and administrators.' });
  }
  try {
    const [rows] = await db.execute(
      "SELECT id FROM students WHERE user_id = ? AND status = 'active' LIMIT 1",
      [req.user.id]
    );
    if (!rows.length) {
      return res.status(403).json({ success: false, message: 'An active student profile is required to access the Library.' });
    }
    return next();
  } catch (err) {
    console.error('Library student access check failed:', err);
    return res.status(500).json({ success: false, message: 'Could not verify Library access.' });
  }
};

exports.listResources = async (req, res) => {
  const { category } = req.query || {};
  if (category && !CATEGORIES.has(category)) return res.status(400).json({ success: false, message: 'Unknown Library collection.' });
  try {
    const sql = `SELECT id, title, description, category, original_filename, mime_type, file_size, created_at
      FROM library_resources ${category ? 'WHERE category = ?' : ''} ORDER BY created_at DESC`;
    const [rows] = await db.execute(sql, category ? [category] : []);
    return res.json({ success: true, resources: rows.map(row => ({ ...row, file_url: `/api/library/resources/${row.id}/download` })) });
  } catch (err) {
    console.error('Library listing error:', err);
    return res.status(500).json({ success: false, message: 'Could not load Library resources.' });
  }
};

exports.downloadResource = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ success: false, message: 'Invalid resource ID.' });
  try {
    const [rows] = await db.execute('SELECT original_filename, stored_filename, mime_type FROM library_resources WHERE id = ? LIMIT 1', [id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'Resource not found.' });
    const file = rows[0];
    const diskPath = path.join(UPLOAD_DIR, path.basename(file.stored_filename));
    if (!fs.existsSync(diskPath)) return res.status(404).json({ success: false, message: 'The resource file is not available on this server.' });
    res.setHeader('Content-Type', file.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(diskPath, path.basename(file.original_filename));
  } catch (err) {
    console.error('Library download error:', err);
    return res.status(500).json({ success: false, message: 'Could not download resource.' });
  }
};
