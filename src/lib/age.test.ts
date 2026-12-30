import { describe, expect, it } from "vitest";
import { ageStatus, birthDateBounds, isBirthDateChangeAllowed } from "./age";

const on = (day: string, time = "12:00:00Z") => new Date(`${day}T${time}`);
const NOW = on("2026-12-30");

describe("ageStatus", () => {
  it("turns adult on the 18th birthday itself, not the day before", () => {
    expect(ageStatus("2008-12-31", NOW)).toBe("minor");
    expect(ageStatus("2008-12-30", NOW)).toBe("adult");
    expect(ageStatus("2008-12-29", NOW)).toBe("adult");
  });

  it("counts the whole birthday, from the first to the last second of the UTC day", () => {
    expect(ageStatus("2008-12-30", on("2026-12-29", "23:59:59Z"))).toBe("minor");
    expect(ageStatus("2008-12-30", on("2026-12-30", "00:00:00Z"))).toBe("adult");
    expect(ageStatus("2008-12-30", on("2026-12-30", "23:59:59Z"))).toBe("adult");
  });

  it("compares the month before the day", () => {
    expect(ageStatus("2008-11-30", on("2026-12-01"))).toBe("adult");
    expect(ageStatus("2008-12-01", on("2026-11-30"))).toBe("minor");
  });

  it("gives someone born on 29 February their birthday on 1 March in a common year", () => {
    expect(ageStatus("2008-02-29", on("2026-02-28"))).toBe("minor");
    expect(ageStatus("2008-02-29", on("2026-03-01"))).toBe("adult");
  });

  it("works when today is 29 February", () => {
    expect(ageStatus("2010-02-28", on("2028-02-29"))).toBe("adult");
    expect(ageStatus("2010-03-01", on("2028-02-29"))).toBe("minor");
  });

  it("knows a baby and a 120 year old, and nothing outside that", () => {
    expect(ageStatus("2026-12-30", NOW)).toBe("minor");
    expect(ageStatus("1905-12-31", NOW)).toBe("adult");
    expect(ageStatus("1905-12-30", NOW)).toBe("unknown");
    expect(ageStatus("0001-01-01", NOW)).toBe("unknown");
  });

  it("treats a future date as unknown", () => {
    expect(ageStatus("2026-12-31", NOW)).toBe("unknown");
    expect(ageStatus("2050-01-01", NOW)).toBe("unknown");
  });

  it.each(["2005-02-30", "2005-02-29", "2005-04-31", "2005-13-01", "2005-00-10", "2005-06-00", "1900-02-29"])(
    "treats the impossible date %s as unknown",
    (dob) => {
      expect(ageStatus(dob, NOW)).toBe("unknown");
    }
  );

  it.each([null, undefined, "", "   ", "2005", "05-06-2001", "2001/06/05", "2001-6-5", "2001-06-05T00:00:00Z", "abc"])(
    "treats the malformed value %j as unknown",
    (dob) => {
      expect(ageStatus(dob, NOW)).toBe("unknown");
    }
  );

  it("ignores spaces around a good date", () => {
    expect(ageStatus(" 2001-06-05 ", NOW)).toBe("adult");
  });

  it("does not trust a value that is not text", () => {
    expect(ageStatus(20010605 as unknown as string, NOW)).toBe("unknown");
  });
});

describe("birthDateBounds", () => {
  it.each(["2026-12-30", "2026-01-01", "2026-02-28", "2026-03-01", "2028-02-29"])(
    "agrees with ageStatus for every birth date near each edge on %s",
    (today) => {
      const now = on(today);
      const { tooOld, adultCutoff, today: last } = birthDateBounds(now);
      const compare = (dob: string) => {
        if (dob > tooOld && dob <= adultCutoff) return "adult";
        return dob > adultCutoff && dob <= last ? "minor" : "unknown";
      };
      for (const yearsAgo of [121, 18, 0]) {
        const start = Date.UTC(now.getUTCFullYear() - yearsAgo, now.getUTCMonth(), now.getUTCDate() - 40);
        for (let i = 0; i < 80; i++) {
          const dob = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
          expect(compare(dob), dob).toBe(ageStatus(dob, now));
        }
      }
    }
  );
});

describe("isBirthDateChangeAllowed", () => {
  it("lets an adult or someone without a date set any date", () => {
    expect(isBirthDateChangeAllowed("2001-06-05", "2010-06-05", NOW)).toBe(true);
    expect(isBirthDateChangeAllowed("2001-06-05", null, NOW)).toBe(true);
    expect(isBirthDateChangeAllowed(null, "2001-06-05", NOW)).toBe(true);
    expect(isBirthDateChangeAllowed("not a date", "2001-06-05", NOW)).toBe(true);
  });

  it("stops someone under 18 from becoming an adult or clearing the date", () => {
    expect(isBirthDateChangeAllowed("2010-06-05", "2001-06-05", NOW)).toBe(false);
    expect(isBirthDateChangeAllowed("2010-06-05", null, NOW)).toBe(false);
    expect(isBirthDateChangeAllowed("2010-06-05", "", NOW)).toBe(false);
    expect(isBirthDateChangeAllowed("2010-06-05", "2010-02-31", NOW)).toBe(false);
  });

  it("stops someone under 18 from moving their 18th birthday closer", () => {
    expect(isBirthDateChangeAllowed("2010-06-05", "2008-12-31", NOW)).toBe(false);
  });

  it("lets someone under 18 save the same date again, or a later one", () => {
    expect(isBirthDateChangeAllowed("2010-06-05", "2010-06-05", NOW)).toBe(true);
    expect(isBirthDateChangeAllowed("2010-06-05", "2011-06-05", NOW)).toBe(true);
  });

  it("lets a member correct the date once they are 18", () => {
    expect(isBirthDateChangeAllowed("2010-06-05", "2001-06-05", on("2028-06-05"))).toBe(true);
  });
});
