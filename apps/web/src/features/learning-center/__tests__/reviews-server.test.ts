import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userClient: vi.fn(),
}));

vi.mock("../../../lib/supabase/server", () => ({
  userClient: mocks.userClient,
}));

import {
  handleListReviewsRequest,
  handleReviewRequest,
} from "../reviews-server";

const WORD_ID = "11111111-1111-4111-8111-111111111111";
const MUTATION_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";

function request(
  url: string,
  method = "GET",
  body?: unknown,
): Request {
  return new Request(url, {
    method,
    headers: {
      authorization: "Bearer test-token",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function responseData(response: Response) {
  return response.json();
}

function createReviewQuery(result: {
  data: unknown[];
  error: unknown;
}) {
  const query: Record<string, any> = {};
  query.select = vi.fn(() => query);
  query.eq = vi.fn(() => query);
  query.order = vi.fn(() => query);
  query.limit = vi.fn(() => query);
  query.then = (resolve: (value: typeof result) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return query;
}

describe("reviews-server API handlers", () => {
  let database: {
    from: ReturnType<typeof vi.fn>;
    rpc: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    database = {
      from: vi.fn(),
      rpc: vi.fn(),
    };
    mocks.userClient.mockResolvedValue({ userId: USER_ID, database });
  });

  describe("handleListReviewsRequest", () => {
    it("requires an authenticated user", async () => {
      mocks.userClient.mockResolvedValueOnce(null);

      const response = await handleListReviewsRequest(
        request("https://lingora.test/api/reviews"),
      );

      expect(response.status).toBe(401);
      expect(await responseData(response)).toEqual({ error: "Sign in required" });
      expect(database.from).not.toHaveBeenCalled();
    });

    it.each(["0", "-1", "101", "1.5", "abc"])(
      "rejects invalid limit %s",
      async (limit) => {
        const response = await handleListReviewsRequest(
          request(`https://lingora.test/api/reviews?limit=${encodeURIComponent(limit)}`),
        );

        expect(response.status).toBe(400);
        expect(await responseData(response)).toEqual({ error: "Invalid review query" });
        expect(database.from).not.toHaveBeenCalled();
      },
    );

    it("rejects an empty or oversized Deck filter", async () => {
      for (const deck of ["  ", "x".repeat(61)]) {
        const response = await handleListReviewsRequest(
          request(`https://lingora.test/api/reviews?deck=${encodeURIComponent(deck)}`),
        );
        expect(response.status).toBe(400);
        expect(await responseData(response)).toEqual({ error: "Invalid review query" });
      }
      expect(database.from).not.toHaveBeenCalled();
    });

    it("returns mapped review history with default limit and no-store caching", async () => {
      const query = createReviewQuery({
        data: [{
          id: "review-1",
          vocab_id: WORD_ID,
          grade: "good",
          reviewed_at: "2026-11-20T10:00:00.000Z",
          vocabs: { word: "hello", deck: "Travel" },
        }],
        error: null,
      });
      database.from.mockReturnValue(query);

      const response = await handleListReviewsRequest(
        request("https://lingora.test/api/reviews"),
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(database.from).toHaveBeenCalledWith("reviews");
      expect(query.select).toHaveBeenCalledWith(
        "id,vocab_id,grade,reviewed_at,vocabs!inner(word,deck)",
      );
      expect(query.eq).toHaveBeenCalledWith("user_id", USER_ID);
      expect(query.limit).toHaveBeenCalledWith(30);
      expect(await responseData(response)).toEqual({
        reviews: [{
          id: "review-1",
          wordId: WORD_ID,
          word: "hello",
          deck: "Travel",
          grade: "good",
          reviewedAt: "2026-11-20T10:00:00.000Z",
        }],
      });
    });

    it("normalizes a Deck filter and honors a valid limit", async () => {
      const query = createReviewQuery({ data: [], error: null });
      database.from.mockReturnValue(query);

      const response = await handleListReviewsRequest(
        request("https://lingora.test/api/reviews?limit=5&deck=%20Cafe%CC%81%20"),
      );

      expect(response.status).toBe(200);
      expect(query.limit).toHaveBeenCalledWith(5);
      expect(query.eq).toHaveBeenCalledWith("vocabs.deck", "Café");
      expect(await responseData(response)).toEqual({ reviews: [] });
    });

    it("returns 503 when the review history query fails", async () => {
      database.from.mockReturnValue(
        createReviewQuery({ data: [], error: new Error("database unavailable") }),
      );

      const response = await handleListReviewsRequest(
        request("https://lingora.test/api/reviews"),
      );

      expect(response.status).toBe(503);
      expect(await responseData(response)).toEqual({ error: "Review unavailable" });
    });
  });

  describe("handleReviewRequest", () => {
    it("requires an authenticated user", async () => {
      mocks.userClient.mockResolvedValueOnce(null);

      const response = await handleReviewRequest(
        request("https://lingora.test/api/reviews", "POST", {
          wordId: WORD_ID,
          grade: "good",
          clientMutationId: MUTATION_ID,
        }),
      );

      expect(response.status).toBe(401);
      expect(database.rpc).not.toHaveBeenCalled();
    });

    it.each([
      null,
      [],
      {},
      { wordId: "not-a-uuid", grade: "good", clientMutationId: MUTATION_ID },
      { wordId: WORD_ID, grade: "unknown", clientMutationId: MUTATION_ID },
      { wordId: WORD_ID, grade: "good", clientMutationId: "bad-mutation-id" },
    ])("rejects malformed review payloads", async (body) => {
      const response = await handleReviewRequest(
        request("https://lingora.test/api/reviews", "POST", body),
      );

      expect(response.status).toBe(400);
      expect(await responseData(response)).toEqual({ error: "Invalid review" });
      expect(database.rpc).not.toHaveBeenCalled();
    });

    it("returns 400 for malformed JSON", async () => {
      const response = await handleReviewRequest(
        new Request("https://lingora.test/api/reviews", {
          method: "POST",
          headers: { authorization: "Bearer test-token", "content-type": "application/json" },
          body: "{",
        }),
      );

      expect(response.status).toBe(400);
      expect(await responseData(response)).toEqual({ error: "Invalid JSON" });
      expect(database.rpc).not.toHaveBeenCalled();
    });

    it.each(["again", "hard", "good", "easy"])(
      "submits the %s grade through the review_vocab RPC",
      async (grade) => {
        const review = {
          wordId: WORD_ID,
          grade,
          stage: grade === "again" ? "learning" : "review",
          intervalDays: grade === "again" ? 0 : 1,
          replayed: false,
        };
        database.rpc.mockResolvedValue({ data: review, error: null });

        const response = await handleReviewRequest(
          request("https://lingora.test/api/reviews", "POST", {
            wordId: WORD_ID,
            grade,
            clientMutationId: MUTATION_ID,
          }),
        );

        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(database.rpc).toHaveBeenCalledWith("review_vocab", {
          p_vocab_id: WORD_ID,
          p_grade: grade,
          p_mutation_id: MUTATION_ID,
        });
        expect(await responseData(response)).toEqual({ review });
      },
    );

    it.each([
      [{ code: "P0002" }, 404, "Word not found"],
      [{ code: "23505" }, 409, "Mutation ID already used"],
      [{ code: "08006" }, 503, "Review unavailable"],
    ])("maps RPC error %o to HTTP %i", async (error, status, message) => {
      database.rpc.mockResolvedValue({ data: null, error });

      const response = await handleReviewRequest(
        request("https://lingora.test/api/reviews", "POST", {
          wordId: WORD_ID,
          grade: "good",
          clientMutationId: MUTATION_ID,
        }),
      );

      expect(response.status).toBe(status);
      expect(await responseData(response)).toEqual({ error: message });
    });
  });
});
