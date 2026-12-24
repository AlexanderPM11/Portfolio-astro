import { sendVisitorAlert } from "./sendMessage";
import { isBot, lookupLocation, toVisitorData } from "./visitorLookup";

export async function handleVisitorNotification() {
  const STORAGE_KEY = "visitor_notified_timestamp";
  const EXPIRATION_TIME_US = 5 * 60 * 1000; // 5 minutos en milisegundos

  // Verificar si ya notificamos recientemente
  const lastNotified = localStorage.getItem(STORAGE_KEY);

  if (lastNotified) {
    const lastNotifiedTime = parseInt(lastNotified, 10);
    const now = Date.now();

    // Si no han pasado 5 minutos, no hacer nada
    if (now - lastNotifiedTime < EXPIRATION_TIME_US) {
      return;
    }
  }

  // Los robots no cuentan como visitantes
  if (isBot(navigator.userAgent)) return;

  try {
    // Si la ubicación falla (bloqueador, límite del servicio), se avisa igualmente.
    const location = await lookupLocation();

    const visitorData = toVisitorData(
      {
        time: new Date().toLocaleString(),
        userAgent: navigator.userAgent,
        language: navigator.language,
        page: window.location.pathname,
      },
      location,
    );

    const success = await sendVisitorAlert(visitorData);

    if (success) {
      // Guardar timestamp actual en localStorage
      localStorage.setItem(STORAGE_KEY, Date.now().toString());
    } else {
      console.error("No se pudo enviar el correo de visita. Revisa la configuración SMTP del servidor.");
    }
  } catch (error) {
    console.error("Error en el aviso de visita:", error);
  }
}
