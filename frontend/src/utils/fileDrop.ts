/**
 * Dropping files from the computer onto the page.
 *
 * A drag carries a `DataTransfer`: the browser's record of what is being
 * dragged. While the drag is under way it says only what *kinds* of thing are
 * coming ("Files" for files from the computer), never their names or contents;
 * those are readable only once the file is dropped.
 */

/** Whether a drag is carrying files from the computer, rather than, say, selected text. */
export function isFileDrag(dataTransfer: DataTransfer | null): boolean {
  return dataTransfer?.types.includes("Files") ?? false;
}

/**
 * Stops a file dropped anywhere that doesn't take it from replacing the app.
 * A browser's default for a dropped file is to open it in the tab, which would
 * throw away the build on screen, unsaved.
 *
 * Listens on the whole window, which hears every drag event after the page's
 * own handlers have (the event travels up from where it happened). A handler
 * that takes the file has already called `preventDefault()` — the browser's
 * way of being told "a drop is allowed here" — so this leaves those alone.
 * Everywhere else it shows the "no drop" cursor, and cancels the drop.
 *
 * Call once, before the first render.
 */
export function initFileDropGuard(): void {
  window.addEventListener("dragover", (dragEvent) => {
    if (dragEvent.defaultPrevented || !isFileDrag(dragEvent.dataTransfer)) return;
    // Cancelling the default here is what makes the browser send a `drop`
    // event to cancel below, rather than opening the file itself.
    dragEvent.preventDefault();
    dragEvent.dataTransfer!.dropEffect = "none";
  });
  window.addEventListener("drop", (dropEvent) => {
    if (dropEvent.defaultPrevented || !isFileDrag(dropEvent.dataTransfer)) return;
    dropEvent.preventDefault();
  });
}
