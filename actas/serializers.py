"""Validación, generación de PDF y representación de actas reales y emergentes."""

from io import BytesIO

from django.core.files.base import ContentFile
from django.core.exceptions import ValidationError as DjangoValidationError
from django.urls import reverse
from django.db import transaction
from django.template.loader import render_to_string
from rest_framework import serializers
from pathlib import Path
from django.conf import settings
from weasyprint import HTML
from empresas.models import Empresa
from inventario.models import Activo
from personas.models import Persona
from usuarios.alcance import es_admin, empresas_ids, validar_acceso

from .models import ActaEntrega, ActaEntregaActivo, ActaEscaneo

TEMPLATE_POR_TIPO = {
    'entrega': 'actas/acta_pdf.html',
    'devolucion': 'actas/acta_devolucion_pdf.html',
    'traslado': 'actas/acta_traslado_pdf.html',
}
TEMPLATE_EMERGENTE = 'actas/acta_emergente_pdf.html'
TIPOS_EMERGENTES = {
    ActaEntrega.Tipo.ENTREGA: 'Entrega a custodio',
    ActaEntrega.Tipo.DEVOLUCION: 'Devolución de custodio',
    ActaEntrega.Tipo.DEVOLUCION_PROVEEDOR: 'Devolución a proveedor',
}
MAX_ACTIVOS_POR_ACTA = 50

def generar_pdf_acta(acta):
    """Genera el documento PDF a partir de los datos guardados en el acta."""
    logo_path = Path(settings.BASE_DIR) / 'static' / 'logovyv.png'
    logo_uri = logo_path.as_uri() if logo_path.exists() else None

    template = TEMPLATE_EMERGENTE if acta.es_emergente else TEMPLATE_POR_TIPO.get(acta.tipo, 'actas/acta_pdf.html')
    html_string = render_to_string(template, {'acta': acta, 'logo_uri': logo_uri})
    pdf_bytes = HTML(string=html_string, base_url=str(settings.BASE_DIR)).write_pdf()
    acta.pdf.save(f'acta_{acta.id}.pdf', ContentFile(pdf_bytes), save=True)


