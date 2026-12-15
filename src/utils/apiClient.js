let onUnauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  onUnauthorizedHandler = fn;
}

export function notifyUnauthorized(message) {
  if (onUnauthorizedHandler) {
    onUnauthorizedHandler(message);
  }
}
