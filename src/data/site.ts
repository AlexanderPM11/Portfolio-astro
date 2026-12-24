// Public facts shared by pages, forms and links. One place to change them.
export const SITE_URL = 'https://apolanco.com';
export const CONTACT_EMAIL = 'alexanderrpolanco11@gmail.com';

// Absolute canonical URL for a pathname, without query string, hash or trailing slash.
export const canonicalFor = (pathname: string): string => {
  const clean = pathname.split(/[?#]/)[0].replace(/\/+$/, '');
  return `${SITE_URL}${clean.startsWith('/') || clean === '' ? clean : `/${clean}`}`;
};
