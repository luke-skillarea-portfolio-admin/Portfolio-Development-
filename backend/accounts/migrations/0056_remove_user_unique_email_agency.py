from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0055_profileview_profileview_unique_profile_view_per_day'),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name='user',
            name='unique_email_agency',
        ),
    ]
