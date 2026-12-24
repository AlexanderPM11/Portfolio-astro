import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// One JSON file per course. Tests point COURSE_CONTENT_DIR at fixtures; production uses src/content/courses.
const base = process.env.COURSE_CONTENT_DIR ?? './src/content/courses';

const https = z
  .string()
  .url()
  .refine((value) => value.startsWith('https://'), 'Debe ser una URL https');

const courses = defineCollection({
  loader: glob({ pattern: '*.json', base }),
  schema: z
    .object({
      title: z.string().min(3),
      summary: z.string().min(10),
      area: z.enum(['automatizacion', 'backend', 'frontend']),
      level: z.enum(['basico', 'intermedio', 'avanzado']),
      mode: z.enum(['en-vivo', 'autoguiado', 'mixto']),
      outcome: z.string().min(10),
      audience: z.string().optional(),
      requirements: z.array(z.string().min(1)),
      syllabus: z
        .array(z.object({ title: z.string().min(1), topics: z.array(z.string().min(1)).optional() }))
        .min(1),
      // Editorial state: only "published" reaches the site.
      status: z.enum(['draft', 'published']),
      // Commercial state: required once published, optional for drafts.
      availability: z.enum(['available', 'upcoming', 'closed']).optional(),
      cover: z.object({ src: z.string().min(1), alt: z.string().min(1) }).optional(),
      duration: z.string().optional(),
      price: z.object({ amount: z.number().positive(), currency: z.string().length(3) }).optional(),
      nextDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
      sampleVideo: https.optional(),
      courseUrl: https.optional(),
      blogTopics: z.array(z.string()).optional(),
    })
    .refine((course) => course.status === 'draft' || course.availability !== undefined, {
      message: 'Un curso publicado necesita "availability"',
      path: ['availability'],
    }),
});

export const collections = { courses };
