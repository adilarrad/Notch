import { createRoot } from "react-dom/client";
import "../../styles/global.css";
import { StickyNoteWindow } from "./StickyNoteWindow";

// Only the note editor is mounted here. No notch services or background polling.
window.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());
window.addEventListener("keydown", (e) => {
  if (["F5", "F7", "F12"].includes(e.key) || (e.ctrlKey && ["r", "p", "j", "u", "s"].includes(e.key.toLowerCase()))) e.preventDefault();
});
createRoot(document.getElementById("root")!).render(<StickyNoteWindow />);
