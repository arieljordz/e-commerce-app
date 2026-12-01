import nodemailer from 'nodemailer';

/**
 * Email adapter with one contract: `send({ to, subject, text })`.
 *
 * - `console` prints messages in development and sends nothing in production.
 * - `smtp` delivers through any SMTP server (Brevo, Gmail app password, etc.).
 *
 * `delivers` tells callers whether a real message leaves the server, so optional
 * emails (order updates) are only produced when someone will receive them.
 * Message bodies are never logged: they can contain password-reset links.
 */
export function createEmailService({ provider, isProduction, logger, smtp, createTransport }) {
  if (provider === 'smtp') return createSmtpEmailService({ smtp, logger, createTransport });
  if (provider !== 'console') {
    throw new Error(`Unsupported EMAIL_PROVIDER "${provider}"`);
  }

  return {
    provider: 'console',
    delivers: false,
    async send({ to, subject, text }) {
      if (isProduction) {
        logger.warn({ subject }, 'Email not sent: no email provider configured');
        return;
      }
      process.stdout.write(
        `\n----- email (console driver) -----\nTo: ${to}\nSubject: ${subject}\n\n${text}\n----------------------------------\n\n`,
      );
    },
    async verify() {
      return !isProduction;
    },
  };
}

function createSmtpEmailService({ smtp, logger, createTransport = nodemailer.createTransport }) {
  const transport = createTransport({
    host: smtp.host,
    port: smtp.port,
    // true = TLS from the start (port 465); false = STARTTLS, which is then required.
    secure: smtp.secure,
    requireTLS: !smtp.secure,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  return {
    provider: 'smtp',
    delivers: true,
    async send({ to, subject, text }) {
      try {
        await transport.sendMail({ from: smtp.from, to, subject, text });
      } catch (err) {
        // Callers treat email as best effort; the SMTP error code is enough to diagnose.
        logger.error(
          { subject, smtpCode: err.responseCode ?? err.code ?? null },
          'Email could not be sent',
        );
        // eslint-disable-next-line preserve-caught-error -- SMTP errors can echo recipient addresses; callers log this error, so the original is dropped on purpose.
        throw new Error('Email could not be sent');
      }
    },
    /** Checks the connection and credentials once at startup. */
    async verify() {
      try {
        await transport.verify();
        return true;
      } catch (err) {
        logger.error({ smtpCode: err.responseCode ?? err.code ?? null }, 'SMTP check failed');
        return false;
      }
    },
  };
}
