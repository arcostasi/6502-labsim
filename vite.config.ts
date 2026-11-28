import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createServer } from 'node:net';

const HOST = '0.0.0.0';
const DEV_PORT = 3000;   // npm run dev   (live reload)
const START_PORT = 8080; // npm run start (production build, no reload)

/** True if a server can listen on host:port right now. */
function canListen(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(false));
    probe.once('listening', () => probe.close(() => resolve(true)));
    probe.listen(port, host);
  });
}

/**
 * First usable port from `preferred` on. Vite itself only moves on when a
 * port is in use (EADDRINUSE); on Windows, ports inside a range reserved by
 * Hyper-V / WSL / Docker fail with EACCES instead, and those ranges change
 * from boot to boot. Probing skips both, so several instances (two `dev`,
 * or `dev` and `start`) can run side by side.
 */
async function firstFreePort(preferred: number, host: string): Promise<number> {
  for (let port = preferred; port < preferred + 200; port++) {
    if (await canListen(port, host)) return port;
  }
  return preferred; // let Vite report the problem
}

export default defineConfig(async ({ command, mode, isPreview }) => {
  const env = loadEnv(mode, '.', '');
  const serving = command === 'serve';
  return {
    // The npm scripts pass --bypass-lock to Vite's one-process-per-project
    // check; each instance gets its own port and prints its URL.
    server: {
      port: serving && !isPreview ? await firstFreePort(DEV_PORT, HOST) : DEV_PORT,
      host: HOST,
      strictPort: false,
    },
    preview: {
      port: serving && isPreview ? await firstFreePort(START_PORT, HOST) : START_PORT,
      host: HOST,
      strictPort: false,
    },
    // tests/ holds the 6502 validation binaries and ROMs used by the in-app
    // Test Runner; serving it as the public root makes them fetchable at "/".
    publicDir: 'tests',
    plugins: [react(), tailwindcss()],
    define: {
      'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
      'process.env.GEMINI_MODEL': JSON.stringify(env.GEMINI_MODEL),
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            ],
          },
        },
      },
    },
  };
});
