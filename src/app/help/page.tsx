import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Title } from "@/components/ui";
import { institute, page } from "@/server/institute";

export const metadata: Metadata = page("Help", "How to read syllabuses, and how editors and admins keep them up to date.");

const sections = [
  ["about", "What this is"],
  ["reading", "For everyone"],
  ["levels", "Levels"],
  ["how-to", "How to"],
  ["faq", "FAQ and tips"],
  ["feedback", "Feedback and bug reports"],
] as const;

/** Who can do what. Same rules as the server checks (docs/LLD.md sections 4 and 6). */
const permissions: [string, string, string, string][] = [
  ["Read published programs and courses, PDFs, search, compare", "Yes", "Yes", "Yes"],
  ["See drafts and pages in review", "No", "Yes", "Yes"],
  ["Create and edit drafts", "No", "Yes", "Yes"],
  ["Send for review, take back to edit", "No", "Yes", "Yes"],
  ["Propose changes to a published page", "No", "Yes", "Yes"],
  ["Discard proposed changes", "No", "While a draft", "Yes"],
  ["Publish, send back with a note", "No", "No", "Yes"],
  ["Unpublish a program; mark a course “No longer offered” or “Offer again”", "No", "No", "Yes"],
  ["Correct published pages directly (logged)", "No", "No", "Yes"],
  ["Delete a program", "No", "Drafts", "Any"],
  ["Delete a course", "No", "Drafts, if only draft programs list it and no published course needs it", "Any"],
  ["Import and export CSV", "No", "No", "Yes"],
  ["Manage access, see the change log", "No", "No", "Yes"],
];

const external = { target: "_blank", rel: "noopener noreferrer" } as const;

