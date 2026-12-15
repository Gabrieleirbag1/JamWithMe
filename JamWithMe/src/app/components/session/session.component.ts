import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { form, FormField } from '@angular/forms/signals';
import { AuthService } from '../../services/auth.service';
import { LibraryItem, Track } from '../../types/session.type';

// Placeholders until the API sends the session (front only for now).
const PLACEHOLDER_LIBRARY: LibraryItem[] = [
  { id: 'l1', type: 'album', name: 'Album', imageUrl: null },
  { id: 'l2', type: 'playlist', name: 'Playlist', imageUrl: null },
  { id: 'l3', type: 'artist', name: 'Artist', imageUrl: null },
  { id: 'l4', type: 'album', name: 'Album', imageUrl: null },
  { id: 'l5', type: 'playlist', name: 'Playlist', imageUrl: null },
  { id: 'l6', type: 'artist', name: 'Artist', imageUrl: null },
];
const PLACEHOLDER_NOW_PLAYING: Track = {
  id: 't1',
  title: 'Song',
  album: 'Album',
  artists: ['Artists'],
  imageUrl: null,
  chosenBy: 'Name',
};
const PLACEHOLDER_QUEUE: Track[] = [
  {
    id: 't2',
    title: 'Song',
    album: 'Album',
    artists: ['Artists'],
    imageUrl: null,
    chosenBy: 'Name',
  },
  {
    id: 't3',
    title: 'Song',
    album: 'Album',
    artists: ['Artists'],
    imageUrl: null,
    chosenBy: 'Name',
  },
];

@Component({
  imports: [FormField],
  selector: 'app-session',
  styleUrl: './session.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './session.component.html',
})
export class SessionComponent {
  private readonly authService = inject(AuthService);

  protected readonly library = signal<LibraryItem[]>(PLACEHOLDER_LIBRARY);
  protected readonly nowPlaying = signal<Track | null>(PLACEHOLDER_NOW_PLAYING);
  /** Where the next tracks come from (album or playlist name). */
  protected readonly nextFrom = signal('Album');
  protected readonly queue = signal<Track[]>(PLACEHOLDER_QUEUE);
  protected readonly isPlaying = signal(false);
  /** Seconds, for the progress bar. */
  protected readonly position = signal(71);
  protected readonly duration = signal(206);

  /** The player needs the user's own Spotify app (Client ID), set here or in the profile. */
  protected readonly hasClientId = computed(() => !!this.authService.user()?.spotify_app_id);
  protected readonly clientIdMessage = signal<string | null>(null);

  private readonly searchModel = signal({ query: '' });
  protected readonly searchForm = form(this.searchModel);

  private readonly clientIdModel = signal({ clientId: '' });
  protected readonly clientIdForm = form(this.clientIdModel);

  protected artistsOf(track: Track): string {
    return track.artists.join(', ');
  }

  protected formatTime(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
  }

  protected search(event: Event): void {
    event.preventDefault();
    // Searching the Spotify catalog comes with the API.
  }

  protected togglePlay(): void {
    this.isPlaying.update((playing) => !playing);
  }

  protected async registerClientId(event: Event): Promise<void> {
    event.preventDefault();
    const user = this.authService.user();
    const clientId = this.clientIdModel().clientId.trim();
    if (!user || !clientId) {
      return;
    }
    this.clientIdMessage.set(null);
    const response = await this.authService.updateUser({
      username: user.username,
      email: user.email,
      password: '',
      confirmPassword: '',
      language: user.language ?? 'fr',
      spotifyAppId: clientId,
    });
    if (!response.success) {
      this.clientIdMessage.set(response.message);
    }
  }
}
