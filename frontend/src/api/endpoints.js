import api from './client';

const body = (res) => res.data;

export const authApi = {
  login: (credentials) => api.post('/auth/login', credentials).then(body),
  register: (data) => api.post('/auth/register', data).then(body),
  logout: () => api.post('/auth/logout', null, { silent: true }),
  me: () => api.get('/auth/me', { silent: true }).then(body),
  updateProfile: (data) => api.patch('/auth/me', data).then(body),
  changePassword: (data) => api.post('/auth/change-password', data).then(body),
};

export const reportsApi = {
  list: (params) => api.get('/reports', { params }).then(body),
  get: (id) => api.get(`/reports/${id}`).then(body),
  create: (data) => api.post('/reports', data).then(body),
  update: (id, data) => api.patch(`/reports/${id}`, data).then(body),
  updateStatus: (id, data) => api.patch(`/reports/${id}/status`, data).then(body),
  remove: (id) => api.delete(`/reports/${id}`),
  matches: (id) => api.get(`/reports/${id}/matches`).then(body),
  /** Limited look at a matching report of a colleague. */
  relatedReport: (id, relatedId) => api.get(`/reports/${id}/matches/${relatedId}`).then(body),
  notes: (id) => api.get(`/reports/${id}/notes`).then(body),
  addNote: (id, text) => api.post(`/reports/${id}/notes`, { body: text }).then(body),
  askHead: (id, reason) => api.post(`/reports/${id}/head-review`, { reason }).then(body),
  answerOfficer: (id, answer) => api.patch(`/reports/${id}/head-review`, { answer }).then(body),
  assignments: (id) => api.get(`/reports/${id}/assignments`).then(body),
  /** Waiting reports the user may assign (heads and admins). */
  unassigned: (params) => api.get('/reports/unassigned', { params }).then(body),
  assign: (id, data) => api.patch(`/reports/${id}/assign`, data).then(body),
  escalate: (id, data) => api.patch(`/reports/${id}/escalate`, data).then(body),
  moveToDepartment: (id, data) => api.patch(`/reports/${id}/department`, data).then(body),
  uploadEvidence: (id, file, onProgress) => {
    const form = new FormData();
    form.append('file', file);
    return api
      .post(`/reports/${id}/evidence`, form, {
        onUploadProgress: (e) => onProgress?.(e.total ? Math.round((e.loaded / e.total) * 100) : 0),
      })
      .then(body);
  },
  downloadEvidence: (id, evidenceId) =>
    api.get(`/reports/${id}/evidence/${evidenceId}`, { responseType: 'blob' }).then(body),
};

export const casesApi = {
  list: (params) => api.get('/cases', { params }).then(body),
  get: (id) => api.get(`/cases/${id}`).then(body),
  create: (data) => api.post('/cases', data).then(body),
  update: (id, data) => api.patch(`/cases/${id}`, data).then(body),
  remove: (id) => api.delete(`/cases/${id}`),
  linkReport: (id, reportId) => api.post(`/cases/${id}/reports`, { reportId }).then(body),
  unlinkReport: (id, reportId) => api.delete(`/cases/${id}/reports/${reportId}`),
  notes: (id) => api.get(`/cases/${id}/notes`).then(body),
  addNote: (id, text) => api.post(`/cases/${id}/notes`, { body: text }).then(body),
  addAction: (id, data) => api.post(`/cases/${id}/actions`, data).then(body),
  updateAction: (actionId, data) => api.patch(`/actions/${actionId}`, data).then(body),
};

/** The actions of all cases. They are recorded and changed with casesApi. */
export const actionsApi = {
  list: (params) => api.get('/actions', { params }).then(body),
};

/** Scam intelligence: phone numbers, accounts, websites... and the reports and cases they appear in. */
export const indicatorsApi = {
  list: (params) => api.get('/indicators', { params }).then(body),
  repeated: (params) => api.get('/indicators/repeated', { params }).then(body),
  get: (id) => api.get(`/indicators/${id}`).then(body),
  reports: (id, params) => api.get(`/indicators/${id}/reports`, { params }).then(body),
  cases: (id, params) => api.get(`/indicators/${id}/cases`, { params }).then(body),
  /** null: follow the number of reports again. */
  setRisk: (id, riskLevel) => api.patch(`/indicators/${id}`, { riskLevel }).then(body),
};

export const scamTypesApi = {
  list: (params) => api.get('/scam-types', { params }).then(body),
  create: (data) => api.post('/scam-types', data).then(body),
  update: (id, data) => api.patch(`/scam-types/${id}`, data).then(body),
  remove: (id) => api.delete(`/scam-types/${id}`),
};

export const auditApi = {
  list: (params) => api.get('/audit-logs', { params }).then(body),
};

export const dashboardApi = {
  summary: () => api.get('/dashboard/summary').then(body),
  hotspots: (params) => api.get('/dashboard/hotspots', { params }).then(body),
};

/** Charts and statistics. Every call accepts the same filters. */
export const analyticsApi = {
  reports: (params) => api.get('/analytics/reports', { params }).then(body),
  cases: (params) => api.get('/analytics/cases', { params }).then(body),
  losses: (params) => api.get('/analytics/losses', { params }).then(body),
  indicators: (params) => api.get('/analytics/indicators', { params }).then(body),
  /** Heads and admins only. */
  departments: (params) => api.get('/analytics/departments', { params }).then(body),
  officers: (params) => api.get('/analytics/officers', { params }).then(body),
};

/** All accounts. Officers and heads are created and changed with officersApi and headsApi. */
export const usersApi = {
  /** Officers and heads who can be given work, optionally of one department. */
  officers: (departmentId) => api.get('/users/officers', { params: { departmentId } }).then(body),
  list: (params) => api.get('/users', { params }).then(body),
  setStatus: (id, isActive) => api.patch(`/users/${id}/status`, { isActive }).then(body),
};

/** Accounts of one kind of staff. departmentIds is always the complete list. */
const staffApi = (path) => ({
  list: (params) => api.get(path, { params }).then(body),
  get: (id) => api.get(`${path}/${id}`).then(body),
  create: (data) => api.post(path, data).then(body),
  update: (id, data) => api.patch(`${path}/${id}`, data).then(body),
  setStatus: (id, isActive) => api.patch(`${path}/${id}/status`, { isActive }).then(body),
});

/** Heads create and change the officers of their departments, admins oversee all of them. */
export const officersApi = {
  ...staffApi('/officers'),
  performance: (id, params) => api.get(`/officers/${id}/performance`, { params }).then(body),
};

/** Admins only. */
export const headsApi = staffApi('/heads');

export const departmentsApi = {
  /** Reporters get only names and descriptions, staff also the numbers of their departments. */
  list: () => api.get('/departments').then(body),
  get: (id) => api.get(`/departments/${id}`).then(body),
  create: (data) => api.post('/departments', data).then(body),
  update: (id, data) => api.patch(`/departments/${id}`, data).then(body),
  /** 409 when anything refers to the department; then it can only be deactivated. */
  remove: (id) => api.delete(`/departments/${id}`),
  /** Who has how much work there (heads of the department and admins). */
  workload: (id) => api.get(`/departments/${id}/workload`).then(body),
  addMember: (id, data) => api.post(`/departments/${id}/members`, data).then(body),
  updateMember: (id, userId, data) => api.patch(`/departments/${id}/members/${userId}`, data).then(body),
};
