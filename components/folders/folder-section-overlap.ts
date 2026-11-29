"use client";

import { useEffect, useLayoutEffect, type RefObject } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Scroll-scrubbed overlapping curtain transition from the preceding section
 * (`#studies` / `.carousel-section`) into `#work` (`.folder-section`).
 *
 * Pins the preceding section with `pinSpacing: false` while `#work` (led by its
 * full-width `.folder-section-image` panel) rises from below the viewport
 * (`100vh -> 0vh`) in natural document flow, progressively covering `#studies`
 * before continuing seamlessly into `.folder-section-grid`.
 */
export function useFolderSectionOverlap(
  previousSectionRef: RefObject<HTMLElement | null>,
  folderSectionRef: RefObject<HTMLElement | null>,
): void {
  useIsomorphicLayoutEffect(() => {
    const previousEl = previousSectionRef.current;
    const folderEl = folderSectionRef.current;
    if (!previousEl || !folderEl) return;

    const carouselStage =
      previousEl.querySelector<HTMLElement>(".carousel-stage");
    const imageInner = folderEl.querySelector<HTMLElement>(
      ".folder-section-image-inner",
    );
    const targets = [carouselStage, imageInner].filter(
      (el): el is HTMLElement => el !== null,
    );

    const clearTargetStyles = () => {
      targets.forEach((el) => {
        el.style.removeProperty("transform");
        el.style.removeProperty("will-change");
      });
    };

    const mm = gsap.matchMedia();

    mm.add(
      {
        isDesktop:
          "(min-width: 768px) and (prefers-reduced-motion: no-preference)",
        isMobile:
          "(max-width: 767px) and (prefers-reduced-motion: no-preference)",
      },
      (context) => {
        const isDesktop = Boolean(context.conditions?.isDesktop);
        const stageParallaxPct = isDesktop ? 8 : 4;
        const imageParallaxPct = isDesktop ? 5 : 3;
        const imageStartScale = isDesktop ? 1.06 : 1.03;

        const tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: previousEl,
            endTrigger: folderEl,
            start: "bottom bottom",
            end: "top top",
            pin: true,
            pinSpacing: false,
            scrub: true,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            refreshPriority: 0,
            onToggle: (self) => {
              const value = self.isActive ? "transform" : "auto";
              targets.forEach((el) => {
                el.style.willChange = value;
              });
            },
          },
        });

        if (carouselStage) {
          tl.fromTo(
            carouselStage,
            { yPercent: 0, force3D: true },
            { yPercent: -stageParallaxPct, force3D: true, duration: 1 },
            0,
          );
        }

        if (imageInner) {
          tl.fromTo(
            imageInner,
            { yPercent: -imageParallaxPct, scale: imageStartScale, force3D: true },
            { yPercent: 0, scale: 1, force3D: true, duration: 1 },
            0,
          );
        }

        return () => {
          clearTargetStyles();
        };
      },
    );

    ScrollTrigger.sort();
    ScrollTrigger.refresh();

    return () => {
      mm.revert();
      clearTargetStyles();
    };
  }, [previousSectionRef, folderSectionRef]);
}
