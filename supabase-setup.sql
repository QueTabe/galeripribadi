-- Jalankan di Supabase Dashboard > SQL Editor
-- Bucket dibuat private agar file tidak dapat diakses publik.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Anggota Galeri',
  role text not null default 'user' check (role in ('admin','user')),
  created_at timestamptz not null default now()
);

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null unique,
  caption text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.photos enable row level security;

-- Anggota yang login dapat membaca profil anggota dan foto galeri.
create policy "Authenticated read profiles" on public.profiles
for select to authenticated using (true);

create policy "Authenticated read photos" on public.photos
for select to authenticated using (true);

-- Pengguna hanya boleh membuat entri foto dengan user_id miliknya sendiri.
create policy "Users insert own photos" on public.photos
for insert to authenticated with check (auth.uid() = user_id);

-- Hanya admin yang boleh menghapus entri foto.
create policy "Admins delete photos" on public.photos
for delete to authenticated using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- Buat bucket privat bernama galeri-foto (Storage > New bucket).
-- Pastikan opsi Public tidak dicentang.
insert into storage.buckets (id, name, public)
values ('galeri-foto', 'galeri-foto', false)
on conflict (id) do update set public = false;

-- User/admin yang login boleh melihat objek melalui signed URL.
create policy "Authenticated read gallery objects" on storage.objects
for select to authenticated using (bucket_id = 'galeri-foto');

-- User/admin boleh mengupload file ke bucket privat.
create policy "Authenticated upload gallery objects" on storage.objects
for insert to authenticated with check (bucket_id = 'galeri-foto');

-- Hanya admin yang boleh menghapus file foto.
create policy "Admins delete gallery objects" on storage.objects
for delete to authenticated using (
  bucket_id = 'galeri-foto' and
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- Setelah membuat akun melalui Authentication > Users, tambahkan profilnya:
-- INSERT INTO public.profiles (id, display_name, role)
-- VALUES ('UUID_USER_DARI_AUTH_USERS', 'Nama Admin', 'admin');
-- Untuk akun biasa gunakan role 'user'.
