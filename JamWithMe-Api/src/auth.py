from flask import Request, session
from flask_login import current_user, login_user, logout_user
from werkzeug.security import check_password_hash, generate_password_hash
from litelogging.litelogging import log

from db import add_to_db, db
from models import EMAIL_MAX_LENGTH, USERNAME_MAX_LENGTH, UserModel

PASSWORD_MIN_LENGTH = 8


def build_user_response(user: UserModel) -> dict:
    """The user as sent to the frontend (never the password hash)."""
    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "date_created": user.date_created.isoformat() if user.date_created else None,
    }


def get_request_data(request: Request) -> dict:
    """The body of the request, sent as JSON or as a form."""
    if request.is_json:
        return request.get_json(silent=True) or {}
    return request.form


def register_user(request: Request) -> tuple[dict, int]:
    """Create an account, then log it in right away if asked to."""
    data = get_request_data(request)
    email = (data.get('email') or '').strip()
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''
    confirm_password = data.get('confirm_password') or ''

    if password != confirm_password:
        return {"success": False, "message": "Passwords do not match"}, 400

    result = create_user(email, username, password)
    if not result[0].get("success"):
        return result

    user: UserModel = result[0]["content"]
    login = str(data.get('login', False)).lower() in ['true', '1', 'yes']
    if login:
        return login_user_with_session(user, remember=True)

    result[0]["content"] = build_user_response(user)
    return result


def create_user(email: str, username: str, password: str) -> tuple[dict, int]:
    """Check the fields, then save the user with a hashed password."""
    if not email or not username or not password:
        return {"success": False, "message": "Email, username, and password are required"}, 400
    if len(username) > USERNAME_MAX_LENGTH:
        return {"success": False, "message": f"Username must be {USERNAME_MAX_LENGTH} characters or less"}, 400
    if len(email) > EMAIL_MAX_LENGTH or '@' not in email:
        return {"success": False, "message": "Invalid email"}, 400
    if '@' in username:
        # Login accepts a username or an email: a username with "@" could match someone else's email.
        return {"success": False, "message": "Username cannot contain '@'"}, 400
    if len(password) < PASSWORD_MIN_LENGTH:
        return {"success": False, "message": f"Password must be at least {PASSWORD_MIN_LENGTH} characters"}, 400

    if UserModel.query.filter_by(email=email).first():
        return {"success": False, "message": "Email already in use"}, 409
    if UserModel.query.filter_by(username=username).first():
        return {"success": False, "message": "Username already in use"}, 409

    user = UserModel(email=email, username=username, password=generate_password_hash(password, method='pbkdf2:sha256'))

    result = add_to_db(user)
    if result.get("error"):
        return {"success": False, "message": "Could not create the account"}, 500

    log(f"User {user.id} ({user.username}) created", level="INFO")
    return {"success": True, "message": "User created successfully", "content": user}, 201


def login(request: Request) -> tuple[dict, int]:
    """Log the user in with their username or email and password."""
    data = get_request_data(request)
    username_or_email = (data.get('username_or_email') or '').strip()
    password = data.get('password') or ''
    remember = bool(data.get('remember'))

    if not (username_or_email and password):
        return {'success': False, 'message': 'Please fill in all fields.'}, 400

    user = get_user_object(username_or_email)
    if not (user and check_password_hash(user.password, password)):
        log(f"Failed login attempt for {username_or_email!r}", level="WARNING")
        return {'success': False, 'message': 'Invalid username / email or password.'}, 401

    return login_user_with_session(user, remember)


def login_user_with_session(user: UserModel, remember: bool = False) -> tuple[dict, int]:
    """Log the user in, with a lasting session if remember is True."""
    session.permanent = remember

    if not login_user(user, remember=remember):
        log(f"Failed to log in user {user.id}", level="ERROR")
        return {'success': False, 'message': 'Login failed due to server error.'}, 500

    log(f"User {user.id} ({user.username}) logged in", level="INFO")
    return {'success': True, 'message': 'Login successful.', 'content': build_user_response(user)}, 200


def logout() -> tuple[dict, int]:
    """Log the current user out."""
    if current_user.is_authenticated:
        log(f"User {current_user.id} logged out", level="INFO")
    logout_user()
    return {"success": True, "message": "Logout successful."}, 200


def get_user_object(user_info: str | int) -> UserModel | None:
    """The user with this id, username or email."""
    if user_info is None or user_info == "":
        return None
    if isinstance(user_info, int):
        return db.session.get(UserModel, user_info)
    return UserModel.query.filter((UserModel.email == user_info) | (UserModel.username == user_info)).first()


def get_user() -> tuple[dict, int]:
    """The logged-in user."""
    user = get_user_object(int(current_user.id))
    if not user:
        return {'success': False, 'message': 'User not found'}, 404
    return {'success': True, 'message': 'User found', 'content': build_user_response(user)}, 200
