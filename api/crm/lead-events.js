/**
 * История и комментарии лида.
 *
 *   GET  ?lead_id=                          - вся лента, от заявки к последним записям
 *   POST { lead_id, body, idempotency_key } - добавить комментарий от своего имени
 */

import { estateBody, mutateEstate, prepareEstate, sendEstate } from "../_lib/estateHttp.js"
import { addComment, listLeadEvents } from "../_lib/leadEvents.js"

export default async function handler(req, res) {
  const user = await prepareEstate(req, res, ["GET", "POST"])
  if (!user) return

  if (req.method === "GET") {
    return sendEstate(res, async () => ({ events: await listLeadEvents(req.query?.lead_id) }))
  }

  const body = estateBody(req, res)
  if (!body) return
  return sendEstate(res, () => mutateEstate(body, async () => ({ event: await addComment(user, body) })))
}
