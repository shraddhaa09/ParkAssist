export type DemoRoleKey = 'ADMIN' | 'STAFF_ENTRY' | 'STAFF_EXIT';

export interface DemoPreset {
  role: DemoRoleKey;
  label: string;
  username: string;
  password: string;
}

export interface DemoEnvInput {
  VITE_ENABLE_DEMO_LOGIN?: string;
  VITE_DEMO_ADMIN_PASSWORD?: string;
  VITE_DEMO_ENTRY_PASSWORD?: string;
  VITE_DEMO_EXIT_PASSWORD?: string;
}

const DEMO_ROLE_DEFINITIONS: ReadonlyArray<{
  role: DemoRoleKey;
  label: string;
  username: string;
  envKey: keyof Omit<DemoEnvInput, 'VITE_ENABLE_DEMO_LOGIN'>;
}> = [
  { role: 'ADMIN', label: 'Admin', username: 'demo_admin', envKey: 'VITE_DEMO_ADMIN_PASSWORD' },
  { role: 'STAFF_ENTRY', label: 'Entry Staff', username: 'demo_entry', envKey: 'VITE_DEMO_ENTRY_PASSWORD' },
  { role: 'STAFF_EXIT', label: 'Exit Staff', username: 'demo_exit', envKey: 'VITE_DEMO_EXIT_PASSWORD' },
];

const isUsablePassword = (value: string | undefined): value is string =>
  typeof value === 'string' && value.trim().length > 0;

/**
 * Builds the list of public demo presets from an environment object.
 * Only enabled when `VITE_ENABLE_DEMO_LOGIN === 'true'` and each role has a non-blank password.
 * Valid password characters (including intentional spaces) are preserved verbatim.
 */
export function buildPublicDemoPresets(env: DemoEnvInput): DemoPreset[] {
  if (env.VITE_ENABLE_DEMO_LOGIN !== 'true') {
    return [];
  }

  const presets: DemoPreset[] = [];
  for (const def of DEMO_ROLE_DEFINITIONS) {
    const password = env[def.envKey];
    if (isUsablePassword(password)) {
      presets.push({
        role: def.role,
        label: def.label,
        username: def.username,
        password,
      });
    }
  }
  return presets;
}

/**
 * Returns public demo presets for the current Vite build.
 * Guarded directly on `import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true'` so disabled builds
 * allow Vite to tree-shake demo password references out of the production bundle.
 */
export function getPublicDemoPresets(): DemoPreset[] {
  if (import.meta.env.VITE_ENABLE_DEMO_LOGIN !== 'true') {
    return [];
  }
  return buildPublicDemoPresets({
    VITE_ENABLE_DEMO_LOGIN: import.meta.env.VITE_ENABLE_DEMO_LOGIN,
    VITE_DEMO_ADMIN_PASSWORD: import.meta.env.VITE_DEMO_ADMIN_PASSWORD,
    VITE_DEMO_ENTRY_PASSWORD: import.meta.env.VITE_DEMO_ENTRY_PASSWORD,
    VITE_DEMO_EXIT_PASSWORD: import.meta.env.VITE_DEMO_EXIT_PASSWORD,
  });
}

export const DEV_DEMO_PRESETS: ReadonlyArray<DemoPreset> = [
  { role: 'ADMIN', label: 'Admin', username: 'admin', password: 'Password@123' },
  { role: 'STAFF_ENTRY', label: 'Entry Staff', username: 'entry_staff_001', password: 'Staff@12345' },
  { role: 'STAFF_EXIT', label: 'Exit Staff', username: 'exit_staff_001', password: 'Staff@12345' },
];
