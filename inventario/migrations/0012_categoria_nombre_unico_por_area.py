from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('inventario', '0011_categoria_area'),
    ]

    operations = [
        migrations.AlterField(
            model_name='categoria',
            name='area',
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                related_name='categorias',
                to='areas.area',
            ),
        ),
        migrations.AlterField(
            model_name='categoria',
            name='nombre',
            field=models.CharField(max_length=100),
        ),
        migrations.AddConstraint(
            model_name='categoria',
            constraint=models.UniqueConstraint(
                fields=('area', 'nombre'), name='uniq_categoria_nombre_area'
            ),
        ),
    ]
