const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const dbPath = path.resolve(__dirname, '../db.js');
const accessPath = path.resolve(__dirname, '../studentAccess.js');
const classControllerPath = path.resolve(__dirname, '../classController.js');

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('subject teacher receives only their assigned subject IDs for a class', async () => {
  const calls = [];
  require.cache[dbPath] = {
    id: dbPath, filename: dbPath, loaded: true,
    exports: { execute: async (sql, params) => {
      calls.push({sql,params});
      if (calls.length === 1) return [[{id:3,teacher_id:8}]];
      return [[{subject_id:12},{subject_id:14}]];
    }},
  };
  delete require.cache[accessPath];
  const access = require('../studentAccess');
  const req = {params:{classId:'3'},user:{id:8,role:'teacher'}};
  const res = response();
  let nextCalled = false;

  await access.requireClassAccess('classId')(req,res,()=>{nextCalled=true;});

  assert.equal(nextCalled,true);
  assert.equal(req.classId,3);
  assert.deepEqual(req.teacherSubjectIds,[12,14]);
  assert.match(calls[0].sql,/class_subjects/);
  assert.deepEqual(calls[1].params,[3,8]);
});

test('teacher cannot access a class without a homeroom or subject assignment', async () => {
  require.cache[dbPath] = {
    id: dbPath, filename: dbPath, loaded: true,
    exports: { execute: async () => [[]] },
  };
  delete require.cache[accessPath];
  const access = require('../studentAccess');
  const req = {params:{classId:'3'},user:{id:99,role:'teacher'}};
  const res = response();
  let nextCalled = false;

  await access.requireClassAccess('classId')(req,res,()=>{nextCalled=true;});

  assert.equal(nextCalled,false);
  assert.equal(res.statusCode,404);
});

test('teacher class list query includes homeroom and subject assignments', async () => {
  let captured;
  require.cache[dbPath] = {
    id: dbPath, filename: dbPath, loaded: true,
    exports: { execute: async (sql,params) => {
      captured={sql,params};
      return [[{id:3,name:'Primary 3',section:'primary',teacher_id:8,academic_year:'2026-2027'}]];
    }},
  };
  delete require.cache[classControllerPath];
  const controller = require('../classController');
  const req = {query:{},user:{id:8,role:'teacher'}};
  const res = response();

  await controller.getClasses(req,res);

  assert.equal(res.statusCode,200);
  assert.match(captured.sql,/c\.teacher_id = \?/);
  assert.match(captured.sql,/class_subjects cs/);
  assert.deepEqual(captured.params,[8,8]);
});
