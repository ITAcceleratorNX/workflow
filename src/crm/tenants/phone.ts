import { formatPhone, telHref } from "../format"

/** Маска только для +7XXXXXXXXXX. Городской с добавочным и зарубежный номер показываем как ввели. */
export const phoneText = (phone: string) => (/^\+7\d{10}$/.test(phone) ? formatPhone(phone) : phone)

/** Добавочный («вн. 102») в набор не попадает, иначе звонок уйдёт на чужой номер. */
export const phoneHref = (phone: string) => telHref(/^[+\d\s()-]*/.exec(phone)?.[0] ?? "")
