// routes/index.js
const express = require('express');
const rateLimit = require('express-rate-limit');
const router  = express.Router();

const { protect, authorize } = require('./auth');
const authCtrl = require('./authController');
const libraryCtrl = require('./libraryController');
const parentCtrl = require('./parentController');
const userCtrl = require('./userController');
const studentCtrl = require('./studentController');
const admissionsCtrl = require('./admissionsController');
const gradeCtrl = require('./gradeController');
const adminGradeCtrl = require('./adminGradeController');
const feeCtrl = require('./feeController');
const attendanceCtrl = require('./attendanceController');
const classCtrl = require('./classController');
const teacherCtrl = require('./teacherController');
const { requireStudentAccess, resolveOwnStudentId, requireClassAccess, requireTeachingAssignment, requireBulkTeachingAssignment, requireAttendanceAssignment, requireGradeStudentAccess, requireHomeroomClassAccess } = require('./studentAccess');

// ══════════════════════════════════════════════════
//  AUTH ROUTES  /api/auth
router.get('/users', protect, authorize('admin'), userCtrl.getUsers);
router.patch('/users/:id/status', protect, authorize('admin'), userCtrl.updateUserStatus);

// ══════════════════════════════════════════════════
router.post('/auth/login',           authCtrl.login);
router.post('/auth/register',        protect, authorize('admin'), authCtrl.register);
router.get( '/auth/me',              protect, authCtrl.getMe);
router.put( '/auth/change-password', protect, authCtrl.changePassword);

// ADMISSIONS AND ACCOUNT ACTIVATION
const admissionsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many applications from this network. Please try again later.' },
});
const setupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many setup attempts. Please try again later.' },
});
router.post('/admissions/applications', admissionsLimiter, admissionsCtrl.submitApplication);
router.get('/admissions/applications', protect, authorize('admin'), admissionsCtrl.listApplications);
router.patch('/admissions/applications/:id/review', protect, authorize('admin'), admissionsCtrl.reviewApplication);
router.post('/admissions/applications/:id/approve', protect, authorize('admin'), admissionsCtrl.approveApplication);
router.post('/admissions/students', protect, authorize('admin'), admissionsCtrl.registerStudentDirectly);
router.post('/admissions/accounts/setup-link', protect, authorize('admin'), admissionsCtrl.reissueAccountSetup);
router.post('/auth/complete-setup', setupLimiter, admissionsCtrl.completeAccountSetup);

// DIGITAL LIBRARY: students browse/download; administrators publish files.
router.get('/library/resources', protect, authorize('student', 'admin'), libraryCtrl.requireLibraryAccess, libraryCtrl.listResources);
router.get('/library/resources/:id/download', protect, authorize('student', 'admin'), libraryCtrl.requireLibraryAccess, libraryCtrl.downloadResource);
router.post('/library/resources', protect, authorize('admin'), libraryCtrl.uploadResource);

// ══════════════════════════════════════════════════
//  CLASS ROUTES  /api/classes
// ══════════════════════════════════════════════════
router.get('/classes', protect, authorize('admin', 'teacher'), classCtrl.getClasses);
router.get('/classes/teachers', protect, authorize('admin'), classCtrl.getTeachers);
router.post('/classes', protect, authorize('admin'), classCtrl.createClass);
router.put('/classes/:id', protect, authorize('admin'), classCtrl.updateClass);

// ══════════════════════════════════════════════════
//  TEACHER ROUTES  /api/teachers
// ══════════════════════════════════════════════════
router.get('/teachers', protect, authorize('admin'), teacherCtrl.getTeachers);
router.put('/teachers/:id', protect, authorize('admin'), teacherCtrl.updateTeacher);

// ══════════════════════════════════════════════════
//  STUDENT ROUTES  /api/students
// ══════════════════════════════════════════════════

// Parent: list only student profiles linked to the authenticated parent account.
router.get('/parents/me/students', protect, authorize('parent'), parentCtrl.getMyStudents);

// My own profile (student logs in and views their info)
router.get('/students/me',
  protect, authorize('student'),
  studentCtrl.getMyProfile
);

// Student's own attendance
router.get('/students/me/attendance',
  protect, authorize('student'),
  resolveOwnStudentId,
  studentCtrl.getAttendance
);

// Admin & teacher: list all students
router.get('/students',
  protect, authorize('admin', 'teacher'),
  studentCtrl.getAllStudents
);

