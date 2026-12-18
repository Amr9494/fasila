-- ملاحظات المشرف على الكتب (تظليل ومربعات نص) لمزامنتها بين أجهزته
create table if not exists public.annotations (
  book_id    bigint not null references public.books(id) on delete cascade,
  owner      text   not null default (auth.jwt() ->> 'email'),
  data       jsonb  not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (book_id, owner)
);
alter table public.annotations enable row level security;
drop policy if exists "own annotations" on public.annotations;
create policy "own annotations" on public.annotations
  for all to authenticated
  using (public.is_admin() and owner = auth.jwt() ->> 'email')
  with check (public.is_admin() and owner = auth.jwt() ->> 'email');
grant select, insert, update, delete on public.annotations to authenticated;
