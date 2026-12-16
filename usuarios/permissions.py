"""Permisos DRF que aplican los roles del sistema a cada endpoint."""

from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import SAFE_METHODS, BasePermission


class PasswordChangeRequiredPermission(BasePermission):
    """Limita cuentas con contraseña temporal a perfil y cambio de contraseña."""

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated or not user.requiere_cambio_password:
            return True

        ruta = request.path_info.rstrip('/')
        puede_consultar_perfil = ruta == '/api/auth/me' and request.method == 'GET'
        puede_cambiar_password = ruta == '/api/auth/cambiar-password' and request.method == 'POST'
        if puede_consultar_perfil or puede_cambiar_password:
            return True

        raise PermissionDenied({
            'code': 'password_change_required',
            'detail': 'Debes cambiar tu contraseña temporal antes de continuar.',
        })


class PermisoPorRol(BasePermission):
    """
    Regla única para todos los módulos CRUD del sistema:
    - Lectura (GET, HEAD, OPTIONS): cualquier usuario autenticado.
    - Crear/editar (POST, PUT, PATCH): Admin y Operador.
    - Borrar (DELETE): solo Admin (o superusuario de Django).
    """
    
    def has_permission(self, request, view):
        """Permite lectura autenticada, escritura a operadores/admin y borrado solo admin."""
        user = request.user
        if not user or not user.is_authenticated:
            return False
        PasswordChangeRequiredPermission().has_permission(request, view)

        if request.method in SAFE_METHODS:
            return True

        if request.method == 'DELETE':
            return user.is_superuser or user.rol == 'admin'

        # POST, PUT, PATCH
        return user.is_superuser or user.rol in ('admin', 'operador')

class SoloAdmin(BasePermission):
    """
    Restringe el acceso completo (incluida la lectura) solo a Admin
    o superusuario. Se usa para el módulo de gestión de Usuarios,
    donde ni siquiera un Operador debería poder ver la lista completa.
    """

    def has_permission(self, request, view):
        """Bloquea toda consulta del módulo para cualquier rol distinto de administración."""
        user = request.user
        if not user or not user.is_authenticated:
            return False
        PasswordChangeRequiredPermission().has_permission(request, view)
        return user.is_superuser or user.rol == 'admin'

class LecturaTodosEscribeAdmin(BasePermission):
    """
    Cualquier usuario autenticado puede leer (para llenar selects de
    formularios, por ejemplo el de Área en Persona/Usuario), pero solo
    Admin puede crear, editar o borrar.
    """

    def has_permission(self, request, view):
        """Permite lectura autenticada y reserva todas las escrituras a administración."""
        user = request.user
        if not user or not user.is_authenticated:
            return False
        PasswordChangeRequiredPermission().has_permission(request, view)

        if request.method in SAFE_METHODS:
            return True

        return user.is_superuser or user.rol == 'admin'


class PermisoPorRolSinConsulta(PermisoPorRol):
    """Igual que PermisoPorRol, pero el rol 'consulta' no puede ni leer."""
    def has_permission(self, request, view):
        """Aplica los permisos CRUD y excluye expresamente al rol de consulta."""
        if not super().has_permission(request, view):
            return False
        user = request.user
        return user.is_superuser or user.rol != 'consulta'


class LecturaStaffEscribeAdmin(LecturaTodosEscribeAdmin):
    def has_permission(self, request, view):
        """Permite lectura a usuarios internos, pero no a cuentas de consulta."""
        if not super().has_permission(request, view):
            return False
        user = request.user
        return user.is_superuser or user.rol != 'consulta'
