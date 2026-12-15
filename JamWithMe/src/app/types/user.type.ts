import { Language } from './language.type';

export interface User {
  id: number;
  username: string;
  /** null for accounts made with Spotify: Spotify does not share the email. */
  email: string | null;
  date_created: string | null;
  /** Not sent by the API yet (profile page). */
  language?: Language;
  /** Client ID of the user's own Spotify app. Not sent by the API yet (profile page). */
  spotify_app_id?: string | null;
}
