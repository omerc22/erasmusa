'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AdminBannedUserItem } from '@erasmus/shared';
import { AdminApiError, adminApi } from '../lib/adminApi';
import { adminStrings } from '../strings';

function formatTimestamp(iso: string | null): string {
  if (!iso) return 'Permanent';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function BannedUsersPage() {
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<readonly AdminBannedUserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [unbanningUserId, setUnbanningUserId] = useState<string | null>(null);

  const loadBans = useCallback(async (query?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listBannedUsers(query);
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
    const timer = setTimeout(() => {
      void loadBans(search);
    }, 180);
    return () => clearTimeout(timer);
  }, [loadBans, search]);

  const handleUnban = async (userId: string) => {
    if (unbanningUserId !== null) return;
    setUnbanningUserId(userId);
    setError(null);
    setBanner(null);
    try {
      await adminApi.unbanUser(userId);
      setBanner(adminStrings.bans.unbannedBanner);
      await loadBans(search);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : adminStrings.common.errorGeneric,
      );
    } finally {
      setUnbanningUserId(null);
    }
  };

  return (
    <div className="admin-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{adminStrings.bans.title}</h1>
          <p className="page-subtitle">{adminStrings.bans.subtitle}</p>
        </div>

        <div className="toolbar">
          <input
            type="search"
            className="input"
            style={{ minWidth: 260 }}
            placeholder={adminStrings.bans.searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void loadBans(search)}
          >
            {adminStrings.reports.refresh}
          </button>
        </div>
      </div>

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
            onClick={() => void loadBans(search)}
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
            <div className="skeleton" style={{ width: '80%', height: 34 }} />
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <h3>{adminStrings.bans.emptyTitle}</h3>
            <p>{adminStrings.bans.emptyBody}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Type</th>
                  <th>Reason</th>
                  <th>Expires</th>
                  <th>Issued by</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.banId}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.userLabel}</div>
                      {item.universityName ? (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {item.universityName}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <span
                        className={
                          item.banType === 'permanent'
                            ? 'pill pill-coral'
                            : 'pill pill-amber'
                        }
                      >
                        {item.banType}
                      </span>
                    </td>
                    <td style={{ maxWidth: 320 }}>{item.reason}</td>
                    <td className="mono">{formatTimestamp(item.expiresAt)}</td>
                    <td style={{ color: 'var(--text-muted)' }}>
                      {item.bannedByLabel}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={unbanningUserId === item.userId}
                        onClick={() => void handleUnban(item.userId)}
                      >
                        {unbanningUserId === item.userId
                          ? adminStrings.bans.unbanningAction
                          : adminStrings.bans.unbanAction}
                      </button>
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
