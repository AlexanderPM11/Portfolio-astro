import emailjs from 'emailjs-com';
import { hasBreak } from './inquiry.header';
import { postInquiry } from './inquiryApi';

const serviceId = import.meta.env.PUBLIC_EMAILJS_SERVICE_ID;
const templateId = import.meta.env.PUBLIC_EMAILJS_TEMPLATE_ID;
const publicKey = import.meta.env.PUBLIC_EMAILJS_PUBLIC_KEY;


type FormData = {
    name: string;
    email: string;
    service?: string;
    message: string;
};

type SendMessageResult = {
    success: boolean;
    message: string;
};

export const sendMessage = async (
    formData: FormData
): Promise<SendMessageResult> => {
    try {

        // Reply-To and the subject come from these fields: never let a line break through.
        if (hasBreak(formData.email) || hasBreak(formData.name) || hasBreak(formData.service ?? '')) {
            return { success: false, message: "Los datos del formulario no son válidos." };
        }

        // Own mail handler (ASP.NET Core), when configured. EmailJS stays as the fallback.
        const apiUrl = import.meta.env.PUBLIC_INQUIRY_API_URL;
        if (apiUrl) {
            const accepted = await postInquiry(apiUrl, {
                name: formData.name,
                email: formData.email,
                subject: formData.service ?? '',
                message: formData.message,
            });
            return accepted
                ? { success: true, message: "¡Mensaje enviado con éxito!" }
                : { success: false, message: "Hubo un error al enviar el mensaje." };
        }

        if (!serviceId || !templateId || !publicKey) {
            console.error("Faltan variables de entorno de EmailJS.");
            return { success: false, message: "Configuración del servidor incompleta." };
        }

        const response = await emailjs.send(
            serviceId,
            templateId,
            {
                name: formData.name,
                email: formData.email,
                message: formData.message,
                service: formData.service,
            },
            publicKey
        );

        if (response.status === 200) {
            return { success: true, message: "¡Mensaje enviado con éxito!" };
        } else {
            return { success: false, message: "Hubo un problema inesperado al enviar el mensaje." };
        }
    } catch (error) {
        console.error("EmailJS error:", error);
        return { success: false, message: "Hubo un error al enviar el mensaje." };
    }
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
    // if (data.ip === '38.159.192.25') {
    //     return true;
    // }

    const templateIdVisitor = import.meta.env.PUBLIC_EMAILJS_TEMPLATE_ID_VISITOR;

    if (!serviceId || !templateIdVisitor || !publicKey) {
        console.error("Faltan variables de entorno para Visitor Alert.");
        return false;
    }

    try {
        await emailjs.send(
            serviceId,
            templateIdVisitor,
            {
                subject: "Nueva Visita Detectada",
                message: `Se ha detectado una nueva visita en la página "${data.page}".`,
                visitante_ip: data.ip,
                visitante_pais: data.country,
                visitante_region: data.region,
                visitante_ciudad: data.city,
                user_agent: data.userAgent,
                timestamp: data.time
            },
            publicKey
        );
        return true;
    } catch (error) {
        console.error("Error enviando alerta de visita:", error);
        return false;
    }
};