class ActaEntregaSerializer(serializers.ModelSerializer):
    """Valida y serializa actas ligadas a custodias y activos registrados."""
    activo = serializers.PrimaryKeyRelatedField(queryset=Activo.objects.all(), required=True)
    persona = serializers.PrimaryKeyRelatedField(queryset=Persona.objects.all(), required=True)
    activo_nombre = serializers.CharField(source='activo.nombre', read_only=True)
    activo_codigo = serializers.CharField(source='activo.codigo_interno', read_only=True)
    persona_nombre = serializers.CharField(source='persona.nombre_completo', read_only=True)
    tipo_display = serializers.CharField(source='get_tipo_display', read_only=True)
    escaneos_count = serializers.SerializerMethodField()
    puede_eliminar = serializers.SerializerMethodField()
    pdf = serializers.SerializerMethodField()
    activos = serializers.PrimaryKeyRelatedField(
        many=True, queryset=Activo.objects.all(),
        write_only=True, required=False,
    )
    activos_detalle = serializers.SerializerMethodField()

    class Meta:
        model = ActaEntrega
        fields = [
            'id',
            'activo',
            'activo_nombre',
            'activo_codigo',
            'activos',
            'activos_detalle',
            'persona',
            'persona_nombre',
            'custodia',
            'fecha',
            'tipo',
            'tipo_display',
            'entregado_por_nombre',
            'recibido_por_nombre',
            'pdf',
            'observaciones',
            'generado_por',
            'escaneos_count',
            'puede_eliminar',
        ]
        read_only_fields = ['pdf', 'generado_por']

    def get_escaneos_count(self, obj):
        # El listado ya trae el conteo calculado en una sola consulta (ver la vista).
        n = getattr(obj, 'escaneos_count', None)
        return n if n is not None else obj.escaneos.filter(eliminado=False).count()

    def get_puede_eliminar(self, obj):
        request = self.context.get('request')
        if not request or not es_admin(request.user):
            return False
        total = getattr(obj, 'escaneos_total', None)
        if total is None:
            total = obj.escaneos.count()
        return total == 0

    def get_pdf(self, obj):
        if not obj.pdf:
            return None
        return reverse('acta-pdf', kwargs={'pk': obj.pk})

    def get_activos_detalle(self, obj):
        return [
            {
                'id': activo.id,
                'codigo_interno': activo.codigo_interno,
                'etiqueta_origen': activo.etiqueta_origen,
                'nombre': activo.nombre,
                'categoria': activo.categoria.nombre,
                'marca': activo.marca,
                'modelo': activo.modelo,
                'numero_serie': activo.numero_serie,
            }
            for activo in obj.activos_documento
        ]

    def validate(self, attrs):
        """Comprueba que el acta real corresponda a custodias y activos seleccionados."""
        from usuarios.alcance import validar_acceso
        from inventario.models import Activo
        from custodia.models import Custodia

        validar_acceso(self.context['request'].user, attrs['activo'], attrs['persona'])
        activos = attrs.get('activos') or [attrs['activo']]
        ids = [activo.pk for activo in activos]
        if len(activos) > MAX_ACTIVOS_POR_ACTA:
            raise serializers.ValidationError({'activos': [f'Un acta puede incluir como máximo {MAX_ACTIVOS_POR_ACTA} activos.']})
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError({'activos': ['No repitas el mismo activo.']})
        if attrs['activo'].pk not in ids:
            raise serializers.ValidationError({'activos': ['La lista debe incluir el activo de esta custodia.']})
        tipo = attrs.get('tipo', getattr(self.instance, 'tipo', None))
        if tipo == ActaEntrega.Tipo.DEVOLUCION_PROVEEDOR:
            raise serializers.ValidationError({'tipo': 'Usa el módulo de actas emergentes para una devolución a proveedor.'})
        if len(activos) > 1 and tipo != ActaEntrega.Tipo.ENTREGA:
            raise serializers.ValidationError({'activos': ['Solo se pueden agrupar varios activos en un acta de entrega.']})

        errores_activos = []
        for activo in activos:
            validar_acceso(self.context['request'].user, activo, attrs['persona'])
            if activo.pk != attrs['activo'].pk and activo.estado != Activo.Estado.ACTIVO:
                errores_activos.append(f'{activo.codigo_interno}: solo se pueden entregar activos en estado Activo.')
            if activo.pk != attrs['activo'].pk:
                custodia_activa = Custodia.objects.filter(activo=activo, fecha_fin__isnull=True)
                if activo.categoria.requiere_custodio_unico and custodia_activa.exists():
                    errores_activos.append(f'{activo.codigo_interno}: ya tiene una custodia activa.')
                elif custodia_activa.filter(persona=attrs['persona']).exists():
                    errores_activos.append(f'{activo.codigo_interno}: ya está asignado a esta persona.')
        if errores_activos:
            raise serializers.ValidationError({'activos': errores_activos})

        custodia = attrs.get('custodia')
        if not custodia:
            raise serializers.ValidationError({'custodia': 'Selecciona la custodia que respalda esta acta.'})
        if custodia.activo_id != attrs['activo'].id or custodia.persona_id != attrs['persona'].id:
            raise serializers.ValidationError(
                {'custodia': 'La custodia no corresponde al activo y la persona indicados.'}
            )
        fecha_acta = attrs.get('fecha', getattr(self.instance, 'fecha', None))
        if fecha_acta:
            if custodia.fecha_inicio > fecha_acta:
                raise serializers.ValidationError({'fecha': 'El acta no puede ser anterior al inicio de la custodia.'})
            if tipo in (ActaEntrega.Tipo.ENTREGA, ActaEntrega.Tipo.TRASLADO):
                if custodia.fecha_fin is not None:
                    raise serializers.ValidationError({'custodia': 'La entrega o traslado requiere una custodia activa.'})
                if attrs['activo'].estado != Activo.Estado.ACTIVO:
                    raise serializers.ValidationError({'activo': 'Solo se puede generar una entrega para un activo en estado Activo.'})
            elif tipo == ActaEntrega.Tipo.DEVOLUCION:
                if custodia.fecha_fin is None:
                    raise serializers.ValidationError({'custodia': 'La devolución requiere que la custodia ya esté finalizada.'})
                if custodia.fecha_fin > fecha_acta:
                    raise serializers.ValidationError({'fecha': 'El acta no puede ser anterior a la finalización de la custodia.'})
        if tipo in (ActaEntrega.Tipo.ENTREGA, ActaEntrega.Tipo.TRASLADO):
            if not (attrs.get('entregado_por_nombre') or '').strip():
                raise serializers.ValidationError({'entregado_por_nombre': 'Indica quién entrega el activo.'})
        elif tipo == ActaEntrega.Tipo.DEVOLUCION:
            if not (attrs.get('recibido_por_nombre') or '').strip():
                raise serializers.ValidationError({'recibido_por_nombre': 'Indica quién recibe el activo.'})
        for field in ('entregado_por_nombre', 'recibido_por_nombre'):
            if field in attrs:
                attrs[field] = attrs[field].strip()
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        """Guarda acta, vínculos de activos y documento de forma coordinada."""
        from inventario.models import Activo
        from personas.models import Persona
        from custodia.models import Custodia
        from custodia.serializers import CustodiaSerializer

        validated_data['generado_por'] = self.context['request'].user
        activos = validated_data.pop('activos', None) or [validated_data['activo']]
        # El mismo orden de bloqueo en todas las solicitudes reduce el riesgo de
        # que dos entregas simultáneas se bloqueen entre sí.
        bloqueados = list(
            Activo.objects.select_for_update().filter(pk__in=[a.pk for a in activos]).order_by('pk')
        )
        if len(bloqueados) != len(activos):
            raise serializers.ValidationError({'activos': ['Uno o más activos ya no están disponibles.']})
        activo_principal = next(a for a in bloqueados if a.pk == validated_data['activo'].pk)
        custodia_principal = validated_data.get('custodia')
        if custodia_principal:
            try:
                custodia_principal = Custodia.objects.select_for_update().get(pk=custodia_principal.pk)
            except Custodia.DoesNotExist:
                raise serializers.ValidationError({'custodia': ['La custodia ya no existe.']})
            fecha_acta = validated_data['fecha']
            if custodia_principal.activo_id != activo_principal.pk or custodia_principal.persona_id != validated_data['persona'].pk:
                raise serializers.ValidationError({'custodia': ['La custodia dejó de corresponder al activo y persona indicados.']})
            if custodia_principal.fecha_inicio > fecha_acta:
                raise serializers.ValidationError({'fecha': ['El acta no puede ser anterior al inicio de la custodia.']})
            if validated_data['tipo'] in (ActaEntrega.Tipo.ENTREGA, ActaEntrega.Tipo.TRASLADO):
                if custodia_principal.fecha_fin is not None or activo_principal.estado != Activo.Estado.ACTIVO:
                    raise serializers.ValidationError({'custodia': ['La entrega requiere un activo disponible y una custodia activa.']})
            elif validated_data['tipo'] == ActaEntrega.Tipo.DEVOLUCION:
                if custodia_principal.fecha_fin is None or custodia_principal.fecha_fin > fecha_acta:
                    raise serializers.ValidationError({'custodia': ['La devolución requiere una custodia finalizada antes o en la fecha del acta.']})
            validated_data['custodia'] = custodia_principal
        if len(activos) > 1:
            persona = Persona.objects.select_for_update().get(pk=validated_data['persona'].pk)
            por_id = {activo.pk: activo for activo in bloqueados}
            activos = [por_id[activo.pk] for activo in activos]
            if any(activo.estado != Activo.Estado.ACTIVO for activo in activos):
                raise serializers.ValidationError({'activos': ['Un activo dejó de estar disponible para entrega. Actualiza la lista e inténtalo de nuevo.']})
            if any(activo.empresa_id != persona.empresa_id for activo in activos):
                raise serializers.ValidationError({'persona': ['La persona y todos los activos deben pertenecer a la misma empresa.']})
            custodia_principal = validated_data.get('custodia')
            if not custodia_principal:
                raise serializers.ValidationError({'custodia': ['La custodia principal es necesaria para agrupar la entrega.']})
            try:
                custodia_principal = Custodia.objects.select_for_update().get(pk=custodia_principal.pk)
            except Custodia.DoesNotExist:
                raise serializers.ValidationError({'custodia': ['La custodia principal ya no existe.']})
            if (
                custodia_principal.fecha_fin is not None
                or custodia_principal.activo_id != activos[0].pk
                or custodia_principal.persona_id != persona.pk
            ):
                raise serializers.ValidationError({'custodia': ['La custodia principal debe seguir activa y corresponder a la persona y al primer activo.']})
            validated_data['persona'] = persona
            validated_data['activo'] = activos[0]
            validated_data['custodia'] = custodia_principal

        instance = super().create(validated_data)
        custodia_principal = validated_data.get('custodia')
        ActaEntregaActivo.objects.create(
            acta=instance, activo=instance.activo, custodia=custodia_principal, orden=0,
        )
        for orden, activo in enumerate((a for a in activos if a.pk != instance.activo_id), start=1):
            custodia_serializer = CustodiaSerializer(
                data={
                    'activo': str(activo.pk),
                    'persona': str(instance.persona_id),
                    'area': None,
                    'fecha_inicio': instance.fecha,
                    'fecha_fin': None,
                    'tipo': 'principal',
                },
                context=self.context,
            )
            custodia_serializer.is_valid(raise_exception=True)
            custodia_extra = custodia_serializer.save()
            ActaEntregaActivo.objects.create(
                acta=instance, activo=activo, custodia=custodia_extra, orden=orden,
            )
        generar_pdf_acta(instance)
        return instance


