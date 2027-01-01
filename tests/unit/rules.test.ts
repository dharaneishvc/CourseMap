import { describe, expect, it } from "vitest";
import {
  addRows, baseOf, codeProblem, creditLabel, groupHeading, ltp, marksRatio, marksTotal, normCode, pickExisting, safeCell, safeNext, slugify, toCsv, yearOf,
} from "@/lib/rules";
import { cleanDetails } from "@/lib/types";

describe("codes", () => {
  it("normalises typed codes", () => {
    expect(normCode(" 23 cs202 ")).toBe("23CS202");
  });
  it("explains bad codes", () => {
    expect(codeProblem("")).toMatch(/Enter/);
    expect(codeProblem("CS202")).toMatch(/two-digit year/);
    expect(codeProblem("23")).toMatch(/after the year/);
    expect(codeProblem("23CS_202")).toMatch(/capital letters/);
    expect(codeProblem(`23${"A".repeat(40)}`)).toMatch(/too long/);
    expect(codeProblem("23BTECH-CSE")).toBeNull();
  });
  it("reads year and base code", () => {
    expect(yearOf("23CS202")).toBe(2023);
    expect(yearOf("99CS202")).toBe(1999);
    expect(baseOf("23BTECH-CSE")).toBe("BTECH-CSE");
  });
});

describe("dropdown values", () => {
  it("reuses an existing value whatever the case and spaces", () => {
    expect(pickExisting(" ug ", ["UG", "PG"])).toBe("UG");
    expect(pickExisting("Diploma  Course", ["UG"])).toBe("Diploma Course");
    expect(pickExisting("  ", ["UG"])).toBeNull();
  });
});

describe("credits and marks", () => {
  it("labels credit types", () => {
    expect(creditLabel(3, "graded")).toBe("3");
    expect(creditLabel(2, "pass_fail")).toBe("2 P/F");
    expect(creditLabel(null, "pass_fail")).toBe("P/F");
    expect(creditLabel(0, "non_credit")).toBe("NC");
    expect(creditLabel(1.5, "graded")).toBe("1.5");
    expect(creditLabel(null, "graded")).toBe("");
  });
  it("shows L-T-P only when given", () => {
    expect(ltp(3, 0, 2)).toBe("3-0-2");
    expect(ltp(null, null, null)).toBe("");
    expect(ltp(3, null, null)).toBe("3-0-0");
  });
  it("adds marks and works out the ratio", () => {
    const marks = [
      { name: "Mid", side: "internal" as const, weight: 30 },
      { name: "Lab", side: "internal" as const, weight: 20 },
      { name: "End", side: "external" as const, weight: 50 },
    ];
    expect(marksTotal(marks)).toBe(100);
    expect(marksRatio(marks)).toBe("50:50");
    expect(marksRatio([])).toBe("");
    expect(marksTotal([6.2, 32.5, 27.1, 34.2].map((weight) => ({ name: "Part", side: "internal", weight })))).toBe(100);
  });
  it("totals rows and skips rows without credits", () => {
    const t = addRows([{ l: 3, t: 0, p: 2, credits: 4 }, { l: null, t: null, p: null, credits: null }, { l: 2, t: 1, p: 0, credits: 3 }]);
    expect(t).toEqual({ l: 5, t: 1, p: 2, credits: 7, hasCredits: true });
    expect(addRows([{ l: 1, t: 0, p: 0, credits: null }]).hasCredits).toBe(false);
  });
});

describe("headings and slugs", () => {
  it("groups programs", () => {
    expect(groupHeading("UG", 4)).toBe("4-year UG");
    expect(groupHeading("Certificate", 0.5)).toBe("6-month Certificate");
    expect(groupHeading("Minor", null)).toBe("Minor");
  });
  it("makes tab slugs", () => {
    expect(slugify("Semester 3")).toBe("semester-3");
    expect(slugify("Électif — A")).toBe("electif-a");
    expect(slugify("സെമസ്റ്റർ 1")).toBe("സെമസ്റ്റർ-1".normalize("NFKD")); // not just "1", or two tabs would share an address
    expect(slugify("!!!")).toBe("tab");
  });
});

describe("safety", () => {
  it("only follows local paths after sign-in", () => {
    expect(safeNext("/admin/courses/3?tab=a#top")).toBe("/admin/courses/3?tab=a#top");
    // Browsers drop tabs and line breaks, so "/<tab>/evil" is "//evil" to them.
    for (const bad of ["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n\\evil.com", "https://evil.com", "", null]) expect(safeNext(bad)).toBe("/admin");
  });
  it("stops spreadsheet formulas and quotes CSV cells", () => {
    expect(safeCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(safeCell(null)).toBe("");
    expect(toCsv(["a", "b"], [["x,y", 'say "hi"'], [1, null]])).toBe('a,b\r\n"x,y","say ""hi"""\r\n1,\r\n');
  });
});

describe("course details", () => {
  it("drops empty rows and CO-PO rows of removed outcomes", () => {
    const d = cleanDetails({
      objectives: ["Learn", " "],
      outcomes: [{ code: "CO1", text: "Do", level: "" }, { code: "", text: "", level: "" }],
      copo: { CO1: { PO1: 3, PO2: 0 }, CO9: { PO1: 2 } },
      marks: [{ name: "", side: "internal", weight: 0, note: "" }],
    });
    expect(d).toEqual({ objectives: ["Learn"], outcomes: [{ code: "CO1", text: "Do", level: "" }], copo: { CO1: { PO1: 3 } } });
  });
});
