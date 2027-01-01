import { expect, test, type Page } from "@playwright/test";

async function noSideScroll(page: Page) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra).toBeLessThanOrEqual(0);
}

async function viewAs(page: Page, email: string, lands = /\/admin$/) {
  await page.goto("/login");
  const row = page.getByRole("listitem").filter({ hasText: new RegExp(`^${email.replace(/\./g, "\\.")}`) });
  await row.getByRole("button", { name: "View as" }).click();
  await expect(page).toHaveURL(lands);
}

/** The request a signed-in browser makes when a link is tapped, sent again by someone who is not signed in. */
async function replaySignedOut(page: Page, link: string, path: string) {
  const asked = page.waitForRequest((r) => new URL(r.url()).pathname === path && r.headers().rsc === "1"
    && !r.headers()["next-router-prefetch"] && !r.headers()["next-router-segment-prefetch"]);
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: link }).click();
  const request = await asked;
  const headers = Object.fromEntries(Object.entries(request.headers()).filter(([name]) => /^(rsc|next-)/.test(name)));
  return (await fetch(request.url(), { headers, redirect: "manual" })).text();
}

const desktopOnly = (name: string) => test.skip(name !== "desktop", "the same on every screen size");

test("program list → syllabus → course page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Programs" })).toBeVisible();
  await noSideScroll(page);

  await page.getByRole("link", { name: "B.Tech Computer Science and Engineering" }).click();
  await expect(page).toHaveURL(/\/programs\/23BTECH-CSE$/);
  await page.getByRole("tab", { name: "Semester 3" }).click();
  await expect(page.getByRole("tabpanel", { name: "Semester 3" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Semester 4" })).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Semester 4" })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tabpanel", { name: "Semester 3" })).toBeVisible();
  await noSideScroll(page);

  await page.getByRole("tabpanel").getByRole("link", { name: "23CS202" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Data Structures and Algorithms" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Offered in" }).getByRole("link", { name: "23BTECH-ECE" })).toBeVisible();
  await noSideScroll(page);
});

test("curriculum and full syllabus PDFs hold every tab and every course", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { printed: number };
    w.printed = 0;
    window.print = () => { w.printed++; };
  });
  const printed = () => page.evaluate(() => (window as unknown as { printed: number }).printed);

  await page.goto("/programs/23BTECH-CSE");
  await page.getByRole("link", { name: "Curriculum PDF" }).click();
  await expect(page).toHaveURL(/\/programs\/23BTECH-CSE\/curriculum$/);
  await expect(page).toHaveTitle("23BTECH-CSE Curriculum");
  for (const tab of ["Semester 1", "Semester 5", "Semester 8", "Elective Artificial Intelligence", "Elective Cloud and Systems", "Free Electives"]) {
    await expect(page.getByRole("heading", { level: 3, name: tab, exact: true })).toBeVisible();
  }
  await expect(page.getByText("Free Elective 1 (choose from Free Electives)")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Professional Elective 1", exact: true })).toBeVisible();
  await expect(page.getByText(/^Total credits: \d+/)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /^23CS202 / })).toHaveCount(0);
  await expect.poll(printed).toBe(1);
  await page.getByRole("button", { name: "Save as PDF" }).click();
  expect(await printed()).toBe(2);
  await noSideScroll(page);
  const codes = [...new Set(await page.locator("tbody td:first-child a").allTextContents())];
  expect(codes.length).toBeGreaterThan(30);

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("link", { name: "← Back to program" })).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "B.Tech Computer Science and Engineering" })).toBeVisible();
  await page.emulateMedia({ media: "screen" });

  await page.getByRole("link", { name: "← Back to program" }).click();
  await page.route("**/programs/23BTECH-CSE/full-syllabus?_rsc=*", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.getByRole("link", { name: "Full syllabus PDF" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Preparing…" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Curriculum PDF" })).toBeVisible();
  await expect(page).toHaveURL(/\/programs\/23BTECH-CSE\/full-syllabus$/);
  await expect(page).toHaveTitle("23BTECH-CSE Full syllabus");
  await expect(page.getByRole("heading", { level: 3, name: "Free Electives", exact: true })).toBeVisible();
  const courses = (await page.locator("article > h2").allTextContents()).map((t) => t.split(" ")[0]);
  expect(courses).toEqual(codes);
  const hacking = page.locator("article").filter({ has: page.getByRole("heading", { level: 2, name: "23CS416 Ethical Hacking" }) });
  await expect(hacking.getByRole("region", { name: "Prerequisites" }).getByRole("link", { name: "23CS315" })).toBeVisible();
  await expect(hacking.getByRole("region", { name: "Marks" })).toBeVisible();
  const dsa = page.locator("article").filter({ has: page.getByRole("heading", { level: 2, name: "23CS202 Data Structures and Algorithms" }) });
  for (const part of ["Objectives", "Units", "Course outcomes", "Marks", "Books", "Lab experiments"]) {
    await expect(dsa.getByRole("region", { name: part })).toBeVisible();
  }
  await expect(dsa.getByRole("heading", { level: 4, name: /^Unit 5: Algorithm design/ })).toBeVisible();
  await noSideScroll(page);

  expect((await page.request.get("/programs/23BTECH-CSE/other")).status()).toBe(404);
  expect((await page.request.get("/programs/26MTECH-DS/full-syllabus")).status()).toBe(404);
  expect((await page.request.get("/programs/23btech-cse/curriculum", { maxRedirects: 0 })).headers().location).toBe("/programs/23BTECH-CSE/curriculum");
});

