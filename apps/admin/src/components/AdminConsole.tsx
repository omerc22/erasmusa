'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AdminPrincipalProfile } from '@erasmus/shared';
import { adminApi } from '../lib/adminApi';
import { adminStrings } from '../strings';
import { AdminLoginPage } from './AdminLoginPage';
import { AnalyticsPage } from './AnalyticsPage';
import { AuditLogPage } from './AuditLogPage';
import { BannedUsersPage } from './BannedUsersPage';
import { ReportsQueuePage } from './ReportsQueuePage';
import { SettingsPage } from './SettingsPage';
import { SosAlertsPage } from './SosAlertsPage';

type AdminSection =
  | 'reports'
  | 'sos'
  | 'bans'
  | 'audit'
  | 'analytics'
  | 'settings';

export function AdminConsole() {
  const [admin, setAdmin] = useState<AdminPrincipalProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [section, setSection] = useState<AdminSection>('reports');
  const [activeSosCount, setActiveSosCount] = useState(0);

  const checkSession = useCallback(async () => {
    setCheckingSession(true);
    try {
      const session = await adminApi.getSession();
      setAdmin(session.admin);
    } catch {
      setAdmin(null);
    } finally {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  useEffect(() => {
    if (!admin) return;
    let cancelled = false;
    const pollSosCount = async () => {
      try {
        const res = await adminApi.listSosAlerts();
        if (!cancelled) {
          setActiveSosCount(res.activeCount);
        }
      } catch {
        // Ignore silent badge refresh failures.
      }
    };
    void pollSosCount();
    const timer = setInterval(() => {
      void pollSosCount();
    }, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [admin]);

  const handleLogout = async () => {
    try {
      await adminApi.logout();
    } finally {
      setAdmin(null);
      setActiveSosCount(0);
    }
  };

  if (checkingSession) {
    return (
      <main className="login-page">
        <div className="login-card">
          <div className="skeleton" style={{ width: '50%', height: 20 }} />
          <div className="skeleton" style={{ width: '100%', height: 42 }} />
          <div className="skeleton" style={{ width: '80%', height: 42 }} />
        </div>
      </main>
    );
  }

  if (admin === null) {
    return <AdminLoginPage onAuthenticated={(nextAdmin) => setAdmin(nextAdmin)} />;
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div>
          <div className="admin-brand">
            <h1 className="admin-brand-title">{adminStrings.brandTitle}</h1>
            <p className="admin-brand-sub">{adminStrings.brandSubtitle}</p>
          </div>

          <nav className="admin-nav" aria-label="Admin sections">
            <button
              type="button"
              className={`admin-nav-item ${section === 'reports' ? 'active' : ''}`}
              onClick={() => setSection('reports')}
            >
              <span>{adminStrings.nav.reports}</span>
            </button>

            <button
              type="button"
              className={`admin-nav-item ${section === 'sos' ? 'active' : ''}`}
              onClick={() => setSection('sos')}
            >
              <span>{adminStrings.nav.sos}</span>
              {activeSosCount > 0 ? (
                <span className="sos-count-badge mono" aria-label={`${activeSosCount} active SOS alerts`}>
                  {activeSosCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              className={`admin-nav-item ${section === 'bans' ? 'active' : ''}`}
              onClick={() => setSection('bans')}
            >
              <span>{adminStrings.nav.bans}</span>
            </button>

            <button
              type="button"
              className={`admin-nav-item ${section === 'audit' ? 'active' : ''}`}
              onClick={() => setSection('audit')}
            >
              <span>{adminStrings.nav.audit}</span>
            </button>

            <button
              type="button"
              className={`admin-nav-item ${section === 'analytics' ? 'active' : ''}`}
              onClick={() => setSection('analytics')}
            >
              <span>{adminStrings.nav.analytics}</span>
            </button>

            <button
              type="button"
              className={`admin-nav-item ${section === 'settings' ? 'active' : ''}`}
              onClick={() => setSection('settings')}
            >
              <span>{adminStrings.nav.settings}</span>
            </button>
          </nav>
        </div>

        <div className="admin-sidebar-footer">
          <div className="admin-operator-meta" title={admin.email}>
            {`${admin.displayName} · ${admin.email}`}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: '100%' }}
            onClick={() => void handleLogout()}
          >
            {adminStrings.nav.signOut}
          </button>
        </div>
      </aside>

      <main className="admin-main">
        {section === 'reports' ? <ReportsQueuePage /> : null}
        {section === 'sos' ? (
          <SosAlertsPage onActiveCountChange={setActiveSosCount} />
        ) : null}
        {section === 'bans' ? <BannedUsersPage /> : null}
        {section === 'audit' ? <AuditLogPage /> : null}
        {section === 'analytics' ? <AnalyticsPage /> : null}
        {section === 'settings' ? <SettingsPage /> : null}
      </main>
    </div>
  );
}
