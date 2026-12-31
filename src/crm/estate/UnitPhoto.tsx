import { useEffect, useRef, useState } from "react"
import { ImageOff, ImagePlus, Loader2 } from "lucide-react"
import { PHOTO_MAX_BYTES, PHOTO_TOO_LARGE, PHOTO_TYPES, PHOTO_WRONG_FORMAT } from "@shared/photo.js"
import { Button } from "../../components/ui/button"
import { Lightbox } from "../../components/ui/Lightbox"
import { fileUrl } from "./api"
import type { EstateUnit } from "./types"

interface UnitPhotoProps {
  unit: EstateUnit
  /** Отправляет файл и обновляет карточку. Ошибка приходит понятным текстом. */
  onUpload: (file: File) => Promise<void>
  /** Сообщает об ошибке, если карточку закрыли раньше, чем пришёл ответ. */
  onLateError: (message: string) => void
}

/** Фото офиса: заглушка с загрузкой, если фото нет, иначе снимок с заменой. */
export function UnitPhoto({ unit, onUpload, onLateError }: UnitPhotoProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const mounted = useRef(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState("")
  const [zoomed, setZoomed] = useState(false)
  const [brokenId, setBrokenId] = useState<number | null>(null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!zoomed) return
    /* Просмотр открыт поверх карточки: Escape закрывает только его */
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.stopPropagation()
      setZoomed(false)
    }
    document.addEventListener("keydown", onKeyDown, true)
    return () => document.removeEventListener("keydown", onKeyDown, true)
  }, [zoomed])

  async function choose(file: File) {
    if (!PHOTO_TYPES.includes(file.type)) return setError(PHOTO_WRONG_FORMAT)
    if (file.size > PHOTO_MAX_BYTES) return setError(PHOTO_TOO_LARGE)

    setError("")
    setUploading(true)
    try {
      await onUpload(file)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Не удалось загрузить фото"
      if (mounted.current) setError(message)
      else onLateError(`Офис ${unit.name}: ${message}`)
    } finally {
      if (mounted.current) setUploading(false)
    }
  }

  const photoId = unit.photo_file_id
  const alt = `Фото офиса ${unit.name}`

  const button = (label: string, className?: string) => (
    <Button
      variant="outline"
      size="sm"
      className={className}
      disabled={uploading}
      onClick={() => inputRef.current?.click()}
    >
      {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
      {uploading ? "Загружаем" : label}
    </Button>
  )

  return (
    <div className="mt-4">
      <input
        ref={inputRef}
        type="file"
        accept={PHOTO_TYPES.join(",")}
        aria-label={alt}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          /* Сброс нужен, чтобы тот же файл можно было выбрать повторно */
          event.target.value = ""
          if (file) void choose(file)
        }}
      />

      {photoId === null ? (
        <div className="flex aspect-[4/3] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-brand-200 bg-brand-50/60 p-4 text-center">
          <ImagePlus className="h-8 w-8 text-brand-300" aria-hidden="true" />
          <p className="text-[13px] text-ink-muted">Фото офиса пока нет</p>
          {button("Загрузить фото")}
        </div>
      ) : (
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-brand-50">
          {brokenId === photoId ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
              <ImageOff className="h-8 w-8 text-brand-300" aria-hidden="true" />
              <p className="text-[13px] text-ink-muted">Не удалось показать фото. Обновите страницу позже</p>
            </div>
          ) : (
            <button
              type="button"
              aria-label={`${alt}: открыть целиком`}
              className="block h-full w-full cursor-zoom-in"
              onClick={() => setZoomed(true)}
            >
              <img
                key={photoId}
                src={fileUrl(photoId)}
                alt={alt}
                className="h-full w-full object-cover"
                onError={() => setBrokenId(photoId)}
              />
            </button>
          )}
          {button("Заменить", "absolute bottom-3 right-3 shadow-card")}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-[13px] font-medium text-rose-700">
          {error}
        </p>
      )}

      {zoomed && photoId !== null && (
        <Lightbox
          photos={[{ src: fileUrl(photoId), alt }]}
          index={0}
          onClose={() => setZoomed(false)}
          onNavigate={() => undefined}
        />
      )}
    </div>
  )
}
