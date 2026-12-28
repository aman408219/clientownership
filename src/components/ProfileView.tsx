import React, { useState } from 'react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import type { PublicUser } from '../types';
import { formatDateTime, StatusText } from './SharedUI';

interface ProfileViewProps {
  user: PublicUser;
  onUserUpdated: (user: PublicUser) => void;
}

export function ProfileView({ user, onUserUpdated }: ProfileViewProps) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [email, setEmail] = useState(user.email || '');
  const [company, setCompany] = useState(user.company || '');

  // KYC form (all 4 required)
  const [reraNumber, setReraNumber] = useState(user.kycDetails.reraNumber || '');
  const [pan, setPan] = useState(user.kycDetails.pan || '');
  const [address, setAddress] = useState(user.kycDetails.address || '');
  const [bankDetails, setBankDetails] = useState(user.kycDetails.bankDetails || '');

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');


  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.updateProfile({ name, phone, email, company });
      onUserUpdated(res.user);
      toast.success('Profile details saved.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to save profile.');
    }
  }

  async function submitKyc(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await api.submitKyc({ reraNumber, pan, address, bankDetails });
      onUserUpdated(res.user);
      toast.success('KYC submission sent for administrator review.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to submit KYC.');
    }
  }

  async function changePass(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      toast.success('Password updated.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to update password.');
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-start justify-between border-b border-slate-200 pb-5">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            Profile & KYC Verification
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Login ID: <span className="font-mono font-medium">{user.loginId}</span> · Role:{' '}
            <span className="capitalize font-medium">{user.role}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500">KYC Status</p>
          <StatusText value={user.kycStatus} />
        </div>
      </div>


      {/* Profile Info */}
      <form
        onSubmit={saveProfile}
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-6"
      >
        <h3 className="text-base font-semibold text-slate-900">Account Information</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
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
        </div>
        <button
          type="submit"
          className="rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59]"
        >
          Save Profile
        </button>
      </form>

      {/* KYC Submission */}
      {user.role !== 'admin' && (
        <form
          onSubmit={submitKyc}
          className="space-y-4 rounded-lg border border-slate-200 bg-white p-6"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">KYC Details</h3>
            <StatusText value={user.kycStatus} />
          </div>
          {user.kycStatus === 'Rejected' && user.kycDetails.rejectionReason && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#B91C1C]">
              Previous rejection reason: {user.kycDetails.rejectionReason}
            </p>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">RERA Number *</label>
              <input
                type="text"
                required
                value={reraNumber}
                onChange={(e) => setReraNumber(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">PAN *</label>
              <input
                type="text"
                required
                value={pan}
                onChange={(e) => setPan(e.target.value.toUpperCase())}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                Registered Address *
              </label>
              <textarea
                required
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Bank Details *</label>
              <input
                type="text"
                required
                value={bankDetails}
                onChange={(e) => setBankDetails(e.target.value)}
                placeholder="Bank name, account number, IFSC code"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59]"
          >
            Submit KYC for Review
          </button>

          {user.kycDetails.history.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <p className="mb-2 text-xs font-semibold text-slate-700">Submission History</p>
              <div className="space-y-1.5 text-xs text-slate-600">
                {user.kycDetails.history.map((h) => (
                  <div key={h.id} className="flex flex-wrap justify-between gap-2">
                    <span>
                      <span className="font-medium text-slate-900">{h.status}</span> —{' '}
                      {h.reason || 'Updated'}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {formatDateTime(h.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      )}

      {/* Password Change */}
      <form
        onSubmit={changePass}
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-6"
      >
        <h3 className="text-base font-semibold text-slate-900">Change Password</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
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
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
        >
          Update Password
        </button>
      </form>
    </div>
  );
}