test("the header and footer Help links open the guide", async ({ page }) => {
  const levels = page.getByRole("table", { name: "What each level can do" });
  await page.goto("/");
  const headerHelp = page.getByRole("banner").getByRole("link", { name: "Help", exact: true });
  await expect(headerHelp).toBeInViewport();
  await headerHelp.click();
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
  await expect(levels.getByRole("row", { name: /Publish, send back/ })).toBeVisible();
  await expect(levels.getByRole("columnheader", { name: "Editor" })).toBeVisible();
  const feedback = page.getByRole("region", { name: "Feedback and bug reports" });
  await expect(feedback.getByRole("link", { name: "LinkedIn" })).toHaveAttribute("href", "https://www.linkedin.com/in/dharaneishvc");
  await expect(feedback.getByRole("link", { name: "GitHub" })).toHaveAttribute("href", "https://github.com/dharaneishvc");
  await expect(feedback.getByRole("link", { name: "LinkedIn" })).toHaveAttribute("target", "_blank");
  await expect(feedback).not.toContainText("@");
  await page.getByRole("navigation", { name: "On this page" }).getByRole("link", { name: "Feedback and bug reports" }).click();
  await expect(page).toHaveURL(/\/help#feedback$/);
  await noSideScroll(page);

  await page.goto("/search");
  await page.getByRole("contentinfo").getByRole("link", { name: "Help", exact: true }).click();
  await expect(page).toHaveURL(/\/help$/);
  await expect(levels).toBeVisible();
});

test("search finds courses and programs", async ({ page }) => {
  await page.goto("/search?q=data");
  await expect(page.getByRole("link", { name: "23CS202" })).toBeVisible();
  await expect(page.getByRole("link", { name: "24CERT-DA" })).toBeVisible();
  await noSideScroll(page);
});

test("drafts stay hidden from the public", async ({ page }) => {
  const res = await page.goto("/programs/26MTECH-DS");
  expect(res?.status()).toBe(404);
});

test("drafts stay hidden when only part of an admin page is asked for", async ({ page }, testInfo) => {
  desktopOnly(testInfo.project.name);
  await viewAs(page, "editor@sample.edu");
  expect(await replaySignedOut(page, "Programs", "/admin/programs")).not.toContain("26MTECH-DS");
  expect(await replaySignedOut(page, "Courses", "/admin/courses")).not.toContain("27AI310");
});

test("made-up addresses are not errors", async ({ page }, testInfo) => {
  desktopOnly(testInfo.project.name);
  await viewAs(page, "admin@sample.edu");
  for (const [path, status] of [
    ["/search?q=%00", 200], ["/programs/%00", 404], ["/programs/BTECH-CSE?joined=99999", 200], ["/admin/programs/99999999999", 404], ["/admin/log?page=1e300", 200],
  ] as const) expect((await page.request.get(path)).status(), path).toBe(status);
});

test("an editor copies a syllabus and an admin publishes it with working elective links", async ({ page, request }, testInfo) => {
  const year = { desktop: 28, tablet: 29, mobile: 30 }[testInfo.project.name];
  const code = `${year}BTECH-CSE`;
  await viewAs(page, "editor@sample.edu");
  await page.goto("/admin/programs");
  await page.getByRole("link", { name: "23BTECH-CSE", exact: true }).click();
  await page.getByLabel("New code").fill(code);
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page).toHaveURL(/copied=1$/);
  const editorUrl = page.url();
  await page.getByLabel("Program to copy from").selectOption("23BTECH-ECE");
  await page.getByLabel("Tab to copy").selectOption({ label: "Free Electives" });
  await page.getByLabel("Title of the copy").fill("Electives from ECE");
  await page.getByRole("button", { name: "Copy tab" }).click();
  await expect(page.getByRole("article", { name: "Electives from ECE" }).getByRole("link", { name: "23MG311" })).toBeVisible();
  await noSideScroll(page);
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Waiting for review. An admin can publish it or send it back for changes.")).toBeVisible();
  expect((await request.get(`/programs/${code}`)).status()).toBe(404);

  await viewAs(page, "admin@sample.edu");
  await page.goto(editorUrl);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByRole("button", { name: "Unpublish" })).toBeVisible();
  await page.goto(`/programs/${code}`);
  await page.getByRole("tab", { name: "Semester 7" }).click();
  await page.getByRole("button", { name: /Free Elective 1/ }).click();
  await expect(page.getByRole("tabpanel", { name: "Free Electives" }).getByRole("link", { name: "23HU311" })).toBeVisible();
  await page.getByRole("tab", { name: "Elective Artificial Intelligence" }).click();
  await expect(page.getByRole("tabpanel", { name: "Elective Artificial Intelligence" }).getByRole("link", { name: "23AI302" })).toBeVisible();
  await noSideScroll(page);
  await page.goto(editorUrl);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Unpublish" }).click();
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeVisible();
});

