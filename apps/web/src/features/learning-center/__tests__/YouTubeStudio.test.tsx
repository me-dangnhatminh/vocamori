import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import YouTubeStudio from "../../../app/learning/youtube/[id]/page";
import { saveTranscript, transcriptStorageKey } from "../transcript-storage";

const fixture = vi.hoisted(() => ({
  id: "dQw4w9WgXcQ",
  owner: "studio-test-owner",
  getAccessToken: vi.fn(async () => "studio-test-token"),
  updatePreferences: vi.fn(),
  preferences: { sourceLanguage: "en", targetLanguage: "en", subtitleMode: "original", activeDeck: "My words" },
  router: { push: vi.fn(), replace: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => fixture.router,
  useParams: () => ({ id: fixture.id }),
}));
vi.mock("../LearningCenterContext", () => ({
  useLearningCenter: () => ({
    user: { id: fixture.owner }, ready: true, uiLanguage: "en",
    preferences: fixture.preferences, getAccessToken: fixture.getAccessToken, updatePreferences: fixture.updatePreferences,
  }),
}));
vi.mock("../LearningCenterMenu", () => ({ LearningCenterMenu: () => null }));
vi.mock("../YouTubePlayer", () => ({ YouTubePlayer: () => null }));
vi.mock("../UndoDeletionProvider", () => ({ useUndoDeletion: () => ({ isPending: () => false }) }));

function payload(data: object, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

function mockRequests({
  deleteTranscript = () => Promise.resolve(payload({ ok: true })),
  loadWords = () => payload({ words: [] }),
  loadSentences = () => payload({ sentences: [] }),
}: {
  deleteTranscript?: () => Promise<Response>;
  loadWords?: () => Response;
  loadSentences?: () => Response;
} = {}) {
  const fetch = vi.fn(async (input: string, options?: RequestInit) => {
    if (input.startsWith("/api/transcripts")) {
      if (options?.method === "DELETE") return deleteTranscript();
      return payload({ transcripts: [] });
    }
    if (input.startsWith("/api/words")) return loadWords();
    if (input.startsWith("/api/sentences")) return loadSentences();
    if (input.startsWith("/api/decks")) return payload({ decks: [] });
    throw new Error(`Unexpected HTTP request ${input}`);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function storeTrack(cloudSaved?: true) {
  saveTranscript(window.localStorage, fixture.owner, {
    videoId: fixture.id, language: "en", sourceKind: "paste", cloudSaved,
    cues: [{ id: "0", index: 0, startMs: 0, endMs: 4000, timestampLabel: "00:00", sourceText: "A line to practice.", translations: {} }],
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  if (!HTMLElement.prototype.scrollTo) Object.defineProperty(HTMLElement.prototype, "scrollTo", {
    configurable: true, value() {},
  });
  // jsdom does not implement native dialog open/close.
  const definition = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
  if (!definition) Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true, value(this: HTMLDialogElement) { this.open = true; },
  });
  if (!Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close")) Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true, value(this: HTMLDialogElement) { this.open = false; },
  });
});

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("YouTube Studio", () => {
  it("opens the caption editor from the empty player and supports keyboard tab navigation", async () => {
    mockRequests();
    const user = userEvent.setup();
    render(<YouTubeStudio />);
    const subtitles = screen.getByRole("tab", { name: "Subtitles" });
    subtitles.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Words" })).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Words");
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Add a transcript" })).toHaveLength(1));
    await user.click(screen.getByRole("button", { name: "Add a transcript" }));
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Sources");
    expect(screen.getByRole("textbox", { name: "Transcript text" })).toHaveFocus();
  });

  it("preserves a failed removal and reloads after the acknowledged retry", async () => {
    storeTrack();
    const remove = vi.fn().mockResolvedValueOnce(payload({ error: "Unavailable" }, 503));
    let acknowledge!: (response: Response) => void;
    remove.mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve; }));
    const fetch = mockRequests({ deleteTranscript: remove });
    const user = userEvent.setup();
    render(<YouTubeStudio />);
    const openDialog = await screen.findByRole("button", { name: "Remove saved captions" });
    await user.click(openDialog);
    const dialog = screen.getByRole("dialog", { name: "Remove saved captions for this video?" });
    expect(dialog).toHaveTextContent("All saved caption tracks for this video");
    const confirm = within(dialog).getByRole("button", { name: "Remove captions" });
    await user.click(confirm);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not confirm removal");
    const storageKey = transcriptStorageKey(fixture.owner);
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toHaveLength(1);
    const transcriptChecks = () => fetch.mock.calls.filter(([url, options]) => url.startsWith("/api/transcripts") && !options?.method).length;
    const initialChecks = transcriptChecks();
    await user.click(confirm);
    expect(confirm).toBeDisabled();
    expect(transcriptChecks()).toBe(initialChecks);
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toHaveLength(1);
    await act(async () => acknowledge(payload({ ok: true })));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toHaveLength(0);
    await waitFor(() => expect(transcriptChecks()).toBeGreaterThan(initialChecks));
    expect(screen.getByText("Saved captions removed from your account and this browser.")).toBeInTheDocument();
  });

  it("clears the cached copy after discovering a deletion on another device", async () => {
    storeTrack(true);
    mockRequests();
    const storageKey = transcriptStorageKey(fixture.owner);
    render(<YouTubeStudio />);
    await waitFor(() => expect(JSON.parse(localStorage.getItem(storageKey)!)).toHaveLength(0));
    expect(screen.queryByRole("button", { name: "Remove saved captions" })).not.toBeInTheDocument();
  });

  it("retries sentences independently when saved word loading succeeds", async () => {
    const words = vi.fn(() => payload({ words: [] }));
    const sentences = vi.fn().mockReturnValueOnce(payload({}, 503)).mockImplementation(() => payload({ sentences: [] }));
    mockRequests({ loadWords: words, loadSentences: sentences });
    const user = userEvent.setup();
    render(<YouTubeStudio />);
    await user.click(screen.getByRole("tab", { name: "Sentences" }));
    const panel = screen.getByRole("tabpanel");
    expect(await within(panel).findByRole("alert")).toHaveTextContent("Saved items could not load.");
    await user.click(within(panel).getByRole("button", { name: "Try again" }));
    expect(await within(panel).findByText(/No sentences saved from this video/)).toBeInTheDocument();
    expect(words).toHaveBeenCalledOnce();
    expect(sentences).toHaveBeenCalledTimes(2);
  });
});
