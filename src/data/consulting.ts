// Consulting areas. Stable ids are part of the public URL (?area=) and of the email subject.
export const AREA_IDS = ['automatizacion', 'backend', 'frontend', 'mentoria', 'otra'] as const;
export type AreaId = (typeof AREA_IDS)[number];

export type ConsultingArea = {
  id: AreaId;
  label: string;
  example: string;
  problem: string;
  review: string;
  next: string;
  // Subject parts: "[tag] topic"
  tag: 'Consultoría' | 'Mentoría';
  topic: string;
};

export const consultingAreas: readonly ConsultingArea[] = [
  {
    id: 'automatizacion',
    label: 'Automatización e IA',
    example: 'Quiero dejar de pasar datos de correos y documentos a Excel a mano.',
    problem:
      'Alguien copia información de correos, PDF o formularios a una hoja de cálculo, y los errores y la repetición cuestan tiempo.',
    review:
      'Qué documentos o mensajes llegan, qué datos hay que sacar de ellos, qué reglas de validación existen y dónde termina la información.',
    next:
      'Un flujo (por ejemplo con n8n, una API o extracción con IA) que reciba, valide y guarde los datos, con revisión humana donde haga falta.',
    tag: 'Consultoría',
    topic: 'Automatización e IA',
  },
  {
    id: 'backend',
    label: 'Backend e integraciones',
    example: 'Necesito que dos sistemas compartan pedidos y estados sin duplicarlos.',
    problem:
      'Dos sistemas guardan la misma información, se desincronizan y nadie sabe cuál dato es el correcto.',
    review:
      'Las APIs o bases de datos de cada sistema, cómo se identifica un pedido, qué pasa cuando una llamada falla y cómo se evita repetir un envío.',
    next:
      'Un servicio o integración con ASP.NET Core o una cola de mensajes, con reintentos y un registro para poder rastrear cada cambio.',
    tag: 'Consultoría',
    topic: 'Integración de sistemas',
  },
  {
    id: 'frontend',
    label: 'Frontend y móvil',
    example: 'Quiero revisar una interfaz en React o una aplicación Flutter que consume una API.',
    problem:
      'La interfaz se siente lenta o confusa, o maneja mal los errores y las esperas de la API.',
    review:
      'Las pantallas clave, cómo se piden y se muestran los datos, el manejo de errores y esperas, y la estructura del código.',
    next:
      'Una lista priorizada de mejoras y, si lo necesitas, apoyo para implementarlas en React, TypeScript o Flutter.',
    tag: 'Consultoría',
    topic: 'Frontend y móvil',
  },
  {
    id: 'mentoria',
    label: 'Mentoría técnica',
    example: 'Estoy aprendiendo C# y quiero revisar mi código con alguien.',
    problem:
      'Estás aprendiendo y quieres una segunda opinión sobre tu código, tus decisiones o por dónde seguir.',
    review:
      'Tu código o proyecto, lo que ya sabes, lo que te bloquea y el tipo de ayuda que buscas.',
    next:
      'Acordar cómo trabajar juntos: revisión de código, preguntas puntuales o un plan de estudio.',
    tag: 'Mentoría',
    topic: 'Revisión de código',
  },
  {
    id: 'otra',
    label: 'Otra consulta',
    example: 'Todavía no sé qué tecnología necesito.',
    problem:
      'Tienes una necesidad, pero aún no sabes si es un problema de software, de datos o de proceso.',
    review: 'Qué quieres lograr, qué usas hoy y qué te frena.',
    next:
      'Aclarar el alcance contigo y, si tiene sentido, orientarte hacia el área que corresponda.',
    tag: 'Consultoría',
    topic: 'Otra consulta',
  },
];

export const isAreaId = (value: unknown): value is AreaId =>
  typeof value === 'string' && (AREA_IDS as readonly string[]).includes(value);

// Only a valid area may preselect; anything else is ignored.
export const parseArea = (value: string | null | undefined): AreaId | null =>
  isAreaId(value) ? value : null;

export const getArea = (id: AreaId): ConsultingArea =>
  consultingAreas.find((area) => area.id === id)!;
