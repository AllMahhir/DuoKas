import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createApiApp } from './server/app.ts';
import { refreshSupabaseAdminConfig } from './server/repository.ts';

async function startServer(): Promise<void> {
  refreshSupabaseAdminConfig();

  const app = createApiApp();
  const isProduction = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT || 3000);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
        return;
      }
      res.status(404).send('Build output not found.');
    });
  }

  app.listen(port, '0.0.0.0', () => {
    // Do not log secrets or internal credentials
    console.info(`DuoKas server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DuoKas server:', err instanceof Error ? err.message : 'unknown error');
  process.exit(1);
});
