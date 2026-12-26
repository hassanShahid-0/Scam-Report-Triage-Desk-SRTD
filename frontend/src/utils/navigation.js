// The sidebar of each role: groups of links. It only decides what is shown. What somebody may open is
// checked by RoleRoute and, for every request, by the API.

const DASHBOARD = { to: '/dashboard', label: 'Dashboard', icon: 'speedometer2' };
const CREATE = { to: '/reports/new', label: 'Create report', icon: 'plus-square' };
export const PROFILE = { to: '/profile', label: 'Profile', icon: 'person-circle' };
const FLAGGED = { to: '/reports/flagged', label: 'Flagged reports', icon: 'flag' };
const UNASSIGNED = { to: '/assignments', label: 'Unassigned reports', icon: 'person-check', end: true };
const OTHER_QUEUE = { to: '/assignments/other', label: 'OTHER reports queue', icon: 'signpost-split' };
const CASES = { to: '/cases', label: 'Cases', icon: 'folder2' };
const ACTIONS = { to: '/actions', label: 'Investigation actions', icon: 'lightning-charge' };
const INTELLIGENCE = { to: '/intelligence', label: 'Scam intelligence', icon: 'diagram-3' };
const SCAM_TYPES = { to: '/scam-types', label: 'Scam types', icon: 'tags' };
const AUDIT_LOGS = { to: '/audit-log', label: 'Audit logs', icon: 'journal-text' };
// The page of one report belongs to the list, but the form and the flagged reports have their own link.
const reports = (label) => ({ to: '/reports', label, icon: 'file-earmark-text', match: /^\/reports(?!\/(new|flagged))/ });
const departments = (label) => ({ to: '/departments', label, icon: 'building' });
const officers = (label) => ({ to: '/officers', label, icon: 'people' });
const workload = { to: '/workload', label: 'Officer workload', icon: 'list-ol' };
const analytics = (label) => ({ to: '/analytics', label, icon: 'bar-chart' });

export const NAVIGATION = {
  REPORTER: [
    { links: [DASHBOARD, CREATE, reports('My reports')] },
  ],
  OFFICER: [
    { links: [DASHBOARD, reports('Assigned reports'), FLAGGED] },
    { title: 'Investigation', links: [CASES, ACTIONS, INTELLIGENCE] },
    { title: 'Department', links: [departments('My departments'), analytics('Analytics'), SCAM_TYPES, AUDIT_LOGS] },
  ],
  HEAD: [
    { links: [DASHBOARD] },
    { title: 'Reports', links: [reports('Department reports'), UNASSIGNED, OTHER_QUEUE, FLAGGED] },
    { title: 'Investigation', links: [CASES, ACTIONS, INTELLIGENCE] },
    { title: 'Department', links: [officers('Officer management'), workload, departments('My departments')] },
    { title: 'Oversight', links: [analytics('Department analytics'), SCAM_TYPES, AUDIT_LOGS] },
  ],
  ADMIN: [
    { links: [DASHBOARD] },
    {
      title: 'Organisation',
      links: [
        departments('Department management'),
        { to: '/heads', label: 'Head management', icon: 'person-badge' },
        officers('Officer overview'),
        workload,
        { to: '/users', label: 'All accounts', icon: 'person-lines-fill' },
      ],
    },
    { title: 'Reports and cases', links: [reports('All reports'), UNASSIGNED, OTHER_QUEUE, FLAGGED, { ...CASES, label: 'All cases' }, ACTIONS] },
    { title: 'Oversight', links: [analytics('System analytics'), INTELLIGENCE, SCAM_TYPES, AUDIT_LOGS] },
  ],
};

/** The bar at the bottom of a phone: the four pages that this role opens most. Everything else is in the menu. */
export const BOTTOM_NAVIGATION = {
  REPORTER: [DASHBOARD, { ...CREATE, label: 'Report' }, reports('My reports'), PROFILE],
  OFFICER: [DASHBOARD, reports('Assigned'), { ...FLAGGED, label: 'Flagged' }, CASES],
  HEAD: [DASHBOARD, reports('Reports'), { ...UNASSIGNED, label: 'Unassigned' }, officers('Officers')],
  ADMIN: [DASHBOARD, reports('Reports'), departments('Departments'), analytics('Analytics')],
};

/** Is this link the one of the open page? */
export function isCurrent({ to, end, match }, pathname) {
  if (match) return match.test(pathname);
  return pathname === to || (!end && pathname.startsWith(`${to}/`));
}

/** The link of the open page, for the icon beside its title. */
export function currentLink(role, pathname) {
  return NAVIGATION[role]?.flatMap((group) => group.links).find((link) => isCurrent(link, pathname));
}
