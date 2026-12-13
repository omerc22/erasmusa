'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AdminRuntimeSettingsResponse } from '@erasmus/shared';
import { adminApi, AdminApiError } from '../lib/adminApi';
import { adminStrings } from '../strings';

export function SettingsPage() {
  const [settings, setSettings] =
    useState<AdminRuntimeSettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await adminApi.getSettings();
      setSettings(data);
    } catch (err) {
      setErrorMessage(
        err instanceof AdminApiError
          ? err.message
          : adminStrings.common.errorGeneric,
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleToggleMasterTest = async (nextEnabled: boolean) => {
    setSaving(true);
    setErrorMessage(null);
    setSavedBanner(null);
    try {
      const updated = await adminApi.updateSettings({
        masterTestLaEnabled: nextEnabled,
      });
      setSettings(updated);
      setSavedBanner(adminStrings.settings.savedBanner);
    } catch (err) {
      setErrorMessage(
        err instanceof AdminApiError
          ? err.message
          : adminStrings.common.errorGeneric,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <header className="page-header">
        <div>
          <h2 className="page-title">{adminStrings.settings.title}</h2>
          <p className="page-subtitle">{adminStrings.settings.subtitle}</p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={loading || saving}
          onClick={() => void loadSettings()}
        >
          {adminStrings.reports.refresh}
        </button>
      </header>

      {errorMessage ? (
        <div className="banner banner-error" style={{ marginBottom: 16 }}>
          <span>{errorMessage}</span>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginLeft: 12 }}
            onClick={() => void loadSettings()}
          >
            {adminStrings.common.retry}
          </button>
        </div>
      ) : null}

      {savedBanner ? (
        <div className="banner banner-success" style={{ marginBottom: 16 }}>
          {savedBanner}
        </div>
      ) : null}

      {loading || settings === null ? (
        <div className="panel" style={{ padding: 20, display: 'grid', gap: 12 }}>
          <div className="skeleton" style={{ width: '40%', height: 22 }} />
          <div className="skeleton" style={{ width: '85%', height: 16 }} />
          <div className="skeleton" style={{ width: '30%', height: 38 }} />
        </div>
      ) : (
        <div className="panel" style={{ padding: 20 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: 1, minWidth: 260 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h3 style={{ margin: 0, fontSize: 17 }}>
                  {adminStrings.settings.masterTestTitle}
                </h3>
                <span
                  className={`badge ${
                    settings.masterTestLaEnabled ? 'badge-coral' : 'badge-neutral'
                  }`}
                >
                  {settings.masterTestLaEnabled
                    ? adminStrings.settings.statusEnabled
                    : adminStrings.settings.statusDisabled}
                </span>
              </div>

              <p
                style={{
                  margin: '8px 0 12px',
                  color: '#555555',
                  fontSize: 14,
                  lineHeight: 1.5,
                }}
              >
                {adminStrings.settings.masterTestDescription}
              </p>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 12,
                  fontSize: 13,
                  color: '#555555',
                }}
              >
                <span className="mono">
                  {settings.masterTestLaConfigured
                    ? adminStrings.settings.hashConfiguredLabel
                    : adminStrings.settings.hashMissingLabel}
                </span>
                <span>·</span>
                <span className="mono">
                  {`${adminStrings.settings.envDefaultLabel}: ${
                    settings.envDefaultEnabled ? 'true' : 'false'
                  }`}
                </span>
              </div>
            </div>

            <button
              type="button"
              className={
                settings.masterTestLaEnabled
                  ? 'btn btn-danger'
                  : 'btn btn-primary'
              }
              disabled={saving}
              onClick={() =>
                void handleToggleMasterTest(!settings.masterTestLaEnabled)
              }
            >
              {saving
                ? adminStrings.settings.savingAction
                : settings.masterTestLaEnabled
                  ? adminStrings.settings.disableAction
                  : adminStrings.settings.enableAction}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
