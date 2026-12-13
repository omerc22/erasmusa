'use client';

import { useState, type FormEvent } from 'react';
import type { AdminPrincipalProfile } from '@erasmus/shared';
import { AdminApiError, adminApi } from '../lib/adminApi';
import { adminStrings } from '../strings';

export interface AdminLoginPageProps {
  readonly onAuthenticated: (admin: AdminPrincipalProfile) => void;
}

export function AdminLoginPage({ onAuthenticated }: AdminLoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) {
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await adminApi.login({
        email: email.trim().toLowerCase(),
        password,
      });
      onAuthenticated(res.admin);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 403) {
        setError(adminStrings.common.errorForbidden);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(adminStrings.login.errorFallback);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <section className="login-card" aria-label={adminStrings.login.title}>
        <div>
          <p className="admin-brand-sub" style={{ marginBottom: 4 }}>
            {adminStrings.brandTitle}
          </p>
          <h1 className="page-title">{adminStrings.login.title}</h1>
          <p className="page-subtitle">{adminStrings.login.subtitle}</p>
        </div>

        {error ? (
          <div className="banner banner-error" role="alert">
            <span>{error}</span>
          </div>
        ) : null}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div className="field">
            <label htmlFor="admin-email">{adminStrings.login.emailLabel}</label>
            <input
              id="admin-email"
              type="email"
              className="input"
              required
              autoComplete="username"
              placeholder={adminStrings.login.emailPlaceholder}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="field">
            <label htmlFor="admin-password">
              {adminStrings.login.passwordLabel}
            </label>
            <input
              id="admin-password"
              type="password"
              className="input"
              required
              autoComplete="current-password"
              placeholder={adminStrings.login.passwordPlaceholder}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || email.trim().length === 0 || password.length === 0}
            style={{ width: '100%', padding: '11px 16px' }}
          >
            {submitting
              ? adminStrings.login.submitting
              : adminStrings.login.submit}
          </button>
        </form>
      </section>
    </main>
  );
}
