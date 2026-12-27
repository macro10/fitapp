from django.urls import path

from .views import ErrorReportView, ScreenViewsView

urlpatterns = [
    path('errors/', ErrorReportView.as_view(), name='health-errors'),
    path('screens/', ScreenViewsView.as_view(), name='health-screens'),
]
