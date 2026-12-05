const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const portalPages = [
  'pages/about.html',
  'pages/documents.html',
  'pages/contact.html',
  'pages/welcome.html',
  'pages/nursery.html',
  'pages/calendar.html',
  'pages/primary.html',
  'pages/events.html',
  'pages/secondary.html',
  'pages/cambridge.html',
  'pages/values.html',
];
const roles = ['student', 'parent', 'teacher', 'admin'];

for (const relativePath of portalPages) {
  test(`${relativePath} uses the shared portal login`, () => {
    const html = fs.readFileSync(path.join(root, relativePath), 'utf8');

    assert.doesNotMatch(html, /id=["']loginModal["']/i, 'legacy login modal must not remain');
    assert.doesNotMatch(html, /function\s+openModal\s*\(/i, 'page-specific login handler must not remain');

    for (const role of roles) {
      assert.match(
        html,
        new RegExp(`href=["']\\.\\./index\\.html\\?portal=${role}["']`),
        `page must link to the shared ${role} login`
      );
    }
  });
}

test('homepage accepts all portal roles and has a dashboard destination for each', () => {
  const homepage = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(homepage, /const requestedPortal\s*=\s*new URLSearchParams/);

  for (const role of roles) {
    assert.match(homepage, new RegExp(`\\b${role}:\\s*['"]${role}-dashboard\\.html['"]`));
    assert.equal(
      fs.existsSync(path.join(root, `${role}-dashboard.html`)),
      true,
      `the ${role} dashboard file must exist`
    );
  }
});
