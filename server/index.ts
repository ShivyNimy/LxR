import { resolve } from 'node:path';
import { frontend } from './frontend';
import { createApp } from './app';

const port = Number(process.env.PORT ?? 5173);
const { http, app } = createApp(process.env.DB_PATH ?? 'data/lxr.sqlite');
if (process.env.NODE_ENV === 'production') {
  frontend(app, resolve('dist'));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: { middlewareMode: true, hmr: { server: http } },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}
http.listen(port, '0.0.0.0', () => console.log(`LXR listening on ${port}`));
