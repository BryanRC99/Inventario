"""Validación y exposición del catálogo de proveedores."""

from rest_framework import serializers

from .models import Proveedor


class ProveedorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Proveedor
        fields = ['id', 'nombre', 'ruc', 'contacto']
        read_only_fields = ['id']
