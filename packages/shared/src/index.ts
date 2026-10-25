/** Public shape returned by the session API and stored by the extension. */
export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt?: number;
  email?: string;
  userId: string;
}

/** Public vocabulary shape exchanged between the API and extension. */
export interface SavedWord {
  id?: string;
  word: string;
  context: string;
  url: string;
  savedAt: number;
  book: string;
  ownerId?: string | null;
}
