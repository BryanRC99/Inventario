"""API de historial y mantenimiento con filtros por rol y empresa."""

from django.db.models import Q
from django_filters import rest_framework as filters
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import viewsets
from rest_framework.filters import SearchFilter
from rest_framework.pagination import PageNumberPagination

from usuarios.alcance import filtrar_por_empresas, ve_todo_en_sus_empresas
from usuarios.permissions import PermisoPorRol

from .models import Mantenimiento, Movimiento
from .serializers import MantenimientoSerializer, MovimientoSerializer


class HistorialPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = None


class RangoFechaFilter(filters.FilterSet):
    fecha_desde = filters.DateFilter(method='filtrar_desde')
    fecha_hasta = filters.DateFilter(method='filtrar_hasta')

    def filtrar_desde(self, queryset, name, value):
        campo = self.Meta.date_field
        if campo == 'fecha_hora':
            return queryset.filter(**{f'{campo}__date__gte': value})
        return queryset.filter(**{f'{campo}__gte': value})

    def filtrar_hasta(self, queryset, name, value):
        campo = self.Meta.date_field
        if campo == 'fecha_hora':
            return queryset.filter(**{f'{campo}__date__lte': value})
        return queryset.filter(**{f'{campo}__lte': value})


class MovimientoFilter(RangoFechaFilter):
    activo = filters.UUIDFilter(field_name='activo_id')
    tipo_evento = filters.ChoiceFilter(choices=Movimiento.TipoEvento.choices)

    class Meta:
        model = Movimiento
        fields = ['activo', 'tipo_evento', 'fecha_desde', 'fecha_hasta']
        date_field = 'fecha_hora'


class MantenimientoFilter(RangoFechaFilter):
    activo = filters.UUIDFilter(field_name='activo_id')
    proveedor = filters.UUIDFilter(field_name='proveedor_id')

    class Meta:
        model = Mantenimiento
        fields = ['activo', 'proveedor', 'fecha_desde', 'fecha_hasta']
        date_field = 'fecha'

def _filtrar_por_rol(user, base):
    if user.is_superuser or user.rol == 'admin':
        return base.all()

    base = filtrar_por_empresas(user, base, 'activo__empresa')

    if user.rol == 'consulta':
        persona = getattr(user, 'persona_vinculada', None)
        if not persona:
            return base.none()
        return base.filter(
            activo__custodias__persona=persona,
            activo__custodias__fecha_fin__isnull=True,
        ).distinct()

    if ve_todo_en_sus_empresas(user):
        return base

    q = Q(activo__creado_por=user)
    if user.area_id:
        q |= (
            Q(activo__area_creador_id=user.area_id)
            | Q(activo__custodias__area_id=user.area_id)
            | Q(activo__custodias__persona__area_id=user.area_id)
        )
    return base.filter(q).distinct()


class MovimientoViewSet(viewsets.ReadOnlyModelViewSet):
    """Consulta movimientos históricos según el acceso del usuario a cada activo."""
    serializer_class = MovimientoSerializer
    permission_classes = [PermisoPorRol]
    filterset_class = MovimientoFilter
    filter_backends = [DjangoFilterBackend, SearchFilter]
    search_fields = [
        'activo__codigo_interno', 'activo__etiqueta_origen', 'activo__nombre',
        'activo__numero_serie', 'tipo_evento', 'usuario__username', 'observaciones',
        'ubicacion_origen__nombre', 'ubicacion_destino__nombre',
    ]
    pagination_class = HistorialPagination

    def get_queryset(self):
        base = Movimiento.objects.select_related(
            'activo', 'usuario', 'ubicacion_origen', 'ubicacion_destino'
        ).order_by('-fecha_hora', '-pk')
        return _filtrar_por_rol(self.request.user, base)



class MantenimientoViewSet(viewsets.ModelViewSet):
    """Registra y consulta mantenimientos dentro del alcance del activo."""
    serializer_class = MantenimientoSerializer
    permission_classes = [PermisoPorRol]
    filterset_class = MantenimientoFilter
    filter_backends = [DjangoFilterBackend, SearchFilter]
    search_fields = [
        'activo__codigo_interno', 'activo__etiqueta_origen', 'activo__nombre',
        'activo__numero_serie', 'activo__marca', 'activo__modelo',
        'descripcion_problema', 'repuestos_usados', 'proveedor__nombre',
    ]
    pagination_class = HistorialPagination
    http_method_names = ['get', 'post', 'put', 'patch', 'head', 'options']

    def get_queryset(self):
        base = Mantenimiento.objects.select_related('activo', 'proveedor').order_by('-fecha', '-pk')
        return _filtrar_por_rol(self.request.user, base)

