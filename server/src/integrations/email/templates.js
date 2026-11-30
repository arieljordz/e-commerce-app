export function passwordResetEmail({ to, name, resetUrl, expiresInMinutes }) {
  return {
    to,
    subject: 'Reset your password',
    text: [
      `Hi ${name},`,
      '',
      'We received a request to reset your password. Open this link to choose a new one:',
      resetUrl,
      '',
      `The link expires in ${expiresInMinutes} minutes and can be used once.`,
      "If you didn't ask for this, you can ignore this email — your password won't change.",
    ].join('\n'),
  };
}
