import { useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import { cn } from "../../lib/utils"
import { INPUT_BASE, INPUT_HEIGHT, borderFor } from "../components/fieldStyles"

interface PasswordInputProps {
  value: string
  onChange: (value: string) => void
  /** Подсказка менеджеру паролей: подставить сохранённый или предложить новый. */
  autoComplete: "current-password" | "new-password" | "off"
}

/** Поле пароля с кнопкой «показать». */
export function PasswordInput({ value, onChange, autoComplete }: PasswordInputProps) {
  const [visible, setVisible] = useState(false)

  return (
    <span className="relative block">
      <input
        type={visible ? "text" : "password"}
        value={value}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        className={cn(INPUT_BASE, INPUT_HEIGHT, "pr-12", borderFor())}
      />
      <button
        type="button"
        onClick={() => setVisible((shown) => !shown)}
        aria-label={visible ? "Скрыть пароль" : "Показать пароль"}
        className="absolute right-0 top-1/2 flex h-10 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-brand-50 hover:text-ink"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </span>
  )
}
