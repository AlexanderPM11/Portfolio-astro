// Gives the admin role to an existing account. The only way to create an admin: there is no web form for it.
// Usage: node scripts/make-admin.mjs correo@ejemplo.com        (DATA_DIR defaults to ./data)
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

const email = (process.argv[2] ?? '').trim().toLowerCase();
if (!email) {
  console.error('Uso: node scripts/make-admin.mjs correo@ejemplo.com');
  process.exit(1);
}

const file = path.join(path.resolve(process.env.DATA_DIR || './data'), 'portfolio.db');
const db = new DatabaseSync(file);
const result = db.prepare("UPDATE users SET role = 'admin' WHERE email = ?").run(email);
if (result.changes === 0) {
  console.error(`No existe una cuenta con ${email}. Regístrate primero en /acceso.`);
  process.exit(1);
}
console.log(`Listo: ${email} ahora es administrador.`);
