-- صلاحيات الوصول لجداول فسيلة (مطلوبة في مشاريع Supabase الجديدة)
-- الحماية الفعلية تبقى بسياسات RLS: الزوار يقرؤون فقط، والمشرف وحده يعدّل.
grant usage on schema public to anon, authenticated;
grant select on public.categories, public.books to anon, authenticated;
grant insert, update, delete on public.categories, public.books to authenticated;
grant usage, select on all sequences in schema public to authenticated;
