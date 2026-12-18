-- =====================================================================
--  فسيلة — إعداد قاعدة البيانات والتخزين في Supabase
--  شغّل هذا الملف مرة واحدة كاملًا في: Supabase → SQL Editor → New query
--  قبل التشغيل: غيّر البريد في السطر المعلَّم بـ (1) إلى بريدك.
-- =====================================================================

-- ---------- المشرفون (من يحق له الإضافة والتعديل) ----------
create table if not exists public.admins (
  email text primary key
);

-- (1) ضع بريدك هنا (نفس البريد الذي ستنشئ به حسابك في Authentication)
insert into public.admins (email) values ('mm.amr94@gmail.com')
on conflict do nothing;

alter table public.admins enable row level security;
-- لا توجد سياسات على admins: لا يمكن قراءتها أو تعديلها من الموقع، فقط من لوحة Supabase.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

grant execute on function public.is_admin() to anon, authenticated;

-- ---------- الأقسام ----------
create table if not exists public.categories (
  id          bigint generated always as identity primary key,
  name        text not null,
  description text,
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now()
);

-- ---------- الكتب والملفات ----------
create table if not exists public.books (
  id          bigint generated always as identity primary key,
  title       text not null,
  author      text,
  description text,
  category_id bigint references public.categories(id) on delete set null,
  file_path   text,                   -- ملف PDF داخل حاوية التخزين (اختياري)
  file_name   text,                   -- اسم ملف PDF الأصلي (يُستخدم عند التحميل)
  file_size   bigint,
  source_path text,                   -- الملف المصدر: tex / docx / zip (اختياري)
  source_name text,
  source_size bigint,
  cover_path  text,                   -- صورة غلاف اختيارية
  published   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- إن كنت أنشأت الجدول بنسخة سابقة من هذا الملف:
alter table public.books alter column file_path drop not null;
alter table public.books add column if not exists source_path text;
alter table public.books add column if not exists source_name text;
alter table public.books add column if not exists source_size bigint;

create index if not exists books_category_idx on public.books(category_id);

-- ---------- صلاحيات الجداول ----------
alter table public.categories enable row level security;
alter table public.books      enable row level security;

drop policy if exists "categories read"  on public.categories;
drop policy if exists "categories admin" on public.categories;
drop policy if exists "books read"       on public.books;
drop policy if exists "books admin"      on public.books;

-- الجميع يقرأ
create policy "categories read" on public.categories
  for select using (true);
create policy "books read" on public.books
  for select using (published or public.is_admin());

-- المشرف فقط يضيف ويعدّل ويحذف
create policy "categories admin" on public.categories
  for all using (public.is_admin()) with check (public.is_admin());
create policy "books admin" on public.books
  for all using (public.is_admin()) with check (public.is_admin());

-- ---------- صلاحيات الوصول (مطلوبة في مشاريع Supabase الجديدة) ----------
-- الحماية الفعلية تبقى بسياسات RLS: الزوار يقرؤون فقط، والمشرف وحده يعدّل.
grant usage on schema public to anon, authenticated;
grant select on public.categories, public.books to anon, authenticated;
grant insert, update, delete on public.categories, public.books to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ---------- التخزين (ملفات PDF والأغلفة) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fasila', 'fasila', true, 52428800, null)
on conflict (id) do update set public = true;

drop policy if exists "fasila public read"  on storage.objects;
drop policy if exists "fasila admin insert" on storage.objects;
drop policy if exists "fasila admin update" on storage.objects;
drop policy if exists "fasila admin delete" on storage.objects;

create policy "fasila public read" on storage.objects
  for select using (bucket_id = 'fasila');
create policy "fasila admin insert" on storage.objects
  for insert with check (bucket_id = 'fasila' and public.is_admin());
create policy "fasila admin update" on storage.objects
  for update using (bucket_id = 'fasila' and public.is_admin());
create policy "fasila admin delete" on storage.objects
  for delete using (bucket_id = 'fasila' and public.is_admin());

-- ---------- أقسام مبدئية (يمكنك تعديلها أو حذفها من صفحة الإدارة) ----------
insert into public.categories (name, description, sort_order)
select * from (values
  ('القرآن الكريم وعلومه', 'التفسير والتدبر وعلوم القرآن', 1),
  ('القراءات',            'الشاطبية والدرة وشروحهما',      2),
  ('فقه المعاملات',       'دروس ومذكرات فقه المعاملات المالية', 3),
  ('المعايير الشرعية',    'شرح معايير هيئة المحاسبة والمراجعة (أيوفي)', 4)
) as v(name, description, sort_order)
where not exists (select 1 from public.categories);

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
