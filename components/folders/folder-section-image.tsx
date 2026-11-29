import Image from "next/image";
import type { CSSProperties } from "react";

export interface FolderSectionImageProps {
  /** Optional public image path (e.g. "/work-banner.webp"). Renders placeholder when omitted. */
  src?: string;
  /** Accessible description when an actual photograph is supplied. */
  alt?: string;
  /** Configurable focal point for object-fit: cover (default: "center center"). */
  objectPosition?: CSSProperties["objectPosition"];
  /** Loading strategy (defaults to "eager" so mid-page reloads/#work jumps never trigger LCP warnings or blank flashes). */
  loading?: "eager" | "lazy";
  /** Optional Next.js 16 <head> preload hint (only use when above the initial fold; omit when `loading` is set). */
  preload?: boolean;
  /** Subtle label shown inside the temporary placeholder state. */
  placeholderLabel?: string;
}

export default function FolderSectionImage({
  src,
  alt = "",
  objectPosition = "center center",
  loading = "eager",
  preload,
  placeholderLabel = "IMAGE PLACEHOLDER",
}: FolderSectionImageProps) {
  return (
    <div className="folder-section-image">
      <div className="folder-section-image-inner">
        {src ? (
          <Image
            src={src}
            alt={alt}
            fill
            sizes="100vw"
            decoding="async"
            {...(preload ? { preload: true } : { loading })}
            className="folder-section-image-media"
            style={{ objectPosition }}
          />
        ) : (
          <div
            className="folder-section-image-placeholder"
            role="img"
            aria-label={placeholderLabel}
          >
            <span className="folder-section-image-label">
              {placeholderLabel}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
