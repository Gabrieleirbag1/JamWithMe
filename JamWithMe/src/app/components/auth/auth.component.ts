import { ChangeDetectionStrategy, Component, inject, input, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  email,
  FieldState,
  form,
  FormField,
  maxLength,
  minLength,
  required,
  submit,
  validate,
} from '@angular/forms/signals';
import { AuthService } from '../../services/auth.service';

type DisplayMode = 'login' | 'register';

// Same limits as the API (JamWithMe-Api/src/auth.py and models.py).
const USERNAME_MAX_LENGTH = 40;
const PASSWORD_MIN_LENGTH = 8;

/** The reasons the API gives in ?spotify_error= (JamWithMe-Api/src/spotify.py). */
const SPOTIFY_ERRORS: Readonly<Record<string, string>> = {
  access_denied: 'Spotify login was cancelled.',
  not_allowed:
    "This Spotify account can't use JamWithMe yet: the app owner has to add it in the Spotify dashboard.",
  not_configured: 'Spotify login is not set up on the server.',
};
const SPOTIFY_GENERIC_ERROR = 'Spotify login failed. Please try again.';

@Component({
  imports: [FormField],
  selector: 'app-auth',
  styleUrl: './auth.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './auth.component.html',
})
export class AuthComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  /** Query parameters set by the API when it sends the browser back from Spotify. */
  public readonly spotify = input<string>();
  public readonly spotifyError = input<string>(undefined, { alias: 'spotify_error' });
  protected readonly spotifyLoginUrl = this.authService.spotifyLoginUrl;
  protected readonly isAuthenticated = this.authService.isAuthenticated;
  protected readonly user = this.authService.user;
  protected readonly displayMode = signal<DisplayMode>('login');
  /** Answer of the server, shown above the form. */
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly infoMessage = signal<string | null>(null);

  private readonly loginModel = signal({ usernameOrEmail: '', password: '', remember: false });
  protected readonly loginForm = form(this.loginModel, (path) => {
    required(path.usernameOrEmail, { message: 'Enter your username or email.' });
    required(path.password, { message: 'Enter your password.' });
  });

  private readonly registerModel = signal({
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
    login: true,
  });
  protected readonly registerForm = form(this.registerModel, (path) => {
    required(path.username, { message: 'Choose a username.' });
    maxLength(path.username, USERNAME_MAX_LENGTH, {
      message: `Username must be ${USERNAME_MAX_LENGTH} characters or less.`,
    });
    validate(path.username, ({ value }) =>
      value().includes('@') ? { kind: 'noAt', message: "Username cannot contain '@'." } : undefined,
    );
    required(path.email, { message: 'Enter your email.' });
    email(path.email, { message: 'Enter a valid email.' });
    required(path.password, { message: 'Choose a password.' });
    minLength(path.password, PASSWORD_MIN_LENGTH, {
      message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`,
    });
    validate(path.confirmPassword, ({ value, valueOf }) =>
      value() === valueOf(path.password)
        ? undefined
        : { kind: 'passwordMismatch', message: 'Passwords do not match.' },
    );
  });

  public async ngOnInit(): Promise<void> {
    const spotifyError = this.spotifyError();
    if (spotifyError) {
      this.errorMessage.set(SPOTIFY_ERRORS[spotifyError] ?? SPOTIFY_GENERIC_ERROR);
      // A reload must not show the message again.
      void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    } else if (this.spotify() === 'success') {
      // The API opened the session: wait for the app to load the user, then leave the login page.
      await this.authService.ready;
      if (this.isAuthenticated()) {
        await this.authService.redirectAfterLogin();
      } else {
        this.errorMessage.set(SPOTIFY_GENERIC_ERROR);
      }
    }
  }

  protected setDisplayMode(displayMode: DisplayMode): void {
    this.errorMessage.set(null);
    this.infoMessage.set(null);
    this.displayMode.set(displayMode);
  }

  /** Errors are shown once the user has left the field (or tried to submit). */
  protected hasError(field: FieldState<unknown>): boolean {
    return field.touched() && field.invalid();
  }

  protected async onLogin(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.loginForm, async () => {
      this.errorMessage.set(null);
      const { usernameOrEmail, password, remember } = this.loginModel();
      const response = await this.authService.login(usernameOrEmail, password, remember);
      if (response.success) {
        await this.authService.redirectAfterLogin();
      } else {
        this.errorMessage.set(response.message);
      }
      return undefined;
    });
  }

  protected async onRegister(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.registerForm, async () => {
      this.errorMessage.set(null);
      const { username, email, password, confirmPassword, login } = this.registerModel();
      const response = await this.authService.register(
        username,
        email,
        password,
        confirmPassword,
        login,
      );
      if (!response.success) {
        this.errorMessage.set(response.message);
      } else if (login) {
        await this.authService.redirectAfterLogin();
      } else {
        this.loginModel.update((model) => ({ ...model, usernameOrEmail: username, password: '' }));
        this.setDisplayMode('login');
        this.infoMessage.set('Account created. You can now log in.');
      }
      return undefined;
    });
  }

  protected logout(): void {
    void this.authService.logout();
  }
}
