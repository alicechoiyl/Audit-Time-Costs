import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';

const SCROLL_THRESHOLD_PX = 300;

export const ScrollToTopButton: React.FC = () => {
  const [isVisible, setIsVisible] = useState(false);
  const activeScrollElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const getWindowScrollTop = () =>
      window.scrollY ||
      document.documentElement?.scrollTop ||
      document.body?.scrollTop ||
      0;

    const getMainScrollTop = () => {
      const mainEl = document.querySelector('main');
      return mainEl ? mainEl.scrollTop : 0;
    };

    const handleScroll = (event?: Event) => {
      let containerTop = getMainScrollTop();
      const target = event?.target;

      if (
        target instanceof HTMLElement &&
        target !== document.documentElement &&
        target !== document.body &&
        target.clientHeight >= 300 &&
        target.scrollHeight > target.clientHeight + 100
      ) {
        if (target.scrollTop > 0) {
          activeScrollElRef.current = target;
        }
        containerTop = Math.max(containerTop, target.scrollTop);
      } else if (activeScrollElRef.current) {
        if (document.contains(activeScrollElRef.current)) {
          containerTop = Math.max(containerTop, activeScrollElRef.current.scrollTop);
        } else {
          activeScrollElRef.current = null;
        }
      }

      const maxScroll = Math.max(getWindowScrollTop(), containerTop);
      setIsVisible(maxScroll > SCROLL_THRESHOLD_PX);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, []);

  const handleScrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.documentElement?.scrollTo({ top: 0, behavior: 'smooth' });
    const mainEl = document.querySelector('main');
    if (mainEl && mainEl.scrollTop > 0) {
      mainEl.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (
      activeScrollElRef.current &&
      document.contains(activeScrollElRef.current) &&
      activeScrollElRef.current.scrollTop > 0
    ) {
      activeScrollElRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div
      className={`no-print fixed bottom-6 right-6 z-50 transition-all duration-200 ${
        isVisible
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-3 pointer-events-none'
      }`}
    >
      <button
        type="button"
        onClick={handleScrollToTop}
        title="Scroll to Top"
        aria-label="Scroll to Top"
        tabIndex={isVisible ? 0 : -1}
        className="group relative flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-[#303841] text-white shadow-lg shadow-[#303841]/25 transition-all duration-200 hover:bg-[#FF5722] hover:shadow-xl hover:shadow-[#FF5722]/30 active:scale-95 focus:outline-none focus:ring-2 focus:ring-[#FF5722]/60 focus:ring-offset-2"
      >
        <ArrowUp className="h-5 w-5 transition-transform duration-200 group-hover:-translate-y-0.5" />
        <span className="pointer-events-none absolute right-full mr-2.5 whitespace-nowrap rounded bg-[#303841] px-2.5 py-1 text-[11px] font-semibold text-white opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100">
          Scroll to Top
        </span>
      </button>
    </div>
  );
};
