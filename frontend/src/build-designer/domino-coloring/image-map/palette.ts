import {
  colorableInventoryEntries,
  type InventoryEntry,
  type InventoryEntryId,
} from "../../../domino-inventory/object-model";
import type { FormFactorId } from "../../../form-factors/registry";

/**
 * Which inventory colours a mapping run is allowed to choose from.
 *
 * "all" is every colour the build has active in the element's form factor.
 * "selected" narrows that to the swatches the user has ticked in the
 * sidebar while the Map Image Colors panel is up.
 */
export type ImageMapColorScope = "all" | "selected";

/**
 * The ticked swatches are stored as the ones turned *off*, so an empty record
 * means every colour is in.
 *
 * That inversion is deliberate and worth keeping. The store slice cannot read
 * `inventoryEntries` while it is building its own initial state, so a positive
 * set would need either an initialisation step somewhere else — which fights the
 * decision that a user's picks are remembered across mode entries — or a
 * "null means all" sentinel, which is two encodings of one state. Storing the
 * exclusions needs neither, and it also means a colour added to the inventory
 * later starts out included, which is the right default.
 */
export type ImageMapExcludedColorIds = Record<InventoryEntryId, true>;

/** Whether this inventory entry is ticked. */
export function isImageMapColorPicked(
  excluded: ImageMapExcludedColorIds,
  entryId: InventoryEntryId,
): boolean {
  return excluded[entryId] !== true;
}

/**
 * The inventory entries a mapping run may choose from.
 *
 * This is the single answer two consumers read — ImageMapPanel, to decide
 * whether Map Colors has anything to work with, and startColorMapping, which
 * hands the result to the metric's prepare(). Working it out in one place is
 * what stops a greyed-out button and an empty run disagreeing about why.
 *
 * It starts from the colours usable on the element at all — active in the
 * build (`activeColorIds`), and in its `formFactor` (colorableInventoryEntries)
 * — and only then applies the user's Use Colors choice, so a run over a Lion
 * field can only ever pick Lion colours. The metrics' prepare() filters nothing
 * further (bar Greyscale's own rule), so a palette that looks non-empty here
 * comes out non-empty there.
 */
export function imageMapPaletteEntries(
  entries: readonly InventoryEntry[],
  formFactor: FormFactorId,
  activeColorIds: readonly number[],
  scope: ImageMapColorScope,
  excluded: ImageMapExcludedColorIds,
): InventoryEntry[] {
  return colorableInventoryEntries(entries, formFactor, activeColorIds).filter(
    (entry) => scope === "all" || isImageMapColorPicked(excluded, entry.id),
  );
}