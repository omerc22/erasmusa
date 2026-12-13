import { Inject, Injectable } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import type { ApiEnvironment } from '@erasmus/config';
import { API_CONFIG_TOKEN } from '../db/rds-pool.js';

export interface VerificationOtpEmailPayload {
  readonly to: string;
  readonly otpCode: string;
  readonly universityName?: string;
  readonly expiresMinutes: number;
}

export interface MatchFoundEmailPayload {
  readonly to: string;
  readonly hostCity: string;
  readonly peerDisplayName: string;
}

export interface PasswordResetEmailPayload {
  readonly to: string;
  readonly resetCode: string;
  readonly expiresMinutes: number;
}

export interface SosAlertEmailPayload {
  readonly sosAlertId: string;
  readonly triggeredByUserId: string;
  readonly triggeredByName: string;
  readonly triggeredByEmail: string | null;
  readonly matchId: string;
  readonly peerUserId: string;
  readonly peerName: string;
  readonly approximateCity: string;
  readonly approximateDistrict: string | null;
  readonly coordinatesLabel: string | null;
  readonly primaryEmergencyPhone: string;
  readonly secondaryEmergencyPhone: string | null;
  readonly note: string | null;
  readonly createdAtIso: string;
}

export interface SendMailResult {
  readonly delivered: boolean;
  readonly transport: 'smtp' | 'disabled';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Backend-only Nodemailer SMTP service for erasmusa.
 * Never logs recipient email addresses, OTP codes, or SMTP credentials.
 */
@Injectable()
export class MailerService {
  private readonly transporter: Transporter | null;
  private readonly fromAddress: string;
  private readonly safetyAlertEmail: string;

