-- Proposed changes to a published program or course, and review for courses.
--
-- "Propose changes" copies a published program or course into a draft revision: a row with no code and
-- revises_id = the live row. Students keep seeing the live row. Publishing the revision copies it onto the
-- live row (same id, so links stay) and deletes the revision. At most one revision per row.
-- Because a revision has no code, every lookup by code, year or base code skips it.

alter table program
  alter column code drop not null,
  add column revises_id int unique references program on delete cascade,
  add constraint program_revision_check check ((code is null) = (revises_id is not null) and revises_id <> id and (revises_id is null or status <> 'published'));

alter table course
  alter column code drop not null,
  add column revises_id int unique references course on delete cascade,
  add column review_note text,                       -- why it was sent back
  drop constraint course_status_check,
  add constraint course_status_check check (status in ('draft', 'review', 'published', 'withdrawn')),
  add constraint course_revision_check check ((code is null) = (revises_id is not null) and revises_id <> id and (revises_id is null or status in ('draft', 'review')));
