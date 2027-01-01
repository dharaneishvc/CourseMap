-- CourseMap app: database tables. PostgreSQL 15 or newer.
--
-- One row in `program` = one program's syllabus for one year. The code starts with the year: 23BTECH-CSE.
-- Courses work the same way: 23CS202.
-- A program only LINKS to courses. Credits and all other course info live in `course`.
-- This replaces syllabus PDFs: everything is data, and no files are stored.

-- The institute's name, logo and colours are not in the database. They are in the
-- institute/ folder of the app (institute.json and logo.svg), changed once when deploying.

create extension if not exists pg_trgm;              -- search by part of a title

-- Who can do what. SSO proves who the person is; this table says what they may do.
create table access (
  username  text primary key check (username = lower(username)),        -- email from SSO
  level     text not null check (level in ('editor', 'admin')),
  sso_id    text,                                    -- permanent SSO id, saved at first sign-in
  active    boolean not null default true
);

-- A degree, diploma or minor, for one year. 23BTECH-CSE and 19BTECH-CSE are two rows.
-- Rows with the same base code, type and duration show as one line on the main page.
create table program (
  id             int generated always as identity primary key,
  code           text not null unique check (code ~ '^[0-9]{2}[A-Z0-9-]+$'),
  year           smallint generated always as (left(code, 2)::int + case when left(code, 2) >= '70' then 1900 else 2000 end) stored,   -- 2023, read from the code
  base_code      text generated always as (substr(code, 3)) stored,                                                                    -- BTECH-CSE, read from the code
  title          text not null,
  type           text not null,                      -- UG, PG, Integrated, Diploma, Minor... dropdown of used values, or type a new one
  duration       numeric(4,2) check (duration > 0),  -- in years: 4, 3, 5.5, 0.5. Empty for a minor. Type + duration = the group '4-year UG'
  status         text not null default 'draft' check (status in ('draft', 'review', 'published')),
  overview       text,                               -- Markdown
  outcomes       jsonb not null default '{}',        -- {"peo": [], "po": [], "pso": []}
  approval_note  text,                               -- 'Academic Council, 12 May 2023'
  review_note    text,                               -- why it was sent back
  published_at   timestamptz,
  updated_at     timestamptz not null default now()
);

-- One course, for one year. 23CS202 and 19CS201 are two rows.
create table course (
  id            int generated always as identity primary key,
  code          text not null unique check (code ~ '^[0-9]{2}[A-Z0-9-]+$'),
  year          smallint generated always as (left(code, 2)::int + case when left(code, 2) >= '70' then 1900 else 2000 end) stored,
  base_code     text generated always as (substr(code, 3)) stored,
  title         text not null,
  category      text,                                -- Core, Basic, STEM, HASS... dropdown of used values, or type a new one
  offered_by    text,                                -- offering department, optional; same kind of dropdown
  l             smallint not null default 0 check (l >= 0),             -- lecture hours a week
  t             smallint not null default 0 check (t >= 0),             -- tutorial hours a week
  p             smallint not null default 0 check (p >= 0),             -- practical hours a week
  credits       numeric(4,1) check (credits >= 0),   -- empty when a program does not use credits
  credit_type   text not null default 'graded' check (credit_type in ('graded', 'pass_fail', 'non_credit')),
  code_pending  boolean not null default false,      -- true while the code is temporary
  replaces_id   int references course,               -- the older course this one replaced
  status        text not null default 'draft' check (status in ('draft', 'published', 'withdrawn')),
  details       jsonb not null default '{}',         -- objectives, units, outcomes, CO-PO table, marks, books (shape in LLD)
  updated_at    timestamptz not null default now(),
  check (replaces_id <> id)
);

create table course_prerequisite (
  id           int generated always as identity primary key,
  course_id    int not null references course on delete cascade,
  required_id  int references course,                -- a real course, shown as a link
  note         text,                                 -- plain words when there is no course to link
  unique (course_id, required_id),
  check (required_id is not null or note is not null),
  check (required_id <> course_id)
);

-- A tab is just a title and a list of courses: 'Semester 1', 'Trimester 2', 'Year 1', 'Elective AI', anything. Any number per program.
create table tab (
  id          int generated always as identity primary key,
  program_id  int not null references program on delete cascade,
  title       text not null,
  sort        smallint not null,
  show_total  boolean not null default true,         -- show the credit total; switched off for a list to choose from
  note        text,
  unique (program_id, title),
  unique (id, program_id)                            -- lets tab_item prove both its tabs are in one program
);

-- A row inside a tab: either a course, or a placeholder such as 'Professional Elective 1'.
create table tab_item (
  id            int generated always as identity primary key,
  program_id    int not null,
  tab_id        int not null,
  sort          smallint not null,
  course_id     int references course,
  placeholder   text,
  l             smallint,                            -- l, t, p, credits: placeholder rows only
  t             smallint,
  p             smallint,
  credits       numeric(4,1) check (credits >= 0),
  opens_tab_id  int,                                 -- the tab this placeholder opens, e.g. 'Free Electives'
  unique (tab_id, course_id),
  foreign key (tab_id, program_id) references tab (id, program_id) on delete cascade,
  foreign key (opens_tab_id, program_id) references tab (id, program_id),
  check (
    (course_id is not null and num_nonnulls(placeholder, l, t, p, credits, opens_tab_id) = 0)
    or
    (course_id is null and placeholder is not null)
  )
);

create table audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  username   text not null,
  action     text not null,                          -- edit, publish, copy...
  entity     text not null,                          -- program, course...
  entity_id  int not null,
  before     jsonb,
  after      jsonb
);

create index on program (base_code);
create index on course (base_code);
create index on course (replaces_id);
create index on tab_item (program_id);
create index on tab_item (course_id);
create index on tab_item (opens_tab_id);
create index on course using gin (title gin_trgm_ops);
create index on program using gin (title gin_trgm_ops);
create index on audit_log (entity, entity_id);
