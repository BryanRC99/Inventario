"""Modelos de categorías, ubicaciones y activos del inventario."""

import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower


class Categoria(models.Model):
    """Tipo de activo propiedad de un área; su prefijo determina el código interno."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    nombre = models.CharField(max_length=100)
    area = models.ForeignKey(
        'areas.Area', on_delete=models.PROTECT, related_name='categorias'
    )
    prefijo = models.CharField(
        max_length=5,
        unique=True,
        help_text='Prefijo para códigos de activo de esta categoría, ej. "LAP" genera LAP-001, LAP-002...',
    )
    requiere_custodio_unico = models.BooleanField(
        default=True,
        help_text='Si está desactivado, este tipo de activo puede tener varios custodios a la vez (ej. proyector de sala).',
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['area', 'nombre'], name='uniq_categoria_nombre_area'),
        ]
        ordering = ['nombre']
        verbose_name = 'Categoría'
        verbose_name_plural = 'Categorías'

    def __str__(self):
        return self.nombre


class Ubicacion(models.Model):
    """Ubicación física que puede formar parte de una jerarquía de sedes y oficinas."""
    class Tipo(models.TextChoices):
        SEDE = 'sede', 'Sede'
        PISO = 'piso', 'Piso'
        OFICINA = 'oficina', 'Oficina'
        BODEGA = 'bodega', 'Bodega'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    nombre = models.CharField(max_length=150)
    tipo = models.CharField(max_length=20, choices=Tipo.choices)
    ubicacion_padre = models.ForeignKey(
        'self',
        null=True,
        blank=True,
        on_delete=models.PROTECT,  # Cambiado a PROTECT
        related_name='sub_ubicaciones',
        help_text='Ej. una oficina pertenece a un piso, un piso pertenece a una sede.',
    )

    class Meta:
        ordering = ['nombre']
        verbose_name = 'Ubicación'
        verbose_name_plural = 'Ubicaciones'

    def __str__(self):
        return self.nombre


class Activo(models.Model):
    """Registro maestro de un equipo y su estado actual dentro del inventario."""
    class Estado(models.TextChoices):
        ACTIVO = 'activo', 'Activo'
        EN_MANTENIMIENTO = 'en_mantenimiento', 'En mantenimiento'
        DADO_DE_BAJA = 'dado_de_baja', 'Dado de baja'
        EXTRAVIADO = 'extraviado', 'Extraviado'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    codigo_interno = models.CharField(max_length=30, unique=True)
    etiqueta_origen = models.CharField(max_length=100, blank=True)
    categoria = models.ForeignKey(Categoria, on_delete=models.PROTECT, related_name='activos')
    nombre = models.CharField(max_length=150)
    numero_serie = models.CharField(max_length=100, blank=True)
    marca = models.CharField(max_length=100, blank=True)
    modelo = models.CharField(max_length=100, blank=True)
    color = models.CharField(max_length=80, blank=True)
    fecha_adquisicion = models.DateField(null=True, blank=True)
    valor_adquisicion = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    proveedor = models.ForeignKey(
        'proveedores.Proveedor',
        on_delete=models.PROTECT,  # Cambiado a PROTECT
        null=True,
        blank=True,
        related_name='activos',
    )
    fecha_fin_garantia = models.DateField(null=True, blank=True)
    estado = models.CharField(max_length=20, choices=Estado.choices, default=Estado.ACTIVO)
    motivo_baja = models.CharField(max_length=255, blank=True)
    fecha_baja = models.DateField(null=True, blank=True)
    area_creador = models.ForeignKey(
        'areas.Area',
        on_delete=models.PROTECT,  # Cambiado a PROTECT
        null=True,
        blank=True,
        related_name='activos',
        help_text='Área del usuario que creó este activo. Todos los de esa área pueden verlo.',
    )
    empresa = models.ForeignKey(
        'empresas.Empresa',
        on_delete=models.PROTECT,  # Cambiado a PROTECT
        null=True,
        blank=True,
        related_name='activos',
        help_text='Empresa a la que pertenece este activo. Se asigna automáticamente según la empresa del usuario que lo crea.',
    )
    ubicacion = models.ForeignKey(Ubicacion, on_delete=models.PROTECT, related_name='activos')
    especificaciones = models.JSONField(null=True, blank=True)
    creado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,  # Este se mantiene igual según las instrucciones
        null=True,
        blank=True,
        related_name='activos_creados',
    )
    fecha_creacion = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-fecha_creacion']
        verbose_name = 'Activo'
        verbose_name_plural = 'Activos'
        constraints = [
            models.UniqueConstraint(
                Lower('etiqueta_origen'),
                condition=~Q(etiqueta_origen=''),
                name='uniq_activo_etiqueta_origen_ci',
            ),
        ]

    def __str__(self):
        return f'{self.codigo_interno} - {self.nombre}'

    @property
    def codigo_etiqueta(self):
        return self.etiqueta_origen or self.codigo_interno
