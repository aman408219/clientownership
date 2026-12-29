import React, { useEffect, useState } from 'react';
import { ChevronRight, KeyRound, UserPlus } from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import type { PublicUser, UserRole } from '../types';
import { MemberDetailDrawer } from './MemberDetailDrawer';
import { formatDate, Modal, StatusText } from './SharedUI';

const ROLE_DOT: Record<UserRole, string> = {
  admin: 'bg-indigo-500',
  agent: 'bg-sky-500',
  broker: 'bg-teal-500',
};

interface BrokersViewProps {
  currentUser: PublicUser;
  onDataChanged: () => void;
  onOpenClient?: (clientId: string) => void;
  refreshSignal: number;
}

export function BrokersView({
  currentUser,
  onDataChanged,
  onOpenClient,
  refreshSignal,
}: BrokersViewProps) {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  // Add user modal
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('broker');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [reraNumber, setReraNumber] = useState('');
  const [pan, setPan] = useState('');

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<PublicUser | null>(null);
  const [newPassword, setNewPassword] = useState('');

  async function load() {
    try {
      const res = await api.listUsers();
      setUsers(res.users);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to load users.');
    }
  }

  useEffect(() => {
    load();
  }, [refreshSignal]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createUser({
        name: name.trim(),
        loginId: loginId.trim().toLowerCase(),
        password,
        role,
        company: company.trim(),
        phone: phone.trim(),
        email: email.trim(),
        reraNumber: reraNumber.trim(),
        pan: pan.trim(),
      });
      setAddOpen(false);
      setName('');
      setLoginId('');
      setPassword('');
      setCompany('');
      setPhone('');
      setEmail('');
      setReraNumber('');
      setPan('');
      toast.success('Account created with Pending KYC status.');
      load();
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to create user.');
    }
  }

  async function toggleStatus(u: PublicUser) {
    try {
      await api.setUserStatus(u.id, !u.isActive);
      toast.success(`${u.name} ${!u.isActive ? 'enabled' : 'disabled'}.`);
      load();
      onDataChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to update account status.');
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await api.resetUserPassword(resetTarget.id, newPassword);
      toast.success(`Password reset for ${resetTarget.name}. Active sessions revoked.`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Failed to reset password.');
    }
  }

  const filtered = users.filter((u) => {
    if (roleFilter !== 'all' && u.role !== roleFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        u.name.toLowerCase().includes(q) ||
        u.loginId.toLowerCase().includes(q) ||
        (u.company || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const selectedUser = selectedUserId
    ? users.find((u) => u.id === selectedUserId) || null
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            Brokers & Company Agents
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Provision unique partner logins, manage accounts, or click any row to inspect full KYC, clients, disputes, and activity.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59] whitespace-nowrap"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Add Broker / Agent
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, login ID, or firm..."
          className="flex-1 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-[#0F766E] focus:outline-none"
        />
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="all">All Roles</option>
          <option value="agent">Company Agents</option>
          <option value="broker">External Brokers</option>
          <option value="admin">Administrators</option>
        </select>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="max-h-[calc(100dvh-260px)] min-h-[260px] overflow-auto overscroll-x-contain">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-medium text-slate-500 shadow-[inset_0_-1px_0_#e2e8f0]">
              <tr>
                <th className="px-5 py-3">Name & Login ID</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Company / Contact</th>
                <th className="px-4 py-3">KYC</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((u) => (
                <tr
                  key={u.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`View full details for ${u.name}`}
                  onClick={() => setSelectedUserId(u.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedUserId(u.id);
                    }
                  }}
                  className="group cursor-pointer transition-colors duration-150 hover:bg-teal-50/40 focus:bg-teal-50/40 focus:outline-none"
                >
                  <td className="px-5 py-3">
                    <p className="font-medium text-slate-900 transition-colors group-hover:text-[#0F766E]">
                      {u.name}
                    </p>
                    <p className="font-mono text-xs text-slate-500">{u.loginId}</p>
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <span className={`h-2 w-2 rounded-full ${ROLE_DOT[u.role]}`} />
                      {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <p className="text-slate-800">{u.company || '—'}</p>
                    <p className="font-mono text-[11px]">{u.phone || u.email || '—'}</p>
                  </td>
                  <td className="px-4 py-3">
                    <StatusText value={u.kycStatus} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusText value={u.isActive ? 'Active' : 'Disabled'} />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">
                    {formatDate(u.createdAt)}
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setResetTarget(u);
                          setNewPassword('');
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <KeyRound className="h-3 w-3" />
                        Reset
                      </button>
                      <button
                        type="button"
                        disabled={u.id === currentUser.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleStatus(u);
                        }}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {u.isActive ? 'Disable' : 'Enable'}
                      </button>
                      <ChevronRight className="h-4 w-4 text-slate-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#0F766E]" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <MemberDetailDrawer
        user={selectedUser}
        currentUser={currentUser}
        onClose={() => setSelectedUserId(null)}
        onOpenClient={onOpenClient}
        onResetPassword={(target) => {
          setResetTarget(target);
          setNewPassword('');
        }}
        onToggleStatus={toggleStatus}
        onKycUpdated={(updated) => {
          setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
          onDataChanged();
        }}
      />

      <Modal open={addOpen} title="Add New Account" onClose={() => setAddOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Full Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Role *</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="broker">External Broker</option>
                <option value="agent">Company Agent</option>
                <option value="admin">Administrator</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Unique Login ID *</label>
              <input
                type="text"
                required
                pattern="[a-z0-9._\-]+"
                value={loginId}
                onChange={(e) => setLoginId(e.target.value.toLowerCase())}
                placeholder="broker.name"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Initial Password *</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Firm / Company</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Phone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">RERA Number</label>
              <input
                type="text"
                value={reraNumber}
                onChange={(e) => setReraNumber(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">PAN</label>
              <input
                type="text"
                value={pan}
                onChange={(e) => setPan(e.target.value.toUpperCase())}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
            >
              Create Account
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(resetTarget)}
        title="Reset Account Password"
        subtitle={resetTarget ? `${resetTarget.name} (${resetTarget.loginId})` : undefined}
        onClose={() => setResetTarget(null)}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              New Password (8+ characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59]"
            >
              Reset Password
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
