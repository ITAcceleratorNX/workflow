/** Вход для приёмочных сценариев. На пустой тестовой базе сам создаёт администратора. */

const LOGIN = process.env.CRM_LOGIN || "acceptance"
const PASSWORD = process.env.CRM_USER_PASSWORD || "acceptance-pass-1"

/** Возвращает cookie сессии. */
export async function signIn(base) {
  const url = `${base}/api/crm/session`
  const post = (body) =>
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })

  const { setup } = await (await fetch(url)).json()
  const response = await post(
    setup
      ? {
          action: "setup",
          shared_password: process.env.CRM_PASSWORD || "crm-test",
          name: "Приёмочный Администратор",
          login: LOGIN,
          password: PASSWORD,
        }
      : { login: LOGIN, password: PASSWORD }
  )

  const cookie = response.headers.get("set-cookie")?.split(";")[0]
  if (!response.ok || !cookie) {
    const { error } = await response.json().catch(() => ({}))
    throw new Error(`Нет сессии: ${response.status} ${error ?? ""}. Логин задаётся в CRM_LOGIN и CRM_USER_PASSWORD`)
  }
  return cookie
}
