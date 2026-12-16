"""Autenticación JWT con invalidación inmediata de sesiones anteriores."""

from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication


class VersionedJWTAuthentication(JWTAuthentication):
    """Compara la versión del token con la versión actual de seguridad del usuario."""

    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        # Los tokens anteriores a esta función se consideran versión inicial.
        if validated_token.get('auth_version', 1) != user.auth_version:
            raise AuthenticationFailed(
                'La contraseña cambió. Inicia sesión nuevamente.',
                code='token_revoked',
            )
        return user
