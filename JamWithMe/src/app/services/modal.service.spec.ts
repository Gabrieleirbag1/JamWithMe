import { TestBed } from '@angular/core/testing';
import { ModalService } from './modal.service';

describe('ModalService', () => {
  let service: ModalService;

  beforeEach(() => {
    service = TestBed.inject(ModalService);
  });

  it('opens a modal with its config, other modals stay closed', () => {
    service.open('a', { title: 'Title' });

    expect(service.isOpen('a')).toBe(true);
    expect(service.isOpen('b')).toBe(false);
    expect(service.config('a')).toEqual({ title: 'Title', description: '' });
  });

  it('closes a modal and keeps its config', () => {
    service.open('a', { title: 'Title' });
    service.close('a');

    expect(service.isOpen('a')).toBe(false);
    expect(service.config('a').title).toBe('Title');
  });

  it('closing an unknown modal does nothing harmful', () => {
    service.close('unknown');

    expect(service.isOpen('unknown')).toBe(false);
    expect(service.config('unknown')).toEqual({ title: '', description: '' });
  });
});
