import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../src/services/password.ts';

test('password hashing verifies the correct password and rejects incorrect passwords', async () => {
  const hash = await hashPassword('TestPassword42');
  assert.equal(await verifyPassword('TestPassword42', hash), true);
  assert.equal(await verifyPassword('WrongPassword42', hash), false);
  assert.equal(hash.includes('TestPassword42'), false);
});
test('the same password receives a distinct cryptographic salt for each account', async () => {
  const first = await hashPassword('SamePassword42');
  const second = await hashPassword('SamePassword42');
  assert.notEqual(first, second);
  assert.equal(await verifyPassword('SamePassword42', second), true);
});
test('malformed stored hashes fail closed', async () => {
  for (const hash of ['', 'plaintext', 'scrypt:salt:bad', `wrong:salt:${'a'.repeat(128)}`, `scrypt:salt:${'z'.repeat(128)}`]) {
    assert.equal(await verifyPassword('Anything42', hash), false);
  }
});
