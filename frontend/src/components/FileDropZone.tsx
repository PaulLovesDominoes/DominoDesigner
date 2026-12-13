import { useState, type ReactNode } from "react";
import { RiUpload2Line } from "@remixicon/react";

import { isFileDrag } from "../utils/fileDrop";
import styles from "./FileDropZone.module.css";

interface Props {
  /** Whether a dropped file is taken now; when false, a drag over this area is ignored. */
  enabled: boolean;
  /** What the overlay says while a file is dragged over, e.g. "Drop to import". */
  dropLabel: string;
  onFilesDropped: (droppedFiles: FileList) => void;
  /** The element's own class, for its layout. */
  className?: string;
  children: ReactNode;
}

/**
 * An area files from the computer can be dropped on. While a file is dragged
 * over it, an overlay covering the whole area says what dropping will do.
 *
 * Once a drag enters, the overlay takes it over. Being one element with
 * nothing inside it that the pointer can land on (see its CSS), it hears
 * "left" only when the drag really leaves the area — the area's own contents
 * would each report the pointer leaving as it crossed them, and the highlight
 * would flicker.
 *
 * A drop anywhere that isn't a drop zone is stopped by utils/fileDrop.ts's
 * guard, so a stray file never opens in the tab over the app.
 */
export default function FileDropZone({ enabled, dropLabel, onFilesDropped, className, children }: Props) {
  // Whether a file is being dragged over the area right now.
  const [fileDraggedOver, setFileDraggedOver] = useState(false);

  return (
    <div
      className={className ? `${styles.zone} ${className}` : styles.zone}
      onDragEnter={(dragEvent) => {
        if (enabled && isFileDrag(dragEvent.dataTransfer)) setFileDraggedOver(true);
      }}
    >
      {fileDraggedOver && enabled && (
        <div
          className={styles.dropOverlay}
          onDragOver={(dragEvent) => {
            // Tells the browser a drop is allowed here, with the "copy" cursor.
            dragEvent.preventDefault();
            dragEvent.dataTransfer.dropEffect = "copy";
          }}
          onDragLeave={() => setFileDraggedOver(false)}
          onDrop={(dropEvent) => {
            // Stops the browser opening the file itself.
            dropEvent.preventDefault();
            setFileDraggedOver(false);
            onFilesDropped(dropEvent.dataTransfer.files);
          }}
        >
          <RiUpload2Line size={32} />
          {dropLabel}
        </div>
      )}
      {children}
    </div>
  );
}
