// apps/mobile/src/components/admin/sections/userFeedback/UserFeedbackView.tsx
// Admin view for managing user feedback submissions

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { clinicalDateOr } from '@firstline/shared/i18n';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  ScrollView,
  Alert,
} from 'react-native';
import {
  Search,
  Paperclip,
  MessageSquare,
  MessageCircle,
  Smartphone,
  Monitor,
  FileText,
} from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../../utils/theme';
import { TABLES } from '../../../../db';
import { getApiUrl } from '../../../../config';
import { TokenStorage } from '../../../../services/TokenStorage';
import { usePowerSync, usePowerSyncQuery } from '../../../../hooks/powersync';
import { MediaThumbnail } from '../../../ui/MediaThumbnail';
import { Button } from '../../../ui/Button';
import { FullScreenMediaViewer, type ViewerMediaItem } from '../../../ui/FullScreenMediaViewer';
import { BottomSheet } from '../../../BottomSheet';
import { errorForLog } from '../../../../utils/logSafe';
import { useAuth } from '../../../../contexts/AuthContext';
import { useNavigation, CommonActions } from '@react-navigation/native';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CHAT_NOT_HERE,
  feedbackAttachmentKind,
  feedbackAttachmentUrlPath,
  feedbackCategoryLabel,
  feedbackChatAction,
  feedbackFilterParams,
  feedbackListPath,
  feedbackViewerItem,
  signedUrlFromAnswer,
} from '../../../../utils/admin/userFeedback';
import { useAttachmentPreviews } from './useAttachmentPreviews';
import { useCloseSheetThen } from './useCloseSheetThen';

interface SyncDiagnostics {
  tableCounts: Record<string, number>;
  isConnected: boolean;
  connectionTimedOut: boolean;
  lastSyncTime: string | null;
  pendingChanges: number;
  errors: string[];
  serverUrl: string;
  devicePlatform: string;
}

interface FeedbackItem {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  category: string;
  title: string;
  description: string;
  attachments: Array<{
    filePath: string;
    fileName: string;
    fileSize: number;
    contentType: string;
  }>;
  appSections: string[];
  platform: 'mobile' | 'web' | 'both' | null;
  mobilePlatform: 'ios' | 'android' | null;
  status: string;
  adminNotes: string | null;
  threadId: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  syncDiagnostics: SyncDiagnostics | null;
  appVersion: string | null;
  createdAt: string;
  updatedAt: string;
}

interface DbFeedbackRow {
  id: string;
  user_id: string;
  category: string;
  title: string;
  description: string;
  attachments: string | null;
  app_sections: string | null;
  sync_diagnostics: string | null;
  app_version: string | null;
  platform: 'mobile' | 'web' | 'both' | null;
  mobile_platform: 'ios' | 'android' | null;
  status: string;
  admin_notes: string | null;
  thread_id: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface DbUserRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
}

const APP_SECTION_LABELS: Record<string, string> = {
  'patient_chart.patient_info': 'Patient Info',
  'patient_chart.media_gallery': 'Media Gallery',
  'patient_chart.telegram_thread': 'Telegram Thread',
  'patient_chart.video_calling': 'Video Calling',
  'patient_chart.medications': 'Medications',
  'patient_chart.notes': 'Clinical Notes',
  'patient_chart.rx_orders': 'Rx Orders',
  'patient_dashboard.filtering': 'Dashboard Filtering',
  'patient_dashboard.priority_status': 'Priority / Status / Specialty',
  user_profile: 'User Profile',
  user_settings: 'User Settings',
  staff_messaging: 'Staff Messaging',
  admin_dashboard: 'Admin Dashboard',
  notifications: 'Notifications',
  login_auth: 'Login & Auth',
  general: 'General',
  other_section: 'Other',
};

const STATUS_OPTIONS = ['open', 'in_review', 'resolved', 'closed'] as const;

const getStatusColors = (colors: ReturnType<typeof useThemeColors>) => ({
  open: { bg: colors.info + '20', text: colors.info },
  in_review: { bg: colors.warning + '20', text: colors.warningDark },
  resolved: { bg: colors.success + '20', text: colors.successDark },
  closed: { bg: colors.backgroundTertiary, text: colors.textSecondary },
} as Record<string, { bg: string; text: string }>);

