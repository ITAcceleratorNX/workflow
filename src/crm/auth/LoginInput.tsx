import { cn } from "../../lib/utils"
import { INPUT_BASE, INPUT_HEIGHT, borderFor } from "../components/fieldStyles"

/** Поле логина: телефон не должен начинать его с большой буквы и исправлять. */
export function LoginInput({
  value,
  onChange,
  autoComplete = "username",
}: {
  value: string
  onChange: (value: string) => void
  /** off - логин другого человека: браузер не должен подставлять свой. */
  autoComplete?: "username" | "off"
}) {
  return (
    <input
      type="text"
      value={value}
      autoComplete={autoComplete}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
      className={cn(INPUT_BASE, INPUT_HEIGHT, borderFor())}
    />
  )
}
