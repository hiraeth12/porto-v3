"use client";

import * as React from "react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import {
  FAN_HEADROOM,
  clamp,
  computeStackBounds,
  createFolderSwapEngine,
  type Settings,
  type SwapApi,
} from "./folder-swap-engine";

export interface FolderCardSwapItem {
  id: string;
  label: string;
  description?: string;
  itemCount?: number;
}

export interface FolderCardSwapHandle {
  next: () => void;
  prev: () => void;
  goToFolder: (index: number) => void;
}

export interface FolderCardSwapRenderContext {
  index: number;
  isFront: boolean;
  stackPosition: number;
}

export interface FolderCardSwapProps<T extends FolderCardSwapItem> {
  items: readonly T[];
  renderFolder: (item: T, context: FolderCardSwapRenderContext) => React.ReactNode;
  width?: number;
  height?: number;
  cardDistance?: number;
  verticalDistance?: number;
  depth?: number;
  skewAmount?: number;
  visibleCards?: number;
  autoplay?: boolean;
  delay?: number;
  pauseOnHover?: boolean;
  draggable?: boolean;
  speed?: number;
  bounce?: number;
  parallax?: number;
  hoverSpread?: number;
  dim?: number;
  activeFolderOpen?: boolean;
  onChange?: (frontIndex: number, item: T) => void;
  onEnterFront?: (frontIndex: number, item: T, triggerEl: HTMLElement | null) => void;
  className?: string;
}

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface FolderSlotProps<T extends FolderCardSwapItem> {
  item: T;
  index: number;
  stackPosition: number;
  reduceMotion: boolean;
  renderFolder: FolderCardSwapProps<T>["renderFolder"];
  registerSlot: (index: number, node: HTMLDivElement | null) => void;
  registerShell: (index: number, node: HTMLDivElement | null) => void;
  registerShade: (index: number, node: HTMLSpanElement | null) => void;
  onBringToFront: (index: number) => void;
}

function FolderSlot<T extends FolderCardSwapItem>({
  item,
  index,
  stackPosition,
  reduceMotion,
  renderFolder,
  registerSlot,
  registerShell,
  registerShade,
  onBringToFront,
}: FolderSlotProps<T>) {
  const isFront = stackPosition === 0;

  return (
    <div
      ref={(node) => registerSlot(index, node)}
      className="fcs-slot"
      data-swap-index={index}
      data-front={isFront ? "" : undefined}
      role="group"
      aria-label={item.label}
    >
      <m.div
        className="fcs-slot-entrance"
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{
          duration: reduceMotion ? 0.15 : 0.55,
          delay: reduceMotion ? 0 : index * 0.1,
          ease: EASE_OUT,
        }}
      >
        <div
          ref={(node) => registerShell(index, node)}
          className="fcs-folder-shell"
          data-active={isFront ? "true" : "false"}
        >
          {renderFolder(item, { index, isFront, stackPosition })}
        </div>

        {!isFront ? (
          <button
            type="button"
            className="fcs-back-hit"
            aria-label={`Bring ${item.label} folder to front`}
            onClick={(e) => {
              e.stopPropagation();
              onBringToFront(index);
            }}
          />
        ) : null}

        <span
          ref={(node) => registerShade(index, node)}
          className="fcs-shade"
          aria-hidden="true"
        />
      </m.div>
    </div>
  );
}

interface UseFolderDeckParams<T extends FolderCardSwapItem> {
  items: readonly T[];
  cardWidth: number;
  cardHeight: number;
  cardDistance: number;
  verticalDistance: number;
  depth: number;
  skewAmount: number;
  visible: number;
  autoplay: boolean;
  delay: number;
  pauseOnHover: boolean;
  draggable: boolean;
  speed: number;
  bounce: number;
  parallax: number;
  hoverSpread: number;
  dim: number;
  activeFolderOpen: boolean;
  reduceMotion: boolean;
  onChange?: (frontIndex: number, item: T) => void;
  ref: React.ForwardedRef<FolderCardSwapHandle>;
}

