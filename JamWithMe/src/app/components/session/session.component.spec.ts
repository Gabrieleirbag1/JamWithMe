import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../environments/environment';
import { User } from '../../types/user.type';
import { SessionComponent } from './session.component';

const AUTH_URL = `${environment.apiUrl}auth/`;
const USER: User = { id: 1, username: 'jo', email: 'jo@example.com', date_created: null };

describe('SessionComponent', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SessionComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  /** The page for a logged-in user, with or without a Spotify Client ID. */
  async function openFixture(user: User): Promise<ComponentFixture<SessionComponent>> {
    localStorage.setItem('user', JSON.stringify(user));
    const fixture = TestBed.createComponent(SessionComponent);
    http.expectOne(`${AUTH_URL}account/`).flush({ success: true, message: 'ok', content: user });
    await fixture.whenStable();
    return fixture;
  }

  async function open(user: User): Promise<HTMLElement> {
    return (await openFixture(user)).nativeElement;
  }

  it('shows the search, the library, the current track and the queue', async () => {
    const element = await open(USER);

    expect(element.querySelector<HTMLInputElement>('#session-search')?.placeholder).toBe(
      'Acces to spotify catalog',
    );
    expect(element.querySelectorAll('.library-item').length).toBe(6);
    expect(element.querySelector('#now-playing-title')?.textContent).toContain('Now playing');
    expect(element.querySelector('h3')?.textContent).toContain('Next from: Album');
    expect(element.querySelectorAll('.queue-list .track-row').length).toBe(2);
  });

  it('shows who chose each track', async () => {
    const element = await open(USER);

    const chosenBy = element.querySelector('.track-row .chosen-by');
    expect(chosenBy?.textContent).toContain('Chosen by');
    expect(chosenBy?.textContent).toContain('Name');
  });

  it('asks for a Client ID when there is none', async () => {
    const element = await open(USER);

    expect(element.querySelector('.player')?.textContent).toContain('Needs client id registration');
    expect(element.querySelector('#client-id')).not.toBeNull();
    expect(element.querySelector('.player-controls')).toBeNull();
  });

  it('sends the Client ID to the account', async () => {
    const element = await open(USER);
    const input = element.querySelector<HTMLInputElement>('#client-id');
    if (!input) throw new Error('No Client ID input');
    input.value = 'my-client-id';
    input.dispatchEvent(new Event('input'));
    element.querySelector('.client-id-form')?.dispatchEvent(new Event('submit'));

    const req = http.expectOne(`${AUTH_URL}account/`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      username: 'jo',
      email: 'jo@example.com',
      language: 'fr',
      spotify_app_id: 'my-client-id',
    });
    req.flush({
      success: true,
      message: 'ok',
      content: { ...USER, spotify_app_id: 'my-client-id' },
    });
  });

  it('shows the player once a Client ID is registered', async () => {
    const element = await open({ ...USER, spotify_app_id: 'my-client-id' });

    expect(element.querySelector('#client-id')).toBeNull();
    expect(element.querySelector('.player-track')?.textContent).toContain('Song - Artists');
    expect(element.querySelector('.player-progress')?.textContent).toContain('1:11');
    expect(element.querySelector('.player-progress')?.textContent).toContain('3:26');
  });

  it('switches between play and pause', async () => {
    const fixture = await openFixture({ ...USER, spotify_app_id: 'my-client-id' });
    const element: HTMLElement = fixture.nativeElement;

    element.querySelector<HTMLButtonElement>('[aria-label="Play"]')?.click();
    await fixture.whenStable();

    expect(element.querySelector('[aria-label="Pause"]')).not.toBeNull();
  });
});