test("two editors: the second to save is told, and can save again after reloading", async ({ page, browser }, testInfo) => {
  desktopOnly(testInfo.project.name);
  const open = async (p: Page) => {
    await p.goto("/admin/programs");
    await p.getByRole("link", { name: "26MTECH-DS", exact: true }).click();
    return p.locator("form").filter({ has: p.getByRole("button", { name: "Save details" }) });
  };
  const other = await (await browser.newContext()).newPage();
  await viewAs(page, "editor@sample.edu");
  await viewAs(other, "maths.editor@sample.edu");
  const mine = await open(page), theirs = await open(other);
  await theirs.getByLabel("Title", { exact: true }).fill("Data Science, by the other editor");
  await theirs.getByRole("button", { name: "Save details" }).click();
  await expect(theirs.getByRole("status")).toHaveText("Saved.");

  // Adding a tab refreshes this page, but the details form is still the one opened before the other save.
  await page.getByPlaceholder("Semester 9, Elective AI").fill("Semester 3");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("article", { name: "Semester 3" })).toBeVisible();
  await mine.getByLabel("Title", { exact: true }).fill("Data Science, by me");
  await mine.getByRole("button", { name: "Save details" }).click();
  await expect(mine.getByRole("alert")).toContainText("Someone else changed this program");
  await expect(mine.getByLabel("Title", { exact: true })).toHaveValue("Data Science, by me");

  await page.reload();
  await expect(mine.getByLabel("Title", { exact: true })).toHaveValue("Data Science, by the other editor");
  for (const title of ["First save", "Second save in a row"]) {
    await mine.getByLabel("Title", { exact: true }).fill(title);
    await mine.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }
  await other.context().close();
});

