interface LiffProfile {
  userId: string;
  displayName: string;
  pictureUrl?: string;
}

interface LiffSdk {
  init(config: { liffId: string }): Promise<void>;
  isLoggedIn(): boolean;
  login(config?: { redirectUri?: string }): void;
  logout(): void;
  getIDToken(): string | null;
  getProfile(): Promise<LiffProfile>;
}

interface Window {
  liff?: LiffSdk;
  APP_CONFIG?: { LIFF_ID?: string; API_URL?: string };
}
