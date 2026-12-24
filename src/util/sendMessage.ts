import { hasBreak } from './inquiry.header';
import { postInquiry } from './inquiryApi';

// The browser never talks to a mail provider: it posts to this site's own endpoints,
// and the server sends the email over SMTP (see src/pages/api).
export const INQUIRY_ENDPOINT = '/api/inquiries';
export const VISIT_ENDPOINT = '/api/visit';

type FormData = {
    name: string;
    email: string;
    service?: string; // subject of the inquiry
    message: string;
};

type SendMessageResult = {
    success: boolean;
    message: string;
};

export const sendMessage = async (
    formData: FormData
): Promise<SendMessageResult> => {
    // The subject and the reply address end up in mail headers: never let a line break through.
    if (hasBreak(formData.email) || hasBreak(formData.name) || hasBreak(formData.service ?? '')) {
        return { success: false, message: "Los datos del formulario no son válidos." };
    }

    const accepted = await postInquiry(INQUIRY_ENDPOINT, {
        name: formData.name,
        email: formData.email,
        subject: formData.service ?? '',
        message: formData.message,
    });

    return accepted
        ? { success: true, message: "¡Mensaje enviado con éxito!" }
        : { success: false, message: "Hubo un error al enviar el mensaje." };
};

export type VisitorData = {
    ip: string;
    city: string;
    region: string;
    country: string;
    time: string;
    userAgent: string;
    language: string;
    page: string;
};

export const sendVisitorAlert = async (data: VisitorData): Promise<boolean> => {
    try {
        const response = await fetch(VISIT_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        return response.ok;
    } catch {
        return false;
    }
};
