import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/utils/password';

describe('password utility', () => {
  it('hashes a valid password into a bcrypt hash different from the plaintext', async () => {
    const plaintext = 'TicketBooking123';
    const hash = await hashPassword(plaintext);

    expect(hash).not.toBe(plaintext);
    expect(hash).toMatch(/^\$2[aby]\$\d{2}\$/);
  });

  it('verifies a matching password as true', async () => {
    const plaintext = 'SeatFluxUser99';
    const hash = await hashPassword(plaintext);

    await expect(verifyPassword(plaintext, hash)).resolves.toBe(true);
  });

  it('rejects an incorrect password with false', async () => {
    const hash = await hashPassword('CorrectPass123');

    await expect(verifyPassword('WrongPass123', hash)).resolves.toBe(false);
  });

  it('produces distinct salted hashes when hashing the same password twice', async () => {
    const plaintext = 'RepeatedPassword1';
    const firstHash = await hashPassword(plaintext);
    const secondHash = await hashPassword(plaintext);

    expect(firstHash).not.toBe(secondHash);
    await expect(verifyPassword(plaintext, firstHash)).resolves.toBe(true);
    await expect(verifyPassword(plaintext, secondHash)).resolves.toBe(true);
  });

  it('rejects empty and under-8-character passwords', async () => {
    await expect(hashPassword('')).rejects.toThrow(/at least 8 characters/i);
    await expect(hashPassword('Short7!')).rejects.toThrow(/at least 8 characters/i);
  });

  it('rejects passwords exceeding 72 UTF-8 bytes including multi-byte characters', async () => {
    const seventyThreeAscii = 'a'.repeat(73);
    const twentyFiveFourByteChars = '🎟️'.repeat(20); // 40 UTF-16 code units, > 72 UTF-8 bytes

    expect(Buffer.byteLength(twentyFiveFourByteChars, 'utf8')).toBeGreaterThan(72);

    await expect(hashPassword(seventyThreeAscii)).rejects.toThrow(/72/);
    await expect(hashPassword(twentyFiveFourByteChars)).rejects.toThrow(/72/);
  });

  it('accepts an exact 72-byte boundary password and safely returns false for empty verify inputs', async () => {
    const maxAscii = 'x'.repeat(72);
    const hash = await hashPassword(maxAscii);

    await expect(verifyPassword(maxAscii, hash)).resolves.toBe(true);
    await expect(verifyPassword('', hash)).resolves.toBe(false);
    await expect(verifyPassword('SomePass123', '')).resolves.toBe(false);
  });
});
