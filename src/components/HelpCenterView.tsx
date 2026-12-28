import React from 'react';
import type { RegistrySettings } from '../types';

export function HelpCenterView({ settings }: { settings: RegistrySettings }) {
  const sections = [
    {
      title: '01. First Valid Registration Rule',
      body: 'Client ownership is determined strictly by the earliest valid registration recorded in the central registry. Registrations created by Company Agents are classified as Direct; registrations by External Brokers are classified as Broker.',
    },
    {
      title: '02. Phone Number Normalization & Dead Leads',
      body: `All phone numbers are normalized to a 10-digit key before matching. Existing clients marked as Dead Lead are excluded from duplicate-check matches. Non-administrator searches are rate-limited to ${settings.searchLimitPerMinute} checks per minute.`,
    },
    {
      title: '03. Duplicate Registration Attempts',
      body: 'If you attempt to register a phone number already registered to someone else, the system rejects the submission, logs a Duplicate Attempt entry, updates the audit log, and notifies the current owner.',
    },
    {
      title: '04. Ownership Disputes',
      body: `If you believe an existing registration belongs to you, use Check Client to locate the record and click Raise Ownership Dispute. You cannot dispute your own client. Administrators review evidence, comment threads, and issue Keep or Transfer rulings (target SLA: ${settings.disputeSlaHours} hours). Settled disputes automatically clear associated active duplicate attempts.`,
    },
    {
      title: '05. Ownership Expiry & Renewal',
      body: `Every valid client registration stays protected for ${settings.ownershipValidityDays} days. An expiry warning notification fires ${settings.expiryWarningDays} days before expiry. Owners may submit a renewal request once ${settings.renewalWindowDays} days or fewer remain (including after expiry). Dead Lead records are excluded from automatic expiry.`,
    },
    {
      title: '06. KYC Compliance',
      body: 'Agents and external brokers submit RERA number, PAN, registered address, and bank details from Profile & KYC. All four fields are mandatory. Administrators review submissions in the KYC Queue and set statuses to Pending, Verified, or Rejected.',
    },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h2 className="font-display text-2xl font-semibold text-slate-900">Help Center</h2>
        <p className="mt-1 text-sm text-slate-600">
          Operational rules and governance guidelines for {settings.companyName}.
        </p>
      </div>

      <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {sections.map((s) => (
          <div key={s.title} className="p-6">
            <h3 className="text-base font-semibold text-slate-900">{s.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
