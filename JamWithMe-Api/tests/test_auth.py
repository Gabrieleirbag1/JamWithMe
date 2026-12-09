import pytest
from werkzeug.security import check_password_hash

from config import FRONTEND_URL
from db import db
from models import UserModel
from tests.conftest import PASSWORD, register_payload

REGISTER = "/api/auth/register/"
LOGIN = "/api/auth/login/"
LOGOUT = "/api/auth/logout/"
ACCOUNT = "/api/auth/account/"


def login(client, username_or_email="jo", password=PASSWORD, remember=False):
    return client.post(LOGIN, json={"username_or_email": username_or_email, "password": password,
                                    "remember": remember})


def cookie_names(response) -> set[str]:
    return {header.split("=", 1)[0] for header in response.headers.getlist("Set-Cookie")}


############## REGISTER ##############

def test_register_creates_the_user_without_logging_in(app, client):
    response = client.post(REGISTER, json=register_payload())

    assert response.status_code == 201
    body = response.get_json()
    assert body["success"] is True
    assert body["content"]["username"] == "amy"
    assert body["content"]["email"] == "amy@example.com"
    assert "password" not in body["content"]
    assert client.get(ACCOUNT).status_code == 401


def test_register_stores_a_hashed_password(app, client):
    client.post(REGISTER, json=register_payload())

    with app.app_context():
        user = UserModel.query.filter_by(username="amy").one()
        assert user.password != PASSWORD
        assert check_password_hash(user.password, PASSWORD)


@pytest.mark.parametrize("login_value", [True, "true", "1"])
def test_register_with_login_opens_a_session(client, login_value):
    response = client.post(REGISTER, json=register_payload(login=login_value))

    assert response.status_code == 200
    assert response.get_json()["content"]["username"] == "amy"
    account = client.get(ACCOUNT)
    assert account.status_code == 200
    assert account.get_json()["content"]["username"] == "amy"


def test_register_accepts_form_data(client):
    response = client.post(REGISTER, data=register_payload())

    assert response.status_code == 201


@pytest.mark.parametrize("overrides, message", [
    ({"confirm_password": "something-else"}, "Passwords do not match"),
    ({"username": ""}, "Email, username, and password are required"),
    ({"email": ""}, "Email, username, and password are required"),
    ({"password": "", "confirm_password": ""}, "Email, username, and password are required"),
    ({"password": "short", "confirm_password": "short"}, "Password must be at least 8 characters"),
    ({"username": "a" * 41}, "Username must be 40 characters or less"),
    ({"username": "jo@home"}, "Username cannot contain '@'"),
    ({"email": "not-an-email"}, "Invalid email"),
    ({"email": "a" * 76 + "@x.io"}, "Invalid email"),  # 81 characters
])
def test_register_refuses_invalid_fields(app, client, overrides, message):
    response = client.post(REGISTER, json=register_payload(**overrides))

    assert response.status_code == 400
    assert response.get_json() == {"success": False, "message": message}
    with app.app_context():
        assert UserModel.query.count() == 0


@pytest.mark.parametrize("overrides", [
    {"username": "a" * 40},
    {"email": "a" * 75 + "@x.io"},  # 80 characters
    {"password": "a" * 8, "confirm_password": "a" * 8},
])
def test_register_accepts_values_at_the_limits(client, overrides):
    assert client.post(REGISTER, json=register_payload(**overrides)).status_code == 201


def test_register_trims_username_and_email(client):
    response = client.post(REGISTER, json=register_payload(username="  amy  ", email=" amy@example.com "))

    assert response.status_code == 201
    assert response.get_json()["content"]["username"] == "amy"
    assert response.get_json()["content"]["email"] == "amy@example.com"


@pytest.mark.parametrize("overrides, message", [
    ({"email": "jo@example.com"}, "Email already in use"),
    ({"username": "jo"}, "Username already in use"),
])
def test_register_refuses_a_taken_email_or_username(app, client, user, overrides, message):
    response = client.post(REGISTER, json=register_payload(**overrides))

    assert response.status_code == 409
    assert response.get_json()["message"] == message
    with app.app_context():
        assert UserModel.query.count() == 1


############## LOGIN ##############

