import { useCallback, useSyncExternalStore } from "react"

/** Следит за медиазапросом, когда от ширины экрана зависит не только стиль, но и поведение. */
export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query)
      media.addEventListener("change", onChange)
      return () => media.removeEventListener("change", onChange)
    },
    [query]
  )

  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}
