import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalService } from '../../services/modal.service';
import { ModalComponent } from './modal.component';

describe('ModalComponent', () => {
  let fixture: ComponentFixture<ModalComponent>;
  let modalService: ModalService;
  let element: HTMLElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(ModalComponent);
    fixture.componentRef.setInput('id', 'test-modal');
    modalService = TestBed.inject(ModalService);
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  async function open(config = {}): Promise<void> {
    modalService.open('test-modal', config);
    await fixture.whenStable();
  }

  function button(label: string): HTMLButtonElement {
    const found = [...element.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === label,
    );
    if (!found) throw new Error(`No ${label} button`);
    return found;
  }

  it('shows nothing while closed', () => {
    expect(element.querySelector('[role="dialog"]')).toBeNull();
  });

  it('shows the title and description of its config', async () => {
    await open({ title: 'Hello', description: 'Some text' });

    const dialog = element.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(element.querySelector(`#${dialog?.getAttribute('aria-labelledby')}`)?.textContent).toBe(
      'Hello',
    );
    expect(element.querySelector(`#${dialog?.getAttribute('aria-describedby')}`)?.textContent).toBe(
      'Some text',
    );
  });

  it('opens only for its own id', async () => {
    modalService.open('other-modal', {});
    await fixture.whenStable();

    expect(element.querySelector('[role="dialog"]')).toBeNull();
  });

  it('moves the focus into the modal', async () => {
    await open();

    expect(document.activeElement).toBe(element.querySelector('[role="dialog"]'));
  });

  it('Valider closes and calls save', async () => {
    const save = vi.fn();
    await open({ save });

    button('Valider').click();
    await fixture.whenStable();

    expect(save).toHaveBeenCalledOnce();
    expect(modalService.isOpen('test-modal')).toBe(false);
    expect(element.querySelector('[role="dialog"]')).toBeNull();
  });

  it.each(['Fermer', 'X'])('%s closes and calls discard', async (label) => {
    const discard = vi.fn();
    await open({ discard });

    button(label).click();
    await fixture.whenStable();

    expect(discard).toHaveBeenCalledOnce();
    expect(modalService.isOpen('test-modal')).toBe(false);
  });

  it('Escape closes and calls discard', async () => {
    const discard = vi.fn();
    await open({ discard });

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();

    expect(discard).toHaveBeenCalledOnce();
    expect(modalService.isOpen('test-modal')).toBe(false);
  });

  it('Escape does nothing while closed', () => {
    const discard = vi.fn();
    modalService.open('test-modal', { discard });
    modalService.close('test-modal');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(discard).not.toHaveBeenCalled();
  });
});
