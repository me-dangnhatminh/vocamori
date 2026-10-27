import { userClient } from "../../lib/supabase/server";

export async function handleListDecksRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: "Sign in required" }, { status: 401 });
    const { data: decks, error: deckError } = await account.database.from("decks")
      .select("name").eq("user_id", account.userId).order("created_at", { ascending: true });
    if (deckError) throw deckError;
    const counts = new Map(decks.map(deck => [deck.name, 0]));
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await account.database.from("vocabs").select("deck")
        .eq("user_id", account.userId).order("id").range(offset, offset + 999);
      if (error) throw error;
      for (const row of data) counts.set(row.deck, (counts.get(row.deck) || 0) + 1);
      if (data.length < 1000) break;
    }
    return Response.json({ decks: [...counts].map(([name, wordCount]) => ({ name, wordCount })) },
      { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Decks unavailable" }, { status: 503 });
  }
}

export async function handleCreateDeckRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: "Sign in required" }, { status: 401 });
    const body: unknown = await request.json();
    const name = body && typeof body === "object" && "name" in body && typeof body.name === "string"
      ? body.name.trim().normalize("NFC") : "";
    if (!name || name.length > 60) return Response.json({ error: "Invalid deck name" }, { status: 400 });
    const { data, error } = await account.database.rpc("create_deck", { p_name: name });
    if (error?.code === "23505") return Response.json({ error: "Deck already exists" }, { status: 409 });
    if (error?.code === "54000") return Response.json({ error: "Too many decks" }, { status: 400 });
    if (error) throw error;
    return Response.json({ deck: data }, { status: 201 });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    return Response.json({ error: "Decks unavailable" }, { status: 503 });
  }
}

function deckName(value: unknown): string {
  return typeof value === "string" ? value.trim().normalize("NFC") : "";
}

export async function handleRenameDeckRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: "Sign in required" }, { status: 401 });
    const body = await request.json() as Record<string, unknown>;
    const oldName = deckName(body?.oldName);
    const newName = deckName(body?.newName);
    if (!oldName || !newName || oldName.length > 60 || newName.length > 60 || oldName.toLowerCase() === "my words")
      return Response.json({ error: "Invalid deck name" }, { status: 400 });
    const { data, error } = await account.database.rpc("rename_deck", { p_old_name: oldName, p_new_name: newName });
    if (error?.code === "P0002") return Response.json({ error: "Deck not found" }, { status: 404 });
    if (error?.code === "23505") return Response.json({ error: "Deck already exists" }, { status: 409 });
    if (error) throw error;
    return Response.json({ deck: data });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    return Response.json({ error: "Decks unavailable" }, { status: 503 });
  }
}

export async function handleDeleteDeckRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: "Sign in required" }, { status: 401 });
    const body = await request.json() as Record<string, unknown>;
    const name = deckName(body?.name);
    if (!name || name.length > 60 || name.toLowerCase() === "my words")
      return Response.json({ error: "Invalid deck name" }, { status: 400 });
    const { data, error } = await account.database.rpc("delete_deck", { p_name: name });
    if (error?.code === "P0002") return Response.json({ error: "Deck not found" }, { status: 404 });
    if (error) throw error;
    return Response.json({ result: data });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    return Response.json({ error: "Decks unavailable" }, { status: 503 });
  }
}
