// A worker has its own module loader, separate from the tsx web process.
import { tsImport } from 'tsx/esm/api';
await tsImport('./simulation-worker.ts', import.meta.url);
