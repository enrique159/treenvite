import mjml2html from 'mjml';

/**
 * Plantillas de correo transaccional en MJML.
 *
 * Branding tomado del sitio (frontend):
 * - Iso y palabra de marca de `components/LogoIso.vue` y `components/BrandMark.vue`.
 * - Paleta de `views/HomeView.vue` y `style.css` (tema DaisyUI `treenvite`).
 * - Enlaces de pie de `components/LegalLinks.vue` y `router/index.ts`.
 *
 * Los SVG se incrustan en línea (copiados de `LogoIso.vue`) porque el
 * correo no puede depender de los assets estáticos del frontend.
 */

export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}

const INK = '#173d2e';
const BODY = '#415d50';
const MUTED = '#6b7c75';
const CTA = '#a4412c';
const ISO = '#DC5A3A';
const BADGE_BG = '#e7eee1';
const BADGE_TEXT = '#28513d';
const CARD_BORDER = '#e8e5d9';
const PAGE_BG = '#f5f5ec';
const CARD_BG = '#fffdf8';

/** Iso de Treenvite, copiado de `frontend/src/components/LogoIso.vue`. */
const LOGO_SVG = `<svg width="32" height="34" viewBox="0 0 858 889" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Treenvite"><path d="M148.764 307.591C139.001 297.828 139.001 281.999 148.764 272.236L276.043 144.957C356.101 64.8995 485.899 64.8995 565.957 144.957V144.957C646.014 225.014 646.014 354.813 565.957 434.871V434.871C485.899 514.928 356.101 514.928 276.043 434.871L148.764 307.591Z" fill="${ISO}"/><path d="M25 888.914C11.1929 888.914 1.47695e-05 877.721 1.4166e-05 863.914L6.29795e-06 683.914C1.34902e-06 570.695 91.7816 478.914 205 478.914V478.914C318.218 478.914 410 570.695 410 683.914V683.914C410 797.132 318.218 888.914 205 888.914L25 888.914Z" fill="${ISO}"/><path d="M833 478.914C846.807 478.914 858 490.107 858 503.914L858 683.914C858 797.132 766.218 888.914 653 888.914V888.914C539.782 888.914 448 797.132 448 683.914V683.914C448 570.695 539.782 478.914 653 478.914L833 478.914Z" fill="${ISO}"/></svg>`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function header(webUrl: string): string {
  return `
      <mj-section background-color="${CARD_BG}" padding="20px 24px 12px 24px">
        <mj-column>
          <mj-text padding="0">
            <a href="${webUrl}" style="text-decoration:none;">
              <span style="display:inline-block;vertical-align:middle;">${LOGO_SVG}</span>
              <span style="display:inline-block;vertical-align:middle;margin-left:10px;font-family:'DM Sans',Arial,Helvetica,sans-serif;font-size:22px;font-weight:700;letter-spacing:-0.02em;color:${INK};">Treenvite</span>
            </a>
          </mj-text>
        </mj-column>
      </mj-section>
      <mj-section background-color="${CARD_BG}" padding="0 24px">
        <mj-column>
          <mj-divider border-color="${CARD_BORDER}" border-width="1px" padding="0" />
        </mj-column>
      </mj-section>`;
}

function footer(webUrl: string, reason: string): string {
  return `
      <mj-section background-color="${CARD_BG}" padding="8px 24px 0 24px">
        <mj-column>
          <mj-divider border-color="${CARD_BORDER}" border-width="1px" padding="0 0 16px 0" />
          <mj-text align="center" font-size="14px" font-weight="700" color="${INK}" padding="0 0 4px 0">Treenvite</mj-text>
          <mj-text align="center" font-size="13px" color="${BODY}" padding="0 0 12px 0">Tu lista de invitados, confirmaciones y relaciones en un solo lugar.</mj-text>
          <mj-text align="center" font-size="13px" padding="0 0 12px 0">
            <a href="${webUrl}/auth/login" style="color:${INK};font-weight:700;text-decoration:underline;">Iniciar sesión</a>
            <span style="color:${MUTED};"> · </span>
            <a href="${webUrl}/ayuda" style="color:${INK};text-decoration:underline;">Ayuda</a>
            <span style="color:${MUTED};"> · </span>
            <a href="${webUrl}/terminos" style="color:${INK};text-decoration:underline;">Términos</a>
            <span style="color:${MUTED};"> · </span>
            <a href="${webUrl}/privacidad" style="color:${INK};text-decoration:underline;">Privacidad</a>
            <span style="color:${MUTED};"> · </span>
            <a href="${webUrl}/documentacion/api" style="color:${INK};text-decoration:underline;">API</a>
          </mj-text>
          <mj-text align="center" font-size="12px" color="${MUTED}" padding="0 0 6px 0">${reason}</mj-text>
          <mj-text align="center" font-size="12px" color="${MUTED}" padding="0 0 6px 0">Este es un mensaje automático, por favor no respondas a este correo.</mj-text>
          <mj-text align="center" font-size="12px" color="${MUTED}" padding="0 0 20px 0">© 2026 Treenvite · <a href="${webUrl}" style="color:${MUTED};text-decoration:underline;">treenvite</a></mj-text>
        </mj-column>
      </mj-section>`;
}

