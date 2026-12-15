import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(HomeComponent);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('opens the join session modal from "Rejoindre une session"', async () => {
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[role="dialog"]')).toBeNull();

    const joinButton = [...element.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Rejoindre une session',
    );
    joinButton?.click();
    await fixture.whenStable();

    expect(element.querySelector('[role="dialog"]')?.textContent).toContain(
      'Rejoindre une session',
    );
  });
});
