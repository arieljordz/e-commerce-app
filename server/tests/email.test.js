import { describe, expect, it, vi } from 'vitest';
import { createEmailService } from '../src/integrations/email/index.js';
import { orderUpdateEmail } from '../src/integrations/email/templates.js';

const smtp = {
  host: 'smtp.example',
  port: 587,
  secure: false,
  user: 'mailer',
  pass: 'not-a-real-password',
  from: 'Shop <shop@example.com>',
};

function fakeTransport({ fail = false } = {}) {
  const sent = [];
  const options = [];
  return {
    sent,
    options,
    createTransport(opts) {
      options.push(opts);
      return {
        async sendMail(message) {
          if (fail)
            throw Object.assign(new Error('535 auth failed for mailer'), { responseCode: 535 });
          sent.push(message);
        },
        async verify() {
          if (fail) throw Object.assign(new Error('connect refused'), { code: 'ECONNREFUSED' });
          return true;
        },
      };
    },
  };
}

const logger = () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn() });

describe('email service', () => {
  it('sends through SMTP with STARTTLS required and the configured sender', async () => {
    const transport = fakeTransport();
    const email = createEmailService({
      provider: 'smtp',
      logger: logger(),
      smtp,
      createTransport: transport.createTransport,
    });
    expect(email.delivers).toBe(true);
    await email.send({ to: 'juan@example.com', subject: 'Hi', text: 'Body' });
    expect(transport.sent).toEqual([
      { from: 'Shop <shop@example.com>', to: 'juan@example.com', subject: 'Hi', text: 'Body' },
    ]);
    expect(transport.options[0]).toMatchObject({
      host: 'smtp.example',
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: 'mailer', pass: 'not-a-real-password' },
    });
    expect(await email.verify()).toBe(true);
  });

  it('logs only the SMTP code on failure, never the message or credentials', async () => {
    const log = logger();
    const email = createEmailService({
      provider: 'smtp',
      logger: log,
      smtp,
      createTransport: fakeTransport({ fail: true }).createTransport,
    });
    await expect(
      email.send({ to: 'juan@example.com', subject: 'Reset', text: 'https://x/reset?token=abc' }),
    ).rejects.toThrow('Email could not be sent');
    const logged = JSON.stringify(log.error.mock.calls);
    expect(logged).toContain('535');
    expect(logged).not.toContain('token=abc');
    expect(logged).not.toContain('not-a-real-password');
    expect(await email.verify()).toBe(false);
  });

  it('console driver sends nothing in production', async () => {
    const log = logger();
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const email = createEmailService({ provider: 'console', isProduction: true, logger: log });
    await email.send({ to: 'a@example.com', subject: 'Reset', text: 'secret link' });
    expect(write).not.toHaveBeenCalled();
    expect(email.delivers).toBe(false);
    write.mockRestore();
  });

  it('formats order update emails with a link to the order', () => {
    const message = orderUpdateEmail({
      to: 'juan@example.com',
      name: 'Juan',
      order: { orderNumber: 'ORD-261201-ABC123' },
      title: 'Order shipped',
      body: 'Courier: LBC',
      appUrl: 'https://shop.example',
    });
    expect(message.subject).toBe('Order shipped: order ORD-261201-ABC123');
    expect(message.text).toContain('https://shop.example/account/orders/ORD-261201-ABC123');
    expect(message.text).toContain('Courier: LBC');
  });
});
