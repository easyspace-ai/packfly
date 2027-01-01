/**
 * Shared public test account shown on the sign-in modal.
 * First click provisions it in Firebase Auth if it does not exist yet;
 * later clicks sign in with the same credentials. It is a shared sandbox:
 * never store real projects or customer data in it.
 */
export const TEST_ACCOUNT = {
  email: 'demo@openpack.app',
  password: 'OpenPack2027',
  displayName: '测试账号',
} as const;
