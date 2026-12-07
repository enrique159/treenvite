import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { Transporter } from 'nodemailer';
import type JSONTransport from 'nodemailer/lib/json-transport';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import {
  invitationEmail,
  passwordResetEmail,
  verificationEmail,
} from './mail.templates';

@Injectable()
export class MailService {
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly webUrl: string;

  constructor(private readonly config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    this.transporter = host
      ? nodemailer.createTransport({
          host,
          port: config.get<number>('SMTP_PORT', 587),
          secure: config.get<boolean>('SMTP_SECURE', false),
          auth: config.get<string>('SMTP_USER')
            ? {
                user: config.get<string>('SMTP_USER'),
                pass: config.get<string>('SMTP_PASS'),
              }
            : undefined,
        } as SMTPTransport.Options)
      : nodemailer.createTransport({
          jsonTransport: true,
        } as JSONTransport.Options);
    this.from = config.get<string>(
      'SMTP_FROM',
      'Treenvite <no-reply@treenvite.local>',
    );
    this.webUrl = config.get<string>(
      'FRONTEND_ORIGIN',
      'http://localhost:5173',
    );
  }

  async sendVerification(
    email: string,
    name: string,
    token: string,
    variant: 'register' | 'resend' = 'register',
  ): Promise<void> {
    const url = `${this.webUrl}/auth/verify?token=${encodeURIComponent(token)}`;
    const mail = await verificationEmail({
      name,
      url,
      webUrl: this.webUrl,
      variant,
    });
    await this.send(email, mail.subject, mail.text, mail.html);
  }

  async sendPasswordReset(
    email: string,
    name: string,
    token: string,
  ): Promise<void> {
    const url = `${this.webUrl}/auth/reset-password?token=${encodeURIComponent(token)}`;
    const mail = await passwordResetEmail({ name, url, webUrl: this.webUrl });
    await this.send(email, mail.subject, mail.text, mail.html);
  }

  async sendInvitation(
    email: string,
    eventName: string,
    token: string,
    role = 'viewer',
  ): Promise<void> {
    const url = `${this.webUrl}/invitations/${encodeURIComponent(token)}`;
    const mail = await invitationEmail({
      eventName,
      role,
      url,
      webUrl: this.webUrl,
    });
    await this.send(email, mail.subject, mail.text, mail.html);
  }

  private async send(
    to: string,
    subject: string,
    text: string,
    html: string,
  ): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject,
      text,
      html,
    });
  }
}
