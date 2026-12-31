import { request, type CrmUser } from "../api"

export interface StaffUser extends CrmUser {
  disabled: boolean
}

export type StaffDraft = Pick<CrmUser, "name" | "login" | "role">

/** Пароль сервер отдаёт один раз, повторно его не узнать. */
export interface IssuedPassword {
  user: CrmUser
  password: string
}

const URL_USERS = "/api/crm/users"

const send = <T>(method: "POST" | "PATCH", body: object) =>
  request<T>(URL_USERS, { method, body: JSON.stringify(body) })

export const fetchStaff = () => request<{ users: StaffUser[] }>(URL_USERS).then((data) => data.users)

export const createStaff = (draft: StaffDraft) => send<IssuedPassword>("POST", draft)

export const updateStaff = (id: number, draft: StaffDraft) =>
  send<{ user: StaffUser }>("PATCH", { id, ...draft }).then((data) => data.user)

export const issuePassword = (id: number) => send<IssuedPassword>("POST", { action: "reset_password", id })

export const setStaffDisabled = (id: number, disabled: boolean) =>
  send<{ user: StaffUser }>("POST", { action: disabled ? "disable" : "enable", id }).then((data) => data.user)
