"""Enrutamiento principal del backend: conecta autenticación y módulos de la API."""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import HttpResponseNotFound
from django.urls import path, include

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/auth/', include('usuarios.urls')),
    path('api/inventario/', include('inventario.urls')),
    path('api/proveedores/', include('proveedores.urls')),
    path('api/personas/', include('personas.urls')),
    path('api/custodia/', include('custodia.urls')),
    path('api/actas/', include('actas.urls')),
    path('api/trazabilidad/', include('trazabilidad.urls')),
    path('api/areas/', include('areas.urls')),  
    path('api/auditoria/', include('auditoria.urls')),
    path('api/empresas/', include('empresas.urls')),
]

if settings.DEBUG:
    urlpatterns += [
        path('media/actas/<path:ruta>', lambda request, ruta: HttpResponseNotFound()),
    ]
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
handler404 = 'config.errores.error_404'
handler500 = 'config.errores.error_500'
