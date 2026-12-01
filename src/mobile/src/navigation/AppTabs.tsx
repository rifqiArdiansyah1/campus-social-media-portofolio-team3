import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Home, Search, MessageSquare, Award, User } from 'lucide-react-native';
import { AppTabParamList } from './types';
import { colors } from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { useChat } from '../context/ChatContext';
import { HomeScreen } from '../screens/home/HomeScreen';
import { ExploreScreen } from '../screens/explore/ExploreScreen';
import { InboxScreen } from '../screens/messages/InboxScreen';
import { PortfolioScreen } from '../screens/portfolio/PortfolioScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';

const Tab = createBottomTabNavigator<AppTabParamList>();

export interface AppTabsProps {
  onNavigateToCreatePost: () => void;
  onNavigateToStaffQueue: () => void;
  onNavigateToNotifications: () => void;
  onNavigateToPostDetail: (postId: number, focusCommentId?: number) => void;
  onNavigateToChatRoom: (conversationId: number) => void;
  onNavigateToUserProfile: (userId: number) => void;
}

export function AppTabs({
  onNavigateToCreatePost,
  onNavigateToStaffQueue,
  onNavigateToNotifications,
  onNavigateToPostDetail,
  onNavigateToChatRoom,
  onNavigateToUserProfile,
}: AppTabsProps) {
  const insets = useSafeAreaInsets();
  const { role } = useAuth();
  const { totalUnread } = useChat();
  const isStudent = role === 'mahasiswa';
  const bottomPad = Math.max(insets.bottom, 6);

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: '#64748B',
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: colors.borderSubtle,
          borderTopWidth: 1,
          height: 54 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: '600',
        },
        tabBarItemStyle: {
          paddingHorizontal: 0,
        },
      }}
    >
      <Tab.Screen
        name="HomeTab"
        options={{
          tabBarLabel: 'Beranda',
          tabBarIcon: ({ color, size }) => <Home color={color} size={Math.min(size, 21)} />,
        }}
      >
        {({ navigation }) => (
          <HomeScreen
            onNavigateToCreatePost={onNavigateToCreatePost}
            onNavigateToCreatePortfolio={() => navigation.navigate('PortfolioTab')}
            onNavigateToPortfolioTab={() => navigation.navigate('PortfolioTab')}
            onNavigateToStaffQueue={onNavigateToStaffQueue}
            onNavigateToNotifications={onNavigateToNotifications}
            onNavigateToPostDetail={onNavigateToPostDetail}
            onNavigateToChatRoom={onNavigateToChatRoom}
            onNavigateToUserProfile={onNavigateToUserProfile}
          />
        )}
      </Tab.Screen>

      <Tab.Screen
        name="ExploreTab"
        options={{
          tabBarLabel: 'Jelajah',
          tabBarIcon: ({ color, size }) => <Search color={color} size={Math.min(size, 21)} />,
        }}
      >
        {() => (
          <ExploreScreen
            onNavigateToPostDetail={(postId) => onNavigateToPostDetail(postId)}
            onNavigateToChatRoom={onNavigateToChatRoom}
            onNavigateToUserProfile={onNavigateToUserProfile}
          />
        )}
      </Tab.Screen>

      {isStudent && (
        <Tab.Screen
          name="MessagesTab"
          options={{
            tabBarLabel: 'Pesan',
            tabBarIcon: ({ color, size }) => (
              <View style={styles.iconWrap}>
                <MessageSquare color={color} size={Math.min(size, 21)} />
                {totalUnread > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {totalUnread > 99 ? '99+' : totalUnread}
                    </Text>
                  </View>
                )}
              </View>
            ),
          }}
        >
          {() => <InboxScreen onOpenConversation={onNavigateToChatRoom} />}
        </Tab.Screen>
      )}

      <Tab.Screen
        name="PortfolioTab"
        component={PortfolioScreen}
        options={{
          tabBarLabel: 'Portofolio',
          tabBarIcon: ({ color, size }) => <Award color={color} size={Math.min(size, 21)} />,
        }}
      />

      <Tab.Screen
        name="ProfileTab"
        options={{
          tabBarLabel: 'Profil',
          tabBarIcon: ({ color, size }) => <User color={color} size={Math.min(size, 21)} />,
        }}
      >
        {() => (
          <ProfileScreen
            onNavigateToUserProfile={onNavigateToUserProfile}
            onNavigateToChatRoom={onNavigateToChatRoom}
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: colors.recruitingCoralText,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
});
