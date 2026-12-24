import { describe, expect, it } from "vitest";
import { addressDetails, paymentText, splitStreetLabel, withoutPrevious } from "./address";

describe("splitStreetLabel", () => {
  it("takes the last word with a digit as the building", () => {
    expect(splitStreetLabel("Kenesary St 40")).toEqual({ street: "Kenesary St", building: "40" });
    expect(splitStreetLabel("Kenesary, 40/1")).toEqual({ street: "Kenesary", building: "40/1" });
    expect(splitStreetLabel("Mangilik El 55A")).toEqual({ street: "Mangilik El", building: "55A" });
  });

  it("keeps a label without a number as the street", () => {
    expect(splitStreetLabel("Central Park")).toEqual({ street: "Central Park", building: "" });
  });
});

describe("withoutPrevious", () => {
  it("drops the previous order's values and keeps what the customer changed", () => {
    const previous = { street: "Turan", building: "5", apartment: "12", floor: "" };
    expect(withoutPrevious({ ...previous }, previous)).toEqual({ street: "", building: "", apartment: "", floor: "" });
    expect(withoutPrevious({ ...previous, apartment: "40", floor: "3" }, previous))
      .toEqual({ street: "", building: "", apartment: "40", floor: "3" });
  });
});

describe("addressDetails", () => {
  it("lists only what was given", () => {
    expect(addressDetails({ street: "Turan", building: "5", apartment: "12", entrance: null, floor: "4", intercom: null }))
      .toBe("apt 12 · floor 4");
    expect(addressDetails(null)).toBe("");
  });
});

describe("paymentText", () => {
  it("says who pays what", () => {
    expect(paymentText("CASH", "PAY_ON_DELIVERY")).toBe("Cash on delivery");
    expect(paymentText("CARD", "PAID")).toBe("Paid by card (demo)");
    expect(paymentText("CARD", "REFUNDED")).toBe("Refunded to card (demo)");
  });
});
