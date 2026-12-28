import React, { useEffect, useState } from 'react';
import { Download, Save } from 'lucide-react';
import { toast } from 'react-toastify';
import { api, ApiError } from '../api';
import type { RegistrySettings } from '../types';
import { downloadTextFile } from './SharedUI';

interface SettingsViewProps {
  settings: RegistrySettings;
  onSettingsUpdated: (s: RegistrySettings) => void;
}

export function SettingsView({ settings, onSettingsUpdated }: SettingsViewProps) {
  const [form, setForm] = useState<RegistrySettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateSettings(form);
      onSettingsUpdated(res.settings);
      toast.success('Registry business rules saved and applied immediately across server checks.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleExportBackup() {
    try {
      const snapshot = await api.exportSnapshot();
      downloadTextFile(
        `emperium-cor-backup-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(snapshot, null, 2),
        'application/json'
      );
      toast.success('Exported full registry snapshot JSON.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Export failed.');
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="font-display text-2xl font-semibold text-slate-900">
          System Settings & Data Management
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Every business rule configured below is enforced live on the backend across phone
          checks, expiry sweeps, renewal windows, and notifications.
        </p>
      </div>


      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-lg border border-slate-200 bg-white p-6"
      >
        <div>
          <label className="block text-xs font-medium text-slate-700">Company Name</label>
          <input
            type="text"
            required
            value={form.companyName}
            onChange={(e) => setForm({ ...form, companyName: e.target.value })}
            className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Ownership Validity Period (days)
            </label>
            <input
              type="number"
              min={7}
              max={3650}
              required
              value={form.ownershipValidityDays}
              onChange={(e) =>
                setForm({ ...form, ownershipValidityDays: Number(e.target.value) })
              }
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500">Default: 90 days from registration.</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Expiry Warning Notification (days before expiry)
            </label>
            <input
              type="number"
              min={1}
              max={60}
              required
              value={form.expiryWarningDays}
              onChange={(e) =>
                setForm({ ...form, expiryWarningDays: Number(e.target.value) })
              }
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500">Default: 5 days before expiry.</p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Renewal Request Window (days before expiry)
            </label>
            <input
              type="number"
              min={1}
              max={60}
              required
              value={form.renewalWindowDays}
              onChange={(e) =>
                setForm({ ...form, renewalWindowDays: Number(e.target.value) })
              }
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Owners can request renewal at or inside this window.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Search Rate Limit (checks / minute)
            </label>
            <input
              type="number"
              min={1}
              max={120}
              required
              value={form.searchLimitPerMinute}
              onChange={(e) =>
                setForm({ ...form, searchLimitPerMinute: Number(e.target.value) })
              }
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-sm"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Applies to non-administrator phone checks.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Dispute Review SLA (hours)
            </label>
            <input
              type="number"
              min={1}
              max={720}
              required
              value={form.disputeSlaHours}
              onChange={(e) =>
                setForm({ ...form, disputeSlaHours: Number(e.target.value) })
              }
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 font-mono text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <h3 className="text-base font-semibold text-slate-900">Data Backup & Export</h3>
        <p className="mt-1 text-sm text-slate-600">
          Download a complete JSON export of clients, projects, disputes, users (excluding password
          hashes), search logs, duplicate attempts, and audit history.
        </p>
        <button
          type="button"
          onClick={handleExportBackup}
          className="mt-4 inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
        >
          <Download className="h-4 w-4" />
          Download Registry Backup (JSON)
        </button>
      </div>
    </div>
  );
}
