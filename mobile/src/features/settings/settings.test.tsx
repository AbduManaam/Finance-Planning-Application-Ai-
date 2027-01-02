import React from 'react';
import ReactTestRenderer, { act as rtlAct } from 'react-test-renderer';
import { store } from '../../core/store';
import { phoneSharer } from '../../core/share';
import { lock, type LockTransport } from '../../core/lock';
import { ThemeProvider } from '../../ui';
import type { Font, Language } from '../../core/store';
import type {
  AuthClient,
  AuthSessionStorage,
  GoogleTokenProvider,
  SessionSummary,
  StoredSession,
  UserProfile,
} from '../../core/auth';
import { I18nProvider } from '../../i18n';
import { useSettings, type SettingsDeps } from './hooks/useSettings';
import { DeleteAccountScreen } from './screens/DeleteAccountScreen';
import { MyAccountScreen } from './screens/MyAccountScreen';
import { SettingsScreen } from './screens/SettingsScreen';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
// The default dependencies are TurboModules, which do not exist under Jest.
jest.mock('../../core/specs/NativePayPlanLock', () => ({
  __esModule: true,
  default: {
    isAvailable: () => false,
    isLocked: () => false,
    authenticate: async () => false,
    onLockChanged: () => ({ remove: () => {} }),
  },
}));
jest.mock('../../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: {
    call: jest.fn(async () =>
      JSON.stringify({
        ok: true,
        result: { language: 'en', font: 'system', appLockEnabled: false },
      }),
    ),
    onChanged: jest.fn(),
  },
}));
jest.mock('../../core/specs/NativePayPlanAuthStorage', () => ({
  __esModule: true,
  default: {
    getOrCreateInstallationId: jest.fn(
      async () => '11111111-2222-4333-8444-abcdef123456',
    ),
    saveSession: jest.fn(async () => {}),
    loadSession: jest.fn(async () => null),
    clearSession: jest.fn(async () => {}),
  },
}));
jest.mock('../../core/specs/NativePayPlanGoogleSignIn', () => ({
  __esModule: true,
  default: {
    signIn: jest.fn(async () => ({ status: 'cancelled' })),
  },
}));

function fakes(opts: {
  available: boolean;
  passes: boolean;
  lockOn?: boolean;
}) {
  const calls: string[] = [];
  const transport: LockTransport = {
    isAvailable: () => opts.available,
    isLocked: () => false,
    authenticate: async title => {
      calls.push(`prompt:${title}`);
      return opts.passes;
    },
    onLockChanged: () => ({ remove: () => {} }),
  };
  let failNext = false;
  const fakeStore = {
    profile: async () =>
      ({ language: 'ml', appLockEnabled: opts.lockOn ?? false } as never),
    setLanguage: async (l: Language) => {
      if (failNext) {
        throw new Error('disk');
      }
      calls.push(`language:${l}`);
      return null;
    },
    setAppLock: async (enabled: boolean) => {
      calls.push(`lock:${enabled}`);
      return null;
    },
    setFont: async (font: Font) => {
      calls.push(`font:${font}`);
      return null;
    },
    setDailyFloor: async (paise: number) => {
      if (failNext) {
        throw new Error('disk');
      }
      calls.push(`floor:${paise}`);
      return null;
    },
  };
  const deps: SettingsDeps = {
    lock: transport,
    store: fakeStore,
    openSecuritySettings: async () => {
      calls.push('security');
    },
  };
  return { deps, calls, failSaves: () => (failNext = true) };
}

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  ReactTestRenderer.act(() => mounted.splice(0).forEach(r => r.unmount()));
});

async function render(
  deps: SettingsDeps,
  onLanguage = (_: Language) => {},
  onFont = (_: Font) => {},
) {
  const ref: { current: ReturnType<typeof useSettings> | null } = {
    current: null,
  };
  function Probe() {
    ref.current = useSettings(onLanguage, deps, onFont);
    return null;
  }
  await ReactTestRenderer.act(async () => {
    mounted.push(ReactTestRenderer.create(<Probe />));
  });
  const act = (f: (s: ReturnType<typeof useSettings>) => unknown) =>
    ReactTestRenderer.act(async () => {
      await f(ref.current!);
    });
  return { get: () => ref.current!, act };
}

