import { DOCUMENT_TOO_LARGE, DOCUMENT_TYPE } from "@shared/document.js"
import { CrmError, request } from "../api"
import type { Contract, ContractDraft } from "./types"

const URL_CONTRACTS = "/api/crm/contracts"

const mutate = <T>(method: "POST" | "PATCH", body: object) =>
  request<T>(URL_CONTRACTS, {
    method,
    body: JSON.stringify({ ...body, idempotency_key: crypto.randomUUID() }),
  })

const save = (method: "POST" | "PATCH", body: object) =>
  mutate<{ contract: Contract }>(method, body).then((data) => data.contract)

export const fetchContract = (id: number) =>
  request<{ contract: Contract }>(`${URL_CONTRACTS}?id=${id}`).then((data) => data.contract)

export const createContract = (tenantId: number, draft: ContractDraft) =>
  save("POST", { tenant_id: tenantId, ...draft })

export const updateContract = (id: number, revision: number, draft: ContractDraft) =>
  save("PATCH", { id, revision, ...draft })

export const deleteContract = (id: number) => mutate<{ ok: true }>("POST", { action: "delete", id })

export const addLink = (contractId: number, url: string, name: string) =>
  save("POST", { action: "add_link", contract_id: contractId, url, name })

export const deleteDocument = (id: number) => save("POST", { action: "delete_document", id })

export async function uploadPdf(contractId: number, file: File) {
  try {
    const { contract } = await request<{ contract: Contract }>(`/api/crm/files?contract_id=${contractId}`, {
      method: "POST",
      /* Заголовок принимает только латиницу, поэтому имя кодируем */
      headers: { "Content-Type": DOCUMENT_TYPE, "X-File-Name": encodeURIComponent(file.name) },
      body: file,
    })
    return contract
  } catch (cause) {
    /* Слишком большой файл может отклонить nginx, а он отвечает не нашим текстом */
    if (cause instanceof CrmError && cause.status === 413) throw new CrmError(DOCUMENT_TOO_LARGE, 413)
    throw cause
  }
}
