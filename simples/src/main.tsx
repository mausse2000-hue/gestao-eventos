import { createRoot } from "react-dom/client";
import "../../app/src/styles.css";
import { boot } from "./store";
import { App } from "./App";

if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("./sw.js").catch(() => {});
boot().then(() => createRoot(document.getElementById("root")!).render(<App />));
