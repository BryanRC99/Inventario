"""Filtros predeterminados de movimientos y límites por rol."""

from django.db.models import Q


def movimientos_de_sistemas(queryset):
    """Movimientos registrados por Sistemas o vinculados a activos de Sistemas."""
    return queryset.filter(
        Q(usuario__rol='admin')
        | Q(usuario__is_superuser=True)
        | Q(activo__creado_por__rol='admin')
        | Q(activo__creado_por__is_superuser=True)
    ).distinct()
