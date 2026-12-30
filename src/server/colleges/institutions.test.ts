import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

type College = { id: string; slug: string; name: string; websiteDomain: string | null; domains: string[] };

const college = (slug: string, overrides: Partial<College> = {}): College => ({
  id: `inst-${slug}`,
  slug,
  name: `College ${slug}`,
  websiteDomain: null,
  domains: [],
  ...overrides,
});

/** The colleges "in the database". Each test sets its own list. */
let directory: College[] = [];

/** Reads a WHERE clause and returns the colleges it selects: by domain row, by website or by id and slug. */
function select(where: SQL): College[] {
  const { sql, params } = new PgDialect().sqlToQuery(where);
  const wanted = new Set(params);
  if (sql.includes('"institution_domains"."domain"')) {
    return directory.filter((c) => c.domains.some((domain) => wanted.has(domain)));
  }
  if (sql.includes('"website_domain"')) return directory.filter((c) => wanted.has(c.websiteDomain));
  return directory.filter((c) => wanted.has(c.slug) || wanted.has(c.id));
}

const joined = {
  from: () => joined,
  innerJoin: () => joined,
  where: (where: SQL) => ({ limit: async (count: number) => select(where).slice(0, count) }),
};

vi.mock("@/server/db", () => ({
  getDb: () => ({
    select: () => joined,
    query: {
      institutions: {
        findFirst: async ({ where }: { where: SQL }) => {
          const [found] = select(where);
          return found && { ...found, domains: found.domains.map((domain) => ({ domain })) };
        },
      },
      institutionDomains: {
        findFirst: async ({ where }: { where: SQL }) => {
          const [found] = select(where);
          return found && { institutionId: found.id, institution: found };
        },
      },
    },
  }),
}));

const {
  findInstitutionByDomain,
  findWhitelistedDomain,
  getInstitutionAllowedDomains,
  validateEmailDomainForInstitution,
} = await import("./institutions");

const kharagpur = college("iitkgp", {
  name: "IIT Kharagpur",
  websiteDomain: "iitkgp.ac.in",
  domains: ["iitkgp.ac.in"],
});

/** Real student addresses that students of these colleges sign up with. */
const STUDENT_DOMAINS = [
  ["iitkgp", "kgpian.iitkgp.ac.in"],
  ["iitm", "smail.iitm.ac.in"],
  ["vit", "vitstudent.ac.in"],
  ["manipal", "learner.manipal.edu"],
  ["bitspilani", "pilani.bits-pilani.ac.in"],
  ["bitspilani", "goa.bits-pilani.ac.in"],
  ["bitspilani", "hyderabad.bits-pilani.ac.in"],
  ["iiit", "students.iiit.ac.in"],
  ["iiit", "research.iiit.ac.in"],
  ["amity", "s.amity.edu"],
  ["pec", "pec.edu.in"],
  ["nitk", "nitk.edu.in"],
  ["nitw", "student.nitw.ac.in"],
  ["vnit", "students.vnit.ac.in"],
  ["amu", "myamu.ac.in"],
  ["cuchd", "cumail.in"],
  ["upes", "stu.upes.ac.in"],
  ["amrita", "students.amrita.edu"],
  ["annauniv", "ceg.annauniv.edu"],
  ["jadavpuruniversity", "jdvu.ac.in"],
  ["pict", "pict.edu"],
  ["vitpune", "learner.vierp.in"],
  ["dsce", "dsce.edu.in"],
  ["mait", "mait.ac.in"],
  ["sscbs", "sscbs.du.ac.in"],
  ["iitism", "cse.iitism.ac.in"],
  ["iitism", "mech.iitism.ac.in"],
  ["iitism", "pe.iitism.ac.in"],
  ["iitism", "iitism.ac.in"],
] as const;

/** Addresses that contain a college's domain but belong to somebody else. */
const LOOKALIKES = ["notiitkgp.ac.in", "evil-iitkgp.ac.in", "iitkgp.ac.in.evil.com", "iitkgp.com"];

beforeEach(() => {
  directory = [kharagpur];
});

