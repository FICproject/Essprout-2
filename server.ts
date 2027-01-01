import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApp } from './backend/src/app.js';
import { connectDatabase } from './backend/src/database/connection/index.js';
import { seedBaselineRbacAndMasterData } from './backend/src/services/seed.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);
  const apiApp = createApp();

  // Delegate API and health routes to the ESSPROUT Express backend
  // so Helmet/CORS/rate-limiting stay scoped to API traffic only.
  app.use((req, res, next) => {
    if (req.path === '/health' || req.path.startsWith('/api/')) {
      return apiApp(req, res, next);
    }
    return next();
  });

  // Normalize exact bare subpath hits so relative assets and Vite base paths resolve cleanly.
  app.use((req, res, next) => {
    if (req.path === '/employer-portal') {
      return res.redirect(302, '/employer-portal/');
    }
    if (req.path === '/super-admin') {
      return res.redirect(302, '/super-admin/');
    }
    return next();
  });

  const portals = {
    employer: {
      base: '/employer-portal/',
      prefix: '/employer-portal/',
      dir: path.resolve(__dirname, 'employer'),
      dist: path.resolve(__dirname, 'employer', 'dist'),
    },
    superAdmin: {
      base: '/super-admin/',
      prefix: '/super-admin/',
      dir: path.resolve(__dirname, 'super-admin'),
      dist: path.resolve(__dirname, 'super-admin', 'dist'),
    },
    candidate: {
      base: '/',
      prefix: '/',
      dir: path.resolve(__dirname, 'candidate'),
      dist: path.resolve(__dirname, 'candidate', 'dist'),
    },
  };

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');

    const hmrFor = (port: number) =>
      process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true'
        ? { port }
        : false;

    const [employerVite, superAdminVite, candidateVite] = await Promise.all([
      createViteServer({
        root: portals.employer.dir,
        configFile: path.resolve(portals.employer.dir, 'vite.config.ts'),
        base: portals.employer.base,
        server: {
          middlewareMode: true,
          hmr: hmrFor(24679),
        },
        appType: 'spa',
      }),
      createViteServer({
        root: portals.superAdmin.dir,
        configFile: path.resolve(portals.superAdmin.dir, 'vite.config.ts'),
        base: portals.superAdmin.base,
        server: {
          middlewareMode: true,
          hmr: hmrFor(24680),
        },
        appType: 'spa',
      }),
      createViteServer({
        root: portals.candidate.dir,
        configFile: path.resolve(portals.candidate.dir, 'vite.config.ts'),
        base: portals.candidate.base,
        server: {
          middlewareMode: true,
          hmr: hmrFor(24678),
        },
        appType: 'spa',
      }),
    ]);

    // Dispatch without stripping the mount path so each Vite server sees its configured `base`.
    app.use((req, res, next) => {
      if (req.path.startsWith(portals.employer.prefix)) {
        return employerVite.middlewares(req, res, next);
      }
      if (req.path.startsWith(portals.superAdmin.prefix)) {
        return superAdminVite.middlewares(req, res, next);
      }
      return candidateVite.middlewares(req, res, next);
    });
  } else {
    const mountStaticSpa = (prefix: string, distDir: string) => {
      if (!fs.existsSync(distDir)) return;
      app.use(prefix, express.static(distDir));
      app.get(`${prefix}*`, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    };

    mountStaticSpa('/employer-portal/', portals.employer.dist);
    mountStaticSpa('/super-admin/', portals.superAdmin.dist);

    if (fs.existsSync(portals.candidate.dist)) {
      app.use(express.static(portals.candidate.dist));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(portals.candidate.dist, 'index.html'));
      });
    } else {
      app.get('*', (_req, res) => {
        res.status(503).send('Portal builds not found. Run npm run build first.');
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ESSPROUT unified server listening on http://0.0.0.0:${PORT}`);
    console.log(`  Candidate Portal:   http://0.0.0.0:${PORT}/`);
    console.log(`  Employer Portal:    http://0.0.0.0:${PORT}/employer-portal/`);
    console.log(`  Super Admin Portal: http://0.0.0.0:${PORT}/super-admin/`);
    console.log(`  Backend API:        http://0.0.0.0:${PORT}/api/v1/`);
  });

  // Connect to MongoDB after binding port 3000 so preview startup never stalls.
  const connected = await connectDatabase();
  if (connected) {
    try {
      await seedBaselineRbacAndMasterData();
    } catch (err) {
      console.warn(
        '[ESSPROUT] Seed warning:',
        err instanceof Error ? err.message : err
      );
    }
  }
}

bootstrap().catch((err) => {
  console.error('Failed to start ESSPROUT server:', err);
  process.exit(1);
});