@pytest.mark.parametrize("username_or_email", ["jo", "jo@example.com", "  jo  "])
def test_login_with_username_or_email(client, user, username_or_email):
    response = login(client, username_or_email)

    assert response.status_code == 200
    body = response.get_json()
    assert body["success"] is True
    assert body["content"] == {
        "id": user,
        "username": "jo",
        "email": "jo@example.com",
        "date_created": body["content"]["date_created"],
    }
    assert client.get(ACCOUNT).status_code == 200


@pytest.mark.parametrize("username_or_email, password", [
    ("jo", "wrong-password"),
    ("nobody", PASSWORD),
])
def test_login_refuses_bad_credentials_with_the_same_message(client, user, username_or_email, password):
    response = login(client, username_or_email, password)

    assert response.status_code == 401
    # Same answer whether the account exists or not: no way to find out which usernames are taken.
    assert response.get_json() == {"success": False, "message": "Invalid username / email or password."}
    assert client.get(ACCOUNT).status_code == 401


@pytest.mark.parametrize("payload", [
    {"username_or_email": "jo"},
    {"password": PASSWORD},
    {},
])
def test_login_requires_all_fields(client, user, payload):
    response = client.post(LOGIN, json=payload)

    assert response.status_code == 400
    assert response.get_json()["message"] == "Please fill in all fields."


def test_login_without_a_body_is_refused(client, user):
    response = client.post(LOGIN)

    assert response.status_code == 400


def test_remember_me_sets_the_remember_cookie(client, user):
    response = login(client, remember=True)

    assert "remember_token" in cookie_names(response)


def test_without_remember_me_there_is_no_remember_cookie(client, user):
    response = login(client, remember=False)

    assert "remember_token" not in cookie_names(response)


def test_remember_cookie_restores_the_session(app, client, user):
    login(client, remember=True)
    remember_token = client.get_cookie("remember_token")
    assert remember_token is not None

    # A new browser session: only the "remember me" cookie is left.
    fresh = app.test_client()
    fresh.set_cookie("remember_token", remember_token.value)

    assert fresh.get(ACCOUNT).status_code == 200


def test_session_cookies_work_cross_site(client, user):
    """The frontend runs on another origin: the cookies must be SameSite=None; Secure."""
    response = login(client, remember=True)

    for header in response.headers.getlist("Set-Cookie"):
        assert "SameSite=None" in header
        assert "Secure" in header


############## LOGOUT ##############

def test_logout_ends_the_session(client, user):
    login(client)

    response = client.post(LOGOUT, json={})

    assert response.status_code == 200
    assert response.get_json() == {"success": True, "message": "Logout successful."}
    assert client.get(ACCOUNT).status_code == 401


def test_logout_also_forgets_the_remember_cookie(client, user):
    login(client, remember=True)

    client.post(LOGOUT, json={})

    assert client.get(ACCOUNT).status_code == 401


def test_logout_requires_being_logged_in(client):
    assert client.post(LOGOUT, json={}).status_code == 401


############## ACCOUNT ##############

def test_account_requires_being_logged_in(client):
    response = client.get(ACCOUNT)

    assert response.status_code == 401
    assert response.get_json() == {"success": False, "message": "Unauthorized access. Please login first."}


def test_account_of_a_deleted_user_is_refused(app, client, user):
    login(client)
    with app.app_context():
        db.session.delete(db.session.get(UserModel, user))
        db.session.commit()

    assert client.get(ACCOUNT).status_code == 401


############## ROUTES AND CORS ##############

@pytest.mark.parametrize("path", ["/api", "/api/auth"])
def test_health_routes_are_public(client, path):
    assert client.get(path).status_code == 200


def test_other_routes_require_being_logged_in(client):
    assert client.get("/api/does-not-exist").status_code == 401


def test_cors_allows_the_frontend_with_credentials(client):
    response = client.options(LOGIN, headers={
        "Origin": FRONTEND_URL,
        "Access-Control-Request-Method": "POST",
    })

    assert response.headers.get("Access-Control-Allow-Origin") == FRONTEND_URL
    assert response.headers.get("Access-Control-Allow-Credentials") == "true"


def test_cors_refuses_other_origins(client):
    response = client.options(LOGIN, headers={
        "Origin": "https://evil.example",
        "Access-Control-Request-Method": "POST",
    })

    assert "Access-Control-Allow-Origin" not in response.headers
