from django.db import transaction

from ..models import TemplateExercise, WorkoutTemplate


class WorkoutTemplateService:
    @staticmethod
    def get_user_templates(user):
        return (
            WorkoutTemplate.objects.filter(user=user)
            .prefetch_related('exercises__exercise')
        )

    @staticmethod
    @transaction.atomic
    def create_template(user, name, items) -> WorkoutTemplate:
        """
        Create a template for `user`. `items` is an ordered list of
        {'exercise': Exercise, 'target_sets': int | None (cardio), 'superset_group': int | None}; list position becomes `order`.
        """
        template = WorkoutTemplate.objects.create(user=user, name=name)
        TemplateExercise.objects.bulk_create([
            TemplateExercise(
                template=template,
                exercise=item['exercise'],
                order=index,
                target_sets=item.get('target_sets'),
                superset_group=item.get('superset_group'),
            )
            for index, item in enumerate(items)
        ])
        return template
