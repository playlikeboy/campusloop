import { describe, expect, it } from "vitest";

import { getCandidateParentDomains, isAcademicDomain, isPublicSuffix } from "./student-email-domains";

describe("isPublicSuffix", () => {
  it("treats shared registries as suffixes", () => {
    for (const d of ["edu", "ac.in", "ac.uk", "edu.au", "com.br", "ac.jp"]) expect(isPublicSuffix(d)).toBe(true);
  });

  it("does not flag institution domains", () => {
    for (const d of ["ox.ac.uk", "harvard.edu", "iitb.ac.in", "utoronto.ca", "ethz.ch"]) {
      expect(isPublicSuffix(d)).toBe(false);
    }
  });
});

describe("getCandidateParentDomains", () => {
  it("walks up to the institution domain and stops at shared suffixes", () => {
    expect(getCandidateParentDomains("student.harvard.edu")).toEqual(["harvard.edu"]);
    expect(getCandidateParentDomains("cs.ox.ac.uk")).toEqual(["ox.ac.uk"]);
    expect(getCandidateParentDomains("student.unimelb.edu.au")).toEqual(["unimelb.edu.au"]);
    expect(getCandidateParentDomains("kgpian.iitkgp.ac.in")).toEqual(["iitkgp.ac.in"]);
  });
});

describe("isAcademicDomain", () => {
  it("recognises academic suffixes worldwide", () => {
    for (const d of ["mit.edu", "student.mit.edu", "iitb.ac.in", "ox.ac.uk", "unimelb.edu.au", "tsinghua.edu.cn"]) {
      expect(isAcademicDomain(d)).toBe(true);
    }
  });

  it("rejects bare suffixes and ordinary domains", () => {
    for (const d of ["ac.uk", "edu.au", "gmail.com", "example.org"]) expect(isAcademicDomain(d)).toBe(false);
  });
});
