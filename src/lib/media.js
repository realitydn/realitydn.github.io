// Listen to a media query's changes, and return the function that stops it.
// Safari before 14 (iOS 13) has only addListener/removeListener: calling
// addEventListener there threw, and the home page came up blank (2.12.26).
export function onMediaChange(mq, fn) {
  if (mq.addEventListener) {
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }
  mq.addListener(fn);
  return () => mq.removeListener(fn);
}
