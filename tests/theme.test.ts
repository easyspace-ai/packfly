import { describe, expect, test } from 'bun:test';
import { nextThemeMode, parseThemeMode, resolveTheme, themeModeLabel } from '../src/utils/theme';

describe('theme mode', () => {
  test('parse falls back to system for unknown values', () => {
    expect(parseThemeMode('light')).toBe('light');
    expect(parseThemeMode('dark')).toBe('dark');
    expect(parseThemeMode('system')).toBe('system');
    expect(parseThemeMode(null)).toBe('system');
    expect(parseThemeMode(undefined)).toBe('system');
    expect(parseThemeMode('blue')).toBe('system');
  });

  test('resolve honors explicit mode over system preference', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  test('cycle order light -> dark -> system -> light', () => {
    expect(nextThemeMode('light')).toBe('dark');
    expect(nextThemeMode('dark')).toBe('system');
    expect(nextThemeMode('system')).toBe('light');
  });

  test('labels are Chinese UI copy', () => {
    expect(themeModeLabel('light')).toBe('浅色');
    expect(themeModeLabel('dark')).toBe('深色');
    expect(themeModeLabel('system')).toBe('跟随系统');
  });
});
