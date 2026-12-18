import { useState } from "react";
import { RiUserLine } from "@remixicon/react";

import { useStore } from "../store";
import styles from "./YourNameField.module.css";

/** What the field shows, dimmed, while no name is set. */
const NO_NAME_YET = "Your Name";

/**
 * The user's name, with a headshot icon after it, in the title bar on Home
 * (TitleBar.tsx). Exports credit the user's own builds and elements to it
 * (settings/appStoreSlice.ts says how).
 *
 * Renamed in place, as the build's name is (BuildNameField.tsx): clicking the
 * name or the icon turns the name into a text box, Enter or clicking away
 * keeps the edit, and Escape abandons it.
 */
export default function YourNameField() {
  const yourName = useStore((s) => s.yourName);
  const setYourName = useStore((s) => s.setYourName);
  // What is being typed, or null when the name isn't being edited.
  const [draft, setDraft] = useState<string | null>(null);

  const startEditing = () => setDraft(yourName);
  const finish = (keep: boolean) => {
    if (keep && draft !== null) setYourName(draft);
    setDraft(null);
  };

  return (
    <div className={styles.field}>
      {draft === null ? (
        <button
          className={`${styles.name} ${yourName ? "" : styles.noName}`}
          onClick={startEditing}
          title="Your name, credited in the builds and elements you export — click to change"
        >
          {yourName || NO_NAME_YET}
        </button>
      ) : (
        <input
          className={styles.input}
          value={draft}
          placeholder={NO_NAME_YET}
          autoFocus
          // Puts the whole name under the cursor, ready to be typed over.
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => finish(true)}
          onKeyDown={(e) => {
            // Kept from the window-level keyboard handlers behind this, so a
            // key typed into the name never acts on anything else.
            e.stopPropagation();
            if (e.key === "Enter") finish(true);
            else if (e.key === "Escape") finish(false);
          }}
          aria-label="Your name"
        />
      )}
      <button
        className={styles.icon}
        // Kept from taking the focus, so a click while the name is being
        // edited doesn't count as clicking away and end the edit.
        onMouseDown={(e) => e.preventDefault()}
        onClick={startEditing}
        title="Change your name"
        aria-label="Change your name"
      >
        <RiUserLine size={22} />
      </button>
    </div>
  );
}
