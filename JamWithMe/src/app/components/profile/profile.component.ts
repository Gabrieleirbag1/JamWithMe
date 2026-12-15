import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  email,
  FieldState,
  form,
  FormField,
  maxLength,
  required,
  submit,
  validate,
} from '@angular/forms/signals';
import { AuthService } from '../../services/auth.service';
import { ModalService } from '../../services/modal.service';
import { Device } from '../../types/device.type';
import { Language } from '../../types/language.type';
import { ModalComponent } from '../modal/modal.component';

// Same limits as the API (JamWithMe-Api/src/auth.py and models.py).
const USERNAME_MAX_LENGTH = 40;
const PASSWORD_MIN_LENGTH = 8;
const MOBILE_DEVICE = /android|iphone|ipad|ipod|mobile/i;

interface AccountValues {
  username: string;
  email: string;
  language: Language;
  spotifyAppId: string;
}

@Component({
  imports: [DatePipe, FormField, ModalComponent],
  selector: 'app-profile',
  styleUrl: './profile.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.component.html',
})
export class ProfileComponent {
  private readonly authService = inject(AuthService);
  private readonly modalService = inject(ModalService);
  protected readonly user = this.authService.user;

  protected readonly deleteAccountModalId = 'delete-account';
  protected readonly logoutAllDevicesModalId = 'logout-all-devices';
  protected readonly revokeDeviceModalId = 'revoke-device';

  /** Answer of the server, shown above the form. */
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly infoMessage = signal<string | null>(null);
  /** null until "Load devices" is pressed. */
  protected readonly devices = signal<Device[] | null>(null);
  protected readonly devicesError = signal<string | null>(null);
  protected readonly loadingDevices = signal(false);

  /** The account as saved: Update stays disabled until the form differs from it. */
  private readonly savedAccount = signal<AccountValues>(this.accountValues());

  private readonly profileModel = signal({
    ...this.savedAccount(),
    password: '',
    confirmPassword: '',
  });
  protected readonly profileForm = form(this.profileModel, (path) => {
    required(path.username, { message: 'Choose a username.' });
    maxLength(path.username, USERNAME_MAX_LENGTH, {
      message: `Username must be ${USERNAME_MAX_LENGTH} characters or less.`,
    });
    validate(path.username, ({ value }) =>
      value().includes('@') ? { kind: 'noAt', message: "Username cannot contain '@'." } : undefined,
    );
    email(path.email, { message: 'Enter a valid email.' });
    // Empty: the password is not changed.
    validate(path.password, ({ value }) =>
      value() && value().length < PASSWORD_MIN_LENGTH
        ? {
            kind: 'minLength',
            message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`,
          }
        : undefined,
    );
    validate(path.confirmPassword, ({ value, valueOf }) =>
      value() === valueOf(path.password)
        ? undefined
        : { kind: 'passwordMismatch', message: 'Passwords do not match.' },
    );
  });

  /** Something to save: a field changed or a new password was typed. */
  protected readonly dirty = computed(() => {
    const value = this.profileModel();
    const saved = this.savedAccount();
    return (
      value.username !== saved.username ||
      value.email !== saved.email ||
      value.language !== saved.language ||
      value.spotifyAppId !== saved.spotifyAppId ||
      !!value.password ||
      !!value.confirmPassword
    );
  });

  /** Errors are shown once the user has left the field (or tried to submit). */
  protected hasError(field: FieldState<unknown>): boolean {
    return field.touched() && field.invalid();
  }

  protected isMobile(device: Device): boolean {
    return MOBILE_DEVICE.test(device.device_name);
  }

  protected async updateAccount(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.dirty()) {
      return;
    }
    await submit(this.profileForm, async () => {
      this.errorMessage.set(null);
      this.infoMessage.set(null);
      const value = this.profileModel();
      const response = await this.authService.updateUser({
        username: value.username,
        email: value.email || null,
        password: value.password,
        confirmPassword: value.confirmPassword,
        language: value.language,
        spotifyAppId: value.spotifyAppId || null,
      });
      if (!response.success) {
        this.errorMessage.set(response.message);
        return undefined;
      }
      // Saved: the form is the new reference, the passwords typed are not kept.
      this.savedAccount.set(this.accountValues());
      this.profileModel.set({ ...this.savedAccount(), password: '', confirmPassword: '' });
      this.infoMessage.set('Account updated.');
      return undefined;
    });
  }

  protected logout(): void {
    void this.authService.logout();
  }

  protected openDeleteAccountModal(): void {
    this.modalService.open(this.deleteAccountModalId, {
      title: 'Delete the account?',
      description: 'Your account and its data will be deleted. This cannot be undone.',
      save: () => void this.deleteAccount(),
    });
  }

  protected async loadDevices(): Promise<void> {
    this.devicesError.set(null);
    this.loadingDevices.set(true);
    const response = await this.authService.getDevices();
    this.loadingDevices.set(false);
    if (response.success) {
      this.devices.set(response.content ?? []);
    } else {
      this.devicesError.set(response.message);
    }
  }

  protected openRevokeDeviceModal(device: Device): void {
    this.modalService.open(this.revokeDeviceModalId, {
      title: 'Log out this device?',
      description: `${device.device_name} will have to log in again.`,
      save: () => void this.revokeDevice(device.device_id),
    });
  }

  protected openLogoutAllDevicesModal(): void {
    this.modalService.open(this.logoutAllDevicesModalId, {
      title: 'Log out every device?',
      description: 'Every device, this one included, will have to log in again.',
      save: () => void this.authService.logoutAllDevices(),
    });
  }

  private async deleteAccount(): Promise<void> {
    const response = await this.authService.deleteAccount();
    if (!response.success) {
      this.errorMessage.set(response.message);
    }
  }

  private async revokeDevice(deviceId: string): Promise<void> {
    this.devicesError.set(null);
    const response = await this.authService.revokeDevice(deviceId);
    if (response.success) {
      this.devices.update(
        (devices) => devices?.filter((device) => device.device_id !== deviceId) ?? null,
      );
    } else {
      this.devicesError.set(response.message);
    }
  }

  private accountValues(): AccountValues {
    const user = this.user();
    return {
      username: user?.username ?? '',
      email: user?.email ?? '',
      language: user?.language ?? 'fr',
      spotifyAppId: user?.spotify_app_id ?? '',
    };
  }
}
