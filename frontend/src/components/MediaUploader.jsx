import { useEffect, useRef, useState } from "react";

/**
 * Photo / video picker with preview, built for phones.
 *
 * <MediaUploader value={file} onChange={setFile} progress={uploadPct} />
 * <MediaUploader kinds={["image"]} ... />   // avatars
 *
 * - "Camera" opens the phone camera directly; "Gallery" opens the photo library.
 *   (The camera button is hidden on laptops, where it would just open a file picker.)
 * - Big phone photos are resized to 2048px and re-encoded as JPEG in the browser,
 *   so they pass the backend's 5 MB limit and upload fast on mobile data.
 * - Files without a proper extension get one, because the backend decides
 *   image vs video from the file name.
 */
const MB = 1024 * 1024;
const MAX_IMAGE_MB = Number(import.meta.env.VITE_MAX_IMAGE_MB || 5);
const MAX_VIDEO_MB = Number(import.meta.env.VITE_MAX_VIDEO_MB || 30);
const MAX_EDGE = 2048;
const RECOMPRESS_ABOVE = 1.5 * MB;

const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const VIDEO_TYPES = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };
const IMAGE_EXTS = ["jpg", "jpeg", "png", "webp"];
const VIDEO_EXTS = ["mp4", "mov", "webm"];

const extOf = (name = "") => name.split(".").pop()?.toLowerCase() || "";

function kindOf(file) {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  const ext = extOf(file.name);
  if (IMAGE_EXTS.includes(ext) || ext === "heic" || ext === "heif") return "image";
  if (VIDEO_EXTS.includes(ext)) return "video";
  return null;
}

/** Make sure the name ends in an extension the backend accepts. */
function withExtension(file, kind) {
  const ext = extOf(file.name);
  const allowed = kind === "image" ? IMAGE_EXTS : VIDEO_EXTS;
  if (allowed.includes(ext)) return file;
  const fallback = (kind === "image" ? IMAGE_TYPES : VIDEO_TYPES)[file.type];
  if (!fallback) return null;
  return new File([file], `${kind}-${Date.now()}.${fallback}`, { type: file.type });
}

