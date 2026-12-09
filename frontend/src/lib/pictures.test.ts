import { describe, expect, it } from "vitest";
import { checkPictureFile, fitWithin } from "./pictures";

describe("fitWithin", () => {
  it("scales the longer side down to the limit and keeps the shape", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
  });
  it("never enlarges a small picture", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("checkPictureFile", () => {
  it("accepts JPEG, PNG and WebP", () => {
    expect(checkPictureFile({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(checkPictureFile({ type: "image/webp", size: 1000 })).toBeNull();
  });
  it("refuses other types and huge files", () => {
    expect(checkPictureFile({ type: "image/svg+xml", size: 1000 })).toMatch(/JPEG, PNG or WebP/);
    expect(checkPictureFile({ type: "application/pdf", size: 1000 })).toMatch(/JPEG, PNG or WebP/);
    expect(checkPictureFile({ type: "image/jpeg", size: 50 * 1024 * 1024 })).toMatch(/too large/);
  });
});
