"""Consulta de custodias visibles según rol, empresa y área responsable."""

from django.db.models import Q

from usuarios.alcance import es_admin, filtrar_por_empresas, ve_todo_en_sus_empresas


def custodias_visibles(user, queryset):
    """Devuelve custodias autorizadas; el rol consulta solo ve las propias."""
    if es_admin(user):
        return queryset

    queryset = filtrar_por_empresas(user, queryset, 'activo__empresa')

    if user.rol == 'consulta':
        persona = getattr(user, 'persona_vinculada', None)
        if not persona:
            return queryset.none()
        return queryset.filter(persona=persona)

    if ve_todo_en_sus_empresas(user):
        return queryset

    q = Q(creado_por=user) | Q(activo__creado_por=user)
    if user.area_id:
        q |= (
            Q(area_id=user.area_id)
            | Q(persona__area_id=user.area_id)
            | Q(activo__area_creador_id=user.area_id)
        )
    return queryset.filter(q).distinct()


def custodias_de_sistemas(queryset):
    """Custodias creadas por Sistemas, ligadas a activos suyos o históricas sin autor."""
    return queryset.filter(
        Q(creado_por__rol='admin')
        | Q(creado_por__is_superuser=True)
        | Q(activo__creado_por__rol='admin')
        | Q(activo__creado_por__is_superuser=True)
        | Q(creado_por__isnull=True)
    ).distinct()
