import { beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  cert: vi.fn(),
  getApps: vi.fn(),
  initializeApp: vi.fn(),
  getMessaging: vi.fn(),
  config: { isFcmConfigured: false, FCM_PROJECT_ID: "demo", FCM_CLIENT_EMAIL: "demo@example.invalid", FCM_PRIVATE_KEY: "mock" },
}));
vi.mock("../config/env.js", () => ({ env: sdk.config }));
vi.mock("firebase-admin/app", () => ({ cert: sdk.cert, getApps: sdk.getApps, initializeApp: sdk.initializeApp }));
vi.mock("firebase-admin/messaging", () => ({ getMessaging: sdk.getMessaging }));

describe("optional notification client", () => {
  beforeEach(() => {
    vi.resetModules();
    sdk.config.isFcmConfigured = true;
    sdk.getApps.mockReturnValue([]);
    sdk.getMessaging.mockReturnValue({ sendEachForMulticast: vi.fn() });
  });

  it("can start without any notification credentials", async () => {
    sdk.config.isFcmConfigured = false;
    const { getFirebaseMessaging } = await import("./firebase.js");
    expect(getFirebaseMessaging()).toBeNull();
    expect(sdk.cert).not.toHaveBeenCalled();
    expect(sdk.getMessaging).not.toHaveBeenCalled();
  });

  it("lazily initializes only once with the configured identity", async () => {
    sdk.cert.mockReturnValue("credential");
    const { getFirebaseMessaging } = await import("./firebase.js");
    expect(sdk.initializeApp).not.toHaveBeenCalled();
    const first = getFirebaseMessaging();
    expect(getFirebaseMessaging()).toBe(first);
    expect(sdk.cert).toHaveBeenCalledWith({ projectId: "demo", clientEmail: "demo@example.invalid", privateKey: "mock" });
    expect(sdk.initializeApp).toHaveBeenCalledExactlyOnceWith({ credential: "credential" });
    expect(first?.sendEachForMulticast).toBeTypeOf("function");
  });

  it("reuses an existing app", async () => {
    sdk.getApps.mockReturnValue([{}]);
    const { getFirebaseMessaging } = await import("./firebase.js");
    expect(getFirebaseMessaging()).toBeDefined();
    expect(sdk.initializeApp).not.toHaveBeenCalled();
  });
});
