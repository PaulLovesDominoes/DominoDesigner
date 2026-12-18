/**
 * The app's database in the browser: IndexedDB, the browser's built-in store
 * for structured data, which keeps it on the user's own computer from one visit
 * to the next. Nothing goes to a server.
 *
 * IndexedDB holds **object stores**, each a collection of records looked up by
 * a key, rather than tables. Changes are made inside a **transaction**, which
 * either completes entirely or not at all — so a save that touches several
 * stores can never leave them out of step. It is reached through the `idb`
 * package, which turns IndexedDB's callback-based interface into promises.
 *
 * The layout is described in notes/Build Model Format.md, §10. A build is split
 * into one small record for the build, one per element and one per element's
 * colors, so autosave rewrites only what changed (build-model/storage/).
 */

import { openDB, type DBSchema, type IDBPDatabase } from "idb";

import type {
  BuildRecord,
  ColorsRecord,
  ElementRecord,
} from "../build-designer/build-model/storage/buildRecords";
import type { InventoryRecord } from "../domino-inventory/inventoryStorage";
import type { SettingsRecord } from "../settings/settingsStorage";

const DATABASE_NAME = "domino-designer";

/**
 * The layout's version: IndexedDB's own version number for the database,
 * raised whenever a store is added or what a record holds changes. Opening an
 * older database runs `upgrade` below, which brings it up to this version.
 *
 * The browser keeps the number with the database, and it can only go up: a
 * database left at a higher version by a later release can't be opened by this
 * one at all (see openDatabase).
 */
const DATABASE_VERSION = 1;

/**
 * Every object store, with the type of its keys and records, so `idb` can check
 * each read and write.
 *
 * An element's and its colors' keys are pairs, `[designId, elementId]`. Pairs
 * sort by their first value and then their second, so every record of one
 * build sits together, and can be read or deleted as one range
 * (`buildKeyRange`).
 */
export interface DominoDesignerDatabaseSchema extends DBSchema {
  builds: { key: string; value: BuildRecord };
  elements: { key: [string, string]; value: ElementRecord };
  colors: { key: [string, string]; value: ColorsRecord };
  inventory: { key: string; value: InventoryRecord };
  settings: { key: string; value: SettingsRecord };
}

export type DominoDesignerDatabase = IDBPDatabase<DominoDesignerDatabaseSchema>;

// The open database, once openDatabase has succeeded; null before then, and
// for the whole session if it couldn't be opened.
let openedDatabase: DominoDesignerDatabase | null = null;

/**
 * How opening the database went:
 * - "opened": getDatabase() now returns it;
 * - "unavailable": the browser won't open it — storage switched off, or an old
 *   private-browsing mode — and the app runs without saving;
 * - "newerVersion": the database was left at a higher version than
 *   DATABASE_VERSION by a later release of the app. Reading it could misread
 *   records whose layout this release doesn't know, and writing could damage
 *   them, so the app doesn't run at all (storage/NewerDatabaseVersion.tsx).
 */
export type DatabaseOpenResult = "opened" | "unavailable" | "newerVersion";

/**
 * Opens the database, creating or upgrading it as needed. Called once at
 * startup (main.tsx).
 */
export async function openDatabase(): Promise<DatabaseOpenResult> {
  try {
    openedDatabase = await openDB<DominoDesignerDatabaseSchema>(DATABASE_NAME, DATABASE_VERSION, {
      upgrade(database, oldVersion) {
        // One step per version, in order, each bringing the layout up from the
        // version before. `oldVersion` is 0 for a database that didn't exist.
        if (oldVersion < 1) {
          database.createObjectStore("builds", { keyPath: "designId" });
          database.createObjectStore("elements", { keyPath: ["designId", "elementId"] });
          database.createObjectStore("colors", { keyPath: ["designId", "elementId"] });
          // These two are keyed from outside rather than by a field of the record.
          database.createObjectStore("inventory");
          database.createObjectStore("settings");
        }
      },
    });
    return "opened";
  } catch (error) {
    // The browser refuses to open a database at a lower version than it has
    // stored, with this error, and leaves the database untouched.
    if (error instanceof DOMException && error.name === "VersionError") {
      console.error("The browser database is newer than this version of the app supports.", error);
      return "newerVersion";
    }
    console.error("Couldn't open the browser database; nothing will be saved.", error);
    return "unavailable";
  }
}

/** The open database, or null if there is none (see openDatabase). */
export function getDatabase(): DominoDesignerDatabase | null {
  return openedDatabase;
}

/**
 * The range of `[designId, elementId]` keys belonging to one build: from the
 * pair holding just the build's id (which sorts before every pair that adds an
 * element id) to the pair adding an empty list (IndexedDB sorts a list after
 * every string, so after every element id).
 */
export function buildKeyRange(designId: string): IDBKeyRange {
  return IDBKeyRange.bound([designId], [designId, []]);
}

/**
 * Asks the browser to keep this site's storage rather than clearing it when
 * space runs low (or, in Safari, after a week without a visit). The browser
 * decides; some grant it silently, some only for a site the user visits often.
 */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    // Nothing to do: the data is still saved, just not promised to be kept.
  }
}

/** Whether an error from a write means the browser's storage for this site is full. */
export function isStorageFullError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "QuotaExceededError";
}
