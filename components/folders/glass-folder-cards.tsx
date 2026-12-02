"use client"

import Image from "next/image"
import * as React from "react"
import {
  fanSlot,
  hashString,
  paintFolderArt,
  recipeOf,
  rng,
  type ArtPreset,
  type ArtRecipe,
  type FolderArt,
} from "./glass-folder-art"
import "./glass-folder-cards.css"

export type { ArtPreset, ArtRecipe, FolderArt }

/**
 * Glass Folder Cards - frosted 3D glass folder with stacked contents.
 */

export type FolderFile = {
  name: string
  /** A short second line: a size, a date, a kind. */
  meta?: string
  /** Makes the file a picture: a generated artwork... */
  art?: ArtPreset | ArtRecipe
  /** ...or an image of your own. Without either, the file is a sheet of paper. */
  image?: string
  /** Rendered as a link when the folder is open. */
  href?: string
  /** Optional explicit content kind ("pdf" | "image" | "project"). */
  kind?: "pdf" | "image" | "project"
  /** Optional slug reference when kind === "project". */
  projectSlug?: string
}

export type FolderMenuItem = {
  label: string
  onSelect?: () => void
  /** Drawn in red, for the one you would want to think twice about. */
  danger?: boolean
}

export type GlassFolderProps = {
  label?: string
  /** The second line. Defaults to the number of files, which rolls as you add. */
  meta?: string
  /** `light` is milk glass, `dark` is smoked glass. */
  tone?: "light" | "dark"
  /** What the back panel holds. A preset, your own recipe, or `none` for a plain frosted back. */
  art?: FolderArt
  /** A different arrangement of the same recipe. */
  seed?: number
  /** Your own picture for the back panel, instead of generated art. */
  image?: string
  /** The folder's contents. Read once; after that the folder owns the list. */
  files?: FolderFile[]
  /** `add` drops new files in, `more` opens a menu, `none` hides the key. */
  action?: "add" | "more" | "none"
  /** What `add` puts in the folder. Return nothing for an "Untitled" sheet. */
  onAdd?: (files: FolderFile[]) => FolderFile | void
  onFilesChange?: (files: FolderFile[]) => void
  /** Items for the `more` menu. An Open / Close item is always first. */
  menu?: FolderMenuItem[]
  /** Where the label sits on the front panel. */
  labelPlacement?: "bottom-left" | "top-left" | "top-right"
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  /** Called when a file is chosen while the folder is open. */
  onFileSelect?: (
    file: FolderFile,
    index: number,
    event: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>,
  ) => void
  /** Width in px. Everything else scales with it; the height is 0.96 * width. */
  width?: number
  /** Assemble itself the first time it scrolls into view. */
  appear?: boolean
  /** Delay before that entrance, in ms -- for staggering a row of folders. */
  appearDelay?: number
  /** Whether this folder is the active front card in a deck (disables background pointer tilt when false). */
  isInteractive?: boolean
  className?: string
  style?: React.CSSProperties
}

function scheduleIdle(cb: () => void, delayFallback = 120): () => void {
  if (typeof window === "undefined") return () => {}
  const ric = (
    window as Window & {
      requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
  ).requestIdleCallback
  const cic = (
    window as Window & {
      cancelIdleCallback?: (id: number) => void
    }
  ).cancelIdleCallback
  if (typeof ric === "function") {
    const id = ric(cb, { timeout: 600 })
    return () => cic?.(id)
  }
  const timer = window.setTimeout(cb, delayFallback)
  return () => window.clearTimeout(timer)
}

const ArtCanvas = React.memo(function ArtCanvas({
  art,
  seed,
  w,
  h,
  density,
  priority,
  deferIdle = false,
  className,
}: {
  art: ArtPreset | ArtRecipe
  seed: number
  w: number
  h: number
  density: number
  priority: number
  deferIdle?: boolean
  className?: string
}) {
  const ref = React.useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = React.useState(false)
  const recipe = recipeOf(art)
  const key = JSON.stringify(recipe)
  const pw = Math.round(w * density)
  const ph = Math.round(h * density)

  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    let live = true
    let io: IntersectionObserver | null = null
    let cancelIdle: (() => void) | null = null

    const runPaint = () => {
      paintFolderArt(JSON.parse(key) as ArtRecipe, seed, pw, ph, priority).then((src) => {
        const c = ref.current
        if (!live || !c) return
        if (c.width !== src.width) c.width = src.width
        if (c.height !== src.height) c.height = src.height
        c.getContext("2d")?.drawImage(src, 0, 0)
        setReady(true)
      })
    }

    const startPaint = () => {
      if (deferIdle) {
        cancelIdle = scheduleIdle(runPaint, 160)
      } else {
        runPaint()
      }
    }

    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            io?.disconnect()
            io = null
            startPaint()
          }
        },
        { rootMargin: "260px 0px" },
      )
      io.observe(el)
    } else {
      startPaint()
    }

    return () => {
      live = false
      io?.disconnect()
      cancelIdle?.()
    }
  }, [key, seed, pw, ph, priority, deferIdle])

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={className}
      data-ready={ready || undefined}
      style={{ width: w, height: h, maxWidth: "none" }}
    />
  )
})

