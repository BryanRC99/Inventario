"""Validación de activos y aplicación de reglas de integridad del inventario."""

import re
from decimal import Decimal

from django.db import transaction
from rest_framework import serializers

from usuarios.alcance import empresas_ids, resolver_empresa_para_crear

from .models import Activo, Categoria, Ubicacion


class CategoriaSerializer(serializers.ModelSerializer):
    """Crea y edita categorías sin permitir cambiar el área propietaria."""
    area_nombre = serializers.CharField(source='area.nombre', read_only=True)

    class Meta:
        model = Categoria
        fields = ['id', 'nombre', 'prefijo', 'requiere_custodio_unico', 'area', 'area_nombre']
        read_only_fields = ['area']

    def validate(self, attrs):
        user = self.context['request'].user
        if not user.area_id:
            raise serializers.ValidationError({
                'area': 'Tu usuario no tiene un área asignada. Pide a un administrador que la configure.'
            })
        return attrs

    def create(self, validated_data):
        validated_data['area_id'] = self.context['request'].user.area_id
        return super().create(validated_data)

    def validate_prefijo(self, value):
        return value.strip().upper()

    def validate_nombre(self, value):
        value = value.strip()
        existentes = Categoria.objects.filter(area_id=self.context['request'].user.area_id, nombre=value)
        if self.instance is not None:
            existentes = existentes.exclude(pk=self.instance.pk)
        if existentes.exists():
            raise serializers.ValidationError('Ya existe una categoría con ese nombre en tu área.')
        return value


class UbicacionSerializer(serializers.ModelSerializer):
    ubicacion_padre_nombre = serializers.CharField(
        source='ubicacion_padre.nombre', read_only=True, default=None
    )

    class Meta:
        model = Ubicacion
        fields = ['id', 'nombre', 'tipo', 'ubicacion_padre', 'ubicacion_padre_nombre']

    def validate_ubicacion_padre(self, value):
        if self.instance and value and value.id == self.instance.id:
            raise serializers.ValidationError('Una ubicación no puede ser su propio padre.')
        return value


