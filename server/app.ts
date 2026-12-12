import { createServer } from 'node:http';
import express from 'express';
import { api } from './api';
import { Store } from './store';
import { Rooms } from './rooms';

export function createApp(path: string, localOnly = false) {
  const store = new Store(path);
  const app = express();
  const http = createServer(app);
  if (localOnly) {
    http.on('connection', (s) => {
      if (s.remoteAddress !== '127.0.0.1') s.destroy();
    });
    app.use((req, res, next) => {
      if (!['localhost', '127.0.0.1'].includes(req.hostname)) return res.sendStatus(403);
      next();
    });
  }
  const rooms = new Rooms(http, store, localOnly);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    next();
  });
  app.use('/api', api(store, rooms));
  return { http, app, rooms, store };
}