  constructor(@Inject(API_CONFIG_TOKEN) config: ApiEnvironment) {
    this.fromAddress = config.SMTP_FROM;
    this.safetyAlertEmail = config.SAFETY_ALERT_EMAIL;

    if (config.SMTP_HOST !== undefined) {
      const auth =
        config.SMTP_USER !== undefined && config.SMTP_PASS !== undefined
          ? { user: config.SMTP_USER, pass: config.SMTP_PASS }
          : undefined;

      this.transporter = nodemailer.createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_PORT === 465,
        ...(auth !== undefined ? { auth } : {}),
      });
    } else {
      this.transporter = null;
    }
  }

  isConfigured(): boolean {
    return this.transporter !== null;
  }

  async sendVerificationOtp(
    payload: VerificationOtpEmailPayload,
  ): Promise<SendMailResult> {
    if (this.transporter === null) {
      return { delivered: false, transport: 'disabled' };
    }

    const universityLine = payload.universityName
      ? `Institution: ${payload.universityName}\n`
      : '';

    const text = [
      'erasmusa — Student Verification',
      '',
      `Your verification code is: ${payload.otpCode}`,
      universityLine ? universityLine.trimEnd() : '',
      `This code expires in ${payload.expiresMinutes} minutes.`,
      '',
      'If you did not request this verification, you can safely ignore this email.',
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    const htmlInstitution = payload.universityName
      ? `<p style="margin:0 0 12px 0;font-size:13px;color:#4E627C;">Institution: <strong>${escapeHtml(payload.universityName)}</strong></p>`
      : '';

    const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F4F7FA;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#0F1B2D;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:460px;margin:0 auto;background:#FFFFFF;border:1px solid #D8E2EE;border-radius:4px;">
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 6px 0;font-family:'JetBrains Mono',monospace;font-size:11px;letter-spacing:0.06em;color:#4E627C;text-transform:uppercase;">erasmusa / verification</p>
        <h1 style="margin:0 0 12px 0;font-size:20px;line-height:26px;font-weight:600;color:#0F1B2D;">Verify your student email</h1>
        ${htmlInstitution}
        <p style="margin:0 0 16px 0;font-size:14px;line-height:20px;color:#4E627C;">Enter the 6-digit verification code below in erasmusa:</p>
        <div style="margin:0 0 16px 0;padding:14px 16px;background:#E8EFF7;border:1px solid #D8E2EE;border-radius:4px;font-family:'JetBrains Mono',monospace;font-size:24px;font-weight:600;letter-spacing:0.18em;color:#0F1B2D;text-align:center;">
          ${escapeHtml(payload.otpCode)}
        </div>
        <p style="margin:0;font-size:12px;line-height:18px;color:#4E627C;">Expires in ${payload.expiresMinutes} minutes. Powered by Studid &amp; erasmusa.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

    await this.transporter.sendMail({
      from: this.fromAddress,
      to: payload.to,
      subject: `erasmusa verification code: ${payload.otpCode}`,
      text,
      html,
    });

    return { delivered: true, transport: 'smtp' };
  }

  async sendMatchFoundNotification(
    payload: MatchFoundEmailPayload,
  ): Promise<SendMailResult> {
    if (this.transporter === null) {
      return { delivered: false, transport: 'disabled' };
    }

    const text = [
      'erasmusa · New Match',
      '',
      `You have a new match proposal in ${payload.hostCity}: ${payload.peerDisplayName}.`,
      'Open erasmusa to review and accept or decline your match.',
    ].join('\n');

    const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F4F7FA;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#0F1B2D;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:460px;margin:0 auto;background:#FFFFFF;border:1px solid #D8E2EE;border-radius:16px;">
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 6px 0;font-family:'JetBrains Mono',monospace;font-size:11px;letter-spacing:0.06em;color:#1F8A70;text-transform:uppercase;">erasmusa · match</p>
        <h1 style="margin:0 0 12px 0;font-size:20px;line-height:26px;font-weight:600;color:#0F1B2D;">You have a new match in ${escapeHtml(payload.hostCity)}</h1>
        <p style="margin:0 0 16px 0;font-size:14px;line-height:20px;color:#4E627C;"><strong>${escapeHtml(payload.peerDisplayName)}</strong> is ready to review. Open erasmusa to accept or decline.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

    await this.transporter.sendMail({
      from: this.fromAddress,
      to: payload.to,
      subject: `erasmusa: New match in ${payload.hostCity}`,
      text,
      html,
    });

    return { delivered: true, transport: 'smtp' };
  }

  async sendPasswordResetCode(
    payload: PasswordResetEmailPayload,
  ): Promise<SendMailResult> {
    if (this.transporter === null) {
      return { delivered: false, transport: 'disabled' };
    }

    const text = [
      'erasmusa · Password Reset',
      '',
      `Your password reset code is: ${payload.resetCode}`,
      `This code expires in ${payload.expiresMinutes} minutes.`,
      '',
      'If you did not request a password reset, you can safely ignore this email.',
    ].join('\n');

    const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F4F7FA;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#0F1B2D;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:460px;margin:0 auto;background:#FFFFFF;border:1px solid #D8E2EE;border-radius:16px;">
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 6px 0;font-family:'JetBrains Mono',monospace;font-size:11px;letter-spacing:0.06em;color:#2667C9;text-transform:uppercase;">erasmusa · password reset</p>
        <h1 style="margin:0 0 12px 0;font-size:20px;line-height:26px;font-weight:600;color:#0F1B2D;">Reset your password</h1>
        <p style="margin:0 0 16px 0;font-size:14px;line-height:20px;color:#4E627C;">Enter this 6-digit code in the app to choose a new password:</p>
        <div style="margin:0 0 16px 0;padding:14px 16px;background:#E8EFF7;border:1px solid #D8E2EE;border-radius:12px;font-family:'JetBrains Mono',monospace;font-size:24px;letter-spacing:0.24em;font-weight:700;text-align:center;color:#0F1B2D;">${escapeHtml(payload.resetCode)}</div>
        <p style="margin:0;font-size:12px;line-height:18px;color:#4E627C;">Expires in ${payload.expiresMinutes} minutes. If you did not request this, ignore this email.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

    await this.transporter.sendMail({
      from: this.fromAddress,
      to: payload.to,
      subject: 'erasmusa: Password reset code',
      text,
      html,
    });

    return { delivered: true, transport: 'smtp' };
  }

  async sendSosSafetyAlert(
    payload: SosAlertEmailPayload,
  ): Promise<SendMailResult> {
    if (this.transporter === null) {
      return { delivered: false, transport: 'disabled' };
    }

    const districtLine = payload.approximateDistrict
      ? `District / Campus: ${payload.approximateDistrict}`
      : 'District / Campus: Not specified';
    const coordsLine = payload.coordinatesLabel
      ? `Consented foreground coordinates: ${payload.coordinatesLabel}`
      : 'Consented foreground coordinates: Not shared';
    const secondaryPhoneLine = payload.secondaryEmergencyPhone
      ? `Secondary emergency phone: ${payload.secondaryEmergencyPhone}`
      : 'Secondary emergency phone: None on file';
    const noteLine = payload.note
      ? `Student note: ${payload.note}`
      : 'Student note: None';

    const text = [
      'URGENT · erasmusa SOS Safety Alert',
      '',
      `SOS Alert ID: ${payload.sosAlertId}`,
      `Triggered at: ${payload.createdAtIso}`,
      `Student: ${payload.triggeredByName} (${payload.triggeredByUserId})`,
      `Student email: ${payload.triggeredByEmail ?? 'Unavailable'}`,
      `Match ID: ${payload.matchId}`,
      `Matched peer: ${payload.peerName} (${payload.peerUserId})`,
      `City: ${payload.approximateCity}`,
      districtLine,
      coordsLine,
      `Primary emergency phone: ${payload.primaryEmergencyPhone}`,
      secondaryPhoneLine,
      noteLine,
      '',
      'Confidential safety escalation for authorized erasmusa staff and emergency response only.',
    ].join('\n');

    const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F4F7FA;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#0F1B2D;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#FFFFFF;border:1px solid #E06D53;border-radius:16px;">
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 6px 0;font-family:'JetBrains Mono',monospace;font-size:11px;letter-spacing:0.06em;color:#E06D53;text-transform:uppercase;font-weight:700;">erasmusa · urgent sos alert</p>
        <h1 style="margin:0 0 12px 0;font-size:20px;line-height:26px;font-weight:600;color:#0F1B2D;">Active SOS alert in ${escapeHtml(payload.approximateCity)}</h1>
        <p style="margin:0 0 16px 0;font-size:13px;line-height:20px;color:#4E627C;">Alert ID: <code>${escapeHtml(payload.sosAlertId)}</code> · ${escapeHtml(payload.createdAtIso)}</p>
        <div style="margin:0 0 16px 0;padding:14px 16px;background:#FCECE8;border:1px solid #E06D53;border-radius:12px;font-size:13px;line-height:20px;color:#0F1B2D;">
          <div><strong>Student:</strong> ${escapeHtml(payload.triggeredByName)} (${escapeHtml(payload.triggeredByUserId)})</div>
          <div><strong>Email:</strong> ${escapeHtml(payload.triggeredByEmail ?? 'Unavailable')}</div>
          <div><strong>Primary phone:</strong> ${escapeHtml(payload.primaryEmergencyPhone)}</div>
          <div><strong>Backup phone:</strong> ${escapeHtml(payload.secondaryEmergencyPhone ?? 'None')}</div>
          <div><strong>City / Area:</strong> ${escapeHtml(payload.approximateCity)}${payload.approximateDistrict ? ` · ${escapeHtml(payload.approximateDistrict)}` : ''}</div>
          <div><strong>Coordinates:</strong> ${escapeHtml(payload.coordinatesLabel ?? 'Not shared')}</div>
          <div><strong>Match ID:</strong> ${escapeHtml(payload.matchId)}</div>
          <div><strong>Matched peer:</strong> ${escapeHtml(payload.peerName)} (${escapeHtml(payload.peerUserId)})</div>
          ${payload.note ? `<div><strong>Note:</strong> ${escapeHtml(payload.note)}</div>` : ''}
        </div>
        <p style="margin:0;font-size:12px;line-height:18px;color:#4E627C;">Confidential safety disclosure for authorized erasmusa staff and emergency authorities only.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

    await this.transporter.sendMail({
      from: this.fromAddress,
      to: this.safetyAlertEmail,
      subject: `[URGENT SOS] erasmusa safety alert · ${payload.approximateCity}`,
      text,
      html,
    });

    return { delivered: true, transport: 'smtp' };
  }
}
