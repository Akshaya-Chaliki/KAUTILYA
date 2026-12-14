import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/fonts.css";
import App from "./App";
import { BankPortal } from "./components/freeze/BankPortal";
import { ThemeProvider } from "./lib/theme";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider>
      {location.hash.startsWith("#bank/") ? <BankPortal token={location.hash.slice(6)} /> : <App />}
    </ThemeProvider>
  </React.StrictMode>
);
