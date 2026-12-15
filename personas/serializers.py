"""Validación de personas y creación opcional de cuentas de consulta."""

from django.db import transaction
from rest_framework import serializers

from usuarios.alcance import es_admin, resolver_empresa_para_crear
from usuarios.models import Usuario
from usuarios.utils import generar_password_aleatoria

from .models import Persona


class PersonaSerializer(serializers.ModelSerializer):
    nombre_completo = serializers.CharField(read_only=True)
    area_nombre = serializers.CharField(source='area.nombre', read_only=True, default=None)
    empresa_nombre = serializers.CharField(source='empresa.nombre', read_only=True, default=None)
    tiene_acceso_consulta = serializers.SerializerMethodField()
    crear_acceso_consulta = serializers.BooleanField(write_only=True, required=False, default=False)

    class Meta:
        model = Persona
        fields = [
            'id',
            'nombres',
            'apellidos',
            'nombre_completo',
            'documento',
            'cargo',
            'area',
            'area_nombre',
            'empresa',
            'empresa_nombre',
            'email',
            'tiene_acceso_consulta',
            'crear_acceso_consulta',
        ]

    def get_tiene_acceso_consulta(self, obj):
        return obj.usuario_id is not None

    def validate(self, attrs):
        user = self.context['request'].user
        if self.instance is None:
            # Alta: el operador elige entre SUS empresas (o se usa la única que tiene).
            attrs['empresa'] = resolver_empresa_para_crear(user, attrs.get('empresa'))
        elif not es_admin(user):
            # Edición: un no-Admin no mueve personas entre empresas (rompería sus custodias).
            attrs.pop('empresa', None)
        elif self.instance is not None:
            empresa = attrs.get('empresa', self.instance.empresa)
            if getattr(empresa, 'pk', None) != self.instance.empresa_id and self.instance.custodias.exists():
                raise serializers.ValidationError({
                    'empresa': 'No se puede cambiar la empresa de una persona con historial de custodias. '
                               'El historial debe conservar la empresa original.'
                })
        documento = attrs.get('documento')
        if attrs.get('crear_acceso_consulta') and documento:
            if Usuario.objects.filter(username=documento).exists():
                raise serializers.ValidationError(
                    {'crear_acceso_consulta': 'Ya existe un usuario con ese número de documento.'}
                )
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        crear_acceso = validated_data.pop('crear_acceso_consulta', False)
        persona = super().create(validated_data)

        if crear_acceso:
            password_generada = self._crear_usuario_consulta(persona)
            persona._password_generada = password_generada

        return persona

    @transaction.atomic
    def update(self, instance, validated_data):
        from usuarios.models import Usuario

        persona = type(instance).objects.select_for_update().get(pk=instance.pk)
        empresa_nueva = validated_data.get('empresa', persona.empresa)
        if getattr(empresa_nueva, 'pk', None) != persona.empresa_id and persona.custodias.exists():
            raise serializers.ValidationError({
                'empresa': 'No se puede cambiar la empresa de una persona con historial de custodias.'
            })
        attrs = {k: v for k, v in validated_data.items() if k != 'crear_acceso_consulta'}
        persona = super().update(persona, attrs)
        if persona.usuario_id:
            Usuario.objects.filter(pk=persona.usuario_id).update(
                empresa=persona.empresa,
                area=persona.area,
                first_name=persona.nombres,
                last_name=persona.apellidos,
                email=persona.email,
            )
        return persona

    def _crear_usuario_consulta(self, persona):
        if Usuario.objects.filter(username=persona.documento).exists():
            raise serializers.ValidationError(
                {'crear_acceso_consulta': 'Ya existe un usuario con ese número de documento.'}
            )

        password = generar_password_aleatoria()
        usuario = Usuario(
            username=persona.documento,
            first_name=persona.nombres,
            last_name=persona.apellidos,
            email=persona.email,
            rol='consulta',
            area=persona.area,
            empresa=persona.empresa,
        )
        usuario.set_password(password)
        usuario.save()

        persona.usuario = usuario
        persona.save(update_fields=['usuario'])

        return password

    def to_representation(self, instance):
        data = super().to_representation(instance)
        password_generada = getattr(instance, '_password_generada', None)
        if password_generada:
            data['password_generada'] = password_generada
        return data
