"""Representación y validación de movimientos y mantenimientos."""

from django.db import transaction
from rest_framework import serializers

from .models import Mantenimiento, Movimiento, ReporteMovimiento, UMBRAL_REPORTE_MOVIMIENTOS_GRANDE


class ReporteMovimientoSerializer(serializers.ModelSerializer):
    """Expone el progreso del reporte solo a su solicitante."""

    es_grande = serializers.SerializerMethodField()

    class Meta:
        model = ReporteMovimiento
        fields = ['id', 'formato', 'estado', 'total_registros', 'mensaje_error', 'creado_en', 'vence_en', 'es_grande']
        read_only_fields = fields

    def get_es_grande(self, obj):
        return obj.total_registros >= UMBRAL_REPORTE_MOVIMIENTOS_GRANDE

class MovimientoSerializer(serializers.ModelSerializer):
    activo_nombre = serializers.CharField(source='activo.nombre', read_only=True)
    activo_codigo = serializers.CharField(source='activo.codigo_interno', read_only=True)
    activo_etiqueta_origen = serializers.CharField(source='activo.etiqueta_origen', read_only=True)
    tipo_evento_display = serializers.CharField(source='get_tipo_evento_display', read_only=True)
    usuario_username = serializers.CharField(source='usuario.username', read_only=True, default=None)
    ubicacion_origen_nombre = serializers.CharField(
        source='ubicacion_origen.nombre', read_only=True, default=None
    )
    ubicacion_destino_nombre = serializers.CharField(
        source='ubicacion_destino.nombre', read_only=True, default=None
    )

    class Meta:
        model = Movimiento
        fields = [
            'id',
            'activo',
            'activo_nombre',
            'activo_codigo',
            'activo_etiqueta_origen',
            'tipo_evento',
            'tipo_evento_display',
            'usuario',
            'usuario_username',
            'fecha_hora',
            'ubicacion_origen',
            'ubicacion_origen_nombre',
            'ubicacion_destino',
            'ubicacion_destino_nombre',
            'observaciones',
        ]
        read_only_fields = ['usuario', 'fecha_hora']

    def create(self, validated_data):
        """Asocia el movimiento al usuario autenticado para conservar su autoría."""
        validated_data['usuario'] = self.context['request'].user
        return super().create(validated_data)


class MantenimientoSerializer(serializers.ModelSerializer):
    activo_nombre = serializers.CharField(source='activo.nombre', read_only=True)
    activo_codigo = serializers.CharField(source='activo.codigo_interno', read_only=True)
    activo_etiqueta_origen = serializers.CharField(source='activo.etiqueta_origen', read_only=True)
    proveedor_nombre = serializers.CharField(
        source='proveedor.nombre', read_only=True, default=None
    )

    class Meta:
        model = Mantenimiento
        fields = [
            'id',
            'activo',
            'activo_nombre',
            'activo_codigo',
            'activo_etiqueta_origen',
            'proveedor',
            'proveedor_nombre',
            'fecha',
            'costo',
            'descripcion_problema',
            'repuestos_usados',
            'proxima_fecha_programada',
        ]

    def validate(self, attrs):
        """Valida permiso, costo y fechas sin permitir cambiar datos históricos."""
        from usuarios.alcance import validar_acceso

        activo_val = attrs.get('activo') or (self.instance.activo if self.instance else None)
        if activo_val:
            validar_acceso(self.context['request'].user, activo=activo_val)
        costo = attrs.get('costo', self.instance.costo if self.instance else None)
        if costo is not None and costo < 0:
            raise serializers.ValidationError({'costo': 'El costo no puede ser negativo.'})
        fecha = attrs.get('fecha', self.instance.fecha if self.instance else None)
        proxima = attrs.get(
            'proxima_fecha_programada',
            self.instance.proxima_fecha_programada if self.instance else None,
        )
        if fecha and proxima and proxima < fecha:
            raise serializers.ValidationError({
                'proxima_fecha_programada': 'La fecha del próximo mantenimiento no puede ser anterior a la fecha del mantenimiento.'
            })
        if self.instance and 'activo' in attrs and attrs['activo'].pk != self.instance.activo_id:
            raise serializers.ValidationError({
                'activo': 'No se puede cambiar el activo de un mantenimiento existente; ese dato forma parte de su historial.'
            })
        if self.instance and 'fecha' in attrs and attrs['fecha'] != self.instance.fecha:
            raise serializers.ValidationError({
                'fecha': 'No se puede cambiar la fecha de un mantenimiento existente porque ya está registrada en su historial.'
            })
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        """Guarda el mantenimiento y registra su evento en el historial del activo."""
        from .utils import registrar_movimiento

        mantenimiento = super().create(validated_data)

        registrar_movimiento(
            activo=mantenimiento.activo,
            tipo_evento='mantenimiento',
            usuario=self.context['request'].user,
            observaciones=mantenimiento.descripcion_problema[:200],
        )

        return mantenimiento
