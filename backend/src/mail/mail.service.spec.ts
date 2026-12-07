import { MailService } from './mail.service';

function buildService() {
  const config = {
    get: jest.fn((key: string, fallback?: unknown) => {
      const values: Record<string, unknown> = {
        FRONTEND_ORIGIN: 'https://app.example.com',
      };
      return values[key] ?? fallback;
    }),
  };
  const service = new MailService(config as never);
  const sendMail = jest.fn().mockResolvedValue({});
  (
    service as unknown as { transporter: { sendMail: typeof sendMail } }
  ).transporter.sendMail = sendMail;
  return { service, sendMail };
}

function lastHtml(sendMail: jest.Mock): string {
  return sendMail.mock.calls[sendMail.mock.calls.length - 1][0].html as string;
}

describe('MailService', () => {
  it('builds verification links against the configured frontend origin', async () => {
    const { service, sendMail } = buildService();

    await service.sendVerification(
      'ana@example.com',
      'Ana',
      'token con espacios',
    );

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ana@example.com',
        text: expect.stringContaining(
          'https://app.example.com/auth/verify?token=token%20con%20espacios',
        ),
      }),
    );
  });

  it('renders the registration email with branding, action and footer', async () => {
    const { service, sendMail } = buildService();

    await service.sendVerification('ana@example.com', 'Ana', 'abc123');

    const html = lastHtml(sendMail);
    expect(html).toContain('Confirmar mi cuenta');
    expect(html).toContain('https://app.example.com/auth/verify?token=abc123');
    expect(html).toContain('<svg');
    expect(html).toContain('Treenvite');
    expect(html).toContain('24 horas');
    expect(html).toContain('https://app.example.com/ayuda');
    expect(html).toContain('https://app.example.com/terminos');
    expect(html).toContain('https://app.example.com/privacidad');
    expect(html).toContain('© 2026 Treenvite');
  });

  it('renders a distinct copy for the resend-verification case', async () => {
    const { service, sendMail } = buildService();

    await service.sendVerification(
      'ana@example.com',
      'Ana',
      'abc123',
      'resend',
    );

    const html = lastHtml(sendMail);
    expect(html).toContain('nuevo enlace');
    expect(html).toContain('24 horas');
  });

  it('renders the password-reset email with a 1-hour expiry note', async () => {
    const { service, sendMail } = buildService();

    await service.sendPasswordReset('ana@example.com', 'Ana', 'reset-1');

    const html = lastHtml(sendMail);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'Restablece tu contraseña de Treenvite',
      }),
    );
    expect(html).toContain('Crear una contraseña nueva');
    expect(html).toContain(
      'https://app.example.com/auth/reset-password?token=reset-1',
    );
    expect(html).toContain('1 hora');
  });

  it('renders the invitation email with event, role and 7-day expiry', async () => {
    const { service, sendMail } = buildService();

    await service.sendInvitation(
      'invitada@example.com',
      'Boda Ana y Luis',
      'invite-1',
      'editor',
    );

    const html = lastHtml(sendMail);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: 'Te invitaron a Boda Ana y Luis',
      }),
    );
    expect(html).toContain('Ver mi invitación');
    expect(html).toContain('https://app.example.com/invitations/invite-1');
    expect(html).toContain('edición');
    expect(html).toContain('7 días');
  });

  it('escapes user content instead of breaking the template', async () => {
    const { service, sendMail } = buildService();

    await service.sendInvitation(
      'invitada@example.com',
      '<script>alert("x")</script>',
      'invite-1',
      'viewer',
    );

    const html = lastHtml(sendMail);
    expect(html).not.toContain('<script>alert');
    expect(html).toContain(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;',
    );
  });
});
