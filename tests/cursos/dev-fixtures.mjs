// Starts a dev server whose courses come from tests/fixtures/courses, with its own content cache.
import { spawn } from 'node:child_process';

const child = spawn('npx', ['astro', 'dev', '--port', '4331'], {
  stdio: 'inherit',
  shell: true,
  env: {
    ...process.env,
    COURSE_CONTENT_DIR: './tests/fixtures/courses',
    ASTRO_CACHE_DIR: './node_modules/.astro-fixtures',
  },
});
child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGTERM', () => child.kill());
