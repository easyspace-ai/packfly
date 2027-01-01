import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { TEST_ACCOUNT } from '../src/lib/testAccount';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('auth policy: no email verification for normal users', () => {
  test('test account credentials are usable for Firebase email sign-in', () => {
    expect(TEST_ACCOUNT.email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    expect(TEST_ACCOUNT.password.length).toBeGreaterThanOrEqual(6);
    expect(TEST_ACCOUNT.displayName.length).toBeGreaterThan(0);
  });

  test('registration does not send a verification email', () => {
    const auth = read('src/contexts/AuthContext.tsx');
    expect(auth).not.toContain('sendEmailVerification');
    expect(auth).not.toContain('resendVerificationEmail');
  });

  test('cloud sync is not gated on emailVerified in the editor', () => {
    expect(read('src/App.tsx')).not.toContain('emailVerified');
    expect(read('src/AppShell.tsx')).not.toContain('EmailVerificationBanner');
  });

  test('firestore owner access needs sign-in only, admin still needs verified email', () => {
    const rules = read('firestore.rules');
    expect(rules).toContain('return isSignedIn() && request.auth.uid == userId;');
    expect(rules).toContain(
      "return isVerifiedUser() && request.auth.token.email == 'leven.zsh@gmail.com';",
    );
  });

  test('firebase init accepts a manually created project config (default database)', () => {
    const init = read('src/lib/firebase.ts');
    expect(init).toContain("firestoreDatabaseId !== '(default)'");
    expect(init).toContain('getFirestore(app)');
  });

  test('sign-in modal prefills the test account, no separate test box', () => {
    const modal = read('src/components/AuthModal.tsx');
    expect(modal).toContain('useState<string>(TEST_ACCOUNT.email)');
    expect(modal).toContain('useState<string>(TEST_ACCOUNT.password)');
    expect(modal).not.toContain('一键登录测试账号');
    expect(modal).toContain('signInWithTestAccount');
    expect(modal).not.toContain('注册并发送验证邮件');
  });
});
