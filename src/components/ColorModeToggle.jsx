import { Moon, Sun } from "lucide-react";
import { useColorMode } from "../lib/colorMode.js";

export default function ColorModeToggle({ className = "", showLabel = false }) {
  const { isDark, toggleColorMode } = useColorMode();
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      className={`color-mode-toggle ${showLabel ? "with-label" : "icon-button"} ${className}`.trim()}
      onClick={toggleColorMode}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
    >
      {isDark ? <Sun size={16} /> : <Moon size={16} />}
      {showLabel && <span>{isDark ? "Light Mode" : "Dark Mode"}</span>}
    </button>
  );
}
