import { cn } from "../../lib/utils"
import { INPUT_BASE, borderFor } from "../components/fieldStyles"

/** Поле логина: телефон не должен начинать его с большой буквы и исправлять. */
export function LoginInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input
      type="text"
      value={value}
      autoComplete="username"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
      className={cn(INPUT_BASE, "h-11", borderFor())}
    />
  )
}