// ---------------------------------------------------------------------------
// Geometry, in the folder's own units. The stage is drawn at 340 x 272 and
// scaled to `width`, so the shapes can be fixed paths.

const W = 340
const H = 272
const HEADROOM = 54
const FRONT_TOP = 74
const FRONT_H = H - FRONT_TOP
const SHEET_W = 272
const SHEET_H = 184

const BACK_PATH =
  "M0 56A22 22 0 0 1 22 34L146 34C170 34 172 0 198 0L318 0A22 22 0 0 1 340 22L340 250A22 22 0 0 1 318 272L22 272A22 22 0 0 1 0 250Z"
const FRONT_PATH =
  "M0 22A22 22 0 0 1 22 0L118 0C144 0 146 32 172 32L318 32A22 22 0 0 1 340 54L340 " +
  (FRONT_H - 22) +
  "A22 22 0 0 1 318 " +
  FRONT_H +
  "L22 " +
  FRONT_H +
  "A22 22 0 0 1 0 " +
  (FRONT_H - 22) +
  "Z"

const MAX_VISIBLE = 4

const SAMPLE_FILES: FolderFile[] = [
  { name: "Cover — final", meta: "PNG · 4.8 MB", art: "ember" },
  { name: "Moodboard", meta: "24 images", art: "dusk" },
  { name: "Brief.pdf", meta: "PDF · 1.2 MB" },
]

function resolveMenuTargetIndex(key: string, current: number, total: number): number | "close" | null {
  if (key === "Tab") return "close"
  const targets: Record<string, number> = {
    ArrowDown: current + 1,
    ArrowUp: current - 1,
    Home: 0,
    End: total - 1,
  }
  return key in targets ? targets[key] : null
}

/**
 * Isolated damped pointer-tilt controller.
 *
 * Avoids forcing synchronous layout on `pointermove` by caching `getBoundingClientRect()`
 * on `pointerenter` (invalidated passively on scroll/resize), and writes GPU transforms
 * directly onto the 3 leaf nodes instead of mutating inherited `--gf-px`/`--gf-py`
 * custom properties across the entire 75-node folder subtree.
 */
