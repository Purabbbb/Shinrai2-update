import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
if (existsSync(path.join(root, '.env'))) loadEnvFile(path.join(root, '.env'));
const children = [];
let database;
let stopping = false;

async function ensurePortAvailable(port) {
  await new Promise((resolve, reject) => {
    const socket = createServer();
    socket.once('error', () => reject(new Error(`Port ${port} is already in use or unavailable. Stop the previous instance before starting SHINRAI.`)));
    socket.listen(port, '127.0.0.1', () => socket.close(resolve));
  });
}

function spawnNode(args, cwd = root) {
  return spawnService(process.execPath, args, cwd);
}

function spawnService(executable, args, cwd = root) {
  const child = spawn(executable, args, { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  child.stdout.pipe(process.stdout);
  child.stderr.pipe(process.stderr);
  children.push(child);
  return child;
}

function startNode(args, label, cwd = root) {
  const child = spawnNode(args, cwd);
  child.once('error', error => { console.error(`${label} failed to start: ${error.message}`); void stop(1); });
  child.once('exit', (code, signal) => {
    if (!stopping) {
      console.error(`${label} stopped unexpectedly (${signal || `exit ${code}`}). See its output above.`);
      void stop(code || 1);
    }
  });
  return child;
}

async function compileBackend() {
  const compiler = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
  if (!existsSync(compiler)) throw new Error('TypeScript is not installed. Run npm.cmd install in the SHINRAI folder first.');
  console.log('Compiling backend TypeScript...');
  await new Promise((resolve, reject) => {
    const child = spawnNode([compiler, '-p', path.join(root, 'backend', 'tsconfig.json')]);
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`Backend compilation failed (exit ${code}). Fix the compiler error shown above.`)));
  });
}

async function waitForReady(url, label, isReady) {
  const deadline = Date.now() + 90000;
  let nextProgress = Date.now() + 5000;
  let lastStatus = 'No HTTP response yet';
  while (Date.now() < deadline && !stopping) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      lastStatus = `HTTP ${response.status}`;
      if (response.ok && await isReady(response)) return;
    } catch (error) { lastStatus = error.cause?.code || error.message; }
    if (Date.now() >= nextProgress) {
      console.log(`Waiting for ${label} (${lastStatus})...`);
      nextProgress = Date.now() + 5000;
    }
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  throw new Error(`${label} did not become ready at ${url}. Last check: ${lastStatus}. See its startup output above.`);
}

async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue;
    if (process.platform === 'win32') {
      await new Promise(resolve => {
        const terminator = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
        terminator.once('exit', resolve); terminator.once('error', resolve);
      });
    } else child.kill('SIGTERM');
  }
  if (database) await database.stop({ doCleanup: false });
  process.exit(code);
}
process.once('SIGINT', () => { void stop(); });
process.once('SIGTERM', () => { void stop(); });

try {
  const port = Number(process.env.PORT || 4000);
  await ensurePortAvailable(port);
  await ensurePortAvailable(5173);
  await compileBackend();
  if (!process.env.MONGODB_URI) {
    const mongoPort = Number(process.env.LOCAL_MONGO_PORT || 27018);
    await ensurePortAvailable(mongoPort);
    const dataPath = path.join(root, '.data', 'mongo');
    const binaryPath = path.join(root, '.cache', 'mongodb');
    mkdirSync(dataPath, { recursive: true });
    mkdirSync(binaryPath, { recursive: true });
    process.env.MONGOMS_DOWNLOAD_DIR = binaryPath;
    const { MongoMemoryServer } = await import('mongodb-memory-server-core');
    console.log('Starting real local MongoDB. The first run downloads the MongoDB binary.');
    console.log('Database files are retained in .data/mongo between runs.');
    database = await MongoMemoryServer.create({
      binary: { version: process.env.MONGODB_VERSION || '8.0.13', downloadDir: binaryPath },
      instance: { port: mongoPort, ip: '127.0.0.1', dbName: 'shinrai', dbPath: dataPath, storageEngine: 'wiredTiger' },
    });
    process.env.MONGODB_URI = database.getUri('shinrai');
    console.log('Local MongoDB is ready.');
  }
  process.env.SHINRAI_API_TARGET = `http://127.0.0.1:${port}`;
  if (!process.env.AI_SERVICE_URL) {
    const aiPort = Number(process.env.AI_PORT || 8000);
    await ensurePortAvailable(aiPort);
    const venvPython = path.join(root, 'ai-service', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    const python = process.env.PYTHON_EXECUTABLE || (existsSync(venvPython) ? venvPython : 'python');
    console.log('Starting local prototype AI service...');
    let aiReady = false;
    const ai = spawnService(python, ['-m', 'uvicorn', 'app.main:app', '--app-dir', path.join(root, 'ai-service'), '--host', '127.0.0.1', '--port', String(aiPort)]);
    ai.once('error', error => { console.error(`AI service failed: ${error.message}. Install ai-service/requirements.txt with Python.`); void stop(1); });
    ai.once('exit', code => { if (!stopping) { console.error(`AI service stopped (${code}). Install Python dependencies with: python -m pip install -r ai-service/requirements.txt`); if (!aiReady) void stop(code || 1); else console.error('Complaints remain available. Restart the launcher to restore local AI analysis.'); } });
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${aiPort}`;
    await waitForReady(`${process.env.AI_SERVICE_URL}/health`, 'AI service', async response => (await response.json()).service === 'manavratna-ai');
    aiReady = true;
  }
  console.log('Starting backend...');
  startNode([path.join(root, 'backend', 'dist', 'index.js')], 'Backend');
  await waitForReady(`${process.env.SHINRAI_API_TARGET}/api/health`, 'Backend', async response => {
    const health = await response.json();
    return health.service === 'manavratna-helpdesk-api' && health.status === 'ok' && health.database === 'connected';
  });
  console.log('Starting frontend...');
  startNode(['--experimental-strip-types', path.join(root, 'scripts', 'frontend.mjs'), 'serve'], 'Frontend');
  await waitForReady('http://127.0.0.1:5173', 'Frontend', async response => (await response.text()).includes('Manav Rachna'));
  console.log('\nManav Rachna University · Campus Helpdesk');
  console.log('Open http://localhost:5173 — sign in with your account; administrators use /admin/login.');
  console.log('Press Ctrl+C to stop the web server, API, and local database.');
} catch (error) {
  console.error('\nStartup failed:', error instanceof Error ? error.message : error);
  await stop(1);
}
