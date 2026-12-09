import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../environments/environment';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { User } from '../types/user.type';
import { AuthService } from './auth.service';

const AUTH_URL = `${environment.apiUrl}auth/`;
const USER: User = { id: 1, username: 'jo', email: 'jo@example.com', date_created: null };

describe('AuthService', () => {
  let service: AuthService;
  let http: HttpTestingController;

  function setup(): void {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
      ],
    });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  }

  function answerStartupCheck(status: number): void {
    const body =
      status === 200
        ? { success: true, message: 'User found', content: USER }
        : { success: false, message: 'Unauthorized' };
    http.expectOne(`${AUTH_URL}account/`).flush(body, { status, statusText: 'x' });
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => http.verify());

  it('logs in and keeps the user', async () => {
    setup();
    answerStartupCheck(401);

    const result = service.login('jo', 'password1', true);
    const req = http.expectOne(`${AUTH_URL}login/`);
    expect(req.request.body).toEqual({
      username_or_email: 'jo',
      password: 'password1',
      remember: true,
    });
    expect(req.request.withCredentials).toBe(true);
    req.flush({ success: true, message: 'Login successful.', content: USER });

    expect((await result).success).toBe(true);
    expect(service.isAuthenticated()).toBe(true);
    expect(JSON.parse(localStorage.getItem('user') ?? 'null')).toEqual(USER);
  });

  it("returns the server's message when the login is refused", async () => {
    setup();
    answerStartupCheck(401);

    const result = service.login('jo', 'wrong', false);
    http
      .expectOne(`${AUTH_URL}login/`)
      .flush(
        { success: false, message: 'Invalid username / email or password.' },
        { status: 401, statusText: 'Unauthorized' },
      );

    expect(await result).toEqual({
      success: false,
      message: 'Invalid username / email or password.',
    });
    expect(service.isAuthenticated()).toBe(false);
  });

  it('forgets a saved user when the server says the session is over', () => {
    localStorage.setItem('user', JSON.stringify(USER));
    setup();
    expect(service.isAuthenticated()).toBe(true);

    answerStartupCheck(401);

    expect(service.isAuthenticated()).toBe(false);
    expect(localStorage.getItem('user')).toBeNull();
  });

  it('does not log in after registering when not asked to', async () => {
    setup();
    answerStartupCheck(401);

    const result = service.register('jo', 'jo@example.com', 'password1', 'password1', false);
    const req = http.expectOne(`${AUTH_URL}register/`);
    expect(req.request.body).toEqual({
      username: 'jo',
      email: 'jo@example.com',
      password: 'password1',
      confirm_password: 'password1',
      login: false,
    });
    req.flush({ success: true, message: 'User created successfully', content: USER });

    expect((await result).success).toBe(true);
    expect(service.isAuthenticated()).toBe(false);
  });

  it('logs out locally even if the server cannot be reached', async () => {
    localStorage.setItem('user', JSON.stringify(USER));
    setup();
    answerStartupCheck(200);

    const done = service.logout();
    http.expectOne(`${AUTH_URL}logout/`).error(new ProgressEvent('error'));
    await done;

    expect(service.isAuthenticated()).toBe(false);
  });
});
