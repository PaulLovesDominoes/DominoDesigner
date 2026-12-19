/**
 * The characters a new random id is made from. Both kinds of random id use
 * them: a design's id (build-model/object-model.ts's newDesignId) and a
 * colour's GDCID (domino-inventory/object-model.ts's newGdcid).
 *
 * **Chosen so an id can never spell a rude word**, since this app is meant for
 * children and its ids are shown in tables, CSV files and saved files. There
 * are no vowels, so almost no word can form. The digits that stand in for a
 * vowel or an s in look-alike spellings are left out too. So are f, h and k,
 * which still make the worst vowel-less abbreviations.
 *
 * Lowercase only. A GDCID is compared ignoring case, and a design id's prefix
 * is told apart from an old bare id by being uppercase.
 *
 * Only the making of new ids depends on this list. Ids are read with the
 * full set of letters and digits, so ids made before it changed still work.
 */
export const RANDOM_ID_ALPHABET = "bcdgjlmnpqrstvwxyz26789";

/**
 * `length` characters picked at random from RANDOM_ID_ALPHABET, each one equally likely.
 *
 * The random bytes come from `crypto.getRandomValues`, the browser's
 * cryptographic random number source, rather than `Math.random`, whose output
 * can be predicted. A byte has 256 possible values, which don't divide evenly
 * among the characters, so a byte at or above the largest multiple of the
 * alphabet's length is thrown away and another drawn. Using `%` on every byte
 * instead would make some characters come up more often than others.
 */
export function randomIdCharacters(length: number): string {
  const usableBelow = 256 - (256 % RANDOM_ID_ALPHABET.length);
  let characters = "";
  // Draw a batch of bytes at a time, and again if the batch didn't yield enough
  // usable ones.
  while (characters.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) {
      if (byte < usableBelow && characters.length < length) {
        characters += RANDOM_ID_ALPHABET[byte % RANDOM_ID_ALPHABET.length];
      }
    }
  }
  return characters;
}
