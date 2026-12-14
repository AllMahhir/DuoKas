/**
 * Locks pinch-to-zoom and multi-touch gesture zooming across mobile browsers
 * while preserving normal single-finger scrolling, PIN keypad taps, and form inputs.
 */
export function installZoomLock(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const preventEvent = (e: Event) => {
    if (e.cancelable) {
      e.preventDefault();
    }
  };

  const handleMultiTouchMove = (e: TouchEvent) => {
    if (e.touches.length > 1 && e.cancelable) {
      e.preventDefault();
    }
  };

  const handleCtrlWheel = (e: WheelEvent) => {
    if (e.ctrlKey && e.cancelable) {
      e.preventDefault();
    }
  };

  document.addEventListener('gesturestart', preventEvent, { passive: false });
  document.addEventListener('gesturechange', preventEvent, { passive: false });
  document.addEventListener('gestureend', preventEvent, { passive: false });
  document.addEventListener('touchmove', handleMultiTouchMove, { passive: false });
  window.addEventListener('wheel', handleCtrlWheel, { passive: false });
}