test('shows the saved language and lock setting', async () => {
  const { deps } = fakes({ available: true, passes: true, lockOn: true });
  const { get } = await render(deps);
  expect(get().loaded).toBe(true);
  expect(get().language).toBe('ml');
  expect(get().lockEnabled).toBe(true);
});

test('choosing a language saves it and switches the strings', async () => {
  const { deps, calls } = fakes({ available: true, passes: true });
  const chosen: Language[] = [];
  const { get, act } = await render(deps, l => chosen.push(l));
  await act(s => s.chooseLanguage('en'));
  expect(calls).toEqual(['language:en']);
  expect(chosen).toEqual(['en']);
  expect(get().language).toBe('en');
});

test("the font is the phone's own until another is chosen, then redraws the app", async () => {
  const { deps, calls } = fakes({ available: true, passes: true });
  const chosen: Font[] = [];
  const { get, act } = await render(deps, undefined, f => chosen.push(f));
  expect(get().font).toBe('system');
  await act(s => s.chooseFont('serif'));
  expect(calls).toEqual(['font:serif']);
  expect(chosen).toEqual(['serif']);
  expect(get().font).toBe('serif');
});

test('a failed save says so and keeps the old language', async () => {
  const { deps, failSaves } = fakes({ available: true, passes: true });
  const { get, act } = await render(deps);
  failSaves();
  await act(s => s.chooseLanguage('en'));
  expect(get().failed).toBe(true);
  expect(get().language).toBe('ml');
});

test('with no screen lock, the switch explains and saves nothing', async () => {
  const { deps, calls } = fakes({ available: false, passes: true });
  const { get, act } = await render(deps);
  await act(s => s.setLock(true, 'Confirm'));
  expect(get().explaining).toBe(true);
  expect(get().lockEnabled).toBe(false);
  expect(calls).toEqual([]);

  await act(s => s.openSecuritySettings());
  expect(get().explaining).toBe(false);
  expect(calls).toEqual(['security']);
});

test('turning the lock on needs one successful unlock', async () => {
  const failed = fakes({ available: true, passes: false });
  const a = await render(failed.deps);
  await a.act(s => s.setLock(true, 'Confirm'));
  expect(failed.calls).toEqual(['prompt:Confirm']);
  expect(a.get().lockEnabled).toBe(false);

  const passed = fakes({ available: true, passes: true });
  const b = await render(passed.deps);
  await b.act(s => s.setLock(true, 'Confirm'));
  expect(passed.calls).toEqual(['prompt:Confirm', 'lock:true']);
  expect(b.get().lockEnabled).toBe(true);
});

test('turning the lock off is always allowed, even without a screen lock', async () => {
  const { deps, calls } = fakes({
    available: false,
    passes: false,
    lockOn: true,
  });
  const { get, act } = await render(deps);
  await act(s => s.setLock(false, 'Confirm'));
  expect(calls).toEqual(['lock:false']);
  expect(get().lockEnabled).toBe(false);
  expect(get().explaining).toBe(false);
});

test('Settings exposes Income, Fixed costs and Goal rows', async () => {
  const onIncomes = jest.fn();
  const onFixedCosts = jest.fn();
  const onGoals = jest.fn();
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await rtlAct(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <SettingsScreen
          onLanguage={jest.fn()}
          onBack={jest.fn()}
          onIncomes={onIncomes}
          onFixedCosts={onFixedCosts}
          onGoals={onGoals}
        />
      </I18nProvider>,
    );
    mounted.push(tree);
  });
  const tap = async (id: string) => {
    await rtlAct(async () => {
      tree!.root.findByProps({ testID: id }).props.onPress();
    });
  };
  await tap('open-income');
  await tap('open-fixed-costs');
  await tap('open-goals');
  expect(onIncomes).toHaveBeenCalledTimes(1);
  expect(onFixedCosts).toHaveBeenCalledTimes(1);
  expect(onGoals).toHaveBeenCalledTimes(1);
  // The first full Settings render loads native UI mocks on cold CI workers.
}, 20_000);

test('daily spend floor saves and resets to default ₹200 (FR-18)', async () => {
  const { deps, calls } = fakes({ available: true, passes: true });
  const { get, act } = await render(deps);
  expect(get().dailyFloorPaise).toBe(20000);
  await act(s => s.saveDailyFloor(35000));
  expect(calls).toEqual(['floor:35000']);
  expect(get().dailyFloorPaise).toBe(35000);
});

