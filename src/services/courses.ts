import { getCollection } from 'astro:content';
import { publishedCourses, type Course } from '../util/courses.ts';

// Single entry point: drafts never leave this function, so no page can leak them.
export const getPublishedCourses = async (): Promise<Course[]> => {
  const entries = await getCollection('courses');
  return publishedCourses(entries.map((entry) => ({ slug: entry.id, data: entry.data })));
};
