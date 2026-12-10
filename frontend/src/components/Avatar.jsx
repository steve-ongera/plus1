import { useState } from "react";

import { initials, mediaUrl } from "../utils/format";

/** Status → ring style. "Out now" gets the Instagram gradient ring. */
export const ringFor = (intent) => (intent === "OUT" ? "out" : intent === "SOON" ? "soon" : null);

/**
 * <Avatar src={user.avatar} name={user.display_name} size="sm|md|lg|xl" ring="out|soon" />
 * Falls back to initials when there is no photo or it fails to load.
 */
export default function Avatar({ src, name = "", size = "md", ring = null, className = "" }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const cls = ["avatar", size !== "md" && `avatar--${size}`, className].filter(Boolean).join(" ");
  const url = mediaUrl(src);

  const inner =
    url && failedSrc !== url ? (
      <img
        className={cls}
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(url)}
      />
    ) : (
      <span className={cls} aria-hidden="true">
        {initials(name)}
      </span>
    );

  if (!ring) return inner;
  return <span className={`avatar-ring avatar-ring--${ring}`}>{inner}</span>;
}
