import os
from .base import *

DEBUG = False

ALLOWED_HOSTS = os.environ['ALLOWED_HOSTS'].split(',')

CORS_ALLOWED_ORIGINS = os.environ['CORS_ALLOWED_ORIGINS'].split(',')

# Behind a TLS-terminating proxy (Render, Heroku, any ALB) the request reaches
# Django over plain HTTP, so SECURE_SSL_REDIRECT would redirect forever unless
# the proxy's scheme header is honored. Reading it here rather than trusting
# the WSGI server's own forwarded-IP allowlist keeps this portable across hosts.
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
SECURE_SSL_REDIRECT = True
SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
