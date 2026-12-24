import { apiRequest } from './client'
import type {
  AuthResponse,
  BlockedUserItem,
  ChapterItem,
  DashboardSummary,
  FriendItem,
  FriendRequestItem,
  MemoryPageItem,
  NoteSong,
  NotificationItem,
  OpinionItem,
  Paginated,
  PublicProfile,
  ReactionSummary,
  ReactionType,
  ReportReason,
  ShareContentType,
  ShareRecord,
  StoryItem,
  UserMe,
} from '../../types'

export const api = {
  // Auth
  checkUsername: (username: string) =>
    apiRequest<{ username: string; available: boolean; reason?: string | null }>(
      `/auth/check-username?username=${encodeURIComponent(username)}`,
    ),
  register: (payload: {
    email: string
    password: string
    username: string
    display_name: string
    invite_token?: string
  }) => apiRequest<AuthResponse>('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload: { email: string; password: string }) =>
    apiRequest<AuthResponse>('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => apiRequest<{ message: string }>('/auth/logout', { method: 'POST' }),
  forgotPassword: (email: string) =>
    apiRequest<{ message: string; dev_reset_link?: string | null }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  resetPassword: (token: string, new_password: string) =>
    apiRequest<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, new_password }),
    }),
  me: () => apiRequest<UserMe>('/auth/me'),
  updateMe: (payload: { display_name?: string; bio?: string; friends_only_sharing?: boolean }) =>
    apiRequest<UserMe>('/auth/me', { method: 'PATCH', body: JSON.stringify(payload) }),

  // Users & Dashboard
  dashboardSummary: () => apiRequest<DashboardSummary>('/users/summary'),
  searchUsers: (q: string, excludeSelf = true) =>
    apiRequest<PublicProfile[]>(`/users/search?q=${encodeURIComponent(q)}&exclude_self=${excludeSelf}`),
  getUserProfile: (username: string) => apiRequest<PublicProfile>(`/users/${encodeURIComponent(username)}`),
  deleteAccount: (payload: { password?: string; confirm_username?: string }) =>
    apiRequest<{ message: string }>('/auth/me', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    }),
  authConfig: () =>
    apiRequest<{
      app_name: string
      auth_backend: string
      storage_backend: string
      max_upload_size_mb: number
      google_client_id: string | null
    }>('/auth/config'),
  googleAuth: (payload: {
    credential: string
    username?: string
    display_name?: string
    invite_token?: string
  }) =>
    apiRequest<
      | (AuthResponse & { status: 'ok' })
      | {
          status: 'needs_username'
          email: string
          suggested_name: string
          suggested_username: string
        }
    >('/auth/google', { method: 'POST', body: JSON.stringify(payload) }),
  listBlockedUsers: () => apiRequest<{ items: BlockedUserItem[] }>('/users/blocks'),
  blockUser: (username: string) =>
    apiRequest<{ message: string }>(`/users/${encodeURIComponent(username)}/block`, {
      method: 'POST',
    }),
  unblockById: (blockId: string) =>
    apiRequest<{ message: string }>(`/users/blocks/${encodeURIComponent(blockId)}`, {
      method: 'DELETE',
    }),
  reportNote: (
    contentType: 'opinion' | 'weekly_thought',
    noteId: string,
    payload: { reason: ReportReason; details?: string },
  ) =>
    apiRequest<{ message: string }>(
      `${contentType === 'opinion' ? '/opinions' : '/weekly-thoughts'}/${noteId}/report`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  blockNoteAuthor: (contentType: 'opinion' | 'weekly_thought', noteId: string) =>
    apiRequest<{ message: string }>(
      `${contentType === 'opinion' ? '/opinions' : '/weekly-thoughts'}/${noteId}/block-author`,
      { method: 'POST' },
    ),

  // Friends & Invites
  listFriends: () => apiRequest<FriendItem[]>('/friends'),
  listFriendRequests: () =>
    apiRequest<{ incoming: FriendRequestItem[]; outgoing: FriendRequestItem[] }>('/friends/requests'),
  sendFriendRequest: (username: string) =>
    apiRequest<FriendRequestItem>('/friends/requests', {
      method: 'POST',
      body: JSON.stringify({ username }),
    }),
  acceptFriendRequest: (requestId: string) =>
    apiRequest<{ message: string }>(`/friends/requests/${requestId}/accept`, { method: 'POST' }),
  rejectFriendRequest: (requestId: string) =>
    apiRequest<{ message: string }>(`/friends/requests/${requestId}/reject`, { method: 'POST' }),
  cancelFriendRequest: (requestId: string) =>
    apiRequest<{ message: string }>(`/friends/requests/${requestId}`, { method: 'DELETE' }),
  removeFriend: (friendUserId: string) =>
    apiRequest<{ message: string }>(`/friends/${friendUserId}`, { method: 'DELETE' }),
  createInvite: (note: string) =>
    apiRequest<{ token: string; invite_url: string; expires_at: string; note: string }>('/friends/invites', {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  inspectInvite: (token: string) =>
    apiRequest<{
      valid: boolean
      inviter_username?: string | null
      inviter_display_name?: string | null
      note?: string | null
      expires_at?: string | null
    }>(`/friends/invites/${encodeURIComponent(token)}`),

  // Opinions
  listMyOpinions: (status?: 'draft' | 'published') =>
    apiRequest<Paginated<OpinionItem>>(`/opinions/mine${status ? `?status=${status}` : ''}`),
  opinionsFeed: (params: { scope?: 'all' | 'friends' | 'mine'; q?: string; limit?: number; offset?: number } = {}) => {
    const sp = new URLSearchParams()
    if (params.scope) sp.set('scope', params.scope)
    if (params.q) sp.set('q', params.q)
    if (params.limit) sp.set('limit', String(params.limit))
    if (params.offset) sp.set('offset', String(params.offset))
    return apiRequest<Paginated<OpinionItem>>(`/opinions/feed?${sp.toString()}`)
  },
  getOpinion: (id: string) => apiRequest<OpinionItem>(`/opinions/${id}`),
  createOpinion: (payload: {
    title: string
    content: string
    note_color: string
    song?: NoteSong | null
    completely_anonymous?: boolean
    tagged_usernames?: string[]
  }) => apiRequest<OpinionItem>('/opinions', { method: 'POST', body: JSON.stringify(payload) }),
  updateOpinion: (
    id: string,
    payload: {
      title?: string
      content?: string
      note_color?: string
      song?: NoteSong | null
      completely_anonymous?: boolean
      tagged_usernames?: string[]
    },
  ) => apiRequest<OpinionItem>(`/opinions/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  publishOpinion: (id: string) => apiRequest<OpinionItem>(`/opinions/${id}/publish`, { method: 'POST' }),
  unpublishOpinion: (id: string) => apiRequest<OpinionItem>(`/opinions/${id}/unpublish`, { method: 'POST' }),
  deleteOpinion: (id: string) => apiRequest<{ message: string }>(`/opinions/${id}`, { method: 'DELETE' }),
  reactOpinion: (id: string, reaction: ReactionType) =>
    apiRequest<ReactionSummary>(`/opinions/${id}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ reaction }),
    }),
  deleteNoteImage: (contentType: 'opinion' | 'weekly_thought', noteId: string, imageId: string) =>
    apiRequest<{ message: string }>(
      `${contentType === 'opinion' ? '/opinions' : '/weekly-thoughts'}/${noteId}/images/${imageId}`,
      { method: 'DELETE' },
    ),

  // Weekly Thoughts
  listMyWeeklyThoughts: (status?: 'draft' | 'published') =>
    apiRequest<Paginated<OpinionItem>>(`/weekly-thoughts/mine${status ? `?status=${status}` : ''}`),
  weeklyThoughtsFeed: (params: { scope?: 'all' | 'friends' | 'mine'; q?: string; limit?: number; offset?: number } = {}) => {
    const sp = new URLSearchParams()
    if (params.scope) sp.set('scope', params.scope)
    if (params.q) sp.set('q', params.q)
    if (params.limit) sp.set('limit', String(params.limit))
    if (params.offset) sp.set('offset', String(params.offset))
    return apiRequest<Paginated<OpinionItem>>(`/weekly-thoughts/feed?${sp.toString()}`)
  },
  getWeeklyThought: (id: string) => apiRequest<OpinionItem>(`/weekly-thoughts/${id}`),
  createWeeklyThought: (payload: {
    title: string
    content: string
    note_color: string
    week_label?: string
    song?: NoteSong | null
    completely_anonymous?: boolean
    tagged_usernames?: string[]
  }) => apiRequest<OpinionItem>('/weekly-thoughts', { method: 'POST', body: JSON.stringify(payload) }),
  updateWeeklyThought: (
    id: string,
    payload: {
      title?: string
      content?: string
      note_color?: string
      week_label?: string
      song?: NoteSong | null
      completely_anonymous?: boolean
      tagged_usernames?: string[]
    },
  ) => apiRequest<OpinionItem>(`/weekly-thoughts/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  searchSongs: (q: string, source?: 'youtube' | 'itunes') =>
    apiRequest<{
      items: NoteSong[]
      source: 'youtube' | 'itunes'
      youtube_configured: boolean
      message?: string
    }>(`/music/search?q=${encodeURIComponent(q)}${source ? `&source=${source}` : ''}`),
  publishWeeklyThought: (id: string) =>
    apiRequest<OpinionItem>(`/weekly-thoughts/${id}/publish`, { method: 'POST' }),
  unpublishWeeklyThought: (id: string) =>
    apiRequest<OpinionItem>(`/weekly-thoughts/${id}/unpublish`, { method: 'POST' }),
  deleteWeeklyThought: (id: string) =>
    apiRequest<{ message: string }>(`/weekly-thoughts/${id}`, { method: 'DELETE' }),
  reactWeeklyThought: (id: string, reaction: ReactionType) =>
    apiRequest<ReactionSummary>(`/weekly-thoughts/${id}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ reaction }),
    }),

  // Stories & Chapters
  listMyStories: () => apiRequest<Paginated<StoryItem>>('/stories/mine'),
  listSharedStories: () => apiRequest<Paginated<StoryItem>>('/stories/shared'),
  listPublicStories: () => apiRequest<Paginated<StoryItem>>('/stories/public'),
  getStory: (id: string) => apiRequest<StoryItem>(`/stories/${id}`),
  createStory: (payload: { title: string; description: string }) =>
    apiRequest<StoryItem>('/stories', { method: 'POST', body: JSON.stringify(payload) }),
  updateStory: (id: string, payload: { title?: string; description?: string; visibility?: string }) =>
    apiRequest<StoryItem>(`/stories/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  publishStory: (id: string, payload: { title: string; description?: string; visibility: 'private' | 'shared' | 'public' }) =>
    apiRequest<StoryItem>(`/stories/${id}/publish`, { method: 'POST', body: JSON.stringify(payload) }),
  unpublishStory: (id: string) => apiRequest<StoryItem>(`/stories/${id}/unpublish`, { method: 'POST' }),
  deleteStory: (id: string) => apiRequest<{ message: string }>(`/stories/${id}`, { method: 'DELETE' }),
  removeStoryCover: (id: string) => apiRequest<StoryItem>(`/stories/${id}/cover`, { method: 'DELETE' }),

  addChapter: (storyId: string, payload: { title: string; content: string }) =>
    apiRequest<ChapterItem>(`/stories/${storyId}/chapters`, { method: 'POST', body: JSON.stringify(payload) }),
  updateChapter: (storyId: string, chapterId: string, payload: { title?: string; content?: string }) =>
    apiRequest<ChapterItem>(`/stories/${storyId}/chapters/${chapterId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteChapter: (storyId: string, chapterId: string) =>
    apiRequest<{ message: string }>(`/stories/${storyId}/chapters/${chapterId}`, { method: 'DELETE' }),
  reorderChapters: (storyId: string, chapter_ids: string[]) =>
    apiRequest<ChapterItem[]>(`/stories/${storyId}/chapters/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ chapter_ids }),
    }),

  // Pages
  listMyPages: () => apiRequest<Paginated<MemoryPageItem>>('/pages/mine'),
  listSharedPages: () => apiRequest<Paginated<MemoryPageItem>>('/pages/shared'),
  listPublicPages: () => apiRequest<Paginated<MemoryPageItem>>('/pages/public'),
  getPage: (id: string) => apiRequest<MemoryPageItem>(`/pages/${id}`),
  createPage: (payload: {
    title: string
    description: string
    memory_date?: string | null
    tags: string[]
    paper_color: string
  }) => apiRequest<MemoryPageItem>('/pages', { method: 'POST', body: JSON.stringify(payload) }),
  updatePage: (
    id: string,
    payload: {
      title?: string
      description?: string
      memory_date?: string | null
      tags?: string[]
      paper_color?: string
      visibility?: string
    },
  ) => apiRequest<MemoryPageItem>(`/pages/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  publishPage: (id: string, visibility: 'private' | 'shared' | 'public' = 'public') =>
    apiRequest<MemoryPageItem>(`/pages/${id}/publish?visibility=${visibility}`, { method: 'POST' }),
  unpublishPage: (id: string) => apiRequest<MemoryPageItem>(`/pages/${id}/unpublish`, { method: 'POST' }),
  deletePage: (id: string) => apiRequest<{ message: string }>(`/pages/${id}`, { method: 'DELETE' }),
  updateImageCaption: (pageId: string, imageId: string, caption: string) =>
    apiRequest(`/pages/${pageId}/images/${imageId}`, { method: 'PATCH', body: JSON.stringify({ caption }) }),
  reorderPageImages: (pageId: string, image_ids: string[]) =>
    apiRequest(`/pages/${pageId}/images/reorder`, { method: 'PUT', body: JSON.stringify({ image_ids }) }),
  deletePageImage: (pageId: string, imageId: string) =>
    apiRequest<{ message: string }>(`/pages/${pageId}/images/${imageId}`, { method: 'DELETE' }),

  // Sharing
  listSharedWithMe: (contentType?: ShareContentType) =>
    apiRequest<{ items: ShareRecord[]; total: number }>(
      `/sharing/shared-with-me${contentType ? `?content_type=${contentType}` : ''}`,
    ),
  listMyShares: (contentType?: ShareContentType, contentId?: string) => {
    const sp = new URLSearchParams()
    if (contentType) sp.set('content_type', contentType)
    if (contentId) sp.set('content_id', contentId)
    const qs = sp.toString()
    return apiRequest<{ items: ShareRecord[]; total: number }>(`/sharing/my-shares${qs ? `?${qs}` : ''}`)
  },
  createShare: (payload: { content_type: ShareContentType; content_id: string; recipient_username: string }) =>
    apiRequest<ShareRecord>('/sharing', { method: 'POST', body: JSON.stringify(payload) }),
  revokeShare: (shareId: string) => apiRequest<{ message: string }>(`/sharing/${shareId}`, { method: 'DELETE' }),

  // Notifications
  listNotifications: (unreadOnly = false) =>
    apiRequest<{ items: NotificationItem[]; total: number; unread_count: number }>(
      `/notifications${unreadOnly ? '?unread_only=true' : ''}`,
    ),
  markNotificationRead: (id: string) =>
    apiRequest<{ message: string }>(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () => apiRequest<{ message: string }>('/notifications/read-all', { method: 'POST' }),
  getStreamToken: () => apiRequest<{ token: string }>('/notifications/stream-token', { method: 'POST' }),
}
