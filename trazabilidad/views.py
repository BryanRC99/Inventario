"""API de historial y mantenimiento con filtros por rol y empresa."""

from datetime import datetime, time as day_time, timedelta
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from django.db.models import Q
from django.http import FileResponse
from django_filters import rest_framework as filters
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.filters import SearchFilter
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination

from usuarios.alcance import es_admin, filtrar_por_empresas, ve_todo_en_sus_empresas
from usuarios.permissions import PasswordChangeRequiredPermission, PermisoPorRol

from .models import Mantenimiento, Movimiento, ReporteMovimiento, UMBRAL_REPORTE_MOVIMIENTOS_GRANDE
from .scoping import movimientos_de_sistemas
from .serializers import MantenimientoSerializer, MovimientoSerializer, ReporteMovimientoSerializer


class HistorialPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = None


class PermisoConsultaReporte(PermisoPorRol):
    """Permite solicitar un reporte a los mismos roles que pueden leer movimientos."""

    def has_permission(self, request, view):
        if getattr(view, 'action', None) == 'solicitar_reporte':
            if not request.user or not request.user.is_authenticated:
                return False
            PasswordChangeRequiredPermission().has_permission(request, view)
            return True
        return super().has_permission(request, view)


class RangoFechaFilter(filters.FilterSet):
    fecha_desde = filters.DateFilter(method='filtrar_desde')
    fecha_hasta = filters.DateFilter(method='filtrar_hasta')

    def filtrar_desde(self, queryset, name, value):
        campo = self.Meta.date_field
        if campo == 'fecha_hora':
            limite = timezone.make_aware(datetime.combine(value, day_time.min), timezone.get_current_timezone())
            return queryset.filter(**{f'{campo}__gte': limite})
        return queryset.filter(**{f'{campo}__gte': value})

    def filtrar_hasta(self, queryset, name, value):
        campo = self.Meta.date_field
        if campo == 'fecha_hora':
            limite = timezone.make_aware(datetime.combine(value + timedelta(days=1), day_time.min), timezone.get_current_timezone())
            return queryset.filter(**{f'{campo}__lt': limite})
        return queryset.filter(**{f'{campo}__lte': value})


