import React, { Suspense, lazy, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { Navbar } from '../../components/common/Navbar';
import { FacilitySettingsTab } from './FacilitySettingsTab';
import { AreasAndSlotsTab } from './AreasAndSlotsTab';
import { FeaturesTab } from './FeaturesTab';
import { PricingRulesTab } from './PricingRulesTab';
import { PaymentSettingsTab } from './PaymentSettingsTab';
import { StaffManagementTab } from './StaffManagementTab';
import { AuditLogsTab } from './AuditLogsTab';
import { Spinner } from '../../components/ui';
import { BarChart3, Building2, CreditCard, Banknote, ShieldAlert, Sparkles, Users, Warehouse } from 'lucide-react';
import { tr } from '../../i18n';

// Charts are loaded on demand to keep the operator consoles light.
const ReportsTab = lazy(() => import('./ReportsTab').then((module) => ({ default: module.ReportsTab })));

type AdminTab = 'REPORTS' | 'AREAS' | 'FEATURES' | 'PRICING' | 'PAYMENTS' | 'STAFF' | 'FACILITY' | 'AUDIT';

export const AdminDashboard: React.FC = () => {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<AdminTab>('REPORTS');

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'REPORTS', label: t('reportsAnalytics'), icon: <BarChart3 className="h-4 w-4" aria-hidden /> },
    { id: 'AREAS', label: t('parkingAreas'), icon: <Warehouse className="h-4 w-4" aria-hidden /> },
    { id: 'FEATURES', label: t('features'), icon: <Sparkles className="h-4 w-4" aria-hidden /> },
    { id: 'PRICING', label: t('pricingRules'), icon: <Banknote className="h-4 w-4" aria-hidden /> },
    { id: 'PAYMENTS', label: tr('Payments'), icon: <CreditCard className="h-4 w-4" aria-hidden /> },
    { id: 'STAFF', label: t('staffManagement'), icon: <Users className="h-4 w-4" aria-hidden /> },
    { id: 'FACILITY', label: t('facilitySettings'), icon: <Building2 className="h-4 w-4" aria-hidden /> },
    { id: 'AUDIT', label: t('auditLogs'), icon: <ShieldAlert className="h-4 w-4" aria-hidden /> },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <div className="sticky top-16 z-20 border-b border-indigo-100 bg-white/85 shadow-sm backdrop-blur no-print">
        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8" aria-label={tr('Administration')}>
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-all duration-150 active:scale-95 cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-brand-600 to-indigo-600 text-white shadow-md shadow-brand-600/25'
                    : 'text-slate-600 hover:bg-brand-50 hover:text-brand-700'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {activeTab === 'REPORTS' && (
          <Suspense fallback={<Spinner label={tr('Loading analytics…')} />}>
            <ReportsTab />
          </Suspense>
        )}
        {activeTab === 'AREAS' && <AreasAndSlotsTab />}
        {activeTab === 'FEATURES' && <FeaturesTab />}
        {activeTab === 'PRICING' && <PricingRulesTab />}
        {activeTab === 'PAYMENTS' && <PaymentSettingsTab />}
        {activeTab === 'STAFF' && <StaffManagementTab />}
        {activeTab === 'FACILITY' && <FacilitySettingsTab />}
        {activeTab === 'AUDIT' && <AuditLogsTab />}
      </main>
    </div>
  );
};