interface LayoutParts {
  title: string;
  preheader: string;
  badge: string;
  heading: string;
  intro: string;
  actionUrl: string;
  actionLabel: string;
  fallbackHint: string;
  expiryNote: string;
  reason: string;
  webUrl: string;
}

function layout(parts: LayoutParts): string {
  return `<mjml>
  <mj-head>
    <mj-title>${escapeHtml(parts.title)}</mj-title>
    <mj-preview>${escapeHtml(parts.preheader)}</mj-preview>
    <mj-font name="DM Sans" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;700&amp;display=swap" />
    <mj-font name="DM Serif Display" href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&amp;display=swap" />
    <mj-attributes>
      <mj-all font-family="'DM Sans',Arial,Helvetica,sans-serif" />
      <mj-text font-size="16px" line-height="1.6" color="${BODY}" />
      <mj-button background-color="${CTA}" color="#ffffff" font-size="16px" font-weight="700" border-radius="999px" padding="14px 28px" />
      <mj-section padding="0" />
    </mj-attributes>
  </mj-head>
  <mj-body background-color="${PAGE_BG}">
    ${header(parts.webUrl)}
    <mj-section background-color="${CARD_BG}" padding="8px 24px 24px 24px">
      <mj-column>
        <mj-text padding="16px 0 12px 0">
          <span style="display:inline-block;background-color:${BADGE_BG};color:${BADGE_TEXT};font-size:13px;font-weight:700;padding:6px 14px;border-radius:999px;">${escapeHtml(parts.badge)}</span>
        </mj-text>
        <mj-text font-family="'DM Serif Display',Georgia,serif" font-size="28px" line-height="1.2" color="${INK}" padding="0 0 12px 0">${parts.heading}</mj-text>
        <mj-text padding="0 0 20px 0">${parts.intro}</mj-text>
        <mj-button href="${parts.actionUrl}">${escapeHtml(parts.actionLabel)}</mj-button>
        <mj-text font-size="14px" padding="20px 0 0 0">${parts.fallbackHint}<br /><a href="${parts.actionUrl}" style="color:${INK};font-weight:700;word-break:break-all;">${parts.actionUrl}</a></mj-text>
        <mj-text padding="16px 0 0 0">
          <span style="display:inline-block;background-color:${PAGE_BG};border:1px solid ${CARD_BORDER};border-radius:12px;font-size:13px;color:${BODY};padding:10px 14px;">${escapeHtml(parts.expiryNote)}</span>
        </mj-text>
      </mj-column>
    </mj-section>
    ${footer(parts.webUrl, escapeHtml(parts.reason))}
  </mj-body>
</mjml>`;
}

async function render(mjml: string): Promise<string> {
  const { html, errors } = await mjml2html(mjml, {
    validationLevel: 'soft',
    minify: false,
  });
  if (errors.length > 0) {
    throw new Error(
      `Plantilla de correo inválida: ${errors.map((error) => error.message).join('; ')}`,
    );
  }
  return html;
}

async function layoutToMail(
  parts: LayoutParts,
  subject: string,
  text: string,
): Promise<RenderedMail> {
  return { subject, text, html: await render(layout(parts)) };
}

