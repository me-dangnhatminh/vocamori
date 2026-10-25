import { userClient } from "../../lib/supabase/server";

export async function handleListBooksRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: "Sign in required" }, { status: 401 });
    const { data: books, error: bookError } = await account.database.from("books")
      .select("name").eq("user_id", account.userId).order("created_at", { ascending: true });
    if (bookError) throw bookError;
    const counts = new Map(books.map(book => [book.name, 0]));
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await account.database.from("vocabs").select("book")
        .eq("user_id", account.userId).order("id").range(offset, offset + 999);
      if (error) throw error;
      for (const row of data) counts.set(row.book, (counts.get(row.book) || 0) + 1);
      if (data.length < 1000) break;
    }
    return Response.json({ books: [...counts].map(([name, wordCount]) => ({ name, wordCount })) },
      { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Books unavailable" }, { status: 503 });
  }
}

export async function handleCreateBookRequest(request: Request): Promise<Response> {
  try {
    const account = await userClient(request);
    if (!account) return Response.json({ error: "Sign in required" }, { status: 401 });
    const body: unknown = await request.json();
    const name = body && typeof body === "object" && "name" in body && typeof body.name === "string"
      ? body.name.trim().normalize("NFC") : "";
    if (!name || name.length > 60) return Response.json({ error: "Invalid book name" }, { status: 400 });
    const { data, error } = await account.database.rpc("create_book", { p_name: name });
    if (error?.code === "23505") return Response.json({ error: "Book already exists" }, { status: 409 });
    if (error?.code === "54000") return Response.json({ error: "Too many books" }, { status: 400 });
    if (error) throw error;
    return Response.json({ book: data }, { status: 201 });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid JSON" }, { status: 400 });
    return Response.json({ error: "Books unavailable" }, { status: 503 });
  }
}
