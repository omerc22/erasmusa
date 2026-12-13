'use client';

import { useCallback, useEffect, useState } from 'react';
import type { AdminAnalyticsOverviewResponse } from '@erasmus/shared';
import { AdminApiError, adminApi } from '../lib/adminApi';
import { adminStrings } from '../strings';

export function AnalyticsPage() {
  const [data, setData] = useState<AdminAnalyticsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getAnalyticsOverview();
      setData(res);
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
    void loadAnalytics();
  }, [loadAnalytics]);

  const maxWeeklyRequests =
    data && data.weeklyFunnel.length > 0
      ? Math.max(
          1,
          ...data.weeklyFunnel.map((w) => Math.max(w.requests, w.mutualMatches)),
        )
      : 1;

  const maxCityRequests =
    data && data.topHostCities.length > 0
      ? Math.max(1, ...data.topHostCities.map((c) => c.requests))
      : 1;

  return (
    <div className="admin-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{adminStrings.analytics.title}</h1>
          <p className="page-subtitle">{adminStrings.analytics.subtitle}</p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void loadAnalytics()}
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
            onClick={() => void loadAnalytics()}
          >
            {adminStrings.common.retry}
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="skeleton" style={{ width: '60%', height: 14 }} />
            <div className="skeleton" style={{ width: '40%', height: 30 }} />
          </div>
          <div className="kpi-card">
            <div className="skeleton" style={{ width: '60%', height: 14 }} />
            <div className="skeleton" style={{ width: '40%', height: 30 }} />
          </div>
          <div className="kpi-card">
            <div className="skeleton" style={{ width: '60%', height: 14 }} />
            <div className="skeleton" style={{ width: '40%', height: 30 }} />
          </div>
          <div className="kpi-card">
            <div className="skeleton" style={{ width: '60%', height: 14 }} />
            <div className="skeleton" style={{ width: '40%', height: 30 }} />
          </div>
        </div>
      ) : data === null ? (
        <section className="panel">
          <div className="empty-state">
            <h3>{adminStrings.analytics.emptyTitle}</h3>
            <p>{adminStrings.analytics.emptyBody}</p>
          </div>
        </section>
      ) : (
        <>
          <section className="kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">
                {adminStrings.analytics.kpiVerifiedTitle}
              </span>
              <span className="kpi-value mono">
                {data.verifiedStudents.total}
              </span>
              <span className="kpi-sub mono">
                {`${data.verifiedStudents.incoming} incoming · ${data.verifiedStudents.localBuddy} local buddies`}
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">
                {adminStrings.analytics.kpiVerificationRateTitle}
              </span>
              <span className="kpi-value mono">
                {`${data.verificationCompletionRate.toFixed(1)}%`}
              </span>
              <span className="kpi-sub">Studid verified outcomes</span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">
                {adminStrings.analytics.kpiAcceptanceRateTitle}
              </span>
              <span className="kpi-value mono">
                {`${data.matchAcceptanceRate.toFixed(1)}%`}
              </span>
              <span className="kpi-sub mono">
                {`${data.totalMutualMatches} mutual · ${data.totalMatchRequests} requests`}
              </span>
            </div>

            <div className="kpi-card">
              <span className="kpi-label">
                {adminStrings.analytics.kpiQueueTitle}
              </span>
              <span className="kpi-value mono">
                {data.queueSummary.openReports +
                  data.queueSummary.activeSosAlerts}
              </span>
              <span className="kpi-sub mono">
                {`${data.queueSummary.openReports} open reports · ${data.queueSummary.activeSosAlerts} SOS · ${data.queueSummary.activeBans} bans`}
              </span>
            </div>
          </section>

          <section className="panel">
            <div className="panel-body">
              <h2 style={{ margin: '0 0 14px 0', fontSize: 16 }}>
                {adminStrings.analytics.weeklyTitle}
              </h2>
              {data.weeklyFunnel.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                  {adminStrings.analytics.emptyBody}
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {data.weeklyFunnel.map((week) => (
                    <div
                      key={week.weekStart}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 13,
                        }}
                      >
                        <strong className="mono">{`Week of ${week.weekStart}`}</strong>
                        <span className="mono" style={{ color: 'var(--text-muted)' }}>
                          {`${week.requests} requests · ${week.mutualMatches} mutual matches`}
                        </span>
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${Math.round((week.requests / maxWeeklyRequests) * 100)}%`,
                          }}
                        />
                      </div>
                      <div className="bar-track">
                        <div
                          className="bar-fill bar-fill-sage"
                          style={{
                            width: `${Math.round((week.mutualMatches / maxWeeklyRequests) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-body" style={{ paddingBottom: 8 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                {adminStrings.analytics.citiesTitle}
              </h2>
            </div>
            {data.topHostCities.length === 0 ? (
              <div className="empty-state">
                <p>{adminStrings.analytics.emptyBody}</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Host city</th>
                      <th>Requests</th>
                      <th>Mutual matches</th>
                      <th>Acceptance rate</th>
                      <th style={{ width: 180 }}>Volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topHostCities.map((city) => (
                      <tr key={city.city}>
                        <td style={{ fontWeight: 600 }}>{city.city}</td>
                        <td className="mono">{city.requests}</td>
                        <td className="mono">{city.mutualMatches}</td>
                        <td className="mono">{`${city.acceptanceRate.toFixed(1)}%`}</td>
                        <td>
                          <div className="bar-track">
                            <div
                              className="bar-fill"
                              style={{
                                width: `${Math.round((city.requests / maxCityRequests) * 100)}%`,
                              }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
