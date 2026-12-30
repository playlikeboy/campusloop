import { beforeEach, expect, it, vi } from "vitest";
import { createFakeDb, type FakeDb } from "@/test/fake-db";

let db: FakeDb;
vi.mock("@/server/db", () => ({ getDb: () => db }));

const { minorContactRefusal } = await import("./minor-contact");

const ADULT = "2001-06-05";
const MINOR = `${new Date().getUTCFullYear() - 15}-01-01`;

beforeEach(() => {
  db = createFakeDb();
});

const ask = (mine: string | null, theirs: { dob: string | null; isAi?: boolean }) => {
  db.rows.userProfiles = [{ isAi: false, ...theirs }];
  return minorContactRefusal({ id: "me", dob: mine }, "them");
};

it("leaves adults and members without a birth date alone", async () => {
  expect(await ask(ADULT, { dob: ADULT })).toBeNull();
  expect(await ask(null, { dob: null })).toBeNull();
  expect(db.query.follows.findFirst).not.toHaveBeenCalled();
});

it("tells a member under 18 what the rule is", async () => {
  expect(await ask(MINOR, { dob: ADULT })).toContain("Until you are 18");
});

it("does not tell an adult that the other person is under 18", async () => {
  expect(await ask(ADULT, { dob: MINOR })).toBe("You can't message this person");
});

it("lets people who follow each other through", async () => {
  db.rows.follows = [{ id: "f1" }];
  expect(await ask(MINOR, { dob: ADULT })).toBeNull();
  expect(await ask(ADULT, { dob: MINOR })).toBeNull();
});

it("lets a member under 18 talk to Loopy", async () => {
  expect(await ask(MINOR, { dob: null, isAi: true })).toBeNull();
});
