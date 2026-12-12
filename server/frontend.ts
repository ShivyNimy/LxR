import express, { type Express } from 'express';
import { resolve } from 'node:path';
export function frontend(app: Express, root: string) {
  const policy =
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' wss:; object-src 'none'; base-uri 'none'; form-action 'self'";
  const index = (res: import('express').Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(resolve(root, 'index.html'));
  };
  app.use((_req, res, next) => {
    res.set('Content-Security-Policy', policy);
    res.setHeader(
      'Permissions-Policy',
      'fullscreen=(self), gamepad=(self), screen-wake-lock=(self), autoplay=(self)',
    );
    next();
  });
  // Release binaries are served only from the release folder, never from the
  // client bundle, and are offered as downloads rather than rendered inline.
  const releases = resolve(root, '..', process.env.LXR_OUT ?? 'release');
  app.use(
    '/downloads',
    express.static(releases, {
      index: false,
      setHeaders: (res) => res.setHeader('Content-Disposition', 'attachment'),
    }),
  );
  app.use(
    express.static(root, {
      index: false,
      setHeaders: (res, path) =>
        res.setHeader(
          'Cache-Control',
          path.includes('/assets/') ? 'public,max-age=31536000,immutable' : 'no-cache',
        ),
    }),
  );
  // Anything else is the client app, except a missing release file, which must
  // 404 rather than quietly returning HTML that looks like a corrupt download.
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/downloads/')) return res.status(404).send('Release file not found.');
    index(res);
  });
}
