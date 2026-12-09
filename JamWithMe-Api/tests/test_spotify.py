from urllib.parse import parse_qs, urlparse

import pytest
import requests

import spotify
from config import FRONTEND_URL
from db import db
from models import UserModel

LOGIN = "/api/auth/spotify/login"
CALLBACK = "/api/auth/spotify/callback"
ACCOUNT = "/api/auth/account/"
PROFILE = {"id": "spotify-user-id", "account_id": "acc-123", "display_name": "DJ Jo"}


class FakeResponse:
    def __init__(self, status_code: int, body: dict):
        self.status_code = status_code
        self._body = body
        self.text = str(body)

    def json(self) -> dict:
        return self._body


class FakeSpotify:
    """Stands in for Spotify's token and profile endpoints, and records what was sent."""

    def __init__(self):
        self.token_response = FakeResponse(200, {"access_token": "access-token", "expires_in": 3600})
        self.profile_response = FakeResponse(200, dict(PROFILE))
        self.token_calls: list[dict] = []
        self.profile_calls: list[dict] = []

    def post(self, url, **kwargs):
        assert url == spotify.TOKEN_URL
        self.token_calls.append(kwargs)
        return self.token_response

    def get(self, url, **kwargs):
        assert url == spotify.PROFILE_URL
        self.profile_calls.append(kwargs)
        return self.profile_response


@pytest.fixture(autouse=True)
def configured(monkeypatch):
    monkeypatch.setattr(spotify, "SPOTIFY_CLIENT_ID", "client-id")
    monkeypatch.setattr(spotify, "SPOTIFY_CLIENT_SECRET", "client-secret")
    monkeypatch.setattr(spotify, "SPOTIFY_REDIRECT_URI", "http://127.0.0.1:6767/api/auth/spotify/callback")


@pytest.fixture
def fake_spotify(monkeypatch):
    fake = FakeSpotify()
    monkeypatch.setattr(spotify.requests, "post", fake.post)
    monkeypatch.setattr(spotify.requests, "get", fake.get)
    return fake


def start_login(client) -> str:
    """Open the login route and return the state sent to Spotify."""
    response = client.get(LOGIN)
    return parse_qs(urlparse(response.headers["Location"]).query)["state"][0]


def callback(client, **params):
    return client.get(CALLBACK, query_string=params)


def frontend_params(response) -> dict[str, list[str]]:
    location = response.headers["Location"]
    assert location.startswith(f"{FRONTEND_URL}/auth?")
    return parse_qs(urlparse(location).query)


def full_login(client):
    return callback(client, code="the-code", state=start_login(client))


############## LOGIN ##############

def test_login_sends_the_browser_to_spotify(client):
    response = client.get(LOGIN)

    assert response.status_code == 302
    location = urlparse(response.headers["Location"])
    assert f"{location.scheme}://{location.netloc}{location.path}" == spotify.AUTHORIZE_URL
    query = parse_qs(location.query)
    assert query["client_id"] == ["client-id"]
    assert query["response_type"] == ["code"]
    assert query["redirect_uri"] == ["http://127.0.0.1:6767/api/auth/spotify/callback"]
    assert len(query["state"][0]) >= 32
    assert "client-secret" not in response.headers["Location"]


def test_each_login_gets_a_new_state(client):
    assert start_login(client) != start_login(client)


def test_login_without_credentials_goes_back_with_an_error(client, monkeypatch):
    monkeypatch.setattr(spotify, "SPOTIFY_CLIENT_SECRET", None)

    response = client.get(LOGIN)

    assert response.status_code == 302
    assert frontend_params(response) == {"spotify_error": ["not_configured"]}


############## CALLBACK ##############

def test_first_login_creates_the_account_and_logs_in(app, client, fake_spotify):
    response = full_login(client)

    assert frontend_params(response) == {"spotify": ["success"]}
    account = client.get(ACCOUNT).get_json()["content"]
    assert account["username"] == "DJ Jo"
    assert account["email"] is None
    with app.app_context():
        user = UserModel.query.one()
        assert user.spotify_id == "acc-123"


def test_the_code_is_exchanged_with_the_client_secret(client, fake_spotify):
    full_login(client)

    [token_call] = fake_spotify.token_calls
    assert token_call["auth"] == ("client-id", "client-secret")
    assert token_call["data"] == {
        "grant_type": "authorization_code",
        "code": "the-code",
        "redirect_uri": "http://127.0.0.1:6767/api/auth/spotify/callback",
    }
    assert token_call["timeout"] > 0
    [profile_call] = fake_spotify.profile_calls
    assert profile_call["headers"] == {"Authorization": "Bearer access-token"}


def test_next_login_finds_the_same_account(app, client, fake_spotify):
    full_login(client)
    client.post("/api/auth/logout/", json={})
    # The display name changed on Spotify: still the same account.
    fake_spotify.profile_response = FakeResponse(200, {**PROFILE, "display_name": "New Name"})

    full_login(client)

    assert client.get(ACCOUNT).get_json()["content"]["username"] == "DJ Jo"
    with app.app_context():
        assert UserModel.query.count() == 1


