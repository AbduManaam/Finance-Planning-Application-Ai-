import http from 'http';
import type { AddressInfo } from 'net';
import {
  createAuthClient,
  type AuthSessionStorage,
  type StoredSession,
} from './index';

const DEVICE_ID = '11111111-2222-4333-8444-abcdef123456';

function makeMemoryStorage(): AuthSessionStorage & {
  current: StoredSession | null;
} {
  return {
    current: null,
    async getOrCreateInstallationId() {
      return DEVICE_ID;
    },
    async saveSession(session) {
      this.current = { ...session };
    },
    async loadSession() {
      return this.current ? { ...this.current } : null;
    },
    async clearSession() {
      this.current = null;
    },
  };
}

describe('AuthClient real HTTP integration', () => {
  let server: http.Server;
  let baseUrl: string;
  let refreshCalls = 0;
  let currentAccess = 'access-v1';
  let currentRefresh = 'refresh-v1';

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        const body = raw ? JSON.parse(raw) : undefined;

        if (req.url === '/v1/auth/login' && req.method === 'POST') {
          expect(body.device_id).toBe(DEVICE_ID);
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          });
          res.end(
            JSON.stringify({
              access_token: currentAccess,
              refresh_token: currentRefresh,
              token_type: 'Bearer',
              expires_in: 900,
              session_id: 'sess-1',
              expires_at: '2027-01-10T00:00:00Z',
            }),
          );
          return;
        }

        if (req.url === '/v1/auth/refresh' && req.method === 'POST') {
          refreshCalls += 1;
          expect(req.headers.authorization).toBeUndefined();
          expect(body).toEqual({
            refresh_token: currentRefresh,
            device_id: DEVICE_ID,
          });
          currentAccess = 'access-v2';
          currentRefresh = 'refresh-v2';
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          });
          res.end(
            JSON.stringify({
              access_token: currentAccess,
              refresh_token: currentRefresh,
              token_type: 'Bearer',
              expires_in: 900,
              session_id: 'sess-1',
              expires_at: '2027-01-10T00:00:00Z',
            }),
          );
          return;
        }

        if (req.url === '/v1/account/profile' && req.method === 'GET') {
          if (req.headers.authorization !== `Bearer ${currentAccess}`) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                error: {
                  code: 'TOKEN_EXPIRED',
                  message: 'Expired',
                  request_id: 'req-http-1',
                },
              }),
            );
            return;
          }
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          });
          res.end(
            JSON.stringify({
              id: 'user-1',
              email: 'u@example.com',
              email_verified: true,
              preferred_locale: 'en',
              auth_methods: { password: true, google_linked: false },
              created_at: '2026-12-20T00:00:00Z',
            }),
          );
          return;
        }

        if (req.url === '/v1/account' && req.method === 'DELETE') {
          res.writeHead(202, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          });
          res.end(
            JSON.stringify({
              deletion_request_id: 'del-1',
              status: 'queued',
              due_at: '2027-01-24T00:00:00Z',
            }),
          );
          return;
        }

        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            error: {
              code: 'NOT_FOUND',
              message: 'Not found',
              request_id: 'req-404',
            },
          }),
        );
      });
    });

    await new Promise<void>(resolve => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close(err => (err ? reject(err) : resolve()));
    });
  });

  it('completes login, single-flight refresh over real HTTP, profile fetch, and account deletion', async () => {
    const storage = makeMemoryStorage();
    const client = createAuthClient({
      baseUrl,
      isDev: true,
      storage,
    });

    await client.login({ email: 'u@example.com', password: 'Password123!' });
    expect(storage.current?.accessToken).toBe('access-v1');

    // Simulate server expiring access-v1 so concurrent calls trigger real HTTP refresh.
    currentAccess = 'access-v2';
    const profiles = await Promise.all([
      client.getProfile(),
      client.getProfile(),
      client.getProfile(),
    ]);
    expect(refreshCalls).toBe(1);
    expect(profiles).toHaveLength(3);
    expect(storage.current?.accessToken).toBe('access-v2');
    expect(storage.current?.refreshToken).toBe('refresh-v2');

    const del = await client.deleteAccount({
      confirm: true,
      current_password: 'Password123!',
    });
    expect(del.status).toBe('queued');
    expect(storage.current).toBeNull();
  });
});
