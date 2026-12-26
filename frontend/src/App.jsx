import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import ProtectedRoute from './components/ProtectedRoute';
import RoleRoute from './components/RoleRoute';
import { useAuth } from './hooks/useAuth';
import LoginPage from './pages/LoginPage';
import { STAFF_ROLES } from './utils/constants';

// The code of a page is loaded when somebody opens it, so a reporter never downloads the charts of the staff.
const ActionsPage = lazy(() => import('./pages/ActionsPage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const AssignmentQueuePage = lazy(() => import('./pages/AssignmentQueuePage'));
const AuditLogPage = lazy(() => import('./pages/AuditLogPage'));
const CaseCreatePage = lazy(() => import('./pages/CaseCreatePage'));
const CaseDetailsPage = lazy(() => import('./pages/CaseDetailsPage'));
const CasesListPage = lazy(() => import('./pages/CasesListPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const DepartmentDetailsPage = lazy(() => import('./pages/DepartmentDetailsPage'));
const DepartmentsPage = lazy(() => import('./pages/DepartmentsPage'));
const HeadDetailsPage = lazy(() => import('./pages/HeadDetailsPage'));
const IndicatorDetailsPage = lazy(() => import('./pages/IndicatorDetailsPage'));
const IntelligencePage = lazy(() => import('./pages/IntelligencePage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const OfficerDetailsPage = lazy(() => import('./pages/OfficerDetailsPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const ReportDetailsPage = lazy(() => import('./pages/ReportDetailsPage'));
const ReportFormPage = lazy(() => import('./pages/ReportFormPage'));
const ReportsListPage = lazy(() => import('./pages/ReportsListPage'));
const ScamTypesPage = lazy(() => import('./pages/ScamTypesPage'));
const StaffListPage = lazy(() => import('./pages/StaffListPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const WorkloadPage = lazy(() => import('./pages/WorkloadPage'));

/** Only admins see all accounts. Heads had their staff here before they got the page of officers. */
function AccountsRoute() {
  const { isAdmin } = useAuth();
  return isAdmin ? <UsersPage /> : <Navigate to="/officers" replace />;
}

/**
 * 28 application routes + 404: the 12 of Version 1; departments, department details, accounts and the
 * queue of unassigned reports; flagged reports, new case, scam intelligence and its details;
 * analytics, the OTHER queue, officers, workload and department heads; investigation actions.
 */
export default function App() {
  return (
    // The pages inside the layout have their own placeholder there; this one is for registration and 404.
    <Suspense fallback={null}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/reports" element={<ReportsListPage />} />
            <Route path="/reports/:id" element={<ReportDetailsPage />} />
            <Route path="/profile" element={<ProfilePage />} />

            <Route element={<RoleRoute roles={['REPORTER']} />}>
              <Route path="/reports/new" element={<ReportFormPage />} />
              <Route path="/reports/:id/edit" element={<ReportFormPage />} />
            </Route>

            <Route element={<RoleRoute roles={STAFF_ROLES} />}>
              <Route path="/reports/flagged" element={<ReportsListPage key="flagged" flagged />} />
              <Route path="/intelligence" element={<IntelligencePage />} />
              <Route path="/intelligence/:id" element={<IndicatorDetailsPage />} />
              <Route path="/cases" element={<CasesListPage />} />
              <Route path="/cases/:id" element={<CaseDetailsPage />} />
              <Route path="/actions" element={<ActionsPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/scam-types" element={<ScamTypesPage />} />
              <Route path="/audit-log" element={<AuditLogPage />} />
              <Route path="/departments" element={<DepartmentsPage />} />
              <Route path="/departments/:id" element={<DepartmentDetailsPage />} />
            </Route>

            <Route element={<RoleRoute roles={['OFFICER', 'HEAD']} />}>
              <Route path="/cases/new" element={<CaseCreatePage />} />
            </Route>

            <Route element={<RoleRoute roles={['HEAD', 'ADMIN']} />}>
              <Route path="/assignments" element={<AssignmentQueuePage key="all" />} />
              <Route path="/assignments/other" element={<AssignmentQueuePage key="other" other />} />
              <Route path="/officers" element={<StaffListPage key="officer" kind="officer" />} />
              <Route path="/officers/:id" element={<OfficerDetailsPage />} />
              <Route path="/workload" element={<WorkloadPage />} />
              <Route path="/users" element={<AccountsRoute />} />
            </Route>

            <Route element={<RoleRoute roles={['ADMIN']} />}>
              <Route path="/heads" element={<StaffListPage key="head" kind="head" />} />
              <Route path="/heads/:id" element={<HeadDetailsPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
