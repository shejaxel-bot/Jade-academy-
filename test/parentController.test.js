const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const dbPath = path.resolve(__dirname, '../db.js');
const controllerPath = path.resolve(__dirname, '../parentController.js');

test('parent student list is restricted to the authenticated parent ID', async () => {
  let query;
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
      execute: async (sql, params) => {
        query = { sql, params };
        return [[{ id: 12, full_name: 'Student Example', reg_number: 'STU-12' }]];
      },
    },
  };
  delete require.cache[controllerPath];
  const controller = require('../parentController');

  const req = { user: { id: 44, role: 'parent' } };
  const res = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  await controller.getMyStudents(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.total, 1);
  assert.match(query.sql, /WHERE s\.parent_id = \?/);
  assert.deepEqual(query.params, [44]);
});