function attachFolderPointerTilt(
  rootEl: HTMLDivElement,
  tiltEl: HTMLDivElement | null,
  shadowEl: HTMLDivElement | null,
  artWrapEl: HTMLDivElement | null,
): () => void {
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return () => {}
  }

  let raf = 0
  let lastTime = 0
  let targetX = 0
  let targetY = 0
  let curX = 0
  let curY = 0
  let cachedRect: DOMRect | null = null

  const applyTransforms = (x: number, y: number) => {
    if (tiltEl) {
      tiltEl.style.transform = `perspective(1400px) rotateX(${(y * -3).toFixed(3)}deg) rotateY(${(x * 4).toFixed(3)}deg)`
    }
    if (shadowEl) {
      shadowEl.style.transform = `translate3d(${(x * -8).toFixed(2)}px, 0, 0)`
    }
    if (artWrapEl) {
      artWrapEl.style.transform = `translate3d(${(x * -7).toFixed(2)}px, ${(y * -6).toFixed(2)}px, 0) scale(1.02)`
    }
  }

  const step = (now: number) => {
    raf = 0
    const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 1 / 60
    lastTime = now
    const alpha = 1 - Math.exp(-dt * 5.2)
    curX += (targetX - curX) * alpha
    curY += (targetY - curY) * alpha

    if (Math.abs(targetX - curX) < 0.0015 && Math.abs(targetY - curY) < 0.0015) {
      curX = targetX
      curY = targetY
      lastTime = 0
      applyTransforms(curX, curY)
      return
    }

    applyTransforms(curX, curY)
    raf = requestAnimationFrame(step)
  }

  const wake = () => {
    if (!raf) raf = requestAnimationFrame(step)
  }

  const invalidateRect = () => {
    cachedRect = null
  }

  const enter = (e: PointerEvent) => {
    if (e.pointerType === "touch") return
    cachedRect = rootEl.getBoundingClientRect()
  }

  const move = (e: PointerEvent) => {
    if (e.pointerType === "touch") return
    if (!cachedRect) cachedRect = rootEl.getBoundingClientRect()
    if (cachedRect.width <= 0 || cachedRect.height <= 0) return
    targetX = Math.max(-1, Math.min(1, ((e.clientX - cachedRect.left) / cachedRect.width) * 2 - 1))
    targetY = Math.max(-1, Math.min(1, ((e.clientY - cachedRect.top) / cachedRect.height) * 2 - 1))
    wake()
  }

  const leave = () => {
    targetX = 0
    targetY = 0
    cachedRect = null
    wake()
  }

  rootEl.addEventListener("pointerenter", enter)
  rootEl.addEventListener("pointermove", move)
  rootEl.addEventListener("pointerleave", leave)
  window.addEventListener("scroll", invalidateRect, { passive: true })
  window.addEventListener("resize", invalidateRect, { passive: true })

  return () => {
    rootEl.removeEventListener("pointerenter", enter)
    rootEl.removeEventListener("pointermove", move)
    rootEl.removeEventListener("pointerleave", leave)
    window.removeEventListener("scroll", invalidateRect)
    window.removeEventListener("resize", invalidateRect)
    cancelAnimationFrame(raf)
    applyTransforms(0, 0)
  }
}

function attachFolderDismissListeners({
  open,
  menuOpen,
  setOpen,
  setMenuOpen,
  rootRef,
  menuRef,
  keyRef,
  hitRef,
}: {
  open: boolean
  menuOpen: boolean
  setOpen: (next: boolean) => void
  setMenuOpen: React.Dispatch<React.SetStateAction<boolean>>
  rootRef: React.RefObject<HTMLDivElement | null>
  menuRef: React.RefObject<HTMLDivElement | null>
  keyRef: React.RefObject<HTMLButtonElement | null>
  hitRef: React.RefObject<HTMLButtonElement | null>
}): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return
    if (menuOpen) {
      setMenuOpen(false)
      keyRef.current?.focus()
      return
    }
    setOpen(false)
    hitRef.current?.focus()
  }

  const onDown = (e: PointerEvent) => {
    const t = e.target as Node
    const outsideMenu = !menuRef.current?.contains(t) && !keyRef.current?.contains(t)
    if (menuOpen && outsideMenu) setMenuOpen(false)
    if (open && !menuOpen && !rootRef.current?.contains(t)) setOpen(false)
  }

  document.addEventListener("keydown", onKey)
  document.addEventListener("pointerdown", onDown)
  return () => {
    document.removeEventListener("keydown", onKey)
    document.removeEventListener("pointerdown", onDown)
  }
}

function useFolderEntrance(
  rootRef: React.RefObject<HTMLDivElement | null>,
  appear: boolean,
  appearDelay: number,
): boolean {
  const [entered, setEntered] = React.useState(!appear)

  React.useEffect(() => {
    if (!appear) return
    const el = rootRef.current
    if (!el || typeof IntersectionObserver === "undefined") {
      setEntered(true)
      return
    }
    let timer = 0
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        io.disconnect()
        if (appearDelay <= 0) {
          setEntered(true)
        } else {
          timer = window.setTimeout(() => setEntered(true), appearDelay)
        }
      },
      { threshold: 0.2 },
    )
    io.observe(el)
    return () => {
      io.disconnect()
      window.clearTimeout(timer)
    }
  }, [rootRef, appear, appearDelay])

  return entered
}

