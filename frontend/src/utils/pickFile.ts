/**
 * Asks the user for a file, resolving to the one they chose, or null if the
 * picker closed without one.
 *
 * The mechanism is a file input that never joins the page: clicking one from
 * code opens the browser's picker, and its `change` event says what was chosen.
 * Like a download, a browser only allows this from inside a click the user made,
 * so call it straight from one.
 *
 * Some browsers fire no event at all when the picker is dismissed, so a
 * cancelled pick may leave this promise waiting forever, and the input to be
 * thrown away by the browser. Nothing is waiting on it but the caller, which
 * does nothing on null anyway.
 *
 * There is no server involved — the FastAPI app only serves the built frontend —
 * so "uploading" anywhere in this app means reading the file into memory in this
 * tab.
 *
 * `accept` is the input's own list of file name endings and types, which the
 * picker uses to filter what it shows. It is only a filter, not a check: a file
 * can still have any name and any content.
 */
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null));
    input.click();
  });
}
