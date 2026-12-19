-- Dear Diary — Row Level Security (RLS), Privacy Functions, and Storage Policies
-- Run after 0001_initial_schema.sql.

-- Helper functions (security definer so RLS policies never cause recursion)
create or replace function public.is_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.friendships
    where user_id = a and friend_id = b
  );
$$;

create or replace function public.has_active_share(ctype text, cid uuid, uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.content_shares
    where content_type = ctype
      and content_id = cid
      and recipient_id = uid
      and revoked_at is null
  );
$$;

-- Enable RLS across all tables
alter table public.profiles enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.opinions enable row level security;
alter table public.weekly_thoughts enable row level security;
alter table public.content_reactions enable row level security;
alter table public.stories enable row level security;
alter table public.chapters enable row level security;
alter table public.memory_pages enable row level security;
alter table public.page_images enable row level security;
alter table public.content_shares enable row level security;
alter table public.notifications enable row level security;
alter table public.invite_links enable row level security;

-- PROFILES: Authenticated users can read public profile fields via FastAPI;
-- direct client updates restricted strictly to self. Never expose email via anon.
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated using (true);
create policy "profiles_insert_self" on public.profiles
  for insert to authenticated with check (auth.uid() = id);
create policy "profiles_update_self" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- FRIEND REQUESTS
create policy "friend_requests_select_participant" on public.friend_requests
  for select to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);
create policy "friend_requests_insert_sender" on public.friend_requests
  for insert to authenticated
  with check (auth.uid() = sender_id and sender_id <> receiver_id);
create policy "friend_requests_update_participant" on public.friend_requests
  for update to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

-- FRIENDSHIPS
create policy "friendships_select_own" on public.friendships
  for select to authenticated using (auth.uid() = user_id or auth.uid() = friend_id);
create policy "friendships_delete_own" on public.friendships
  for delete to authenticated using (auth.uid() = user_id or auth.uid() = friend_id);

-- OPINIONS: IMPORTANT!
-- Do NOT allow direct SELECT of other users' published opinions from client SDK
-- because that would expose author_id to non-friends! Use FastAPI or the safe RPC below.
create policy "opinions_select_owner_or_shared" on public.opinions
  for select to authenticated
  using (
    auth.uid() = author_id
    or public.has_active_share('opinion', id, auth.uid())
  );
create policy "opinions_insert_owner" on public.opinions
  for insert to authenticated with check (auth.uid() = author_id);
create policy "opinions_update_owner" on public.opinions
  for update to authenticated using (auth.uid() = author_id) with check (auth.uid() = author_id);
create policy "opinions_delete_owner" on public.opinions
  for delete to authenticated using (auth.uid() = author_id);

-- WEEKLY THOUGHTS: same strict anonymity protection
create policy "weekly_thoughts_select_owner_or_shared" on public.weekly_thoughts
  for select to authenticated
  using (
    auth.uid() = author_id
    or public.has_active_share('weekly_thought', id, auth.uid())
  );
create policy "weekly_thoughts_insert_owner" on public.weekly_thoughts
  for insert to authenticated with check (auth.uid() = author_id);
create policy "weekly_thoughts_update_owner" on public.weekly_thoughts
  for update to authenticated using (auth.uid() = author_id) with check (auth.uid() = author_id);
create policy "weekly_thoughts_delete_owner" on public.weekly_thoughts
  for delete to authenticated using (auth.uid() = author_id);

