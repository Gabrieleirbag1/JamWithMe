import { Service, signal } from '@angular/core';

export interface ModalConfig {
  title?: string;
  description?: string;
  save?: (event?: Event) => void;
  discard?: (event?: Event) => void;
}

interface ModalState {
  isOpen: boolean;
  config: ModalConfig;
}

const DEFAULT_CONFIG: ModalConfig = {
  title: '',
  description: '',
};

const DEFAULT_STATE: ModalState = {
  isOpen: false,
  config: DEFAULT_CONFIG,
};

/** Opens and closes the modals of the app, each one known by its id (see ModalComponent). */
@Service()
export class ModalService {
  private readonly modals = signal<Record<string, ModalState>>({});

  public open(id: string, config: ModalConfig = {}): void {
    this.modals.update((modals) => ({
      ...modals,
      [id]: { isOpen: true, config: { ...DEFAULT_CONFIG, ...config } },
    }));
  }

  public close(id: string): void {
    this.modals.update((modals) => ({
      ...modals,
      [id]: { ...(modals[id] ?? DEFAULT_STATE), isOpen: false },
    }));
  }

  public isOpen(id: string): boolean {
    return this.modals()[id]?.isOpen ?? false;
  }

  public config(id: string): ModalConfig {
    return this.modals()[id]?.config ?? DEFAULT_CONFIG;
  }
}
