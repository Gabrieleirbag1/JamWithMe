from flask import Flask, request
from flask_cors import CORS
from flask_login import LoginManager, current_user
from litelogging.litelogging import log
import os

from db import db
from sockets import socketio
from models import UserModel
from auth import register_user, login, logout, get_user
import spotify
from config import SECRET_KEY, ALLOWED_ORIGINS

app = Flask(__name__)
CORS(app, supports_credentials=True, origins=ALLOWED_ORIGINS)
socketio.init_app(app)

# Routes reachable without being logged in (method, path).
PUBLIC_ROUTES = {
    ('GET', '/api'),
    ('GET', '/api/auth'),
    ('POST', '/api/auth/register/'),
    ('POST', '/api/auth/login/'),
    ('GET', '/api/auth/spotify/login'),
    ('GET', '/api/auth/spotify/callback'),
}

def configure_app(db_name: str) -> None:
    """Configure the Flask app with the given database name.

    :param str db_name: The name of the database.

    :return: None
    """
    app.config['SQLALCHEMY_DATABASE_URI'] = f'sqlite:///{db_name}.db'
    app.secret_key = SECRET_KEY

    app.config['SESSION_COOKIE_SAMESITE'] = 'None'
    app.config['SESSION_COOKIE_SECURE'] = True
    # Flask-Login's "remember me" cookie needs the same settings, or it isn't sent from the mobile app.
    app.config['REMEMBER_COOKIE_SAMESITE'] = 'None'
    app.config['REMEMBER_COOKIE_SECURE'] = True

def create_app():
    """Create the Flask app and initialize the database and login manager."""
    db.init_app(app)

    login_manager = LoginManager()
    login_manager.init_app(app)

    @login_manager.user_loader
    def load_user(user_id):
        """Load the user with the given user_id.

        :param str user_id: The user_id.

        :return: The user with the given user_id.
        :rtype: UserModel"""
        return db.session.get(UserModel, int(user_id))

    @app.before_request
    def check_authentication():
        if request.method == 'OPTIONS':
            return
        if (request.method, request.path) in PUBLIC_ROUTES:
            return
        if not current_user.is_authenticated:
            return {"success": False, "message": "Unauthorized access. Please login first."}, 401


############## TEST ENDPOINTS ##############

@app.route("/api")
def api():
  return "JamWithMe API is running!"

############## AUTH ENDPOINTS ##############

@app.route("/api/auth")
def auth():
  return "Auth endpoint is running!"

#### REGISTER ENDPOINTS ####

@app.route('/api/auth/register/', methods=['POST'])
def register_endpoint():
    return register_user(request)

@app.route('/api/auth/account/', methods=['GET'])
def get_user_endpoint():
    return get_user()

### LOGIN ENDPOINTS ###

@app.route('/api/auth/login/', methods=['POST'])
def login_endpoint():
    return login(request)

@app.route('/api/auth/logout/', methods=['POST'])
def logout_endpoint():
    return logout()

### SPOTIFY LOGIN ENDPOINTS ###
# Opened by the browser itself (not by the frontend's HttpClient): each one answers with a redirect.

@app.route('/api/auth/spotify/login', methods=['GET'])
def spotify_login_endpoint():
    return spotify.start_login()

@app.route('/api/auth/spotify/callback', methods=['GET'])
def spotify_callback_endpoint():
    return spotify.handle_callback(request)


def main(db_name: str = "data-local") -> None:
    """Main function to create the app and the database tables.

    :param str db_name: The name of the database.

    :return: None
    """
    configure_app(db_name)
    create_app()
    # No migrations yet: missing tables are created, existing ones are left as they are.
    with app.app_context():
        db.create_all()
    log(f"JamWithMe API ready (database: {db_name})", level="INFO")

if __name__ == '__main__':
    main()
    # Werkzeug's debugger allows remote code execution: opt-in only, never in production.
    debug = os.environ.get('FLASK_DEBUG') == '1'
    socketio.run(
        app,
        host='0.0.0.0',
        port=6767,
        debug=debug,
        allow_unsafe_werkzeug=not debug
    )
