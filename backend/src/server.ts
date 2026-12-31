import { createApp } from './app.js';
import { connectDatabase } from './database/connection/index.js';
import { seedBaselineRbacAndMasterData } from './services/seed.service.js';
import { env } from './config/env.js';

async function bootstrap() {
  const connected = await connectDatabase();
  if (connected) {
    await seedBaselineRbacAndMasterData();
  }
  const app = createApp();
  app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`ESSPROUT API listening on port ${env.PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start ESSPROUT API:', err);
  process.exit(1);
});
