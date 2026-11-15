import "@fontsource/inter/400.css";
import "@fontsource/inter/cyrillic-400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/cyrillic-500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/cyrillic-600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/cyrillic-700.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/app.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