describe("which college an email domain belongs to", () => {
  it.each(STUDENT_DOMAINS)(
    "knows students of %s by @%s without a domain row in the database",
    async (slug, domain) => {
      directory = [...new Set(STUDENT_DOMAINS.map(([name]) => name))].map((name) => college(name));
      expect((await findInstitutionByDomain(domain))?.slug).toBe(slug);
      expect((await findWhitelistedDomain(domain))?.institution.slug).toBe(slug);
      expect(await validateEmailDomainForInstitution(`student@${domain}`, slug)).toMatchObject({
        valid: true,
      });
    }
  );

  it("follows a department address up to the college's domain row", async () => {
    expect((await findInstitutionByDomain("lab.dept.iitkgp.ac.in"))?.slug).toBe("iitkgp");
    expect((await findWhitelistedDomain("lab.dept.iitkgp.ac.in"))?.institutionId).toBe("inst-iitkgp");
  });

  it("falls back to the domain of the college's website", async () => {
    directory = [college("smalltown", { websiteDomain: "smalltown.ac.in" })];
    expect((await findInstitutionByDomain("smalltown.ac.in"))?.slug).toBe("smalltown");
    expect((await findInstitutionByDomain("mail.smalltown.ac.in"))?.slug).toBe("smalltown");
  });

  it.each([" @IITKGP.AC.IN ", " @KGPIAN.IITKGP.AC.IN "])(
    "ignores capitals, spaces and a leading @ (%j)",
    async (domain) => {
      expect((await findInstitutionByDomain(domain))?.slug).toBe("iitkgp");
      expect((await findWhitelistedDomain(domain))?.institutionId).toBe("inst-iitkgp");
    }
  );

  it.each([...LOOKALIKES, "ac.in", "edu", "gmail.com", "", "@"])(
    "finds no college for %j",
    async (domain) => {
      expect(await findInstitutionByDomain(domain)).toBeNull();
      expect(await findWhitelistedDomain(domain)).toBeNull();
    }
  );
});

describe("getInstitutionAllowedDomains", () => {
  it("joins the stored domains, the website and the curated list, each once", async () => {
    directory = [{ ...kharagpur, domains: ["IITKGP.ac.in", "extra.iitkgp.ac.in"] }];
    const { institution, domains, emailFormat } = await getInstitutionAllowedDomains(" iitkgp ");
    expect(institution).toMatchObject({ id: "inst-iitkgp", name: "IIT Kharagpur" });
    expect(domains).toEqual(
      expect.arrayContaining(["iitkgp.ac.in", "extra.iitkgp.ac.in", "kgpian.iitkgp.ac.in"])
    );
    expect(new Set(domains).size).toBe(domains.length);
    expect(emailFormat?.pattern).toContain("kgpian.iitkgp.ac.in");
  });

  it("gives an unknown college nothing", async () => {
    expect(await getInstitutionAllowedDomains("nowhere")).toEqual({
      institution: null,
      domains: [],
      emailFormat: null,
    });
  });
});

describe("validateEmailDomainForInstitution", () => {
  it.each(["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "GMAIL.com"])(
    "refuses a personal @%s address, with and without a college",
    async (domain) => {
      for (const slug of [undefined, "iitkgp"]) {
        const result = await validateEmailDomainForInstitution(`student@${domain}`, slug);
        expect(result.valid).toBe(false);
        expect(result.error).toContain("Personal email");
      }
    }
  );

  it("refuses the address of another college and says which ones fit", async () => {
    const result = await validateEmailDomainForInstitution("student@vitstudent.ac.in", "iitkgp");
    expect(result).toMatchObject({ valid: false, collegeName: "IIT Kharagpur" });
    expect(result.error).toContain("'@vitstudent.ac.in' is not recognized for IIT Kharagpur");
    expect(result.allowedDomains).toContain("kgpian.iitkgp.ac.in");
  });

  it.each(LOOKALIKES)("refuses the lookalike @%s", async (domain) => {
    expect((await validateEmailDomainForInstitution(`student@${domain}`, "iitkgp")).valid).toBe(false);
  });

  it("takes any department address of the chosen college", async () => {
    expect(await validateEmailDomainForInstitution("student@new-dept.iitkgp.ac.in", "iitkgp")).toMatchObject({
      valid: true,
      collegeName: "IIT Kharagpur",
    });
  });

  it("without a chosen college, takes a listed college's address and any academic domain", async () => {
    expect(await validateEmailDomainForInstitution("student@kgpian.iitkgp.ac.in")).toMatchObject({
      valid: true,
      collegeName: "IIT Kharagpur",
    });
    expect(await validateEmailDomainForInstitution("student@Unlisted.AC.in")).toEqual({
      valid: true,
      normalizedDomain: "unlisted.ac.in",
    });
  });

  it("without a chosen college, refuses a domain that is neither listed nor academic", async () => {
    const result = await validateEmailDomainForInstitution("student@randomstartup.io");
    expect(result.valid).toBe(false);
    expect(result.error).toContain("must be an academic domain");
  });

  it.each(["student@", "", "  "])("refuses %j, which has no domain", async (input) => {
    expect(await validateEmailDomainForInstitution(input)).toMatchObject({
      valid: false,
      normalizedDomain: "",
    });
  });
});
