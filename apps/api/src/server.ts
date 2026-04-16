import "./env.js"
import Fastify from "fastify"
import cors from "@fastify/cors"
import { bugCapturePayloadSchema } from "@repo/shared-types"
import { generateIssueDraft } from "./lib/issue-generation.js"

const app = Fastify({
  logger: true
})

await app.register(cors, {
  origin: true
})

app.get("/health", async () => {
  return { ok: true }
})

app.post("/generate-issue", async (request, reply) => {
  const parsed = bugCapturePayloadSchema.safeParse(request.body)

  if (!parsed.success) {
    return reply.status(400).send({
      error: "Invalid payload",
      details: parsed.error.flatten()
    })
  }

  const issueDraft = await generateIssueDraft(parsed.data)

  return reply.send(issueDraft)
})

const port = Number(process.env.PORT ?? 4000)

await app.listen({
  port,
  host: "0.0.0.0"
})

console.log(`API running on http://localhost:${port}`)
