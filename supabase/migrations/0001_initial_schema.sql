-- Dear Diary — Initial Relational PostgreSQL Schema for Supabase
-- Run this migration first via Supabase SQL Editor or `supabase db push`.

create extension if not exists "pgcrypto";

-- Helper trigger for automatic updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 1. PROFILES (1:1 with auth.users in Supabase Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  display_name text not null,
  email text,
  avatar_path text,
  bio text not null default '',
  friends_only_sharing boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,24}$'),
  constraint profiles_display_name_len check (char_length(display_name) between 1 and 80),
  constraint profiles_bio_len check (char_length(bio) <= 500)
);

-- Database-level case-insensitive unique username enforcement
create unique index if not exists idx_profiles_username_lower on public.profiles (lower(username));
create index if not exists idx_profiles_username_prefix on public.profiles (lower(username) text_pattern_ops);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 2. FRIEND REQUESTS
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default timezone('utc', now()),
  responded_at timestamptz,
  constraint friend_requests_no_self check (sender_id <> receiver_id)
);

create unique index if not exists idx_friend_requests_pending_pair
  on public.friend_requests (sender_id, receiver_id)
  where status = 'pending';
create index if not exists idx_friend_requests_receiver on public.friend_requests (receiver_id, status);
create index if not exists idx_friend_requests_sender on public.friend_requests (sender_id, status);

-- 3. FRIENDSHIPS (symmetric pair stored transactionally for fast lookups)
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  constraint friendships_no_self check (user_id <> friend_id),
  constraint friendships_unique_pair unique (user_id, friend_id)
);

create index if not exists idx_friendships_user_id on public.friendships (user_id);
create index if not exists idx_friendships_friend_id on public.friendships (friend_id);

-- 4. OPINIONS (sticky notes)
create table if not exists public.opinions (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  content text not null,
  note_color text not null default '#B8FFF7',
  status text not null default 'draft' check (status in ('draft', 'published')),
  visibility text not null default 'private' check (visibility in ('private', 'shared', 'public')),
  published_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint opinions_title_len check (char_length(title) between 1 and 140),
  constraint opinions_content_len check (char_length(content) between 1 and 5000)
);

create index if not exists idx_opinions_author on public.opinions (author_id, created_at desc);
create index if not exists idx_opinions_feed on public.opinions (status, published_at desc) where status = 'published';

drop trigger if exists trg_opinions_updated_at on public.opinions;
create trigger trg_opinions_updated_at
  before update on public.opinions
  for each row execute function public.set_updated_at();

-- 5. WEEKLY THOUGHTS (dedicated sticky-note pad)
create table if not exists public.weekly_thoughts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  content text not null,
  note_color text not null default '#C4FFF9',
  week_label text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  visibility text not null default 'private' check (visibility in ('private', 'shared', 'public')),
  published_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint weekly_thoughts_title_len check (char_length(title) between 1 and 140),
  constraint weekly_thoughts_content_len check (char_length(content) between 1 and 5000)
);

create index if not exists idx_weekly_thoughts_author on public.weekly_thoughts (author_id, created_at desc);
create index if not exists idx_weekly_thoughts_feed on public.weekly_thoughts (status, published_at desc) where status = 'published';

drop trigger if exists trg_weekly_thoughts_updated_at on public.weekly_thoughts;
create trigger trg_weekly_thoughts_updated_at
  before update on public.weekly_thoughts
  for each row execute function public.set_updated_at();

-- 6. CONTENT REACTIONS (opinions & weekly thoughts)
create table if not exists public.content_reactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  content_type text not null check (content_type in ('opinion', 'weekly_thought')),
  content_id uuid not null,
  reaction text not null check (reaction in ('resonate', 'insightful', 'heart')),
  created_at timestamptz not null default timezone('utc', now()),
  constraint content_reactions_unique unique (user_id, content_type, content_id, reaction)
);

create index if not exists idx_content_reactions_target on public.content_reactions (content_type, content_id);

-- 7. STORIES (parent collection for chapters)
create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  cover_image text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  visibility text not null default 'private' check (visibility in ('private', 'shared', 'public')),
  published_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint stories_title_len check (char_length(title) between 1 and 180),
  constraint stories_description_len check (char_length(description) <= 2000)
);