test('local erasure requires confirmation, reports failure, and reloads only on success', async () => {
  const erase = jest
    .spyOn(store, 'deleteAllData')
    .mockRejectedValueOnce(new Error('disk unavailable'))
    .mockResolvedValue(true);
  const reload = jest.fn();
  const { tree, tap } = await dataSettings(reload);
  await tap('erase-data');
  await tap('dialog-cancel');
  expect(erase).not.toHaveBeenCalled();
  await tap('erase-data');
  await tap('dialog-confirm');
  expect(reload).not.toHaveBeenCalled();
  expect(tree.root.findByProps({ testID: 'data-failed' })).toBeTruthy();
  await tap('erase-data');
  await tap('dialog-confirm');
  expect(erase).toHaveBeenCalledTimes(2);
  expect(reload).toHaveBeenCalledTimes(1);
  jest.restoreAllMocks();
});

test('CSV includes expenses across all dates, only after permission to share', async () => {
  jest.spyOn(store, 'incomes').mockResolvedValue([]);
  jest.spyOn(store, 'goals').mockResolvedValue([]);
  jest.spyOn(store, 'goalContributions').mockResolvedValue([]);
  jest.spyOn(store, 'cycleSnapshots').mockResolvedValue([]);
  jest.spyOn(store, 'fixedCosts').mockResolvedValue([]);
  jest.spyOn(store, 'currentCycle').mockResolvedValue(null);
  jest.spyOn(store, 'scanPayments').mockResolvedValue([]);
  const spends = jest.spyOn(store, 'spends').mockResolvedValue([
    {
      id: 7,
      amountPaise: 12345,
      bucketName: 'Spend',
      bucketKind: 'spend',
      category: 'food',
      note: 'Tea',
      spentOn: '2020-02-29',
      source: 'manual',
    },
  ]);
  const csv = jest.spyOn(phoneSharer, 'csv').mockResolvedValue(false);
  const { tree, tap } = await dataSettings(jest.fn());
  await tap('export-data');
  await tap('dialog-cancel');
  expect(spends).not.toHaveBeenCalled();
  expect(csv).not.toHaveBeenCalled();
  await tap('export-data');
  await tap('dialog-confirm');
  expect(spends).toHaveBeenCalledWith('0001-01-01', '9999-12-31');
  expect(csv.mock.calls[0][0]).toContain('2020-02-29');
  expect(csv.mock.calls[0][0]).toContain('123.45');
  expect(tree.root.findByProps({ testID: 'data-failed' })).toBeTruthy();
  const excel = jest.spyOn(phoneSharer, 'workbook').mockResolvedValue(true);
  await tap('export-excel');
  await tap('dialog-cancel');
  expect(excel).not.toHaveBeenCalled();
  await tap('export-excel');
  await tap('dialog-confirm');
  const [json, filename] = excel.mock.calls[0];
  expect(filename.endsWith('.xlsx')).toBe(true);
  const tables = JSON.parse(json);
  expect(tables.map((tab: { name: string }) => tab.name)).toEqual([
    'Expenses',
    'Income',
    'Fixed costs',
    'Goals',
    'Current cycle',
    'Recent scans',
    'Goal savings history',
    'Available money checks',
  ]);
  expect(tables[0].rows[0].slice(0, 3)).toEqual([
    '2020-02-29',
    'Tea',
    '123.45',
  ]);
  expect(tables[0].currency).toEqual([2]);
  expect(csv).toHaveBeenCalledTimes(1);
  jest.restoreAllMocks();
});

async function dataSettings(onErased: () => void) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await rtlAct(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <SettingsScreen
          onErased={onErased}
          onLanguage={jest.fn()}
          onBack={jest.fn()}
        />
      </I18nProvider>,
    );
    mounted.push(tree);
  });
  const tap = async (id: string) => {
    await rtlAct(async () => {
      await tree.root.findByProps({ testID: id }).props.onPress();
    });
  };
  return { tree, tap };
}

