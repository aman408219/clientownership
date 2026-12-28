/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { api, setAuthToken } from './api';
import { AppShell, type NavKey } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import { BrokersView } from './components/BrokersView';
import { CheckClientView } from './components/CheckClientView';
import { ClientsView } from './components/ClientsView';
import { DashboardView } from './components/DashboardView';
import { DisputesView } from './components/DisputesView';
import { DuplicateAttemptsView } from './components/DuplicateAttemptsView';
import { ExpiryView } from './components/ExpiryView';
import { HelpCenterView } from './components/HelpCenterView';
import { IntegrationsView } from './components/IntegrationsView';
import { KycQueueView } from './components/KycQueueView';
import { LogsView } from './components/LogsView';
import { PipelineView } from './components/PipelineView';
import { ProfileView } from './components/ProfileView';
import { ProjectsView } from './components/ProjectsView';
import { RegisterClientView } from './components/RegisterClientView';
import { SettingsView } from './components/SettingsView';
import type { PublicUser, RegistrySettings } from './types';

const DEFAULT_SETTINGS: RegistrySettings = {
  companyName: 'Emperium Properties',
  ownershipValidityDays: 90,
  expiryWarningDays: 5,
  renewalWindowDays: 7,
  searchLimitPerMinute: 10,
  disputeSlaHours: 48,
};

export default function App() {
  const [booting, setBooting] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [companyName, setCompanyName] = useState('Emperium Properties');
  const [user, setUser] = useState<PublicUser | null>(null);
  const [settings, setSettings] = useState<RegistrySettings>(DEFAULT_SETTINGS);

  const [activeNav, setActiveNav] = useState<NavKey>('dashboard');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [prefillPhone, setPrefillPhone] = useState('');
  const [refreshSignal, setRefreshSignal] = useState(0);

  useEffect(() => {
    api
      .authStatus()
      .then((res) => {
        setSetupRequired(res.setupRequired);
        setCompanyName(res.companyName || 'Emperium Properties');
      })
      .catch(() => {
        setSetupRequired(false);
      })
      .finally(() => setBooting(false));
  }, []);

  function bumpRefresh() {
    setRefreshSignal((n) => n + 1);
  }

  function handleAuthenticated(u: PublicUser, s: RegistrySettings) {
    setUser(u);
    setSettings(s);
    setCompanyName(s.companyName);
    setSetupRequired(false);
    setActiveNav('dashboard');
    setSelectedClientId(null);
    bumpRefresh();
  }

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // ignore logout network errors
    }
    setAuthToken(null);
    setUser(null);
    toast.success('Signed out successfully.');
    setSelectedClientId(null);
    setActiveNav('dashboard');
  }

  function handleOpenClient(clientId: string) {
    setSelectedClientId(clientId);
    setActiveNav('clients');
  }

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA]">
        <p className="text-sm text-slate-500">Loading Emperium Registry...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        setupRequired={setupRequired}
        initialCompanyName={companyName}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const isAdmin = user.role === 'admin';

  return (
    <AppShell
      user={user}
      companyName={settings.companyName}
      activeNav={activeNav}
      onNavigate={(key) => {
        if (key !== 'clients') setSelectedClientId(null);
        setActiveNav(key);
      }}
      onLogout={handleLogout}
      refreshSignal={refreshSignal}
    >
      {activeNav === 'dashboard' && (
        <DashboardView
          user={user}
          onNavigate={setActiveNav}
          onOpenClient={handleOpenClient}
          refreshSignal={refreshSignal}
        />
      )}

      {activeNav === 'check' && (
        <CheckClientView
          user={user}
          settings={settings}
          onProceedToRegister={(phone) => {
            setPrefillPhone(phone);
            setActiveNav('register');
          }}
          onDisputeCreated={() => {
            bumpRefresh();
            setActiveNav('disputes');
          }}
        />
      )}

      {activeNav === 'register' && (
        <RegisterClientView
          user={user}
          settings={settings}
          prefillPhone={prefillPhone}
          onRegistered={() => {
            setPrefillPhone('');
            bumpRefresh();
          }}
          onDisputeCreated={() => {
            bumpRefresh();
          }}
        />
      )}

      {activeNav === 'clients' && (
        <ClientsView
          user={user}
          settings={settings}
          selectedClientId={selectedClientId}
          onSelectClient={setSelectedClientId}
          onDataChanged={bumpRefresh}
          onNavigateRegister={!isAdmin ? () => setActiveNav('register') : undefined}
          refreshSignal={refreshSignal}
        />
      )}

      {activeNav === 'expiry' && (
        <ExpiryView
          user={user}
          settings={settings}
          onOpenClient={handleOpenClient}
          onDataChanged={bumpRefresh}
          refreshSignal={refreshSignal}
        />
      )}

      {activeNav === 'disputes' && (
        <DisputesView
          user={user}
          onDataChanged={bumpRefresh}
          refreshSignal={refreshSignal}
        />
      )}

      {activeNav === 'projects' && (
        <ProjectsView user={user} refreshSignal={refreshSignal} />
      )}

      {activeNav === 'duplicates' && (
        <DuplicateAttemptsView
          user={user}
          onDataChanged={bumpRefresh}
          refreshSignal={refreshSignal}
        />
      )}

      {activeNav === 'logs' && (
        <LogsView user={user} refreshSignal={refreshSignal} />
      )}

      {activeNav === 'profile' && (
        <ProfileView
          user={user}
          onUserUpdated={(updated) => {
            setUser(updated);
            bumpRefresh();
          }}
        />
      )}

      {activeNav === 'help' && <HelpCenterView settings={settings} />}

      {isAdmin && activeNav === 'pipeline' && (
        <PipelineView
          onOpenClient={handleOpenClient}
          onDataChanged={bumpRefresh}
          refreshSignal={refreshSignal}
        />
      )}

      {isAdmin && activeNav === 'brokers' && (
        <BrokersView
          currentUser={user}
          onDataChanged={bumpRefresh}
          onOpenClient={handleOpenClient}
          refreshSignal={refreshSignal}
        />
      )}

      {isAdmin && activeNav === 'kyc' && (
        <KycQueueView onDataChanged={bumpRefresh} refreshSignal={refreshSignal} />
      )}

      {isAdmin && activeNav === 'integrations' && (
        <IntegrationsView
          onDataChanged={bumpRefresh}
          onOpenClient={handleOpenClient}
          refreshSignal={refreshSignal}
        />
      )}

      {isAdmin && activeNav === 'settings' && (
        <SettingsView
          settings={settings}
          onSettingsUpdated={(s) => {
            setSettings(s);
            setCompanyName(s.companyName);
            bumpRefresh();
          }}
        />
      )}
    </AppShell>
  );
}
