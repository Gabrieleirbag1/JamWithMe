import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { User } from '../../types/user.type';
import { ProfileComponent } from './profile.component';

const AUTH_URL = `${environment.apiUrl}auth/`;
const USER: User = {
  id: 1,
  username: 'jo',
  email: 'jo@example.com',
  date_created: '2026-10-30T10:00:00',
};
const DEVICES = [
  {
    device_id: 'd1',
    device_name: 'Linux x86_64',
    ip_address: '1.2.3.4',
    last_login: null,
    authorized: true,
  },
  {
    device_id: 'd2',
    device_name: 'iPhone',
    ip_address: '5.6.7.8',
    last_login: null,
    authorized: true,
  },
];

describe('ProfileComponent', () => {
  let fixture: ComponentFixture<ProfileComponent>;
  let http: HttpTestingController;
  let element: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem('user', JSON.stringify(USER));
    await TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProfileComponent);
    element = fixture.nativeElement;
    http
      .expectOne(`${AUTH_URL}account/`)
      .flush({ success: true, message: 'User found', content: USER });
    await settle();
  });

  afterEach(() => http.verify());

  function input(selector: string): HTMLInputElement {
    const found = element.querySelector<HTMLInputElement>(selector);
    if (!found) throw new Error(`No ${selector}`);
    return found;
  }

  function type(selector: string, value: string): void {
    const field = input(selector);
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  function button(label: string): HTMLButtonElement {
    const found = [...element.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === label,
    );
    if (!found) throw new Error(`No ${label} button`);
    return found;
  }

  /** Lets the component's await after an HTTP answer run, then renders. */
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  async function click(label: string): Promise<void> {
    button(label).click();
    await fixture.whenStable();
  }

  it('fills the form with the account', () => {
    expect(input('#profile-username').value).toBe('jo');
    expect(input('#profile-email').value).toBe('jo@example.com');
    expect(input('#profile-password').value).toBe('');
    expect(element.querySelector('.member-since')?.textContent).toContain('Oct 30 2026');
  });

  it('enables Update only once something changed', async () => {
    expect(button('Update').disabled).toBe(true);

    type('#profile-username', 'jojo');
    await fixture.whenStable();

    expect(button('Update').disabled).toBe(false);
  });

  it('sends the changes, without password when it is left empty', async () => {
    type('#profile-username', 'jojo');
    type('#profile-spotify-app-id', 'my-client-id');
    await fixture.whenStable();
    element.querySelector('form')?.dispatchEvent(new Event('submit'));

    const req = http.expectOne(`${AUTH_URL}account/`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      username: 'jojo',
      email: 'jo@example.com',
      language: 'fr',
      spotify_app_id: 'my-client-id',
    });
    req.flush({
      success: true,
      message: 'Updated',
      content: { ...USER, username: 'jojo', spotify_app_id: 'my-client-id' },
    });
    await settle();

    expect(element.querySelector('[role="status"]')?.textContent).toContain('Account updated.');
    expect(button('Update').disabled).toBe(true);
  });

  it('does not send different passwords', async () => {
    type('#profile-password', 'password1');
    type('#profile-confirm-password', 'password2');
    await fixture.whenStable();
    element.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    http.expectNone(`${AUTH_URL}account/`);
    expect(element.querySelector('#profile-confirm-password-error')?.textContent).toContain(
      'Passwords do not match.',
    );
  });

  it('shows the server message when the update fails', async () => {
    type('#profile-username', 'taken');
    await fixture.whenStable();
    element.querySelector('form')?.dispatchEvent(new Event('submit'));

    http
      .expectOne(`${AUTH_URL}account/`)
      .flush(
        { success: false, message: 'Username already in use' },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Username already in use',
    );
  });

  it('deletes the account after confirmation', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    await click('Supprimer le compte');
    http.expectNone(`${AUTH_URL}account/`);

    await click('Valider');
    const req = http.expectOne(`${AUTH_URL}account/`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ success: true, message: 'Deleted' });
    await settle();

    expect(navigate).toHaveBeenCalledWith('/auth');
    expect(localStorage.getItem('user')).toBeNull();
  });

  it('loads the devices and logs one out after confirmation', async () => {
    await click('Load devices');
    http
      .expectOne(`${AUTH_URL}security/devices/`)
      .flush({ success: true, message: 'Devices', content: DEVICES });
    await settle();

    const items = element.querySelectorAll('.device');
    expect(items.length).toBe(2);
    expect(items[0].textContent).toContain('Linux x86_64 - 1.2.3.4');
    expect(items[0].querySelector('.device-icon')?.textContent).toBe('💻');
    expect(items[1].querySelector('.device-icon')?.textContent).toBe('📱');

    element.querySelector<HTMLButtonElement>('[aria-label="Log out iPhone"]')?.click();
    await fixture.whenStable();
    await click('Valider');
    const req = http.expectOne(`${AUTH_URL}security/devices/`);
    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toEqual({ device_id: 'd2' });
    req.flush({ success: true, message: 'Revoked' });
    await settle();

    expect(element.querySelectorAll('.device').length).toBe(1);
  });

  it('logs every device out after confirmation', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    await click('Logout every devices');
    await click('Valider');

    http.expectOne(`${AUTH_URL}security/logout-devices/`).flush({ success: true, message: 'Done' });
    await settle();

    expect(navigate).toHaveBeenCalledWith('/auth');
  });

  it('logs out', async () => {
    await click('Logout');
    http.expectOne(`${AUTH_URL}logout/`).flush({ success: true, message: 'Logout successful.' });
    await settle();

    expect(localStorage.getItem('user')).toBeNull();
  });
});
