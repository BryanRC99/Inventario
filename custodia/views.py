"""API de custodias con consultas restringidas al alcance del usuario."""

from django.db.models import Q
from rest_framework import viewsets

from usuarios.permissions import PermisoPorRol

from .models import Custodia
from .serializers import CustodiaSerializer


class CustodiaViewSet(viewsets.ModelViewSet):
    """Administra asignaciones y cierres dentro del alcance permitido por rol."""
    serializer_class = CustodiaSerializer
    permission_classes = [PermisoPorRol]
    filterset_fields = ['activo', 'persona']
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    def get_queryset(self):
        from .scoping import custodias_visibles

        base = Custodia.objects.select_related(
            'activo', 'activo__categoria', 'activo__ubicacion', 'persona', 'area'
        )
        return custodias_visibles(self.request.user, base)
