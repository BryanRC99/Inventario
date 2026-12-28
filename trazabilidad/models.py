"""Modelos de movimientos de activos y mantenimientos técnicos."""

import uuid

from django.conf import settings
from django.db import models

UMBRAL_REPORTE_MOVIMIENTOS_GRANDE = 5000


class Movimiento(models.Model):
    """Historial cronológico de cambios de ubicación, estado y asignación."""
    class TipoEvento(models.TextChoices):
        CREACION = 'creacion', 'Creación'
        ASIGNACION = 'asignacion', 'Asignación'
        DEVOLUCION = 'devolucion', 'Devolución'
        TRASLADO = 'traslado', 'Traslado'
        MANTENIMIENTO = 'mantenimiento', 'Mantenimiento'
        BAJA = 'baja', 'Baja'
        CAMBIO_ESTADO = 'cambio_estado', 'Cambio de estado'
        CAMBIO_EMPRESA = 'cambio_empresa', 'Cambio de empresa'
        ESCANEO_VALIDACION = 'escaneo_validacion', 'Escaneo de validación'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    activo = models.ForeignKey(
        'inventario.Activo', on_delete=models.PROTECT, related_name='movimientos'
    )
    tipo_evento = models.CharField(max_length=30, choices=TipoEvento.choices)
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,  # Se mantiene SET_NULL
        null=True,
        blank=True,
        related_name='movimientos_registrados',
    )
    fecha_hora = models.DateTimeField(auto_now_add=True)
    ubicacion_origen = models.ForeignKey(
        'inventario.Ubicacion',
        on_delete=models.PROTECT,  # Cambiado a PROTECT
        null=True,
        blank=True,
        related_name='movimientos_como_origen',
    )
    ubicacion_destino = models.ForeignKey(
        'inventario.Ubicacion',
        on_delete=models.PROTECT,  # Cambiado a PROTECT
        null=True,
        blank=True,
        related_name='movimientos_como_destino',
    )
    observaciones = models.TextField(blank=True)

    class Meta:
        ordering = ['-fecha_hora']
        indexes = [models.Index(fields=['-fecha_hora'], name='mov_fecha_hora_desc_idx')]
        verbose_name = 'Movimiento'
        verbose_name_plural = 'Movimientos'

    def __str__(self):
        return f'{self.get_tipo_evento_display()} - {self.activo.codigo_interno}'


class Mantenimiento(models.Model):
    """Servicio técnico asociado a un activo, con costo, fechas y responsable."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    activo = models.ForeignKey(
        'inventario.Activo', on_delete=models.PROTECT, related_name='mantenimientos'
    )
    proveedor = models.ForeignKey(
        'proveedores.Proveedor',
        on_delete=models.PROTECT,  # Cambiado a PROTECT
        null=True,
        blank=True,
        related_name='mantenimientos',
    )
    fecha = models.DateField()
    costo = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    descripcion_problema = models.TextField()
    repuestos_usados = models.TextField(blank=True)
    proxima_fecha_programada = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ['-fecha']
        verbose_name = 'Mantenimiento'
        verbose_name_plural = 'Mantenimientos'

    def __str__(self):
        return f'{self.activo.codigo_interno} - {self.fecha}'


class ReporteMovimiento(models.Model):
    """Solicitud durable de un reporte de movimientos generado en segundo plano."""

    class Formato(models.TextChoices):
        EXCEL = 'excel', 'Excel'
        PDF = 'pdf', 'PDF'

    class Estado(models.TextChoices):
        PENDIENTE = 'pendiente', 'Pendiente'
        PROCESANDO = 'procesando', 'Procesando'
        LISTO = 'listo', 'Listo'
        ERROR = 'error', 'Error'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    solicitado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='reportes_movimientos',
    )
    formato = models.CharField(max_length=10, choices=Formato.choices)
    filtros = models.JSONField(default=dict)
    estado = models.CharField(
        max_length=12,
        choices=Estado.choices,
        default=Estado.PENDIENTE,
    )
    total_registros = models.PositiveIntegerField(default=0)
    nombre_archivo = models.CharField(max_length=255, blank=True)
    mensaje_error = models.CharField(max_length=500, blank=True)
    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)
    vence_en = models.DateTimeField()

    class Meta:
        ordering = ['-creado_en']
        indexes = [models.Index(fields=['estado', 'creado_en'])]
        verbose_name = 'Reporte de movimientos'
        verbose_name_plural = 'Reportes de movimientos'

    def __str__(self):
        return f'Reporte {self.formato} de movimientos ({self.estado})'
