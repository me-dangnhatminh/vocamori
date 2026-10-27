import { userClient } from "../../lib/supabase/server";

export async function handleLearningOverviewRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: "Sign in required" }, { status: 401 });
    const { data, error } = await account.database.rpc("learning_overview");
    if (error) throw error;
    return Response.json({ overview: data }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Learning Center unavailable" }, { status: 503 });
  }
}
