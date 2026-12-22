/// Google sign-in with the token model: a popup hands back an access token that
/// lasts about an hour. There is no refresh token and no client secret, and the
/// token is never written anywhere.

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GIS_URL = 'https://accounts.google.com/gsi/client';

export type AuthErrorCode =
  | 'gis-no-carga'
  | 'ventana-bloqueada'
  | 'ventana-cerrada'
  | 'permiso-denegado'
  | 'desconocido';

export class AuthError extends Error {
  constructor(readonly code: AuthErrorCode, detail = '') {
    super(detail || code);
    this.name = 'AuthError';
  }
}

let loading: Promise<void> | null = null;

/// Loaded before the button is enabled: the popup has to open inside the tap
/// itself, and iOS blocks it if anything is awaited in between.
export function loadGis(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      loading = null; // so it can be tried again
      reject(new AuthError('gis-no-carga'));
    };
    document.head.append(script);
  });
  return loading;
}

/// Must be called straight from a click handler, with loadGis() already done.
/// The promise may never settle: iOS can lose the popup's answer.
///
/// `account` is the one used last: Google then skips the account chooser.
export function requestToken(clientId: string, account: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      // The desktop client of this same project may hold Calendar scopes: this
      // token must not inherit them.
      include_granted_scopes: false,
      ...(account ? { prompt: '', login_hint: account } : { prompt: 'select_account' }),
      callback: (response) => {
        if (response.error)
          reject(
            new AuthError(
              response.error === 'access_denied' ? 'permiso-denegado' : 'desconocido',
              response.error_description || response.error,
            ),
          );
        else if (!google.accounts.oauth2.hasGrantedAllScopes(response, DRIVE_SCOPE))
          reject(new AuthError('permiso-denegado'));
        else resolve(response.access_token);
      },
      error_callback: (error) => {
        const codes: Record<string, AuthErrorCode> = {
          popup_failed_to_open: 'ventana-bloqueada',
          popup_closed: 'ventana-cerrada',
        };
        reject(new AuthError(codes[error.type] ?? 'desconocido', error.message));
      },
    });
    client.requestAccessToken();
  });
}
