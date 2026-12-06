-- SOC4 PDA Outbound: run this in Supabase SQL Editor
create extension if not exists pgcrypto;

create table if not exists public.departments (
 id uuid primary key default gen_random_uuid(),
 name text not null unique,
 created_at timestamptz not null default now()
);
create table if not exists public.staff (
 id uuid primary key default gen_random_uuid(),
 staff_id text not null unique,
 full_name text not null,
 department_id uuid not null references public.departments(id),
 created_at timestamptz not null default now()
);
create table if not exists public.pdas (
 id uuid primary key default gen_random_uuid(),
 pda_id text not null unique,
 department_id uuid not null references public.departments(id),
 status text not null default 'available' check(status in ('available','checked_out','repair')),
 current_staff_id text,
 checked_out_at timestamptz,
 created_at timestamptz not null default now()
);
create table if not exists public.transactions (
 id uuid primary key default gen_random_uuid(),
 action text not null check(action in ('checkout','checkin')),
 pda_id text not null,
 staff_id text not null,
 department_id uuid not null references public.departments(id),
 actor_email text,
 created_at timestamptz not null default now()
);

alter table public.departments enable row level security;
alter table public.staff enable row level security;
alter table public.pdas enable row level security;
alter table public.transactions enable row level security;

-- Internal-team starter policy: signed-in users can read/write.
-- For production, replace with role-based policies and restrict who can delete/edit.
do $$ declare t text; begin
 foreach t in array array['departments','staff','pdas','transactions'] loop
  execute format('drop policy if exists "signed users full access" on public.%I',t);
  execute format('create policy "signed users full access" on public.%I for all to authenticated using (true) with check (true)',t);
 end loop;
end $$;

insert into public.departments(name) values ('OBD A'), ('OBD MS') on conflict(name) do nothing;
