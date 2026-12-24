import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildInquiryMail, buildVisitMail, parseInquiry, parseVisit, readSmtpConfig } from './mailer.ts';
import { clientKey, isSameOrigin } from './apiGuard.ts';

const env = {
  ADMIN_EMAILS: 'owner@example.com, second@example.com',
  SMTP_HOST: 'smtp.example.com',
  SMTP_PORT: '587',
  SMTP_USERNAME: 'owner@example.com',
  SMTP_PASSWORD: 'secret',
  SMTP_FROM_ADDRESS: 'owner@example.com',
  SMTP_FROM_NAME: 'Alexander Polanco',
  SMTP_USE_SSL: 'false',
};

test('reads the SMTP configuration, with STARTTLS on 587', () => {
  const config = readSmtpConfig(env)!;
  assert.equal(config.host, 'smtp.example.com');
  assert.equal(config.port, 587);
  assert.equal(config.secure, false);
  assert.deepEqual(config.adminEmails, ['owner@example.com', 'second@example.com']);
  assert.equal(readSmtpConfig({ ...env, SMTP_USE_SSL: 'true', SMTP_PORT: '465' })!.secure, true);
});

test('an incomplete configuration is reported as missing, never half-used', () => {
  assert.equal(readSmtpConfig({ ...env, SMTP_PASSWORD: undefined }), null);
  assert.equal(readSmtpConfig({ ...env, ADMIN_EMAILS: ' ' }), null);
  assert.equal(readSmtpConfig({}), null);
});

test('an inquiry becomes a mail to the owner, replying to the visitor', () => {
  const config = readSmtpConfig(env)!;
  const inquiry = parseInquiry({
    name: 'Ana Pérez',
    email: 'ana@example.com',
    subject: '[Curso] Backend con C# y .NET desde cero',
    message: 'Motivo: Pregunta sobre un curso\nOrigen: https://apolanco.com/cursos/x\n\nMensaje:\nHola',
  })!;
  const mail = buildInquiryMail(config, inquiry);
  assert.deepEqual(mail.to, ['owner@example.com', 'second@example.com']);
  assert.equal(mail.replyTo, 'ana@example.com');
  assert.equal(mail.subject, '[Curso] Backend con C# y .NET desde cero');
  assert.deepEqual(mail.from, { name: 'Alexander Polanco', address: 'owner@example.com' });
  assert.match(mail.text, /Nombre: Ana Pérez\nCorreo de respuesta: ana@example.com\n\nMotivo/);
});

test('the endpoint rejects invalid inquiries and header injection', () => {
  const ok = { name: 'Ana', email: 'ana@example.com', subject: '[Contacto] Consulta general', message: 'Hola' };
  assert.ok(parseInquiry(ok));
  assert.equal(parseInquiry(null), null);
  assert.equal(parseInquiry({ ...ok, email: 'ana@example.com\nBcc: x@y.co' }), null);
  assert.equal(parseInquiry({ ...ok, subject: 'a\r\nBcc: x@y.co' }), null);
  assert.equal(parseInquiry({ ...ok, name: '' }), null);
  assert.equal(parseInquiry({ ...ok, message: 'x'.repeat(5000) }), null);
  assert.equal(parseInquiry({ ...ok, message: 42 }), null);
});

test('visit notices need every field as a short single-line string', () => {
  const visit = { ip: '1.2.3.4', city: 'Santo Domingo', region: 'DN', country: 'RD', time: '1/1/2027', userAgent: 'UA', language: 'es', page: '/' };
  const parsed = parseVisit(visit)!;
  assert.ok(parsed);
  const mail = buildVisitMail(readSmtpConfig(env)!, parsed);
  assert.equal(mail.subject, 'Nueva Visita Detectada');
  assert.match(mail.text, /IP: 1\.2\.3\.4/);
  assert.equal(parseVisit({ ...visit, ip: undefined }), null);
  assert.equal(parseVisit({ ...visit, page: 'a\nb' }), null);
  assert.equal(parseVisit({ ...visit, userAgent: 'x'.repeat(400) }), null);
});

test('cross-site posts are refused and the visitor key prefers the proxy header', () => {
  const req = (headers: Record<string, string>) => new Request('https://apolanco.com/api/inquiries', { method: 'POST', headers });
  assert.equal(isSameOrigin(req({ origin: 'https://apolanco.com', host: 'apolanco.com' })), true);
  assert.equal(isSameOrigin(req({ origin: 'https://evil.example', host: 'apolanco.com' })), false);
  assert.equal(isSameOrigin(req({})), true);
  assert.equal(clientKey(req({ 'x-forwarded-for': '9.9.9.9, 10.0.0.1' })), '9.9.9.9');
  assert.equal(clientKey(req({ 'cf-connecting-ip': '8.8.8.8', 'x-forwarded-for': '9.9.9.9' })), '8.8.8.8');
});
