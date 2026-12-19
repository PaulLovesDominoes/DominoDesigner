import { describe, expect, it } from "vitest";

import { RANDOM_ID_ALPHABET, randomIdCharacters } from "./randomId";

// Enough ids that every character turns up many times over.
const SAMPLE_COUNT = 20000;
const sample = Array.from({ length: SAMPLE_COUNT }, () => randomIdCharacters(12));

describe("randomIdCharacters", () => {
  it("makes exactly as many characters as asked for", () => {
    expect(randomIdCharacters(12)).toHaveLength(12);
    expect(randomIdCharacters(1)).toHaveLength(1);
    expect(randomIdCharacters(40)).toHaveLength(40);
  });

  it("can't spell a rude word: no vowels, no digits that stand in for a vowel or an s, and no f, h or k", () => {
    // Checking the alphabet itself makes this certain rather than likely:
    // a character that isn't in it can never be picked.
    const forbidden = /[aeiou01345fhk]/;
    expect(RANDOM_ID_ALPHABET).not.toMatch(forbidden);
  });

  it("picks only from its alphabet", () => {
    const outsideAlphabet = new RegExp(`[^${RANDOM_ID_ALPHABET}]`);
    expect(sample.some((id) => outsideAlphabet.test(id))).toBe(false);
  });

  it("uses only lowercase letters and digits, so ids read back in any case", () => {
    expect(RANDOM_ID_ALPHABET).toMatch(/^[a-z0-9]+$/);
  });

  it("uses every character in its alphabet, each about equally often", () => {
    const countByCharacter = new Map<string, number>();
    for (const id of sample) {
      for (const character of id) countByCharacter.set(character, (countByCharacter.get(character) ?? 0) + 1);
    }
    expect(countByCharacter.size).toBe(RANDOM_ID_ALPHABET.length);

    // Each character's count should be close to an even split. The margin is
    // far wider than chance would stray at this sample size, and narrower than
    // the lean that `%` on every byte would give the first few characters.
    const evenShare = (SAMPLE_COUNT * 12) / RANDOM_ID_ALPHABET.length;
    for (const count of countByCharacter.values()) {
      expect(Math.abs(count - evenShare) / evenShare).toBeLessThan(0.06);
    }
  });
});