test("a save that gets no answer keeps what was typed", async ({ page, context }, testInfo) => {
  desktopOnly(testInfo.project.name);
  await viewAs(page, "editor@sample.edu");
  await page.goto("/admin/programs");
  await page.getByRole("link", { name: "26MTECH-DS", exact: true }).click();
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Save details" }) });
  await form.getByLabel("Overview").fill("A long overview typed on a train");
  await context.setOffline(true);
  await form.getByRole("button", { name: "Save details" }).click();
  await expect(form.getByRole("alert")).toContainText("No answer from the server");
  await expect(form.getByLabel("Overview")).toHaveValue("A long overview typed on a train");
  await context.setOffline(false);
  await form.getByRole("button", { name: "Save details" }).click();
  await expect(form.getByRole("status")).toHaveText("Saved.");
});

test("renaming a course outcome keeps every CO-PO row", async ({ page }, testInfo) => {
  desktopOnly(testInfo.project.name);
  await viewAs(page, "editor@sample.edu");
  await page.goto("/admin/courses");
  await page.locator("#new [name=code]").fill("31E2E101");
  await page.locator("#new [name=title]").fill("Outcomes test");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/courses\/\d+$/);
  for (const n of [1, 2]) {
    await page.getByRole("button", { name: "+ Add outcome" }).click();
    await page.getByLabel(`CO${n} to PO${n}`, { exact: true }).selectOption(String(n));
  }
  await page.getByLabel("Outcome code").nth(1).press("Control+a");
  await page.getByLabel("Outcome code").nth(1).pressSequentially("CO10");
  await page.getByRole("button", { name: "Save course" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("CO1 to PO1", { exact: true })).toHaveValue("1");
  await expect(page.getByLabel("CO10 to PO2", { exact: true })).toHaveValue("2");
});

test("deleting a course leaves plain text in the syllabus, then the program is deleted", async ({ page }, testInfo) => {
  desktopOnly(testInfo.project.name);
  await viewAs(page, "admin@sample.edu");
  await page.goto("/admin/courses");
  await page.locator("#new [name=code]").fill("38DEL101");
  await page.locator("#new [name=title]").fill("Course to delete");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/courses\/\d+$/);
  const courseUrl = page.url();

  await page.goto("/admin/programs");
  await page.getByRole("link", { name: "23BTECH-CSE", exact: true }).click();
  await page.getByLabel("New code").fill("38BTECH-DEL");
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page).toHaveURL(/copied=1$/);
  const programUrl = page.url().replace(/\?.*$/, "");
  const sem1 = page.getByRole("article", { name: "Semester 1" });
  await sem1.getByPlaceholder("23CS202 or Data Structures").fill("38DEL101");
  await sem1.getByRole("button", { name: "Add course" }).click();
  await expect(sem1.getByRole("link", { name: "38DEL101" })).toBeVisible();

  await page.goto(courseUrl);
  let message = "";
  page.once("dialog", (d) => { message = d.message(); void d.accept(); });
  await page.getByRole("button", { name: "Delete draft" }).click();
  await expect(page.getByText("The course was deleted.")).toBeVisible();
  expect(message).toContain('It stays in 38BTECH-DEL as plain text marked "course removed"');
  expect((await page.request.get("/courses/38DEL101")).status()).toBe(404);

  await page.goto(programUrl);
  await expect(sem1.getByText("38DEL101 Course to delete (course removed)")).toBeVisible();
  await expect(sem1.getByRole("link", { name: "38DEL101" })).toHaveCount(0);

  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Delete draft" }).click();
  await expect(page.getByText("The program was deleted.")).toBeVisible();
  expect((await page.request.get(programUrl)).status()).toBe(404);
});