create index if not exists idx_stories_author on public.stories (author_id, updated_at desc);
create index if not exists idx_stories_public on public.stories (status, visibility, published_at desc)
  where status = 'published' and visibility = 'public';

drop trigger if exists trg_stories_updated_at on public.stories;
create trigger trg_stories_updated_at
  before update on public.stories
  for each row execute function public.set_updated_at();

-- 8. CHAPTERS (1:N child of stories, never orphaned)
create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  title text not null,
  content text not null default '',
  chapter_order integer not null default 0 check (chapter_order >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chapters_title_len check (char_length(title) between 1 and 180)
);

create index if not exists idx_chapters_story_order on public.chapters (story_id, chapter_order asc, created_at asc);

drop trigger if exists trg_chapters_updated_at on public.chapters;
create trigger trg_chapters_updated_at
  before update on public.chapters
  for each row execute function public.set_updated_at();

-- 9. MEMORY PAGES (Pages visual archive)
create table if not exists public.memory_pages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  memory_date date,
  tags jsonb not null default '[]'::jsonb,
  paper_color text not null default '#3FA2FF',
  status text not null default 'draft' check (status in ('draft', 'published')),
  visibility text not null default 'private' check (visibility in ('private', 'shared', 'public')),
  published_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint memory_pages_title_len check (char_length(title) between 1 and 180),
  constraint memory_pages_desc_len check (char_length(description) <= 4000)
);

create index if not exists idx_memory_pages_author on public.memory_pages (author_id, updated_at desc);
create index if not exists idx_memory_pages_public on public.memory_pages (status, visibility, published_at desc)
  where status = 'published' and visibility = 'public';

drop trigger if exists trg_memory_pages_updated_at on public.memory_pages;
create trigger trg_memory_pages_updated_at
  before update on public.memory_pages
  for each row execute function public.set_updated_at();

-- 10. PAGE IMAGES (metadata + storage path only; never base64)
create table if not exists public.page_images (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.memory_pages(id) on delete cascade,
  storage_path text not null unique,
  original_filename text not null default '',
  mime_type text not null,
  file_size integer not null check (file_size > 0 and file_size <= 10485760),
  caption text not null default '',
  image_order integer not null default 0 check (image_order >= 0),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_page_images_page_order on public.page_images (page_id, image_order asc, created_at asc);

-- 11. CONTENT SHARES (explicit revocable username-based sharing)
create table if not exists public.content_shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  content_type text not null check (content_type in ('story', 'page', 'opinion', 'weekly_thought')),
  content_id uuid not null,
  created_at timestamptz not null default timezone('utc', now()),
  revoked_at timestamptz,
  constraint content_shares_no_self check (owner_id <> recipient_id)
);

create unique index if not exists idx_content_shares_active_unique
  on public.content_shares (content_type, content_id, recipient_id)
  where revoked_at is null;
create index if not exists idx_content_shares_recipient_active
  on public.content_shares (recipient_id, created_at desc)
  where revoked_at is null;
create index if not exists idx_content_shares_owner
  on public.content_shares (owner_id, content_type, content_id);

-- 12. NOTIFICATIONS
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  notification_type text not null check (
    notification_type in (
      'friend_request',
      'friend_accepted',
      'story_shared',
      'page_shared',
      'opinion_shared',
      'weekly_thought_shared',
      'invite_accepted'
    )
  ),
  title text not null,
  message text not null default '',
  related_content_type text,
  related_content_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_notifications_recipient_created
  on public.notifications (recipient_id, created_at desc);
create index if not exists idx_notifications_recipient_unread
  on public.notifications (recipient_id)
  where is_read = false;

-- 13. INVITE LINKS (never expose private content to unauthenticated visitors)
create table if not exists public.invite_links (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  note text not null default '',
  expires_at timestamptz not null,
  used_by uuid references public.profiles(id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_invite_links_token on public.invite_links (token);

-- Enable Supabase Realtime on notifications
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.notifications;
    exception when duplicate_object then
      null;
    end;
  end if;
end $$;
