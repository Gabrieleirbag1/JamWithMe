import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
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
