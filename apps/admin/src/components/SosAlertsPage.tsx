'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  AdminRevealSosContactsResponse,
  AdminSosAlertItem,
} from '@erasmus/shared';
import { AdminApiError, adminApi } from '../lib/adminApi';
import { adminStrings } from '../strings';

export interface SosAlertsPageProps {
  readonly onActiveCountChange?: (count: number) => void;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function sosStatusClass(status: AdminSosAlertItem['status']): string {
  switch (status) {
    case 'active':
      return 'pill pill-coral';
    case 'acknowledged':
      return 'pill pill-amber';
    case 'resolved':
      return 'pill pill-sage';
    case 'false_alarm':
      return 'pill pill-neutral';
  }
}

export function SosAlertsPage({ onActiveCountChange }: SosAlertsPageProps) {
  const [alerts, setAlerts] = useState<readonly AdminSosAlertItem[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [revealedByAlert, setRevealedByAlert] = useState<
    Readonly<Record<string, AdminRevealSosContactsResponse>>
  >({});
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [notesByAlert, setNotesByAlert] = useState<
    Readonly<Record<string, string>>
  >({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listSosAlerts();
      setAlerts(res.alerts);
      setActiveCount(res.activeCount);
      onActiveCountChange?.(res.activeCount);
    } catch (err) {
      setError(
        err instanceof AdminApiError
          ? err.message
          : adminStrings.common.errorGeneric,
      );
    } finally {
      setLoading(false);
    }
  }, [onActiveCountChange]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const handleRevealContacts = async (alertId: string) => {
    if (revealingId !== null) return;
    setRevealingId(alertId);
    setError(null);
    try {
      const revealed = await adminApi.revealSosContacts(alertId);
      setRevealedByAlert((prev) => ({ ...prev, [alertId]: revealed }));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : adminStrings.common.errorGeneric,
      );
    } finally {
      setRevealingId(null);
    }
  };

  const handleStatusUpdate = async (
    alertId: string,
    status: 'acknowledged' | 'resolved' | 'false_alarm',
  ) => {
    if (updatingId !== null) return;
    setUpdatingId(alertId);
    setError(null);
    setBanner(null);
    try {
      const notes = notesByAlert[alertId]?.trim();
      await adminApi.updateSosStatus(alertId, {
        status,
        ...(notes ? { notes } : {}),
      });
      setBanner(adminStrings.sos.statusUpdatedBanner);
      await loadAlerts();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : adminStrings.common.errorGeneric,
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="admin-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{adminStrings.sos.title}</h1>
          <p className="page-subtitle">{adminStrings.sos.subtitle}</p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void loadAlerts()}
        >
          {adminStrings.reports.refresh}
        </button>
      </div>

      {activeCount > 0 ? (
        <div className="banner banner-error" role="alert">
          <strong>
            {`${adminStrings.sos.activeBannerPrefix} ${activeCount}`}
          </strong>
        </div>
      ) : null}

      {banner ? (
        <div className="banner banner-success" role="status">
          <span>{banner}</span>
        </div>
      ) : null}

      {error ? (
        <div className="banner banner-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void loadAlerts()}
          >
            {adminStrings.common.retry}
          </button>
        </div>
      ) : null}

      {loading ? (
        <section className="panel">
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="skeleton" style={{ width: '100%', height: 64 }} />
            <div className="skeleton" style={{ width: '100%', height: 64 }} />
          </div>
        </section>
      ) : alerts.length === 0 ? (
        <section className="panel">
          <div className="empty-state">
            <h3>{adminStrings.sos.emptyTitle}</h3>
            <p>{adminStrings.sos.emptyBody}</p>
          </div>
        </section>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {alerts.map((alert) => {
            const disclosed = revealedByAlert[alert.id];
            const isRevealing = revealingId === alert.id;
            const isUpdating = updatingId === alert.id;
            const mapsUrl = alert.coordinates
              ? `https://www.google.com/maps/search/?api=1&query=${alert.coordinates.lat},${alert.coordinates.lng}`
              : null;

            return (
              <article
                key={alert.id}
                className="panel"
                style={{
                  borderColor:
                    alert.status === 'active'
                      ? 'var(--coral)'
                      : 'var(--border)',
                }}
              >
                <div
                  className="panel-body"
                  style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          marginBottom: 4,
                        }}
                      >
                        <span className={sosStatusClass(alert.status)}>
                          {alert.status}
                        </span>
                        <strong style={{ fontSize: 15 }}>
                          {alert.studentLabel}
                        </strong>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                        {`${alert.approximateCity}${alert.approximateDistrict ? ` · ${alert.approximateDistrict}` : ''}${alert.universityName ? ` · ${alert.universityName}` : ''}`}
                      </div>
                    </div>

                    <div className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {formatTimestamp(alert.createdAt)}
                    </div>
                  </div>

                  {alert.note ? (
                    <div style={{ fontSize: 13 }}>
                      <strong>Incident context:</strong> {alert.note}
                    </div>
                  ) : null}

                  {alert.coordinates && mapsUrl ? (
                    <div className="toolbar">
                      <span className="pill pill-amber mono">
                        {`${alert.coordinates.lat.toFixed(5)}, ${alert.coordinates.lng.toFixed(5)}`}
                      </span>
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary"
                        style={{ textDecoration: 'none' }}
                      >
                        {adminStrings.sos.openMaps}
                      </a>
                    </div>
                  ) : null}

                  {disclosed ? (
                    <div
                      className="banner banner-info"
                      style={{
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        gap: 6,
                      }}
                    >
                      <div>
                        <strong>{adminStrings.sos.primaryPhoneLabel}:</strong>{' '}
                        <span className="mono">
                          {disclosed.primaryEmergencyPhone}
                        </span>
                      </div>
                      <div>
                        <strong>{adminStrings.sos.secondaryPhoneLabel}:</strong>{' '}
                        <span className="mono">
                          {disclosed.secondaryEmergencyPhone ??
                            adminStrings.sos.noneOnFile}
                        </span>
                      </div>
                      <div className="mono" style={{ fontSize: 11 }}>
                        {`Audit recorded · ID ${disclosed.auditLogId.slice(0, 8)}`}
                      </div>
                    </div>
                  ) : (
                    <div className="toolbar">
                      <button
                        type="button"
                        className="btn btn-coral-outline"
                        disabled={isRevealing}
                        onClick={() => void handleRevealContacts(alert.id)}
                      >
                        {isRevealing
                          ? adminStrings.sos.revealingButton
                          : adminStrings.sos.revealButton}
                      </button>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {adminStrings.sos.auditNotice}
                      </span>
                    </div>
                  )}

                  <div
                    style={{
                      borderTop: '1px solid var(--border)',
                      paddingTop: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <input
                      type="text"
                      className="input"
                      placeholder={adminStrings.sos.incidentNotesPlaceholder}
                      value={notesByAlert[alert.id] ?? ''}
                      onChange={(e) =>
                        setNotesByAlert((prev) => ({
                          ...prev,
                          [alert.id]: e.target.value,
                        }))
                      }
                      disabled={isUpdating}
                    />
                    <div className="toolbar">
                      {alert.status === 'active' ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={isUpdating}
                          onClick={() =>
                            void handleStatusUpdate(alert.id, 'acknowledged')
                          }
                        >
                          {adminStrings.sos.acknowledgeAction}
                        </button>
                      ) : null}
                      {alert.status !== 'resolved' ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={isUpdating}
                          onClick={() =>
                            void handleStatusUpdate(alert.id, 'resolved')
                          }
                        >
                          {adminStrings.sos.resolveAction}
                        </button>
                      ) : null}
                      {alert.status !== 'false_alarm' ? (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          disabled={isUpdating}
                          onClick={() =>
                            void handleStatusUpdate(alert.id, 'false_alarm')
                          }
                        >
                          {adminStrings.sos.falseAlarmAction}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
