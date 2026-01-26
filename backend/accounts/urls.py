from django.urls import path
from . import views

from .views import VideoUploadView, user_videos_view, feed_videos_view, video_stream_view

urlpatterns = [
    path('register/user/', views.register_user_view, name='register_user'),
    path('register/talent/', views.register_talent_view, name='register_talent'),
    path('register/agency/', views.register_agency_view, name='register_agency'),
    path('register/agency-talent/', views.register_agency_talent_view, name='register_agency_talent'),
    path('agencies/', views.agencies_list_view, name='agencies_list'),
    path('users/', views.users_list_view, name='users_list'),
    path('login/', views.login_view, name='login'),
    path('logout/', views.logout_view, name='logout'),
    path('me/', views.current_user_view, name='current_user'),
    # Messaging endpoints
    path('messages/conversations/', views.conversations_list_view, name='conversations_list'),
    path('messages/conversations/create/', views.create_or_get_conversation_view, name='create_conversation'),
    path('messages/conversations/<int:conversation_id>/messages/', views.conversation_messages_view, name='conversation_messages'),
    path('messages/conversations/<int:conversation_id>/send/', views.send_message_view, name='send_message'),
    path('messages/messages/<int:message_id>/read/', views.mark_message_read_view, name='mark_message_read'),
    # Profile Report endpoints
    path('reports/', views.submit_report_view, name='submit_report'),
    path('reports/my/', views.my_reports_view, name='my_reports'),
    path('reports/admin/', views.admin_reports_view, name='admin_reports'),
    path('reports/<int:report_id>/status/', views.update_report_status_view, name='update_report_status'),
    # Video endpoints
    path('videos/upload/', VideoUploadView.as_view(), name='video_upload'),
    path('videos/my/', user_videos_view, name='user_videos'),
    path('videos/feed/', feed_videos_view, name='feed_videos'),
    path('videos/<int:video_id>/stream/', video_stream_view, name='video_stream'),
]
