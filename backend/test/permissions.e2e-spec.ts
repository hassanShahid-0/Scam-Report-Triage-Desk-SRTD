import { Role } from '../src/common/enums';
import { TestApi, TestUser } from './support/test-api';

/**
 * Every route of the API and the roles that may call it: R reporter, O officer, H head, A admin.
 * '-' means that no login is needed. This table is the role permission matrix of the project
 * (docs/ROLE_PERMISSIONS.md): a new route has to be added here, otherwise the first test fails.
 *
 * It answers "may this role do this at all?". Whether somebody may do it with one particular report,
 * case or officer is decided by ownership and department, see access.e2e-spec.ts.
 */
const ACCESS: Record<string, string> = {
  'GET /health': '-',
  'POST /auth/register': '-',
  'POST /auth/login': '-',
  'POST /auth/logout': 'ROHA',
  'GET /auth/me': 'ROHA',
  'PATCH /auth/me': 'ROHA',
  'POST /auth/change-password': 'ROHA',

  'POST /reports': 'R',
  'GET /reports': 'ROHA',
  'GET /reports/:id': 'ROHA',
  'PATCH /reports/:id': 'R',
  'DELETE /reports/:id': 'ROH',
  'GET /reports/:id/timeline': 'ROHA',
  'POST /reports/:id/evidence': 'ROH',
  'GET /reports/:id/evidence/:evidenceId': 'ROHA',
  'PATCH /reports/:id/status': 'OH',
  'GET /reports/:id/matches': 'OHA',
  'GET /reports/:id/matches/:relatedId': 'OHA',
  'GET /reports/:id/notes': 'OHA',
  'POST /reports/:id/notes': 'OH',
  'POST /reports/:id/head-review': 'OH',
  'PATCH /reports/:id/head-review': 'HA',

  'GET /reports/unassigned': 'HA',
  'GET /reports/:id/assignments': 'OHA',
  'POST /reports/:id/assignments': 'HA',
  'PATCH /reports/:id/assign': 'HA',
  'PATCH /reports/:id/department': 'HA',
  'PATCH /reports/:id/escalate': 'H',

  'POST /cases': 'OH',
  'GET /cases': 'OHA',
  'GET /cases/:id': 'OHA',
  'PATCH /cases/:id': 'OH',
  'DELETE /cases/:id': 'OH',
  'POST /cases/:id/reports': 'OH',
  'DELETE /cases/:id/reports/:reportId': 'OH',
  'GET /cases/:id/notes': 'OHA',
  'POST /cases/:id/notes': 'OH',
  'POST /cases/:id/actions': 'OH',
  'GET /actions': 'OHA',
  'PATCH /actions/:id': 'OH',

  'GET /indicators': 'OHA',
  'GET /indicators/repeated': 'OHA',
  'GET /indicators/:id': 'OHA',
  'GET /indicators/:id/reports': 'OHA',
  'GET /indicators/:id/cases': 'OHA',
  'PATCH /indicators/:id': 'OHA',
  'GET /scam-types': 'ROHA',
  'POST /scam-types': 'OHA',
  'PATCH /scam-types/:id': 'OHA',
  'DELETE /scam-types/:id': 'OHA',

  'GET /officers': 'HA',
  'POST /officers': 'H',
  'GET /officers/:id': 'HA',
  'PATCH /officers/:id': 'HA',
  'PATCH /officers/:id/status': 'HA',
  'GET /officers/:id/performance': 'OHA',
  'GET /heads': 'A',
  'POST /heads': 'A',
  'GET /heads/:id': 'A',
  'PATCH /heads/:id': 'A',
  'PATCH /heads/:id/status': 'A',
  'GET /users': 'HA',
  'GET /users/officers': 'OHA',
  'POST /users/officers': 'H',
  'POST /users/heads': 'A',
  'PATCH /users/:id/status': 'A',

  'GET /departments': 'ROHA',
  'GET /departments/:id': 'OHA',
  'POST /departments': 'A',
  'PATCH /departments/:id': 'A',
  'DELETE /departments/:id': 'A',
  'GET /departments/:id/officers': 'HA',
  'GET /departments/:id/reports': 'OHA',
  'GET /departments/:id/workload': 'HA',
  'POST /departments/:id/members': 'A',
  'PATCH /departments/:id/members/:userId': 'HA',

  'GET /dashboard/summary': 'ROHA',
  'GET /dashboard/hotspots': 'OHA',
  'GET /analytics/reports': 'OHA',
  'GET /analytics/cases': 'OHA',
  'GET /analytics/losses': 'OHA',
  'GET /analytics/indicators': 'OHA',
  'GET /analytics/departments': 'HA',
  'GET /analytics/officers': 'HA',
  'GET /audit-logs': 'OHA',
};

const LETTER = {
  [Role.REPORTER]: 'R',
  [Role.OFFICER]: 'O',
  [Role.HEAD]: 'H',
  [Role.ADMIN]: 'A',
};
const NOBODY = '00000000-0000-4000-8000-000000000000';

type Method = 'get' | 'post' | 'patch' | 'delete';
interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
}

describe('Role permission matrix (e2e)', () => {
  let api: TestApi;

  beforeAll(async () => {
    api = await TestApi.start();
  });
  beforeEach(() => api.resetRateLimits());
  afterAll(() => api.stop());

  /** Calls a route with an id that does not exist, so nobody changes anything. */
  const call = (route: string, as?: TestUser) => {
    const [method, path] = route.split(' ');
    return api.send(method.toLowerCase() as Method, path.replace(/:\w+/g, NOBODY), as);
  };
  const entries = async () =>
    (await api.db.query('SELECT count(*)::int AS n FROM audit_logs'))[0].n as number;

  it('the table contains every route of the application', () => {
    const { stack } = api.app.getHttpAdapter().getInstance().router as { stack: Layer[] };
    const routes = stack.flatMap(({ route }) =>
      route?.path.startsWith('/api/') && !/\*|\/docs/.test(route.path)
        ? Object.keys(route.methods).map((m) => `${m.toUpperCase()} ${route.path.slice(4)}`)
        : [],
    );
    expect([...routes].sort()).toEqual(Object.keys(ACCESS).sort());
  });

  it('nothing except registration, login and the health check works without a token', async () => {
    for (const route of Object.keys(ACCESS)) {
      const { status } = await call(route);
      expect({ route, refused: status === 401 }).toEqual({ route, refused: ACCESS[route] !== '-' });
    }
  });

  it.each(Object.values(Role))('%s: exactly the routes of the table', async (role) => {
    const user = await api.user(role, role === Role.REPORTER ? [] : [await api.department()]);
    const before = await entries();
    const allowed: string[] = [];
    // Logging out would end the session of this test.
    const routes = Object.keys(ACCESS).filter((r) => r !== 'POST /auth/logout');
    for (const route of routes) {
      const { status, body } = await call(route, user);
      const refused = status === 403 && /permission to perform this action/.test(body.message);
      if (!refused) allowed.push(route);
    }
    expect(allowed).toEqual(
      routes.filter((r) => ACCESS[r] === '-' || ACCESS[r].includes(LETTER[role])),
    );
    expect(await entries()).toBe(before); // refused and invalid requests leave no trace in the audit log
  });
});
