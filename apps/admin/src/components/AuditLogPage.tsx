'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AdminAuditLogItem } from '@erasmus/shared';
import { AdminApiError, adminApi } from '../lib/adminApi';
import { adminStrings } from '../strings';

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function actionPillClass(action: string): string {
  if (
    action === 'user_banned' ||
    action === 'sos_contacts_revealed' ||
    action === 'emergency_phone_disclosed'
  ) {
    return 'pill pill-coral';
  }
  if (action === 'user_unbanned' || action === 'sos_resolved' || action === 'report_resolved') {
    return 'pill pill-sage';
  }
  if (action === 'flag_created' || action === 'sos_acknowledged') {
    return 'pill pill-amber';
  }
  return 'pill pill-neutral';
}

export function AuditLogPage() {
  const [items, setItems] = useState<readonly AdminAuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listAuditLogs(120);
      setItems(res.items);
    } catch (err) {
      setError(
        err instanceof AdminApiError
          ? err.message
          : adminStrings.common.errorGeneric,
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="admin-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{adminStrings.audit.title}</h1>
          <p className="page-subtitle">{adminStrings.audit.subtitle}</p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void loadLogs()}
        >
          {adminStrings.reports.refresh}
        </button>
      </div>

      {error ? (
        <div className="banner banner-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void loadLogs()}
          >
            {adminStrings.common.retry}
          </button>
        </div>
      ) : null}

      <section className="panel">
        {loading ? (
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="skeleton" style={{ width: '100%', height: 34 }} />
            <div className="skeleton" style={{ width: '100%', height: 34 }} />
            <div className="skeleton" style={{ width: '90%', height: 34 }} />
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <h3>{adminStrings.audit.emptyTitle}</h3>
            <p>{adminStrings.audit.emptyBody}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Action</th>
                  <th>Moderator</th>
                  <th>Entity</th>
                  <th>Target user</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="mono" style={{ color: 'var(--text-muted)' }}>
                      {formatTimestamp(item.createdAt)}
                    </td>
                    <td>
                      <span className={`${actionPillClass(item.action)} mono`}>
                        {item.action}
                      </span>
                    </td>
                    <td>{item.actorLabel}</td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {`${item.entityType} · ${item.entityId.slice(0, 8)}`}
                    </td>
                    <td className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {item.targetUserId ? item.targetUserId.slice(0, 8) : 'None'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
