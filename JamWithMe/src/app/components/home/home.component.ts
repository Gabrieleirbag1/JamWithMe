import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ModalService } from '../../services/modal.service';
import { ModalComponent } from '../modal/modal.component';

@Component({
  imports: [ModalComponent],
  selector: 'app-home',
  styleUrl: './home.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
})
export class HomeComponent {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly modalService = inject(ModalService);
  protected readonly joinSessionModalId = 'join-session-modal';
  protected readonly user = this.authService.user;

  protected logout(): void {
    void this.authService.logout();
  }

  protected openProfile(): void {
    void this.router.navigate(['/profile']);
  }

  protected createSession(): void {
    void this.router.navigate(['/session']);
  }

  protected openJoinSessionModal(): void {
    this.modalService.open(this.joinSessionModalId, { title: 'Rejoindre une session' });
  }
}
