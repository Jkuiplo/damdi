import { afterEach, expect, it, vi } from "vitest";
import { currentPosition } from "./geolocation";

afterEach(() => vi.unstubAllGlobals());

function mockPosition(getCurrentPosition: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("window", { isSecureContext: true });
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });
}

it("falls back after timeout and uses a fresh point", async () => {
  const read = vi.fn()
    .mockImplementationOnce((_, fail) => fail({ code: 3, PERMISSION_DENIED: 1 }))
    .mockImplementationOnce(success => success({
      timestamp: Date.now(), coords: { latitude: 51, longitude: 71, accuracy: 40 },
    }));
  mockPosition(read);
  await expect(currentPosition()).resolves.toEqual({ lat: 51, lng: 71 });
  expect(read.mock.calls.map(call => call[2].enableHighAccuracy)).toEqual([true, false]);
});

it("does not ask again after permission denial", async () => {
  const read = vi.fn((_, fail) => fail({ code: 1, PERMISSION_DENIED: 1 }));
  mockPosition(read);
  await expect(currentPosition()).rejects.toThrow();
  expect(read).toHaveBeenCalledOnce();
});

it("rejects old coordinates even when the provider reports good accuracy", async () => {
  const read = vi.fn(success => success({ timestamp: Date.now() - 60_000, coords: { accuracy: 1 } }));
  mockPosition(read);
  await expect(currentPosition()).rejects.toThrow();
  expect(read).toHaveBeenCalledTimes(2);
});
