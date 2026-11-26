import { build, createServer, preview } from 'vite';
import { fileURLToPath } from 'node:url';
import config from '../frontend/vite.config.ts';

// Load the simple TS configuration directly with Node's type stripping.
// This avoids a native esbuild subprocess just to load the Vite config.
const frontend = fileURLToPath(new URL('../frontend/', import.meta.url));
process.chdir(frontend);
const options = { ...config, root: frontend, configFile: false };
const command = process.argv[2] || 'dev';

if (command === 'build') {
  await build(options);
} else if (command === 'preview' || command === 'serve') {
  if (command === 'serve') {
    console.log('Building the frontend for the local demonstration...');
    await build(options);
  }
  const server = await preview({ ...options, preview: {
    host: '127.0.0.1',
    port: command === 'serve' ? 5173 : 4173,
    strictPort: true,
    proxy: config.server.proxy,
  } });
  server.printUrls();
  const stop = () => { server.httpServer.closeAllConnections(); server.httpServer.close(() => process.exit(0)); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} else if (command === 'dev') {
  const server = await createServer({ ...options, server: { ...config.server, host: '127.0.0.1' } });
  await server.listen();
  server.printUrls();
  const stop = () => { void server.close().then(() => process.exit(0)); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} else {
  throw new Error(`Unknown frontend command: ${command}`);
}