def test_spotify_login_is_remembered(client, fake_spotify):
    response = full_login(client)

    cookies = {header.split("=", 1)[0] for header in response.headers.getlist("Set-Cookie")}
    assert "remember_token" in cookies


def test_the_old_id_is_used_when_there_is_no_account_id(app, client, fake_spotify):
    fake_spotify.profile_response = FakeResponse(200, {"id": "old-id", "display_name": "Jo"})

    full_login(client)

    with app.app_context():
        assert UserModel.query.one().spotify_id == "old-id"


@pytest.mark.parametrize("display_name, username", [
    ("DJ @Jo", "DJ Jo"),
    ("  lots   of   space  ", "lots of space"),
    ("x" * 60, "x" * 40),
    (None, "spotify-user-id"),
    ("@", "spotify_user"),
])
def test_username_comes_from_the_display_name(client, fake_spotify, display_name, username):
    fake_spotify.profile_response = FakeResponse(200, {**PROFILE, "display_name": display_name})

    full_login(client)

    assert client.get(ACCOUNT).get_json()["content"]["username"] == username


def test_a_taken_username_gets_a_suffix(client, user, fake_spotify):
    fake_spotify.profile_response = FakeResponse(200, {**PROFILE, "display_name": "jo"})

    full_login(client)

    username = client.get(ACCOUNT).get_json()["content"]["username"]
    assert username.startswith("jo_")
    assert len(username) == len("jo_") + 6


def test_spotify_and_password_accounts_stay_separate(app, client, user, fake_spotify):
    full_login(client)

    with app.app_context():
        assert UserModel.query.count() == 2
        assert db.session.get(UserModel, user).spotify_id is None


############## CALLBACK ERRORS ##############

def test_refusing_on_spotify_goes_back_with_access_denied(app, client, fake_spotify):
    state = start_login(client)

    response = callback(client, error="access_denied", state=state)

    assert frontend_params(response) == {"spotify_error": ["access_denied"]}
    assert fake_spotify.token_calls == []
    assert client.get(ACCOUNT).status_code == 401


@pytest.mark.parametrize("state", [None, "", "forged-state"])
def test_a_wrong_state_is_refused(app, client, fake_spotify, state):
    start_login(client)
    params = {"code": "the-code"}
    if state is not None:
        params["state"] = state

    response = callback(client, **params)

    assert frontend_params(response) == {"spotify_error": ["invalid_state"]}
    assert fake_spotify.token_calls == []
    with app.app_context():
        assert UserModel.query.count() == 0


def test_a_callback_without_login_first_is_refused(client, fake_spotify):
    response = callback(client, code="the-code", state="anything")

    assert frontend_params(response) == {"spotify_error": ["invalid_state"]}


def test_the_state_works_only_once(client, fake_spotify):
    state = start_login(client)
    callback(client, code="the-code", state=state)
    client.post("/api/auth/logout/", json={})

    response = callback(client, code="the-code", state=state)

    assert frontend_params(response) == {"spotify_error": ["invalid_state"]}


def test_a_callback_without_code_fails(client, fake_spotify):
    response = callback(client, state=start_login(client))

    assert frontend_params(response) == {"spotify_error": ["failed"]}


def test_a_refused_code_fails(app, client, fake_spotify):
    fake_spotify.token_response = FakeResponse(400, {"error": "invalid_grant"})

    response = full_login(client)

    assert frontend_params(response) == {"spotify_error": ["failed"]}
    assert fake_spotify.profile_calls == []
    with app.app_context():
        assert UserModel.query.count() == 0


def test_a_user_not_added_in_the_dashboard_is_told_so(app, client, fake_spotify):
    fake_spotify.profile_response = FakeResponse(403, {"error": {"status": 403}})

    response = full_login(client)

    assert frontend_params(response) == {"spotify_error": ["not_allowed"]}
    with app.app_context():
        assert UserModel.query.count() == 0


def test_spotify_unreachable_fails(client, fake_spotify, monkeypatch):
    def unreachable(*_args, **_kwargs):
        raise requests.ConnectionError("no network")
    monkeypatch.setattr(spotify.requests, "post", unreachable)

    response = full_login(client)

    assert frontend_params(response) == {"spotify_error": ["failed"]}


def test_a_profile_without_id_fails(app, client, fake_spotify):
    fake_spotify.profile_response = FakeResponse(200, {"display_name": "Jo"})

    response = full_login(client)

    assert frontend_params(response) == {"spotify_error": ["failed"]}
    with app.app_context():
        assert UserModel.query.count() == 0


############## PASSWORD LOGIN ##############

def test_a_spotify_account_cannot_log_in_with_a_password(client, fake_spotify):
    full_login(client)
    client.post("/api/auth/logout/", json={})

    response = client.post("/api/auth/login/", json={"username_or_email": "DJ Jo", "password": ""})

    assert response.status_code == 400
    assert client.get(ACCOUNT).status_code == 401
