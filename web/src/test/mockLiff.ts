import { vi, type Mock } from "vitest";

export interface MockLiffOptions {
  isLoggedIn?: boolean;
  idToken?: string | null;
  profile?: LiffProfile | null;
}

export interface MockLiff {
  init: Mock<(config: { liffId: string }) => Promise<void>>;
  isLoggedIn: Mock<() => boolean>;
  login: Mock<(config?: { redirectUri?: string }) => void>;
  logout: Mock<() => void>;
  getIDToken: Mock<() => string | null>;
  getProfile: Mock<() => Promise<LiffProfile>>;
}

/** Installs a `window.liff` stub so tests never touch the real LIFF SDK. */
export function installMockLiff(options: MockLiffOptions = {}): MockLiff {
  const liff: MockLiff = {
    init: vi.fn(async () => undefined),
    isLoggedIn: vi.fn(() => options.isLoggedIn ?? true),
    login: vi.fn(),
    logout: vi.fn(),
    getIDToken: vi.fn(() => (options.idToken === undefined ? "id-token" : options.idToken)),
    getProfile: vi.fn(async () => {
      if (!options.profile) throw new Error("profile unavailable");
      return options.profile;
    }),
  };
  window.liff = liff as unknown as LiffSdk;
  return liff;
}

/** Removes the stub; pair with the test's `afterEach`. */
export function uninstallMockLiff(): void {
  delete window.liff;
}