test('SettingsScreen shows Sign in CTA when signed out and My account when signed in', async () => {
  const onSignIn = jest.fn();
  const onMyAccount = jest.fn();
  let signedOutTree!: ReactTestRenderer.ReactTestRenderer;
  await rtlAct(async () => {
    signedOutTree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <SettingsScreen
          onErased={jest.fn()}
          onLanguage={jest.fn()}
          onBack={jest.fn()}
          signedIn={false}
          onSignIn={onSignIn}
          onMyAccount={onMyAccount}
        />
      </I18nProvider>,
    );
    mounted.push(signedOutTree);
  });
  await rtlAct(async () => {
    signedOutTree.root
      .findByProps({ testID: 'settings-sign-in' })
      .props.onPress();
  });
  expect(onSignIn).toHaveBeenCalledTimes(1);

  let signedInTree!: ReactTestRenderer.ReactTestRenderer;
  await rtlAct(async () => {
    signedInTree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <SettingsScreen
          onErased={jest.fn()}
          onLanguage={jest.fn()}
          onBack={jest.fn()}
          signedIn={true}
          onSignIn={onSignIn}
          onMyAccount={onMyAccount}
        />
      </I18nProvider>,
    );
    mounted.push(signedInTree);
  });
  await rtlAct(async () => {
    signedInTree.root
      .findByProps({ testID: 'settings-my-account' })
      .props.onPress();
  });
  expect(onMyAccount).toHaveBeenCalledTimes(1);
});

test('MyAccountScreen renders profile, updates language, links Google, revokes session & logs out', async () => {
  const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  let stored: StoredSession | null = {
    accessToken: 'secret-access-token',
    refreshToken: 'secret-refresh-token',
    sessionId: 'sess-current',
    expiresAt: '2026-12-30T00:00:00Z',
    authMethod: 'password',
  };
  const storage: AuthSessionStorage = {
    async getOrCreateInstallationId() {
      return '11111111-2222-4333-8444-abcdef123456';
    },
    async saveSession(s) {
      stored = { ...s };
    },
    async loadSession() {
      return stored ? { ...stored } : null;
    },
    async clearSession() {
      stored = null;
    },
  };
  let profile: UserProfile = {
    id: 'usr-1',
    email: 'user@example.com',
    email_verified: true,
    preferred_locale: 'en',
    auth_methods: { password: true, google_linked: false },
    created_at: '2026-12-01T00:00:00Z',
  };
  const sessions: SessionSummary[] = [
    {
      id: 'sess-current',
      device_id: 'dev-current',
      platform: 'android',
      app_version: '1.0.0',
      auth_method: 'password',
      created_at: '2026-12-20T00:00:00Z',
      last_refreshed_at: '2026-12-25T00:00:00Z',
      expires_at: '2027-01-20T00:00:00Z',
      is_current: true,
    },
    {
      id: 'sess-other',
      device_id: 'dev-other',
      platform: 'android',
      app_version: '1.0.0',
      auth_method: 'google',
      created_at: '2026-12-19T00:00:00Z',
      last_refreshed_at: '2026-12-24T00:00:00Z',
      expires_at: '2027-01-19T00:00:00Z',
      is_current: false,
    },
  ];
  const client: AuthClient = {
    register: jest.fn(),
    login: jest.fn(),
    verifyEmail: jest.fn(),
    resendVerification: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
    googleNonce: jest.fn(),
    googleLogin: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(async () => {
      stored = null;
    }),
    logoutAll: jest.fn(async () => {
      stored = null;
    }),
    listSessions: jest.fn(async () => ({ sessions })),
    revokeSession: jest.fn(async () => {}),
    getProfile: jest.fn(async () => profile),
    updateProfile: jest.fn(async req => {
      profile = { ...profile, preferred_locale: req.preferred_locale };
      return profile;
    }),
    linkGoogleNonce: jest.fn(async () => ({
      challenge_id: 'ch-1',
      nonce: 'nonce-1',
      expires_in: 300,
    })),
    linkGoogle: jest.fn(async () => {
      profile = {
        ...profile,
        auth_methods: { password: true, google_linked: true },
      };
      return profile;
    }),
    deleteAccountNonce: jest.fn(),
    deleteAccount: jest.fn(),
    authenticatedRequest: jest.fn(),
  };
  const googleProvider: GoogleTokenProvider = jest.fn(async () => ({
    ok: true as const,
    value: {
      method: 'google' as const,
      email: 'user@example.com',
      idToken: 'secret-google-id-token',
    },
  }));
  const onSignedOut = jest.fn();

  let tree!: ReactTestRenderer.ReactTestRenderer;
  await rtlAct(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <MyAccountScreen
          onBack={jest.fn()}
          onSignedOut={onSignedOut}
          accountOptions={{ client, storage, googleProvider }}
        />
      </I18nProvider>,
    );
    mounted.push(tree);
  });

  expect(
    tree.root.findByProps({ testID: 'account-email' }).props.children,
  ).toBe('user@example.com');
  expect(
    tree.root.findByProps({ testID: 'account-verified-badge' }),
  ).toBeTruthy();
  expect(
    tree.root.findByProps({ testID: 'session-current-badge-sess-current' }),
  ).toBeTruthy();

  // Update preferred language
  await rtlAct(async () => {
    await tree.root
      .findByProps({ testID: 'account-locale-ml' })
      .props.onPress();
  });
  expect(client.updateProfile).toHaveBeenCalledWith({ preferred_locale: 'ml' });

  // Link Google account
  await rtlAct(async () => {
    tree.root.findByProps({ testID: 'link-google-consent' }).props.onPress();
    tree.root
      .findByProps({ testID: 'link-google-password' })
      .props.onChangeText('MySecretPass1!');
  });
  await rtlAct(async () => {
    await tree.root
      .findByProps({ testID: 'link-google-submit' })
      .props.onPress();
  });
  expect(client.linkGoogle).toHaveBeenCalled();
  expect(
    tree.root.findAllByProps({ testID: 'link-google-submit' }),
  ).toHaveLength(0);

  // Revoke other session via confirmation dialog
  await rtlAct(async () => {
    tree.root
      .findByProps({ testID: 'session-revoke-sess-other' })
      .props.onPress();
  });
  await rtlAct(async () => {
    await tree.root.findByProps({ testID: 'dialog-confirm' }).props.onPress();
  });
  expect(client.revokeSession).toHaveBeenCalledWith('sess-other');

  // Logout all via confirmation dialog
  await rtlAct(async () => {
    tree.root.findByProps({ testID: 'account-logout-all' }).props.onPress();
  });
  await rtlAct(async () => {
    await tree.root.findByProps({ testID: 'dialog-confirm' }).props.onPress();
  });
  expect(client.logoutAll).toHaveBeenCalledTimes(1);
  expect(stored).toBeNull();
  expect(onSignedOut).toHaveBeenCalledTimes(1);

  const logged = [
    ...logSpy.mock.calls.flat(),
    ...warnSpy.mock.calls.flat(),
  ].join(' ');
  expect(logged).not.toContain('secret-access-token');
  expect(logged).not.toContain('secret-refresh-token');
  expect(logged).not.toContain('MySecretPass1!');
  expect(logged).not.toContain('secret-google-id-token');
  logSpy.mockRestore();
  warnSpy.mockRestore();
});

