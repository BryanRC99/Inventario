"""API de inicio de sesión, perfil, cierre y administración de usuarios."""

from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.status import HTTP_429_TOO_MANY_REQUESTS, HTTP_503_SERVICE_UNAVAILABLE
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from django.db import transaction

from .models import Usuario
from .permissions import PasswordChangeRequiredPermission, SoloAdmin
from .serializers import (
    CambiarPasswordSerializer,
    CustomTokenObtainPairSerializer,
    PerfilSerializer,
    UsuarioCreateSerializer,
    UsuarioListaSerializer,
    UsuarioSerializer,
    CustomTokenRefreshSerializer,
)


class CustomTokenObtainPairView(TokenObtainPairView):
    """Autentica cuentas con bloqueo temporal tras intentos fallidos repetidos."""
    serializer_class = CustomTokenObtainPairSerializer

    def post(self, request, *args, **kwargs):
        from django_redis.exceptions import ConnectionInterrupted

        from .limitador_login import bloqueo_restante

        try:
            espera = bloqueo_restante(request)
        except ConnectionInterrupted:
            return Response(
                {'detail': 'El servicio de inicio de sesión no está disponible temporalmente.'},
                status=HTTP_503_SERVICE_UNAVAILABLE,
            )
        if espera:
            respuesta = Response(
                {'detail': 'Demasiados intentos fallidos. Intenta nuevamente en unos minutos.'},
                status=HTTP_429_TOO_MANY_REQUESTS,
            )
            respuesta['Retry-After'] = str(espera)
            return respuesta
        try:
            return super().post(request, *args, **kwargs)
        except ConnectionInterrupted:
            return Response(
                {'detail': 'El servicio de inicio de sesión no está disponible temporalmente.'},
                status=HTTP_503_SERVICE_UNAVAILABLE,
            )


class CustomTokenRefreshView(TokenRefreshView):
    """Renueva tokens solo si no fueron invalidados por cambio de contraseña."""
    serializer_class = CustomTokenRefreshSerializer


class MeView(APIView):
    """
    GET   /api/auth/me/  -> perfil del usuario autenticado
    PATCH /api/auth/me/  -> edita SU PROPIO nombre/apellido/email
    """
    permission_classes = [IsAuthenticated, PasswordChangeRequiredPermission]

    def get(self, request):
        serializer = UsuarioSerializer(request.user)
        return Response(serializer.data)

    def patch(self, request):
        serializer = PerfilSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class CambiarPasswordView(APIView):
    """POST /api/auth/cambiar-password/ -> { password_actual, password_nueva }"""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CambiarPasswordSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)

        request.user.set_password(serializer.validated_data['password_nueva'])
        request.user.requiere_cambio_password = False
        request.user.auth_version += 1
        request.user.save(update_fields=['password', 'requiere_cambio_password', 'auth_version'])

        from auditoria.utils import registrar_auditoria

        registrar_auditoria(
            accion='cambio_password',
            modelo='Usuario',
            objeto_id=request.user.id,
            objeto_repr=request.user.username,
            usuario=request.user,
        )

        return Response(
            {'detail': 'Contraseña actualizada. Inicia sesión con tu nueva contraseña.'},
            status=status.HTTP_200_OK,
        )


class UsuarioViewSet(viewsets.ModelViewSet):
    """Administra cuentas y permisos de usuario; solo accesible a administración."""
    queryset = Usuario.objects.all().order_by('username')
    permission_classes = [SoloAdmin]
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    def get_serializer_class(self):
        if self.action == 'create':
            return UsuarioCreateSerializer
        return UsuarioListaSerializer

    @action(detail=True, methods=['post'], url_path='restablecer-password')
    @transaction.atomic
    def restablecer_password(self, request, pk=None):
        """Genera una clave temporal visible una vez y obliga a cambiarla al entrar."""
        from rest_framework.exceptions import ValidationError

        from auditoria.utils import registrar_auditoria
        from .utils import generar_password_aleatoria

        usuario_visible = self.get_object()
        usuario = Usuario.objects.select_for_update().get(pk=usuario_visible.pk)
        if usuario.pk == request.user.pk:
            raise ValidationError({'detail': 'Para cambiar tu propia contraseña usa la opción de perfil.'})
        if not usuario.is_active:
            raise ValidationError({'detail': 'Activa la cuenta antes de restablecer su contraseña.'})

        password_temporal = generar_password_aleatoria(longitud=16)
        usuario.set_password(password_temporal)
        usuario.requiere_cambio_password = True
        usuario.auth_version += 1
        usuario.save(update_fields=['password', 'requiere_cambio_password', 'auth_version'])
        registrar_auditoria(
            accion='restablecer_password',
            modelo='Usuario',
            objeto_id=usuario.id,
            objeto_repr=usuario.username,
            usuario=request.user,
        )
        return Response(
            {'password_temporal': password_temporal},
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    """Revoca el token de renovación y registra el cierre de sesión."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        from rest_framework_simplejwt.exceptions import TokenError
        from rest_framework_simplejwt.tokens import RefreshToken

        from auditoria.utils import registrar_auditoria

        refresh_value = request.data.get('refresh')
        if not refresh_value:
            return Response({'detail': 'Sesión cerrada.'})

        try:
            refresh = RefreshToken(refresh_value)
            usuario = Usuario.objects.filter(pk=refresh['user_id']).first()
            refresh.blacklist()
        except (TokenError, TypeError, ValueError):
            return Response({'detail': 'Sesión cerrada.'})

        if usuario:
            registrar_auditoria(
                accion='logout',
                modelo='Usuario',
                objeto_id=usuario.id,
                objeto_repr=usuario.username,
                usuario=usuario,
            )
        return Response({'detail': 'Sesión cerrada.'})
