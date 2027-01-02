import "./ui/styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./ui/App";

// A file or link dropped on the window would open in place of the app. Only the timeline takes drops, and it says so itself.
window.addEventListener("dragover", (e) => { if (!e.defaultPrevented) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "none"; } });
window.addEventListener("drop", (e) => e.preventDefault());

createRoot(document.getElementById("root")!).render(<App />);
