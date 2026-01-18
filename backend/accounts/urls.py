from django.urls import path
from . import views

urlpatterns = [
    path('register/talent/', views.register_talent_view, name='register_talent'),
    path('register/agency/', views.register_agency_view, name='register_agency'),
    path('register/agency-talent/', views.register_agency_talent_view, name='register_agency_talent'),
    path('agencies/', views.agencies_list_view, name='agencies_list'),
    path('login/', views.login_view, name='login'),
    path('logout/', views.logout_view, name='logout'),
    path('me/', views.current_user_view, name='current_user'),
]
