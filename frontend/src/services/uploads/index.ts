import { apiRequest } from '../api/client'
import type { PageImageItem, StoryItem } from '../../types'

export async function uploadPageImages(pageId: string, files: File[]): Promise<PageImageItem[]> {
  const form = new FormData()
  for (const f of files) {
    form.append('files', f)
  }
  return apiRequest<PageImageItem[]>(`/pages/${pageId}/images`, {
    method: 'POST',
    body: form,
  })
}

export async function uploadStoryCover(storyId: string, file: File): Promise<StoryItem> {
  const form = new FormData()
  form.append('file', file)
  return apiRequest<StoryItem>(`/stories/${storyId}/cover`, {
    method: 'POST',
    body: form,
  })
}

export async function uploadAvatar(file: File): Promise<{ avatar_url: string }> {
  const form = new FormData()
  form.append('file', file)
  return apiRequest<{ avatar_url: string }>('/uploads/avatar', {
    method: 'POST',
    body: form,
  })
}
