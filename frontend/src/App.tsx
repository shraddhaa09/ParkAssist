import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { LoginPage } from './pages/auth/LoginPage';
import { OnboardingPage } from './pages/auth/OnboardingPage';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { EntryStaffDashboard } from './pages/staff/EntryStaffDashboard';
import { ExitStaffDashboard } from './pages/staff/ExitStaffDashboard';
import { LoadingSpinner } from './components/common/LoadingSpinner';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PlatformAuthProvider, RequirePlatformAdmin } from './platform/PlatformAuthContext';
import { SuperAdminLoginPage } from './pages/superadmin/SuperAdminLoginPage';
import { SuperAdminLayout } from './pages/superadmin/SuperAdminLayout';
import { OverviewPage } from './pages/superadmin/OverviewPage';
import { FacilitiesPage } from './pages/superadmin/FacilitiesPage';
import { RegisterFacilityPage } from './pages/superadmin/RegisterFacilityPage';
import { FacilityDetailPage } from './pages/superadmin/FacilityDetailPage';
import { RegistrationsPage } from './pages/superadmin/RegistrationsPage';
import { InvitationsPage } from './pages/superadmin/InvitationsPage';
import { AdminsPage } from './pages/superadmin/AdminsPage';
import { AnalyticsPage } from './pages/superadmin/AnalyticsPage';
import { AuditLogPage } from './pages/superadmin/AuditLogPage';
import { SettingsPage } from './pages/superadmin/SettingsPage';
import { AccountPage } from './pages/superadmin/AccountPage';
import { FindParkingPage } from './pages/public/FindParkingPage';
import { tr } from './i18n';

const AppContent: React.FC = () => {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [isOnboarding, setIsOnboarding] = useState(false);

  // Admin preview mode to allow testing entry and exit consoles directly
  const [adminViewOverride, setAdminViewOverride] = useState<'ADMIN' | 'ENTRY' | 'EXIT'>('ADMIN');

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <LoadingSpinner message={tr('Starting ParkAssist...')} />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    if (isOnboarding) {
      return <OnboardingPage onNavigateToLogin={() => setIsOnboarding(false)} />;
    }
    return <LoginPage onNavigateToOnboarding={() => setIsOnboarding(true)} />;
  }

  // Administrators can look at the operator consoles without signing in again.
  if (user.role === 'ADMIN') {
    const views: { id: 'ADMIN' | 'ENTRY' | 'EXIT'; label: string }[] = [
      { id: 'ADMIN', label: tr('Admin dashboard') },
      { id: 'ENTRY', label: tr('Entry console') },
      { id: 'EXIT', label: tr('Exit console') },
    ];
    return (
      <div className="relative">
        <div className="flex items-center justify-between gap-3 bg-slate-900 px-4 py-1.5 text-xs text-slate-300 no-print">
          <span className="hidden sm:inline">{tr('Viewing as administrator')}</span>
          <div className="flex gap-1" role="tablist" aria-label={tr('Switch view')}>
            {views.map((view) => (
              <button
                key={view.id}
                type="button"
                role="tab"
                aria-selected={adminViewOverride === view.id}
                onClick={() => setAdminViewOverride(view.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                  adminViewOverride === view.id ? 'bg-white text-slate-900' : 'hover:bg-slate-800 hover:text-white'
                }`}
              >
                {view.label}
              </button>
            ))}
          </div>
        </div>

        {adminViewOverride === 'ADMIN' && <AdminDashboard />}
        {adminViewOverride === 'ENTRY' && <EntryStaffDashboard />}
        {adminViewOverride === 'EXIT' && <ExitStaffDashboard />}
      </div>
    );
  }

  // Staff Entry Role
  if (user.role === 'STAFF_ENTRY') {
    return <EntryStaffDashboard />;
  }

  // Staff Exit Role
  if (user.role === 'STAFF_EXIT') {
    return <ExitStaffDashboard />;
  }

  return <AdminDashboard />;
};

/** The facility application (administrators and staff), unchanged in behaviour. */
const FacilityApp: React.FC = () => (
  <AuthProvider>
    <AppContent />
  </AuthProvider>
);

/** The Super Admin application is separate: its own sign-in, session storage and layout. */
const PlatformApp: React.FC = () => (
  <PlatformAuthProvider>
    <Routes>
      <Route path="login" element={<SuperAdminLoginPage />} />
      <Route element={<RequirePlatformAdmin><SuperAdminLayout /></RequirePlatformAdmin>}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<OverviewPage />} />
        <Route path="facilities" element={<FacilitiesPage />} />
        <Route path="facilities/new" element={<RegisterFacilityPage />} />
        <Route path="facilities/:id" element={<FacilityDetailPage />} />
        <Route path="registrations" element={<RegistrationsPage />} />
        <Route path="invitations" element={<InvitationsPage />} />
        <Route path="admins" element={<AdminsPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="audit" element={<AuditLogPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Route>
    </Routes>
  </PlatformAuthProvider>
);

/**
 * Subscribes to the language so that changing it anywhere re-renders every page in the new language.
 */
const AppRoutes: React.FC = () => {
  useLanguage();
  return (
    <Routes>
      <Route path="/super-admin/*" element={<PlatformApp />} />
      <Route path="/find-parking" element={<FindParkingPage />} />
      <Route path="*" element={<FacilityApp />} />
    </Routes>
  );
};

export const App: React.FC = () => (
  <LanguageProvider>
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  </LanguageProvider>
);

export default App;