/** Resize + re-encode large or unusual images (HEIC on Safari, huge PNGs). */
async function prepareImage(file) {
  const supported = Boolean(IMAGE_TYPES[file.type]);
  const mustConvert = !supported || file.size > RECOMPRESS_ABOVE;

  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    if (supported) return withExtension(file, "image"); // let the server decide
    throw new Error(
      "This photo format isn’t supported. On iPhone, set Camera › Formats to Most Compatible, or pick a JPG."
    );
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (!mustConvert && scale === 1) {
    bitmap.close?.();
    return withExtension(file, "image");
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // transparent PNG areas become white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("Couldn’t process this photo. Try another one.");
  const base = (file.name.replace(/\.[^.]+$/, "") || "photo").slice(0, 40);
  return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}

function formatSize(bytes) {
  return bytes < MB ? `${Math.round(bytes / 1024)} KB` : `${(bytes / MB).toFixed(1)} MB`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return null;
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function MediaUploader({
  value,
  onChange,
  kinds = ["image", "video"],
  disabled = false,
  progress = null,
}) {
  const [previewUrl, setPreviewUrl] = useState(null);
  const [duration, setDuration] = useState(null);
  const [error, setError] = useState("");
  const [processing, setProcessing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);

  const allowVideo = kinds.includes("video");
  const accept = [kinds.includes("image") && "image/*", allowVideo && "video/*"]
    .filter(Boolean)
    .join(",");
  const valueKind = value ? kindOf(value) : null;

  useEffect(() => {
    if (!value) {
      setPreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(value);
    setPreviewUrl(url);
    setDuration(null);
    return () => URL.revokeObjectURL(url);
  }, [value]);

  async function handleFile(file) {
    if (!file || disabled) return;
    setError("");
    const kind = kindOf(file);

    if (!kind || !kinds.includes(kind)) {
      setError(allowVideo ? "Choose a photo (JPG, PNG, WebP) or a video (MP4, MOV, WebM)." : "Choose a JPG, PNG or WebP photo.");
      return;
    }

    setProcessing(true);
    try {
      let ready;
      if (kind === "image") {
        ready = await prepareImage(file);
        if (ready.size > MAX_IMAGE_MB * MB) throw new Error(`Photos can be up to ${MAX_IMAGE_MB} MB.`);
      } else {
        if (file.size > MAX_VIDEO_MB * MB) {
          throw new Error(`Videos can be up to ${MAX_VIDEO_MB} MB. Try a shorter clip.`);
        }
        ready = withExtension(file, "video");
        if (!ready) throw new Error("Use an MP4, MOV or WebM video.");
      }
      onChange?.(ready);
    } catch (err) {
      setError(err.message || "Couldn’t use this file. Try another one.");
    } finally {
      setProcessing(false);
    }
  }

  function onInputChange(event) {
    handleFile(event.target.files?.[0]);
    event.target.value = ""; // allow picking the same file again
  }

  function onDrop(event) {
    event.preventDefault();
    setDragging(false);
    handleFile(event.dataTransfer.files?.[0]);
  }

  const busy = disabled || processing;

  return (
    <div className="media-uploader">
      <input ref={galleryRef} type="file" accept={accept} hidden onChange={onInputChange} />
      <input ref={cameraRef} type="file" accept={accept} capture="environment" hidden onChange={onInputChange} />

      {value && previewUrl ? (
        <>
          <div className="uploader__preview">
            {valueKind === "video" ? (
              <video
                src={previewUrl}
                controls
                playsInline
                muted
                preload="metadata"
                onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
              />
            ) : (
              <img src={previewUrl} alt="Selected photo preview" />
            )}
            {!disabled && (
              <button
                type="button"
                className="btn-icon uploader__remove"
                aria-label="Remove"
                onClick={() => onChange?.(null)}
              >
                <i className="bi bi-x-lg" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="uploader__info">
            <span>
              {valueKind === "video" ? "Video" : "Photo"}, {formatSize(value.size)}
              {duration ? `, ${formatDuration(duration)}` : ""}
            </span>
            {!disabled && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => galleryRef.current?.click()}>
                Replace
              </button>
            )}
          </div>

          {progress !== null && (
            <div
              className="progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress)}
              aria-label="Upload progress"
            >
              <div className="progress__bar" style={{ width: `${progress}%` }} />
            </div>
          )}
        </>
      ) : (
        <>
          <div
            className={`uploader${dragging ? " uploader--drag" : ""}`}
            role="button"
            tabIndex={busy ? -1 : 0}
            aria-disabled={busy}
            onClick={() => !busy && galleryRef.current?.click()}
            onKeyDown={(event) => {
              if ((event.key === "Enter" || event.key === " ") && !busy) {
                event.preventDefault();
                galleryRef.current?.click();
              }
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            {processing ? (
              <>
                <div className="spinner" aria-hidden="true" />
                <span className="text-sm">Preparing your {allowVideo ? "file" : "photo"}</span>
              </>
            ) : (
              <>
                <i className={`bi ${allowVideo ? "bi-camera-reels" : "bi-image"}`} aria-hidden="true" />
                <span className="fw-bold" style={{ color: "var(--text)" }}>
                  {allowVideo ? "Add a photo or video" : "Add a photo"}
                </span>
                <span className="text-xs">
                  Photos up to {MAX_IMAGE_MB} MB{allowVideo ? `, videos up to ${MAX_VIDEO_MB} MB` : ""}
                </span>
              </>
            )}
          </div>

          <div className="uploader__actions">
            <button
              type="button"
              className="btn btn-outline coarse-only"
              disabled={busy}
              onClick={() => cameraRef.current?.click()}
            >
              <i className="bi bi-camera" aria-hidden="true" /> Camera
            </button>
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy}
              onClick={() => galleryRef.current?.click()}
            >
              <i className="bi bi-images" aria-hidden="true" /> Gallery
            </button>
          </div>
        </>
      )}

      {error && (
        <div className="alert alert--error" role="alert" style={{ marginTop: "var(--space-3)", marginBottom: 0 }}>
          <i className="bi bi-exclamation-circle" aria-hidden="true" />
          {error}
        </div>
      )}
    </div>
  );
}
