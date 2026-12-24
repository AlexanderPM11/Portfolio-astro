// Content that changes per profile. The design lives in the components; the facts come from the CVs.
export type RoleId = 'backend' | 'frontend' | 'automatizacion';

export const DEFAULT_ROLE: RoleId = 'backend';

export const roles = {
  backend: {
    label: 'Backend',
    short: 'Backend',
    badge: 'Backend · APIs · Datos',
    title: 'Construyo APIs y servicios',
    highlight: 'que sostienen el negocio.',
    intro:
      'Desarrollador de software con más de cuatro años creando APIs en C# y ASP.NET Core, diseñando bases de datos y desplegando en servidores Linux.',
    now: 'APIs + bases de datos',
    stats: [
      ['+4 años', 'Experiencia'],
      ['ASP.NET', 'Backend'],
      ['SQL', 'Datos'],
      ['Docker', 'Infraestructura'],
    ],
    skillsTab: 'Languages',
    cv: '/CV_Alexander_Polanco_Desarrollo_de_Software.pdf',
    focus: [
      ['APIs y servicios', 'APIs REST y servicios backend con C# y ASP.NET Core.'],
      ['Bases de datos', 'Diseño y administración en SQL Server, MySQL y PostgreSQL.'],
      ['Despliegue', 'Docker, Linux, Nginx y certificados SSL en VPS.'],
    ],
    flow: {
      title: 'De la petición a la',
      highlight: 'respuesta',
      description: 'Cómo pienso un servicio: entrada validada, datos consistentes y un despliegue repetible.',
      steps: [
        ['Recibir', 'Una petición a la API desde la web, el móvil u otro sistema.'],
        ['Validar', 'Comprobar los datos antes de que entren al sistema.'],
        ['Persistir', 'Guardar en una base de datos relacional bien diseñada.'],
        ['Desplegar', 'Publicar con Docker y Nginx sobre Linux.'],
      ],
    },
    about:
      'Trabajo sobre todo del lado del servidor: APIs, bases de datos, refactorización, pruebas y seguridad.',
  },
  frontend: {
    label: 'Frontend y móvil',
    short: 'Frontend',
    badge: 'React · Flutter · TypeScript',
    title: 'Hago interfaces web y móviles',
    highlight: 'fáciles de usar.',
    intro:
      'Desarrollador de software con más de cuatro años creando aplicaciones web con React y TypeScript y apps móviles con Flutter, conectadas a APIs REST.',
    now: 'Web + móvil',
    stats: [
      ['+4 años', 'Experiencia'],
      ['React', 'Web'],
      ['Flutter', 'Móvil'],
      ['Figma', 'Diseño'],
    ],
    skillsTab: 'Frameworks/Libraries',
    cv: '/CV_Alexander_Polanco_Desarrollo_de_Software_Frontend.pdf',
    focus: [
      ['Aplicaciones web', 'Interfaces responsivas con React, TypeScript y Tailwind CSS.'],
      ['Apps móviles', 'Aplicaciones multiplataforma con Flutter y Dart para Android e iOS.'],
      ['Integración', 'Conexión de web y móvil con APIs REST y servicios backend.'],
    ],
    flow: {
      title: 'Del diseño a la',
      highlight: 'pantalla',
      description: 'Cómo llevo una interfaz desde el diseño hasta que funciona con datos reales.',
      steps: [
        ['Diseñar', 'Revisar la experiencia y los componentes en Figma.'],
        ['Construir', 'Implementar pantallas en React o Flutter.'],
        ['Integrar', 'Conectar con las APIs y manejar errores y esperas.'],
        ['Cuidar', 'Probar, refactorizar y mejorar el rendimiento.'],
      ],
    },
    about:
      'En la interfaz me importan la usabilidad, que responda bien en cualquier pantalla y que el código se pueda mantener.',
  },
  automatizacion: {
    label: 'Automatización',
    short: 'Automatización',
    badge: 'Software · Automatización · Datos',
    title: 'Convierto procesos manuales en',
    highlight: 'sistemas útiles.',
    intro:
      'Desarrollador de software con más de cuatro años creando APIs, automatizaciones e integraciones para procesar información con más claridad, velocidad y control.',
    now: 'Digitalización + automatización',
    stats: [
      ['+4 años', 'Experiencia'],
      ['n8n + IA', 'Automatización'],
      ['SQL', 'Datos'],
      ['Docker', 'Infraestructura'],
    ],
    skillsTab: 'Agentic AI',
    cv: '/CV_Alexander_Polanco_Analista_de_Desarrollo_y_Automatizacion.pdf',
    focus: [
      ['Digitalización documental', 'Procesamiento de documentos, extracción de texto, validación de información y organización de expedientes digitales.'],
      ['Automatización de procesos', 'Flujos para recibir, transformar, validar, almacenar y distribuir información con menos trabajo manual.'],
      ['Sistemas conectados', 'APIs, bases de datos e integraciones que convierten datos dispersos en procesos claros y trazables.'],
    ],
    flow: {
      title: 'Del documento a la',
      highlight: 'información útil',
      description: 'Me interesa construir procesos que no solo extraigan datos, sino que también permitan revisarlos, entenderlos y protegerlos.',
      steps: [
        ['Recibir', 'Documento, formulario o información proveniente de un sistema.'],
        ['Extraer', 'OCR, APIs o IA para identificar el contenido relevante.'],
        ['Validar', 'Limpieza, normalización y revisión de datos con errores.'],
        ['Proteger', 'Almacenamiento organizado y manejo responsable de información sensible.'],
      ],
    },
    about:
      'Estoy especialmente interesado en la digitalización documental, el OCR, la validación de datos y el manejo responsable de información sensible.',
  },
} as const;

export const rolePath = (id: RoleId) => (id === DEFAULT_ROLE ? '/' : `/${id}`);

// Home of the profile the current path belongs to; any other path falls back to the default home.
export const homeFor = (pathname: string) => {
  const id = pathname.replaceAll('/', '') as RoleId;
  return id in roles ? rolePath(id) : '/';
};