function useFolderDeck<T extends FolderCardSwapItem>({
  items,
  cardWidth,
  cardHeight,
  cardDistance,
  verticalDistance,
  depth,
  skewAmount,
  visible,
  autoplay,
  delay,
  pauseOnHover,
  draggable,
  speed,
  bounce,
  parallax,
  hoverSpread,
  dim,
  activeFolderOpen,
  reduceMotion,
  onChange,
  ref,
}: UseFolderDeckParams<T>) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const slotRefs = React.useRef<(HTMLDivElement | null)[]>([]);
  const shadeRefs = React.useRef<(HTMLSpanElement | null)[]>([]);
  const shellRefs = React.useRef<(HTMLDivElement | null)[]>([]);
  const apiRef = React.useRef<SwapApi | null>(null);
  const onChangeRef = React.useRef(onChange);
  const itemsRef = React.useRef(items);

  const count = items.length;
  const [orderState, setOrderState] = React.useState<number[]>(() =>
    items.map((_, index) => index),
  );

  const bounds = React.useMemo(
    () =>
      computeStackBounds({
        width: cardWidth,
        height: cardHeight,
        cardDistance,
        verticalDistance,
        depth: Math.max(0, depth),
        skewAmount,
        visible,
        hoverSpread,
        headroom: FAN_HEADROOM,
      }),
    [cardWidth, cardHeight, cardDistance, verticalDistance, depth, skewAmount, visible, hoverSpread],
  );

  const settingsRef = React.useRef<Settings>({
    width: cardWidth,
    height: cardHeight,
    dx: cardDistance,
    dy: verticalDistance,
    dz: Math.max(0, depth),
    skew: skewAmount,
    visible,
    delay,
    autoplay,
    pauseOnHover,
    draggable,
    speed: clamp(speed, 0.1, 4),
    bounce: clamp(bounce, 0, 1),
    parallax: clamp(parallax, 0, 1),
    hoverSpread: Math.max(0, hoverSpread),
    dim: clamp(dim, 0, 1),
    activeFolderOpen,
    bounds,
  });

  React.useLayoutEffect(() => {
    onChangeRef.current = onChange;
    itemsRef.current = items;
    settingsRef.current = {
      width: cardWidth,
      height: cardHeight,
      dx: cardDistance,
      dy: verticalDistance,
      dz: Math.max(0, depth),
      skew: skewAmount,
      visible,
      delay,
      autoplay,
      pauseOnHover,
      draggable,
      speed: clamp(speed, 0.1, 4),
      bounce: clamp(bounce, 0, 1),
      parallax: clamp(parallax, 0, 1),
      hoverSpread: Math.max(0, hoverSpread),
      dim: clamp(dim, 0, 1),
      activeFolderOpen,
      bounds,
    };
    apiRef.current?.refresh();
  });

  // Keep non-front folder DOM subtrees inert so keyboard Tab and screen readers
  // only enter the active front folder's internal sheets and menu.
  React.useLayoutEffect(() => {
    const frontIdx = orderState[0] ?? 0;
    shellRefs.current.forEach((shell, idx) => {
      if (!shell) return;
      shell.toggleAttribute("inert", idx !== frontIdx);
    });
  }, [orderState]);

  React.useImperativeHandle(
    ref,
    () => ({
      next: () => apiRef.current?.next(),
      prev: () => apiRef.current?.prev(),
      goToFolder: (index: number) => apiRef.current?.goToIndex(index),
    }),
    [],
  );

  React.useLayoutEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    if (!root || !stage || !count) return undefined;

    const engine = createFolderSwapEngine({
      root,
      stage,
      count,
      slots: slotRefs,
      shades: shadeRefs,
      settings: settingsRef,
      reduceMotionPreferred: reduceMotion,
      onOrderChange: (order) => {
        setOrderState(order);
        const frontIdx = order[0];
        const currentItems = itemsRef.current;
        if (frontIdx !== undefined && currentItems[frontIdx]) {
          onChangeRef.current?.(frontIdx, currentItems[frontIdx]);
        }
      },
    });
    apiRef.current = engine.api;

    return () => {
      engine.destroy();
      apiRef.current = null;
    };
  }, [count, reduceMotion]);

  const registerSlot = React.useCallback((index: number, node: HTMLDivElement | null) => {
    slotRefs.current[index] = node;
  }, []);
  const registerShell = React.useCallback((index: number, node: HTMLDivElement | null) => {
    shellRefs.current[index] = node;
  }, []);
  const registerShade = React.useCallback((index: number, node: HTMLSpanElement | null) => {
    shadeRefs.current[index] = node;
  }, []);
  const bringToFront = React.useCallback((index: number) => {
    apiRef.current?.goToIndex(index);
  }, []);

  return {
    rootRef,
    stageRef,
    apiRef,
    orderState,
    bounds,
    registerSlot,
    registerShell,
    registerShade,
    bringToFront,
  };
}