class ActaEmergenteSerializer(serializers.ModelSerializer):
    """Administra actas independientes que no cambian activos ni custodias."""
    empresa_emergente = serializers.PrimaryKeyRelatedField(queryset=Empresa.objects.all())
    datos_emergentes = serializers.JSONField()
    activo = serializers.SerializerMethodField()
    activo_nombre = serializers.SerializerMethodField()
    activo_codigo = serializers.SerializerMethodField()
    persona = serializers.SerializerMethodField()
    persona_nombre = serializers.SerializerMethodField()
    tipo_display = serializers.SerializerMethodField()
    activos_detalle = serializers.SerializerMethodField()
    escaneos_count = serializers.SerializerMethodField()
    pdf = serializers.SerializerMethodField()
    puede_eliminar = serializers.SerializerMethodField()
    puede_editar = serializers.SerializerMethodField()

    class Meta:
        model = ActaEntrega
        fields = [
            'id', 'tipo', 'tipo_display', 'fecha', 'empresa_emergente',
            'datos_emergentes', 'activo', 'activo_nombre', 'activo_codigo',
            'activos_detalle', 'persona', 'persona_nombre', 'custodia',
            'entregado_por_nombre', 'recibido_por_nombre', 'pdf', 'observaciones',
            'generado_por', 'escaneos_count', 'puede_eliminar', 'puede_editar',
        ]
        read_only_fields = [
            'id', 'activo', 'activo_nombre', 'activo_codigo', 'activos_detalle',
            'persona', 'persona_nombre', 'custodia', 'entregado_por_nombre',
            'recibido_por_nombre', 'pdf', 'generado_por', 'escaneos_count',
            'puede_eliminar', 'puede_editar',
        ]

    def _total_escaneos(self, obj):
        total = getattr(obj, 'escaneos_total', None)
        return total if total is not None else obj.escaneos.count()

    def get_escaneos_count(self, obj):
        total = getattr(obj, 'escaneos_count', None)
        return total if total is not None else obj.escaneos.filter(eliminado=False).count()

    def get_puede_eliminar(self, obj):
        request = self.context.get('request')
        return bool(request and es_admin(request.user) and self._total_escaneos(obj) == 0)

    def get_puede_editar(self, obj):
        request = self.context.get('request')
        return bool(request and request.user.is_authenticated and self._total_escaneos(obj) == 0)

    def get_pdf(self, obj):
        if not obj.pdf:
            return None
        return reverse('acta-emergente-pdf', kwargs={'pk': obj.pk})

    def get_activos_detalle(self, obj):
        return [
            {
                'id': item.get('activo_id') or f'{obj.pk}-{i}',
                'codigo_interno': item.get('codigo_interno', ''),
                'etiqueta_origen': item.get('etiqueta_origen', ''),
                'nombre': item.get('nombre', ''),
                'categoria': item.get('categoria', ''),
                'marca': item.get('marca', ''),
                'modelo': item.get('modelo', ''),
                'numero_serie': item.get('numero_serie', ''),
            }
            for i, item in enumerate(obj.datos_emergentes.get('activos', []))
        ]

    def _primer_activo(self, obj):
        return (obj.datos_emergentes.get('activos') or [{}])[0]

    def get_activo(self, obj):
        return self._primer_activo(obj).get('activo_id') or ''

    def get_activo_nombre(self, obj):
        return self._primer_activo(obj).get('nombre', '')

    def get_activo_codigo(self, obj):
        item = self._primer_activo(obj)
        return item.get('etiqueta_origen') or item.get('codigo_interno') or ''

    def get_persona(self, obj):
        return ''

    def get_persona_nombre(self, obj):
        partes = obj.datos_emergentes.get('partes', {})
        tipo = obj.tipo
        clave = 'recibe' if tipo == ActaEntrega.Tipo.ENTREGA else 'entrega'
        return partes.get(clave, {}).get('nombre', '')

    def get_tipo_display(self, obj):
        return TIPOS_EMERGENTES.get(obj.tipo, obj.get_tipo_display())

    def validate(self, attrs):
        """Valida los datos manuales del acta emergente sin afectar el inventario."""
        from empresas.models import Empresa
        from inventario.scoping import activos_visibles

        request = self.context['request']
        tipo = attrs.get('tipo', getattr(self.instance, 'tipo', None))
        if tipo not in TIPOS_EMERGENTES:
            raise serializers.ValidationError({'tipo': 'Selecciona un tipo válido para un acta emergente.'})
        empresa = attrs.get('empresa_emergente', getattr(self.instance, 'empresa_emergente', None))
        if empresa is None:
            raise serializers.ValidationError({'empresa_emergente': 'Selecciona la empresa del acta.'})
        ids_empresa = empresas_ids(request.user)
        if ids_empresa is not None and empresa.pk not in ids_empresa:
            raise serializers.ValidationError({'empresa_emergente': 'No tienes acceso a esta empresa.'})

        if self.instance and self._total_escaneos(self.instance) > 0:
            raise serializers.ValidationError({'detail': 'No se puede editar un acta que ya tiene respaldo escaneado.'})

        datos = attrs.get('datos_emergentes', getattr(self.instance, 'datos_emergentes', None))
        if not isinstance(datos, dict):
            raise serializers.ValidationError({'datos_emergentes': 'Los datos del acta no tienen un formato válido.'})
        partes = datos.get('partes')
        activos = datos.get('activos')
        if not isinstance(partes, dict) or not isinstance(activos, list) or not activos:
            raise serializers.ValidationError({'datos_emergentes': 'Incluye los datos de quien entrega, quien recibe y al menos un activo.'})
        if len(activos) > MAX_ACTIVOS_POR_ACTA:
            raise serializers.ValidationError({'datos_emergentes': [f'Puedes incluir como máximo {MAX_ACTIVOS_POR_ACTA} activos.']})

        partes_normalizadas = {}
        for lado in ('entrega', 'recibe'):
            fuente = partes.get(lado)
            if not isinstance(fuente, dict):
                raise serializers.ValidationError({'datos_emergentes': f'Completa los datos de quien {lado}.'})
            parte = {}
            for campo in ('nombre', 'documento', 'cargo', 'area'):
                valor = str(fuente.get(campo, '') or '').strip()
                if len(valor) > 150:
                    raise serializers.ValidationError({'datos_emergentes': f'El campo {campo} de {lado} no puede superar 150 caracteres.'})
                parte[campo] = valor
            if not parte['nombre']:
                raise serializers.ValidationError({'datos_emergentes': f'El nombre de quien {lado} es obligatorio.'})
            partes_normalizadas[lado] = parte

        lado_custodio = 'recibe' if tipo == ActaEntrega.Tipo.ENTREGA else ('entrega' if tipo == ActaEntrega.Tipo.DEVOLUCION else None)
        if lado_custodio and not partes_normalizadas[lado_custodio]['cargo']:
            raise serializers.ValidationError({'datos_emergentes': f'El cargo de quien {lado_custodio} es obligatorio para el custodio.'})

        activos_normalizados, vistos = [], set()
        consulta_activos = activos_visibles(request.user, Activo.objects.select_related('categoria', 'empresa'))
        for indice, fila in enumerate(activos):
            if not isinstance(fila, dict):
                raise serializers.ValidationError({'datos_emergentes': f'El activo {indice + 1} no tiene un formato válido.'})
            activo_id = fila.get('activo_id') or None
            extras = fila.get('campos_adicionales', [])
            if not isinstance(extras, list) or len(extras) > 30:
                raise serializers.ValidationError({'datos_emergentes': f'El activo {indice + 1} admite hasta 30 campos adicionales.'})
            campos = []
            nombres_vistos = set()
            for extra in extras:
                if not isinstance(extra, dict):
                    raise serializers.ValidationError({'datos_emergentes': 'Un campo adicional no es válido.'})
                nombre = str(extra.get('nombre', '') or '').strip()[:80]
                valor = str(extra.get('valor', '') or '').strip()[:500]
                if not nombre or not valor:
                    raise serializers.ValidationError({'datos_emergentes': 'Cada campo adicional requiere nombre y valor.'})
                if nombre.casefold() in nombres_vistos:
                    raise serializers.ValidationError({'datos_emergentes': f'El campo adicional "{nombre}" está repetido.'})
                nombres_vistos.add(nombre.casefold())
                campos.append({'nombre': nombre, 'valor': valor})

            if activo_id:
                if activo_id in vistos:
                    raise serializers.ValidationError({'datos_emergentes': 'No repitas el mismo activo registrado.'})
                vistos.add(activo_id)
                try:
                    activo = consulta_activos.get(pk=activo_id)
                except (Activo.DoesNotExist, ValueError, DjangoValidationError):
                    # Una vez creada, el acta conserva una fotografía independiente
                    # del activo. Si este se elimina después, se puede corregir el
                    # documento sin depender de que el registro siga existiendo.
                    anterior = next((
                        item for item in (self.instance.datos_emergentes.get('activos', []) if self.instance else [])
                        if str(item.get('activo_id') or '') == str(activo_id)
                    ), None)
                    if anterior is None:
                        raise serializers.ValidationError({'datos_emergentes': f'No tienes acceso al activo seleccionado en la fila {indice + 1}.'})
                    snapshot = {**anterior, 'campos_adicionales': campos,
                                'nota': str(fila.get('nota', '') or '').strip()[:1000]}
                    activos_normalizados.append(snapshot)
                    continue
                if activo.empresa_id != empresa.pk:
                    raise serializers.ValidationError({'datos_emergentes': f'El activo {activo.codigo_interno} pertenece a una empresa distinta.'})
                snapshot = {
                    'activo_id': str(activo.pk),
                    'codigo_interno': activo.codigo_interno,
                    'etiqueta_origen': activo.etiqueta_origen,
                    'nombre': activo.nombre,
                    'categoria': activo.categoria.nombre,
                    'marca': activo.marca,
                    'modelo': activo.modelo,
                    'numero_serie': activo.numero_serie,
                    'campos_adicionales': campos,
                    'nota': str(fila.get('nota', '') or '').strip()[:1000],
                }
            else:
                nombre = str(fila.get('nombre', '') or '').strip()
                if not nombre:
                    raise serializers.ValidationError({'datos_emergentes': f'El nombre del activo manual de la fila {indice + 1} es obligatorio.'})
                snapshot = {
                    'activo_id': None,
                    'codigo_interno': str(fila.get('codigo_interno', '') or '').strip()[:30],
                    'etiqueta_origen': str(fila.get('etiqueta_origen', '') or '').strip()[:100],
                    'nombre': nombre[:150],
                    'categoria': str(fila.get('categoria', '') or '').strip()[:100],
                    'marca': str(fila.get('marca', '') or '').strip()[:100],
                    'modelo': str(fila.get('modelo', '') or '').strip()[:100],
                    'numero_serie': str(fila.get('numero_serie', '') or '').strip()[:100],
                    'campos_adicionales': campos,
                    'nota': str(fila.get('nota', '') or '').strip()[:1000],
                }
            activos_normalizados.append(snapshot)

        attrs['datos_emergentes'] = {'partes': partes_normalizadas, 'activos': activos_normalizados}
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        """Crea el acta emergente y genera su PDF sin modificar activos ni custodias."""
        user = self.context['request'].user
        partes = validated_data['datos_emergentes']['partes']
        instance = ActaEntrega.objects.create(
            **validated_data,
            activo=None,
            persona=None,
            custodia=None,
            es_emergente=True,
            generado_por=user,
            entregado_por_nombre=partes['entrega']['nombre'],
            recibido_por_nombre=partes['recibe']['nombre'],
        )
        generar_pdf_acta(instance)
        return instance

    @transaction.atomic
    def update(self, instance, validated_data):
        """Actualiza los datos del acta emergente y regenera su PDF."""
        archivo_anterior = instance.pdf.name if instance.pdf else None
        almacen_anterior = instance.pdf.storage if instance.pdf else None
        partes = validated_data.get('datos_emergentes', instance.datos_emergentes)['partes']
        for campo in ('tipo', 'fecha', 'empresa_emergente', 'datos_emergentes', 'observaciones'):
            if campo in validated_data:
                setattr(instance, campo, validated_data[campo])
        instance.entregado_por_nombre = partes['entrega']['nombre']
        instance.recibido_por_nombre = partes['recibe']['nombre']
        instance.save()
        generar_pdf_acta(instance)
        if archivo_anterior and almacen_anterior and archivo_anterior != instance.pdf.name:
            transaction.on_commit(lambda: almacen_anterior.delete(archivo_anterior))
        return instance


def _nombre_usuario(usuario):
    if not usuario:
        return None
    return usuario.get_full_name().strip() or usuario.username


class ActaEscaneoSerializer(serializers.ModelSerializer):
    """Metadatos del escaneo. A propósito NO incluye ninguna URL del archivo:
    el contenido solo se obtiene por el endpoint autenticado."""

    subido_por_nombre = serializers.SerializerMethodField()
    eliminado_por_nombre = serializers.SerializerMethodField()

    class Meta:
        model = ActaEscaneo
        fields = [
            'id',
            'nombre_original',
            'tipo_contenido',
            'tamano',
            'sha256',
            'subido_por_nombre',
            'fecha_subida',
            'eliminado',
            'eliminado_por_nombre',
            'fecha_eliminacion',
            'motivo_eliminacion',
        ]
        read_only_fields = fields

    def get_subido_por_nombre(self, obj):
        return _nombre_usuario(obj.subido_por)

    def get_eliminado_por_nombre(self, obj):
        return _nombre_usuario(obj.eliminado_por)
