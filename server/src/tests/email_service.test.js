import { afterEach, describe, expect, jest, test } from '@jest/globals';

describe('email.service HTTPS API providers', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete process.env.BREVO_API_KEY;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    jest.resetModules();
  });

  test('parseSenderAddress handles display name and plain email', async () => {
    const { parseSenderAddress } = await import('../services/email.service.js');
    expect(parseSenderAddress('"CoBuy Team" <team@cobuy.app>')).toEqual({
      name: 'CoBuy Team',
      email: 'team@cobuy.app',
    });
    expect(parseSenderAddress('plain@cobuy.app')).toEqual({
      name: 'CoBuy',
      email: 'plain@cobuy.app',
    });
  });

  test('sends via Brevo HTTPS API when BREVO_API_KEY is configured', async () => {
    process.env.BREVO_API_KEY = 'xkeysib_test_placeholder';
    process.env.EMAIL_FROM = 'CoBuy <verified@gmail.com>';
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ messageId: '<brevo-123>' }),
    });

    const { sendEmail } = await import('../services/email.service.js');
    const result = await sendEmail({
      to: 'user@example.com',
      subject: 'Hello',
      text: 'Hi',
      html: '<p>Hi</p>',
    });

    expect(result).toEqual({ delivered: true, provider: 'brevo', messageId: '<brevo-123>' });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = globalThis.fetch.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('xkeysib_test_placeholder');
    const body = JSON.parse(init.body);
    expect(body.sender).toEqual({ name: 'CoBuy', email: 'verified@gmail.com' });
    expect(body.to).toEqual([{ email: 'user@example.com' }]);
  });

  test('sends via Resend HTTPS API when RESEND_API_KEY is configured', async () => {
    process.env.RESEND_API_KEY = 're_test_placeholder';
    process.env.EMAIL_FROM = 'CoBuy <noreply@cobuy.app>';
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 're_msg_123' }),
    });

    const { sendEmail } = await import('../services/email.service.js');
    const result = await sendEmail({
      to: 'user@example.com',
      subject: 'Hello',
      text: 'Hi',
      html: '<p>Hi</p>',
    });

    expect(result).toEqual({ delivered: true, provider: 'resend', messageId: 're_msg_123' });
    const [url, init] = globalThis.fetch.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers.authorization).toBe('Bearer re_test_placeholder');
  });

  test('skips cleanly when no provider is configured', async () => {
    const { sendEmail } = await import('../services/email.service.js');
    const result = await sendEmail({
      to: 'user@example.com',
      subject: 'Hello',
      text: 'Hi',
      html: '<p>Hi</p>',
    });
    expect(result).toEqual({ delivered: false, reason: 'EMAIL_NOT_CONFIGURED' });
  });
});
