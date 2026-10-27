import { userClient } from "../../lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GRADES = new Set(["again", "hard", "good", "easy"]);

export async function handleReviewRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: "Sign in required" }, { status: 401 });
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "Invalid review" }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    if (typeof input.wordId !== "string" || !UUID.test(input.wordId) ||
        typeof input.clientMutationId !== "string" || !UUID.test(input.clientMutationId) ||
        typeof input.grade !== "string" || !GRADES.has(input.grade)) {
      return Response.json({ error: "Invalid review" }, { status: 400 });
    }
    const { data, error } = await account.database.rpc("review_vocab", {
      p_vocab_id: input.wordId, p_grade: input.grade, p_mutation_id: input.clientMutationId,
    });
    if (error?.code === "P0002") return Response.json({ error: "Word not found" }, { status: 404 });
    if (error?.code === "23505") return Response.json({ error: "Mutation ID already used" }, { status: 409 });
    if (error) return Response.json({ error: "Review unavailable" }, { status: 503 });
    return Response.json({ review: data }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    return Response.json({ error: "Review unavailable" }, { status: 503 });
  }
}