class MovimientoFilter(RangoFechaFilter):
    activo = filters.UUIDFilter(field_name='activo_id')
    tipo_evento = filters.ChoiceFilter(choices=Movimiento.TipoEvento.choices)
    search = filters.CharFilter(method='filtrar_busqueda', max_length=100)
    creador = filters.CharFilter(method='filtrar_creador', max_length=12)

    CAMPOS_BUSQUEDA = (
        'activo__codigo_interno', 'activo__etiqueta_origen', 'activo__nombre',
        'activo__numero_serie', 'tipo_evento', 'usuario__username', 'observaciones',
        'ubicacion_origen__nombre', 'ubicacion_destino__nombre',
    )

    class Meta:
        model = Movimiento
        fields = ['activo', 'tipo_evento', 'fecha_desde', 'fecha_hasta', 'search', 'creador']
        date_field = 'fecha_hora'

    def __init__(self, *args, **kwargs):
        request = kwargs.get('request')
        data = kwargs.get('data')
        if request and es_admin(request.user) and data is not None and not data.get('creador'):
            data = data.copy()
            data['creador'] = 'admin'
            kwargs['data'] = data
        super().__init__(*args, **kwargs)

    def filtrar_busqueda(self, queryset, name, value):
        value = (value or '').strip()
        if not value:
            return queryset
        for termino in value.split():
            condicion = Q()
            for campo in self.CAMPOS_BUSQUEDA:
                condicion |= Q(**{f'{campo}__icontains': termino})
            queryset = queryset.filter(condicion)
        return queryset

    def filtrar_creador(self, queryset, name, value):
        request = getattr(self, 'request', None)
        user = getattr(request, 'user', None)
        if not user or not es_admin(user):
            raise ValidationError({'creador': ['Solo Sistemas puede cambiar este filtro.']})
        if value == 'todos':
            return queryset
        if value == 'admin':
            return movimientos_de_sistemas(queryset)
        raise ValidationError({'creador': ['El filtro de creador no es válido.']})

    def filter_queryset(self, queryset):
        if not self.is_valid():
            return queryset.none()
        desde = self.form.cleaned_data.get('fecha_desde')
        hasta = self.form.cleaned_data.get('fecha_hasta')
        if desde and hasta and desde > hasta:
            raise ValidationError({'fecha_hasta': ['La fecha final debe ser igual o posterior a la fecha inicial.']})
        return super().filter_queryset(queryset)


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

    q = Q(usuario=user) | Q(activo__creado_por=user)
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
    permission_classes = [PermisoConsultaReporte]
    filterset_class = MovimientoFilter
    filter_backends = [DjangoFilterBackend]
    pagination_class = HistorialPagination

    def get_queryset(self):
        base = Movimiento.objects.select_related(
            'activo', 'usuario', 'ubicacion_origen', 'ubicacion_destino'
        ).order_by('-fecha_hora', '-pk')
        return _filtrar_por_rol(self.request.user, base)

    @action(detail=False, methods=['post'], url_path='reportes')
    def solicitar_reporte(self, request):
        formato = request.data.get('formato')
        if formato not in (ReporteMovimiento.Formato.EXCEL, ReporteMovimiento.Formato.PDF):
            raise ValidationError({'formato': ['Selecciona Excel o PDF para el reporte.']})

        permitidos = {'activo', 'tipo_evento', 'fecha_desde', 'fecha_hasta', 'search', 'creador'}
        desconocidos = set(request.query_params.keys()) - permitidos
        if desconocidos:
            raise ValidationError({campo: ['Este filtro no está disponible para el reporte.'] for campo in sorted(desconocidos)})
        repetidos = [campo for campo in request.query_params if len(request.query_params.getlist(campo)) > 1]
        if repetidos:
            raise ValidationError({campo: ['Usa un solo valor para este filtro.'] for campo in repetidos})

        filtros = MovimientoFilter(
            data=request.query_params,
            queryset=self.get_queryset(),
            request=request,
        )
        if not filtros.is_valid():
            raise ValidationError(filtros.errors)
        cantidad = filtros.qs.count()
        if cantidad == 0:
            raise ValidationError({'detail': 'No hay movimientos que coincidan con los filtros seleccionados.'})

        criterios = {
            clave: request.query_params.getlist(clave)
            for clave in request.query_params
        }
        criterios = {clave: valores if len(valores) > 1 else valores[0] for clave, valores in criterios.items()}
        if es_admin(request.user) and 'creador' not in criterios:
            criterios['creador'] = 'admin'
        with transaction.atomic():
            get_user_model().objects.select_for_update().get(pk=request.user.pk)
            pendientes = ReporteMovimiento.objects.filter(
                solicitado_por=request.user,
                estado__in=[ReporteMovimiento.Estado.PENDIENTE, ReporteMovimiento.Estado.PROCESANDO],
            ).count()
            if pendientes >= 2:
                return Response(
                    {'detail': 'Ya tienes dos reportes en proceso. Espera a que terminen antes de solicitar otro.'},
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )
            reporte = ReporteMovimiento.objects.create(
                solicitado_por=request.user,
                formato=formato,
                filtros=criterios,
                total_registros=cantidad,
                vence_en=timezone.now() + timedelta(hours=24),
            )
        grande = cantidad >= UMBRAL_REPORTE_MOVIMIENTOS_GRANDE
        alcance_texto = (
            'Incluye todos los movimientos visibles para tu usuario. '
            if not criterios else 'Se aplican los filtros seleccionados. '
        )
        mensaje = (
            f'{alcance_texto}El reporte incluye {cantidad:,} movimientos y puede tardar varios minutos. '
            'Puedes seguir usando el sistema; vuelve a Movimientos para consultar el estado y descargarlo.'
            if grande else
            f'{alcance_texto}Se está generando el reporte de {cantidad:,} movimientos. '
            'Puedes seguir usando el sistema y volver a Movimientos para descargarlo cuando esté listo.'
        )
        return Response(
            {
                'id': str(reporte.pk),
                'estado': reporte.estado,
                'formato': reporte.formato,
                'total_registros': reporte.total_registros,
                'es_grande': grande,
                'mensaje': mensaje,
            },
            status=status.HTTP_202_ACCEPTED,
        )


class ReporteMovimientoViewSet(viewsets.ReadOnlyModelViewSet):
    """Estado y descarga privada de reportes solicitados por el usuario autenticado."""
    serializer_class = ReporteMovimientoSerializer
    permission_classes = [IsAuthenticated, PasswordChangeRequiredPermission]
    lookup_value_regex = r'[0-9a-fA-F-]{36}'

    def get_queryset(self):
        return ReporteMovimiento.objects.filter(solicitado_por=self.request.user)

    @action(detail=True, methods=['get'], url_path='descargar')
    def descargar(self, request, pk=None):
        from actas.almacenamiento import almacen_privado

        reporte = self.get_object()
        if reporte.estado != ReporteMovimiento.Estado.LISTO or not reporte.nombre_archivo:
            return Response({'detail': 'El reporte todavía no está listo para descargar.'}, status=status.HTTP_409_CONFLICT)
        if reporte.vence_en <= timezone.now():
            return Response({'detail': 'Este reporte venció. Solicita uno nuevo.'}, status=status.HTTP_410_GONE)
        try:
            archivo = almacen_privado.open(reporte.nombre_archivo, 'rb')
        except (FileNotFoundError, OSError, ValueError):
            raise ValidationError({'detail': 'El archivo del reporte ya no está disponible. Solicita uno nuevo.'})
        extension = 'xlsx' if reporte.formato == ReporteMovimiento.Formato.EXCEL else 'pdf'
        content_type = (
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            if extension == 'xlsx' else 'application/pdf'
        )
        respuesta = FileResponse(
            archivo,
            content_type=content_type,
            as_attachment=True,
            filename=f'reporte_movimientos_{reporte.pk}.{extension}',
        )
        respuesta['Cache-Control'] = 'private, no-store'
        respuesta['X-Content-Type-Options'] = 'nosniff'
        return respuesta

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

