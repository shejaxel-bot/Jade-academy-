const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const dbPath = path.resolve(__dirname, '../db.js');
const controllerPath = path.resolve(__dirname, '../admissionsController.js');

function loadController(dbMock) {
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: dbMock };
  delete require.cache[controllerPath];
  return require('../admissionsController');
}
function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}
const validApplication = {
  student_first_name: 'Amina',
  student_middle_name: '',
  student_last_name: 'Example',
  date_of_birth: '2015-04-12',
  gender: 'female',
  requested_section: 'primary',
  requested_class: 'Primary 4',
  student_address: 'Kigali',
  parent_full_name: 'Parent Example',
  parent_email: 'parent@example.com',
  parent_phone: '+250 788 000 000',
  parent_occupation: 'Teacher',
  parent_relationship: 'Mother',
};

test('public admission submission stores a validated application and returns its reference', async () => {
  let query;
  const controller = loadController({
    execute: async (sql, params) => { query = { sql, params }; return [{ insertId: 42 }, []]; },
  });
  const res = response();
  await controller.submitApplication({ body: validApplication }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.match(res.body.application_number, /^APP-\d{4}-[A-F0-9]{8}$/);
  assert.match(query.sql, /INSERT INTO admission_applications/);
  assert.equal(query.params[0], res.body.application_number);
  assert.equal(query.params[9], 'Parent Example');
});

test('public admission submission rejects an invalid parent email without touching the database', async () => {
  let queried = false;
  const controller = loadController({ execute: async () => { queried = true; throw new Error('Database should not be called'); } });
  const res = response();
  await controller.submitApplication({ body: { ...validApplication, parent_email: 'not-an-email' } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(queried, false);
});

test('public admission submission rejects future dates of birth', async () => {
  const controller = loadController({ execute: async () => { throw new Error('Database should not be called'); } });
  const res = response();
  await controller.submitApplication({ body: { ...validApplication, date_of_birth: '2999-01-01' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /date of birth/i);
});

test('admin review rejects unsupported state transitions', async () => {
  const controller = loadController({});
  const res = response();
  await controller.reviewApplication({ params: { id: '7' }, body: { status: 'accepted' }, user: { id: 1 } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /under_review or rejected/i);
});

test('setup link recovery rejects a missing user code before database access', async () => {
  let queried = false;
  const controller = loadController({ getConnection: async () => { queried = true; throw new Error('Database should not be called'); } });
  const res = response();
  await controller.reissueAccountSetup({ body: {} }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(queried, false);
});
