import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { ModalService } from '../../services/modal.service';

@Component({
  selector: 'app-modal',
  templateUrl: './modal.component.html',
  styleUrl: './modal.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'onEscape()',
  },
})
export class ModalComponent {
  private readonly modalService = inject(ModalService);
  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');
  /** The element focused before the modal opened: focus goes back to it on close. */
  private previouslyFocused: HTMLElement | null = null;

  public readonly id = input.required<string>();

  protected readonly isOpen = computed(() => this.modalService.isOpen(this.id()));
  protected readonly config = computed(() => this.modalService.config(this.id()));
  protected readonly titleId = computed(() => `${this.id()}-title`);
  protected readonly descriptionId = computed(() => `${this.id()}-description`);

  constructor() {
    effect(() => {
      const dialog = this.dialog();
      if (dialog) {
        this.previouslyFocused = document.activeElement as HTMLElement | null;
        dialog.nativeElement.focus();
      } else if (this.previouslyFocused) {
        this.previouslyFocused.focus();
        this.previouslyFocused = null;
      }
    });
  }

  protected onEscape(): void {
    if (this.isOpen()) {
      this.discard();
    }
  }

  protected discard(event?: Event): void {
    const discardFn = this.config().discard;
    this.modalService.close(this.id());
    discardFn?.(event);
  }

  protected save(event: Event): void {
    const saveFn = this.config().save;
    this.modalService.close(this.id());
    saveFn?.(event);
  }
}
