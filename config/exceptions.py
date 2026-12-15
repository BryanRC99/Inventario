"""Conversión de excepciones de la aplicación a respuestas HTTP coherentes."""

from django.db.models import ProtectedError
from rest_framework.response import Response
from rest_framework.views import exception_handler


def manejador_excepciones(exc, context):
    """Normaliza errores conocidos del dominio y delega el resto a DRF.

    Los conflictos de integridad se responden con HTTP 409 para que la interfaz
    pueda explicar que el registro sigue relacionado con otros datos. Las
    validaciones de campos y permisos conservan la respuesta estándar de DRF.
    """
    if isinstance(exc, ProtectedError):
        return Response(
            {'detail': 'No se puede eliminar: tiene registros asociados (historial).'},
            status=409,
        )
    return exception_handler(exc, context)
