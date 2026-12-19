import { useRef, useState } from 'react'
import { Loader2, UploadCloud } from 'lucide-react'

interface ImageUploaderProps {
  multiple?: boolean
  uploading?: boolean
  label?: string
  hint?: string
  onFilesSelected: (files: File[]) => void | Promise<void>
}

export function ImageUploader({
  multiple = true,
  uploading = false,
  label = 'Drop photographs here or click to choose',
  hint = 'JPEG, PNG, WebP, or GIF · up to 10 MB each · stored securely',
  onFilesSelected,
}: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return
    const files = Array.from(list)
    void onFilesSelected(files)
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        handleFiles(e.dataTransfer.files)
      }}
      onClick={() => !uploading && inputRef.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
          e.preventDefault()
          inputRef.current?.click()
        }
      }}
      className={`rounded-xl border-2 border-dashed p-6 sm:p-8 text-center cursor-pointer transition-all ${
        dragging
          ? 'bg-[#B8FFF7] border-[#0B2559] scale-[1.01]'
          : 'bg-[#FFFDF4] border-[#0B2559]/60 hover:bg-[#E0F2FE] hover:border-[#0B2559]'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple={multiple}
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      {uploading ? (
        <div className="flex flex-col items-center gap-2 text-[#1562D8]">
          <Loader2 className="w-8 h-8 animate-spin" />
          <p className="font-bold text-sm">Uploading photographs...</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <div className="w-12 h-12 rounded-full bg-[#227DFF]/15 border-2 border-[#0B2559] flex items-center justify-center">
            <UploadCloud className="w-6 h-6 text-[#1562D8]" />
          </div>
          <p className="font-bold text-sm sm:text-base text-[#111827]">{label}</p>
          <p className="text-xs text-[#4B5563]">{hint}</p>
        </div>
      )}
    </div>
  )
}