test('DeleteAccountScreen handles password deletion, validation errors, Google deletion & local wipe toggle without logging secrets', async () => {
  const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const deleteAll = jest.spyOn(store, 'deleteAllData').mockResolvedValue(true);

  let stored: StoredSession | null = {
    accessToken: 'secret-del-access',
    refreshToken: 'secret-del-refresh',
    sessionId: 'sess-del-ui',
    expiresAt: '2026-12-30T00:00:00Z',
    authMethod: 'password',
  };
  const storage: AuthSessionStorage = {
    async getOrCreateInstallationId() {
      return '11111111-2222-4333-8444-abcdef123456';
    },
    async saveSession(s) {
      stored = { ...s };
    },
    async loadSession() {
      return stored ? { ...stored } : null;
    },
    async clearSession() {
      stored = null;
    },
  };

  const client: AuthClient = {
    register: jest.fn(),
    login: jest.fn(),
    verifyEmail: jest.fn(),
    resendVerification: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
    googleNonce: jest.fn(),
    googleLogin: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
    logoutAll: jest.fn(),
    listSessions: jest.fn(),
    revokeSession: jest.fn(),
    getProfile: jest.fn(async () => ({
      id: 'usr-1',
      email: 'delete-me@example.com',
      email_verified: true,
      preferred_locale: 'en' as const,
      auth_methods: { password: true, google_linked: false },
      created_at: '2026-12-01T00:00:00Z',
    })),
    updateProfile: jest.fn(),
    linkGoogleNonce: jest.fn(),
    linkGoogle: jest.fn(),
    deleteAccountNonce: jest.fn(async () => ({
      challenge_id: 'ch-del-ui',
      nonce: 'nonce-del-ui',
      expires_in: 300,
    })),
    deleteAccount: jest.fn(async req => {
      if (req.current_password === 'WrongPassword1!') {
        const { AuthClientError } = require('../../core/auth');
        throw new AuthClientError({
          kind: 'api',
          status: 401,
          code: 'INVALID_CREDENTIALS',
          message: 'wrong password',
        });
      }
      stored = null;
      return {
        deletion_request_id: 'del-ticket-99',
        status: 'queued' as const,
        due_at: '2027-01-24T00:00:00Z',
      };
    }),
    authenticatedRequest: jest.fn(),
  };

  const onErased = jest.fn();
  const onDone = jest.fn();
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await rtlAct(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <DeleteAccountScreen
          onErased={onErased}
          onBack={jest.fn()}
          onDone={onDone}
          deleteAccountOptions={{ client, storage }}
        />
      </I18nProvider>,
    );
    mounted.push(tree);
  });

  // Missing confirmation check surfaces validation error
  await rtlAct(async () => {
    await tree.root
      .findByProps({ testID: 'server-delete-submit' })
      .props.onPress();
  });
  expect(
    tree.root.findByProps({ testID: 'server-delete-error' }).props.children,
  ).toContain('Confirm');

  // Check confirm + wrong password
  await rtlAct(async () => {
    tree.root
      .findByProps({ testID: 'server-delete-confirm-check' })
      .props.onPress();
    tree.root
      .findByProps({ testID: 'server-delete-password' })
      .props.onChangeText('WrongPassword1!');
  });
  await rtlAct(async () => {
    await tree.root
      .findByProps({ testID: 'server-delete-submit' })
      .props.onPress();
  });
  expect(
    tree.root.findByProps({ testID: 'server-delete-error' }).props.children,
  ).toContain('incorrect');

  // Correct password, local wipe left OFF -> preserves local financial DB
  await rtlAct(async () => {
    tree.root
      .findByProps({ testID: 'server-delete-password' })
      .props.onChangeText('CorrectPass99!');
  });
  await rtlAct(async () => {
    await tree.root
      .findByProps({ testID: 'server-delete-submit' })
      .props.onPress();
  });
  expect(stored).toBeNull();
  expect(deleteAll).not.toHaveBeenCalled();
  expect(
    tree.root.findByProps({ testID: 'server-delete-ticket-id' }).props.children,
  ).toBe('del-ticket-99');
  expect(
    tree.root.findByProps({ testID: 'server-delete-due-at' }).props.children,
  ).toBe('2027-01-24T00:00:00Z');
  expect(
    tree.root.findByProps({ testID: 'server-delete-local-status' }).props
      .children,
  ).toContain('preserved');
  await rtlAct(async () => {
    tree.root.findByProps({ testID: 'server-delete-done' }).props.onPress();
  });
  expect(onDone).toHaveBeenCalledTimes(1);

  // Google-only deletion with wipeLocal toggled ON
  stored = {
    accessToken: 'secret-del-google-access',
    refreshToken: 'secret-del-google-refresh',
    sessionId: 'sess-del-g',
    expiresAt: '2026-12-30T00:00:00Z',
    authMethod: 'google',
  };
  (client.getProfile as jest.Mock).mockResolvedValueOnce({
    id: 'usr-2',
    email: 'google-del@example.com',
    email_verified: true,
    preferred_locale: 'en',
    auth_methods: { password: false, google_linked: true },
    created_at: '2026-12-01T00:00:00Z',
  });
  const googleProvider: GoogleTokenProvider = jest.fn(async () => ({
    ok: true as const,
    value: {
      method: 'google' as const,
      email: 'google-del@example.com',
      idToken: 'secret-google-del-token',
    },
  }));

  let googleTree!: ReactTestRenderer.ReactTestRenderer;
  await rtlAct(async () => {
    googleTree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <DeleteAccountScreen
          onErased={onErased}
          onBack={jest.fn()}
          deleteAccountOptions={{ client, storage, googleProvider }}
        />
      </I18nProvider>,
    );
    mounted.push(googleTree);
  });

  await rtlAct(async () => {
    googleTree.root
      .findByProps({ testID: 'server-delete-confirm-check' })
      .props.onPress();
    googleTree.root
      .findByProps({ testID: 'server-delete-wipe-local-check' })
      .props.onPress();
  });
  await rtlAct(async () => {
    await googleTree.root
      .findByProps({ testID: 'server-delete-submit' })
      .props.onPress();
  });
  expect(client.deleteAccount).toHaveBeenLastCalledWith({
    confirm: true,
    google_id_token: 'secret-google-del-token',
    challenge_id: 'ch-del-ui',
  });
  expect(deleteAll).toHaveBeenCalledTimes(1);
  expect(onErased).toHaveBeenCalledTimes(1);
  expect(
    googleTree.root.findByProps({ testID: 'server-delete-local-status' }).props
      .children,
  ).toContain('erased');

  const logged = [
    ...logSpy.mock.calls.flat(),
    ...warnSpy.mock.calls.flat(),
  ].join(' ');
  expect(logged).not.toContain('WrongPassword1!');
  expect(logged).not.toContain('CorrectPass99!');
  expect(logged).not.toContain('secret-google-del-token');
  expect(logged).not.toContain('delete-me@example.com');
  expect(logged).not.toContain('google-del@example.com');
  deleteAll.mockRestore();
  logSpy.mockRestore();
  warnSpy.mockRestore();
});