function useFolderPointerTilt(
  rootRef: React.RefObject<HTMLDivElement | null>,
  tiltRef: React.RefObject<HTMLDivElement | null>,
  shadowRef: React.RefObject<HTMLDivElement | null>,
  artWrapRef: React.RefObject<HTMLDivElement | null>,
  enabled: boolean,
): void {
  React.useEffect(() => {
    if (!enabled) return
    const el = rootRef.current
    if (!el) return
    return attachFolderPointerTilt(el, tiltRef.current, shadowRef.current, artWrapRef.current)
  }, [rootRef, tiltRef, shadowRef, artWrapRef, enabled])
}

function useFolderDismiss(opts: {
  open: boolean
  menuOpen: boolean
  setOpen: (next: boolean) => void
  setMenuOpen: React.Dispatch<React.SetStateAction<boolean>>
  rootRef: React.RefObject<HTMLDivElement | null>
  menuRef: React.RefObject<HTMLDivElement | null>
  keyRef: React.RefObject<HTMLButtonElement | null>
  hitRef: React.RefObject<HTMLButtonElement | null>
}): void {
  const { open, menuOpen, setOpen, setMenuOpen, rootRef, menuRef, keyRef, hitRef } = opts

  React.useEffect(() => {
    if (!open && !menuOpen) return
    return attachFolderDismissListeners({
      open,
      menuOpen,
      setOpen,
      setMenuOpen,
      rootRef,
      menuRef,
      keyRef,
      hitRef,
    })
  }, [open, menuOpen, setOpen, setMenuOpen, rootRef, menuRef, keyRef, hitRef])

  React.useEffect(() => {
    if (menuOpen) menuRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus()
  }, [menuOpen, menuRef])
}

function useControlledOpen(
  openProp: boolean | undefined,
  defaultOpen: boolean,
  onOpenChange?: (open: boolean) => void,
) {
  const [openState, setOpenState] = React.useState(defaultOpen)
  const open = openProp ?? openState
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (openProp === undefined) setOpenState(next)
      onOpenChange?.(next)
    },
    [openProp, onOpenChange],
  )
  return [open, setOpen] as const
}

const GlassFolderBackPanel = React.memo(function GlassFolderBackPanel({
  image,
  art,
  seed,
  density,
  artWrapRef,
}: {
  image?: string
  art: FolderArt
  seed: number
  density: number
  artWrapRef: React.RefObject<HTMLDivElement | null>
}) {
  return (
    <>
      <div className="gf-back" style={{ clipPath: "path('" + BACK_PATH + "')" }} aria-hidden="true">
        <div ref={artWrapRef} className="gf-art-parallax">
          {image ? (
            <Image
              className="gf-art"
              src={image}
              alt=""
              width={W + 24}
              height={H + 24}
              sizes="364px"
              loading="lazy"
              decoding="async"
              draggable={false}
            />
          ) : art !== "none" ? (
            <ArtCanvas className="gf-art" art={art} seed={seed} w={W + 24} h={H + 24} density={density} priority={0} />
          ) : null}
        </div>
        <div className="gf-back-sheen" />
      </div>
      <svg className="gf-rim gf-back-rim" viewBox={"0 0 " + W + " " + H} aria-hidden="true">
        <path d={BACK_PATH} />
      </svg>
    </>
  )
})

