'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AdminReportCategory,
  AdminReportItem,
  AdminReportStatus,
} from '@erasmus/shared';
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
  });
}

function statusPillClass(status: AdminReportStatus): string {
  switch (status) {
    case 'open':
      return 'pill pill-coral';
    case 'reviewing':
      return 'pill pill-amber';
    case 'resolved':
      return 'pill pill-sage';
    case 'dismissed':
      return 'pill pill-neutral';
  }
}

export function ReportsQueuePage() {
  const [statusFilter, setStatusFilter] = useState<AdminReportStatus | ''>('');
  const [categoryFilter, setCategoryFilter] = useState<
    AdminReportCategory | ''
  >('');
  const [sortBy, setSortBy] = useState<'newest' | 'flags'>('newest');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<readonly AdminReportItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [selected, setSelected] = useState<AdminReportItem | null>(null);
  const [moderatorNote, setModeratorNote] = useState('');
  const [flagReason, setFlagReason] = useState('');
  const [banReason, setBanReason] = useState('');
  const [banMode, setBanMode] = useState<'permanent' | 'temporary'>('permanent');
  const [busyAction, setBusyAction] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listReports({
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(categoryFilter ? { category: categoryFilter } : {}),
        page,
        limit: 25,
      });
      setItems(res.items);
      setTotal(res.total);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(
        err instanceof AdminApiError
          ? err.message
          : adminStrings.common.errorGeneric,
      );
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, page, statusFilter]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const sortedItems = useMemo(() => {
    const copy = [...items];
    if (sortBy === 'flags') {
      copy.sort(
        (a, b) =>
          b.reportedActiveFlagCount - a.reportedActiveFlagCount ||
          b.createdAt.localeCompare(a.createdAt),
      );
    } else {
      copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return copy;
  }, [items, sortBy]);

  const openDrawer = (item: AdminReportItem) => {
    setSelected(item);
    setModeratorNote(item.resolutionNotes ?? '');
    setFlagReason('');
    setBanReason('');
    setBanMode('permanent');
  };

  const handleUpdateStatus = async (nextStatus: AdminReportStatus) => {
    if (!selected || busyAction) return;
    setBusyAction(true);
    setError(null);
    setBanner(null);
    try {
      await adminApi.updateReport(selected.id, {
        status: nextStatus,
        notes: moderatorNote.trim() || undefined,
      });
      setBanner(adminStrings.reports.updatedBanner);
      setSelected(null);
      await loadReports();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : adminStrings.common.errorGeneric,
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleFlagUser = async () => {
    if (!selected || busyAction || flagReason.trim().length < 3) return;
    setBusyAction(true);
    setError(null);
    setBanner(null);
    try {
      await adminApi.flagUser(selected.reportedUserId, {
        flag_type: 'safety_watch',
        severity: 'high',
        reason: flagReason.trim(),
      });
      setBanner(adminStrings.reports.flaggedBanner);
      setFlagReason('');
      await loadReports();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : adminStrings.common.errorGeneric,
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleBanUser = async () => {
    if (!selected || busyAction || banReason.trim().length < 3) return;
    setBusyAction(true);
    setError(null);
    setBanner(null);
    try {
      const expiresAt =
        banMode === 'temporary'
          ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
          : null;
      await adminApi.banUser(selected.reportedUserId, {
        ban_type: banMode,
        reason: banReason.trim(),
        ...(expiresAt !== null ? { expires_at: expiresAt } : {}),
        source_report_id: selected.id,
      });
      await adminApi.updateReport(selected.id, {
        status: 'resolved',
        notes: moderatorNote.trim() || `Account banned: ${banReason.trim()}`,
      });
      setBanner(adminStrings.reports.bannedBanner);
      setSelected(null);
      await loadReports();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : adminStrings.common.errorGeneric,
      );
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="admin-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{adminStrings.reports.title}</h1>
          <p className="page-subtitle">{adminStrings.reports.subtitle}</p>
        </div>

        <div className="toolbar">
          <select
            className="select"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value as AdminReportStatus | '');
            }}
          >
            <option value="">{adminStrings.reports.filterAllStatuses}</option>
            <option value="open">Open</option>
            <option value="reviewing">Reviewing</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>

          <select
            className="select"
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => {
              setPage(1);
              setCategoryFilter(e.target.value as AdminReportCategory | '');
            }}
          >
            <option value="">{adminStrings.reports.filterAllCategories}</option>
            <option value="harassment">Harassment</option>
            <option value="impersonation">Impersonation</option>
            <option value="safety_threat">Safety threat</option>
            <option value="spam">Spam</option>
            <option value="inappropriate_content">Inappropriate content</option>
            <option value="underage">Underage</option>
            <option value="other">Other</option>
          </select>

          <select
            className="select"
            aria-label="Sort reports"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'flags')}
          >
            <option value="newest">{adminStrings.reports.sortNewest}</option>
            <option value="flags">{adminStrings.reports.sortFlags}</option>
          </select>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void loadReports()}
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
            onClick={() => void loadReports()}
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
            <div className="skeleton" style={{ width: '100%', height: 34 }} />
            <div className="skeleton" style={{ width: '85%', height: 34 }} />
          </div>
        ) : sortedItems.length === 0 ? (
          <div className="empty-state">
            <h3>{adminStrings.reports.emptyTitle}</h3>
            <p>{adminStrings.reports.emptyBody}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Category</th>
                  <th>Reported user</th>
                  <th>Active flags</th>
                  <th>Total reports</th>
                  <th>Submitted</th>
                </tr>
              </thead>
              <tbody>
                {sortedItems.map((item) => (
                  <tr
                    key={item.id}
                    className="clickable"
                    onClick={() => openDrawer(item)}
                  >
                    <td>
                      <span className={statusPillClass(item.status)}>
                        {item.status}
                      </span>
                    </td>
                    <td className="mono">{item.category}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.reportedLabel}</div>
                      {item.reportedUniversityName ? (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {item.reportedUniversityName}
                        </div>
                      ) : null}
                    </td>
                    <td className="mono">
                      <span
                        className={
                          item.reportedActiveFlagCount > 0
                            ? 'pill pill-coral'
                            : 'pill pill-neutral'
                        }
                      >
                        {item.reportedActiveFlagCount}
                      </span>
                    </td>
                    <td className="mono">{item.reportedTotalReportCount}</td>
                    <td className="mono" style={{ color: 'var(--text-muted)' }}>
                      {formatTimestamp(item.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {total > 25 ? (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {`Page ${page} · ${total} total`}
          </span>
          <div className="toolbar">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              {adminStrings.common.prevPage}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!hasMore || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              {adminStrings.common.nextPage}
            </button>
          </div>
        </div>
      ) : null}

      {selected ? (
        <div
          className="drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={adminStrings.reports.drawerTitle}
        >
          <aside className="drawer-panel">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h2 style={{ margin: 0, fontSize: 18 }}>
                {adminStrings.reports.drawerTitle}
              </h2>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busyAction}
                onClick={() => setSelected(null)}
              >
                {adminStrings.reports.drawerClose}
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className={statusPillClass(selected.status)}>
                {selected.status}
              </span>
              <span className="pill pill-neutral mono">{selected.category}</span>
              <span className="pill pill-neutral mono">
                {`Account: ${selected.reportedAccountStatus}`}
              </span>
            </div>

            <div
              style={{
                borderTop: '1px solid var(--border)',
                borderBottom: '1px solid var(--border)',
                padding: '12px 0',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                fontSize: 13,
              }}
            >
              <div>
                <strong>Reported user:</strong> {selected.reportedLabel}
              </div>
              <div>
                <strong>Reporter:</strong> {selected.reporterLabel}
              </div>
              <div>
                <strong>History:</strong>{' '}
                <span className="mono">
                  {`${selected.reportedActiveFlagCount} active flags · ${selected.reportedTotalReportCount} total reports`}
                </span>
              </div>
              <div>
                <strong>Details:</strong>{' '}
                {selected.details ?? 'No additional note submitted.'}
              </div>
            </div>

            <div className="field">
              <label htmlFor="report-mod-note">
                {adminStrings.reports.notesLabel}
              </label>
              <textarea
                id="report-mod-note"
                className="textarea"
                value={moderatorNote}
                onChange={(e) => setModeratorNote(e.target.value)}
                placeholder={adminStrings.reports.notesPlaceholder}
                disabled={busyAction}
              />
            </div>

            <div className="toolbar">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busyAction}
                onClick={() => void handleUpdateStatus('reviewing')}
              >
                {adminStrings.reports.actionMarkReviewing}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busyAction}
                onClick={() => void handleUpdateStatus('dismissed')}
              >
                {adminStrings.reports.actionDismiss}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busyAction}
                onClick={() => void handleUpdateStatus('resolved')}
              >
                {adminStrings.reports.actionResolve}
              </button>
            </div>

            <div
              style={{
                borderTop: '1px solid var(--border)',
                paddingTop: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <strong style={{ fontSize: 13 }}>Add safety flag</strong>
              <input
                type="text"
                className="input"
                placeholder={adminStrings.reports.flagReasonPlaceholder}
                value={flagReason}
                onChange={(e) => setFlagReason(e.target.value)}
                disabled={busyAction}
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busyAction || flagReason.trim().length < 3}
                onClick={() => void handleFlagUser()}
              >
                {adminStrings.reports.actionFlag}
              </button>
            </div>

            <div
              style={{
                borderTop: '1px solid var(--border)',
                paddingTop: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <strong style={{ fontSize: 13, color: 'var(--coral)' }}>
                Ban reported user
              </strong>
              <select
                className="select"
                value={banMode}
                onChange={(e) =>
                  setBanMode(e.target.value as 'permanent' | 'temporary')
                }
                disabled={busyAction}
              >
                <option value="permanent">
                  {adminStrings.reports.banPermanent}
                </option>
                <option value="temporary">
                  {adminStrings.reports.banTemporary7d}
                </option>
              </select>
              <input
                type="text"
                className="input"
                placeholder={adminStrings.reports.banReasonPlaceholder}
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                disabled={busyAction}
              />
              <button
                type="button"
                className="btn btn-coral"
                disabled={busyAction || banReason.trim().length < 3}
                onClick={() => void handleBanUser()}
              >
                {adminStrings.reports.actionBan}
              </button>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
