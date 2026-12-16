/** Tag codes the API accepts: letters and digits, 8 to 40 characters. */
const CODE = /^[A-Za-z0-9]{8,40}$/;

/**
 * The tag code inside a scanned QR, or null when the QR is not one of ours.
 *
 * Accepted: `<scanBaseUrl>/<code>`, the same path on this app's own origin
 * (staging and production print different hosts), or a bare code typed by hand.
 * Anything else (another site's URL, a Wi-Fi QR...) is refused, so the camera
 * can never send the user to an outside address.
 */
export function tagCodeFromScan(text: string, scanBaseUrl: string, origin: string): string | null {
  const value = text.trim();
  if (CODE.test(value)) return value.toLowerCase();

  let url: URL;
  let base: URL;
  try {
    url = new URL(value);
    base = new URL(scanBaseUrl.replace(/\/+$/, '') + '/');
  } catch {
    return null;
  }

  const sameHost = url.origin === base.origin || url.origin === origin;
  if (!sameHost || url.search !== '' || url.hash !== '') return null;
  if (!url.pathname.startsWith(base.pathname)) return null;

  const code = url.pathname.slice(base.pathname.length).replace(/\/+$/, '');
  return CODE.test(code) ? code.toLowerCase() : null;
}
