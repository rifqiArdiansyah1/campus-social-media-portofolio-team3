import React, { useState } from 'react';
import { View, ActivityIndicator, StyleSheet, Text } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { GraduationCap } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { colors } from '../theme/colors';
import { PostDetailResponse } from '../api/types';
import { RootStackParamList } from './types';
import { AppTabs } from './AppTabs';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { CreatePostScreen } from '../screens/post/CreatePostScreen';
import { ModerationQueueScreen } from '../screens/staff/ModerationQueueScreen';
import { NotificationsScreen } from '../screens/notifications/NotificationsScreen';
import { PostDetailScreen } from '../screens/post/PostDetailScreen';
import { ChatRoomScreen } from '../screens/messages/ChatRoomScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { FriendsModal } from '../components/features/FriendsModal';
import { CollaborationDmModal } from '../components/features/CollaborationDmModal';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const { isAuthenticated, isLoading } = useAuth();
  const [authScreen, setAuthScreen] = useState<'login' | 'register'>('login');
  const [isFriendsModalOpen, setIsFriendsModalOpen] = useState(false);
  const [dmPostTarget, setDmPostTarget] = useState<PostDetailResponse | null>(null);

  if (isLoading) {
    return (
      <View style={styles.splashContainer}>
        <View style={styles.splashBadge}>
          <GraduationCap size={44} color={colors.primary} />
        </View>
        <Text style={styles.splashTitle}>CampusFolio</Text>
        <ActivityIndicator size="small" color={colors.primary} style={{ marginTop: 16 }} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <View style={{ flex: 1 }}>
        {authScreen === 'login' ? (
          <LoginScreen onNavigateToRegister={() => setAuthScreen('register')} />
        ) : (
          <RegisterScreen onNavigateToLogin={() => setAuthScreen('login')} />
        )}
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="MainTabs">
          {({ navigation }) => (
            <AppTabs
              onNavigateToCreatePost={() => navigation.navigate('CreatePost')}
              onNavigateToStaffQueue={() => navigation.navigate('ModerationQueue')}
              onNavigateToNotifications={() => navigation.navigate('Notifications')}
              onNavigateToPostDetail={(postId, focusCommentId) =>
                navigation.navigate('PostDetail', { postId, focusCommentId })
              }
              onNavigateToChatRoom={(conversationId) =>
                navigation.navigate('ChatRoom', { conversationId })
              }
              onNavigateToUserProfile={(userId) => navigation.navigate('UserProfile', { userId })}
            />
          )}
        </Stack.Screen>

        <Stack.Screen name="PostDetail">
          {({ route, navigation }) => (
            <>
              <PostDetailScreen
                postId={route.params.postId}
                focusCommentId={route.params.focusCommentId}
                onBack={() => navigation.goBack()}
                onNavigateToUserProfile={(userId) => navigation.navigate('UserProfile', { userId })}
                onPressMessageAuthor={(post) => setDmPostTarget(post)}
              />
              <CollaborationDmModal
                visible={Boolean(dmPostTarget)}
                recipientId={dmPostTarget?.user_id ?? null}
                recipientName={dmPostTarget?.author?.nama || 'Mahasiswa Kampus'}
                recipientProdi={dmPostTarget?.author?.jurusan}
                recipientAngkatan={dmPostTarget?.author?.angkatan}
                defaultContext={
                  dmPostTarget
                    ? {
                        context_type: 'post',
                        context_ref_id: dmPostTarget.post_id,
                        title: `Post: ${dmPostTarget.isi.slice(0, 60)}`,
                      }
                    : null
                }
                onClose={() => setDmPostTarget(null)}
                onSuccessConversation={(conversationId) => {
                  setDmPostTarget(null);
                  navigation.navigate('ChatRoom', { conversationId });
                }}
              />
            </>
          )}
        </Stack.Screen>

        <Stack.Screen name="ChatRoom">
          {({ route, navigation }) => (
            <ChatRoomScreen
              conversationId={route.params.conversationId}
              onBack={() => navigation.goBack()}
              onNavigateToUserProfile={(userId) => navigation.navigate('UserProfile', { userId })}
              onNavigateToPostDetail={(postId) => navigation.navigate('PostDetail', { postId })}
            />
          )}
        </Stack.Screen>

        <Stack.Screen name="Notifications">
          {({ navigation }) => (
            <>
              <NotificationsScreen
                onBack={() => navigation.goBack()}
                onNavigateTarget={(target) => {
                  if (target.screen === 'PostDetail') {
                    navigation.navigate('PostDetail', {
                      postId: target.postId,
                      focusCommentId: target.focusCommentId,
                    });
                  } else if (target.screen === 'ChatRoom') {
                    navigation.navigate('ChatRoom', {
                      conversationId: target.conversationId,
                    });
                  } else if (target.screen === 'UserProfile') {
                    navigation.navigate('UserProfile', { userId: target.userId });
                  } else if (target.screen === 'ModerationQueue') {
                    navigation.navigate('ModerationQueue');
                  } else if (target.screen === 'PortfolioTab') {
                    navigation.navigate('MainTabs');
                  } else if (target.screen === 'FriendsModal') {
                    setIsFriendsModalOpen(true);
                  }
                }}
              />
              <FriendsModal
                visible={isFriendsModalOpen}
                onClose={() => setIsFriendsModalOpen(false)}
                onSelectUser={(userId) => navigation.navigate('UserProfile', { userId })}
              />
            </>
          )}
        </Stack.Screen>

        <Stack.Screen name="CreatePost">
          {({ navigation }) => (
            <CreatePostScreen
              onBack={() => navigation.goBack()}
              onSuccess={() => navigation.goBack()}
            />
          )}
        </Stack.Screen>

        <Stack.Screen name="ModerationQueue">
          {({ navigation }) => (
            <ModerationQueueScreen onBack={() => navigation.goBack()} />
          )}
        </Stack.Screen>

        <Stack.Screen name="UserProfile">
          {({ route, navigation }) => (
            <ProfileScreen
              targetUserId={route.params?.userId}
              onBack={() => navigation.goBack()}
              onNavigateToUserProfile={(uid) => navigation.push('UserProfile', { userId: uid })}
              onNavigateToChatRoom={(conversationId) =>
                navigation.navigate('ChatRoom', { conversationId })
              }
            />
          )}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  splashContainer: {
    flex: 1,
    backgroundColor: colors.surfaceCanvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashBadge: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  splashTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: -0.5,
  },
});
