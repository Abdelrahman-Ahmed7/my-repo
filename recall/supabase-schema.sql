-- Phase 1 schema. Run in the Supabase SQL editor.
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null,
  education_level text,
  organization text,
  career_field text,
  specialization text,
  skill_level text check (skill_level in ('beginner','intermediate','advanced')),
  career_goal text,
  daily_study_minutes int default 60 check (daily_study_minutes between 5 and 600),
  preferred_methods text[] default '{}',
  max_daily_reviews int default 30,
  plan_split jsonb default '{"revision":20,"new":25,"practice":15}',
  country text default 'EG',
  created_at timestamptz default now()
);

create table courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  description text,
  instructor text,
  source_url text,
  created_at timestamptz default now()
);

create table sections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  course_id uuid not null references courses on delete cascade,
  title text not null,
  position int not null default 0
);

create table lectures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  section_id uuid not null references sections on delete cascade,
  title text not null,
  description text,
  notes text,
  resources jsonb default '[]',
  position int not null default 0,
  completed_at timestamptz  -- only ever set by an explicit user action
);

create table concepts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  lecture_id uuid not null references lectures on delete cascade,
  name text not null,
  priority text not null default 'medium' check (priority in ('high','medium','low')),
  priority_reason text,
  priority_overridden boolean default false
);

create table cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  concept_id uuid references concepts on delete set null,
  lecture_id uuid references lectures on delete set null,
  kind text not null default 'flashcard'
    check (kind in ('flashcard','mcq','true_false','short_answer','scenario','interview')),
  question text not null,
  answer text not null,
  options jsonb,
  -- FSRS state
  state text not null default 'new' check (state in ('new','review')),
  stability real,
  difficulty real,
  reps int not null default 0,
  lapses int not null default 0,
  last_review timestamptz,
  due timestamptz not null default now(),
  created_at timestamptz default now()
);
create index cards_due_idx on cards (user_id, due);

create table review_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  card_id uuid not null references cards on delete cascade,
  rating smallint not null check (rating between 1 and 4),
  elapsed_days real,
  scheduled_days real,
  stability_after real,
  difficulty_after real,
  reviewed_at timestamptz default now()
);

-- Row Level Security: users only touch their own rows.
do $$
declare t text;
begin
  foreach t in array array['courses','sections','lectures','concepts','cards','review_logs']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "own rows" on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

alter table profiles enable row level security;
create policy "own profile" on profiles for all using (id = auth.uid()) with check (id = auth.uid());
