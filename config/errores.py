"""Respuestas JSON genéricas para errores de rutas y fallos internos."""

from django.http import JsonResponse


# Devuelve errores coherentes para rutas del sitio y de la API cuando Django no encuentra vista.
def error_404(request, exception=None):
    """Rutas inexistentes: siempre JSON, para que el frontend pueda mostrar un mensaje claro."""
    return JsonResponse({'detail': 'El recurso solicitado no existe.'}, status=404)


# Evita filtrar trazas o detalles internos cuando ocurre una excepción no controlada en producción.
def error_500(request):
    """Error interno: JSON genérico, sin detalles técnicos."""
    return JsonResponse(
        {'detail': 'Ocurrió un error interno del servidor. Intenta nuevamente en unos momentos.'},
        status=500,
    )
