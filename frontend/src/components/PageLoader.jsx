/**
 * Circular gradient loader.
 * <PageLoader />            inline, inside the layout (navbar stays visible)
 * <PageLoader fullScreen /> covers the screen (public pages, first load)
 */
export default function PageLoader({ fullScreen = false, label = "Loading" }) {
  return (
    <div
      className={`page-loader${fullScreen ? " page-loader--full" : ""}`}
      role="status"
      aria-live="polite"
    >
      <div className="spinner" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
