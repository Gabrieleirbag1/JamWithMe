import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Service, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { ApiResponse } from '../types/api-response.type';
import { Device } from '../types/device.type';
import { Language } from '../types/language.type';
import { User } from '../types/user.type';

const USER_STORAGE_KEY = 'user';

export interface UserUpdate {
  username: string;
  email: string | null;
  /** Empty: the password is not changed. */
  password: string;
  confirmPassword: string;
  language: Language;
  spotifyAppId: string | null;
}
const NETWORK_ERROR = 'Cannot reach the server. Check your connection and try again.';
const GENERIC_ERROR = 'Something went wrong. Please try again.';

@Service()
export class AuthService {
  private readonly httpClient = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly authUrl = `${environment.apiUrl}auth/`;

  /** Saved so a page reload doesn't flash the login page while the server is asked. */
  private readonly currentUser = signal<User | null>(readSavedUser());
  public readonly user = this.currentUser.asReadonly();
  public readonly isAuthenticated = computed(() => this.currentUser() !== null);
  /** Opened by the browser itself: the API sends it on to Spotify, then back to /auth. */
  public readonly spotifyLoginUrl = `${this.authUrl}spotify/login`;
  /** Settles once the server has said whether the session is valid. */
  public readonly ready: Promise<void> = this.initializeAuthState();

  /** The server says whether the session (or the "remember me" cookie) is still valid. */
  private async initializeAuthState(): Promise<void> {
    try {
      const response = await firstValueFrom(
        this.httpClient.get<ApiResponse<User>>(`${this.authUrl}account/`, {
          withCredentials: true,
        }),
      );
      this.setUser(response.content ?? null);
    } catch (error) {
      // 401 is handled by the auth interceptor. Without a connection the saved state is kept.
      if (error instanceof HttpErrorResponse && error.status !== 0 && error.status < 500) {
        this.setUser(null);
      }
    }
  }

  public async register(
    username: string,
    email: string,
    password: string,
    confirmPassword: string,
    login: boolean,
  ): Promise<ApiResponse<User>> {
    const payload = { username, email, password, confirm_password: confirmPassword, login };
    try {
      const response = await firstValueFrom(
        this.httpClient.post<ApiResponse<User>>(`${this.authUrl}register/`, payload, {
          withCredentials: true,
        }),
      );
      if (login && response.success) {
        this.setUser(response.content ?? null);
      }
      return response;
    } catch (error) {
      return toFailure(error);
    }
  }

  public async login(
    usernameOrEmail: string,
    password: string,
    remember: boolean,
  ): Promise<ApiResponse<User>> {
    const payload = { username_or_email: usernameOrEmail, password, remember };
    try {
      const response = await firstValueFrom(
        this.httpClient.post<ApiResponse<User>>(`${this.authUrl}login/`, payload, {
          withCredentials: true,
        }),
      );
      if (response.success) {
        this.setUser(response.content ?? null);
      }
      return response;
    } catch (error) {
      return toFailure(error);
    }
  }

  public async logout(): Promise<void> {
    try {
      await firstValueFrom(
        this.httpClient.post<ApiResponse>(`${this.authUrl}logout/`, {}, { withCredentials: true }),
      );
    } catch {
      // Logged out on this side even if the server can't be reached.
    } finally {
      this.clearSessionAndRedirect();
    }
  }

  // Profile page. The API doesn't have these routes yet: they follow Sadikoi's.

  public async updateUser(changes: UserUpdate): Promise<ApiResponse<User>> {
    const payload: Record<string, string | null> = {
      username: changes.username,
      email: changes.email,
      language: changes.language,
      spotify_app_id: changes.spotifyAppId,
    };
    if (changes.password) {
      payload['password'] = changes.password;
      payload['confirm_password'] = changes.confirmPassword;
    }
    try {
      const response = await firstValueFrom(
        this.httpClient.put<ApiResponse<User>>(`${this.authUrl}account/`, payload, {
          withCredentials: true,
        }),
      );
      if (response.success && response.content) {
        this.setUser(response.content);
      }
      return response;
    } catch (error) {
      return toFailure(error);
    }
  }

  public async deleteAccount(): Promise<ApiResponse> {
    try {
      const response = await firstValueFrom(
        this.httpClient.delete<ApiResponse>(`${this.authUrl}account/`, { withCredentials: true }),
      );
      if (response.success) {
        this.clearSessionAndRedirect();
      }
      return response;
    } catch (error) {
      return toFailure(error);
    }
  }

  public async getDevices(): Promise<ApiResponse<Device[]>> {
    try {
      return await firstValueFrom(
        this.httpClient.get<ApiResponse<Device[]>>(`${this.authUrl}security/devices/`, {
          withCredentials: true,
        }),
      );
    } catch (error) {
      return toFailure(error);
    }
  }

  public async revokeDevice(deviceId: string): Promise<ApiResponse> {
    try {
      return await firstValueFrom(
        this.httpClient.delete<ApiResponse>(`${this.authUrl}security/devices/`, {
          withCredentials: true,
          body: { device_id: deviceId },
        }),
      );
    } catch (error) {
      return toFailure(error);
    }
  }

  public async logoutAllDevices(): Promise<void> {
    try {
      await firstValueFrom(
        this.httpClient.post<ApiResponse>(
          `${this.authUrl}security/logout-devices/`,
          {},
          { withCredentials: true },
        ),
      );
    } catch {
      // This device is logged out anyway.
    } finally {
      this.clearSessionAndRedirect();
    }
  }

  public redirectAfterLogin(): Promise<boolean> {
    return this.router.navigateByUrl('/');
  }

  public clearSessionAndRedirect(): void {
    this.setUser(null);
    void this.router.navigateByUrl('/auth');
  }

  private setUser(user: User | null): void {
    this.currentUser.set(user);
    if (user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_STORAGE_KEY);
    }
  }
}

function readSavedUser(): User | null {
  try {
    const user: unknown = JSON.parse(localStorage.getItem(USER_STORAGE_KEY) ?? 'null');
    return user && typeof user === 'object' && 'id' in user ? (user as User) : null;
  } catch {
    return null;
  }
}

/** The API's own message ("Username already in use"...) when there is one. */
function toFailure<T>(error: unknown): ApiResponse<T> {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) {
      return { success: false, message: NETWORK_ERROR };
    }
    const body: unknown = error.error;
    if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string') {
      return { success: false, message: body.message };
    }
  }
  return { success: false, message: GENERIC_ERROR };
}