// Admin & teacher: get a specific student
router.get('/students/:id',
  protect, authorize('admin', 'teacher', 'parent'),
  requireStudentAccess('id'),
  studentCtrl.getStudent
);

// Admin & teacher: update student info
router.put('/students/:id',
  protect, authorize('admin', 'teacher'),
  requireStudentAccess('id'),
  studentCtrl.updateStudent
);

// Get attendance for a specific student
router.get('/students/:id/attendance',
  protect, authorize('admin', 'teacher', 'parent'),
  requireStudentAccess('id'),
  studentCtrl.getAttendance
);

// ══════════════════════════════════════════════════
//  GRADES ROUTES  /api/grades
router.get('/grades/classes/:classId/subjects', protect, authorize('admin', 'teacher'), requireClassAccess('classId'), adminGradeCtrl.getClassSubjects);
router.get('/grades/classes/:classId/students', protect, authorize('admin', 'teacher'), requireClassAccess('classId'), adminGradeCtrl.getClassStudents);

// ══════════════════════════════════════════════════

// Teacher records one grade
router.post('/grades',
  protect, authorize('teacher', 'admin'),
  requireTeachingAssignment,
  gradeCtrl.recordGrade
);

// Teacher records grades for entire class
router.post('/grades/bulk',
  protect, authorize('teacher', 'admin'),
  requireBulkTeachingAssignment,
  gradeCtrl.recordBulkGrades
);

// Student views their own grades
router.get('/grades/me',
  protect, authorize('student'),
  resolveOwnStudentId,
  gradeCtrl.getStudentGrades
);

// Parent / teacher / admin views a student's grades
router.get('/grades/student/:studentId',
  protect, authorize('admin', 'teacher', 'parent'),
  requireGradeStudentAccess,
  gradeCtrl.getStudentGrades
);

// Teacher / admin views all grades for a class
router.get('/grades/class/:classId',
  protect, authorize('admin', 'teacher'),
  requireClassAccess('classId'),
  gradeCtrl.getClassGrades
);

// Report card
router.get('/grades/report-card/:studentId',
  protect, authorize('admin', 'teacher', 'parent', 'student'),
  requireStudentAccess('studentId'),
  gradeCtrl.getReportCard
);

// ══════════════════════════════════════════════════
//  FEE ROUTES  /api/fees
// ══════════════════════════════════════════════════

// Fee types
router.get( '/fees/types',  protect, feeCtrl.getFeeTypes);
router.post('/fees/types',  protect, authorize('admin'), feeCtrl.createFeeType);

// Fee summary dashboard (admin only)
router.get('/fees/summary', protect, authorize('admin'), feeCtrl.getFeeSummary);

// Student fee statement (own)
router.get('/fees/me',
  protect, authorize('student'),
  resolveOwnStudentId,
  feeCtrl.getStudentFeeStatement
);

// Admin/parent views a student's fee statement
router.get('/fees/student/:studentId',
  protect, authorize('admin', 'parent'),
  requireStudentAccess('studentId'),
  feeCtrl.getStudentFeeStatement
);

// Record a payment
router.post('/fees/payments',
  protect, authorize('admin'),
  feeCtrl.recordPayment
);

// Reverse a payment
router.delete('/fees/payments/:id',
  protect, authorize('admin'),
  feeCtrl.reversePayment
);

// ══════════════════════════════════════════════════
//  ATTENDANCE ROUTES  /api/attendance
// ══════════════════════════════════════════════════

// Mark single student attendance
router.post('/attendance',
  protect, authorize('teacher', 'admin'),
  requireAttendanceAssignment,
  attendanceCtrl.markAttendance
);

// Mark entire class attendance at once
router.post('/attendance/bulk',
  protect, authorize('teacher', 'admin'),
  requireAttendanceAssignment,
  attendanceCtrl.markBulkAttendance
);

// View class attendance for a date
router.get('/attendance/class/:classId',
  protect, authorize('teacher', 'admin'),
  requireHomeroomClassAccess,
  attendanceCtrl.getClassAttendance
);

// View a student's attendance summary
router.get('/attendance/student/:studentId/summary',
  protect, authorize('admin', 'teacher', 'parent'),
  requireStudentAccess('studentId'),
  attendanceCtrl.getStudentAttendanceSummary
);

module.exports = router;
