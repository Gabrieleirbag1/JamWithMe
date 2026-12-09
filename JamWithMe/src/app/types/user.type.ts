export interface User {
  id: number;
  username: string;
  /** null for accounts made with Spotify: Spotify does not share the email. */
  email: string | null;
  date_created: string | null;
}
