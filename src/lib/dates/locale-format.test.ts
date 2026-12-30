import { describe, expect, it } from "vitest";
import {
  countryCode,
  currencyForCountry,
  currencySymbol,
  dateTileParts,
  formatDate,
  formatMoney,
  formatNumber,
  formatTime,
  isIndiaTimeZone,
  eventLocale,
  isMidnightInIndia,
} from "./locale-format";

// 10 Feb 2027, 04:00 UTC = 09:30 IST = 23:00 (9 Feb) in New York
const d = "2027-02-10T04:00:00.000Z";
const ny = { locale: "en-US", timeZone: "America/New_York" };

describe("formatDate", () => {
  it("keeps the stable India-time label when the viewer is unknown", () => {
    expect(formatDate(d)).toBe("10 Feb");
    expect(formatDate(d, { weekday: "short" })).toBe("Wed, 10 Feb");
  });

  it("uses the viewer's zone and locale once known", () => {
    expect(formatDate(d, {}, ny)).toBe("Feb 9");
    expect(formatDate(d, { weekday: "short" }, ny)).toBe("Tue, Feb 9");
    expect(formatDate(d, { year: true }, { locale: "en-GB", timeZone: "Europe/London" })).toBe("10 Feb 2027");
  });

  it("falls back on a bad zone or locale instead of throwing", () => {
    expect(formatDate(d, {}, { timeZone: "Not/AZone" })).toBe("10 Feb");
    expect(formatDate(null, {}, ny)).toBeNull();
  });
});

describe("dateTileParts", () => {
  it("splits day and month in the viewer's zone", () => {
    expect(dateTileParts(d)).toEqual({ day: "10", month: "Feb" });
    expect(dateTileParts(d, ny)).toEqual({ day: "9", month: "Feb" });
  });
});

describe("formatTime", () => {
  it("gives the fallback lower-case India time", () => {
    expect(formatTime(d)).toBe("9:30 am");
  });

  it("gives the viewer's clock, with the zone on request", () => {
    expect(formatTime(d, ny)).toBe("11:00 PM");
    expect(formatTime(d, ny, { withZone: true })).toBe("11:00 PM EST");
    expect(formatTime(d, { locale: "en-GB", timeZone: "Europe/London" })).toBe("4:00");
  });
});

describe("eventLocale", () => {
  it("keeps date-only starts and ends on their India day", () => {
    expect(formatDate("2027-02-09T18:30:00.000Z", {}, eventLocale("2027-02-09T18:30:00.000Z", ny))).toBe("Feb 10");
    const tokyo = { locale: "en-US", timeZone: "Asia/Tokyo" };
    expect(formatDate("2027-03-21T18:29:59.000Z", {}, eventLocale("2027-03-21T18:29:59.000Z", tokyo))).toBe("Mar 21");
  });

  it("moves timed events to the viewer's zone", () => {
    expect(eventLocale(d, ny)).toEqual(ny);
  });
});

describe("isMidnightInIndia / isIndiaTimeZone", () => {
  it("spots date-only events stored at midnight IST", () => {
    expect(isMidnightInIndia("2027-02-09T18:30:00.000Z")).toBe(true);
    expect(isMidnightInIndia(d)).toBe(false);
  });

  it("treats both IANA names and unknown as India", () => {
    expect(isIndiaTimeZone("Asia/Calcutta")).toBe(true);
    expect(isIndiaTimeZone(undefined)).toBe(true);
    expect(isIndiaTimeZone("America/New_York")).toBe(false);
  });
});

describe("formatNumber", () => {
  it("groups in lakhs only for Indian locales", () => {
    expect(formatNumber(1234567, "en-IN")).toBe("12,34,567");
    expect(formatNumber(1234567, "en-US")).toBe("1,234,567");
    expect(formatNumber(1234567)).toBe("12,34,567");
  });
});

describe("money", () => {
  it("maps a college's country to its currency, INR when unknown", () => {
    expect(currencyForCountry("India")).toBe("INR");
    expect(currencyForCountry("United States")).toBe("USD");
    expect(currencyForCountry("GB")).toBe("GBP");
    expect(currencyForCountry("germany")).toBe("EUR");
    expect(currencyForCountry(null)).toBe("INR");
    expect(currencyForCountry("Atlantis")).toBe("INR");
    expect(countryCode("usa")).toBe("US");
  });

  it("formats the stored currency without converting", () => {
    expect(formatMoney(2800)).toBe("₹2,800");
    expect(formatMoney(150000, "INR", "en-IN")).toBe("₹1,50,000");
    expect(formatMoney(150000, "INR", "en-US")).toBe("₹150,000");
    expect(formatMoney(45, "USD", "en-US")).toBe("$45");
    expect(formatMoney(1200.5, "GBP", "en-GB")).toBe("£1,200.50");
  });

  it("gives a bare symbol for labels", () => {
    expect(currencySymbol("INR")).toBe("₹");
    expect(currencySymbol("USD")).toBe("$");
    expect(currencySymbol("EUR")).toBe("€");
  });
});
