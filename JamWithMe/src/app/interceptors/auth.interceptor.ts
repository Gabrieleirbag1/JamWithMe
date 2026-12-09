import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject, Injector } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

/** The server ended the session (401): forget the user and go back to the login page. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  // AuthService injects HttpClient: getting it lazily avoids a circular dependency.
  const injector = inject(Injector);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        injector.get(AuthService).clearSessionAndRedirect();
      }
      return throwError(() => error);
    }),
  );
};