export async function verificationEmail(input: {
  name: string;
  url: string;
  webUrl: string;
  variant: 'register' | 'resend';
}): Promise<RenderedMail> {
  const safeName = escapeHtml(input.name.trim() || 'Hola');
  const intro =
    input.variant === 'register'
      ? `Hola ${safeName}, gracias por crear tu cuenta en <strong>Treenvite</strong>. Confirma tu correo para empezar a organizar tus eventos en tabla o en árbol.`
      : `Hola ${safeName}, generamos un <strong>nuevo enlace de confirmación</strong> para tu cuenta de Treenvite. Si ya confirmaste tu correo, puedes ignorar este mensaje.`;
  const parts: LayoutParts = {
    title: 'Confirma tu cuenta en Treenvite',
    preheader:
      input.variant === 'register'
        ? 'Confirma tu cuenta para empezar a organizar tus eventos.'
        : 'Aquí tienes un nuevo enlace para confirmar tu cuenta.',
    badge: 'Confirma tu cuenta',
    heading: `Hola ${safeName},<br />confirma tu cuenta`,
    intro,
    actionUrl: input.url,
    actionLabel: 'Confirmar mi cuenta',
    fallbackHint: 'Si el botón no funciona, copia y pega este enlace en tu navegador:',
    expiryNote: 'Por seguridad, este enlace caduca en 24 horas.',
    reason:
      input.variant === 'register'
        ? 'Recibes este correo porque creaste una cuenta en Treenvite con esta dirección.'
        : 'Recibes este correo porque solicitaste un nuevo enlace de confirmación.',
    webUrl: input.webUrl,
  };
  const text =
    input.variant === 'register'
      ? `Hola ${input.name}, gracias por crear tu cuenta en Treenvite. Confirma tu correo aquí: ${input.url} (caduca en 24 horas). Si no creaste esta cuenta, ignora este mensaje.`
      : `Hola ${input.name}, aquí tienes un nuevo enlace para confirmar tu cuenta de Treenvite: ${input.url} (caduca en 24 horas). Si ya confirmaste tu correo, ignora este mensaje.`;
  return layoutToMail(parts, 'Confirma tu cuenta en Treenvite', text);
}

export async function passwordResetEmail(input: {
  name: string;
  url: string;
  webUrl: string;
}): Promise<RenderedMail> {
  const safeName = escapeHtml(input.name.trim() || 'Hola');
  const parts: LayoutParts = {
    title: 'Restablece tu contraseña de Treenvite',
    preheader: 'Crea una contraseña nueva para volver a entrar a tu cuenta.',
    badge: 'Restablece tu contraseña',
    heading: `Hola ${safeName},<br />crea una contraseña nueva`,
    intro: `Recibimos una solicitud para restablecer la contraseña de tu cuenta en <strong>Treenvite</strong>. Pulsa el botón para elegir una nueva y volver a tus eventos.`,
    actionUrl: input.url,
    actionLabel: 'Crear una contraseña nueva',
    fallbackHint: 'Si el botón no funciona, copia y pega este enlace en tu navegador:',
    expiryNote: 'Por seguridad, este enlace caduca en 1 hora.',
    reason:
      'Recibes este correo porque se solicitó restablecer la contraseña de tu cuenta. Si no fuiste tú, tu contraseña no cambiará e ignora este mensaje.',
    webUrl: input.webUrl,
  };
  const text = `Hola ${input.name}, restablece tu contraseña de Treenvite aquí: ${input.url} (caduca en 1 hora). Si no pediste este cambio, ignora este mensaje.`;
  return layoutToMail(parts, 'Restablece tu contraseña de Treenvite', text);
}

const ROLE_LABELS: Record<string, string> = {
  viewer: 'lectura',
  editor: 'edición',
  owner: 'administración',
};

export async function invitationEmail(input: {
  eventName: string;
  role: string;
  url: string;
  webUrl: string;
}): Promise<RenderedMail> {
  const safeEvent = escapeHtml(input.eventName);
  const roleLabel = ROLE_LABELS[input.role] ?? input.role;
  const parts: LayoutParts = {
    title: `Te invitaron a ${input.eventName}`,
    preheader: `Te invitaron a colaborar en ${input.eventName}. Acepta tu invitación.`,
    badge: 'Te invitaron a colaborar',
    heading: `Te invitaron a<br />«${safeEvent}»`,
    intro: `Alguien te invitó a colaborar en el evento <strong>«${safeEvent}»</strong> en Treenvite con permiso de <strong>${escapeHtml(roleLabel)}</strong>. Acepta la invitación para ver la lista de invitados, sus confirmaciones y el árbol de relaciones.`,
    actionUrl: input.url,
    actionLabel: 'Ver mi invitación',
    fallbackHint: 'Si el botón no funciona, copia y pega este enlace en tu navegador:',
    expiryNote: 'Esta invitación caduca en 7 días.',
    reason: `Recibes este correo porque te invitaron a colaborar en «${input.eventName}». Necesitarás iniciar sesión con esta misma dirección para aceptarla.`,
    webUrl: input.webUrl,
  };
  const text = `Te invitaron a colaborar en ${input.eventName} (permiso de ${roleLabel}). Acepta tu invitación aquí: ${input.url} (caduca en 7 días).`;
  return layoutToMail(parts, `Te invitaron a ${input.eventName}`, text);
}
