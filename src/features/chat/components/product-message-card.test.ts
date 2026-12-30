import { describe, expect, it } from "vitest";
import { parseMarketplaceInquiry } from "./product-message-card";

describe("parseMarketplaceInquiry", () => {
  it("reads rupee prices as before", () => {
    expect(parseMarketplaceInquiry('Hi @a, is "Cycle" (₹2,800) still available on CampusLoop?')).toEqual({
      title: "Cycle",
      price: "₹2,800",
      isAvailableQuestion: true,
    });
    expect(parseMarketplaceInquiry('"Cycle" (Rs. 2,800)')?.price).toBe("₹2,800");
  });

  it("keeps a foreign listing's own currency", () => {
    expect(parseMarketplaceInquiry('Hi @a, is "Desk lamp" ($45) still available on CampusLoop?')?.price).toBe("$45");
    expect(parseMarketplaceInquiry('"Kettle" (£12.50)')?.price).toBe("£12.50");
    expect(parseMarketplaceInquiry('"Kettle" (CA$30)')?.price).toBe("CA$30");
  });
});
