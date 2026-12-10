import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Icons: <i className="bi bi-geo-alt-fill" aria-hidden="true" />
import "bootstrap-icons/font/bootstrap-icons.css";
import "./style/main.css";

import App from "./App";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);