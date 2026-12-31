import { useState } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "../../components/ui/button"
import { cn } from "../../lib/utils"
import { formatDateTime } from "../format"
import { describeEvent } from "../leadEvents"
import type { LeadEvent } from "../types"
import type { LeadFeed } from "../useLeadFeed"
import { TextArea } from "./fields"

export const COMMENT_PLACEHOLDER = "Суть разговора, результат контакта, договорённости"

/** Сколько последних записей видно, пока лента стоит между разделами карточки. */
const RECENT = 4

/**
 * История и комментарии лида, новые сверху. На широком экране это отдельная колонка
 * справа со своей прокруткой, на остальных - раздел карточки сразу после заявки.
 */
export function LeadHistory({ feed, disabled }: { feed: LeadFeed; disabled: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const events = feed.events?.slice().reverse()

  return (
    <section
      id="section-history"
      className={cn(
        "rounded-2xl border border-brand-100 bg-white p-4 sm:p-5",
        "xl:absolute xl:inset-y-0 xl:right-0 xl:!mt-0 xl:flex xl:w-96 xl:flex-col xl:rounded-none xl:border-y-0 xl:border-r-0 xl:pb-0"
      )}
    >
      <h3 className="text-[15px] font-bold text-brand-900">История и комментарии</h3>

      <form
        className="mt-3 shrink-0"
        onSubmit={(event) => {
          event.preventDefault()
          void feed.send()
        }}
      >
        <TextArea
          label="Новый комментарий"
          value={feed.comment}
          onChange={feed.setComment}
          readOnly={feed.sending}
          rows={2}
          placeholder={COMMENT_PLACEHOLDER}
        />
        {feed.sendError && (
          <p role="alert" className="mt-1 text-[13px] font-medium text-rose-600">
            {feed.sendError}
          </p>
        )}
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-[12px] text-ink-soft">Изменить или удалить запись нельзя</p>
          <Button type="submit" size="sm" disabled={disabled || feed.sending || !feed.comment.trim()} className="h-10">
            {feed.sending && <Loader2 className="h-4 w-4 animate-spin" />}
            {feed.sending ? "Отправляем" : "Отправить"}
          </Button>
        </div>
      </form>

      <div className="mt-4 border-t border-brand-100 pt-4 xl:-mx-5 xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:overscroll-contain xl:px-5 xl:pb-5">
        {feed.loadError ? (
          <div role="alert" className="flex items-center justify-between gap-3">
            <p className="text-[13px] font-medium text-rose-600">{feed.loadError}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void feed.load()} className="h-10 shrink-0">
              Повторить
            </Button>
          </div>
        ) : !events ? (
          <p className="text-[13px] text-ink-soft">Загружаем историю</p>
        ) : (
          <>
            <ol className="space-y-4">
              {events.map((event, index) => (
                <li key={event.id} className={cn(!expanded && index >= RECENT && "max-xl:hidden")}>
                  {event.kind === "comment" ? <Comment event={event} /> : <Change event={event} />}
                </li>
              ))}
            </ol>
            {!expanded && events.length > RECENT && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setExpanded(true)}
                className="mt-4 h-10 w-full xl:hidden"
              >
                Показать всю историю ({events.length})
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  )
}

function Comment({ event }: { event: LeadEvent }) {
  return (
    <div className="rounded-xl bg-brand-50 px-3 py-2.5">
      <p className="text-[12px] text-ink-muted [overflow-wrap:anywhere]">
        <span className="text-[13px] font-semibold text-brand-900">{event.author ?? "Автор неизвестен"}</span>
        {" · "}
        {/* Без автора только тексты из прежнего поля: известно лишь, когда заявку меняли последний раз */}
        {event.author ? formatDateTime(event.created_at) : `не позднее ${formatDateTime(event.created_at).slice(0, 10)}`}
      </p>
      <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed text-ink [overflow-wrap:anywhere]">
        {event.body}
      </p>
    </div>
  )
}

function Change({ event }: { event: Exclude<LeadEvent, { kind: "comment" }> }) {
  const { title, before, after, text } = describeEvent(event)

  return (
    <div className="px-3 [overflow-wrap:anywhere]">
      <p className={cn("text-[14px]", after ? "text-ink-muted" : "font-semibold text-ink")}>
        {title}
        {after && ": "}
        {before && `${before} → `}
        {after && <span className="font-semibold text-ink">{after}</span>}
      </p>
      {text && <p className="mt-0.5 whitespace-pre-wrap text-[14px] leading-relaxed text-ink">{text}</p>}
      <p className="mt-0.5 text-[12px] text-ink-soft">
        {event.author && `${event.author} · `}
        {formatDateTime(event.created_at)}
      </p>
    </div>
  )
}
