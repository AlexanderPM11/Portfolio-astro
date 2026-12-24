import { CONTACT_EMAIL } from '../data/site.ts';
import { cleanHeader, hasBreak } from './inquiry.header.ts';
import { getArea, type AreaId } from '../data/consulting.ts';

// What the visitor is writing about. Resolved from public data only (published course, area id).
export type InquiryContext =
  | { kind: 'curso'; title: string }
  | { kind: 'proxima-edicion'; title: string }
  | { kind: 'curso-cerrado'; title: string }
  | { kind: 'tema' }
  | { kind: 'area'; area: AreaId }
  | { kind: 'contacto' };

export { cleanHeader };

export const LIMITS = { name: 100, email: 254, subject: 150, message: 2000 } as const;

const MAX_TITLE = 100;


const short = (value: string) => cleanHeader(value).slice(0, MAX_TITLE);

export const subjectFor = (ctx: InquiryContext): string => {
  switch (ctx.kind) {
    case 'curso':
    case 'curso-cerrado':
      return `[Curso] ${short(ctx.title)}`;
    case 'proxima-edicion':
      return `[Próxima edición] ${short(ctx.title)}`;
    case 'tema':
      return '[Curso] Sugerencia de tema';
    case 'area': {
      const area = getArea(ctx.area);
      return `[${area.tag}] ${area.topic}`;
    }
    case 'contacto':
      return '[Contacto] Consulta general';
  }
};

// Human reason for the message body.
export const reasonFor = (ctx: InquiryContext): string => {
  switch (ctx.kind) {
    case 'curso':
      return 'Pregunta sobre un curso';
    case 'proxima-edicion':
      return 'Consulta sobre la próxima edición';
    case 'curso-cerrado':
      return 'Pregunta sobre alternativas a un curso cerrado';
    case 'tema':
      return 'Sugerencia de tema para un curso';
    case 'area':
      return getArea(ctx.area).tag === 'Mentoría' ? 'Mentoría técnica' : 'Consultoría';
    case 'contacto':
      return 'Contacto general';
  }
};

// Course title or specialty, when the context has one.
export const subjectMatterFor = (ctx: InquiryContext): string | null => {
  switch (ctx.kind) {
    case 'curso':
    case 'proxima-edicion':
    case 'curso-cerrado':
      return short(ctx.title);
    case 'area':
      return getArea(ctx.area).label;
    default:
      return null;
  }
};

// The mail shows name, reply address and this message, so the context travels inside the message.
export const buildMessage = (ctx: InquiryContext, origin: string, text: string): string => {
  const lines = [`Motivo: ${reasonFor(ctx)}`];
  const matter = subjectMatterFor(ctx);
  if (matter) lines.push(`${ctx.kind === 'area' ? 'Especialidad' : 'Curso'}: ${matter}`);
  lines.push(`Origen: ${origin}`, '', 'Mensaje:', text.trim());
  return lines.join('\n');
};

// Opens the visitor's mail app with only the public subject. Nothing personal goes in the link.
export const mailtoFor = (ctx: InquiryContext): string =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subjectFor(ctx))}`;

export type InquiryInput = { name: string; email: string; message: string; subject?: string };
export type InquiryErrors = Partial<Record<'name' | 'email' | 'message' | 'subject', string>>;

const EMAIL = /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]{2,}$/;

export const validateInquiry = (input: InquiryInput): InquiryErrors => {
  const errors: InquiryErrors = {};
  const name = input.name.trim();
  const email = input.email.trim();
  const message = input.message.trim();

  if (!name) errors.name = 'Escribe tu nombre.';
  else if (name.length > LIMITS.name) errors.name = `Usa máximo ${LIMITS.name} caracteres.`;
  else if (hasBreak(name)) errors.name = 'El nombre no puede tener saltos de línea.';

  if (!email) errors.email = 'Escribe tu correo para que pueda responderte.';
  else if (email.length > LIMITS.email || hasBreak(email) || !EMAIL.test(email))
    errors.email = 'Escribe un correo válido, por ejemplo nombre@dominio.com.';

  if (!message) errors.message = 'Cuéntame qué necesitas.';
  else if (message.length > LIMITS.message)
    errors.message = `Usa máximo ${LIMITS.message} caracteres.`;

  if (input.subject !== undefined) {
    const subject = input.subject.trim();
    if (!subject) errors.subject = 'Escribe un asunto.';
    else if (hasBreak(subject)) errors.subject = 'El asunto no puede tener saltos de línea.';
    else if (subject.length > LIMITS.subject)
      errors.subject = `Usa máximo ${LIMITS.subject} caracteres.`;
  }

  return errors;
};
