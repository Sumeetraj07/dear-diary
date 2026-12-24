export type ContentStatus = 'draft' | 'published'
export type ContentVisibility = 'private' | 'shared' | 'public'
export type ShareContentType = 'story' | 'page' | 'opinion' | 'weekly_thought'
export type ReactionType = 'resonate' | 'insightful' | 'heart'
export type ReportReason = 'harassment' | 'hate_speech' | 'spam' | 'explicit' | 'self_harm' | 'other'

export interface BlockedUserItem {
  id: string
  is_anonymous: boolean
  username: string | null
  display_name: string
  avatar_url?: string | null
  created_at: string
}

export interface UserMe {
  id: string
  username: string
  display_name: string
  email?: string | null
  avatar_url?: string | null
  bio: string
  friends_only_sharing: boolean
  has_password?: boolean
  created_at: string
}

export interface PublicProfile {
  id: string
  username: string
  display_name: string
  avatar_url?: string | null
  bio: string
  relationship: 'self' | 'friend' | 'pending_sent' | 'pending_received' | 'none'
  pending_request_id?: string | null
  is_blocked?: boolean
  block_id?: string | null
}

export interface AuthResponse {
  access_token: string
  token_type: string
  expires_at: string
  user: UserMe
}

export interface ReactionSummary {
  counts: {
    resonate: number
    insightful: number
    heart: number
  }
  my_reactions: ReactionType[]
}

export interface NoteImageItem {
  id: string
  url: string
  original_filename: string
  mime_type: string
  file_size: number
  image_order: number
  created_at: string
}

export interface NoteSong {
  title: string
  artist: string
  album?: string
  cover_url?: string | null
  preview_url?: string | null
  link_url?: string | null
  youtube_id?: string | null
  start_sec?: number | null
  end_sec?: number | null
}

export interface NoteTagItem {
  username: string | null
  display_name: string
  avatar_url?: string | null
  is_anonymous: boolean
}

export interface OpinionItem {
  id: string
  content_type: 'opinion' | 'weekly_thought'
  title: string
  content: string
  note_color: string
  week_label?: string | null
  status: ContentStatus
  visibility: ContentVisibility
  published_at?: string | null
  created_at: string
  updated_at: string
  is_owner: boolean
  author_status: 'you' | 'friend' | 'shared_by' | 'anonymous'
  author_display: string
  author_username?: string | null
  author_display_name?: string | null
  author_avatar_url?: string | null
  share_count?: number
  completely_anonymous?: boolean
  reactions: ReactionSummary
  images?: NoteImageItem[]
  song?: NoteSong | null
  tagged_users?: NoteTagItem[]
}

export interface ChapterItem {
  id: string
  story_id: string
  title: string
  content: string
  chapter_order: number
  created_at: string
  updated_at: string
}

export interface StoryItem {
  id: string
  title: string
  description: string
  cover_image_url?: string | null
  status: ContentStatus
  visibility: ContentVisibility
  is_owner: boolean
  author_username: string
  author_display_name: string
  chapter_count: number
  share_count?: number
  published_at?: string | null
  shared_at?: string | null
  created_at: string
  updated_at: string
  chapters?: ChapterItem[]
}

export interface PageImageItem {
  id: string
  page_id: string
  url: string
  original_filename: string
  mime_type: string
  file_size: number
  caption: string
  image_order: number
  created_at: string
}

export interface MemoryPageItem {
  id: string
  title: string
  description: string
  memory_date?: string | null
  tags: string[]
  paper_color: string
  status: ContentStatus
  visibility: ContentVisibility
  is_owner: boolean
  author_username: string
  author_display_name: string
  image_count: number
  cover_url?: string | null
  images: PageImageItem[]
  share_count?: number
  published_at?: string | null
  shared_at?: string | null
  created_at: string
  updated_at: string
}

export interface FriendItem {
  id: string
  username: string
  display_name: string
  avatar_url?: string | null
  bio: string
  friends_since: string
}

export interface FriendRequestItem {
  id: string
  direction: 'incoming' | 'outgoing'
  status: string
  other_user_id: string
  other_username: string
  other_display_name: string
  other_avatar_url?: string | null
  created_at: string
}

export interface ShareRecord {
  share_id: string
  content_type: ShareContentType
  content_id: string
  owner_username?: string
  owner_display_name?: string
  recipient_id?: string
  recipient_username?: string
  recipient_display_name?: string
  shared_at: string
  title: string
  preview?: string
  status: ContentStatus
  visibility?: ContentVisibility
  meta: string
}

export interface NotificationItem {
  id: string
  notification_type:
    | 'friend_request'
    | 'friend_accepted'
    | 'story_shared'
    | 'page_shared'
    | 'opinion_shared'
    | 'weekly_thought_shared'
    | 'invite_accepted'
    | 'opinion_tagged'
    | 'weekly_thought_tagged'
  title: string
  message: string
  sender_username?: string | null
  sender_display_name?: string | null
  related_content_type?: string | null
  related_content_id?: string | null
  is_read: boolean
  created_at: string
}

export interface DashboardSummary {
  counts: {
    opinions: number
    opinions_published: number
    weekly_thoughts: number
    stories: number
    chapters: number
    pages: number
    friends: number
    incoming_requests: number
    shared_with_me: number
    unread_notifications: number
  }
  recent_stories: Array<{
    id: string
    title: string
    status: ContentStatus
    visibility: ContentVisibility
    chapter_count: number
    updated_at: string
  }>
  recent_pages: Array<{
    id: string
    title: string
    status: ContentStatus
    visibility: ContentVisibility
    image_count: number
    memory_date?: string | null
    updated_at: string
  }>
  recent_opinions: Array<{
    id: string
    title: string
    note_color: string
    status: ContentStatus
    updated_at: string
  }>
}

export interface Paginated<T> {
  items: T[]
  total: number
  limit: number
  offset: number
}