test("an editor proposes changes to a published program; students see them only once an admin publishes them", async ({ page }, testInfo) => {
  desktopOnly(testInfo.project.name);
  const electives = () => page.getByRole("tabpanel", { name: "Electives" });
  await viewAs(page, "editor@sample.edu");
  await page.goto("/admin/programs");
  await page.getByRole("link", { name: "23MINOR-AI", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/programs\/\d+$/);
  const liveUrl = page.url();
  await page.getByRole("button", { name: "Propose changes" }).click();
  await expect(page.getByText("Proposed changes to 23MINOR-AI.")).toBeVisible();
  const revisionUrl = page.url();
  expect(revisionUrl).not.toBe(liveUrl);
  await page.getByRole("button", { name: "Remove 23AI305 from this tab" }).click();
  await expect(page.getByRole("article", { name: "Electives" }).getByRole("link", { name: "23AI305" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "What changes" })).toContainText("Tab Electives");
  await page.getByRole("button", { name: "Send for review" }).click();
  await page.getByRole("button", { name: "Take back to edit" }).click();
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Waiting for review. An admin can publish it or send it back for changes.")).toBeVisible();
  await page.goto(liveUrl);
  await expect(page.getByRole("link", { name: "Open the proposed changes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Propose changes" })).toHaveCount(0);

  await page.goto("/programs/23MINOR-AI");
  await page.getByRole("tab", { name: "Electives" }).click();
  await expect(electives().getByRole("link", { name: "23AI305" })).toBeVisible();

  await viewAs(page, "admin@sample.edu");
  await page.goto(liveUrl);
  const confirmText = new Promise<string>((resolve) => page.once("dialog", (dialog) => { resolve(dialog.message()); void dialog.dismiss(); }));
  await page.getByRole("button", { name: "Delete program" }).click();
  expect(await confirmText).toContain("Its proposed changes are deleted too.");
  await page.goto("/admin");
  await page.locator("#review").getByRole("link", { name: "23MINOR-AI · proposed changes" }).click();
  await expect(page).toHaveURL(revisionUrl);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Publish changes" }).click();
  await expect(page.getByText("Changes published. Students see them now.")).toBeVisible();
  expect(page.url().replace(/\?.*$/, "")).toBe(liveUrl);
  expect((await page.request.get(revisionUrl)).status()).toBe(404);

  await page.goto("/programs/23MINOR-AI");
  await page.getByRole("tab", { name: "Electives" }).click();
  await expect(electives().getByRole("link", { name: "23AI304" })).toBeVisible();
  await expect(electives().getByRole("link", { name: "23AI305" })).toHaveCount(0);
});

test("an imported course can be saved from its page, and students see the note on a prerequisite", async ({ page }, testInfo) => {
  desktopOnly(testInfo.project.name);
  await viewAs(page, "admin@sample.edu");
  const load = async (kind: string, lines: string[]) => {
    await page.goto("/admin/import");
    await page.getByLabel("The file contains").selectOption({ label: kind });
    await page.getByLabel("CSV file").setInputFiles({ name: "file.csv", mimeType: "text/csv", buffer: Buffer.from(lines.join("\n")) });
    await page.getByRole("button", { name: "Check", exact: true }).click();
    await expect(page.getByText("Checked, nothing saved yet.")).toBeVisible();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(/^Saved\./)).toBeVisible();
  };
  await load("Courses", ["code,title,category,offered_by,l,t,p,credits,credit_type,replaces", "37CSV101,Imported,Core,,3,0,0,2.3,graded,"]);
  await load("Course details", ["course,part,no,title,text,hours,side,value", "37CSV101,unit,1,Intro,Topics,7.5,,", "37CSV101,marks,,Exam,,,external,66.7",
    "37CSV101,marks,,Quiz,,,internal,33.3", "37CSV101,prerequisite,,19MA101,grade B or above,,,"]);
  await page.goto("/admin/courses?q=37CSV101");
  await page.getByRole("link", { name: "37CSV101" }).click();
  await page.getByRole("button", { name: "Save course" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await page.goto("/courses/37CSV101");
  await expect(page.getByRole("region", { name: "Prerequisites" })).toContainText("19MA101 Calculus (grade B or above)");
});

test("pages opened by tapping links can be read offline", async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "this is for the installed phone app");
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.getByRole("link", { name: "B.Tech Computer Science and Engineering" }).click();
  await page.getByRole("tab", { name: "Semester 3" }).click();
  await page.getByRole("tabpanel").getByRole("link", { name: "23CS202" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Data Structures and Algorithms" })).toBeVisible();
  await expect.poll(() => page.evaluate(async () => !!(await caches.match("/courses/23CS202")))).toBe(true);
  await context.setOffline(true);
  await page.goto("/courses/23CS202");
  await expect(page.getByRole("heading", { level: 1, name: "Data Structures and Algorithms" })).toBeVisible();
  await page.goto("/programs/23BTECH-CSE?tab=semester-3");
  await expect(page.getByRole("heading", { level: 1, name: "B.Tech Computer Science and Engineering" })).toBeVisible();
  await page.goto("/courses/19CS101");
  await expect(page.getByRole("heading", { name: "You are offline" })).toBeVisible();
});

test("admin edits a draft course", async ({ page }, testInfo) => {
  await viewAs(page, "admin@sample.edu");
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Courses" }).click();
  await page.getByRole("link", { name: "27AI310" }).first().click();
  await expect(page.getByRole("button", { name: "Save course" })).toBeVisible(); // the list page has a Title box too
  const title = `Generative AI (${testInfo.project.name})`;
  await page.getByRole("textbox", { name: "Title", exact: true }).fill(title);
  await page.getByRole("button", { name: "Save course" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await noSideScroll(page);
});

test("editors cannot open admin-only pages", async ({ page }) => {
  await viewAs(page, "editor@sample.edu");
  await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Access" })).toHaveCount(0);
  await page.goto("/admin/access");
  await expect(page.getByRole("heading", { level: 1, name: "Access" })).toHaveCount(0);
});

test("a signed-in viewer only reads, and is told whom to ask", async ({ page }) => {
  await viewAs(page, "viewer@sample.edu", /\/account$/);
  await expect(page.getByRole("heading", { level: 1, name: "Your access" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Viewer/ })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("row", { name: /Editor/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Admin/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "admin@sample.edu" })).toBeVisible();
  await noSideScroll(page);

  const notice = page.getByText("You are signed in as a viewer and can't edit.");
  await page.goto("/programs/23BTECH-CSE");
  await expect(notice).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
  const menu = page.getByRole("navigation", { name: "Account" });
  await menu.locator("summary").click();
  await expect(menu.getByText("viewer@sample.edu")).toBeVisible();
  await expect(menu.getByText("Viewer", { exact: true })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Admin" })).toHaveCount(0);
  await noSideScroll(page);

  for (const path of ["/admin", "/admin/programs", "/admin/access"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/account\?denied=1$/);
  }
  await page.goto("/courses/27AI310");
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(/Generative AI/);
});

test("the viewer notice is only for signed-in viewers", async ({ page }) => {
  desktopOnly(test.info().project.name);
  await page.goto("/");
  await expect(page.getByText("You are signed in as a viewer")).toHaveCount(0);
  await viewAs(page, "editor@sample.edu");
  await expect(page.getByText("You are signed in as a viewer")).toHaveCount(0);
});

test("installable: manifest and service worker", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  expect((await request.get("/sw.js")).ok()).toBe(true);
});
