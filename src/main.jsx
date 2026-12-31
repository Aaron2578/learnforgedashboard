import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import AuthGate from "./portal/AuthGate.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import ToastPopup from "./components/ToastPopup.jsx";
import GlobalSavingOverlay from "./components/SavingOverlay.jsx";
import InstallAppBanner from "./components/InstallAppBanner.jsx";
import { initPwaLifecycle } from "./lib/pwaInstall.js";
import "./tailwind.css";

initPwaLifecycle();

function RequiredFieldPopup() {
  const [message, setMessage] = useState("");

  useEffect(() => {
    let validationHandled = false;
    function handleInvalid(event) {
      event.preventDefault();
      if (validationHandled) return;
      validationHandled = true;

      const field = event.target;
      const label = field.labels?.[0]?.textContent?.trim().replace(/\s+/g, " ");
      setMessage(label
        ? `The ${label} field is missing or invalid. Please check it and try again.`
        : "Some required information is missing or invalid. Please complete the highlighted field and try again.");
      window.setTimeout(() => {
        validationHandled = false;
      }, 0);
    }

    document.addEventListener("invalid", handleInvalid, true);
    return () => document.removeEventListener("invalid", handleInvalid, true);
  }, []);

  return <ToastPopup message={message} onDismiss={() => setMessage("")} />;
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <ErrorBoundary fallbackTitle="Application Error">
      <>
        <AuthGate />
        <RequiredFieldPopup />
        <GlobalSavingOverlay />
        <InstallAppBanner />
      </>
    </ErrorBoundary>
  </StrictMode>,
);
