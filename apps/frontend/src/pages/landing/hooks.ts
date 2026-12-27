import { useEffect, useRef, useState } from "react";

/** 요소의 실제 렌더 폭 — SVG 글자를 화면 픽셀 기준으로 맞출 때 쓴다. ResizeObserver 가 없는 곳(테스트의 jsdom)에선 fallback 그대로 */
export const useElementWidth = <T extends Element>(fallback: number) => {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (next > 0) setWidth(next);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
};

/** .lh-reveal 요소가 화면에 들어오면 한 번만 .is-in 을 붙인다. 움직임 줄이기 · IntersectionObserver 없음(jsdom)이면 바로 다 보인다.
 *  ⚠ .lh-reveal 을 단 요소의 className 은 렌더마다 바뀌지 않게 둔다 — React 가 className 을 다시 쓰면 붙인 is-in 이 지워져 투명해진다. */
export const useReveal = (): void => {
  useEffect(() => {
    const targets = Array.from(document.querySelectorAll<HTMLElement>(".lh-reveal"));
    const reduceMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || typeof IntersectionObserver === "undefined") {
      targets.forEach((el) => el.classList.add("is-in"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        observer.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.12 });
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
};

/** 화면 위 1/3 지점을 지나고 있는 절의 id */
export const useScrollSpy = (ids: readonly string[]): string | null => {
  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    const update = () => {
      const probe = window.innerHeight * 0.33;
      let current: string | null = null;
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= probe) current = id;
      }
      setActiveId(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [ids]);
  return activeId;
};

export const useScrolledPast = (offset: number): boolean => {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const update = () => setPast(window.scrollY > offset);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [offset]);
  return past;
};
