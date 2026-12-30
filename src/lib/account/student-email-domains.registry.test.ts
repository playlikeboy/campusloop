import { describe, expect, it } from "vitest";
import {
  DOMAIN_TO_SLUG_MAP,
  getCandidateParentDomains,
  getInstitutionEmailFormat,
  INSTITUTION_EMAIL_FORMATS,
  isPublicSuffix,
  VERIFIED_STUDENT_EMAIL_DOMAINS,
} from "./student-email-domains";
import { classifyEmailDomain } from "./trust";

describe("getCandidateParentDomains", () => {
  it("lists every parent of a nested address, nearest first", () => {
    expect(getCandidateParentDomains("lab.cse.iitkgp.ac.in")).toEqual(["cse.iitkgp.ac.in", "iitkgp.ac.in"]);
  });

  it("finds no parent above a college's own domain, a shared suffix or nothing", () => {
    for (const domain of ["iitkgp.ac.in", "manipal.edu", "ac.in", "edu", ""]) {
      expect(getCandidateParentDomains(domain), domain).toEqual([]);
    }
  });
});

describe("the curated list of student email domains", () => {
  const domains = Object.keys(DOMAIN_TO_SLUG_MAP);

  // One entry such as "gmail.com" or "ac.in" would give strangers a college and its tick.
  it("holds no personal mail provider and no suffix that colleges share", () => {
    expect(domains.length).toBeGreaterThan(100);
    expect(domains.filter((domain) => classifyEmailDomain(`student@${domain}`) === "personal")).toEqual([]);
    expect(domains.filter((domain) => isPublicSuffix(domain))).toEqual([]);
  });

  it("maps every domain to a college that lists it", () => {
    for (const [domain, slug] of Object.entries(DOMAIN_TO_SLUG_MAP)) {
      expect(VERIFIED_STUDENT_EMAIL_DOMAINS[slug], domain).toContain(domain);
    }
  });
});

describe("getInstitutionEmailFormat", () => {
  it("describes how IIT (ISM) Dhanbad writes student addresses", () => {
    const format = getInstitutionEmailFormat("iitism");
    expect(format).toMatchObject({
      pattern: "<admission_number>@<branch>.iitism.ac.in",
      example: "20je0221@cse.iitism.ac.in",
    });
    expect(format?.idType).toContain("Admission Number");
    expect(format?.departmentSubdomains).toEqual(expect.arrayContaining(["cse", "mech", "pe"]));
  });

  it.each([
    ["iitkgp", "kgpian.iitkgp.ac.in"],
    ["iitm", "smail.iitm.ac.in"],
    ["bitspilani", "bits-pilani.ac.in"],
  ])("names the student domain of %s", (slug, domain) => {
    expect(getInstitutionEmailFormat(slug)?.pattern).toContain(domain);
  });

  it("finds the format from an address of the college, also from a department it does not list", () => {
    const format = INSTITUTION_EMAIL_FORMATS.iitism;
    expect(getInstitutionEmailFormat("cse.iitism.ac.in")).toBe(format);
    expect(getInstitutionEmailFormat("@New-Dept.iitism.ac.in")).toBe(format);
  });

  it("knows no format for another domain", () => {
    for (const domain of ["gmail.com", "ac.in", "notiitism.ac.in", ""]) {
      expect(getInstitutionEmailFormat(domain), domain).toBeNull();
    }
  });
});
