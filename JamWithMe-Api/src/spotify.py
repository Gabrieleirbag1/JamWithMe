"""Log in with Spotify (OAuth 2.0 Authorization Code flow).

1. /api/auth/spotify/login: a random `state` is kept in the session, the browser goes to Spotify.
2. The user accepts; Spotify sends the browser to /api/auth/spotify/callback with a `code` and the `state`.
3. The code is exchanged for an access token (with the client secret, server to server), the Spotify
   profile is read, the matching account is found or created, and the user is logged in.
4. The browser goes back to the frontend: /auth?spotify=success, or /auth?spotify_error=<reason>.
"""
import re
import secrets
from urllib.parse import urlencode

import requests
from flask import Request, redirect, session
from litelogging.litelogging import log
from werkzeug.security import generate_password_hash
from werkzeug.wrappers import Response

from auth import login_user_with_session
from config import FRONTEND_URL, SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REDIRECT_URI
from db import add_to_db
from models import USERNAME_MAX_LENGTH, UserModel

AUTHORIZE_URL = 'https://accounts.spotify.com/authorize'
TOKEN_URL = 'https://accounts.spotify.com/api/token'
PROFILE_URL = 'https://api.spotify.com/v1/me'
REQUEST_TIMEOUT_SECONDS = 10
STATE_SESSION_KEY = 'spotify_oauth_state'


class SpotifyLoginError(Exception):
    """The login can't go on. `reason` is sent to the frontend, which shows the matching message."""

    def __init__(self, reason: str, detail: str = ''):
        super().__init__(detail or reason)
        self.reason = reason


def is_configured() -> bool:
    return bool(SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET)


def frontend_redirect(**params: str) -> Response:
    return redirect(f"{FRONTEND_URL}/auth?{urlencode(params)}")


def start_login() -> Response:
    """Send the browser to Spotify's consent page."""
    if not is_configured():
        log("Spotify login is not configured: add src/.spotify.secrets.", level="ERROR")
        return frontend_redirect(spotify_error='not_configured')

    state = secrets.token_urlsafe(32)
    session[STATE_SESSION_KEY] = state
    # No scope: the public profile (id, account_id, display_name) is all the login needs.
    query = urlencode({
        'client_id': SPOTIFY_CLIENT_ID,
        'response_type': 'code',
        'redirect_uri': SPOTIFY_REDIRECT_URI,
        'state': state,
    })
    return redirect(f"{AUTHORIZE_URL}?{query}")


def handle_callback(request: Request) -> Response:
    """Spotify sent the user back: log them in, then return to the frontend."""
    # Single use, whatever happens next.
    expected_state = session.pop(STATE_SESSION_KEY, None)
    try:
        error = request.args.get('error')
        if error:
            raise SpotifyLoginError('access_denied' if error == 'access_denied' else 'failed', f"Spotify error: {error}")
        state = request.args.get('state')
        if not expected_state or not state or not secrets.compare_digest(state, expected_state):
            raise SpotifyLoginError('invalid_state', "State missing or different from the one sent")
        code = request.args.get('code')
        if not code:
            raise SpotifyLoginError('failed', "No code in the callback")

        profile = fetch_profile(exchange_code(code))
        user = get_or_create_spotify_user(profile)
        result = login_user_with_session(user, remember=True)
        if not result[0].get('success'):
            raise SpotifyLoginError('failed', "Could not open the session")
    except SpotifyLoginError as error:
        log(f"Spotify login failed: {error}", level="WARNING")
        return frontend_redirect(spotify_error=error.reason)

    log(f"User {user.id} logged in with Spotify", level="INFO")
    return frontend_redirect(spotify='success')


def exchange_code(code: str) -> str:
    """The access token for this authorization code."""
    try:
        response = requests.post(
            TOKEN_URL,
            data={'grant_type': 'authorization_code', 'code': code, 'redirect_uri': SPOTIFY_REDIRECT_URI},
            auth=(SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET),
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
    except requests.RequestException as error:
        raise SpotifyLoginError('failed', f"Token request failed: {error}") from error
    if response.status_code != 200:
        raise SpotifyLoginError('failed', f"Token request answered {response.status_code}: {response.text[:200]}")
    access_token = response.json().get('access_token')
    if not access_token:
        raise SpotifyLoginError('failed', "No access token in the token response")
    return access_token


def fetch_profile(access_token: str) -> dict:
    """The Spotify profile of the user who just logged in."""
    try:
        response = requests.get(PROFILE_URL, headers={'Authorization': f"Bearer {access_token}"},
                                timeout=REQUEST_TIMEOUT_SECONDS)
    except requests.RequestException as error:
        raise SpotifyLoginError('failed', f"Profile request failed: {error}") from error
    if response.status_code == 403:
        # Personal tier: only the app owner and the users added in the dashboard's User Management.
        raise SpotifyLoginError('not_allowed', "This Spotify user is not allowed to use the app")
    if response.status_code != 200:
        raise SpotifyLoginError('failed', f"Profile request answered {response.status_code}")
    return response.json()


def get_or_create_spotify_user(profile: dict) -> UserModel:
    """The account linked to this Spotify account, created on the first login."""
    # Spotify recommends account_id for account linking; id is the older identifier.
    spotify_id = profile.get('account_id') or profile.get('id')
    if not spotify_id:
        raise SpotifyLoginError('failed', "No account id in the Spotify profile")

    user = UserModel.query.filter_by(spotify_id=spotify_id).first()
    if user:
        return user

    username = make_unique_username(profile.get('display_name') or profile.get('id') or 'spotify_user')
    # Spotify accounts log in through Spotify only: the password is random and never shown.
    user = UserModel(username=username, spotify_id=spotify_id,
                     password=generate_password_hash(secrets.token_urlsafe(32), method='pbkdf2:sha256'))
    if add_to_db(user).get('error'):
        raise SpotifyLoginError('failed', "Could not create the account")
    log(f"User {user.id} ({user.username}) created with Spotify", level="INFO")
    return user


def make_unique_username(display_name: str) -> str:
    """A free username from the Spotify display name ("@" removed, like for registered users)."""
    base = re.sub(r'\s+', ' ', display_name.replace('@', '')).strip()[:USERNAME_MAX_LENGTH] or 'spotify_user'
    candidate = base
    while UserModel.query.filter_by(username=candidate).first():
        candidate = f"{base[:USERNAME_MAX_LENGTH - 7]}_{secrets.token_hex(3)}"
    return candidate
