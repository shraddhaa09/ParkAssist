import { PasswordInput } from '../../components/ui';
import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { staffApi } from '../../api/staffApi';
import { getErrorMessage } from '../../api/client';
import type { StaffMember, UserRole } from '../../types';
import { Alert } from '../../components/common/Alert';
import { Modal } from '../../components/common/Modal';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import {
  Users,
  UserPlus,
  Shield,
  LogIn,
  ArrowRightLeft,
  CheckCircle,
  XCircle,
  User,
  Lock,
} from 'lucide-react';
import { tr, trNode } from '../../i18n';

export const StaffManagementTab: React.FC = () => {
  const { t } = useLanguage();
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // New Staff Form State
  const [formData, setFormData] = useState<{
    name: string;
    username: string;
    password: string;
    role: UserRole;
    shiftZone: string;
  }>({
    name: '',
    username: '',
    password: '',
    role: 'STAFF_ENTRY',
    shiftZone: tr('Morning Shift (Gate A)'),
  });

  const fetchStaff = async () => {
    try {
      const data = await staffApi.listStaff();
      setStaffList(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStaff();
  }, []);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    try {
      await staffApi.createStaff({
        name: formData.name,
        username: formData.username,
        password: formData.password,
        role: formData.role,
        shiftZone: formData.shiftZone,
      });

      setIsModalOpen(false);
      setSuccess(tr('Staff account "{0}" created successfully!', { 0: formData.username }));
      setFormData({
        name: '',
        username: '',
        password: '',
        role: 'STAFF_ENTRY',
        shiftZone: tr('Morning Shift (Gate A)'),
      });
      await fetchStaff();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleToggleActive = async (staff: StaffMember) => {
    try {
      await staffApi.updateStaff(staff.id, {
        name: staff.name,
        shiftZone: staff.shiftZone || undefined,
        active: !staff.active,
      });
      setSuccess(tr('Staff "{0}" updated successfully!', { 0: staff.username }));
      await fetchStaff();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-600" />
            {t('staffManagement')}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {tr('Create individual operator accounts for Entry staff and Exit staff with assigned shift zones')}
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold shadow-md hover:bg-brand-700 transition-all cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          {tr('Add Staff Member')}
        </button>
      </div>

      {error && <Alert type="error" message={error} onClose={() => setError(null)} />}
      {success && <Alert type="success" message={success} onClose={() => setSuccess(null)} />}

      {/* Staff Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex justify-between items-center">
          <h4 className="text-sm font-bold text-slate-900">{tr('Facility Operators')}</h4>
          <span className="text-xs font-semibold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
            {trNode('{0} Accounts', { 0: staffList.length })}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-gradient-to-r from-brand-50 via-indigo-50/70 to-sky-50/60 text-indigo-900/80 uppercase font-bold tracking-wider border-b border-indigo-100">
              <tr>
                <th className="px-4 py-3">{tr('Staff Name')}</th>
                <th className="px-4 py-3">{tr('Username')}</th>
                <th className="px-4 py-3">{tr('Assigned Role')}</th>
                <th className="px-4 py-3">{tr('Shift Zone')}</th>
                <th className="px-4 py-3">{tr('Account Status')}</th>
                <th className="px-4 py-3 text-right">{tr('Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staffList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-slate-400">
                    {tr('No staff accounts created yet.')}
                  </td>
                </tr>
              ) : (
                staffList.map((staff) => (
                  <tr key={staff.id} className="transition-colors hover:bg-brand-50/50">
                    <td className="px-4 py-3 font-bold text-slate-900">{staff.name}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-700">
                      {staff.username}
                    </td>
                    <td className="px-4 py-3">
                      {staff.role === 'STAFF_ENTRY' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <LogIn className="w-3.5 h-3.5" />
                          {t('STAFF_ENTRY')}
                        </span>
                      )}
                      {staff.role === 'STAFF_EXIT' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          {t('STAFF_EXIT')}
                        </span>
                      )}
                      {staff.role === 'ADMIN' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-100 text-purple-800 border border-purple-200">
                          <Shield className="w-3.5 h-3.5" />
                          {t('ADMIN')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 font-medium">
                      {staff.shiftZone || '-'}
                    </td>
                    <td className="px-4 py-3">
                      {staff.active ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <CheckCircle className="w-3.5 h-3.5 fill-emerald-500 text-white" />{' '}{tr('Active')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-600 font-bold">
                          <XCircle className="w-3.5 h-3.5 fill-red-500 text-white" />{' '}{tr('Inactive')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {staff.role !== 'ADMIN' && (
                        <button
                          onClick={() => handleToggleActive(staff)}
                          className={`px-3 py-1 rounded-lg text-xs font-bold border transition-colors ${
                            staff.active
                              ? 'text-red-700 bg-red-50 border-red-200 hover:bg-red-100'
                              : 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                          }`}
                        >
                          {staff.active ? tr('Deactivate') : tr('Activate')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE STAFF MODAL */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={tr('Create New Staff Member')}
        maxWidth="md"
      >
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Full Name')}
            </label>
            <div className="relative rounded-xl shadow-xs">
              <div className="absolute inset-y-0 left-0 z-10 pl-3 flex items-center pointer-events-none text-slate-400">
                <User className="w-4 h-4" />
              </div>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder={tr('e.g. Ramesh Patil')}
                className="block w-full pl-10 pr-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Username')}
            </label>
            <input
              type="text"
              required
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
              placeholder={tr('e.g. entry_ramesh')}
              className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Password')}
            </label>
            <div className="relative rounded-xl shadow-xs">
              <div className="absolute inset-y-0 left-0 z-10 pl-3 flex items-center pointer-events-none text-slate-400">
                <Lock className="w-4 h-4" />
              </div>
              <PasswordInput
                required
                minLength={8}
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                placeholder={tr('Min 8 characters')}
                inputClassName="block w-full pl-10 pr-10 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Assigned Role')}
            </label>
            <select
              value={formData.role}
              onChange={(e) => setFormData({ ...formData, role: e.target.value as UserRole })}
              className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 bg-white font-medium"
            >
              <option value="STAFF_ENTRY">{trNode('{0} (Vehicle Entry & Allocation)', { 0: t('STAFF_ENTRY') })}</option>
              <option value="STAFF_EXIT">{trNode('{0} (Checkout & Payment Processing)', { 0: t('STAFF_EXIT') })}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              {tr('Shift Zone / Gate')}
            </label>
            <input
              type="text"
              value={formData.shiftZone}
              onChange={(e) => setFormData({ ...formData, shiftZone: e.target.value })}
              placeholder={tr('e.g. Gate 1 Morning Shift')}
              className="block w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 font-medium"
            />
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {tr('Cancel')}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-brand-600 text-white text-xs font-bold hover:bg-brand-700 shadow-md"
            >
              {tr('Create Staff')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
