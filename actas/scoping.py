"""Reglas compartidas para limitar actas y sus documentos al usuario."""

from django.db.models import Q

from usuarios.alcance import es_admin, filtrar_por_empresas, ve_todo_en_sus_empresas


def actas_visibles(user, queryset):
    """Actas que el usuario puede ver. Única fuente de verdad: la usan el listado,
    los escaneos y el contador del dashboard."""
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

    q = Q(generado_por=user) | Q(activo__creado_por=user) | Q(activos_vinculados__activo__creado_por=user)
    if user.area_id:
        q |= (
            Q(persona__area_id=user.area_id)
            | Q(activo__area_creador_id=user.area_id)
            | Q(activos_vinculados__activo__area_creador_id=user.area_id)
        )
    return queryset.filter(q).distinct()


def actas_creadas_por_administradores(queryset):
    """Actas creadas por cuentas de Sistemas (rol admin o superusuario)."""
    return queryset.filter(
        Q(generado_por__rol='admin') | Q(generado_por__is_superuser=True)
    )
