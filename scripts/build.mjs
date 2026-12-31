import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const viteEntry = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const viteBin = path.join(rootDir, 'node_modules', '.bin', 'vite');
const useNodeEntry = fs.existsSync(viteEntry);

const portals = ['candidate', 'employer', 'super-admin'];
const buildEnv = { ...process.env, NODE_ENV: 'production' };

for (const portal of portals) {
  const portalDir = path.join(rootDir, portal);
  if (useNodeEntry) {
    execFileSync(process.execPath, [viteEntry, 'build'], {
      cwd: portalDir,
      env: buildEnv,
      stdio: 'inherit',
    });
  } else {
    execFileSync(viteBin, ['build'], {
      cwd: portalDir,
      env: buildEnv,
      stdio: 'inherit',
    });
  }
}
