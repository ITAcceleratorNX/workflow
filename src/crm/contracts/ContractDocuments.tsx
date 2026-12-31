import { useRef, useState, type FormEvent } from "react"
import { ExternalLink, FileText, Link2, Loader2, Trash2, Upload } from "lucide-react"
import { DOCUMENT_MAX_BYTES, DOCUMENT_TOO_LARGE, DOCUMENT_TYPE, DOCUMENT_WRONG_FORMAT } from "@shared/document.js"
import { Button } from "../../components/ui/button"
import { CrmError } from "../api"
import { ConfirmDialog } from "../components/ConfirmDialog"
import { Field, TextInput } from "../components/fields"
import { fileUrl } from "../estate/api"
import * as contractsApi from "./api"
import type { Contract, ContractDocument } from "./types"

interface ContractDocumentsProps {
  contract: Contract
  onChange: (contract: Contract) => void
  onNotify: (text: string, tone: "success" | "error") => void
  onSignOut: () => void
}

/** Windows без программы для PDF не сообщает тип файла, тогда смотрим на расширение. */
const isPdf = (file: File) => file.type === DOCUMENT_TYPE || (!file.type && /\.pdf$/i.test(file.name))

function sizeText(bytes: number) {
  const mb = bytes / (1024 * 1024)
  return mb < 0.1 ? `${Math.max(1, Math.round(bytes / 1024))} КБ` : `${mb.toFixed(1).replace(".", ",")} МБ`
}

const messageOf = (cause: unknown, fallback: string) =>
  cause instanceof CrmError ? cause.message : `${fallback}. Проверьте соединение и попробуйте снова`

