import pytest
from werkzeug.security import generate_password_hash

import app as app_module
from db import db
from models import UserModel

PASSWORD = "password123"


@pytest.fixture(scope="session")
def app(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("jamwithme")
    app_module.configure_app("pytest-unused")
    flask_app = app_module.app
    flask_app.config.update(
        TESTING=True,
        SQLALCHEMY_DATABASE_URI=f"sqlite:///{tmp / 'test.db'}",
    )
    app_module.create_app()
    return flask_app


@pytest.fixture(autouse=True)
def database(app):
    """Fresh empty schema for every test."""
    with app.app_context():
        db.session.remove()
        db.drop_all()
        db.create_all()
    yield
    with app.app_context():
        db.session.remove()


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def user(app):
    """An existing account: username "jo", email "jo@example.com", password PASSWORD."""
    with app.app_context():
        user = UserModel(username="jo", email="jo@example.com",
                         password=generate_password_hash(PASSWORD, method="pbkdf2:sha256"))
        db.session.add(user)
        db.session.commit()
        return user.id


def register_payload(**overrides) -> dict:
    payload = {
        "username": "amy",
        "email": "amy@example.com",
        "password": PASSWORD,
        "confirm_password": PASSWORD,
    }
    payload.update(overrides)
    return payload
