import nodemailer from 'nodemailer';
import { cleanHeader, hasBreak } from './inquiry.header.ts';
import { LIMITS, validateInquiry } from './inquiry.ts';

// Server-side only. Credentials come from runtime environment variables, never from PUBLIC_* ones.
export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromAddress: string;
  fromName: string;
  adminEmails: string[];
};

type Env = Record<string, string | undefined>;

export const readSmtpConfig = (env: Env): SmtpConfig | null => {
  const host = env.SMTP_HOST?.trim();
  const user = env.SMTP_USERNAME?.trim();
  const password = env.SMTP_PASSWORD;
  const fromAddress = (env.SMTP_FROM_ADDRESS || user)?.trim();
  const adminEmails = (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim())
    .filter(Boolean);
  if (!host || !user || !password || !fromAddress || adminEmails.length === 0) return null;
  const port = Number(env.SMTP_PORT) || 587;
  return {
    host,
    port,
    // Port 587 upgrades with STARTTLS; implicit TLS (465) only when explicitly asked.
    secure: env.SMTP_USE_SSL === 'true',
    user,
    password,
    fromAddress,
    fromName: cleanHeader(env.SMTP_FROM_NAME || 'Alexander Polanco'),
    adminEmails,
  };
};

export type Mail = {
  from: { name: string; address: string };
  to: string[];
  replyTo?: string;
  subject: string;
  text: string;
};

// The server limit leaves room for the context lines the form adds to the message.
const SERVER_MESSAGE_LIMIT = LIMITS.message + 1000;

export type Inquiry = { name: string; email: string; subject: string; message: string };

// Revalidates everything the browser already checked: the endpoint is public.
export const parseInquiry = (body: unknown): Inquiry | null => {
  if (!body || typeof body !== 'object') return null;
  const raw = body as Record<string, unknown>;
  const text = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : null);
  const name = text('name');
  const email = text('email');
  const subject = text('subject');
  const message = text('message');
  if (name === null || email === null || subject === null || message === null) return null;
  const errors = validateInquiry({ name, email, subject, message: message.slice(0, LIMITS.message) });
  if (Object.keys(errors).length > 0 || message.length > SERVER_MESSAGE_LIMIT) return null;
  return { name: name.trim(), email: email.trim(), subject: subject.trim(), message: message.trim() };
};

export const buildInquiryMail = (config: SmtpConfig, inquiry: Inquiry): Mail => ({
  from: { name: config.fromName, address: config.fromAddress },
  to: config.adminEmails,
  // Replying goes straight to the visitor. The header value is already free of line breaks.
  replyTo: inquiry.email,
  subject: cleanHeader(inquiry.subject),
  text: [`Nombre: ${inquiry.name}`, `Correo de respuesta: ${inquiry.email}`, '', inquiry.message].join('\n'),
});

// Password recovery mail: goes to the account owner only, with a single-use link.
export const buildResetMail = (config: SmtpConfig, to: string, link: string, minutes: number): Mail => ({
  from: { name: config.fromName, address: config.fromAddress },
  to: [to],
  subject: 'Recupera tu contrasena del portal de cursos',
  text: [
    'Recibimos una solicitud para cambiar la contrasena de tu cuenta.',
    '',
    link,
    '',
    `El enlace funciona una sola vez y vence en ${minutes} minutos.`,
    'Si no lo pediste, ignora este mensaje: tu contrasena sigue igual.',
  ].join('\n'),
});

export type Visit = {
  ip: string;
  city: string;
  region: string;
  country: string;
  time: string;
  userAgent: string;
  language: string;
  page: string;
};

const VISIT_KEYS: (keyof Visit)[] = ['ip', 'city', 'region', 'country', 'time', 'userAgent', 'language', 'page'];

export const parseVisit = (body: unknown): Visit | null => {
  if (!body || typeof body !== 'object') return null;
  const raw = body as Record<string, unknown>;
  const visit = {} as Visit;
  for (const key of VISIT_KEYS) {
    const value = raw[key];
    if (typeof value !== 'string' || value.length > 300 || hasBreak(value)) return null;
    visit[key] = value;
  }
  return visit;
};

export const buildVisitMail = (config: SmtpConfig, visit: Visit): Mail => ({
  from: { name: config.fromName, address: config.fromAddress },
  to: config.adminEmails,
  subject: 'Nueva Visita Detectada',
  text: [
    `Se ha detectado una nueva visita en la página "${visit.page}".`,
    '',
    `IP: ${visit.ip}`,
    `País: ${visit.country}`,
    `Región: ${visit.region}`,
    `Ciudad: ${visit.city}`,
    `Navegador: ${visit.userAgent}`,
    `Idioma: ${visit.language}`,
    `Hora: ${visit.time}`,
  ].join('\n'),
});

export type Transport = { sendMail: (mail: Mail) => Promise<unknown> };

export const createSmtpTransport = (config: SmtpConfig): Transport =>
  nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: !config.secure,
    auth: { user: config.user, pass: config.password },
    connectionTimeout: 10_000,
    socketTimeout: 15_000,
  });
