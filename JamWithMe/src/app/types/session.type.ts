export type LibraryItemType = 'album' | 'playlist' | 'artist';

/** An album, playlist or artist saved in the user's Spotify library. */
export interface LibraryItem {
  id: string;
  type: LibraryItemType;
  name: string;
  imageUrl: string | null;
}

export interface Track {
  id: string;
  title: string;
  album: string;
  artists: string[];
  imageUrl: string | null;
  /** Username of the session member who added it, null when unknown. */
  chosenBy: string | null;
}