test('C01.1A.5: appearance selector persists theme, App Lock shows automatic FLAG_SECURE protection without disable toggle, and B11/tools routes remain', async () => {
  jest.spyOn(store, 'profile').mockResolvedValue({
    language: 'en',
    font: 'system',
    persona: '',
    dailyFloorPaise: 20_000,
    appLockEnabled: true,
    ageBand: null,
    occupation: null,
    onboardingStep: 'done',
    noFixedCosts: false,
    planPerSource: false,
  });
  const themeSpy = jest
    .spyOn(lock, 'setThemeMode')
    .mockImplementation(() => {});
  const setLangSpy = jest.spyOn(store, 'setLanguage').mockResolvedValue(null);
  jest.spyOn(lock, 'isAvailable').mockReturnValue(true);
  const onLanguage = jest.fn();
  const onThemeMode = jest.fn();
  const onMyAccount = jest.fn();
  const onBackup = jest.fn();
  const onDeleteAccount = jest.fn();
  const onSupport = jest.fn();
  const onWidget = jest.fn();
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;

  await rtlAct(async () => {
    tree = ReactTestRenderer.create(
      <ThemeProvider mode="light">
        <I18nProvider language="en">
          <SettingsScreen
            signedIn
            onLanguage={onLanguage}
            onThemeMode={onThemeMode}
            onBack={jest.fn()}
            onMyAccount={onMyAccount}
            onBackup={onBackup}
            onDeleteAccount={onDeleteAccount}
            onSupport={onSupport}
            onWidget={onWidget}
          />
        </I18nProvider>
      </ThemeProvider>,
    );
    mounted.push(tree);
  });

  await rtlAct(async () => {
    tree!.root.findByProps({ testID: 'settings-theme-dark' }).props.onPress();
  });
  expect(themeSpy).toHaveBeenCalledWith('dark');
  expect(onThemeMode).toHaveBeenCalledWith('dark');

  // App Lock automatically explains FLAG_SECURE protection and provides no separate disable switch.
  expect(
    tree!.root.findAll(n => n.props.testID === 'hide-in-recents'),
  ).toHaveLength(0);
  const treeJson = JSON.stringify(tree!.toJSON());
  expect(treeJson).toContain('blocks screenshots and Recent Apps previews');

  // Hindi display language option switches UI language cleanly without touching voice prefs.
  await rtlAct(async () => {
    tree!.root.findByProps({ testID: 'settings-lang-hi' }).props.onPress();
  });
  expect(setLangSpy).toHaveBeenCalledWith('hi');
  expect(onLanguage).toHaveBeenCalledWith('hi');

  // All preserved routes (B11 account + Backup + DeleteAccount + Support + Widget) remain accessible.
  for (const [id, fn] of [
    ['settings-my-account', onMyAccount],
    ['open-backup-screen', onBackup],
    ['open-delete-account', onDeleteAccount],
    ['open-support', onSupport],
    ['open-widget-preview', onWidget],
  ] as const) {
    await rtlAct(async () => {
      tree!.root.findByProps({ testID: id }).props.onPress();
    });
    expect(fn).toHaveBeenCalledTimes(1);
  }
  jest.restoreAllMocks();
});
