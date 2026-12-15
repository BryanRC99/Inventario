from collections import Counter

from django.db import migrations, models
import django.db.models.deletion


def asignar_area_a_categorias(apps, schema_editor):
    Categoria = apps.get_model('inventario', 'Categoria')
    Activo = apps.get_model('inventario', 'Activo')
    Area = apps.get_model('areas', 'Area')
    RegistroAuditoria = apps.get_model('auditoria', 'RegistroAuditoria')
    db_alias = schema_editor.connection.alias

    area_sistemas, _ = Area.objects.using(db_alias).get_or_create(
        nombre='Sistemas',
        defaults={'descripcion': 'Área de Sistemas'},
    )

    for categoria in Categoria.objects.using(db_alias).all().iterator():
        # La auditoría identifica quién creó la categoría y el área actual de esa cuenta.
        area_id = (
            RegistroAuditoria.objects.using(db_alias)
            .filter(modelo='Categoria', accion='crear', objeto_id=str(categoria.pk))
            .exclude(usuario__area_id__isnull=True)
            .order_by('fecha_hora')
            .values_list('usuario__area_id', flat=True)
            .first()
        )

        # Para categorías sin auditoría, deduce el área más representada en sus activos.
        # Si hay empate, prefiere Sistemas; así la decisión es estable y revisable.
        if area_id is None:
            conteos = Counter()
            activos = (
                Activo.objects.using(db_alias)
                .filter(categoria_id=categoria.pk)
                .select_related('area_creador', 'creado_por__area')
            )
            for activo in activos.iterator():
                area_activo_id = activo.area_creador_id
                if area_activo_id is None and activo.creado_por_id:
                    area_activo_id = activo.creado_por.area_id
                if area_activo_id:
                    conteos[area_activo_id] += 1

            if conteos:
                mayor = max(conteos.values())
                candidatas = [pk for pk, total in conteos.items() if total == mayor]
                area_id = area_sistemas.pk if area_sistemas.pk in candidatas else sorted(candidatas, key=str)[0]
            else:
                area_id = area_sistemas.pk

        Categoria.objects.using(db_alias).filter(pk=categoria.pk).update(area_id=area_id)


class Migration(migrations.Migration):

    dependencies = [
        ('areas', '0003_alter_area_ubicacion'),
        ('auditoria', '0002_nuevas_acciones'),
        ('inventario', '0010_activo_etiqueta_origen_color'),
        ('usuarios', '0006_multiempresa'),
    ]

    operations = [
        migrations.AddField(
            model_name='categoria',
            name='area',
            field=models.ForeignKey(
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name='categorias',
                to='areas.area',
            ),
        ),
        migrations.RunPython(asignar_area_a_categorias, migrations.RunPython.noop),
    ]
