"""Generates postman/SRTD.postman_collection.json (run: python scripts/build-postman.py)."""
import json, os, uuid

def req(name, method, path, token=None, body=None, tests='', prerequest='', headers=None, desc=''):
    hdrs = [{"key": "Content-Type", "value": "application/json"}] if body is not None else []
    if token:
        hdrs.append({"key": "Authorization", "value": f"Bearer {{{{{token}}}}}"})
    for k, v in (headers or {}).items():
        hdrs.append({"key": k, "value": v})
    raw_url = "{{baseUrl}}" + path
    path_part, _, query = path.partition('?')
    url = {"raw": raw_url, "host": ["{{baseUrl}}"], "path": [p for p in path_part.strip('/').split('/') if p]}
    if query:
        url["query"] = [{"key": kv.split('=')[0], "value": kv.split('=')[1] if '=' in kv else ''} for kv in query.split('&')]
    item = {"name": name, "request": {"method": method, "header": hdrs, "url": url, "description": desc}, "event": []}
    if body is not None:
        item["request"]["body"] = {"mode": "raw", "raw": json.dumps(body, indent=2), "options": {"raw": {"language": "json"}}}
    if prerequest:
        item["event"].append({"listen": "prerequest", "script": {"type": "text/javascript", "exec": prerequest.strip().split('\n')}})
    if tests:
        item["event"].append({"listen": "test", "script": {"type": "text/javascript", "exec": tests.strip().split('\n')}})
    return item

def folder(name, items, desc=''):
    return {"name": name, "description": desc, "item": items}

ERR_SHAPE = """
pm.test('Error body has the standard shape', () => {
  const b = pm.response.json();
  pm.expect(b).to.include.keys('statusCode', 'error', 'message', 'path', 'timestamp');
});"""

health = folder("0. Setup", [
    req("API health check", "GET", "/health", tests="""
pm.test('API is up (200)', () => pm.response.to.have.status(200));
pm.test('Database is up', () => pm.expect(pm.response.json().database).to.eql('up'));"""),
])

