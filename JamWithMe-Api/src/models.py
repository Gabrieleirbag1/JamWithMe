from flask_login import UserMixin

from db import db

USERNAME_MAX_LENGTH = 40
EMAIL_MAX_LENGTH = 80


class UserModel(UserMixin, db.Model):
    """User model for the database."""
    __tablename__ = 'users'

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(EMAIL_MAX_LENGTH), unique=True, nullable=False)
    username = db.Column(db.String(USERNAME_MAX_LENGTH), unique=True, nullable=False)
    password = db.Column(db.String(255), nullable=False)
    date_created = db.Column(db.DateTime(timezone=True), server_default=db.func.now())
