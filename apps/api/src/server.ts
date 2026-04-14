import Fastify from 'fastify';
import cors from '@fastify/cors';
import { BugCapturePayloadSchema } from '@repo/shared-types';


//Create the Fastify server
const app = Fastify({
    logger: true
});

//Register CORS
await app.register(cors, {
    origin: true
});

// Routes
app.get("/health", async () => {
    return { ok: true };
})

// why safeparse? -> the api receives outside data... whihch is untrusted, so do not trust the request body until it matches the contract.
app.post("/generate-issue", async (request, reply) => {
    const parsed = BugCapturePayloadSchema.safeParse(request.body);

    if (!parsed.success) {
        return reply.status(400).send( {
            error: "Invalud payload",
            details: parsed.error.flatten()
        } );
    }

    const payload = parsed.data;
    
    const issue = { 
        title: payload.userNote || `Bug on ${payload.page.title}`,
        summary: `Issue observed on ${payload.page.url}`,
        stepsToReproduce: [
            `Open ${payload.page.url}`,
            "Perform the action that triggered the bug"
        ],
        expectedBehavior: "The page should work correctly",
        actualBehavior: payload.consoleEvents[0]?.message || "A bug was observed by the user.",
        severity: "medium"
    };

    return reply.send(issue);
});

const port = Number(process.env.PORT ?? 4000)

await app.listen({
    port, 
    host: "0.0.0.0"
});

console.log(`API running on http://localhost:${port}`);