function parseJsonArray<T>(value: unknown): T[] {
  if (!value) return [];
  if (Array.isArray(value)) return value as T[];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export default function UserFeedbackView() {
  const colors = useThemeColors();
  const STATUS_COLORS = getStatusColors(colors);
  const { isInitialized } = usePowerSync();
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<FeedbackItem | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [adminNotes, setAdminNotes] = useState('');
  const [newStatus, setNewStatus] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [isCreatingThread, setIsCreatingThread] = useState(false);
  const [hasTriedFallback, setHasTriedFallback] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState<number | null>(null);
  const [reopenDetailAfterViewer, setReopenDetailAfterViewer] = useState(false);
  // A PDF or other file open in the full-screen viewer, from its signed address.
  const [fileViewerItem, setFileViewerItem] = useState<ViewerMediaItem | null>(null);
  const [openingFilePath, setOpeningFilePath] = useState<string | null>(null);
  const navigation = useNavigation();

  // One statement for every filter: a null parameter means "all" (utils/admin/userFeedback.ts).
  const feedbackQuery = usePowerSyncQuery<DbFeedbackRow>(
    `SELECT * FROM ${TABLES.USER_FEEDBACK} WHERE (? IS NULL OR status = ?) AND (? IS NULL OR category = ?) ORDER BY created_at DESC LIMIT 100`,
    feedbackFilterParams(statusFilter, categoryFilter),
    { enabled: isInitialized, retry: 2 },
  );

  // The chats this admin is in: Messages lists only those, so a feedback's chat opens there
  // only when it is one of them.
  const { user } = useAuth();
  const myThreadsQuery = usePowerSyncQuery<{ thread_id: string }>(
    `SELECT thread_id FROM ${TABLES.INTERNAL_MESSAGE_THREAD_PARTICIPANTS} WHERE user_id = ? AND left_at IS NULL`,
    user?.id ? [user.id] : [],
    { enabled: isInitialized && !!user?.id },
  );
  const myThreadIds = useMemo(
    () => new Set((myThreadsQuery.data ?? []).map(r => r.thread_id)),
    [myThreadsQuery.data],
  );

  const feedbackUserIds = useMemo(
    () => Array.from(new Set((feedbackQuery.data || []).map(row => row.user_id).filter(Boolean))),
    [feedbackQuery.data],
  );

  const usersSql = feedbackUserIds.length
    ? `SELECT id, first_name, last_name, email FROM ${TABLES.USERS} WHERE id IN (${feedbackUserIds.map(() => '?').join(',')})`
    : `SELECT id, first_name, last_name, email FROM ${TABLES.USERS} WHERE 0`;

  const usersQuery = usePowerSyncQuery<DbUserRow>(
    usersSql,
    feedbackUserIds,
    { enabled: isInitialized, retry: 2 },
  );

  const localFeedback = useMemo<FeedbackItem[]>(() => {
    const usersById = new Map((usersQuery.data || []).map(u => [u.id, u]));
    return (feedbackQuery.data || []).map((row): FeedbackItem => {
      const user = usersById.get(row.user_id);
      const firstName = user?.first_name || '';
      const lastName = user?.last_name || '';
      const userName = `${firstName} ${lastName}`.trim();

      return {
        id: row.id,
        userId: row.user_id,
        userName,
        userEmail: user?.email || '',
        category: row.category,
        title: row.title,
        description: row.description,
        attachments: parseJsonArray<FeedbackItem['attachments'][number]>(row.attachments),
        appSections: parseJsonArray<string>(row.app_sections),
        syncDiagnostics: row.sync_diagnostics ? (() => { try { return JSON.parse(row.sync_diagnostics) as SyncDiagnostics; } catch { return null; } })() : null,
        appVersion: row.app_version,
        platform: row.platform,
        mobilePlatform: row.mobile_platform,
        status: row.status,
        adminNotes: row.admin_notes,
        threadId: row.thread_id,
        reviewedBy: row.reviewed_by,
        reviewedAt: row.reviewed_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });
  }, [feedbackQuery.data, usersQuery.data]);

  const fetchFeedbackFromApi = useCallback(async () => {
    try {
      const token = await TokenStorage.getAuthToken();
      if (!token) return;

      const url = getApiUrl(feedbackListPath(statusFilter, categoryFilter));

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        const data = await res.json();
        const normalized: FeedbackItem[] = (data.feedback || []).map((item: any) => ({
          ...item,
          attachments: parseJsonArray<FeedbackItem['attachments'][number]>(
            item.attachments,
          ),
          appSections: parseJsonArray<string>(
            item.appSections ?? item.app_sections,
          ),
          syncDiagnostics: item.syncDiagnostics ?? item.sync_diagnostics ?? null,
          appVersion: item.appVersion ?? item.app_version ?? null,
        }));
        setFeedback(normalized);
      } else {
        // Nothing to show for these filters: never leave the previous filter's list up.
        setFeedback([]);
      }
    } catch (err) {
      console.error('[UserFeedbackView] API fallback fetch error:', errorForLog(err));
      setFeedback([]);
    }
  }, [statusFilter, categoryFilter]);

  useEffect(() => {
    setHasTriedFallback(false);
  }, [statusFilter, categoryFilter]);

  useEffect(() => {
    if (!isInitialized) {
      if (!hasTriedFallback) {
        setIsLoading(true);
        fetchFeedbackFromApi().finally(() => {
          setHasTriedFallback(true);
          setIsLoading(false);
        });
      } else {
        setIsLoading(false);
      }
      return;
    }

    if (feedbackQuery.isLoading || usersQuery.isLoading) {
      setIsLoading(true);
      return;
    }

    if (localFeedback.length > 0) {
      setFeedback(localFeedback);
      setIsLoading(false);
      return;
    }

    if (!hasTriedFallback) {
      setIsLoading(true);
      fetchFeedbackFromApi().finally(() => {
        setHasTriedFallback(true);
        setIsLoading(false);
      });
      return;
    }

    setIsLoading(false);
  }, [
    isInitialized,
    feedbackQuery.isLoading,
    usersQuery.isLoading,
    localFeedback,
    hasTriedFallback,
    fetchFeedbackFromApi,
  ]);

  // Close the review sheet, then open a viewer or go to Messages (useCloseSheetThen.ts).
  const closeDetailSheet = useCallback(() => setShowDetailModal(false), []);
  const { closeSheetThen, handledSheetClosed, isClosingOnPurpose } =
    useCloseSheetThen(closeDetailSheet);

  // Attachment previews through the local media cache. Kept while a picture is open in the
  // viewer too: the review sheet is closed then, and clearing the previews emptied the viewer.
  const { previews: attachmentPreviews, isLoading: isLoadingAttachments } = useAttachmentPreviews(
    selectedItem?.id,
    selectedItem?.attachments,
    showDetailModal || selectedImageIndex !== null || isClosingOnPurpose(),
  );

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([feedbackQuery.refetch(), usersQuery.refetch()]);
    if ((feedbackQuery.data || []).length === 0) {
      await fetchFeedbackFromApi();
    }
    setIsRefreshing(false);
  };

  const handleOpenDetail = (item: FeedbackItem) => {
    setSelectedItem(item);
    setAdminNotes(item.adminNotes || '');
    setNewStatus(item.status);
    setSelectedImageIndex(null);
    setReopenDetailAfterViewer(false);
    setShowDetailModal(true);
  };

  const handleUpdate = async () => {
    if (!selectedItem) return;
    setIsUpdating(true);

    try {
      const token = await TokenStorage.getAuthToken();
      if (!token) return;

      const res = await fetch(getApiUrl(`/feedback/${selectedItem.id}`), {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          status: newStatus,
          adminNotes: adminNotes || null,
        }),
      });

      if (res.ok) {
        Alert.alert('Success', 'Feedback updated successfully');
        setFeedback(prev =>
          prev.map(item =>
            item.id === selectedItem.id
              ? { ...item, status: newStatus, adminNotes: adminNotes || null }
              : item,
          ),
        );
        setShowDetailModal(false);
        setSelectedImageIndex(null);
        setReopenDetailAfterViewer(false);
        await feedbackQuery.refetch();
      } else {
        const data = await res.json();
        Alert.alert('Error', data.error || 'Failed to update');
      }
    } catch (err) {
      console.error('[UserFeedbackView] Update error:', errorForLog(err));
      Alert.alert('Error', 'Failed to update feedback');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCreateThread = async () => {
    if (!selectedItem || isCreatingThread) return;
    setIsCreatingThread(true);

    try {
      const token = await TokenStorage.getAuthToken();
      if (!token) return;

      const res = await fetch(
        getApiUrl(`/feedback/${selectedItem.id}/create-thread`),
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        },
      );

      if (res.ok) {
        const data = await res.json();
        Alert.alert('Success', 'Chat thread created');
        setSelectedItem({ ...selectedItem, threadId: data.threadId });
        setFeedback(prev =>
          prev.map(item =>
            item.id === selectedItem.id
              ? { ...item, threadId: data.threadId }
              : item,
          ),
        );
        await feedbackQuery.refetch();
      } else {
        const data = await res.json();
        Alert.alert('Error', data.error || 'Failed to create thread');
      }
    } catch (err) {
      console.error('[UserFeedbackView] Create thread error:', errorForLog(err));
      Alert.alert('Error', 'Failed to create chat thread');
    } finally {
      setIsCreatingThread(false);
    }
  };

  // The web's "View Chat": the feedback's chat in Messages, when this admin is in it.
  const handleOpenChat = () => {
    const threadId = selectedItem?.threadId;
    const action = feedbackChatAction(threadId, myThreadIds);
    if (action === 'start' || !threadId) return;
    if (action === 'not-here') {
      Alert.alert('Follow-up chat', FEEDBACK_CHAT_NOT_HERE);
      return;
    }
    setSelectedImageIndex(null);
    setReopenDetailAfterViewer(false);
    closeSheetThen(() =>
      navigation.dispatch(CommonActions.navigate({ name: 'Messages', params: { openThreadId: threadId } })),
    );
  };

  // A PDF or other file: sign it for an hour (the route the web's viewer uses) and open it in
  // the full-screen viewer, which shows PDFs and offers to open other files outside the app.
  const signAttachment = async (feedbackId: string, filePath: string): Promise<string | null> => {
    const token = await TokenStorage.getAuthToken();
    if (!token) return null;
    const res = await fetch(getApiUrl(feedbackAttachmentUrlPath(feedbackId, filePath)), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    return signedUrlFromAnswer(await res.json());
  };

  const handleOpenFile = async (att: FeedbackItem['attachments'][number]) => {
    if (!selectedItem || openingFilePath) return;
    setOpeningFilePath(att.filePath);
    try {
      const url = await signAttachment(selectedItem.id, att.filePath);
      if (!url) {
        Alert.alert("Couldn't open the file", 'Check the connection and try again.');
        return;
      }
      setReopenDetailAfterViewer(true);
      const item = feedbackViewerItem(att, url);
      closeSheetThen(() => setFileViewerItem(item));
    } catch (err) {
      console.error('[UserFeedbackView] Open attachment error:', errorForLog(err));
      Alert.alert("Couldn't open the file", 'Check the connection and try again.');
    } finally {
      setOpeningFilePath(null);
    }
  };

  const formatDate = (dateStr: string) =>
    clinicalDateOr(new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }), new Date(dateStr));

  const filteredFeedback = searchTerm.trim()
    ? feedback.filter(
        item =>
          item.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
          item.userName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          item.userEmail?.toLowerCase().includes(searchTerm.toLowerCase()),
      )
    : feedback;

  const renderItem = ({ item }: { item: FeedbackItem }) => {
    const statusStyle = STATUS_COLORS[item.status] || STATUS_COLORS.open;
    return (
      <TouchableOpacity
        style={[
          styles.feedbackItem,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
        onPress={() => handleOpenDetail(item)}
        activeOpacity={0.7}
      >
        <View style={styles.itemHeader}>
          <View
            style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}
          >
            <Text style={[styles.statusText, { color: statusStyle.text }]}>
              {item.status.replace('_', ' ')}
            </Text>
          </View>
          <Text
            style={[styles.categoryText, { color: colors.textSecondary }]}
          >
            {feedbackCategoryLabel(item.category)}
          </Text>
          {item.platform && (
            <View style={styles.platformBadge}>
              {(item.platform === 'mobile' || item.platform === 'both') && (
                <Smartphone size={11} color={colors.textSecondary} />
              )}
              {(item.platform === 'web' || item.platform === 'both') && (
                <Monitor size={11} color={colors.textSecondary} />
              )}
              {item.mobilePlatform && (
                <Text
                  style={[
                    styles.categoryText,
                    { color: colors.textSecondary },
                  ]}
                >
                  {item.mobilePlatform === 'ios' ? 'iOS' : 'Android'}
                </Text>
              )}
            </View>
          )}
          {item.attachments?.length > 0 && (
            <Paperclip size={12} color={colors.textSecondary} />
          )}
          {item.threadId && (
            <MessageCircle size={12} color={colors.info} />
          )}
        </View>

        <Text
          style={[styles.itemTitle, { color: colors.text }]}
          numberOfLines={1}
        >
          {item.title}
        </Text>

        {item.appSections?.length > 0 && (
          <View style={styles.appSectionsRow}>
            {item.appSections.slice(0, 3).map(s => (
              <View
                key={s}
                style={[
                  styles.appSectionChip,
                  { backgroundColor: colors.backgroundSecondary },
                ]}
              >
                <Text
                  style={[
                    styles.appSectionChipText,
                    { color: colors.textSecondary },
                  ]}
                >
                  {APP_SECTION_LABELS[s] || s.split('.').pop()}
                </Text>
              </View>
            ))}
            {item.appSections.length > 3 && (
              <Text
                style={[styles.dateText, { color: colors.textSecondary }]}
              >
                +{item.appSections.length - 3}
              </Text>
            )}
          </View>
        )}

        <Text
          style={[styles.itemDescription, { color: colors.textSecondary }]}
          numberOfLines={2}
        >
          {item.description}
        </Text>

        <View style={styles.itemFooter}>
          <Text style={[styles.userText, { color: colors.textSecondary }]}>
            {item.userName || item.userEmail}
          </Text>
          <View style={styles.footerRight}>
            {item.appVersion && (
              <Text style={[styles.dateText, { color: colors.textSecondary }]}>
                v{item.appVersion}
              </Text>
            )}
            <Text style={[styles.dateText, { color: colors.textSecondary }]}>
              {formatDate(item.createdAt)}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderDetailModal = () => {
    if (!selectedItem) return null;
    const statusStyle =
      STATUS_COLORS[selectedItem.status] || STATUS_COLORS.open;
    const imageAttachments = (selectedItem.attachments || []).filter(
      att => feedbackAttachmentKind(att) === 'image',
    );
    const imageViewerItems: ViewerMediaItem[] = imageAttachments
      .map(att => feedbackViewerItem(att, attachmentPreviews[att.filePath] || ''))
      .filter(item => !!item.uri);

    const handleCloseDetail = () => {
      if (handledSheetClosed()) {
        // Closed on purpose to open a viewer or go to Messages: leave the viewer alone.
        setShowDetailModal(false);
        return;
      }
      setSelectedImageIndex(null);
      setReopenDetailAfterViewer(false);
      setShowDetailModal(false);
    };

    return (
      <>
        <BottomSheet
          hideTabBarWhileOpen
          visible={showDetailModal}
          onClose={handleCloseDetail}
          title="Review Feedback"
          snapPoint={90}
          showHandle={true}
          showCloseButton={true}
        >
              {/* User info */}
              <Text
                style={[styles.detailLabel, { color: colors.textSecondary }]}
              >
                Submitted by
              </Text>
              <Text style={[styles.detailValue, { color: colors.text }]}>
                {selectedItem.userName || 'Unknown'} ({selectedItem.userEmail})
              </Text>

              {/* Current status + category */}
              <View style={styles.detailRow}>
                <View
                  style={[
                    styles.statusBadge,
                    { backgroundColor: statusStyle.bg },
                  ]}
                >
                  <Text
                    style={[styles.statusText, { color: statusStyle.text }]}
                  >
                    {selectedItem.status.replace('_', ' ')}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.categoryText,
                    { color: colors.textSecondary },
                  ]}
                >
                  {feedbackCategoryLabel(selectedItem.category)}
                </Text>
              </View>

              {/* Platform */}
              {selectedItem.platform && (
                <View style={styles.platformDetailRow}>
                  <Text
                    style={[
                      styles.detailLabel,
                      { color: colors.textSecondary, marginTop: 0, marginBottom: 0 },
                    ]}
                  >
                    Platform
                  </Text>
                  <View
                    style={[
                      styles.platformDetailBadge,
                      { backgroundColor: colors.backgroundSecondary },
                    ]}
                  >
                    {(selectedItem.platform === 'mobile' || selectedItem.platform === 'both') && (
                      <Smartphone size={13} color={colors.textSecondary} />
                    )}
                    {(selectedItem.platform === 'web' || selectedItem.platform === 'both') && (
                      <Monitor size={13} color={colors.textSecondary} />
                    )}
                    <Text style={[styles.platformDetailText, { color: colors.textSecondary }]}>
                      {selectedItem.platform === 'both'
                        ? 'Mobile & Web'
                        : selectedItem.platform === 'mobile'
                          ? 'Mobile'
                          : 'Web'}
                      {selectedItem.mobilePlatform
                        ? ` (${selectedItem.mobilePlatform === 'ios' ? 'iOS' : 'Android'})`
                        : ''}
                    </Text>
                  </View>
                </View>
              )}

              {/* App Version */}
              {selectedItem.appVersion && (
                <View style={styles.platformDetailRow}>
                  <Text
                    style={[
                      styles.detailLabel,
                      { color: colors.textSecondary, marginTop: 0, marginBottom: 0 },
                    ]}
                  >
                    App Version
                  </Text>
                  <Text style={[styles.detailValue, { color: colors.text }]}>
                    v{selectedItem.appVersion}
                  </Text>
                </View>
              )}

              {/* Title */}
              <Text
                style={[styles.detailLabel, { color: colors.textSecondary }]}
              >
                Title
              </Text>
              <Text style={[styles.detailTitle, { color: colors.text }]}>
                {selectedItem.title}
              </Text>

              {/* Description */}
              <Text
                style={[styles.detailLabel, { color: colors.textSecondary }]}
              >
                Description
              </Text>
              <Text style={[styles.detailDescription, { color: colors.text }]}>
                {selectedItem.description}
              </Text>

              {/* App Sections */}
              {selectedItem.appSections?.length > 0 && (
                <View style={styles.appSectionsDetail}>
                  <Text
                    style={[
                      styles.detailLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    App Sections
                  </Text>
                  <View style={styles.appSectionsRow}>
                    {selectedItem.appSections.map(s => (
                      <View
                        key={s}
                        style={[
                          styles.appSectionChip,
                          { backgroundColor: colors.backgroundSecondary },
                        ]}
                      >
                        <Text
                          style={[
                            styles.appSectionChipText,
                            { color: colors.textSecondary },
                          ]}
                        >
                          {APP_SECTION_LABELS[s] || s}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Sync Diagnostics */}
              {selectedItem.syncDiagnostics && (
                <View style={[styles.syncDiagnosticsSection, { borderColor: colors.warning + '40' }]}>
                  <Text style={[styles.detailLabel, { color: colors.warning, marginTop: 0 }]}>
                    Sync Diagnostics
                  </Text>
                  <View style={styles.syncDiagGrid}>
                    <View style={styles.syncDiagRow}>
                      <Text style={[styles.syncDiagLabel, { color: colors.textSecondary }]}>Connected</Text>
                      <Text style={[styles.syncDiagValue, { color: selectedItem.syncDiagnostics.isConnected ? colors.success : colors.error }]}>
                        {selectedItem.syncDiagnostics.isConnected ? 'Yes' : 'No'}
                      </Text>
                    </View>
                    <View style={styles.syncDiagRow}>
                      <Text style={[styles.syncDiagLabel, { color: colors.textSecondary }]}>Timed Out</Text>
                      <Text style={[styles.syncDiagValue, { color: selectedItem.syncDiagnostics.connectionTimedOut ? colors.error : colors.text }]}>
                        {selectedItem.syncDiagnostics.connectionTimedOut ? 'Yes' : 'No'}
                      </Text>
                    </View>
                    <View style={styles.syncDiagRow}>
                      <Text style={[styles.syncDiagLabel, { color: colors.textSecondary }]}>Last Sync</Text>
                      <Text style={[styles.syncDiagValue, { color: colors.text }]}>
                        {selectedItem.syncDiagnostics.lastSyncTime
                          ? clinicalDateOr(new Date(selectedItem.syncDiagnostics.lastSyncTime).toLocaleString(), new Date(selectedItem.syncDiagnostics.lastSyncTime), 'dateTime')
                          : 'Never'}
                      </Text>
                    </View>
                    <View style={styles.syncDiagRow}>
                      <Text style={[styles.syncDiagLabel, { color: colors.textSecondary }]}>Pending Changes</Text>
                      <Text style={[styles.syncDiagValue, { color: colors.text }]}>
                        {selectedItem.syncDiagnostics.pendingChanges}
                      </Text>
                    </View>
                    <View style={styles.syncDiagRow}>
                      <Text style={[styles.syncDiagLabel, { color: colors.textSecondary }]}>Platform</Text>
                      <Text style={[styles.syncDiagValue, { color: colors.text }]}>
                        {selectedItem.syncDiagnostics.devicePlatform}
                      </Text>
                    </View>
                    <View style={styles.syncDiagRow}>
                      <Text style={[styles.syncDiagLabel, { color: colors.textSecondary }]}>Server</Text>
                      <Text style={[styles.syncDiagValue, { color: colors.text }]} numberOfLines={1}>
                        {selectedItem.syncDiagnostics.serverUrl || 'unknown'}
                      </Text>
                    </View>
                  </View>

                  {/* Table counts */}
                  {Object.keys(selectedItem.syncDiagnostics.tableCounts).length > 0 && (
                    <>
                      <Text style={[styles.syncDiagSubheading, { color: colors.textSecondary }]}>
                        Table Counts
                      </Text>
                      {Object.entries(selectedItem.syncDiagnostics.tableCounts).map(([table, count]) => (
                        <View key={table} style={styles.syncDiagRow}>
                          <Text style={[styles.syncDiagLabel, { color: colors.textSecondary }]}>{table}</Text>
                          <Text style={[styles.syncDiagValue, { color: colors.text }]}>{count}</Text>
                        </View>
                      ))}
                    </>
                  )}

                  {/* Errors */}
                  {selectedItem.syncDiagnostics.errors?.length > 0 && (
                    <>
                      <Text style={[styles.syncDiagSubheading, { color: colors.error }]}>
                        Errors
                      </Text>
                      {selectedItem.syncDiagnostics.errors.map((err, i) => (
                        <Text key={i} style={[styles.syncDiagError, { color: colors.error }]} numberOfLines={2}>
                          {err}
                        </Text>
                      ))}
                    </>
                  )}
                </View>
              )}

              {/* Attachments */}
              {selectedItem.attachments?.length > 0 && (
                <View style={styles.attachmentsSection}>
                  <Text
                    style={[
                      styles.detailLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Attachments ({selectedItem.attachments.length})
                  </Text>
                  <View style={styles.attachmentGrid}>
                    {selectedItem.attachments.map((att, idx) => {
                      const isImage = att.contentType?.startsWith('image/');
                      const previewUri = attachmentPreviews[att.filePath];

                      return (
                        <View
                          key={`${att.filePath}-${idx}`}
                          style={[
                            styles.attachmentCard,
                            { borderColor: colors.border, backgroundColor: colors.background },
                          ]}
                        >
                          {isImage ? (
                            <View style={styles.attachmentThumbnailWrap}>
                              <TouchableOpacity
                                activeOpacity={0.85}
                                onPress={() => {
                                  const imageIndex = imageAttachments.findIndex(
                                    image => image.filePath === att.filePath,
                                  );
                                  if (imageIndex >= 0 && previewUri) {
                                    setReopenDetailAfterViewer(true);
                                    closeSheetThen(() => setSelectedImageIndex(imageIndex));
                                  }
                                }}
                                disabled={!previewUri}
                                accessibilityRole="button"
                                accessibilityLabel={`View ${att.fileName}`}
                              >
                                <MediaThumbnail
                                  uri={previewUri || ''}
                                  type="image"
                                  style={styles.attachmentThumbnail}
                                />
                              </TouchableOpacity>
                              {!previewUri && isLoadingAttachments && (
                                <View style={styles.attachmentLoadingOverlay}>
                                  <ActivityIndicator size="small" color={colors.primary} />
                                </View>
                              )}
                            </View>
                          ) : (
                            <TouchableOpacity
                              style={[
                                styles.attachmentFilePlaceholder,
                                { backgroundColor: colors.backgroundSecondary },
                              ]}
                              onPress={() => void handleOpenFile(att)}
                              disabled={!!openingFilePath}
                              accessibilityRole="button"
                              accessibilityLabel={`Open ${att.fileName}`}
                            >
                              {openingFilePath === att.filePath ? (
                                <ActivityIndicator size="small" color={colors.primary} />
                              ) : (
                                <FileText size={20} color={colors.textSecondary} />
                              )}
                            </TouchableOpacity>
                          )}
                          <Text
                            style={[
                              styles.attachmentName,
                              { color: colors.text },
                            ]}
                            numberOfLines={1}
                          >
                            {att.fileName}
                          </Text>
                          <Text
                            style={[
                              styles.attachmentSize,
                              { color: colors.textSecondary },
                            ]}
                          >
                            {(att.fileSize / 1024).toFixed(0)} KB
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Follow-up Chat */}
              <View
                style={[
                  styles.chatThreadSection,
                  { borderColor: colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.detailLabel,
                    { color: colors.textSecondary, marginTop: 0 },
                  ]}
                >
                  Follow-up Chat
                </Text>
                {selectedItem.threadId ? (
                  <View style={styles.chatThreadOpen}>
                    <View style={styles.chatThreadRow}>
                      <MessageCircle size={16} color={colors.primary} />
                      <Text
                        style={[styles.chatThreadText, { color: colors.text }]}
                      >
                        Chat thread active. Will be archived when resolved.
                      </Text>
                    </View>
                    <Button
                      variant="outline"
                      size="sm"
                      onPress={handleOpenChat}
                      accessibilityHint="Opens the chat in Messages"
                    >
                      Open Chat
                    </Button>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={[
                      styles.chatThreadButton,
                      { borderColor: colors.primary },
                    ]}
                    onPress={handleCreateThread}
                    disabled={isCreatingThread}
                  >
                    {isCreatingThread ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <>
                        <MessageCircle size={16} color={colors.primary} />
                        <Text
                          style={[
                            styles.chatThreadButtonText,
                            { color: colors.primary },
                          ]}
                        >
                          Start Chat with User
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}
              </View>

              {/* Date */}
              <Text
                style={[styles.detailLabel, { color: colors.textSecondary }]}
              >
                Submitted
              </Text>
              <Text style={[styles.detailValue, { color: colors.text }]}>
                {formatDate(selectedItem.createdAt)}
              </Text>

              {/* Status update */}
              <Text
                style={[
                  styles.detailLabel,
                  { color: colors.textSecondary, marginTop: spacing.lg },
                ]}
              >
                Update Status
              </Text>
              <View style={styles.statusPicker}>
                {STATUS_OPTIONS.map(s => {
                  const sc = STATUS_COLORS[s];
                  const isSelected = newStatus === s;
                  return (
                    <TouchableOpacity
                      key={s}
                      style={[
                        styles.statusChip,
                        {
                          backgroundColor: isSelected ? sc.bg : 'transparent',
                          borderColor: sc.bg,
                        },
                      ]}
                      onPress={() => setNewStatus(s)}
                    >
                      <Text
                        style={[
                          styles.statusChipText,
                          {
                            color: isSelected
                              ? sc.text
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        {s.replace('_', ' ')}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Admin notes */}
              <Text
                style={[styles.detailLabel, { color: colors.textSecondary }]}
              >
                Admin Notes
              </Text>
              <TextInput
                style={[
                  styles.notesInput,
                  {
                    color: colors.text,
                    backgroundColor: colors.background,
                    borderColor: colors.border,
                  },
                ]}
                value={adminNotes}
                onChangeText={setAdminNotes}
                placeholder="Add notes for the user..."
                placeholderTextColor={colors.placeholder}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
              />

              {/* Save button */}
              <View
                style={[styles.modalFooter, { borderTopColor: colors.border }]}
              >
                <TouchableOpacity
                  style={[
                    styles.updateButton,
                    { backgroundColor: colors.primary },
                  ]}
                  onPress={handleUpdate}
                  disabled={isUpdating}
                >
                  {isUpdating ? (
                    <ActivityIndicator size="small" color={colors.primaryForeground} />
                  ) : (
                    <Text style={[styles.updateButtonText, { color: colors.textInverse }]}>Save Changes</Text>
                  )}
                </TouchableOpacity>
              </View>
        </BottomSheet>

        {selectedImageIndex !== null && imageViewerItems.length > 0 && (
          <FullScreenMediaViewer
            visible={true}
            items={imageViewerItems}
            initialIndex={selectedImageIndex}
            onClose={() => {
              setSelectedImageIndex(null);
              if (reopenDetailAfterViewer) {
                setReopenDetailAfterViewer(false);
                setShowDetailModal(true);
              }
            }}
          />
        )}

        {fileViewerItem && (
          <FullScreenMediaViewer
            visible={true}
            items={[fileViewerItem]}
            onClose={() => {
              setFileViewerItem(null);
              if (reopenDetailAfterViewer) {
                setReopenDetailAfterViewer(false);
                setShowDetailModal(true);
              }
            }}
            // Signed addresses last an hour: a retry signs the file again.
            onRequestRefresh={item => signAttachment(selectedItem.id, item.id)}
          />
        )}
      </>
    );
  };

  if (isLoading) {
    return (
      <View style={styles.centeredContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Loading feedback...
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Search + filter */}
      <View style={styles.filterRow}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.background, borderColor: colors.border },
          ]}
        >
          <Search size={16} color={colors.textTertiary} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            value={searchTerm}
            onChangeText={setSearchTerm}
            placeholder="Search feedback..."
            placeholderTextColor={colors.placeholder}
          />
        </View>
      </View>

      {/* Status filter chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterChipsRow}
        contentContainerStyle={styles.filterChipsContent}
      >
        <TouchableOpacity
          style={[
            styles.filterChip,
            !statusFilter && {
              backgroundColor: colors.primary,
              borderColor: colors.primary,
            },
            statusFilter && { borderColor: colors.border },
          ]}
          onPress={() => setStatusFilter(null)}
        >
          <Text
            style={[
              styles.filterChipText,
              { color: !statusFilter ? colors.textInverse : colors.textSecondary },
            ]}
          >
            All ({feedback.length})
          </Text>
        </TouchableOpacity>
        {STATUS_OPTIONS.map(s => {
          const count = feedback.filter(f => f.status === s).length;
          const isActive = statusFilter === s;
          const sc = STATUS_COLORS[s];
          return (
            <TouchableOpacity
              key={s}
              style={[
                styles.filterChip,
                isActive && { backgroundColor: sc.bg, borderColor: sc.bg },
                !isActive && { borderColor: colors.border },
              ]}
              onPress={() => setStatusFilter(isActive ? null : s)}
            >
              <Text
                style={[
                  styles.filterChipText,
                  { color: isActive ? sc.text : colors.textSecondary },
                ]}
              >
                {s.replace('_', ' ')} ({count})
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Category filter chips (the web's category filter) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterChipsRow}
        contentContainerStyle={styles.filterChipsContent}
        accessibilityLabel="Category"
      >
        {[{ value: null as string | null, label: 'All categories' }, ...FEEDBACK_CATEGORIES].map(c => {
          const isActive = categoryFilter === c.value;
          return (
            <TouchableOpacity
              key={c.value ?? 'all'}
              style={[
                styles.filterChip,
                isActive
                  ? { backgroundColor: colors.primary, borderColor: colors.primary }
                  : { borderColor: colors.border },
              ]}
              onPress={() => setCategoryFilter(isActive || c.value === null ? null : c.value)}
              accessibilityRole="button"
              accessibilityLabel={`Category: ${c.label}`}
              accessibilityState={{ selected: isActive }}
            >
              <Text
                style={[
                  styles.filterChipText,
                  { color: isActive ? colors.textInverse : colors.textSecondary },
                ]}
              >
                {c.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* List */}
      <FlatList
        data={filteredFeedback}
        renderItem={renderItem}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
          />
        }
        ListEmptyComponent={
          <View style={styles.centeredContainer}>
            <MessageSquare size={48} color={colors.textTertiary} />
            <Text
              style={[styles.emptyText, { color: colors.textSecondary }]}
            >
              No feedback found
            </Text>
          </View>
        }
      />

      {/* Detail modal */}
      {renderDetailModal()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centeredContainer: {
    padding: spacing.xxxl,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  loadingText: {
    fontSize: typography.fontSize.base,
  },
  emptyText: {
    fontSize: typography.fontSize.base,
  },
  filterRow: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    height: 40,
    gap: spacing.xs,
  },
  searchInput: {
    flex: 1,
    fontSize: typography.fontSize.base,
    padding: 0,
  },
  filterChipsRow: {
    maxHeight: 44,
    marginBottom: spacing.sm,
  },
  filterChipsContent: {
    paddingHorizontal: spacing.md,
    gap: spacing.xs,
  },
  filterChip: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.pill,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
    textTransform: 'capitalize',
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  feedbackItem: {
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  statusBadge: {
    paddingVertical: 2,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.pill,
  },
  statusText: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.semibold,
    textTransform: 'capitalize',
  },
  categoryText: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.medium,
  },
  platformBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  itemTitle: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
    marginBottom: 2,
  },
  itemDescription: {
    fontSize: typography.fontSize.sm,
    lineHeight: typography.fontSize.sm * 1.4,
    marginBottom: spacing.sm,
  },
  itemFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  userText: {
    fontSize: typography.fontSize.xs,
  },
  dateText: {
    fontSize: typography.fontSize.xs,
  },
  appSectionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginBottom: spacing.xs,
  },
  appSectionChip: {
    paddingVertical: 2,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.sm,
  },
  appSectionChipText: {
    fontSize: typography.fontSize.xs,
  },
  appSectionsDetail: {
    marginTop: spacing.md,
  },
  // Detail content
  detailLabel: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.semibold,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.xs,
    marginTop: spacing.md,
  },
  detailValue: {
    fontSize: typography.fontSize.base,
    marginBottom: spacing.xs,
  },
  detailTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
    marginBottom: spacing.xs,
  },
  detailDescription: {
    fontSize: typography.fontSize.base,
    lineHeight: typography.fontSize.base * 1.5,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  platformDetailRow: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  platformDetailBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.pill,
  },
  platformDetailText: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.medium,
  },
  attachmentsSection: {
    marginTop: spacing.md,
  },
  attachmentGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  attachmentCard: {
    width: '48%',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.xs,
    gap: 4,
  },
  attachmentThumbnailWrap: {
    position: 'relative',
  },
  attachmentThumbnail: {
    borderRadius: borderRadius.sm,
  },
  attachmentLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.35)',
    borderRadius: borderRadius.sm,
  },
  attachmentFilePlaceholder: {
    height: 92,
    borderRadius: borderRadius.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  attachmentName: {
    fontSize: typography.fontSize.sm,
  },
  attachmentSize: {
    fontSize: typography.fontSize.xs,
  },
  statusPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  statusChip: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.pill,
    borderWidth: 1,
  },
  statusChipText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
    textTransform: 'capitalize',
  },
  chatThreadSection: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
  },
  chatThreadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  chatThreadOpen: {
    gap: spacing.xs,
  },
  chatThreadText: {
    fontSize: typography.fontSize.sm,
    flex: 1,
  },
  chatThreadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    marginTop: spacing.xs,
  },
  chatThreadButtonText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    fontSize: typography.fontSize.base,
    minHeight: 100,
    marginBottom: spacing.md,
  },
  modalFooter: {
    padding: spacing.md,
    borderTopWidth: 1,
  },
  updateButton: {
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
  },
  updateButtonText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  syncDiagnosticsSection: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
  },
  syncDiagGrid: {
    gap: spacing.xs,
  },
  syncDiagRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  syncDiagLabel: {
    fontSize: typography.fontSize.sm,
    flex: 1,
  },
  syncDiagValue: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
    textAlign: 'right',
    flexShrink: 1,
  },
  syncDiagSubheading: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.semibold,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  syncDiagError: {
    fontSize: typography.fontSize.sm,
    marginBottom: spacing.xs,
  },
});
