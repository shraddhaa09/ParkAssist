import { describe, expect, it } from 'vitest';
import { buildPublicDemoPresets } from './demoConfig';

describe('buildPublicDemoPresets (Feature Flag & Env Handling)', () => {
  const allPasswords = {
    VITE_DEMO_ADMIN_PASSWORD: 'DummyAdmin#1',
    VITE_DEMO_ENTRY_PASSWORD: 'DummyEntry#2',
    VITE_DEMO_EXIT_PASSWORD: 'DummyExit#3',
  };

  it('returns all 3 roles when feature flag is explicitly "true" and all passwords exist', () => {
    const presets = buildPublicDemoPresets({
      VITE_ENABLE_DEMO_LOGIN: 'true',
      ...allPasswords,
    });
    expect(presets).toHaveLength(3);
    expect(presets.map((p) => [p.role, p.username, p.password])).toEqual([
      ['ADMIN', 'demo_admin', 'DummyAdmin#1'],
      ['STAFF_ENTRY', 'demo_entry', 'DummyEntry#2'],
      ['STAFF_EXIT', 'demo_exit', 'DummyExit#3'],
    ]);
  });

  it.each([
    ['false', 'false'],
    ['undefined', undefined],
    ['empty string', ''],
    ['invalid value "yes"', 'yes'],
    ['invalid value "TRUE"', 'TRUE'],
    ['invalid value "1"', '1'],
  ])('returns empty when feature flag is %s', (_label, flag) => {
    const presets = buildPublicDemoPresets({
      VITE_ENABLE_DEMO_LOGIN: flag,
      ...allPasswords,
    });
    expect(presets).toEqual([]);
  });

  it('returns empty when all passwords are missing', () => {
    expect(buildPublicDemoPresets({ VITE_ENABLE_DEMO_LOGIN: 'true' })).toEqual([]);
  });

  it('returns only Admin when only Admin password is configured', () => {
    const presets = buildPublicDemoPresets({
      VITE_ENABLE_DEMO_LOGIN: 'true',
      VITE_DEMO_ADMIN_PASSWORD: 'OnlyAdmin!1',
    });
    expect(presets.map((p) => p.username)).toEqual(['demo_admin']);
  });

  it('returns only Entry Staff when only Entry Staff password is configured', () => {
    const presets = buildPublicDemoPresets({
      VITE_ENABLE_DEMO_LOGIN: 'true',
      VITE_DEMO_ENTRY_PASSWORD: 'OnlyEntry!2',
    });
    expect(presets.map((p) => p.username)).toEqual(['demo_entry']);
  });

  it('returns only Exit Staff when only Exit Staff password is configured', () => {
    const presets = buildPublicDemoPresets({
      VITE_ENABLE_DEMO_LOGIN: 'true',
      VITE_DEMO_EXIT_PASSWORD: 'OnlyExit!3',
    });
    expect(presets.map((p) => p.username)).toEqual(['demo_exit']);
  });

  it('returns any two configured roles and omits the missing one', () => {
    const presets = buildPublicDemoPresets({
      VITE_ENABLE_DEMO_LOGIN: 'true',
      VITE_DEMO_ADMIN_PASSWORD: 'AdminPass!1',
      VITE_DEMO_EXIT_PASSWORD: 'ExitPass!3',
    });
    expect(presets.map((p) => p.username)).toEqual(['demo_admin', 'demo_exit']);
  });

  it('ignores blank and whitespace-only passwords without fallback', () => {
    const presets = buildPublicDemoPresets({
      VITE_ENABLE_DEMO_LOGIN: 'true',
      VITE_DEMO_ADMIN_PASSWORD: '',
      VITE_DEMO_ENTRY_PASSWORD: '   \t\n ',
      VITE_DEMO_EXIT_PASSWORD: 'ValidExit!3',
    });
    expect(presets.map((p) => p.username)).toEqual(['demo_exit']);
  });

  it('preserves special characters and intentional spaces in passwords verbatim', () => {
    const special = 'P@ss!#$%^&*()_+=-[]{};:,.<>?/';
    const spaced = '  Pass with spaces  ';
    const presets = buildPublicDemoPresets({
      VITE_ENABLE_DEMO_LOGIN: 'true',
      VITE_DEMO_ADMIN_PASSWORD: special,
      VITE_DEMO_ENTRY_PASSWORD: spaced,
      VITE_DEMO_EXIT_PASSWORD: 'NormalPass!3',
    });
    expect(presets[0].password).toBe(special);
    expect(presets[1].password).toBe(spaced);
  });
});
