/**
 * Email adapter. v1 ships only a console driver (BUSINESS_RULES: email provider
 * is chosen at deployment). A real provider is added as another driver with the
 * same `send({ to, subject, text })` contract.
 */
export function createEmailService({ provider, isProduction, logger }) {
  if (provider !== 'console') {
    throw new Error(`Unsupported EMAIL_PROVIDER "${provider}"`);
  }

  return {
    async send({ to, subject, text }) {
      if (isProduction) {
        // Never write message bodies (which may contain reset links) to production logs.
        logger.warn({ subject }, 'Email not sent: no email provider configured');
        return;
      }
      process.stdout.write(
        `\n----- email (console driver) -----\nTo: ${to}\nSubject: ${subject}\n\n${text}\n----------------------------------\n\n`,
      );
    },
  };
}
