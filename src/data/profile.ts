// Single source for the profile pages. Every claim here comes from the owner's CVs.
export type ProfileId = 'automatizacion' | 'backend' | 'frontend';

export interface Profile {
  label: string;
  path: string;
  headline: string;
  intro: string;
  cases: { title: string; note?: string; text: string; steps: string[] }[];
  stack: { group: string; items: string }[];
  work: string[];
  projectMatch: RegExp;
  cv?: string;
}

export const person = {
  name: 'Alexander Polanco',
  role: 'Desarrollador de software',
  location: 'Santo Domingo, República Dominicana',
  email: 'alexanderrpolanco11@gmail.com',
  github: 'https://github.com/AlexanderPM11',
};

export const job = {
  company: 'TRI TEC',
  period: 'Febrero 2022 – actualidad',
  mode: 'Remoto',
};

export const education = [
  { title: 'Tecnólogo en Desarrollo de Software', place: 'ITLA, 2023. Mayor índice académico.' },
  { title: 'Ingeniería de Software', place: 'UNICARIBE. En curso.' },
];

export const profiles: Record<ProfileId, Profile> = {
  automatizacion: {
    label: 'Automatización',
    path: '/automatizacion',
    headline: 'Conecto sistemas para que la información no se copie a mano.',
    intro:
      'Armo flujos con n8n que reciben datos, los validan, los guardan y los envían donde hacen falta. Cuando el dato viene en texto libre o en un documento, sumo modelos de IA.',
    cases: [
      {
        title: 'Digitalización de expedientes con OCR',
        note: 'Prototipo demostrativo',
        text: 'Lee documentos escaneados, limpia el texto, identifica nombres, números de identificación y fechas, y deja en revisión manual lo que tiene baja confianza.',
        steps: ['Escaneo', 'OCR', 'Normalizar', 'Extraer campos', 'Revisar', 'Guardar'],
      },
      {
        title: 'El asistente de este portafolio',
        text: 'El chat envía cada mensaje a través de mi servidor a un flujo en n8n. El webhook no se expone al navegador y hay límite de mensajes por minuto.',
        steps: ['Chat', 'API del sitio', 'n8n', 'Respuesta'],
      },
    ],
    stack: [
      { group: 'Flujos', items: 'n8n, APIs REST, webhooks' },
      { group: 'IA', items: 'OpenRouter, OpenAI, Claude, Gemini, pgvector' },
      { group: 'Datos', items: 'PostgreSQL, SQL Server, MySQL' },
      { group: 'Despliegue', items: 'Docker, Linux, Nginx, VPS' },
    ],
    work: [
      'Automatización de tareas y flujos de información con n8n e inteligencia artificial.',
      'Procesamiento y validación de datos de formularios, documentos y sistemas externos.',
      'Integración de aplicaciones con bases de datos y servicios externos.',
    ],
    projectMatch: /n8n|automat|\bia\b|ocr|openai|intelig/i,
    cv: '/CV_Alexander_Polanco_Analista_de_Desarrollo_y_Automatizacion.pdf',
  },
  backend: {
    label: 'Backend',
    path: '/backend',
    headline: 'Construyo APIs en C# y las llevo hasta el servidor.',
    intro:
      'Trabajo con ASP.NET Core y bases de datos relacionales, desde el diseño de las tablas hasta el despliegue con Docker en un VPS Linux.',
    cases: [
      {
        title: 'Del código al servidor',
        text: 'Contenedores con Docker, Nginx al frente y certificados SSL de Let’s Encrypt en servidores que configuro yo mismo.',
        steps: ['API', 'Imagen Docker', 'VPS Linux', 'Nginx + SSL'],
      },
    ],
    stack: [
      { group: 'Lenguaje', items: 'C#, ASP.NET Core' },
      { group: 'Datos', items: 'SQL Server, MySQL, PostgreSQL' },
      { group: 'Infraestructura', items: 'Docker, Linux, Nginx, Cloudflare' },
      { group: 'Equipo', items: 'Git, Scrum, Jira, Trello' },
    ],
    work: [
      'Desarrollo de APIs REST y servicios backend con C# y ASP.NET Core.',
      'Diseño y administración de bases de datos relacionales.',
      'Refactorización, pruebas y mejoras de rendimiento y seguridad.',
    ],
    projectMatch: /c#|\.net|api|sql|backend/i,
  },
  frontend: {
    label: 'Frontend y móvil',
    path: '/frontend',
    headline: 'Hago interfaces web y apps móviles conectadas a APIs reales.',
    intro:
      'React y TypeScript en la web, Flutter en móvil. También escribo el backend en C#, así que sé qué hay al otro lado de cada petición.',
    cases: [
      {
        title: 'Este sitio',
        text: 'Astro y Tailwind, páginas estáticas y contenido de proyectos traído desde WordPress.',
        steps: ['WordPress', 'Astro', 'HTML estático'],
      },
    ],
    stack: [
      { group: 'Web', items: 'React, TypeScript, Tailwind CSS, Bootstrap, Astro' },
      { group: 'Móvil', items: 'Flutter, Dart, Android e iOS' },
      { group: 'Diseño', items: 'Figma, diseño responsivo' },
      { group: 'Equipo', items: 'Git, Scrum, Jira, Trello' },
    ],
    work: [
      'Aplicaciones web con React, JavaScript y TypeScript.',
      'Aplicaciones móviles multiplataforma con Flutter y Dart.',
      'Integración de interfaces con APIs REST y servicios backend.',
    ],
    projectMatch: /react|flutter|dart|tailwind|frontend|mobile|móvil|wordpress/i,
  },
};
