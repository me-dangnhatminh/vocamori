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