-- Safe RPC for anonymous opinion feed (never exposes author_id or username to non-friends)
create or replace function public.get_published_opinions_feed(p_limit int default 50, p_offset int default 0)
returns table (
  id uuid,
  title text,
  content text,
  note_color text,
  published_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  is_owner boolean,
  author_status text,
  author_username text,
  author_display text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    o.id,
    o.title,
    o.content,
    o.note_color,
    o.published_at,
    o.created_at,
    o.updated_at,
    (o.author_id = auth.uid()) as is_owner,
    case
      when o.author_id = auth.uid() then 'you'
      when public.is_friends(auth.uid(), o.author_id) then 'friend'
      else 'anonymous'
    end as author_status,
    case
      when o.author_id = auth.uid() or public.is_friends(auth.uid(), o.author_id) then p.username
      else null
    end as author_username,
    case
      when o.author_id = auth.uid() or public.is_friends(auth.uid(), o.author_id) then '@' || p.username
      else 'Anonymous'
    end as author_display
  from public.opinions o
  join public.profiles p on p.id = o.author_id
  where o.status = 'published'
    and auth.uid() is not null
  order by coalesce(o.published_at, o.created_at) desc
  limit least(greatest(p_limit, 1), 100)
  offset greatest(p_offset, 0);
$$;

-- CONTENT REACTIONS
create policy "reactions_select_own" on public.content_reactions
  for select to authenticated using (auth.uid() = user_id);
create policy "reactions_insert_own" on public.content_reactions
  for insert to authenticated with check (auth.uid() = user_id);
create policy "reactions_delete_own" on public.content_reactions
  for delete to authenticated using (auth.uid() = user_id);

-- STORIES
create policy "stories_select_authorized" on public.stories
  for select to authenticated
  using (
    auth.uid() = author_id
    or public.has_active_share('story', id, auth.uid())
    or (status = 'published' and visibility = 'public')
  );
create policy "stories_insert_owner" on public.stories
  for insert to authenticated with check (auth.uid() = author_id);
create policy "stories_update_owner" on public.stories
  for update to authenticated using (auth.uid() = author_id) with check (auth.uid() = author_id);
create policy "stories_delete_owner" on public.stories
  for delete to authenticated using (auth.uid() = author_id);

-- CHAPTERS (inherit authorization from parent story)
create policy "chapters_select_authorized" on public.chapters
  for select to authenticated
  using (
    exists (
      select 1 from public.stories s
      where s.id = story_id
        and (
          s.author_id = auth.uid()
          or public.has_active_share('story', s.id, auth.uid())
          or (s.status = 'published' and s.visibility = 'public')
        )
    )
  );
create policy "chapters_insert_owner" on public.chapters
  for insert to authenticated
  with check (
    exists (select 1 from public.stories s where s.id = story_id and s.author_id = auth.uid())
  );
create policy "chapters_update_owner" on public.chapters
  for update to authenticated
  using (
    exists (select 1 from public.stories s where s.id = story_id and s.author_id = auth.uid())
  );
create policy "chapters_delete_owner" on public.chapters
  for delete to authenticated
  using (
    exists (select 1 from public.stories s where s.id = story_id and s.author_id = auth.uid())
  );

-- MEMORY PAGES
create policy "pages_select_authorized" on public.memory_pages
  for select to authenticated
  using (
    auth.uid() = author_id
    or public.has_active_share('page', id, auth.uid())
    or (status = 'published' and visibility = 'public')
  );
create policy "pages_insert_owner" on public.memory_pages
  for insert to authenticated with check (auth.uid() = author_id);
create policy "pages_update_owner" on public.memory_pages
  for update to authenticated using (auth.uid() = author_id) with check (auth.uid() = author_id);
create policy "pages_delete_owner" on public.memory_pages
  for delete to authenticated using (auth.uid() = author_id);

-- PAGE IMAGES (inherit authorization from parent page)
create policy "page_images_select_authorized" on public.page_images
  for select to authenticated
  using (
    exists (
      select 1 from public.memory_pages mp
      where mp.id = page_id
        and (
          mp.author_id = auth.uid()
          or public.has_active_share('page', mp.id, auth.uid())
          or (mp.status = 'published' and mp.visibility = 'public')
        )
    )
  );
create policy "page_images_insert_owner" on public.page_images
  for insert to authenticated
  with check (
    exists (select 1 from public.memory_pages mp where mp.id = page_id and mp.author_id = auth.uid())
  );
create policy "page_images_update_owner" on public.page_images
  for update to authenticated
  using (
    exists (select 1 from public.memory_pages mp where mp.id = page_id and mp.author_id = auth.uid())
  );
create policy "page_images_delete_owner" on public.page_images
  for delete to authenticated
  using (
    exists (select 1 from public.memory_pages mp where mp.id = page_id and mp.author_id = auth.uid())
  );

-- CONTENT SHARES
create policy "shares_select_participant" on public.content_shares
  for select to authenticated
  using (auth.uid() = owner_id or (auth.uid() = recipient_id and revoked_at is null));
create policy "shares_insert_owner" on public.content_shares
  for insert to authenticated
  with check (auth.uid() = owner_id and owner_id <> recipient_id);
create policy "shares_update_owner" on public.content_shares
  for update to authenticated using (auth.uid() = owner_id);

-- NOTIFICATIONS
create policy "notifications_select_recipient" on public.notifications
  for select to authenticated using (auth.uid() = recipient_id);
create policy "notifications_update_recipient" on public.notifications
  for update to authenticated using (auth.uid() = recipient_id) with check (auth.uid() = recipient_id);

-- INVITE LINKS
create policy "invite_links_select_inviter" on public.invite_links
  for select to authenticated using (auth.uid() = inviter_id);
create policy "invite_links_insert_inviter" on public.invite_links
  for insert to authenticated with check (auth.uid() = inviter_id);

-- PRIVATE STORAGE BUCKET FOR MEMORY PAGE IMAGES
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'memory-pages',
  'memory-pages',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

-- Storage object policies: objects live under `<owner_uuid>/<filename>`.
-- Direct downloads happen via backend-issued short-lived signed URLs after DB authorization.
create policy "memory_pages_storage_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'memory-pages'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "memory_pages_storage_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'memory-pages'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "memory_pages_storage_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'memory-pages'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
