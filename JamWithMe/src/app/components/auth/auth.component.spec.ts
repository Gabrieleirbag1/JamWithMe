import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthComponent } from './auth.component';

describe('AuthComponent', () => {
  let fixture: ComponentFixture<AuthComponent>;
  let http: HttpTestingController;
  let element: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [AuthComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuthComponent);
    element = fixture.nativeElement;
    http
      .expectOne(`${environment.apiUrl}auth/account/`)
      .flush({ success: false, message: 'Unauthorized' }, { status: 401, statusText: 'x' });
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  function type(selector: string, value: string): void {
    const input = element.querySelector<HTMLInputElement>(selector);
    if (!input) throw new Error(`No ${selector}`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  async function submitForm(): Promise<void> {
    element.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  }

  it('links to the Spotify login of the API', () => {
    const link = element.querySelector<HTMLAnchorElement>('a.btn-spotify');
    expect(link?.getAttribute('href')).toBe(`${environment.apiUrl}auth/spotify/login`);
    expect(link?.textContent).toContain('Continue with Spotify');
  });

  it('shows the login form first', () => {
    expect(element.querySelector('h1')?.textContent).toContain('Log in');
    expect(element.querySelector('#login-username')).not.toBeNull();
  });

  it('does not send an empty login form and says what is missing', async () => {
    await submitForm();

    http.expectNone(`${environment.apiUrl}auth/login/`);
    expect(element.querySelector('#login-username-error')?.textContent).toContain(
      'Enter your username or email.',
    );
    expect(element.querySelector('#login-username')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('refuses to register when the passwords differ', async () => {
    element.querySelectorAll<HTMLButtonElement>('.mode-switcher button')[1].click();
    await fixture.whenStable();

    type('#register-username', 'jo');
    type('#register-email', 'jo@example.com');
    type('#register-password', 'password1');
    type('#register-confirm-password', 'password2');
    await submitForm();

    http.expectNone(`${environment.apiUrl}auth/register/`);
    expect(element.querySelector('#register-confirm-password-error')?.textContent).toContain(
      'Passwords do not match.',
    );
  });

  it("shows the server's message when the login is refused", async () => {
    type('#login-username', 'jo');
    type('#login-password', 'wrong-password');
    element.querySelector('form')?.dispatchEvent(new Event('submit'));

    http
      .expectOne(`${environment.apiUrl}auth/login/`)
      .flush(
        { success: false, message: 'Invalid username / email or password.' },
        { status: 401, statusText: 'Unauthorized' },
      );
    await fixture.whenStable();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Invalid username / email or password.',
    );
  });
});

describe('AuthComponent back from Spotify', () => {
  let http: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [AuthComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => http.verify());

  /** The page as opened by the API's redirect, e.g. /auth?spotify_error=not_allowed. */
  async function open(
    queryParams: Record<string, string>,
    accountStatus: number,
  ): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(AuthComponent);
    for (const [name, value] of Object.entries(queryParams)) {
      fixture.componentRef.setInput(name, value);
    }
    const body =
      accountStatus === 200
        ? {
            success: true,
            message: 'User found',
            content: { id: 1, username: 'DJ Jo', email: null, date_created: null },
          }
        : { success: false, message: 'Unauthorized' };
    http
      .expectOne(`${environment.apiUrl}auth/account/`)
      .flush(body, { status: accountStatus, statusText: 'x' });
    await fixture.whenStable();
    return fixture.nativeElement;
  }

  it.each([
    ['access_denied', 'Spotify login was cancelled.'],
    ['not_allowed', 'the app owner has to add it in the Spotify dashboard'],
    ['not_configured', 'Spotify login is not set up on the server.'],
    ['failed', 'Spotify login failed. Please try again.'],
    ['something-new', 'Spotify login failed. Please try again.'],
  ])('explains the error %s', async (reason, message) => {
    const element = await open({ spotify_error: reason }, 401);

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(message);
  });

  it('goes to the home page once the Spotify session is loaded', async () => {
    const navigate = vi.spyOn(router, 'navigateByUrl');

    await open({ spotify: 'success' }, 200);

    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('says the login failed if the session did not open', async () => {
    const navigate = vi.spyOn(router, 'navigateByUrl');

    const element = await open({ spotify: 'success' }, 403);

    expect(navigate).not.toHaveBeenCalledWith('/');
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Spotify login failed. Please try again.',
    );
  });
});
