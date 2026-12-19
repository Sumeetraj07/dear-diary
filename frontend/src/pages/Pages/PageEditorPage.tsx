import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Eye,
  Globe,
  Save,
  Share2,
  Trash2,
  Undo2,
} from 'lucide-react'
import { api } from '../../services/api'
import { uploadPageImages } from '../../services/uploads'
import { useToast } from '../../context/ToastContext'
import type { MemoryPageItem, PageImageItem } from '../../types'
import { PAPER_COLORS, formatBytes } from '../../utils/validation'
import { StatusBadge } from '../../components/Decorative/StatusBadge'
import { ImageUploader } from '../../components/ImageGallery/ImageUploader'
import { ShareModal } from '../../components/Modals/ShareModal'
import { ConfirmModal } from '../../components/Modals/ConfirmModal'
import { ErrorState, LoadingState } from '../../components/Common/States'

export function PageEditorPage() {
  const { pageId } = useParams()
  const isNew = !pageId
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [page, setPage] = useState<MemoryPageItem | null>(null)
  const [images, setImages] = useState<PageImageItem[]>([])
  const [loading, setLoading] = useState(!isNew)
  const [error, setError] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [memoryDate, setMemoryDate] = useState('')
  const [tagsText, setTagsText] = useState('')
  const [paperColor, setPaperColor] = useState<string>('#3FA2FF')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [captionDrafts, setCaptionDrafts] = useState<Record<string, string>>({})
  const [pendingFiles, setPendingFiles] = useState<File[]>([])

  const [shareOpen, setShareOpen] = useState(false)
  const [deleteImgTarget, setDeleteImgTarget] = useState<PageImageItem | null>(null)

  const load = useCallback(async () => {
    if (!pageId) return
    setLoading(true)
    setError(null)
    try {
      const data = await api.getPage(pageId)
      if (!data.is_owner) {
        setError('Only the owner can edit this memory page.')
        return
      }
      setPage(data)
      setTitle(data.title)
      setDescription(data.description)
      setMemoryDate(data.memory_date || '')
      setTagsText((data.tags || []).join(', '))
      setPaperColor(data.paper_color || '#3FA2FF')
      setImages(data.images || [])
      const map: Record<string, string> = {}
      for (const img of data.images || []) {
        map[img.id] = img.caption || ''
      }
      setCaptionDrafts(map)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load memory page.')
    } finally {
      setLoading(false)
    }
  }, [pageId])

  useEffect(() => {
    void load()
  }, [load])

  const parseTags = () =>
    tagsText
      .split(',')
      .map((t) => t.trim().replace(/^#+/, '').toLowerCase())
      .filter(Boolean)

  const savePage = async (filesToUpload?: File[]) => {
    if (!title.trim()) {
      showToast('Please give your memory page a title.', 'error')
      return
    }
    setSaving(true)
    try {
      if (isNew) {
        const created = await api.createPage({
          title: title.trim(),
          description: description.trim(),
          memory_date: memoryDate || null,
          tags: parseTags(),
          paper_color: paperColor,
        })
        const queue = filesToUpload ?? pendingFiles
        if (queue.length > 0) {
          setUploading(true)
          await uploadPageImages(created.id, queue)
          setPendingFiles([])
        }
        showToast('Memory page saved as a private draft!', 'success')
        navigate(`/pages/${created.id}/edit`, { replace: true })
      } else if (page) {
        const updated = await api.updatePage(page.id, {
          title: title.trim(),
          description: description.trim(),
          memory_date: memoryDate || null,
          tags: parseTags(),
          paper_color: paperColor,
        })
        setPage(updated)
        showToast('Memory page saved!', 'success')
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save page.', 'error')
    } finally {
      setSaving(false)
      setUploading(false)
    }
  }

  const handleUpload = async (files: File[]) => {
    if (isNew) {
      setPendingFiles((prev) => [...prev, ...files])
      showToast(`${files.length} photo(s) queued — save page to upload.`, 'info')
      return
    }
    if (!page) return
    setUploading(true)
    try {
      const added = await uploadPageImages(page.id, files)
      setImages((prev) => [...prev, ...added])
      setCaptionDrafts((prev) => {
        const next = { ...prev }
        for (const img of added) next[img.id] = img.caption || ''
        return next
      })
      showToast(`Uploaded ${added.length} photograph${added.length === 1 ? '' : 's'}!`, 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Image upload failed.', 'error')
    } finally {
      setUploading(false)
    }
  }

  const saveCaption = async (img: PageImageItem) => {
    if (!page) return
    try {
      const caption = captionDrafts[img.id] ?? ''
      await api.updateImageCaption(page.id, img.id, caption)
      setImages((prev) => prev.map((i) => (i.id === img.id ? { ...i, caption } : i)))
      showToast('Caption saved!', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save caption.', 'error')
    }
  }

  const moveImage = async (idx: number, direction: -1 | 1) => {
    if (!page) return
    const target = idx + direction
    if (target < 0 || target >= images.length) return
    const copy = [...images]
    const [moved] = copy.splice(idx, 1)
    copy.splice(target, 0, moved)
    setImages(copy)
    try {
      await api.reorderPageImages(
        page.id,
        copy.map((i) => i.id),
      )
      showToast('Photo order updated.', 'info')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reorder failed.', 'error')
      void load()
    }
  }

  const confirmDeleteImage = async () => {
    if (!page || !deleteImgTarget) return
    try {
      await api.deletePageImage(page.id, deleteImgTarget.id)
      setImages((prev) => prev.filter((i) => i.id !== deleteImgTarget.id))
      setDeleteImgTarget(null)
      showToast('Photo removed.', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete photo.', 'error')
    }
  }

  const togglePublish = async () => {
    if (!page) return
    try {
      const updated =
        page.status === 'published'
          ? await api.unpublishPage(page.id)
          : await api.publishPage(page.id, 'public')
      setPage(updated)
      showToast(
        updated.status === 'published'
          ? 'Memory page published!'
          : 'Memory page returned to private draft.',
        'success',
      )
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error')
    }
  }

  if (loading) {
    return (
      <div className="dd-shell py-14">
        <LoadingState label="Opening scrapbook editor..." />
      </div>
    )
  }

  if (error) {
    return (
      <div className="dd-shell py-14 text-center space-y-4">
        <ErrorState message={error} />
        <Link to="/pages" className="dd-btn-secondary inline-flex">
          <ArrowLeft className="w-4 h-4" /> Back to Pages
        </Link>
      </div>
    )
  }

  return (
    <div className="dd-shell py-8 sm:py-10 max-w-5xl mx-auto space-y-7 animate-dd-fade">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Link to="/pages" className="dd-btn-secondary text-sm py-1.5 px-3">
            <ArrowLeft className="w-4 h-4" /> Pages
          </Link>
          {page && (
            <StatusBadge
              status={page.status}
              visibility={page.visibility}
              shareCount={page.share_count || 0}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {page && (
            <>
              <Link to={`/pages/${page.id}`} className="dd-btn-secondary text-sm py-1.5 px-3">
                <Eye className="w-4 h-4" /> View Scrapbook
              </Link>
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="dd-btn-secondary text-sm py-1.5 px-3"
              >
                <Share2 className="w-4 h-4" /> Share
              </button>
              <button
                type="button"
                onClick={() => void togglePublish()}
                className="dd-btn-secondary text-sm py-1.5 px-3"
              >
                {page.status === 'published' ? (
                  <>
                    <Undo2 className="w-4 h-4" /> Unpublish
                  </>
                ) : (
                  <>
                    <Globe className="w-4 h-4" /> Publish
                  </>
                )}
              </button>
            </>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void savePage()}
            className="dd-btn-primary text-sm py-1.5 px-4"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : isNew ? 'Create Page' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Page Metadata Card */}
      <section className="dd-paper-card p-6 sm:p-8 space-y-5">
        <div className="border-b-2 border-[#111827]/12 pb-3">
          <h1 className="font-hand text-4xl sm:text-5xl font-bold text-[#111827] leading-none">
            {isNew ? 'Create a new memory page' : 'Edit memory page'}
          </h1>
          <p className="text-xs text-[#4B5563] mt-1">
            Private by default. Photographs are stored securely in dedicated storage — never as
            base64 strings in the database.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pg-title" className="block text-sm font-bold text-[#111827] mb-1">
              Page title
            </label>
            <input
              id="pg-title"
              type="text"
              maxLength={180}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. College rooftop sunset"
              className="dd-input font-semibold"
            />
          </div>
          <div>
            <label htmlFor="pg-date" className="block text-sm font-bold text-[#111827] mb-1">
              Date of memory
            </label>
            <input
              id="pg-date"
              type="date"
              value={memoryDate}
              onChange={(e) => setMemoryDate(e.target.value)}
              className="dd-input"
            />
          </div>
        </div>

        <div>
          <label htmlFor="pg-desc" className="block text-sm font-bold text-[#111827] mb-1">
            Story / description
          </label>
          <textarea
            id="pg-desc"
            rows={4}
            maxLength={4000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Write the memory behind these photographs..."
            className="dd-input resize-y leading-relaxed"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <div>
            <label htmlFor="pg-tags" className="block text-sm font-bold text-[#111827] mb-1">
              Tags <span className="font-normal text-[#4B5563]">(comma-separated)</span>
            </label>
            <input
              id="pg-tags"
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="college, sunset, roadtrip"
              className="dd-input"
            />
          </div>
          <div>
            <p className="text-sm font-bold text-[#111827] mb-1.5">Page cover colour</p>
            <div className="flex flex-wrap gap-2">
              {PAPER_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.label}
                  onClick={() => setPaperColor(c.hex)}
                  style={{ backgroundColor: c.hex }}
                  className={`w-8 h-8 rounded-md border-2 cursor-pointer ${
                    paperColor.toUpperCase() === c.hex
                      ? 'border-[#0B2559] scale-110 shadow-[2px_2px_0px_#0B2559]'
                      : 'border-[#0B2559]/40'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Photographs Section */}
      <section className="dd-blue-panel p-6 sm:p-8 space-y-5">
        <div>
          <h2 className="font-hand text-4xl font-bold text-[#F7FE53] leading-none">
            Photographs ({isNew ? pendingFiles.length : images.length})
          </h2>
          <p className="text-white/90 text-sm mt-1">
            Upload real images from your device, add personal captions, and arrange their sequence.
          </p>
        </div>

        <ImageUploader
          multiple
          uploading={uploading}
          onFilesSelected={handleUpload}
          label={
            isNew
              ? 'Select photos now (uploaded when you click Create Page)'
              : 'Drop photographs here or click to upload more'
          }
        />

        {isNew && pendingFiles.length > 0 && (
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {pendingFiles.map((f, idx) => (
              <li
                key={`${f.name}-${idx}`}
                className="flex items-center justify-between bg-white text-[#111827] rounded-lg px-3 py-2 border-2 border-[#0B2559]"
              >
                <span className="font-semibold truncate">{f.name}</span>
                <button
                  type="button"
                  onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-[#991B1B] font-bold ml-2 cursor-pointer"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        {!isNew && images.length > 0 && (
          <div className="space-y-4">
            {images.map((img, idx) => (
              <div
                key={img.id}
                className="rounded-xl bg-[#FFFDF4] border-2 border-[#0B2559] p-4 flex flex-col md:flex-row gap-4 items-start"
              >
                <img
                  src={img.url}
                  alt={img.caption || `Photo ${idx + 1}`}
                  className="w-full md:w-44 h-36 object-cover rounded-lg border-2 border-[#0B2559]/30 shrink-0"
                />
                <div className="flex-1 w-full space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B5563] font-semibold">
                    <span>
                      Photo {idx + 1} · {formatBytes(img.file_size)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => void moveImage(idx, -1)}
                        aria-label="Move photo up"
                        className="p-1.5 rounded bg-white border border-[#0B2559]/30 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === images.length - 1}
                        onClick={() => void moveImage(idx, 1)}
                        aria-label="Move photo down"
                        className="p-1.5 rounded bg-white border border-[#0B2559]/30 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteImgTarget(img)}
                        aria-label="Delete photo"
                        className="p-1.5 rounded bg-[#FEE2E2] text-[#991B1B] border border-[#991B1B]/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={captionDrafts[img.id] ?? ''}
                      onChange={(e) =>
                        setCaptionDrafts((prev) => ({ ...prev, [img.id]: e.target.value }))
                      }
                      maxLength={500}
                      placeholder="Write a caption for this photograph..."
                      className="dd-input text-sm flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => void saveCaption(img)}
                      className="dd-btn-secondary text-xs py-2 px-3 shrink-0"
                    >
                      Save caption
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {page && (
        <ShareModal
          open={shareOpen}
          contentType="page"
          contentId={page.id}
          contentTitle={page.title}
          onClose={() => setShareOpen(false)}
          onChanged={() => void load()}
        />
      )}

      <ConfirmModal
        open={Boolean(deleteImgTarget)}
        title="Delete photograph?"
        description="This photograph will be permanently removed from your page and storage."
        confirmLabel="Delete photo"
        onConfirm={() => void confirmDeleteImage()}
        onCancel={() => setDeleteImgTarget(null)}
      />
    </div>
  )
}