export default function HelpPage() {
  return (
    <div className="max-w-3xl">
      <Title sub="A short guide for first-time users.">Help</Title>

      <nav aria-label="On this page" className="no-print -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {sections.map(([id, label]) => <a key={id} href={`#${id}`} className="chip">{label}</a>)}
      </nav>

      <div className="space-y-6">
        <Part id="about" title="What this is">
          <p>
            {institute.name}&apos;s syllabuses as web pages. Every program has a link for each year that opens its syllabus as tabs, and every
            course has its own page. Anyone can read them. Editors write drafts and admins publish them, so nothing is public until an admin checks it.
          </p>
        </Part>

        <Part id="reading" title="For everyone (no sign-in needed)">
          <Dl items={[
            ["Programs", <>The <Link href="/">main page</Link> lists every program, grouped like “4-year UG” or “Minor”. Each year is a link.</>],
            ["Syllabus tabs", <>A program page has <b>Syllabus</b>, <b>Overview</b>, <b>Outcomes</b> and <b>Other years</b>. The syllabus is a set of tabs: semesters, elective tracks, free electives. A tab&apos;s note says what to choose. A row like “Professional Elective 1” is a placeholder: it holds the credits, and some open the tab to choose from. <b>I joined in</b> picks the syllabus for your joining year.</>],
            ["Course pages", <>Credits, L-T-P, marks (internal:external), prerequisites, units, outcomes and CO-PO, books, the programs it is <b>Offered in</b>, and which course it replaces. “No longer offered” means it is kept because older syllabuses list it.</>],
            ["Search", <>Use the box at the top: a course code, a program code or part of a title. The code without the year also works.</>],
            ["Compare", <><b>Compare with …</b> on a program page, or <Link href="/compare">Compare</Link>, shows two years side by side: changed, added, removed, moved to another tab, same.</>],
            ["PDFs", <><b>Curriculum PDF</b> has every tab as a table. <b>Full syllabus PDF</b> adds every course page, each on a new page. The print window opens; choose “Save as PDF”.</>],
            ["Codes", <>The first two digits are the year. <code>23BTECH-CSE</code> is the B.Tech CSE syllabus for students who joined in 2023; <code>23CS202</code> is a course of 2023. 70 to 99 mean 1970 to 1999. Without the year (<code>/programs/BTECH-CSE</code>, <code>/courses/CS202</code>) you get the newest one.</>],
            ["Versions", <>A new year is a new program code; old years stay readable. A revised course gets a new code and says which one it replaces. “Code pending” marks a temporary code.</>],
            ["Install and offline", <>Install it as an app: <b>Install as an app</b> at the bottom of the page or the browser&apos;s install button; on iPhone, Share → <b>Add to Home Screen</b>. Pages you opened stay readable offline. Signing out clears them.</>],
          ]} />
        </Part>

        <Part id="levels" title="Levels and permissions">
          <ul className="list-disc space-y-1 pl-5">
            <li><b>Viewer</b>: anyone not on the access list, signed in or not. Both can only read.</li>
            <li><b>Editor</b>: works on drafts and proposes changes. Nothing they do is public until an admin publishes it.</li>
            <li><b>Admin</b>: publishes, corrects, imports and manages access.</li>
          </ul>
          <div className="table-wrap mt-4">
            <table className="table">
              <caption className="sr-only">What each level can do</caption>
              <thead><tr><th>Action</th><th>Viewer</th><th>Editor</th><th>Admin</th></tr></thead>
              <tbody>
                {permissions.map(([action, ...cells]) => (
                  <tr key={action}><td>{action}</td>{cells.map((c, i) => <td key={i}>{c}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="mt-4 list-disc space-y-1 pl-5">
            <li>A deleted course stays in syllabuses as plain text “CODE Title (course removed)”, with no link. Its credits stay, so totals don&apos;t change. Deleting a program keeps its courses.</li>
            <li>A signed-in viewer sees a notice bar under the header: “You are signed in as a viewer and can&apos;t edit.”</li>
            <li>Need more access? Ask an admin. <Link href="/account">Your access</Link> (account menu, top right) shows your level and lists the admins.</li>
          </ul>
        </Part>

        <Part id="how-to" title="How to">
          <div className="space-y-5">
            <Steps title="Sign in" steps={[
              <><b>Sign in</b> (top right) with your college account. On the sample site, pick a person from the “view as” list.</>,
              <>Editors and admins then see an <b>Admin</b> button.</>,
            ]} />
            <Steps title="Create a program and its tabs" steps={[
              <>Admin → <b>Programs</b> → <b>New program</b>: code with the year (<code>27BTECH-CSE</code>), title, type, duration (empty for a minor).</>,
              <>Optional: start with tabs, such as 8 × Semester. Then <b>Create draft</b>.</>,
              <>Under <b>Syllabus tabs</b>, add more tabs, or copy a tab from another program with <b>Copy tab</b>.</>,
              <><b>Rename or add a note</b> on a tab sets its title, the note shown to students and <b>Show credit total</b> (turn it off for elective lists).</>,
            ]} />
            <Steps title="Add courses, placeholders and elective groups" steps={[
              <>In a tab, type a course code or title, then <b>Add course</b>. The course must exist first.</>,
              <><b>Add a placeholder</b> for a slot like “Professional Elective 1”: L-T-P, credits, and optionally a tab it opens.</>,
              <>An elective group is its own tab, such as “Elective Artificial Intelligence”, with a note like “Choose one track”.</>,
              <>Use ↑ ↓ to reorder, <b>Move to…</b> to move a row to another tab, ✕ to remove it.</>,
            ]} />
            <Steps title="Create a course and its details" steps={[
              <>Admin → <b>Courses</b> → <b>New course</b>: code with the year, title, category, offered by, L-T-P, credits (one decimal at most), credit type. Tick <b>Code not final yet</b> for a temporary code. Then <b>Create draft</b>.</>,
              <>Under <b>Syllabus details</b>, add objectives, units, course outcomes (CO1, CO2…) and the <b>CO-PO mapping</b> (1 low, 2 medium, 3 high; add PSO columns if needed).</>,
              <><b>Marks</b>: internal and external parts must total 100 before it can be published. The ratio, such as 70:30, is worked out for you.</>,
              <>Add textbooks, references and extra sections, then <b>Save course</b>. Add prerequisites as a course code or plain words.</>,
            ]} />
            <Steps title="Review and publish" steps={[
              <>Editor: <b>Send for review</b> in the Status box. <b>Take back to edit</b> to change it again.</>,
              <>Admin: open it from <b>Waiting for review</b> on the Admin dashboard, then <b>Publish</b>, or <b>Send back</b> with a note the editor will see.</>,
              <>A program can&apos;t be published while a course in it is still a draft; the admin can publish its draft courses in the same step. Marks that don&apos;t total 100 also block it. Warnings don&apos;t.</>,
            ]} />
            <Steps title="Change a published page" steps={[
              <>Open it under Admin and click <b>Propose changes</b>. This makes a copy; students keep seeing the published one.</>,
              <>Edit the copy (<b>What changes</b> lists the differences), then <b>Send for review</b>.</>,
              <>An admin clicks <b>Publish changes</b>. The code, address and links stay the same. Only one proposal at a time; <b>Discard changes</b> deletes it.</>,
              <>On a published course, L-T-P, credits, credit type and marks are locked. To change them, use <b>Copy as new version</b>.</>,
            ]} />
            <Steps title="Make next year's syllabus" steps={[
              <>Open the program and use <b>Copy to a new year</b> with the new code, such as <code>27BTECH-CSE</code>. You get a full draft copy.</>,
              <>For a changed course, open it and use <b>Copy as new version</b> with the new code. Tick the draft programs that should use it.</>,
              <>The older year is not touched and keeps its own courses.</>,
            ]} />
            <Steps title="Import a CSV (admin)" steps={[
              <>Admin → <b>Import / export</b>. Download an export to see the columns.</>,
              <>Import in this order: programs, courses, course details, syllabus rows.</>,
              <><b>Check</b> shows a preview. If any line has an error, nothing is saved. Then <b>Save</b>.</>,
              <>Syllabus rows replace the whole syllabus of the programs in the file. A published program whose syllabus in the file differs is an error, so nothing in the file is saved.</>,
            ]} />
            <Steps title="Delete something" steps={[
              <>Program: <b>Delete draft</b> (or <b>Delete program</b>, admin) at the bottom of its page. Its tabs go; courses stay.</>,
              <>Course: <b>Delete draft</b> (or <b>Delete course</b>, admin) in its Status box. The confirm message lists where it is used.</>,
              <>To hide something but keep it, an admin can <b>Unpublish</b> a program or mark a course <b>No longer offered</b> instead.</>,
            ]} />
          </div>
        </Part>

        <Part id="faq" title="FAQ and tips">
          <Dl items={[
            ["Why is there no Edit button?", "You are a viewer. Ask an admin for editor access."],
            ["Why was my code refused?", <>Codes must start with the two-digit year: <code>CS202</code> should be <code>23CS202</code>. Each code can be used once.</>],
            ["Someone else saved the same page.", "You are told, and what you typed stays. Reload and save again. If the connection drops, the form keeps your typing too."],
            ["Can I link to one tab?", <>Yes: open the tab and copy the address, such as <code>/programs/23BTECH-CSE?tab=semester-3</code>.</>],
            ["A code was changed. Do old links break?", "No. The old address opens the new code."],
            ["Who changed this?", <>Admins can see every change, with before and after, in Admin → <b>Change log</b>.</>],
            ["My college SSO account changed.", <>Ask an admin to use <b>Reset sign-in</b> on the Access page.</>],
          ]} />
        </Part>

        <Part id="feedback" title="Feedback and bug reports">
          <Dl items={[
            ["Content, access or account questions", <>For example a wrong syllabus or course page, or needing a higher level: contact your site admin. Signed in? <Link href="/account">Your access</Link> lists the admins.</>],
            ["Bugs in the app or new feature ideas", <>Contact the developer, Dharaneish V C:{" "}
              <a href="https://www.linkedin.com/in/dharaneishvc" {...external}>LinkedIn</a> ·{" "}
              <a href="https://github.com/dharaneishvc" {...external}>GitHub</a></>],
            ["What to include in a bug report", "The page link, what you did, what you expected, what happened, and a screenshot if possible."],
          ]} />
        </Part>
      </div>
    </div>
  );
}

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="card scroll-mt-24">
      <h2 id={`${id}-h`} className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Dl({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="space-y-3">
      {items.map(([term, text]) => (
        <div key={term}>
          <dt className="font-medium">{term}</dt>
          <dd className="text-sm">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

function Steps({ title, steps }: { title: string; steps: ReactNode[] }) {
  return (
    <div>
      <h3 className="mb-1 font-medium">{title}</h3>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        {steps.map((s, i) => <li key={i}>{s}</li>)}
      </ol>
    </div>
  );
}
