import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { boot } from "./lib/store";
import { App } from "./ui/app";

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

boot().then(() => {
  createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
});
