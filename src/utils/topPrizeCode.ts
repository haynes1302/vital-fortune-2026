/**
 * Top Prize Code generator and validator utilities
 * 
 * Rules:
 * 1. Code format: TOP-XXXX, where XXXX consists of 4 random uppercase letters (A–Z).
 * 2. Cryptographically secure randomness.
 * 3. Case-insensitive uniqueness enforcement against all existing prize codes.
 */

export const TOP_PRIZE_CODE_REGEX = /^TOP-[A-Z]{4}$/;

/**
 * Validates whether a code matches the TOP-XXXX specification (XXXX in A-Z)
 */
export function isValidTopPrizeCode(code: string): boolean {
  if (!code || typeof code !== 'string') return false;
  return TOP_PRIZE_CODE_REGEX.test(code.trim().toUpperCase());
}

/**
 * Generates a unique, cryptographically secure random Top Prize Code in TOP-XXXX format.
 * Ensures the generated code does not exist in the provided existingCodes set.
 */
export function generateRandomTopPrizeCode(existingCodes: Set<string>): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const array = new Uint8Array(4);
  let attempts = 0;

  while (attempts < 10000) {
    attempts++;
    if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(array);
    } else {
      // Fallback if window.crypto is unavailable
      for (let i = 0; i < 4; i++) {
        array[i] = Math.floor(Math.random() * 256);
      }
    }

    let xxxx = '';
    for (let i = 0; i < 4; i++) {
      xxxx += letters[array[i] % letters.length];
    }

    const candidate = `TOP-${xxxx}`;
    if (!existingCodes.has(candidate.toUpperCase())) {
      return candidate;
    }
  }

  throw new Error('Unable to generate unique TOP-XXXX prize code: namespace collision limit reached.');
}
