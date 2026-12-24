import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMessage, mailtoFor, subjectFor, validateInquiry, cleanHeader } from './inquiry.ts';
import { canonicalFor, CONTACT_EMAIL } from '../data/site.ts';
import { parseArea } from '../data/consulting.ts';

test('subjects follow each kind of inquiry', () => {
  assert.equal(subjectFor({ kind: 'curso', title: 'Backend con C# y .NET' }), '[Curso] Backend con C# y .NET');
  assert.equal(
    subjectFor({ kind: 'proxima-edicion', title: 'Automatización con n8n e IA' }),
    '[Próxima edición] Automatización con n8n e IA',
  );
  assert.equal(subjectFor({ kind: 'area', area: 'backend' }), '[Consultoría] Integración de sistemas');
  assert.equal(subjectFor({ kind: 'area', area: 'mentoria' }), '[Mentoría] Revisión de código');
  assert.equal(subjectFor({ kind: 'contacto' }), '[Contacto] Consulta general');
});

test('a title with line breaks cannot inject headers', () => {
  const subject = subjectFor({ kind: 'curso', title: 'Hola\r\nBcc: x@y.com' });
  assert.ok(!/[\r\n]/.test(subject));
});

test('mailto uses the public address and an encoded subject only', () => {
  const link = mailtoFor({ kind: 'curso', title: 'Backend con C# y .NET' });
  assert.equal(link, `mailto:${CONTACT_EMAIL}?subject=%5BCurso%5D%20Backend%20con%20C%23%20y%20.NET`);
  assert.equal(link.split('?').length, 2);
});

test('mailto encodes accents', () => {
  const link = mailtoFor({ kind: 'proxima-edicion', title: 'Automatización' });
  assert.match(link, /Pr%C3%B3xima%20edici%C3%B3n/);
});

test('message carries reason, subject matter, origin and text', () => {
  const body = buildMessage(
    { kind: 'curso', title: 'Backend con C# y .NET' },
    'https://apolanco.com/cursos/backend',
    '  Hola  ',
  );
  assert.equal(
    body,
    'Motivo: Pregunta sobre un curso\nCurso: Backend con C# y .NET\nOrigen: https://apolanco.com/cursos/backend\n\nMensaje:\nHola',
  );
  assert.match(buildMessage({ kind: 'area', area: 'frontend' }, 'https://apolanco.com/consultoria', 'x'), /Especialidad: Frontend y móvil/);
});

test('validation requires name, email and message and limits lengths', () => {
  assert.deepEqual(Object.keys(validateInquiry({ name: '', email: '', message: '' })).sort(), ['email', 'message', 'name']);
  assert.deepEqual(validateInquiry({ name: 'Ana', email: 'ana@example.com', message: 'Hola' }), {});
  assert.ok(validateInquiry({ name: 'Ana', email: 'ana@example', message: 'Hola' }).email);
  assert.ok(validateInquiry({ name: 'Ana', email: 'ana@example.com\nBcc: a@b.co', message: 'Hola' }).email);
  assert.ok(validateInquiry({ name: 'Ana', email: 'ana@example.com', message: 'x'.repeat(2001) }).message);
  assert.ok(validateInquiry({ name: 'Ana', email: 'ana@example.com', message: 'Hola', subject: 'a\nb' }).subject);
  assert.ok(validateInquiry({ name: 'Ana', email: 'ana@example.com', message: 'Hola', subject: ' ' }).subject);
});

test('cleanHeader collapses control characters', () => {
  assert.equal(cleanHeader(' a\r\nb\tc '), 'a b c');
});

test('area parameter only preselects a valid area', () => {
  assert.equal(parseArea('mentoria'), 'mentoria');
  assert.equal(parseArea('admin'), null);
  assert.equal(parseArea(''), null);
  assert.equal(parseArea(null), null);
});

test('canonical URL drops query, hash and trailing slash', () => {
  assert.equal(canonicalFor('/cursos/backend/?utm=1#x'), 'https://apolanco.com/cursos/backend');
  assert.equal(canonicalFor('/'), 'https://apolanco.com');
});