class ActivoSerializer(serializers.ModelSerializer):
    """Valida activos y registra sus cambios con las reglas del inventario."""
    motivo_cambio_estado = serializers.CharField(write_only=True, required=False, allow_blank=True, max_length=255)
    categoria_nombre = serializers.CharField(source='categoria.nombre', read_only=True)
    categoria_requiere_custodio_unico = serializers.BooleanField(
        source='categoria.requiere_custodio_unico', read_only=True
    )
    ubicacion_nombre = serializers.CharField(source='ubicacion.nombre', read_only=True)
    proveedor_nombre = serializers.CharField(
        source='proveedor.nombre', read_only=True, default=None
    )
    area_creador_nombre = serializers.CharField(
        source='area_creador.nombre', read_only=True, default=None
    )
    empresa_nombre = serializers.CharField(source='empresa.nombre', read_only=True, default=None)
    estado_display = serializers.CharField(source='get_estado_display', read_only=True)

    class Meta:
        model = Activo
        fields = [
            'id',
            'codigo_interno',
            'etiqueta_origen',
            'categoria',
            'categoria_nombre',
            'categoria_requiere_custodio_unico',
            'nombre',
            'numero_serie',
            'marca',
            'modelo',
            'color',
            'fecha_adquisicion',
            'valor_adquisicion',
            'proveedor',
            'proveedor_nombre',
            'fecha_fin_garantia',
            'estado',
            'estado_display',
            'motivo_baja',
            'fecha_baja',
            'ubicacion',
            'ubicacion_nombre',
            'especificaciones',
            'area_creador',
            'area_creador_nombre',
            'empresa',
            'empresa_nombre',
            'creado_por',
            'fecha_creacion',
            'motivo_cambio_estado',
        ]
        read_only_fields = [
            'codigo_interno',
            'creado_por',
            'fecha_creacion',
            'motivo_baja',
            'fecha_baja',
            'area_creador',
        ]
        extra_kwargs = {'valor_adquisicion': {'min_value': Decimal('0')}}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if user and user.is_authenticated:
            categorias = Categoria.objects.filter(area_id=user.area_id) if user.area_id else Categoria.objects.none()
            # En edición, conserva el valor actual aunque el activo esté visible para
            # otra área; la categoría no se puede cambiar una vez creado el activo.
            if self.instance is not None and hasattr(self.instance, 'categoria_id'):
                categorias = categorias | Categoria.objects.filter(pk=self.instance.categoria_id)
            self.fields['categoria'].queryset = categorias

    # ------------------------------------------------------------------
    # Reglas de integridad. El estado "dado de baja", el cambio de ubicación y la
    # categoría no son campos libres: tienen su propio flujo para que el historial
    # (movimientos, custodias, etiquetas) siempre cuadre con la realidad.
    # ------------------------------------------------------------------
    def validate_estado(self, value):
        ya_de_baja = self.instance is not None and self.instance.estado == Activo.Estado.DADO_DE_BAJA
        if value == Activo.Estado.DADO_DE_BAJA and not ya_de_baja:
            raise serializers.ValidationError(
                'Para dar de baja un activo usa la opción "Dar de baja": así se registra el motivo '
                'y se cierran sus custodias.'
            )
        return value

    def validate_numero_serie(self, value):
        value = (value or '').strip()
        if not value:
            return value
        if self.instance is not None and self.instance.numero_serie.lower() == value.lower():
            return value  # sin cambios: no se vuelve a comprobar
        repetido = Activo.objects.filter(numero_serie__iexact=value)
        if self.instance is not None:
            repetido = repetido.exclude(pk=self.instance.pk)
        if repetido.exists():
            raise serializers.ValidationError('Ya existe un activo con ese número de serie.')
        return value

    def validate_etiqueta_origen(self, value):
        value = (value or '').strip()
        if not value:
            return value
        value = value.upper()
        repetida = Activo.objects.filter(etiqueta_origen__iexact=value)
        if self.instance is not None:
            repetida = repetida.exclude(pk=self.instance.pk)
        if repetida.exists():
            raise serializers.ValidationError('Ya existe un activo con esa etiqueta de origen.')
        return value

    def validate_color(self, value):
        return (value or '').strip()

    def validate(self, attrs):
        """Aplica integridad de estado, categoría, empresa, fechas y custodias."""
        attrs = super().validate(attrs)
        instancia = self.instance

        if instancia is not None:
            if instancia.estado == Activo.Estado.DADO_DE_BAJA:
                raise serializers.ValidationError('Un activo dado de baja no se puede modificar.')

            categoria = attrs.get('categoria')
            if categoria is not None and categoria.pk != instancia.categoria_id:
                raise serializers.ValidationError({
                    'categoria': (
                            'La categoría no se puede cambiar una vez creado el activo, porque define su código interno '
                            f'({instancia.codigo_interno}). Si te equivocaste, da de baja este activo '
                        'y créalo de nuevo.'
                    )
                })

            usuario = self.context['request'].user
            estado_nuevo = attrs.get('estado', instancia.estado)
            if estado_nuevo != instancia.estado:
                motivo = (attrs.get('motivo_cambio_estado') or '').strip()
                if not motivo:
                    raise serializers.ValidationError({'motivo_cambio_estado': 'Indica el motivo del cambio de estado.'})
                if estado_nuevo == Activo.Estado.DADO_DE_BAJA:
                    raise serializers.ValidationError({'estado': 'Para dar de baja usa la opción "Dar de baja".'})
            empresa = attrs.get('empresa')
            empresa_cambia = 'empresa' in attrs and getattr(empresa, 'pk', None) != instancia.empresa_id
            if empresa_cambia and usuario.rol == 'operador' and not usuario.is_superuser:
                ids_empresa = empresas_ids(usuario) or []
                if empresa is None or empresa.pk not in ids_empresa:
                    raise serializers.ValidationError({
                        'empresa': 'Solo puedes mover el activo a una empresa asignada a tu usuario.'
                    })
            if empresa_cambia and instancia.custodias.exists():
                raise serializers.ValidationError({
                    'empresa': 'No se puede cambiar la empresa de un activo con historial de custodias. '
                               'El historial debe conservar la empresa original.'
                })

        adquisicion = attrs.get('fecha_adquisicion', instancia.fecha_adquisicion if instancia else None)
        garantia = attrs.get('fecha_fin_garantia', instancia.fecha_fin_garantia if instancia else None)
        if adquisicion and garantia and garantia < adquisicion:
            raise serializers.ValidationError({
                'fecha_fin_garantia': 'La garantía no puede terminar antes de la fecha de adquisición.'
            })
        return attrs

    def generar_codigo_interno(self, categoria):
        prefijo = categoria.prefijo
        patron = re.compile(rf'^{re.escape(prefijo)}-(\d+)$')
        codigos = Activo.objects.filter(
            codigo_interno__startswith=f'{prefijo}-'
        ).values_list('codigo_interno', flat=True)
        numeros = [int(m.group(1)) for c in codigos if (m := patron.match(c))]
        return f'{prefijo}-{max(numeros, default=0) + 1:03d}'

    @transaction.atomic
    def create(self, validated_data):
        """Genera el código interno y registra el ingreso inicial en una transacción."""
        from trazabilidad.utils import registrar_movimiento

        usuario = self.context['request'].user
        validated_data.pop('motivo_cambio_estado', None)
        validated_data['creado_por'] = usuario
        validated_data['area_creador'] = usuario.area

        validated_data['empresa'] = resolver_empresa_para_crear(usuario, validated_data.get('empresa'))

        # Bloquea la fila de la categoría: dos creaciones simultáneas
        # de la misma categoría se ponen en fila y no repiten código.
        categoria = Categoria.objects.select_for_update().get(pk=validated_data['categoria'].pk)
        validated_data['codigo_interno'] = self.generar_codigo_interno(categoria)

        activo = super().create(validated_data)

        registrar_movimiento(
            activo=activo,
            tipo_evento='creacion',
            usuario=usuario,
            ubicacion_destino=activo.ubicacion,
            observaciones=(
                'Registro inicial del activo en el sistema. '
                f'Estado inicial: {activo.get_estado_display()}.'
            ),
        )

        return activo

    @transaction.atomic
    def update(self, instance, validated_data):
        """Registra movimientos cuando cambian ubicación, estado o empresa."""
        from trazabilidad.utils import registrar_movimiento

        usuario = self.context['request'].user
        instance = Activo.objects.select_for_update().get(pk=instance.pk)
        motivo_estado = (validated_data.pop('motivo_cambio_estado', '') or '').strip()
        if usuario.rol != 'operador' and not (usuario.is_superuser or usuario.rol == 'admin'):
            validated_data.pop('empresa', None)
        empresa_anterior = instance.empresa
        empresa_nueva = validated_data.get('empresa', empresa_anterior)
        empresa_cambia = getattr(empresa_nueva, 'pk', None) != instance.empresa_id
        if empresa_cambia and usuario.rol == 'operador' and not usuario.is_superuser:
            ids_empresa = empresas_ids(usuario) or []
            if empresa_nueva is None or empresa_nueva.pk not in ids_empresa:
                raise serializers.ValidationError({
                    'empresa': 'Solo puedes mover el activo a una empresa asignada a tu usuario.'
                })
        if empresa_cambia and instance.custodias.exists():
            raise serializers.ValidationError({
                'empresa': 'No se puede cambiar la empresa de un activo con historial de custodias. El historial debe conservar la empresa original.'
            })

        ubicacion_anterior = instance.ubicacion
        estado_anterior = instance.estado
        activo = super().update(instance, validated_data)

        if activo.ubicacion_id != ubicacion_anterior.pk:
            registrar_movimiento(
                activo=activo,
                tipo_evento='traslado',
                usuario=usuario,
                ubicacion_origen=ubicacion_anterior,
                ubicacion_destino=activo.ubicacion,
                observaciones='Cambio de ubicación al editar el activo.',
            )
        if activo.estado != estado_anterior:
            registrar_movimiento(
                activo=activo,
                tipo_evento='cambio_estado',
                usuario=usuario,
                observaciones=f'{estado_anterior} → {activo.estado}: {motivo_estado}',
            )
        if activo.empresa_id != getattr(empresa_anterior, 'pk', None):
            registrar_movimiento(
                activo=activo,
                tipo_evento='cambio_empresa',
                usuario=usuario,
                observaciones=(
                    f'Cambio de empresa: {empresa_anterior or "Sin empresa"} → '
                    f'{activo.empresa or "Sin empresa"}.'
                ),
            )
        return activo