const GlassFolderFrontPanel = React.memo(function GlassFolderFrontPanel({
  uid,
  bump,
  open,
  label,
  count,
  metaLine,
  hitRef,
  onToggleOpen,
}: {
  uid: string
  bump: number
  open: boolean
  label: string
  count: number
  metaLine: string
  hitRef: React.RefObject<HTMLButtonElement | null>
  onToggleOpen: () => void
}) {
  return (
    <div
      key={bump}
      className={"gf-front" + (bump ? " gf-front--bump" : "")}
      style={{ clipPath: "path('" + FRONT_PATH + "')" }}
    >
      <div className="gf-tint" aria-hidden="true" />
      <div className="gf-spec" aria-hidden="true" />
      <svg className="gf-rim gf-front-rim" viewBox={"0 0 " + W + " " + FRONT_H} aria-hidden="true">
        <defs>
          <linearGradient id={"gf-rim-" + uid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
            <stop offset="0.35" stopColor="#fff" stopOpacity="0.35" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.12" />
          </linearGradient>
        </defs>
        <path d={FRONT_PATH} stroke={"url(#gf-rim-" + uid + ")"} />
      </svg>
      <button
        ref={hitRef}
        type="button"
        className="gf-hit"
        aria-expanded={open}
        aria-label={(open ? "Close " : "Open ") + label + ", " + count + (count === 1 ? " item" : " items")}
        onClick={onToggleOpen}
      />
      <div className="gf-label">
        <span className="gf-title">{label}</span>
        <span className="gf-meta">{metaLine}</span>
      </div>
    </div>
  )
})

function GlassFolderSheetArtwork({
  file,
  density,
  isFrontFolder,
  loadImages,
}: {
  file: FolderFile
  density: number
  isFrontFolder: boolean
  loadImages: boolean
}) {
  if (file.image && loadImages) {
    return (
      <Image
        className="gf-sheet-art"
        src={file.image}
        alt=""
        width={SHEET_W}
        height={SHEET_H}
        sizes="272px"
        loading="lazy"
        decoding="async"
        draggable={false}
      />
    )
  }
  if (file.art) {
    return (
      <ArtCanvas
        className="gf-sheet-art"
        art={file.art}
        seed={hashString(file.name) % 997}
        w={SHEET_W}
        h={SHEET_H}
        density={Math.min(density, 1)}
        priority={isFrontFolder ? 1 : 2}
        deferIdle={!isFrontFolder}
      />
    )
  }
  return (
    <span className="gf-lines" aria-hidden="true">
      <i style={{ width: "86%" }} />
      <i style={{ width: "92%" }} />
      <i style={{ width: "64%" }} />
      <i style={{ width: "88%" }} />
      <i style={{ width: "42%" }} />
    </span>
  )
}

const GlassFolderSheet = React.memo(function GlassFolderSheet({
  file,
  fileId,
  visibleIndex,
  visibleCount,
  absoluteIndex,
  dropped,
  density,
  isFrontFolder,
  loadImages,
  onClearDropped,
  onFileSelect,
}: {
  file: FolderFile
  fileId: number
  visibleIndex: number
  visibleCount: number
  absoluteIndex: number
  dropped: number | null
  density: number
  isFrontFolder: boolean
  loadImages: boolean
  onClearDropped: () => void
  onFileSelect?: GlassFolderProps["onFileSelect"]
}) {
  const slot = fanSlot(visibleIndex, visibleCount)
  const jitter = rng(hashString(file.name) + fileId)
  const picture = Boolean(file.art || (file.image && loadImages))
  const inner = (
    <>
      <GlassFolderSheetArtwork
        file={file}
        density={density}
        isFrontFolder={isFrontFolder}
        loadImages={loadImages}
      />
      <span className="gf-sheet-head">
        <span className="gf-sheet-name">{file.name}</span>
        {file.meta ? <span className="gf-sheet-meta">{file.meta}</span> : null}
      </span>
    </>
  )
  const common = {
    className: "gf-sheet" + (picture ? " gf-sheet--art" : "") + (fileId === dropped ? " gf-sheet--drop" : ""),
    style: {
      "--gf-slot": slot,
      "--gf-depth": visibleCount - 1 - visibleIndex,
      "--gf-jx": ((jitter() - 0.5) * 10).toFixed(2) + "px",
      "--gf-jr": ((jitter() - 0.5) * 3.2).toFixed(2) + "deg",
      zIndex: visibleIndex + 1,
    } as React.CSSProperties,
    onAnimationEnd: fileId === dropped ? onClearDropped : undefined,
  }

  const handleSheetClick = (e: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>) => {
    e.stopPropagation()
    onFileSelect?.(file, absoluteIndex, e)
  }

  return (
    <li className="gf-sheet-slot">
      {file.href ? (
        <a {...common} href={file.href} onClick={handleSheetClick}>
          {inner}
        </a>
      ) : (
        <button {...common} type="button" onClick={handleSheetClick}>
          {inner}
        </button>
      )}
    </li>
  )
})

function GlassFolderActionKey({
  action,
  label,
  uid,
  bump,
  menuOpen,
  keyRef,
  onAddFile,
  onToggleMenu,
}: {
  action: "add" | "more" | "none"
  label: string
  uid: string
  bump: number
  menuOpen: boolean
  keyRef: React.RefObject<HTMLButtonElement | null>
  onAddFile: () => void
  onToggleMenu: () => void
}) {
  if (action === "none") return null

  return (
    <button
      ref={keyRef}
      type="button"
      className={"gf-key gf-key--" + action}
      aria-label={action === "add" ? "Add a file to " + label : "More options for " + label}
      aria-haspopup={action === "more" ? "menu" : undefined}
      aria-expanded={action === "more" ? menuOpen : undefined}
      aria-controls={action === "more" ? "gf-menu-" + uid : undefined}
      onClick={(e) => {
        e.stopPropagation()
        if (action === "add") onAddFile()
        else onToggleMenu()
      }}
    >
      {action === "add" ? (
        <svg key={bump} className="gf-glyph gf-glyph--plus" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 4.5v15M4.5 12h15" />
        </svg>
      ) : (
        <svg className="gf-glyph gf-glyph--more" viewBox="0 0 30 12" aria-hidden="true">
          <rect x="1" y="1.5" width="8" height="9" rx="3.4" />
          <rect x="11" y="1.5" width="8" height="9" rx="3.4" />
          <rect x="21" y="1.5" width="8" height="9" rx="3.4" />
        </svg>
      )}
    </button>
  )
}

function GlassFolderMenu({
  uid,
  label,
  menuOpen,
  menuItems,
  menuRef,
  keyRef,
  onCloseMenu,
  onKeyDown,
}: {
  uid: string
  label: string
  menuOpen: boolean
  menuItems: FolderMenuItem[]
  menuRef: React.RefObject<HTMLDivElement | null>
  keyRef: React.RefObject<HTMLButtonElement | null>
  onCloseMenu: () => void
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void
}) {
  return (
    <div
      ref={menuRef}
      id={"gf-menu-" + uid}
      role="menu"
      aria-label={label + " options"}
      className="gf-menu"
      data-open={menuOpen || undefined}
      onKeyDown={onKeyDown}
      onClick={(e) => e.stopPropagation()}
    >
      {menuItems.map((item, i) => (
        <button
          key={item.label + i}
          type="button"
          role="menuitem"
          tabIndex={menuOpen ? -1 : undefined}
          disabled={!menuOpen}
          className={"gf-menu-item" + (item.danger ? " gf-menu-item--danger" : "")}
          onClick={(e) => {
            e.stopPropagation()
            onCloseMenu()
            keyRef.current?.focus()
            item.onSelect?.()
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

function GlassFolderComponent({
  label = "My Files",
  meta,
  tone = "light",
  art = "aurora",
  seed = 3,
  image,
  files: initialFiles = SAMPLE_FILES,
  action = "add",
  onAdd,
  onFilesChange,
  menu = EMPTY_MENU,
  labelPlacement = "bottom-left",
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  onFileSelect,
  width = 340,
  appear = true,
  appearDelay = 0,
  isInteractive = true,
  className,
  style,
}: GlassFolderProps) {
  const uid = React.useId().replace(/:/g, "")
  const rootRef = React.useRef<HTMLDivElement>(null)
  const tiltRef = React.useRef<HTMLDivElement>(null)
  const shadowRef = React.useRef<HTMLDivElement>(null)
  const artWrapRef = React.useRef<HTMLDivElement>(null)
  const filesRef = React.useRef<HTMLUListElement>(null)
  const hitRef = React.useRef<HTMLButtonElement>(null)
  const keyRef = React.useRef<HTMLButtonElement>(null)
  const menuRef = React.useRef<HTMLDivElement>(null)

  const [files, setFiles] = React.useState<FolderFile[]>(initialFiles)
  const [fileIds, setFileIds] = React.useState<number[]>(() => initialFiles.map((_, i) => i))
  const nextId = React.useRef(initialFiles.length)
  const [dropped, setDropped] = React.useState<number | null>(null)
  const [bump, setBump] = React.useState(0)

  const [open, setOpen] = useControlledOpen(openProp, defaultOpen, onOpenChange)
  const [menuOpen, setMenuOpen] = React.useState(false)
  const entered = useFolderEntrance(rootRef, appear, appearDelay)
  const [sheetImagesActivated, setSheetImagesActivated] = React.useState(false)
  if (!sheetImagesActivated && entered && (isInteractive || open)) {
    setSheetImagesActivated(true)
  }
  const shouldLoadSheetImages = sheetImagesActivated

  const k = width / W
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1
  const density = Math.min(1.35, Math.max(1, dpr)) * k

  useFolderPointerTilt(rootRef, tiltRef, shadowRef, artWrapRef, isInteractive)
  useFolderDismiss({ open, menuOpen, setOpen, setMenuOpen, rootRef, menuRef, keyRef, hitRef })

  React.useEffect(() => {
    filesRef.current?.toggleAttribute("inert", !open)
  }, [open])

  const addFile = React.useCallback(() => {
    setFiles((prevFiles) => {
      const made = onAdd?.(prevFiles)
      const file: FolderFile = made || { name: "Untitled " + (prevFiles.length + 1), meta: "Just now" }
      const next = [...prevFiles, file]
      const id = nextId.current++
      setFileIds((current) => [...current, id])
      setDropped(id)
      setBump((b) => b + 1)
      onFilesChange?.(next)
      return next
    })
  }, [onAdd, onFilesChange])

  const handleToggleOpen = React.useCallback(() => {
    setMenuOpen(false)
    setOpen(!open)
  }, [open, setOpen])

  const handleClearDropped = React.useCallback(() => {
    setDropped(null)
  }, [])

  const menuItems = React.useMemo<FolderMenuItem[]>(
    () => [
      { label: open ? "Close folder" : "Open folder", onSelect: () => setOpen(!open) },
      ...menu,
    ],
    [open, setOpen, menu],
  )

  const onMenuKey = React.useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])
    const at = items.indexOf(document.activeElement as HTMLElement)
    const target = resolveMenuTargetIndex(e.key, at, items.length)
    if (target === "close") setMenuOpen(false)
    else if (target !== null) {
      e.preventDefault()
      items[(target + items.length) % items.length]?.focus()
    }
  }, [])

  const start = Math.max(0, files.length - MAX_VISIBLE)
  const visible = files.slice(start)
  const count = files.length
  const metaLine = meta ?? count + (count === 1 ? " item" : " items")

  return (
    <div
      ref={rootRef}
      className={"gf-root" + (className ? " " + className : "")}
      data-tone={tone}
      data-open={open || undefined}
      data-entered={entered || undefined}
      data-place={labelPlacement}
      style={{ width, height: (H + HEADROOM) * k, ...style }}
    >
      <div className="gf-stage" style={{ transform: "translateY(" + HEADROOM * k + "px) scale(" + k + ")" }}>
        <div ref={tiltRef} className="gf-tilt">
          <div ref={shadowRef} className="gf-shadow" aria-hidden="true" />

          <GlassFolderBackPanel
            image={image}
            art={art}
            seed={seed}
            density={density}
            artWrapRef={artWrapRef}
          />

          <GlassFolderFrontPanel
            uid={uid}
            bump={bump}
            open={open}
            label={label}
            count={count}
            metaLine={metaLine}
            hitRef={hitRef}
            onToggleOpen={handleToggleOpen}
          />

          <ul ref={filesRef} className="gf-files" aria-label={label + " contents"}>
            {visible.map((file, v) => (
              <GlassFolderSheet
                key={fileIds[start + v]}
                file={file}
                fileId={fileIds[start + v]}
                visibleIndex={v}
                visibleCount={visible.length}
                absoluteIndex={start + v}
                dropped={dropped}
                density={density}
                isFrontFolder={isInteractive}
                loadImages={shouldLoadSheetImages}
                onClearDropped={handleClearDropped}
                onFileSelect={onFileSelect}
              />
            ))}
          </ul>

          <GlassFolderActionKey
            action={action}
            label={label}
            uid={uid}
            bump={bump}
            menuOpen={menuOpen}
            keyRef={keyRef}
            onAddFile={addFile}
            onToggleMenu={() => setMenuOpen((prev) => !prev)}
          />

          {action === "more" ? (
            <GlassFolderMenu
              uid={uid}
              label={label}
              menuOpen={menuOpen}
              menuItems={menuItems}
              menuRef={menuRef}
              keyRef={keyRef}
              onCloseMenu={() => setMenuOpen(false)}
              onKeyDown={onMenuKey}
            />
          ) : null}
        </div>
      </div>
    </div>
  )
}

const EMPTY_MENU: FolderMenuItem[] = []

const GlassFolder = React.memo(GlassFolderComponent)
export default GlassFolder