auth = folder("1. Auth", [
    req("T01 Register reporter with valid data", "POST", "/auth/register",
        body={"fullName": "Postman Reporter", "email": "postman+{{$timestamp}}@srtd.test", "password": "Postman123"},
        tests="""
pm.test('T01: 201 Created', () => pm.response.to.have.status(201));
const b = pm.response.json();
pm.test('Returns a token and a REPORTER user', () => {
  pm.expect(b.accessToken).to.be.a('string');
  pm.expect(b.user.role).to.eql('REPORTER');
});
pm.test('Password hash is never returned', () => pm.expect(JSON.stringify(b)).to.not.include('passwordHash'));"""),
    req("T02 Register with invalid email and short password", "POST", "/auth/register",
        body={"fullName": "X", "email": "not-an-email", "password": "short"},
        tests="""
pm.test('T02: 400 Bad Request', () => pm.response.to.have.status(400));
const msg = pm.response.json().message;
pm.test('Field messages are returned as an array', () => {
  pm.expect(msg).to.be.an('array');
  pm.expect(msg.join(' ')).to.include('email');
  pm.expect(msg.join(' ')).to.include('password');
});""" + ERR_SHAPE),
    req("T03 Login as reporter", "POST", "/auth/login",
        body={"email": "{{reporterEmail}}", "password": "{{demoPassword}}"},
        tests="""
pm.test('T03: 200 OK', () => pm.response.to.have.status(200));
const b = pm.response.json();
pm.test('Token stored in reporterToken', () => {
  pm.expect(b.accessToken).to.be.a('string');
  pm.environment.set('reporterToken', b.accessToken);
  pm.environment.set('reporterId', b.user.id);
});
pm.test('Role is REPORTER', () => pm.expect(b.user.role).to.eql('REPORTER'));"""),
    req("T03b Login as officer (setup)", "POST", "/auth/login",
        body={"email": "{{officerEmail}}", "password": "{{demoPassword}}"},
        tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
const b = pm.response.json();
pm.test('Token stored in officerToken; role is OFFICER', () => {
  pm.expect(b.user.role).to.eql('OFFICER');
  pm.environment.set('officerToken', b.accessToken);
  pm.environment.set('officerId', b.user.id);
});"""),
    req("T03c Login as the second officer of the general department (setup)", "POST", "/auth/login",
        body={"email": "{{generalOfficerEmail}}", "password": "{{demoPassword}}"},
        tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
const { accessToken, user } = pm.response.json();
pm.environment.set('generalOfficerToken', accessToken);
pm.environment.set('generalOfficerId', user.id);
pm.environment.set('generalOfficerName', user.fullName);
pm.environment.set('generalDepartmentId', user.departments[0].id);
pm.test('Works in one department', () => pm.expect(user.departments.length).to.eql(1));"""),
    req("T03d Login as department head (setup)", "POST", "/auth/login",
        body={"email": "{{headEmail}}", "password": "{{demoPassword}}"},
        tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
pm.environment.set('headToken', pm.response.json().accessToken);"""),
    req("T04 Login with wrong password", "POST", "/auth/login",
        body={"email": "{{reporterEmail}}", "password": "WrongPass999"},
        tests="""
pm.test('T04: 401 Unauthorized', () => pm.response.to.have.status(401));
pm.test('Generic message (no user enumeration)', () => pm.expect(pm.response.json().message).to.eql('Invalid email or password'));""" + ERR_SHAPE),
])

# An officer opens only the reports assigned to them, and the system chooses the officer. So the head looks
# up who it was, and the next requests use the token of that officer (workerToken).
def who_was_assigned(name, report):
    return req(name, "GET", "/reports/{{" + report + "}}", token="headToken", tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
const { assignedOfficer } = pm.response.json();
pm.test('Assigned to one of the two demo officers', () =>
  pm.expect([pm.environment.get('officerId'), pm.environment.get('generalOfficerId')]).to.include(assignedOfficer.id));
const isFirst = assignedOfficer.id === pm.environment.get('officerId');
const [mine, others] = isFirst ? ['officerToken', 'generalOfficerToken'] : ['generalOfficerToken', 'officerToken'];
pm.environment.set('workerToken', pm.environment.get(mine));
pm.environment.set('workerId', assignedOfficer.id);
pm.environment.set('colleagueToken', pm.environment.get(others));""")

reports = folder("2. Reports", [
    req("Get scam types (setup)", "GET", "/scam-types", token="reporterToken", tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
const types = pm.response.json();
const vc = types.find(t => t.name === 'Voice-clone call') || types[0];
pm.environment.set('scamTypeId', vc.id);
pm.test('Reporter sees active types only, without report counts', () => pm.expect(types[0]).to.not.have.property('reportCount'));"""),
    req("T05a Create report reusing a seeded phone number", "POST", "/reports", token="reporterToken",
        body={"title": "Postman: voice clone call asking for money", "scamTypeId": "{{scamTypeId}}",
              "description": "A caller using my brother's voice asked me to send money urgently to a bank account.",
              "incidentDate": "{{today}}", "contactMethod": "CALL", "amountLost": 5000,
              "indicators": [{"type": "PHONE", "value": "0333 555 0404"}]},
        prerequest="pm.environment.set('today', new Date().toISOString().slice(0, 10));",
        tests="""
pm.test('T05 create: 201 Created', () => pm.response.to.have.status(201));
const b = pm.response.json();
pm.environment.set('t5ReportId', b.id);
pm.test('Reference number generated (SRD-YYYY-NNNNNN)', () => pm.expect(b.referenceNo).to.match(/^SRD-\\d{4}-\\d{6}$/));
pm.test('Phone was normalised and masked', () => pm.expect(b.indicators[0].maskedValue).to.match(/^03/));
pm.test('Reporter response hides officer-only match fields', () => {
  pm.expect(b).to.not.have.property('flagged');
  pm.expect(b).to.not.have.property('officerNotes');
});"""),
    who_was_assigned("T05b1 Which officer got it? (setup)", "t5ReportId"),
    req("T05b Officer sees the report flagged (matchScore >= 50)", "GET", "/reports/{{t5ReportId}}", token="workerToken", tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
const b = pm.response.json();
pm.test('T05: flagged true, matchScore 50 or more', () => {
  pm.expect(b.flagged).to.eql(true);
  pm.expect(b.matchScore).to.be.at.least(50);
});"""),
    req("T05c Reporter reads own report", "GET", "/reports/{{t5ReportId}}", token="reporterToken", tests="""
pm.test('T05 read: 200 OK', () => pm.response.to.have.status(200));
pm.test('Status is SUBMITTED and editable', () => {
  const b = pm.response.json();
  pm.expect(b.status).to.eql('SUBMITTED');
  pm.expect(b.canEdit).to.eql(true);
});"""),
    req("T05d Reporter edits the title", "PATCH", "/reports/{{t5ReportId}}", token="reporterToken",
        body={"title": "Postman: voice clone call (edited)"}, tests="""
pm.test('T05 edit: 200 OK', () => pm.response.to.have.status(200));
pm.test('Title updated', () => pm.expect(pm.response.json().title).to.eql('Postman: voice clone call (edited)'));"""),
    req("T05e Reporter tries to set status (mass assignment) -> 400", "PATCH", "/reports/{{t5ReportId}}", token="reporterToken",
        body={"status": "CLOSED"}, tests="""
pm.test('Unknown/forbidden field rejected with 400', () => pm.response.to.have.status(400));
pm.test('Message names the property', () => pm.expect(pm.response.json().message.join(' ')).to.include('status should not exist'));"""),
    req("T05f Reporter withdraws the report", "DELETE", "/reports/{{t5ReportId}}", token="reporterToken", tests="""
pm.test('T05 withdraw: 204 No Content', () => pm.response.to.have.status(204));"""),
    req("T06 Create report with future date and negative amount", "POST", "/reports", token="reporterToken",
        body={"title": "Invalid report", "scamTypeId": "{{scamTypeId}}", "description": "This report has invalid fields on purpose.",
              "incidentDate": "2999-01-01", "contactMethod": "CALL", "amountLost": -10},
        tests="""
pm.test('T06: 400 Bad Request', () => pm.response.to.have.status(400));
const msg = pm.response.json().message.join(' ');
pm.test('Explains both problems', () => {
  pm.expect(msg).to.include('incidentDate');
  pm.expect(msg).to.include('amountLost');
});""" + ERR_SHAPE),
])

security = folder("3. Security", [
    req("T07 GET /reports with no token", "GET", "/reports", tests="""
pm.test('T07: 401 Unauthorized', () => pm.response.to.have.status(401));""" + ERR_SHAPE),
    req("T08a GET /reports with a tampered token", "GET", "/reports",
        headers={"Authorization": "Bearer {{tamperedToken}}"},
        prerequest="""
const decode = require('atob'); // atob, btoa and CryptoJS are already global names in Postman, so use other ones
const encode = require('btoa');
const t = pm.environment.get('reporterToken') || 'a.b.c';
const parts = t.split('.');
const payload = JSON.parse(decode(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
payload.role = 'OFFICER'; // try to promote ourselves without re-signing
const forged = encode(JSON.stringify(payload)).replace(/=+$/, '').replace(/\\+/g, '-').replace(/\\//g, '_');
pm.variables.set('tamperedToken', [parts[0], forged, parts[2]].join('.'));""",
        tests="""
pm.test('T08: 401 for a tampered token', () => pm.response.to.have.status(401));
pm.test('Message says the token is invalid', () => pm.expect(pm.response.json().message).to.match(/invalid/i));"""),
    req("T08b GET /reports with an expired token", "GET", "/reports",
        headers={"Authorization": "Bearer {{expiredToken}}"},
        prerequest="""
// Builds an HS256 JWT that expired an hour ago, signed with ciJwtSecret (the throwaway CI secret).
const crypto = require('crypto-js');
const b64url = (wa) => crypto.enc.Base64.stringify(wa).replace(/=+$/, '').replace(/\\+/g, '-').replace(/\\//g, '_');
const enc = (obj) => b64url(crypto.enc.Utf8.parse(JSON.stringify(obj)));
const now = Math.floor(Date.now() / 1000);
const header = enc({ alg: 'HS256', typ: 'JWT' });
const body = enc({ sub: pm.environment.get('reporterId'), role: 'REPORTER', tv: 0, iat: now - 7200, exp: now - 3600 });
const sig = b64url(crypto.HmacSHA256(header + '.' + body, pm.environment.get('ciJwtSecret') || 'unknown'));
pm.variables.set('expiredToken', header + '.' + body + '.' + sig);""",
        tests="""
pm.test('T08: 401 for an expired token', () => pm.response.to.have.status(401));
pm.test('Message mentions expiry (or an invalid signature if ciJwtSecret differs)', () => pm.expect(pm.response.json().message).to.match(/expired|invalid/i));"""),
    req("Find another reporter's report (setup)", "GET", "/reports?limit=50&sort=referenceNo", token="officerToken", tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
const me = pm.environment.get('reporterId');
const other = pm.response.json().data.find(r => r.reporter && r.reporter.id !== me);
pm.test('Found a report owned by someone else', () => pm.expect(other).to.be.an('object'));
pm.environment.set('otherReportId', other.id);"""),
    req("T09 Reporter requests another reporter's report", "GET", "/reports/{{otherReportId}}", token="reporterToken", tests="""
pm.test('T09: 403 Forbidden', () => pm.response.to.have.status(403));""" + ERR_SHAPE),
    req("T10 Reporter requests GET /audit-logs", "GET", "/audit-logs", token="reporterToken", tests="""
pm.test('T10: 403 Forbidden', () => pm.response.to.have.status(403));""" + ERR_SHAPE),
    req("T11a Officer reads audit count (before)", "GET", "/audit-logs?limit=1", token="officerToken", tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
pm.environment.set('auditCountBefore', pm.response.json().meta.total);"""),
    req("T11b Officer reads case count (before)", "GET", "/cases?limit=1", token="officerToken", tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
pm.environment.set('caseCountBefore', pm.response.json().meta.total);"""),
    req("T11c Reporter POSTs /cases", "POST", "/cases", token="reporterToken",
        body={"title": "A reporter should not create this case", "severity": "LOW"}, tests="""
pm.test('T11: 403 Forbidden', () => pm.response.to.have.status(403));""" + ERR_SHAPE),
    req("T11d Audit count unchanged (after)", "GET", "/audit-logs?limit=1", token="officerToken", tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
pm.test('T11: no audit entry was written for the rejected request', () =>
  pm.expect(pm.response.json().meta.total).to.eql(Number(pm.environment.get('auditCountBefore'))));"""),
    req("T11e Case count unchanged (after)", "GET", "/cases?limit=1", token="officerToken", tests="""
pm.test('T11: no case was created', () =>
  pm.expect(pm.response.json().meta.total).to.eql(Number(pm.environment.get('caseCountBefore'))));"""),
])

workflow = folder("4. Cases and workflow", [
    req("Reporter submits the workflow report (setup)", "POST", "/reports", token="reporterToken",
        body={"title": "Postman workflow: cloned voice asked for a transfer", "scamTypeId": "{{scamTypeId}}",
              "description": "A cloned voice of my uncle asked for a hospital payment to a bank account.",
              "incidentDate": "{{today}}", "contactMethod": "CALL", "amountLost": 20000,
              "indicators": [{"type": "PHONE", "value": "+92 333 5550404"}, {"type": "BANK_ACCOUNT", "value": "PK00 SYNT 0000 0000 0000 0404"}]},
        prerequest="pm.environment.set('today', new Date().toISOString().slice(0, 10));",
        tests="""
pm.test('201 Created', () => pm.response.to.have.status(201));
pm.environment.set('workflowReportId', pm.response.json().id);
pm.environment.set('workflowRef', pm.response.json().referenceNo);"""),
    who_was_assigned("Which officer got the workflow report? (setup)", "workflowReportId"),
    req("T12 Officer GET /reports/:id/matches", "GET", "/reports/{{workflowReportId}}/matches", token="workerToken", tests="""
pm.test('T12: 200 OK', () => pm.response.to.have.status(200));
const b = pm.response.json();
pm.test('Lists overlapping reports with shared indicators', () => {
  pm.expect(b.matches.length).to.be.at.least(1);
  pm.expect(b.matches[0].sharedIndicators.length).to.be.at.least(1);
  pm.expect(b.liveScore).to.be.at.least(50);
  pm.expect(b.level).to.eql('HIGH');
});"""),
    req("T12b Reporter cannot see matches", "GET", "/reports/{{workflowReportId}}/matches", token="reporterToken", tests="""
pm.test('403 Forbidden', () => pm.response.to.have.status(403));"""),
    req("T13a Officer creates a case", "POST", "/cases", token="workerToken",
        body={"title": "Postman CRUD case (will be deleted)", "severity": "MEDIUM", "summary": "Created by the Postman collection."}, tests="""
pm.test('T13 create: 201 Created', () => pm.response.to.have.status(201));
const b = pm.response.json();
pm.environment.set('crudCaseId', b.id);
pm.test('Case number generated and status OPEN', () => {
  pm.expect(b.caseNumber).to.match(/^CASE-\\d{4}-\\d{4}$/);
  pm.expect(b.status).to.eql('OPEN');
});"""),
    req("T13b Officer reads the case", "GET", "/cases/{{crudCaseId}}", token="workerToken", tests="""
pm.test('T13 read: 200 OK', () => pm.response.to.have.status(200));
pm.test('Allowed transitions are listed', () => pm.expect(pm.response.json().allowedTransitions).to.eql(['INVESTIGATING']));"""),
    req("T13c Officer updates status OPEN -> INVESTIGATING", "PATCH", "/cases/{{crudCaseId}}", token="workerToken",
        body={"status": "INVESTIGATING"}, tests="""
pm.test('T13 update: 200 OK', () => pm.response.to.have.status(200));
pm.test('Status changed', () => pm.expect(pm.response.json().status).to.eql('INVESTIGATING'));"""),
    req("T13d Invalid transition INVESTIGATING -> CLOSED", "PATCH", "/cases/{{crudCaseId}}", token="workerToken",
        body={"status": "CLOSED"}, tests="""
pm.test('409 Conflict for an invalid transition', () => pm.response.to.have.status(409));""" + ERR_SHAPE),
    req("T13e Officer deletes the empty case", "DELETE", "/cases/{{crudCaseId}}", token="workerToken", tests="""
pm.test('T13 delete: 204 No Content', () => pm.response.to.have.status(204));"""),
    req("T13f Deleted case is gone", "GET", "/cases/{{crudCaseId}}", token="workerToken", tests="""
pm.test('404 Not Found', () => pm.response.to.have.status(404));"""),
    req("T14a Officer opens the workflow case", "POST", "/cases", token="workerToken",
        body={"title": "Postman workflow: voice-clone ring", "severity": "HIGH"}, tests="""
pm.test('201 Created', () => pm.response.to.have.status(201));
pm.environment.set('workflowCaseId', pm.response.json().id);"""),
    req("T14b Officer links the report to the case", "POST", "/cases/{{workflowCaseId}}/reports", token="workerToken",
        body={"reportId": "{{workflowReportId}}"}, tests="""
pm.test('T14 link: 200 OK', () => pm.response.to.have.status(200));
const b = pm.response.json();
pm.test('Case now has the report and its loss', () => {
  pm.expect(b.stats.reportCount).to.eql(1);
  pm.expect(b.reports[0].status).to.eql('LINKED');
});"""),
    req("T14c Linking the same report again -> 409", "POST", "/cases/{{workflowCaseId}}/reports", token="workerToken",
        body={"reportId": "{{workflowReportId}}"}, tests="""
pm.test('409 Conflict: already linked', () => pm.response.to.have.status(409));"""),
    req("T14d Officer adds ACCOUNT_FREEZE_REQUESTED", "POST", "/cases/{{workflowCaseId}}/actions", token="workerToken",
        body={"type": "ACCOUNT_FREEZE_REQUESTED", "note": "Freeze requested for the receiving IBAN (simulation).", "visibleToReporter": True}, tests="""
pm.test('T14 action: 201 Created', () => pm.response.to.have.status(201));
pm.environment.set('actionId', pm.response.json().id);
pm.test('Action is PENDING and public', () => {
  pm.expect(pm.response.json().status).to.eql('PENDING');
  pm.expect(pm.response.json().visibleToReporter).to.eql(true);
});"""),
    req("T14e Case OPEN -> INVESTIGATING", "PATCH", "/cases/{{workflowCaseId}}", token="workerToken",
        body={"status": "INVESTIGATING"}, tests="pm.test('200 OK', () => pm.response.to.have.status(200));"),
    req("T14f Case INVESTIGATING -> ESCALATED", "PATCH", "/cases/{{workflowCaseId}}", token="workerToken",
        body={"status": "ESCALATED"}, tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
pm.test('Case is ESCALATED', () => pm.expect(pm.response.json().status).to.eql('ESCALATED'));"""),
    req("T14g Officer marks the action DONE", "PATCH", "/actions/{{actionId}}", token="workerToken",
        body={"status": "DONE"}, tests="""
pm.test('200 OK', () => pm.response.to.have.status(200));
pm.test('completedAt is set', () => pm.expect(pm.response.json().completedAt).to.be.a('string'));"""),
    req("T14h Reporter reads the updated timeline", "GET", "/reports/{{workflowReportId}}", token="reporterToken", tests="""
pm.test('T14 reporter read: 200 OK', () => pm.response.to.have.status(200));
const b = pm.response.json();
pm.test('Report is LINKED and its case is ESCALATED', () => {
  pm.expect(b.status).to.eql('LINKED');
  pm.expect(b.case.status).to.eql('ESCALATED');
});
pm.test('Public action is visible on the timeline', () =>
  pm.expect(b.timeline.some(e => e.kind === 'ACTION' && e.title === 'Account freeze requested')).to.eql(true));
pm.test('Officer-only fields stay hidden', () => {
  pm.expect(b).to.not.have.property('officerNotes');
  pm.expect(b).to.not.have.property('matchScore');
});"""),
    req("T14i Case with actions cannot be deleted", "DELETE", "/cases/{{workflowCaseId}}", token="workerToken", tests="""
pm.test('409 Conflict', () => pm.response.to.have.status(409));"""),
])

audit = folder("5. Audit", [
    req("T15 Officer GET /audit-logs", "GET", "/audit-logs?limit=50", token="workerToken", tests="""
pm.test('T15: 200 OK', () => pm.response.to.have.status(200));
const rows = pm.response.json().data;
pm.test('Contains the case CRUD entries from T13 (CREATE and DELETE)', () => {
  const crud = rows.filter(r => r.entityId === pm.environment.get('crudCaseId'));
  pm.expect(crud.map(r => r.action)).to.include.members(['CREATE', 'DELETE']);
});
pm.test('Contains the link from T14', () =>
  pm.expect(rows.some(r => r.entityId === pm.environment.get('workflowReportId') && /linked/.test(r.summary))).to.eql(true));
pm.test('Every entry has actor, action, record and timestamp', () => rows.forEach(r => {
  pm.expect(r).to.include.keys('actor', 'action', 'entityType', 'entityId', 'createdAt');
}));
pm.test('No password, hash, token or full account number in any entry', () =>
  [pm.environment.get('demoPassword'), 'Postman123', 'passwordHash', '$2a$', '$2b$', 'Bearer ', 'eyJ', '923335550404', 'PK00SYNT0000000000000404']
    .forEach(secret => pm.expect(pm.response.text()).to.not.include(secret)));"""),
])

# ---------------------------------------------------------------- Version 2: four roles and departments
# On a server without the demo admin, leave adminPassword empty: these requests are skipped then.
NEEDS_ADMIN = "if (!pm.environment.get('adminPassword')) pm.execution.skipRequest(); // a server without the demo admin: set adminEmail and adminPassword"

def status(name, code):
    return f"pm.test('{name}', () => pm.response.to.have.status({code}));"

roles = folder("6. Roles and departments (Version 2)", [
    req("T17 Registration with a role is rejected", "POST", "/auth/register",
        body={"fullName": "Postman Escalation", "email": "postman-role+{{$timestamp}}@srtd.test", "password": "Postman123", "role": "ADMIN"},
        tests=status("T17: 400 Bad Request", 400) + """
pm.test('Message names the property', () => pm.expect(pm.response.json().message.join(' ')).to.include('role should not exist'));""" + ERR_SHAPE),
    req("T18a Role and departments of the head", "GET", "/auth/me", token="headToken", tests=status("T18: 200 OK", 200) + """
const user = pm.response.json();
pm.test('Role is HEAD, with more than one department', () => {
  pm.expect(user.role).to.eql('HEAD');
  pm.expect(user.departments.length).to.be.above(1);
  pm.expect(user.departments[0]).to.include.keys('id', 'name', 'membershipRole');
});"""),
    req("T18b Login as officer of the online department (setup)", "POST", "/auth/login",
        body={"email": "{{onlineOfficerEmail}}", "password": "{{demoPassword}}"}, tests=status("200 OK", 200) + """
const { accessToken, user } = pm.response.json();
pm.environment.set('onlineOfficerToken', accessToken);
pm.environment.set('onlineOfficerId', user.id);
pm.environment.set('onlineDepartmentId', user.departments[0].id);
pm.test('Works in another department', () => {
  pm.expect(user.departments.length).to.eql(1);
  pm.expect(user.departments[0].id).to.not.eql(pm.environment.get('generalDepartmentId'));
});"""),
    req("T19a Officer lists reports of the own department only", "GET", "/reports?limit=50", token="generalOfficerToken",
        tests=status("T19: 200 OK", 200) + """
const rows = pm.response.json().data;
pm.test('No report of another department', () => {
  pm.expect(rows.length).to.be.above(0);
  rows.forEach(r => pm.expect(r.department.id).to.eql(pm.environment.get('generalDepartmentId')));
});"""),
    req("T19b Officer opens a report of another department", "GET", "/reports/{{workflowReportId}}", token="onlineOfficerToken",
        tests=status("T19: 403 Forbidden", 403) + ERR_SHAPE),
    req("T19c Officer opens a case of another department", "GET", "/cases/{{workflowCaseId}}", token="onlineOfficerToken",
        tests=status("T19: 403 Forbidden", 403)),
    req("T19d Officer asks for the members of another department", "GET", "/departments/{{generalDepartmentId}}", token="onlineOfficerToken",
        tests=status("T19: 403 Forbidden", 403)),
    req("T20a Officer cannot create accounts", "POST", "/users/officers", token="generalOfficerToken",
        body={"fullName": "Not Allowed", "email": "postman-no+{{$timestamp}}@srtd.test", "password": "Officer123", "departmentIds": ["{{generalDepartmentId}}"]},
        tests=status("T20: 403 Forbidden", 403)),
    req("T20b Head creates an officer", "POST", "/users/officers", token="headToken",
        body={"fullName": "Postman Officer", "email": "postman-officer+{{$timestamp}}@srtd.test", "password": "Officer123", "departmentIds": ["{{generalDepartmentId}}"]},
        tests=status("T20: 201 Created", 201) + """
const b = pm.response.json();
pm.environment.set('newOfficerId', b.id);
pm.environment.set('newOfficerEmail', b.email);
pm.test('The account is an OFFICER of the chosen department', () => {
  pm.expect(b.role).to.eql('OFFICER');
  pm.expect(b.departments.map(d => d.id)).to.eql([pm.environment.get('generalDepartmentId')]);
});
pm.test('Password hash is never returned', () => pm.expect(pm.response.text()).to.not.include('passwordHash'));"""),
    req("T20c Head cannot send a role", "POST", "/users/officers", token="headToken",
        body={"fullName": "Postman Escalation", "email": "postman-role2+{{$timestamp}}@srtd.test", "password": "Officer123", "departmentIds": ["{{generalDepartmentId}}"], "role": "ADMIN"},
        tests=status("T20: 400 Bad Request", 400)),
    req("T20d Head cannot create a head", "POST", "/users/heads", token="headToken",
        body={"fullName": "Not Allowed", "email": "postman-no2+{{$timestamp}}@srtd.test", "password": "Officer123", "departmentIds": ["{{generalDepartmentId}}"]},
        tests=status("T20: 403 Forbidden", 403)),
    req("T20e The new officer can log in", "POST", "/auth/login",
        body={"email": "{{newOfficerEmail}}", "password": "Officer123"}, tests=status("T20: 200 OK", 200) + """
pm.environment.set('newOfficerToken', pm.response.json().accessToken);"""),
    req("T21a Reporter submits a report to assign (setup)", "POST", "/reports", token="reporterToken",
        body={"title": "Postman: report for the assignment tests", "scamTypeId": "{{scamTypeId}}",
              "description": "A caller asked for a payment and gave a wallet number that was not used before.",
              "incidentDate": "{{today}}", "contactMethod": "CALL", "amountLost": 100},
        prerequest="pm.environment.set('today', new Date().toISOString().slice(0, 10));",
        tests=status("201 Created", 201) + """
pm.environment.set('assignReportId', pm.response.json().id);"""),
    req("T21a2 It went to the least busy officer automatically", "GET", "/reports/{{assignReportId}}/assignments", token="headToken",
        tests=status("T21: 200 OK", 200) + """
const rows = pm.response.json();
pm.test('AUTOMATIC assignment to the new officer, who has no work yet', () => {
  pm.expect(rows.length).to.eql(1);
  pm.expect(rows[0].assignmentType).to.eql('AUTOMATIC');
  pm.expect(rows[0].assignedBy).to.eql(null);
  pm.expect(rows[0].assignedOfficer.id).to.eql(pm.environment.get('newOfficerId'));
});"""),
    req("T21b Officer cannot assign reports", "POST", "/reports/{{assignReportId}}/assignments", token="generalOfficerToken",
        body={"assignedOfficerId": "{{generalOfficerId}}"}, tests=status("T21: 403 Forbidden", 403)),
    req("T21c Head cannot choose an officer of another department", "PATCH", "/reports/{{assignReportId}}/assign", token="headToken",
        body={"assignedOfficerId": "{{onlineOfficerId}}", "reason": "Wrong department on purpose"}, tests=status("T21: 400 Bad Request", 400)),
    req("T21d Reassigning without a reason", "PATCH", "/reports/{{assignReportId}}/assign", token="headToken",
        body={"assignedOfficerId": "{{generalOfficerId}}"}, tests=status("T21: 400 Bad Request", 400) + """
pm.test('Message asks for the reason', () => pm.expect(pm.response.json().message.join(' ')).to.include('reason'));"""),
    req("T21e Head reassigns with a reason", "PATCH", "/reports/{{assignReportId}}/assign", token="headToken",
        body={"assignedOfficerId": "{{generalOfficerId}}", "reason": "The first officer is on leave"}, tests=status("T21: 200 OK", 200) + """
pm.test('REASSIGNMENT', () => pm.expect(pm.response.json().assignmentType).to.eql('REASSIGNMENT'));"""),
    req("T21f Both assignments stay in the history", "GET", "/reports/{{assignReportId}}/assignments", token="generalOfficerToken",
        tests=status("T21: 200 OK", 200) + """
const rows = pm.response.json();
pm.test('Two entries, only the newest is open', () => {
  pm.expect(rows.map(r => r.assignmentType)).to.eql(['REASSIGNMENT', 'AUTOMATIC']);
  pm.expect(rows[0].endedAt).to.eql(null);
  pm.expect(rows[1].endedAt).to.be.a('string');
});"""),
    req("T22a Head moves the report to another department", "PATCH", "/reports/{{assignReportId}}/department", token="headToken",
        body={"departmentId": "{{onlineDepartmentId}}", "reason": "This is an online scam"}, tests=status("T22: 200 OK", 200) + """
pm.test('Department changed', () => pm.expect(pm.response.json().department.id).to.eql(pm.environment.get('onlineDepartmentId')));"""),
    req("T22b The old department has lost access", "GET", "/reports/{{assignReportId}}", token="generalOfficerToken",
        tests=status("T22: 403 Forbidden", 403)),
    req("T22c It waits for the head: other officers of the new department cannot open it", "GET", "/reports/{{assignReportId}}", token="onlineOfficerToken",
        tests=status("T22: 403 Forbidden", 403)),
    req("T22c2 The head of the new department can", "GET", "/reports/{{assignReportId}}", token="headToken",
        tests=status("T22: 200 OK", 200) + """
pm.test('The previous officer was released', () => pm.expect(pm.response.json().assignedOfficer).to.eql(null));"""),
    req("T22d The reporter keeps access, but sees no staff names", "GET", "/reports/{{assignReportId}}", token="reporterToken",
        tests=status("T22: 200 OK", 200) + """
pm.test('Department is shown, the officer is not', () => {
  pm.expect(pm.response.json().department.name).to.be.a('string');
  pm.expect(pm.response.text()).to.not.include(pm.environment.get('generalOfficerName'));
});"""),
    req("T23a These steps are in the audit logs", "GET", "/audit-logs?limit=50", token="headToken", tests=status("T23: 200 OK", 200) + """
const rows = pm.response.json().data;
pm.test('Reassignment and move are recorded with the role HEAD, the automatic assignment as SYSTEM', () => {
  const steps = rows.filter(r => r.entityId === pm.environment.get('assignReportId'));
  pm.expect(steps.filter(r => r.actorRole === 'HEAD').length).to.eql(2);
  pm.expect(steps.filter(r => r.actorRole === 'SYSTEM').length).to.eql(1);
});
pm.test('The new account is recorded without its password', () => {
  pm.expect(rows.some(r => r.entityId === pm.environment.get('newOfficerId'))).to.eql(true);
  ['Officer123', 'passwordHash', '$2a$', '$2b$'].forEach(s => pm.expect(pm.response.text()).to.not.include(s));
});
pm.environment.set('auditEntryId', rows[0].id);"""),
    req("T23b Audit logs of an officer: no entries of other departments", "GET", "/audit-logs?limit=50", token="generalOfficerToken",
        tests=status("T23: 200 OK", 200) + """
pm.test('Only the own department', () => pm.response.json().data.filter(r => r.department).forEach(r =>
  pm.expect(r.department.id).to.eql(pm.environment.get('generalDepartmentId'))));"""),
    req("T23c There is no way to delete an entry", "DELETE", "/audit-logs/{{auditEntryId}}", token="headToken",
        tests=status("T23: 404 Not Found (no such route)", 404)),
    req("T24a Login as Super Admin", "POST", "/auth/login", prerequest=NEEDS_ADMIN,
        body={"email": "{{adminEmail}}", "password": "{{adminPassword}}"}, tests=status("T24: 200 OK", 200) + """
pm.environment.set('adminToken', pm.response.json().accessToken);
pm.test('Role is ADMIN', () => pm.expect(pm.response.json().user.role).to.eql('ADMIN'));"""),
    req("T24b Admin creates a department", "POST", "/departments", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"name": "Postman unit {{$timestamp}}", "description": "Created by the Postman collection."}, tests=status("T24: 201 Created", 201) + """
pm.environment.set('newDepartmentId', pm.response.json().id);"""),
    req("T24c Admin creates its head", "POST", "/users/heads", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"fullName": "Postman Head", "email": "postman-head+{{$timestamp}}@srtd.test", "password": "HeadPass123", "departmentIds": ["{{newDepartmentId}}"]},
        tests=status("T24: 201 Created", 201) + """
pm.test('Role is HEAD', () => pm.expect(pm.response.json().role).to.eql('HEAD'));"""),
    req("T24d Admin does not decide on reports", "PATCH", "/reports/{{assignReportId}}/status", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"status": "UNDER_REVIEW"}, tests=status("T24: 403 Forbidden", 403)),
    req("T24e Admin disables the new officer", "PATCH", "/users/{{newOfficerId}}/status", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"isActive": False}, tests=status("T24: 200 OK", 200) + """
pm.test('Account is disabled', () => pm.expect(pm.response.json().isActive).to.eql(false));"""),
    req("T24f The old token of a disabled account stops working", "GET", "/auth/me", token="newOfficerToken", prerequest=NEEDS_ADMIN,
        tests=status("T24: 401 Unauthorized", 401)),
    req("T24g A disabled account cannot log in", "POST", "/auth/login", prerequest=NEEDS_ADMIN,
        body={"email": "{{newOfficerEmail}}", "password": "Officer123"}, tests=status("T24: 401 Unauthorized", 401)),
], desc="Four roles, department access, assignment and the audit log. T24 needs a Super Admin: "
        "the demo admin of the seed, or your own one in adminEmail and adminPassword. With an empty adminPassword T24 is skipped.")

# ---------------------------------------------------------------- Phase 2: report management and assignment
TODAY = "pm.environment.set('today', new Date().toISOString().slice(0, 10));"

def new_report(title, **extra):
    return {"title": title, "scamTypeId": "{{scamTypeId}}", "description": "A synthetic report that was created by the Postman collection.",
            "incidentDate": "{{today}}", "contactMethod": "OTHER", **extra}

phase2 = folder("7. Report management and assignment (Phase 2)", [
    req("T25a Reporter reads the department options", "GET", "/departments", token="reporterToken", tests=status("T25: 200 OK", 200) + """
const rows = pm.response.json();
const other = rows.find(d => d.isOther);
pm.test('OTHER is offered, and it is the last option', () => pm.expect(rows[rows.length - 1].id).to.eql(other.id));
pm.test('No workloads or members for reporters', () => rows.forEach(d => pm.expect(d).to.have.all.keys('id', 'name', 'description', 'isDefault', 'isOther')));
pm.environment.set('otherDepartmentId', other.id);"""),
    req("T25b Report for a chosen department, without indicators", "POST", "/reports", token="reporterToken", prerequest=TODAY,
        body=new_report("Postman: chosen department", departmentId="{{onlineDepartmentId}}"), tests=status("T25: 201 Created", 201) + """
const b = pm.response.json();
pm.environment.set('p2ReportId', b.id);
pm.test('Chosen department, amount 0, and no officer name for the reporter', () => {
  pm.expect(b.department.id).to.eql(pm.environment.get('onlineDepartmentId'));
  pm.expect(b.amountLost).to.eql(0);
  pm.expect(b).to.not.have.property('assignedOfficer');
});"""),
    req("T25c An officer of that department was assigned", "GET", "/reports/{{p2ReportId}}", token="headToken", tests=status("T25: 200 OK", 200) + """
const { assignedOfficer } = pm.response.json();
pm.test('One of the two officers of the online department', () =>
  pm.expect([pm.environment.get('officerId'), pm.environment.get('onlineOfficerId')]).to.include(assignedOfficer.id));
const first = assignedOfficer.id === pm.environment.get('officerId');
pm.environment.set('onlineWorkerToken', pm.environment.get(first ? 'officerToken' : 'onlineOfficerToken'));"""),
    req("T25d Unknown department", "POST", "/reports", token="reporterToken", prerequest=TODAY,
        body=new_report("Postman: unknown department", departmentId="00000000-0000-4000-8000-000000000000"),
        tests=status("T25: 400 Bad Request", 400) + ERR_SHAPE),
    req("T26a Report with department OTHER", "POST", "/reports", token="reporterToken", prerequest=TODAY,
        body=new_report("Postman: not sure where this belongs", departmentId="{{otherDepartmentId}}"), tests=status("T26: 201 Created", 201) + """
pm.environment.set('otherReportToRoute', pm.response.json().id);"""),
    req("T26b It waits in the head's queue", "GET", "/reports/unassigned?limit=50", token="headToken", tests=status("T26: 200 OK", 200) + """
const { data: waiting, meta } = pm.response.json(); // "data" is a global name in Postman
pm.test('Listed without an officer', () => {
  const row = waiting.find(r => r.id === pm.environment.get('otherReportToRoute'));
  pm.expect(row.assignedOfficer).to.eql(null);
  pm.expect(row.department.isOther).to.eql(true);
});
pm.test('Paginated', () => pm.expect(meta).to.include.keys('page', 'limit', 'total', 'totalPages'));"""),
    req("T26c Officers have no queue", "GET", "/reports/unassigned", token="onlineOfficerToken", tests=status("T26: 403 Forbidden", 403)),
    req("T26d Reporters have no queue", "GET", "/reports/unassigned", token="reporterToken", tests=status("T26: 403 Forbidden", 403)),
    req("T26e Assigning from OTHER needs a department", "PATCH", "/reports/{{otherReportToRoute}}/assign", token="headToken",
        body={"assignedOfficerId": "{{onlineOfficerId}}"}, tests=status("T26: 400 Bad Request", 400)),
    req("T26f The officer must belong to that department", "PATCH", "/reports/{{otherReportToRoute}}/assign", token="headToken",
        body={"assignedOfficerId": "{{onlineOfficerId}}", "departmentId": "{{generalDepartmentId}}"}, tests=status("T26: 400 Bad Request", 400)),
    req("T26g Head routes the report", "PATCH", "/reports/{{otherReportToRoute}}/assign", token="headToken",
        body={"assignedOfficerId": "{{onlineOfficerId}}", "departmentId": "{{onlineDepartmentId}}"}, tests=status("T26: 200 OK", 200) + """
pm.test('Department and officer are set together', () => {
  pm.expect(pm.response.json().department.id).to.eql(pm.environment.get('onlineDepartmentId'));
  pm.expect(pm.response.json().assignedOfficer.id).to.eql(pm.environment.get('onlineOfficerId'));
});"""),
    req("T26h The reporter can no longer change the department", "PATCH", "/reports/{{otherReportToRoute}}", token="reporterToken",
        body={"departmentId": "{{generalDepartmentId}}"}, tests=status("T26: 409 Conflict", 409)),
    req("T27a Another OTHER report (setup)", "POST", "/reports", token="reporterToken", prerequest=TODAY,
        body=new_report("Postman: report to escalate", departmentId="{{otherDepartmentId}}"), tests=status("201 Created", 201) + """
pm.environment.set('escalatedReportId', pm.response.json().id);"""),
    req("T27b Head escalates it", "PATCH", "/reports/{{escalatedReportId}}/escalate", token="headToken",
        body={"reason": "None of my departments handles this"}, tests=status("T27: 200 OK", 200)),
    req("T27c The head cannot route it any more", "PATCH", "/reports/{{escalatedReportId}}/assign", token="headToken",
        body={"assignedOfficerId": "{{onlineOfficerId}}", "departmentId": "{{onlineDepartmentId}}"}, tests=status("T27: 403 Forbidden", 403)),
    req("T27d Admin routes it", "PATCH", "/reports/{{escalatedReportId}}/assign", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"assignedOfficerId": "{{onlineOfficerId}}", "departmentId": "{{onlineDepartmentId}}"}, tests=status("T27: 200 OK", 200)),
    req("T28a SUBMITTED cannot become CLOSED", "PATCH", "/reports/{{p2ReportId}}/status", token="onlineWorkerToken",
        body={"status": "CLOSED", "statusReason": "Trying to skip a step"}, tests=status("T28: 409 Conflict", 409) + ERR_SHAPE),
    req("T28b SUBMITTED -> UNDER_REVIEW", "PATCH", "/reports/{{p2ReportId}}/status", token="onlineWorkerToken",
        body={"status": "UNDER_REVIEW"}, tests=status("T28: 200 OK", 200)),
    req("T28c The reporter cannot edit it now", "PATCH", "/reports/{{p2ReportId}}", token="reporterToken",
        body={"title": "Postman: too late to edit"}, tests=status("T28: 409 Conflict", 409)),
    req("T28d The reporter cannot withdraw it now", "DELETE", "/reports/{{p2ReportId}}", token="reporterToken", tests=status("T28: 409 Conflict", 409)),
    req("T28e Rejecting needs a reason", "PATCH", "/reports/{{p2ReportId}}/status", token="onlineWorkerToken",
        body={"status": "REJECTED"}, tests=status("T28: 400 Bad Request", 400)),
    req("T28f UNDER_REVIEW -> REJECTED with a reason", "PATCH", "/reports/{{p2ReportId}}/status", token="onlineWorkerToken",
        body={"status": "REJECTED", "statusReason": "Not enough information"}, tests=status("T28: 200 OK", 200)),
    req("T29a The reporter follows the timeline", "GET", "/reports/{{p2ReportId}}/timeline", token="reporterToken", tests=status("T29: 200 OK", 200) + """
pm.test('Shows the reason, but no officer', () => {
  pm.expect(pm.response.text()).to.include('Not enough information');
  pm.expect(pm.response.text()).to.not.include('workload');
});"""),
    req("T29b Timeline of somebody else's report", "GET", "/reports/{{otherReportId}}/timeline", token="reporterToken", tests=status("T29: 403 Forbidden", 403)),
    req("T29c Reporter dashboard", "GET", "/dashboard/summary", token="reporterToken", tests=status("T29: 200 OK", 200) + """
const b = pm.response.json();
pm.test('All statistics, taken from the own reports', () => {
  pm.expect(b.reports).to.include.keys('total', 'open', 'underInvestigation', 'resolved', 'rejected');
  pm.expect(b.reports.rejected).to.be.at.least(1);
  pm.expect(b.reports.open + b.reports.resolved + b.reports.rejected).to.eql(b.reports.total);
  pm.expect(b.recentReports.length).to.be.within(1, 5);
  pm.expect(b.latestUpdates.length).to.be.at.least(1);
});"""),
], desc="Department choice, automatic assignment, the OTHER queue, escalation, status rules and the reporter's view. Uses the logins of folder 6.")

# ---------------------------------------------------------------- Phase 3: investigation and scam intelligence
NOTE = "Postman note: the caller knew the name of the victim"

phase3 = folder("8. Investigation and scam intelligence (Phase 3)", [
    req("T30a Dashboard of an officer", "GET", "/dashboard/summary", token="officerToken", tests=status("T30: 200 OK", 200) + """
const { reports, cases } = pm.response.json().myWork;
pm.test('All numbers of the own work, and they add up', () => {
  pm.expect(reports).to.have.all.keys('total', 'open', 'newlyAssigned', 'inProgress', 'resolved', 'rejected', 'flagged', 'current');
  pm.expect(cases).to.have.all.keys('active', 'resolved');
  pm.expect(reports.newlyAssigned + reports.inProgress).to.eql(reports.open);
  pm.expect(reports.open + reports.resolved + reports.rejected).to.eql(reports.total);
});
pm.environment.set('assignedTotal', reports.total);"""),
    req("T30b The list of assigned reports has the same total", "GET", "/reports?assignedOfficerId={{officerId}}&limit=1", token="officerToken", tests=status("T30: 200 OK", 200) + """
pm.test('Same number as on the dashboard', () => pm.expect(pm.response.json().meta.total).to.eql(Number(pm.environment.get('assignedTotal'))));"""),
    req("T30c A colleague cannot open a report that is not theirs", "GET", "/reports/{{workflowReportId}}", token="colleagueToken", tests=status("T30: 403 Forbidden", 403) + ERR_SHAPE),
    req("T31a Officer writes an internal note", "POST", "/reports/{{workflowReportId}}/notes", token="workerToken",
        body={"body": NOTE}, tests=status("T31: 201 Created", 201) + """
pm.test('Has author and time', () => {
  pm.expect(pm.response.json().author.id).to.eql(pm.environment.get('workerId'));
  pm.expect(pm.response.json().createdAt).to.be.a('string');
});"""),
    req("T31b The reporter cannot read notes", "GET", "/reports/{{workflowReportId}}/notes", token="reporterToken", tests=status("T31: 403 Forbidden", 403)),
    req("T31c The report of the reporter does not mention them", "GET", "/reports/{{workflowReportId}}", token="reporterToken", tests=status("T31: 200 OK", 200) + """
pm.test('No trace of the note', () => pm.expect(pm.response.text()).to.not.match(/postman note|officerNotes|headReview/i));"""),
    req("T31d The audit log says that there is a note, not what it says", "GET", "/audit-logs?entityId={{workflowReportId}}", token="workerToken", tests=status("T31: 200 OK", 200) + """
pm.test('Recorded without the text', () => {
  pm.expect(pm.response.text()).to.include('added an internal note');
  pm.expect(pm.response.text()).to.not.include('Postman note');
});"""),
    req("T32a Similar reports with score and reasons", "GET", "/reports/{{workflowReportId}}/matches", token="workerToken", tests=status("T32: 200 OK", 200) + """
const { matches } = pm.response.json();
const open = matches.find(m => !m.restricted);
pm.test('Score, reasons, shared details, status and date of the earlier report', () => {
  pm.expect(open.score).to.be.within(50, 100);
  pm.expect(open.reasons.length).to.be.above(0);
  pm.expect(open.sharedIndicators.length).to.be.above(0);
  pm.expect(open.report).to.include.keys('referenceNo', 'status', 'createdAt', 'case');
});
pm.environment.set('relatedReportId', open.report.id);"""),
    req("T32b Look at the related report", "GET", "/reports/{{workflowReportId}}/matches/{{relatedReportId}}", token="workerToken", tests=status("T32: 200 OK", 200) + """
pm.test('What was reported, but not by whom', () => {
  pm.expect(pm.response.json().report.description).to.be.a('string');
  pm.expect(pm.response.json().report).to.not.have.any.keys('reporter', 'evidence', 'officerNotes');
});"""),
    req("T33a Officer asks the head for a decision", "POST", "/reports/{{workflowReportId}}/head-review", token="workerToken",
        body={"reason": "Shares details with reports of the other unit"}, tests=status("T33: 201 Created", 201)),
    req("T33b Asking twice", "POST", "/reports/{{workflowReportId}}/head-review", token="workerToken",
        body={"reason": "Asking again"}, tests=status("T33: 409 Conflict", 409)),
    req("T33c The head finds it", "GET", "/reports?headReview=true&limit=50", token="headToken", tests=status("T33: 200 OK", 200) + """
pm.test('In the list of questions', () =>
  pm.expect(pm.response.json().data.map(r => r.id)).to.include(pm.environment.get('workflowReportId')));"""),
    req("T33d Officers cannot answer", "PATCH", "/reports/{{workflowReportId}}/head-review", token="workerToken",
        body={"answer": "I decide myself"}, tests=status("T33: 403 Forbidden", 403)),
    req("T33e The head answers", "PATCH", "/reports/{{workflowReportId}}/head-review", token="headToken",
        body={"answer": "Keep it, I will call the other unit"}, tests=status("T33: 200 OK", 200)),
    req("T34a First report for a case (setup)", "POST", "/reports", token="reporterToken", prerequest=TODAY,
        body=new_report("Postman: first report of the case", departmentId="{{generalDepartmentId}}", amountLost=1500), tests=status("201 Created", 201) + """
pm.environment.set('caseReport1', pm.response.json().id);"""),
    req("T34b Second report for a case (setup)", "POST", "/reports", token="reporterToken", prerequest=TODAY,
        body=new_report("Postman: second report of the case", departmentId="{{generalDepartmentId}}", amountLost=500), tests=status("201 Created", 201) + """
pm.environment.set('caseReport2', pm.response.json().id);"""),
    req("T34c One report that is already in a case: nothing is created", "POST", "/cases", token="headToken",
        body={"title": "Postman: must not be created", "severity": "LOW", "reportIds": ["{{caseReport1}}", "{{workflowReportId}}"]},
        tests=status("T34: 409 Conflict", 409)),
    req("T34d Create a case from two reports", "POST", "/cases", token="headToken",
        body={"title": "Postman: case from two reports", "severity": "HIGH", "reportIds": ["{{caseReport1}}", "{{caseReport2}}"]}, tests=status("T34: 201 Created", 201) + """
const b = pm.response.json();
pm.environment.set('multiCaseId', b.id);
pm.test('Both reports linked, losses added up', () => {
  pm.expect(b.reports.map(r => r.status)).to.eql(['LINKED', 'LINKED']);
  pm.expect(b.stats.totalLoss).to.eql(2000);
});"""),
    req("T34e Note on the case", "POST", "/cases/{{multiCaseId}}/notes", token="headToken",
        body={"body": "Postman note about the case"}, tests=status("T34: 201 Created", 201)),
    req("T34f Unlink one report", "DELETE", "/cases/{{multiCaseId}}/reports/{{caseReport2}}", token="headToken", tests=status("T34: 204 No Content", 204)),
    req("T34g It is under review again", "GET", "/reports/{{caseReport2}}", token="headToken", tests=status("T34: 200 OK", 200) + """
pm.test('UNDER_REVIEW, without a case', () => {
  pm.expect(pm.response.json().status).to.eql('UNDER_REVIEW');
  pm.expect(pm.response.json().case).to.eql(null);
});"""),
    req("T34h OPEN -> INVESTIGATING", "PATCH", "/cases/{{multiCaseId}}", token="headToken", body={"status": "INVESTIGATING"}, tests=status("T34: 200 OK", 200)),
    req("T34i INVESTIGATING -> RESOLVED", "PATCH", "/cases/{{multiCaseId}}", token="headToken", body={"status": "RESOLVED"}, tests=status("T34: 200 OK", 200)),
    req("T34j RESOLVED -> CLOSED, with timeline", "PATCH", "/cases/{{multiCaseId}}", token="headToken", body={"status": "CLOSED"}, tests=status("T34: 200 OK", 200) + """
const { timeline, closedAt } = pm.response.json();
pm.test('Every step in order', () => {
  pm.expect(closedAt).to.be.a('string');
  pm.expect(timeline[0].title).to.eql('Case opened');
  pm.expect(timeline.filter(e => e.kind === 'REPORT').length).to.eql(3);
  pm.expect(timeline.filter(e => e.kind === 'NOTE').length).to.eql(1);
  pm.expect(timeline[timeline.length - 1].status).to.eql('CLOSED');
});"""),
    req("T34k The report in the case was closed with it", "GET", "/reports/{{caseReport1}}", token="reporterToken", tests=status("T34: 200 OK", 200) + """
pm.test('CLOSED with a date', () => {
  pm.expect(pm.response.json().status).to.eql('CLOSED');
  pm.expect(pm.response.json().resolvedAt).to.be.a('string');
});"""),
    req("T34l A closed case stays closed", "PATCH", "/cases/{{multiCaseId}}", token="headToken", body={"status": "INVESTIGATING"}, tests=status("T34: 409 Conflict", 409)),
    req("T34m A closed case cannot be deleted", "DELETE", "/cases/{{multiCaseId}}", token="headToken", tests=status("T34: 409 Conflict", 409)),
    req("T35a Details that appear in three or more reports", "GET", "/indicators/repeated", token="headToken", tests=status("T35: 200 OK", 200) + """
const { data: repeated, meta } = pm.response.json();
pm.test('Three or more reports, highlighted, masked', () => {
  pm.expect(repeated.length).to.be.above(0);
  repeated.forEach(i => {
    pm.expect(i.reportCount).to.be.at.least(3);
    pm.expect(i.repeated).to.eql(true);
    pm.expect(i).to.not.have.property('value');
    pm.expect(i.activeReportCount + i.resolvedReportCount).to.eql(i.reportCount);
  });
});
pm.test('Paginated', () => pm.expect(meta).to.include.keys('page', 'limit', 'total', 'totalPages'));"""),
    req("T35b Search by a number in another notation", "GET", "/indicators?search=0333-5550404&type=PHONE", token="headToken", tests=status("T35: 200 OK", 200) + """
const [found] = pm.response.json().data;
pm.test('Found, but masked', () => pm.expect(found.maskedValue).to.include('•'));
pm.environment.set('indicatorId', found.id);"""),
    req("T35c Details for somebody who works with it", "GET", "/indicators/{{indicatorId}}", token="headToken", tests=status("T35: 200 OK", 200) + """
pm.test('Full, normalised value', () => pm.expect(pm.response.json().value).to.eql('923335550404'));"""),
    req("T35d Related reports", "GET", "/indicators/{{indicatorId}}/reports?limit=5", token="headToken", tests=status("T35: 200 OK", 200) + """
pm.test('One entry per report', () => pm.expect(pm.response.json().data.length).to.be.within(1, 5));"""),
    req("T35e Related cases", "GET", "/indicators/{{indicatorId}}/cases", token="headToken", tests=status("T35: 200 OK", 200) + """
pm.test('Includes a case number', () => pm.expect(pm.response.json().data[0].case.caseNumber).to.match(/^CASE-/));"""),
    req("T35f Choose a risk level", "PATCH", "/indicators/{{indicatorId}}", token="headToken", body={"riskLevel": "LOW"}, tests=status("T35: 200 OK", 200) + """
pm.test('Set by hand', () => pm.expect(pm.response.json()).to.include({ riskLevel: 'LOW', riskSource: 'MANUAL' }));"""),
    req("T35g Back to the automatic level", "PATCH", "/indicators/{{indicatorId}}", token="headToken", body={"riskLevel": None}, tests=status("T35: 200 OK", 200) + """
pm.test('Three or more reports are HIGH', () => pm.expect(pm.response.json()).to.include({ riskLevel: 'HIGH', riskSource: 'AUTOMATIC' }));"""),
    req("T35h Reporters have no access", "GET", "/indicators", token="reporterToken", tests=status("T35: 403 Forbidden", 403) + ERR_SHAPE),
    req("T35i Unknown indicator", "GET", "/indicators/00000000-0000-4000-8000-000000000000", token="headToken", tests=status("T35: 404 Not Found", 404)),
], desc="Work of an officer: own numbers, internal notes, similar reports, questions to the head, cases with several reports and the scam intelligence database.")

# ---------------------------------------------------------------- Phase 4: department heads, Super Admin, analytics
NOBODY = "00000000-0000-4000-8000-000000000000"

phase4 = folder("9. Management and analytics (Phase 4)", [
    req("T36a Departments of the head (setup)", "GET", "/departments", token="headToken", tests=status("T36: 200 OK", 200) + """
const rows = pm.response.json();
const foreign = rows.find(d => !d.canManage && !d.isOther);
pm.environment.set('foreignDepartmentId', foreign.id);
pm.test('Numbers only for the own departments', () => {
  pm.expect(foreign.stats).to.eql(null);
  pm.expect(rows.filter(d => d.canManage).every(d => d.stats.officers >= 0)).to.eql(true);
});"""),
    req("T36b Head creates an officer", "POST", "/officers", token="headToken",
        body={"fullName": "Postman Colleague", "email": "postman-p4+{{$timestamp}}@srtd.test", "password": "Officer123", "departmentIds": ["{{generalDepartmentId}}"]},
        tests=status("T36: 201 Created", 201) + """
const b = pm.response.json();
pm.environment.set('p4OfficerId', b.id);
pm.environment.set('p4OfficerEmail', b.email);
pm.test('Name, email, department, status and date, but no password', () => {
  pm.expect(b).to.include.keys('fullName', 'email', 'departments', 'isActive', 'createdAt');
  pm.expect(b.role).to.eql('OFFICER');
  pm.expect(pm.response.text()).to.not.match(/password/i);
});"""),
    req("T36c Not for a department of another head", "POST", "/officers", token="headToken",
        body={"fullName": "Not Allowed", "email": "postman-p4-no+{{$timestamp}}@srtd.test", "password": "Officer123", "departmentIds": ["{{foreignDepartmentId}}"]},
        tests=status("T36: 403 Forbidden", 403) + ERR_SHAPE),
    req("T36d An officer cannot be created as head or admin", "POST", "/officers", token="headToken",
        body={"fullName": "Not Allowed", "email": "postman-p4-no+{{$timestamp}}@srtd.test", "password": "Officer123", "departmentIds": ["{{generalDepartmentId}}"], "role": "HEAD"},
        tests=status("T36: 400 Bad Request", 400)),
    req("T36e Officers with workload and results", "GET", "/officers?sort=-workload&limit=50", token="headToken", tests=status("T36: 200 OK", 200) + """
const { data: team, meta } = pm.response.json();
pm.test('Busiest first, with all numbers', () => {
  const loads = team.map(o => o.workload);
  pm.expect(loads).to.eql([...loads].sort((a, b) => b - a));
  team.forEach(o => {
    pm.expect(o.active + o.resolved + o.rejected).to.eql(o.assigned);
    pm.expect(o.role).to.eql('OFFICER');
  });
});
pm.test('Contains the new officer', () => pm.expect(team.map(o => o.id)).to.include(pm.environment.get('p4OfficerId')));
pm.test('Paginated', () => pm.expect(meta).to.include.keys('page', 'limit', 'total', 'totalPages'));"""),
    req("T36f Change the name and set a new password", "PATCH", "/officers/{{p4OfficerId}}", token="headToken",
        body={"fullName": "Postman Colleague Renamed", "password": "Officer456"}, tests=status("T36: 200 OK", 200) + """
pm.test('New name', () => pm.expect(pm.response.json().fullName).to.eql('Postman Colleague Renamed'));"""),
    req("T36g The old password does not work any more", "POST", "/auth/login",
        body={"email": "{{p4OfficerEmail}}", "password": "Officer123"}, tests=status("T36: 401 Unauthorized", 401)),
    req("T36h The new password works", "POST", "/auth/login",
        body={"email": "{{p4OfficerEmail}}", "password": "Officer456"}, tests=status("T36: 200 OK", 200) + """
pm.environment.set('p4OfficerToken', pm.response.json().accessToken);"""),
    req("T36i Assign the officer to two departments", "PATCH", "/officers/{{p4OfficerId}}", token="headToken",
        body={"departmentIds": ["{{generalDepartmentId}}", "{{onlineDepartmentId}}"]}, tests=status("T36: 200 OK", 200) + """
pm.test('Works in both', () => pm.expect(pm.response.json().departments.map(d => d.id)).to.have.members(
  [pm.environment.get('generalDepartmentId'), pm.environment.get('onlineDepartmentId')]));"""),
    req("T36j Officers cannot manage officers", "PATCH", "/officers/{{p4OfficerId}}", token="officerToken",
        body={"fullName": "Changed by a colleague"}, tests=status("T36: 403 Forbidden", 403)),
    req("T36k Deactivate the officer", "PATCH", "/officers/{{p4OfficerId}}/status", token="headToken",
        body={"isActive": False}, tests=status("T36: 200 OK", 200)),
    req("T36l The session ends at once", "GET", "/auth/me", token="p4OfficerToken", tests=status("T36: 401 Unauthorized", 401)),
    req("T36m Unknown officer", "GET", "/officers/" + NOBODY, token="headToken", tests=status("T36: 404 Not Found", 404) + ERR_SHAPE),
    req("T36n Without a token", "GET", "/officers", tests=status("T36: 401 Unauthorized", 401)),

    req("T37a An officer reads the own results", "GET", "/officers/{{officerId}}/performance", token="officerToken", tests=status("T37: 200 OK", 200) + """
const b = pm.response.json();
pm.test('All numbers, and they add up', () => {
  pm.expect(b).to.include.keys('assigned', 'active', 'resolved', 'rejected', 'averageResolutionHours', 'resolutionRate', 'workload');
  pm.expect(b.active + b.resolved + b.rejected).to.eql(b.assigned);
});
pm.test('Rejected reports are not successes', () => pm.expect(b.resolutionRate).to.be.closeTo(100 * b.resolved / b.assigned, 0.051));"""),
    req("T37b Not those of a colleague", "GET", "/officers/{{generalOfficerId}}/performance", token="officerToken", tests=status("T37: 403 Forbidden", 403)),
    req("T37c The head reads them", "GET", "/officers/{{generalOfficerId}}/performance?departmentId={{generalDepartmentId}}", token="headToken", tests=status("T37: 200 OK", 200) + """
pm.environment.set('p4Assigned', pm.response.json().assigned);"""),
    req("T37d The list of reports has the same total", "GET", "/departments/{{generalDepartmentId}}/reports?assignedOfficerId={{generalOfficerId}}&limit=1", token="headToken",
        tests=status("T37: 200 OK", 200) + """
pm.test('Same number', () => pm.expect(pm.response.json().meta.total).to.eql(Number(pm.environment.get('p4Assigned'))));"""),

    req("T38a Officers of a department", "GET", "/departments/{{generalDepartmentId}}/officers?isActive=true", token="headToken", tests=status("T38: 200 OK", 200) + """
const people = pm.response.json().data;
pm.test('Only active officers of this department', () => people.forEach(o => {
  pm.expect(o.isActive).to.eql(true);
  pm.expect(o.departments.map(d => d.id)).to.include(pm.environment.get('generalDepartmentId'));
}));"""),
    req("T38b Workload of a department", "GET", "/departments/{{generalDepartmentId}}/workload", token="headToken", tests=status("T38: 200 OK", 200) + """
const { totals, officers } = pm.response.json();
pm.test('Officers and waiting reports together are the total', () =>
  pm.expect(officers.reduce((n, o) => n + o.active, 0) + totals.unassigned).to.eql(totals.open));"""),
    req("T38c Not for officers", "GET", "/departments/{{generalDepartmentId}}/workload", token="officerToken", tests=status("T38: 403 Forbidden", 403)),
    req("T38d Not for heads of other departments", "GET", "/departments/{{foreignDepartmentId}}/workload", token="headToken", tests=status("T38: 403 Forbidden", 403)),

    req("T39a Reports per month", "GET", "/analytics/reports?period=MONTH", token="headToken", tests=status("T39: 200 OK", 200) + """
const { totals, byStatus, byDepartment, byScamType, series } = pm.response.json();
const sum = (list) => list.reduce((a, b) => a + b, 0);
pm.test('Every breakdown has the same total', () => {
  pm.expect(sum(Object.values(byStatus))).to.eql(totals.total);
  pm.expect(sum(byDepartment.map(d => d.count))).to.eql(totals.total);
  pm.expect(sum(byScamType.map(t => t.count))).to.eql(totals.total);
  pm.expect(sum(series.map(p => p.created))).to.eql(totals.total);
  pm.expect(sum(series.map(p => p.resolved))).to.eql(totals.resolved);
});
pm.test('Months without gaps', () => {
  pm.expect(series.length).to.be.at.least(6);
  series.forEach(p => pm.expect(p.start).to.match(/^\\d{4}-\\d{2}-01$/));
});
pm.environment.set('p4Total', totals.total);"""),
    req("T39b The list of reports has the same total", "GET", "/reports?limit=1", token="headToken", tests=status("T39: 200 OK", 200) + """
pm.test('Same number', () => pm.expect(pm.response.json().meta.total).to.eql(Number(pm.environment.get('p4Total'))));"""),
    req("T39c Filters: one department, two statuses, one year", "GET", "/analytics/reports?departmentId={{generalDepartmentId}}&reportStatus=CLOSED,REJECTED&from=2026-01-01&to=2026-12-31", token="headToken",
        tests=status("T39: 200 OK", 200) + """
const { totals, byDepartment } = pm.response.json();
pm.test('Only finished reports of this department', () => {
  pm.expect(totals.open).to.eql(0);
  byDepartment.forEach(d => pm.expect(d.id).to.eql(pm.environment.get('generalDepartmentId')));
});"""),
    req("T39d Cases by severity", "GET", "/analytics/cases", token="headToken", tests=status("T39: 200 OK", 200) + """
const { totals, bySeverity } = pm.response.json();
pm.test('All four levels, and they add up', () => {
  pm.expect(bySeverity.map(s => s.severity)).to.eql(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
  pm.expect(bySeverity.reduce((n, s) => n + s.total, 0)).to.eql(totals.total);
});"""),
    req("T39e Departments compared", "GET", "/analytics/departments", token="headToken", tests=status("T39: 200 OK", 200) + """
pm.test('Not the ones of other heads', () =>
  pm.expect(pm.response.json().map(d => d.id)).to.not.include(pm.environment.get('foreignDepartmentId')));"""),
    req("T39f Workload per officer", "GET", "/analytics/officers?limit=5", token="headToken", tests=status("T39: 200 OK", 200) + """
pm.test('At most 5, paginated', () => {
  pm.expect(pm.response.json().data.length).to.be.within(1, 5);
  pm.expect(pm.response.json().meta.limit).to.eql(5);
});"""),
    req("T39g Repeated details", "GET", "/analytics/indicators?limit=5", token="headToken", tests=status("T39: 200 OK", 200) + """
pm.test('In at least two reports, and phone numbers are masked', () => pm.response.json().forEach(i => {
  pm.expect(i.reportCount).to.be.at.least(2);
  if (i.type === 'PHONE') pm.expect(i.maskedValue).to.include('•');
}));"""),
    req("T39h Loss per scam type", "GET", "/analytics/losses", token="headToken", tests=status("T39: 200 OK", 200) + """
const { totalLoss, byScamType } = pm.response.json();
pm.test('Adds up', () => pm.expect(byScamType.reduce((n, t) => n + t.totalLoss, 0)).to.be.closeTo(totalLoss, 0.01));"""),
    req("T39i A day that does not exist", "GET", "/analytics/reports?from=2026-02-30", token="headToken", tests=status("T39: 400 Bad Request", 400) + ERR_SHAPE),
    req("T39j Department of another head", "GET", "/analytics/reports?departmentId={{foreignDepartmentId}}", token="headToken", tests=status("T39: 403 Forbidden", 403)),
    req("T39k Officers get no comparison of departments", "GET", "/analytics/departments", token="officerToken", tests=status("T39: 403 Forbidden", 403)),
    req("T39l Officers see their own part", "GET", "/analytics/reports?officerId={{officerId}}", token="officerToken", tests=status("T39: 200 OK", 200)),
    req("T39m Reporters get no analytics", "GET", "/analytics/reports", token="reporterToken", tests=status("T39: 403 Forbidden", 403)),
    req("T39n Dashboard of the head", "GET", "/dashboard/summary", token="headToken", tests=status("T39: 200 OK", 200) + """
const { management, reports } = pm.response.json();
pm.test('The same numbers as in the analytics', () => {
  pm.expect(management.reports.total).to.eql(Number(pm.environment.get('p4Total')));
  pm.expect(management.reports.total).to.eql(reports.total);
  pm.expect(management.periods).to.have.all.keys('thisWeek', 'lastWeek', 'thisMonth', 'lastMonth');
});
pm.test('Nothing about the whole system', () => pm.expect(management.people).to.eql(null));"""),

    req("T40a Heads cannot see the heads", "GET", "/heads", token="headToken", tests=status("T40: 403 Forbidden", 403)),
    req("T40b Admin login (setup)", "POST", "/auth/login", prerequest=NEEDS_ADMIN,
        body={"email": "{{adminEmail}}", "password": "{{adminPassword}}"}, tests=status("200 OK", 200) + """
pm.environment.set('adminToken', pm.response.json().accessToken);"""),
    req("T40c Admin creates a department", "POST", "/departments", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"name": "Postman Unit {{$timestamp}}", "description": "Created by the Postman collection"}, tests=status("T40: 201 Created", 201) + """
pm.environment.set('p4DepartmentId', pm.response.json().id);"""),
    req("T40d Admin creates a head for it", "POST", "/heads", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"fullName": "Postman Head", "email": "postman-head+{{$timestamp}}@srtd.test", "password": "Officer123", "departmentIds": ["{{p4DepartmentId}}"]},
        tests=status("T40: 201 Created", 201) + """
pm.environment.set('p4HeadId', pm.response.json().id);
pm.test('Heads the department', () => pm.expect(pm.response.json().departments[0].membershipRole).to.eql('HEAD'));"""),
    req("T40e What the head is responsible for", "GET", "/heads/{{p4HeadId}}", token="adminToken", prerequest=NEEDS_ADMIN, tests=status("T40: 200 OK", 200) + """
const [d] = pm.response.json().responsibilities;
pm.test('Department with its numbers', () => {
  pm.expect(d.id).to.eql(pm.environment.get('p4DepartmentId'));
  pm.expect(d).to.include.keys('officers', 'openReports', 'unassignedReports', 'openCases', 'otherHeads');
});"""),
    req("T40f Give the head a second department", "PATCH", "/heads/{{p4HeadId}}", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"departmentIds": ["{{p4DepartmentId}}", "{{generalDepartmentId}}"]}, tests=status("T40: 200 OK", 200) + """
pm.test('Heads both', () => pm.expect(pm.response.json().departments.length).to.eql(2));"""),
    req("T40g Deactivate the head", "PATCH", "/heads/{{p4HeadId}}/status", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"isActive": False}, tests=status("T40: 200 OK", 200)),
    req("T40h A department that was used is not deleted", "DELETE", "/departments/{{p4DepartmentId}}", token="adminToken", prerequest=NEEDS_ADMIN,
        tests=status("T40: 409 Conflict", 409) + """
pm.test('Says why', () => pm.expect(pm.response.json().message).to.match(/1 current or former member\\(s\\).*Deactivate it instead/));"""),
    req("T40i It can be deactivated", "PATCH", "/departments/{{p4DepartmentId}}", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"isActive": False}, tests=status("T40: 200 OK", 200)),
    req("T40j A department created by mistake (setup)", "POST", "/departments", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"name": "Postman Mistake {{$timestamp}}"}, tests=status("201 Created", 201) + """
pm.environment.set('p4MistakeId', pm.response.json().id);"""),
    req("T40k It can be deleted", "DELETE", "/departments/{{p4MistakeId}}", token="adminToken", prerequest=NEEDS_ADMIN, tests=status("T40: 204 No Content", 204)),
    req("T40l Heads cannot delete departments", "DELETE", "/departments/{{foreignDepartmentId}}", token="headToken", tests=status("T40: 403 Forbidden", 403)),
    req("T40m Admins do not create officers", "POST", "/officers", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"fullName": "Not Allowed", "email": "postman-p4-no+{{$timestamp}}@srtd.test", "password": "Officer123", "departmentIds": ["{{generalDepartmentId}}"]},
        tests=status("T40: 403 Forbidden", 403)),
    req("T40n Dashboard of the whole system", "GET", "/dashboard/summary", token="adminToken", prerequest=NEEDS_ADMIN, tests=status("T40: 200 OK", 200) + """
const { people, departments, cases, reports } = pm.response.json().management;
pm.test('People, departments, cases and reports', () => {
  pm.expect(people).to.have.all.keys('REPORTER', 'OFFICER', 'HEAD', 'ADMIN');
  pm.expect(departments.active).to.be.below(departments.total); // T40i
  pm.expect(cases.active + cases.resolved).to.eql(cases.total);
  pm.expect(reports.open + reports.resolved + reports.rejected).to.eql(reports.total);
});"""),
    req("T40o Global analytics", "GET", "/analytics/departments", token="adminToken", prerequest=NEEDS_ADMIN, tests=status("T40: 200 OK", 200) + """
pm.test('All departments', () => pm.expect(pm.response.json().map(d => d.id)).to.include.members(
  [pm.environment.get('generalDepartmentId'), pm.environment.get('foreignDepartmentId')]));"""),

    req("T41a The head finds the account changes", "GET", "/audit-logs?entityId={{p4OfficerId}}", token="headToken", tests=status("T41: 200 OK", 200) + """
const entries = pm.response.json().data;
pm.test('Creation, new name and password, and deactivation', () => {
  pm.expect(entries.length).to.eql(3);
  pm.expect(pm.response.text()).to.include('passwordChanged');
  pm.expect(pm.response.text()).to.not.include('Officer456');
});"""),
    req("T41b Officers do not see them", "GET", "/audit-logs?entityId={{p4OfficerId}}", token="officerToken", tests=status("T41: 200 OK", 200) + """
pm.test('Empty for them', () => pm.expect(pm.response.json().meta.total).to.eql(0));"""),
    req("T41c The log of a deleted department stays", "GET", "/audit-logs?entityId={{p4MistakeId}}", token="adminToken", prerequest=NEEDS_ADMIN, tests=status("T41: 200 OK", 200) + """
pm.test('Created and deleted', () => pm.expect(pm.response.json().data.map(e => e.action)).to.eql(['DELETE', 'CREATE']));"""),
    req("T41d Nobody can delete entries", "DELETE", "/audit-logs/" + NOBODY, token="headToken", tests=status("T41: 404 Not Found", 404)),
], desc="Officers and their results, department workload, analytics with filters, heads and departments. Uses the logins of folders 1 and 6. "
        "The requests of the Super Admin are skipped without adminPassword.")

# Two officers in a department of their own, so that nobody else changes their workload.
WORKLOADS = """
const loads = {};
pm.response.json().officers.filter(o => o.role === 'OFFICER').forEach(o => { loads[o.id] = o.workload; });
const [a, b] = [pm.environment.get('balanceOfficerA'), pm.environment.get('balanceOfficerB')];"""

def balance_officer(letter):
    return req(f"T42 Head creates officer {letter} (setup)", "POST", "/officers", token="balanceHeadToken", prerequest=NEEDS_ADMIN,
        body={"fullName": f"Postman Officer {letter}", "email": f"postman-balance-{letter.lower()}+{{{{$timestamp}}}}@srtd.test", "password": "Officer123", "departmentIds": ["{{balanceDepartmentId}}"]},
        tests=status("T42: 201 Created", 201) + f"\npm.environment.set('balanceOfficer{letter}', pm.response.json().id);")

def balance_report(n):
    return req(f"T42 Reporter submits report {n}", "POST", "/reports", token="reporterToken", prerequest=NEEDS_ADMIN,
        body=new_report(f"Postman: balance {n}", departmentId="{{balanceDepartmentId}}"),
        tests=status("T42: 201 Created", 201) + f"\npm.environment.set('balanceReport{n}', pm.response.json().id);")

phase5 = folder("10. Workload and simultaneous requests (Phase 5)", [
    req("T42 Admin creates a department (setup)", "POST", "/departments", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"name": "Postman balance {{$timestamp}}"}, tests=status("T42: 201 Created", 201) + """
pm.environment.set('balanceDepartmentId', pm.response.json().id);"""),
    req("T42 Admin creates its head (setup)", "POST", "/heads", token="adminToken", prerequest=NEEDS_ADMIN,
        body={"fullName": "Postman Balance Head", "email": "postman-balance+{{$timestamp}}@srtd.test", "password": "HeadPass123", "departmentIds": ["{{balanceDepartmentId}}"]},
        tests=status("T42: 201 Created", 201) + """
pm.environment.set('balanceHeadEmail', pm.response.json().email);"""),
    req("T42 The head logs in (setup)", "POST", "/auth/login", prerequest=NEEDS_ADMIN,
        body={"email": "{{balanceHeadEmail}}", "password": "HeadPass123"}, tests=status("T42: 200 OK", 200) + """
pm.environment.set('balanceHeadToken', pm.response.json().accessToken);"""),
    balance_officer("A"),
    balance_officer("B"),
    balance_report(1),
    balance_report(2),
    req("T42 Equal workload: each officer got one", "GET", "/departments/{{balanceDepartmentId}}/workload", token="balanceHeadToken", prerequest=NEEDS_ADMIN,
        tests=status("T42: 200 OK", 200) + WORKLOADS + """
pm.test('One report each, not two for the same officer', () => pm.expect([loads[a], loads[b]]).to.eql([1, 1]));"""),
    req("T43a Who has the first report? (setup)", "GET", "/reports/{{balanceReport1}}", token="balanceHeadToken", prerequest=NEEDS_ADMIN,
        tests=status("T43: 200 OK", 200) + """
pm.environment.set('balanceFree', pm.response.json().assignedOfficer.id);"""),
    req("T43b That report is finished", "PATCH", "/reports/{{balanceReport1}}/status", token="balanceHeadToken", prerequest=NEEDS_ADMIN,
        body={"status": "REJECTED", "statusReason": "Finished by the Postman collection"}, tests=status("T43: 200 OK", 200)),
    balance_report(3),
    req("T43c Least workload: the officer without open work got it", "GET", "/reports/{{balanceReport3}}", token="balanceHeadToken", prerequest=NEEDS_ADMIN,
        tests=status("T43: 200 OK", 200) + """
pm.test('Assigned to the officer with workload 0', () =>
  pm.expect(pm.response.json().assignedOfficer.id).to.eql(pm.environment.get('balanceFree')));"""),
    req("T44a Six reports at the same moment", "GET", "/departments/{{balanceDepartmentId}}/workload", token="balanceHeadToken",
        prerequest=NEEDS_ADMIN + """
if (pm.environment.get('adminPassword')) {
  // Sends all six before the first answer arrives.
  const v = (name) => pm.environment.get(name);
  const codes = [];
  const send = (n) => pm.sendRequest({
    url: v('baseUrl') + '/reports', method: 'POST',
    header: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + v('reporterToken') },
    body: { mode: 'raw', raw: JSON.stringify({ title: 'Postman: at once ' + n, scamTypeId: v('scamTypeId'), departmentId: v('balanceDepartmentId'),
      description: 'A synthetic report that was created by the Postman collection.', incidentDate: v('today'), contactMethod: 'OTHER' }) },
  }, (error, response) => { codes.push(error ? 0 : response.code); pm.environment.set('balanceCodes', codes.join(',')); });
  [1, 2, 3, 4, 5, 6].forEach(send);
}""",
        tests=status("T44: 200 OK", 200) + WORKLOADS + """
pm.test('All six were accepted', () => pm.expect(pm.environment.get('balanceCodes')).to.eql('201,201,201,201,201,201'));
pm.test('Spread evenly: 1 + 1 + 6 reports are 4 for each officer', () => pm.expect([loads[a], loads[b]]).to.eql([4, 4]));"""),
    req("T44b Two people assign the same report at the same moment", "GET", "/reports/{{balanceReport3}}/assignments", token="balanceHeadToken",
        prerequest=NEEDS_ADMIN + """
if (pm.environment.get('adminPassword')) {
  const v = (name) => pm.environment.get(name);
  const codes = [];
  const assign = (token, officer) => pm.sendRequest({
    url: v('baseUrl') + '/reports/' + v('balanceReport3') + '/assign', method: 'PATCH',
    header: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + v(token) },
    body: { mode: 'raw', raw: JSON.stringify({ assignedOfficerId: v(officer), reason: 'At the same moment' }) },
  }, (error, response) => { codes.push(error ? 0 : response.code); pm.environment.set('balanceCodes', codes.join(',')); });
  assign('balanceHeadToken', 'balanceOfficerA');
  assign('adminToken', 'balanceOfficerB');
}""",
        tests=status("T44: 200 OK", 200) + """
const rows = pm.response.json();
pm.test('Each answer is 200, or 409 because the officer already had the report', () =>
  pm.environment.get('balanceCodes').split(',').forEach(c => pm.expect(['200', '409']).to.include(c)));
pm.test('One officer at the end, and every earlier assignment is closed', () => {
  pm.expect(rows.length).to.be.at.least(2);
  pm.expect(rows.filter(r => r.endedAt === null).length).to.eql(1);
});"""),
    req("T45a Investigation actions of all own cases", "GET", "/actions?limit=50", token="officerToken", tests=status("T45: 200 OK", 200) + """
const list = pm.response.json();
pm.test('With case, department and who recorded it', () => {
  pm.expect(list.meta.total).to.be.at.least(1);
  list.data.forEach(a => pm.expect(a).to.include.keys('type', 'status', 'note', 'case', 'department', 'performedBy'));
});"""),
    req("T45b Only pending ones", "GET", "/actions?status=PENDING", token="officerToken", tests=status("T45: 200 OK", 200) + """
pm.test('Filter works', () => pm.response.json().data.forEach(a => pm.expect(a.status).to.eql('PENDING')));"""),
    req("T45c Reporters have no access", "GET", "/actions", token="reporterToken", tests=status("T45: 403 Forbidden", 403)),
    req("T45d Another department sees none of them", "GET", "/actions", token="balanceHeadToken", prerequest=NEEDS_ADMIN, tests=status("T45: 200 OK", 200) + """
pm.test('Empty', () => pm.expect(pm.response.json().meta.total).to.eql(0));"""),
], desc="Automatic assignment with equal and with different workloads, reports and assignments at the same moment, and the list of investigation actions. "
        "Uses a department of its own, which only the Super Admin can create: without adminPassword these requests are skipped.")

logout = folder("11. Logout", [
    req("T16a Reporter logs out", "POST", "/auth/logout", token="reporterToken", tests="""
pm.test('T16 logout: 204 No Content', () => pm.response.to.have.status(204));"""),
    req("T16b Reusing the old token is rejected", "GET", "/auth/me", token="reporterToken", tests="""
pm.test('T16: 401 after logout', () => pm.response.to.have.status(401));
pm.test('Token reported as revoked', () => pm.expect(pm.response.json().message).to.match(/revoked/i));"""),
])

collection = {
    "info": {
        "_postman_id": str(uuid.uuid5(uuid.NAMESPACE_URL, 'srtd-collection')),
        "name": "SRTD - Scam-Report Triage Desk API",
        "description": "CS-301L project API tests: test cases T01-T16 (Version 1), T17-T24 (roles and departments), T25-T29 (report management and assignment), T30-T35 (investigation and scam intelligence) T36-T41 (management and analytics) and T42-T45 (workload and simultaneous requests), plus setup and extra checks. "
                       "Run in order with the Collection Runner or Newman against a seeded database.",
        "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    "item": [health, auth, reports, security, workflow, audit, roles, phase2, phase3, phase4, phase5, logout],
    "variable": [],
}

root = os.path.join(os.path.dirname(__file__), '..', 'postman')
os.makedirs(root, exist_ok=True)
with open(os.path.join(root, 'SRTD.postman_collection.json'), 'w') as f:
    json.dump(collection, f, indent=2)

def env(name, values):
    return {"id": str(uuid.uuid5(uuid.NAMESPACE_URL, name)), "name": name,
            "values": [{"key": k, "value": v, "type": "default", "enabled": True} for k, v in values.items()],
            "_postman_variable_scope": "environment"}

common = {"reporterEmail": "reporter1@srtd.test", "officerEmail": "officer1@srtd.test", "headEmail": "head1@srtd.test",
          "generalOfficerEmail": "officer2@srtd.test", "onlineOfficerEmail": "officer3@srtd.test", "demoPassword": "Demo@1234",
          "adminEmail": "admin@srtd.test", "adminPassword": "Demo@1234", "reporterToken": "", "officerToken": "", "reporterId": ""}
with open(os.path.join(root, 'SRTD.local.postman_environment.json'), 'w') as f:
    json.dump(env("SRTD local", {"baseUrl": "http://localhost:3000/api", **common,
                                 "ciJwtSecret": "set-this-to-your-local-JWT_SECRET-to-test-expiry"}), f, indent=2)
with open(os.path.join(root, 'ci.postman_environment.json'), 'w') as f:
    json.dump(env("SRTD CI", {"baseUrl": "http://localhost:3000/api", **common, "ciJwtSecret": "ci-only-secret"}), f, indent=2)
count = sum(len(fo['item']) for fo in collection['item'])
print(f"wrote collection with {count} requests")
