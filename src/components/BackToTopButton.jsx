import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";

/**
 * Floating "Back to Top" button that appears after scrolling down long tables or portal pages.
 */
export default function BackToTopButton({ threshold = 260 }) {
  const [visible, setVisible] = useState(false);
  const lastScrollTargetRef = useRef(null);

  useEffect(() => {
    function getWindowScrollTop() {
      return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
    }

    function onScroll(event) {
      const target = event?.target;
      if (target && target !== document && target !== window && typeof target.scrollTop === "number") {
        if (target.scrollTop > threshold) {
          lastScrollTargetRef.current = target;
          setVisible(true);
          return;
        }
      }
      const winTop = getWindowScrollTop();
      if (winTop > threshold) {
        lastScrollTargetRef.current = null;
        setVisible(true);
        return;
      }
      const tracked = lastScrollTargetRef.current;
      setVisible(Boolean(tracked && tracked.scrollTop > threshold));
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    onScroll();

    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [threshold]);

  if (!visible) return null;

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
    const tracked = lastScrollTargetRef.current;
    if (tracked && typeof tracked.scrollTo === "function") {
      tracked.scrollTo({ top: 0, behavior: "smooth" });
    }
    const scrollableParents = document.querySelectorAll(".main, .content, .table-wrap, .table-scroll");
    scrollableParents.forEach((el) => {
      if (el.scrollTop > 0) el.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="Back to top"
      title="Back to top"
      className="fixed bottom-20 right-5 z-40 inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-700 shadow-lg backdrop-blur transition-all hover:-translate-y-0.5 hover:border-indigo-400 hover:bg-indigo-600 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-100 dark:hover:border-indigo-400 dark:hover:bg-indigo-600"
    >
      <ArrowUp size={18} />
    </button>
  );
}
