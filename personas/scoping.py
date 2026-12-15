"""Consulta de personas restringida a las empresas autorizadas del usuario."""

from usuarios.alcance import es_admin, filtrar_por_empresas


def personas_visibles(user, queryset):
    """Deja el catálogo completo a administración y limita otros roles por empresa."""
    if es_admin(user):
        return queryset
    return filtrar_por_empresas(user, queryset, 'empresa')
