import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  MessageSquare,
  MessageCircleWarning,
  ShieldAlert,
  FileCheck,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import { ModerationSummaryResponse } from '../../api/types';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import { PostsModerationTab } from '../../components/staff/PostsModerationTab';
import { CommentsModerationTab } from '../../components/staff/CommentsModerationTab';
import { ReportsModerationTab } from '../../components/staff/ReportsModerationTab';
import { SkpiReviewTab } from '../../components/staff/SkpiReviewTab';
import { SkpiTranscriptSheet } from '../../components/features/SkpiTranscriptSheet';

export interface ModerationQueueScreenProps {
  onBack: () => void;
}

type StaffTab = 'posts' | 'comments' | 'reports' | 'portfolio';

export function ModerationQueueScreen({ onBack }: ModerationQueueScreenProps) {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<StaffTab>('posts');
  const [skpiStudentId, setSkpiStudentId] = useState<number | null>(null);

  const { data: summary } = useQuery<ModerationSummaryResponse>({
    queryKey: [...SOCIAL_QUERY_KEYS.MODERATION, 'summary'],
    queryFn: async () => {
      const res = await apiClient.get<ModerationSummaryResponse>('/moderation/summary');
      return res.data;
    },
    staleTime: 15 * 1000,
  });

  const tabs: {
    key: StaffTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }[] = [
    {
      key: 'posts',
      label: 'Post',
      count: summary?.post_menunggu ?? 0,
      icon: (
        <MessageSquare
          size={15}
          color={activeTab === 'posts' ? colors.primary : colors.onSurfaceVariant}
        />
      ),
    },
    {
      key: 'comments',
      label: 'Komentar',
      count: summary?.comment_menunggu ?? 0,
      icon: (
        <MessageCircleWarning
          size={15}
          color={activeTab === 'comments' ? colors.primary : colors.onSurfaceVariant}
        />
      ),
    },
    {
      key: 'reports',
      label: 'Laporan',
      count: summary?.laporan_baru ?? 0,
      icon: (
        <ShieldAlert
          size={15}
          color={activeTab === 'reports' ? colors.dangerText : colors.onSurfaceVariant}
        />
      ),
    },
    {
      key: 'portfolio',
      label: 'SKPI',
      count: summary?.portofolio_menunggu ?? 0,
      icon: (
        <FileCheck
          size={15}
          color={activeTab === 'portfolio' ? colors.primary : colors.onSurfaceVariant}
        />
      ),
    },
  ];

  return (
    <View style={[styles.container, { paddingBottom: insets.bottom }]}>
      <View style={[styles.headerBar, { paddingTop: Math.max(insets.top, 12) }]}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} accessibilityLabel="Kembali">
          <ArrowLeft size={22} color={colors.onSurface} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Panel Moderasi & SKPI Staf</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={styles.tabBarWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabBar}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tabItem, active && styles.tabItemActive]}
                onPress={() => setActiveTab(tab.key)}
              >
                {tab.icon}
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
                {tab.count > 0 && (
                  <View style={styles.countBadge}>
                    <Text style={styles.countText}>{tab.count}</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {activeTab === 'posts' && <PostsModerationTab />}
      {activeTab === 'comments' && <CommentsModerationTab />}
      {activeTab === 'reports' && <ReportsModerationTab />}
      {activeTab === 'portfolio' && (
        <SkpiReviewTab onOpenStudentSkpiPdf={(uid) => setSkpiStudentId(uid)} />
      )}

      <SkpiTranscriptSheet
        visible={Boolean(skpiStudentId)}
        targetUserId={skpiStudentId}
        onClose={() => setSkpiStudentId(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceCanvas,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.onSurface,
  },
  tabBarWrap: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 10,
    gap: 4,
  },
  tabItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: colors.primary,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  tabTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  countBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: colors.recruitingCoralText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
});