function FolderCardSwapInner<T extends FolderCardSwapItem>(
  {
    items,
    renderFolder,
    width = 340,
    height = 326,
    cardDistance = 54,
    verticalDistance = 38,
    depth = 84,
    skewAmount = 3,
    visibleCards = 4,
    autoplay = false,
    delay = 4500,
    pauseOnHover = true,
    draggable = true,
    speed = 1,
    bounce = 0.35,
    parallax = 0.42,
    hoverSpread = 0,
    dim = 0.38,
    activeFolderOpen = false,
    onChange,
    onEnterFront,
    className = "",
  }: FolderCardSwapProps<T>,
  ref: React.ForwardedRef<FolderCardSwapHandle>,
) {
  const reduceMotion = Boolean(useReducedMotion());
  const count = items.length;
  const cardWidth = Math.max(200, Number(width) || 340);
  const cardHeight = Math.max(200, Number(height) || 326);
  // All 3 portfolio folders stay visible in the stack (up to 4 max if extended).
  const visible = clamp(Math.round(visibleCards), 1, Math.max(1, count));

  const {
    rootRef,
    stageRef,
    apiRef,
    orderState,
    bounds,
    registerSlot,
    registerShell,
    registerShade,
    bringToFront,
  } = useFolderDeck({
    items,
    cardWidth,
    cardHeight,
    cardDistance,
    verticalDistance,
    depth,
    skewAmount,
    visible,
    autoplay,
    delay,
    pauseOnHover,
    draggable,
    speed,
    bounce,
    parallax,
    hoverSpread,
    dim,
    activeFolderOpen,
    reduceMotion,
    onChange,
    ref,
  });

  const frontIndex = orderState[0] ?? 0;
  const frontItem = items[frontIndex] ?? items[0];

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      // Allow internal menu arrow navigation when a folder's "more" menu has focus
      if ((event.target as Element | null)?.closest?.(".gf-menu")) return;
      event.preventDefault();
      apiRef.current?.next();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      if ((event.target as Element | null)?.closest?.(".gf-menu")) return;
      event.preventDefault();
      apiRef.current?.prev();
    } else if (event.key === "Enter" && event.target === event.currentTarget) {
      event.preventDefault();
      if (frontItem) {
        onEnterFront?.(frontIndex, frontItem, rootRef.current);
      }
    }
  };

  const rootStyle = {
    "--fcs-w": `${cardWidth}px`,
    "--fcs-h": `${cardHeight}px`,
    "--fcs-ox": `${bounds.originX}px`,
    "--fcs-oy": `${bounds.originY}px`,
    "--fcs-stage-w": `${bounds.width}px`,
    "--fcs-stage-h": `${bounds.height}px`,
    "--fcs-ratio": `${bounds.width} / ${bounds.height}`,
  } as React.CSSProperties;

  return (
    <m.div
      className={`fcs-wrapper ${className}`.trim()}
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{
        duration: reduceMotion ? 0.15 : 0.6,
        ease: EASE_OUT,
      }}
    >
      <div
        ref={rootRef}
        className="fcs-root"
        style={rootStyle}
        tabIndex={0}
        role="region"
        aria-roledescription="carousel"
        aria-label="Portfolio folders stack"
        onKeyDown={handleKeyDown}
      >
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {frontItem
            ? `${frontItem.label} folder at front, ${orderState.indexOf(frontIndex) + 1} of ${count}`
            : ""}
        </span>

        <div className="fcs-sizer" aria-hidden="true">
          <span className="fcs-sizer-box" />
        </div>

        <div ref={stageRef} className="fcs-stage">
          {items.map((item, index) => (
            <FolderSlot
              key={item.id}
              item={item}
              index={index}
              stackPosition={Math.max(0, orderState.indexOf(index))}
              reduceMotion={reduceMotion}
              renderFolder={renderFolder}
              registerSlot={registerSlot}
              registerShell={registerShell}
              registerShade={registerShade}
              onBringToFront={bringToFront}
            />
          ))}
        </div>
      </div>

      {/* <div className="fcs-controls" role="group" aria-label="Folder stack controls">
        <button
          type="button"
          className="fcs-nav-btn"
          aria-label="Previous folder"
          onClick={() => apiRef.current?.prev()}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>

        <div className="fcs-pills" role="tablist" aria-label="Select active folder">
          {items.map((item, idx) => {
            const active = idx === frontIndex;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Show ${item.label} folder`}
                className={`fcs-pill${active ? " fcs-pill--active" : ""}`}
                onClick={() => {
                  if (!active) apiRef.current?.goToIndex(idx);
                }}
              >
                <span className="fcs-pill-label">{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="fcs-nav-btn"
          aria-label="Next folder"
          onClick={() => apiRef.current?.next()}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div> */}
    </m.div>
  );
}

const FolderCardSwap = React.forwardRef(FolderCardSwapInner) as <
  T extends FolderCardSwapItem,
>(
  props: FolderCardSwapProps<T> & { ref?: React.ForwardedRef<FolderCardSwapHandle> },
) => React.ReactElement;

export default FolderCardSwap;
