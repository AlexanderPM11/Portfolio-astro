// Starts a dev server whose courses come from a fixtures folder, with its own content cache.
// Usage: node tests/cursos/dev-fixtures.mjs <folder under tests/fixtures> <port>
import { spawn } from 'node:child_process';

const [folder = 'courses', port = '4331'] = process.argv.slice(2);

const child = spawn('npx', ['astro', 'dev', '--port', port], {
  stdio: 'inherit',
  shell: true,
  env: {
    ...process.env,
    COURSE_CONTENT_DIR: `./tests/fixtures/${folder}`,
    ASTRO_CACHE_DIR: `./node_modules/.astro-fixtures-${folder}`,
  },
});
child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGTERM', () => child.kill());
