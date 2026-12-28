from django.db import migrations


def recuperar_creadores(apps, schema_editor):
    Custodia = apps.get_model('custodia', 'Custodia')
    RegistroAuditoria = apps.get_model('auditoria', 'RegistroAuditoria')
    alias = schema_editor.connection.alias

    eventos = (
        RegistroAuditoria.objects.using(alias)
        .filter(modelo='Custodia', accion='crear', usuario_id__isnull=False)
        .order_by('fecha_hora', 'pk')
        .values_list('objeto_id', 'usuario_id')
        .iterator(chunk_size=500)
    )
    for objeto_id, usuario_id in eventos:
        # Las custodias solo se actualizan si siguen sin autor; no se sobrescribe
        # una autoría ya guardada por el flujo actual.
        Custodia.objects.using(alias).filter(
            pk=objeto_id, creado_por_id__isnull=True
        ).update(creado_por_id=usuario_id)


class Migration(migrations.Migration):
    dependencies = [
        ('auditoria', '0001_initial'),
        ('custodia', '0005_custodia_creado_por'),
    ]

    operations = [
        migrations.RunPython(recuperar_creadores, migrations.RunPython.noop),
    ]
