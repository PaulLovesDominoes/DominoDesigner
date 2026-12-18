/**
 * Names joined as a sentence would list them: "Red", "Red and Blue",
 * "Red, Blue and Green". Past `maxNamed` names, the rest are counted instead:
 * "Red, Blue and 3 more".
 */
export function listInWords(names: readonly string[], maxNamed = Infinity): string {
  // Naming all but one and then "and 1 more" would be silly, so that one is named too.
  const namedCount = names.length - maxNamed > 1 ? maxNamed : names.length;
  const named = names.slice(0, namedCount);
  const unnamedCount = names.length - namedCount;
  const parts = unnamedCount > 0 ? [...named, `${unnamedCount} more`] : named;
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
