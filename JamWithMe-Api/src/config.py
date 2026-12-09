import os
from litelogging.litelogging import log

def load_secret_var(var_name: str, secrets_path: str, default: str = None) -> str:
    """Load a secret variable from the appropriate secrets file.
    
    :param str var_name: The name of the secret variable.
    :param str default: The default value if the variable is not found.

    :return: The value of the secret variable.
    :rtype: str
    """
    if os.path.exists(secrets_path):
        log(f"Found .{var_name.lower()}.secrets file, loading {var_name} from it.", level="DEBUG")
        with open(secrets_path, 'r') as f:
            for line in f:
                if line.startswith(f'{var_name}='):
                    return line.strip().split('=', 1)[1]
    return default

auth_secrets_path = os.path.join(os.path.dirname(__file__), '.auth.secrets')
SECRET_KEY = load_secret_var('SECRET_KEY', auth_secrets_path)

if not SECRET_KEY:
    SECRET_KEY = os.urandom(32).hex()
    log("Generated new secret key.", level="DEBUG")
    with open(auth_secrets_path, 'w') as f:
        f.write(f'SECRET_KEY={SECRET_KEY}')

# The Angular app. In development it runs on 127.0.0.1, not localhost: Spotify only accepts a
# 127.0.0.1 redirect URI, and the session cookie is set on that host.
FRONTEND_URL = os.environ.get('FRONTEND_URL', 'http://127.0.0.1:4200')

# Frontends allowed to call the API with the session cookie.
ALLOWED_ORIGINS = [
    FRONTEND_URL,
]

# Spotify login: create an app at https://developer.spotify.com/dashboard, register SPOTIFY_REDIRECT_URI
# there, and put its credentials in src/.spotify.secrets (SPOTIFY_CLIENT_ID=... and SPOTIFY_CLIENT_SECRET=...).
spotify_secrets_path = os.path.join(os.path.dirname(__file__), '.spotify.secrets')
SPOTIFY_CLIENT_ID = load_secret_var('SPOTIFY_CLIENT_ID', spotify_secrets_path)
SPOTIFY_CLIENT_SECRET = load_secret_var('SPOTIFY_CLIENT_SECRET', spotify_secrets_path)
SPOTIFY_REDIRECT_URI = os.environ.get('SPOTIFY_REDIRECT_URI', 'http://127.0.0.1:6767/api/auth/spotify/callback')
