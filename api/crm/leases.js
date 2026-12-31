/**
 * Аренда офисов.
 *
 *   POST { unit_id, tenant_id }      - назначить арендатора
 *   POST { action: "release", id }   - освободить офис, id - номер аренды
 */

import { getBuilding } from "../_lib/estate.js"
import { assignTenant, releaseUnit } from "../_lib/leases.js"
import { estateBody, mutateEstate, prepareEstate, sendEstate } from "../_lib/estateHttp.js"

export default async function handler(req, res) {
  if (!(await prepareEstate(req, res, ["POST"]))) return

  const body = estateBody(req, res)
  if (!body) return

  const change = body.action === "release" ? releaseUnit : assignTenant

  return sendEstate(res, async () => {
    const { building_id } = await mutateEstate(body, async () => ({ building_id: await change(body) }))
    return { building: await getBuilding(building_id) }
  })
}
