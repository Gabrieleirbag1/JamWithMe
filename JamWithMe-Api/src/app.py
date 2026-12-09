from flask import Flask
from sockets import socketio
from litelogging.litelogging import log
import os

from db import db
from config import SECRET_KEY

app = Flask(__name__)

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


############## TEST ENDPOINTS ##############

@app.route("/api")
def api():
  return "JamWithMe API is running!"

############## AUTH ENDPOINTS ##############

@app.route("/api/auth")
def auth():
  return "Auth endpoint is running!"


def main(db_name: str = "data-local") -> None:
    """Main function to create the app and check the database schema."
    
    :param str db_name: The name of the database.

    :return: None
    """
    configure_app(db_name)
    create_app()
    # The schema is owned by the migrations (python src/manage.py migrate), never by db.create_all().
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