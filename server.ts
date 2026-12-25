import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { app } from './server/app.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Mount Vite middleware in dev, or serve static dist in production
const isProd = process.env.NODE_ENV === 'production';
async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-vite-client-ws',
          enforce: 'post',
          transform(code, id) {
            if (!id.includes('vite/dist/client/client.mjs') && !id.includes('/@vite/client')) {
              return null;
            }
            const next = code
              .replaceAll(
                'await wsTransport.connect(handlers);',
                '/* HMR WebSocket disabled in proxied dev environment */'
              )
              .replace('await wsTransport.disconnect();', '/* noop */')
              .replace('wsTransport.send(data);', '/* noop */');
            return next !== code ? { code: next, map: null } : null;
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI StudyMate server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot failed:', err);
  process.exit(1);
});
