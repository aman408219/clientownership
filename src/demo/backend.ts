import './shims/globals';
import { createApp } from '../../server/app';
import { isSetupRequired, reloadDb } from '../../server/store';
import type { DemoReply, DemoRequest } from './shims/express';

/**
 * Demo build only (`npm run build:demo`): the real API code from server/ runs inside the browser and
 * saves to localStorage. vite.config.ts swaps the Node modules for the ones in ./shims.
 */
const app = createApp() as unknown as {
  handle: (request: Omit<DemoRequest, 'params'>) => Promise<DemoReply>;
};

// Public demo credentials. They exist only in this build, never in the server version.
const DEMO_PASSWORD = '123456789';
const DEMO_SETUP = {
  name: 'admin',
  loginId: 'admin',
  email: 'admin@gmail.com',
  password: DEMO_PASSWORD,
  companyName: 'Emperium Properties',
  seedSample: true,
  samplePassword: DEMO_PASSWORD, // agents and brokers
};

/** Creates the demo accounts on the first visit, so the setup form never appears. */
async function ensureDemoAccounts(): Promise<void> {
  if (!isSetupRequired()) return;
  await app.handle({
    method: 'POST',
    path: '/api/auth/setup',
    query: {},
    headers: {},
    body: DEMO_SETUP,
  });
}

export async function demoRequest(
  path: string,
  options: RequestInit,
  headers: Record<string, string>
): Promise<DemoReply> {
  const url = new URL(path, window.location.origin);
  reloadDb(); // another tab may have saved since the last request
  try {
    await ensureDemoAccounts();
    return await app.handle({
      method: options.method ?? 'GET',
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      headers: Object.fromEntries(
        Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value])
      ),
      body: typeof options.body === 'string' ? JSON.parse(options.body) : {},
    });
  } catch (err) {
    console.error('Demo backend error:', err);
    reloadDb(); // drop changes that could not be saved
    const full = err instanceof DOMException && err.name === 'QuotaExceededError';
    return {
      status: 500,
      json: {
        error: full
          ? 'This browser has no storage space left for demo data.'
          : 'Something went wrong. Please try again.',
      },
    };
  }
}
