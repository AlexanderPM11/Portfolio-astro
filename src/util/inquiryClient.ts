import { sendMessage } from './sendMessage';
import {
  buildMessage,
  mailtoFor,
  reasonFor,
  subjectFor,
  subjectMatterFor,
  validateInquiry,
  type InquiryContext,
  type InquiryErrors,
} from './inquiry';
import { parseArea } from '../data/consulting';
import { track } from './analytics';

// Public ids only: the course slug, the area and the kind of inquiry.
const eventProps = (form: HTMLFormElement, ctx: InquiryContext | null) => ({
  course: form.dataset.course,
  kind: ctx?.kind,
  area: ctx?.kind === 'area' ? ctx.area : undefined,
});

// Browser behavior of the shared inquiry form. Every status goes through textContent.
const SUCCESS = 'Tu consulta se envió. Te responderé por correo';
const FAILURE = 'No pude enviar tu consulta. Lo que escribiste sigue aquí; puedes intentarlo de nuevo.';
const FIELDS = ['name', 'email', 'subject', 'message'] as const;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const contextOf = (form: HTMLFormElement): InquiryContext | null => {
  if (form.dataset.source === 'area') {
    const checked = document.querySelector<HTMLInputElement>('input[name="area"]:checked');
    const area = parseArea(checked?.value);
    return area ? { kind: 'area', area } : null;
  }
  return JSON.parse(form.dataset.context ?? '{"kind":"contacto"}') as InquiryContext;
};

// Parts live in the whole card (the title and the mail-app link sit outside the <form> element).
const part = (form: HTMLFormElement, role: string) =>
  (form.closest('[data-inquiry-card]') ?? form).querySelector<HTMLElement>(`[data-part="${role}"]`);

const field = (form: HTMLFormElement, name: string) =>
  form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;

const setError = (form: HTMLFormElement, name: string, text: string | undefined) => {
  const input = field(form, name);
  const slot = form.querySelector<HTMLElement>(`[data-error-for="${name}"]`);
  if (!input || !slot) return;
  slot.textContent = text ?? '';
  slot.hidden = !text;
  if (text) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
};

const showStatus = (form: HTMLFormElement, text: string, tone: 'ok' | 'error' | 'neutral') => {
  const status = part(form, 'status');
  if (!status) return;
  status.textContent = text;
  status.dataset.tone = tone;
};

// Keeps the visible title and the mail-app link in step with the chosen topic.
const syncContext = (form: HTMLFormElement) => {
  const ctx = contextOf(form);
  const label = part(form, 'context');
  if (label) {
    const matter = ctx ? subjectMatterFor(ctx) : null;
    label.textContent = ctx
      ? `${reasonFor(ctx)}${matter ? `: ${matter}` : ''}`
      : 'Elige un tema para tu consulta';
  }
  const mail = part(form, 'mailto') as HTMLAnchorElement | null;
  if (mail && ctx) mail.href = mailtoFor(ctx);
};

const pendingField = (form: HTMLFormElement): HTMLElement | null => {
  if (form.dataset.source === 'area' && !contextOf(form)) {
    return document.querySelector<HTMLElement>('input[name="area"]');
  }
  for (const name of FIELDS) {
    const input = field(form, name);
    if (input && !input.value.trim()) return input;
  }
  return field(form, 'name');
};

export const focusFirstPending = (form: HTMLFormElement) => {
  form.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
  pendingField(form)?.focus({ preventScroll: true });
};

const submit = async (form: HTMLFormElement, event: Event) => {
  event.preventDefault();
  const button = part(form, 'submit') as HTMLButtonElement;
  if (form.dataset.sending === 'true') return;

  const ctx = contextOf(form);
  const editable = field(form, 'subject');
  const values = {
    name: field(form, 'name')!.value,
    email: field(form, 'email')!.value,
    message: field(form, 'message')!.value,
    subject: editable ? editable.value : undefined,
  };

  FIELDS.forEach((name) => setError(form, name, undefined));
  const errors: InquiryErrors = validateInquiry(values);
  const areaMissing = form.dataset.source === 'area' && !ctx;
  const areaError = part(form, 'area-error');
  if (areaError) {
    areaError.textContent = areaMissing ? 'Elige un tema para poder continuar.' : '';
    areaError.hidden = !areaMissing;
  }
  const firstInvalid = FIELDS.find((name) => errors[name]);
  if (firstInvalid || areaMissing || !ctx) {
    FIELDS.forEach((name) => setError(form, name, errors[name]));
    showStatus(form, 'Revisa los campos marcados.', 'error');
    (areaMissing ? pendingField(form) : field(form, firstInvalid!))?.focus();
    return;
  }

  // Honeypot: people never see this field. Pretend it worked and send nothing.
  if (field(form, 'website')?.value) {
    showStatus(form, SUCCESS, 'ok');
    return;
  }

  form.dataset.sending = 'true';
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  const label = button.querySelector('[data-label]');
  const original = label?.textContent ?? '';
  if (label) label.textContent = 'Enviando…';
  showStatus(form, 'Enviando tu consulta…', 'neutral');
  part(form, 'fallback')?.setAttribute('hidden', '');

  try {
    const origin = form.dataset.origin ?? '';
    const result = await sendMessage({
      name: values.name.trim(),
      email: values.email.trim(),
      service: (values.subject?.trim() || subjectFor(ctx)),
      message: buildMessage(ctx, origin, values.message),
    });
    if (result.success) {
      showStatus(form, SUCCESS, 'ok');
      track('inquiry_sent', eventProps(form, ctx));
      field(form, 'name')!.value = '';
      field(form, 'email')!.value = '';
      field(form, 'message')!.value = '';
      if (editable) editable.value = subjectFor({ kind: 'contacto' });
    } else {
      showStatus(form, FAILURE, 'error');
      part(form, 'fallback')?.removeAttribute('hidden');
    }
  } catch {
    showStatus(form, FAILURE, 'error');
    part(form, 'fallback')?.removeAttribute('hidden');
  } finally {
    form.dataset.sending = 'false';
    button.disabled = false;
    button.removeAttribute('aria-busy');
    if (label) label.textContent = original;
  }
};

export const initInquiryForms = () => {
  document.querySelectorAll<HTMLFormElement>('form[data-inquiry-form]').forEach((form) => {
    if (form.dataset.ready === 'true') return;
    form.dataset.ready = 'true';
    form.addEventListener('submit', (event) => submit(form, event));
    part(form, 'mailto')?.addEventListener('click', () =>
      track('mailto_clicked', eventProps(form, contextOf(form))),
    );
    syncContext(form);
    if (form.dataset.source === 'area') {
      document
        .querySelectorAll('input[name="area"]')
        .forEach((radio) => radio.addEventListener('change', () => syncContext(form)));
    }
  });
};

// Any control marked data-open-inquiry jumps to the form on this page; without a form the link works as usual.
export const initOpenInquiry = () => {
  document.addEventListener('click', (event) => {
    const trigger = (event.target as Element | null)?.closest<HTMLElement>('[data-open-inquiry]');
    if (!trigger) return;
    const form = document.querySelector<HTMLFormElement>('form[data-inquiry-form]');
    if (!form) return;
    event.preventDefault();
    const area = parseArea(trigger.dataset.area);
    if (area) {
      const radio = document.querySelector<HTMLInputElement>(`input[name="area"][value="${area}"]`);
      if (radio) {
        radio.checked = true;
        radio.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    track('inquiry_opened', eventProps(form, contextOf(form)));
    focusFirstPending(form);
  });
};
