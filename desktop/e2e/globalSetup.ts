import { spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let backendProc: ChildProcess;
let viteProc: ChildProcess;

// What each server printed, shown if it never comes up (CI otherwise only sees the tests'
// ERR_CONNECTION_REFUSED).
const output: Record<string, string> = { backend: '', vite: '' };
const capture = (name: string, proc: ChildProcess) => {
  const add = (chunk: Buffer) => {
    output[name] = (output[name] + chunk.toString()).slice(-4000);
  };
  proc.stdout?.on('data', add);
  proc.stderr?.on('data', add);
  proc.on('exit', (code) => add(Buffer.from(`\n[exited with ${code}]\n`)));
};

// npm and npx start the real server as a child: each runs in its own process group
// (detached), and the whole group is stopped, or the servers outlive the run.
export const stopGroup = (pid?: number) => {
  if (!pid) return;
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {}
};

const isUp = async (url: string) => {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
};

// The backend's .env.test (sonare_test database, Redis db15), never the real .env.
const testEnv = (beDir: string): Record<string, string> => {
  const file = path.join(beDir, '.env.test');
  if (!fs.existsSync(file)) {
    throw new Error('Copy sonare-backend/.env.test.example to .env.test before running e2e');
  }
  const env: Record<string, string> = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  if (!/\/sonare_test$/.test(env.DATABASE_URL ?? '')) {
    throw new Error('sonare-backend/.env.test must point DATABASE_URL at sonare_test');
  }
  return { ...env, PORT: '3099' };
};

const globalSetup = async () => {
  const root = path.resolve(__dirname, '../../..');
  const beDir = path.join(root, 'sonare-backend');
  const feDir = path.join(root, 'sonare-frontend/desktop');

  console.log('[E2E Setup] Starting test backend on 3099...');
  backendProc = spawn('npx', ['tsx', 'src/server.ts'], {
    cwd: beDir,
    env: {
      ...process.env,
      PORT: '3099',
      ...testEnv(beDir),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  capture('backend', backendProc);

  (globalThis as any).__BACKEND_PID__ = backendProc.pid;

  console.log('[E2E Setup] Starting test Vite on 5199...');
  // 127.0.0.1, not Vite's default "localhost": on the GitHub runner that resolves to ::1
  // first, and the tests (and the check below) ask 127.0.0.1.
  viteProc = spawn('npm', ['run', 'dev', '--', '--host', '127.0.0.1'], {
    cwd: feDir,
    env: {
      ...process.env,
      SONARE_VITE_PORT: '5199',
      SONARE_NL_PORT: '1',
      VITE_API_BASE: 'http://127.0.0.1:3099/api/v1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  capture('vite', viteProc);

  (globalThis as any).__VITE_PID__ = viteProc.pid;

  // Up to a minute: a cold CI runner is slower than a laptop.
  const checks = { backend: 'http://127.0.0.1:3099/api/v1/healthz', vite: 'http://127.0.0.1:5199' };
  for (let attempt = 0; attempt < 120; attempt++) {
    const [be, fe] = await Promise.all([isUp(checks.backend), isUp(checks.vite)]);
    if (be && fe) {
      console.log('[E2E Setup] Both servers ready!');
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  const down = [];
  for (const [name, url] of Object.entries(checks)) {
    if (!(await isUp(url))) down.push(`--- ${name} (${url}) never answered. Its output:\n${output[name] || '(none)'}`);
  }
  stopGroup(backendProc.pid);
  stopGroup(viteProc.pid);
  throw new Error(`[E2E Setup] Servers didn't start.\n${down.join('\n')}`);
};

export default globalSetup;
