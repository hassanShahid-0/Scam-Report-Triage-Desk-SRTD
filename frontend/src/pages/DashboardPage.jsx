import { lazy } from 'react';
import { useAuth } from '../hooks/useAuth';

const AdminDashboard = lazy(() => import('./dashboard/AdminDashboard'));
const HeadDashboard = lazy(() => import('./dashboard/HeadDashboard'));
const OfficerDashboard = lazy(() => import('./dashboard/OfficerDashboard'));
const ReporterDashboard = lazy(() => import('./dashboard/ReporterDashboard'));

const DASHBOARDS = { REPORTER: ReporterDashboard, OFFICER: OfficerDashboard, HEAD: HeadDashboard, ADMIN: AdminDashboard };

/** Reporters: own reports. Officers: own work. Heads: their departments. Admins: the whole system. */
export default function DashboardPage() {
  const { user } = useAuth();
  const Dashboard = DASHBOARDS[user.role];
  return <Dashboard />;
}