/** Документы договора: сколько угодно PDF и ссылок. */
export function ContractDocuments({ contract, onChange, onNotify, onSignOut }: ContractDocumentsProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [linking, setLinking] = useState(false)
  const [deleting, setDeleting] = useState<ContractDocument | null>(null)
  const [busy, setBusy] = useState(false)

  /** По одному: ошибка в одном файле не мешает остальным. */
  async function upload(files: File[]) {
    const failed: string[] = []
    setProblems([])

    for (const [index, file] of files.entries()) {
      setProgress({ current: index + 1, total: files.length })
      try {
        if (!isPdf(file)) throw new CrmError(DOCUMENT_WRONG_FORMAT, 400)
        if (file.size > DOCUMENT_MAX_BYTES) throw new CrmError(DOCUMENT_TOO_LARGE, 413)
        onChange(await contractsApi.uploadPdf(contract.id, file))
      } catch (cause) {
        if (cause instanceof CrmError && cause.status === 401) return onSignOut()
        failed.push(`${file.name}: ${messageOf(cause, "Не удалось загрузить")}`)
      }
    }

    setProgress(null)
    setProblems(failed)
    const done = files.length - failed.length
    if (done > 0) onNotify(done === 1 ? "Документ загружен" : `Загружено документов: ${done}`, "success")
  }

  async function remove(document: ContractDocument) {
    setBusy(true)
    try {
      onChange(await contractsApi.deleteDocument(document.id))
      onNotify("Документ удалён", "success")
    } catch (cause) {
      if (cause instanceof CrmError && cause.status === 401) return onSignOut()
      onNotify(messageOf(cause, "Не удалось удалить документ"), "error")
    } finally {
      setBusy(false)
      setDeleting(null)
    }
  }

  return (
    <section className="mt-6">
      <h2 className="text-lg font-bold text-brand-900">Документы</h2>

      {contract.documents.length === 0 ? (
        <p className="mt-1 text-[14px] text-ink-muted">Документов пока нет. Загрузите PDF или добавьте ссылку.</p>
      ) : (
        <ul className="card-base mt-3 divide-y divide-brand-50 overflow-hidden">
          {contract.documents.map((document) => (
            <li key={document.id} className="flex items-center gap-2 pr-2 sm:pr-4">
              <a
                href={document.url ?? fileUrl(document.file_id ?? 0)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 transition-colors hover:bg-brand-50/60 focus-visible:bg-brand-50 focus-visible:outline-none sm:px-6"
              >
                {document.url ? (
                  <ExternalLink className="h-5 w-5 shrink-0 text-brand-400" aria-hidden="true" />
                ) : (
                  <FileText className="h-5 w-5 shrink-0 text-brand-400" aria-hidden="true" />
                )}
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-brand-700 [overflow-wrap:anywhere]">
                    {document.name}
                  </span>
                  <span className="block text-[13px] text-ink-muted [overflow-wrap:anywhere]">
                    {document.url ? `Ссылка, ${new URL(document.url).hostname}` : `PDF, ${sizeText(document.size ?? 0)}`}
                  </span>
                </span>
              </a>
              <button
                type="button"
                aria-label={`Удалить документ ${document.name}`}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-soft transition-colors hover:bg-rose-50 hover:text-rose-600"
                onClick={() => setDeleting(document)}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={`${DOCUMENT_TYPE},.pdf`}
        aria-label="Файлы PDF"
        className="hidden"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          /* Сброс нужен, чтобы тот же файл можно было выбрать повторно */
          event.target.value = ""
          if (files.length) void upload(files)
        }}
      />

      {linking ? (
        <LinkForm
          contractId={contract.id}
          onSaved={(updated) => {
            onChange(updated)
            setLinking(false)
            onNotify("Ссылка добавлена", "success")
          }}
          onClose={() => setLinking(false)}
          onSignOut={onSignOut}
        />
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={progress !== null} onClick={() => inputRef.current?.click()}>
            {progress ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {!progress
              ? "Загрузить PDF"
              : progress.total === 1
                ? "Загружаем"
                : `Загружаем ${progress.current} из ${progress.total}`}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={progress !== null}
            onClick={() => {
              setProblems([])
              setLinking(true)
            }}
          >
            <Link2 className="h-4 w-4" />
            Добавить ссылку
          </Button>
        </div>
      )}

      {problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-1 text-[13px] font-medium text-rose-700 [overflow-wrap:anywhere]">
          {problems.map((problem, index) => (
            <li key={index}>{problem}</li>
          ))}
        </ul>
      )}

      {deleting && (
        <ConfirmDialog
          title="Удалить документ?"
          description={
            deleting.url
              ? `Ссылка «${deleting.name}» исчезнет из договора. Сам документ останется на своём месте.`
              : `Файл «${deleting.name}» удалится навсегда.`
          }
          confirmLabel="Удалить"
          busy={busy}
          onConfirm={() => void remove(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </section>
  )
}

function LinkForm({
  contractId,
  onSaved,
  onClose,
  onSignOut,
}: {
  contractId: number
  onSaved: (contract: Contract) => void
  onClose: () => void
  onSignOut: () => void
}) {
  const [url, setUrl] = useState("")
  const [name, setName] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError("")
    try {
      onSaved(await contractsApi.addLink(contractId, url, name))
    } catch (cause) {
      if (cause instanceof CrmError && cause.status === 401) return onSignOut()
      setError(messageOf(cause, "Не удалось добавить ссылку"))
      setSaving(false)
    }
  }

  return (
    <form noValidate className="card-base mt-3 grid gap-3 p-4 sm:grid-cols-2 sm:p-6" onSubmit={(event) => void handleSubmit(event)}>
      <Field label="Ссылка" required>
        <TextInput value={url} onChange={setUrl} placeholder="https://drive.google.com/..." />
      </Field>
      <Field label="Название">
        <TextInput value={name} onChange={setName} placeholder="Скан договора" />
      </Field>
      <p className="text-[12px] text-ink-muted sm:col-span-2">
        CRM не проверяет доступ: документ по ссылке увидят те, кому его открыли в самом сервисе.
      </p>
      {error && (
        <p role="alert" className="text-[13px] font-medium text-rose-700 sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" size="sm" disabled={saving}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {saving ? "Добавляем" : "Добавить"}
        </Button>
        <Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
          Отмена
        </Button>
      </div>
    </form>
  )
}
