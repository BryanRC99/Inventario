"""API de custodias con consultas restringidas al alcance del usuario."""

from django.db.models import Q
from django_filters import rest_framework as filters
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import viewsets

from usuarios.permissions import PermisoPorRol

from .models import Custodia
from .serializers import CustodiaSerializer


class CustodiaFilter(filters.FilterSet):
    fecha_inicio_desde = filters.DateFilter(field_name='fecha_inicio', lookup_expr='gte')
    fecha_inicio_hasta = filters.DateFilter(field_name='fecha_inicio', lookup_expr='lte')
    activa = filters.BooleanFilter(field_name='fecha_fin', lookup_expr='isnull')
    empresa = filters.UUIDFilter(field_name='activo__empresa_id')
    search = filters.CharFilter(method='filtrar_busqueda')

    class Meta:
        model = Custodia
        fields = ['activo', 'persona', 'area', 'tipo']

    def filtrar_busqueda(self, queryset, name, value):
        value = (value or '').strip()
        if not value:
            return queryset
        return queryset.filter(
            Q(activo__nombre__icontains=value)
            | Q(activo__codigo_interno__icontains=value)
            | Q(persona__nombres__icontains=value)
            | Q(persona__apellidos__icontains=value)
            | Q(area__nombre__icontains=value)
        ).distinct()


class CustodiaViewSet(viewsets.ModelViewSet):
    """Administra asignaciones y cierres dentro del alcance permitido por rol."""
    serializer_class = CustodiaSerializer
    permission_classes = [PermisoPorRol]
    filterset_class = CustodiaFilter
    filter_backends = [DjangoFilterBackend]
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    def get_queryset(self):
        from .scoping import custodias_visibles

        base = Custodia.objects.select_related(
            'activo', 'activo__categoria', 'activo__ubicacion', 'persona', 'area'
        )
        queryset = custodias_visibles(self.request.user, base)
        user = self.request.user
        if (user.is_superuser or user.rol == 'admin') and self.action == 'list':
            creador = self.request.query_params.get('creador', 'admin')
            if creador != 'todos':
                queryset = queryset.filter(
                    Q(creado_por__rol='admin')
                    | Q(creado_por__is_superuser=True)
                    | Q(creado_por__isnull=True)
                )
        return queryset

    def perform_create(self, serializer):
        serializer.save(creado_por=self.request.user)
