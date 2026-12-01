import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  StyleSheet,
} from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Lock, Trash2, X } from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { apiClient } from '../../api/client';
import { SOCIAL_QUERY_KEYS } from '../../utils/socialSync';
import {
  MAX_BOOKMARK_NOTE_LENGTH,
  validateBookmarkNote,
} from '../../utils/bookmarkHelpers';

export interface BookmarkNoteModalProps {
  visible: boolean;
  targetUserId: number | null;
  targetName: string;
  initialIsBookmarked: boolean;
  initialNote?: string | null;
  onClose: () => void;
  onChanged?: () => void;
}

export function BookmarkNoteModal({
  visible,
  targetUserId,
  targetName,
  initialIsBookmarked,
  initialNote,
  onClose,
  onChanged,
}: BookmarkNoteModalProps) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState(initialNote || '');

  useEffect(() => {
    if (visible) {
      setNote(initialNote || '');
    }
  }, [visible, initialNote]);

  const validation = validateBookmarkNote(note);

  const invalidateBookmarkRelated = async (uid: number) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.BOOKMARKS }),
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.SEARCH }),
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.RECOMMENDATIONS }),
      queryClient.invalidateQueries({ queryKey: SOCIAL_QUERY_KEYS.USER_PROFILE(uid) }),
    ]);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!targetUserId) throw new Error('Target tidak valid.');
      await apiClient.put(`/bookmarks/${targetUserId}`, {
        catatan: validation.cleaned,
      });
      return targetUserId;
    },
    onSuccess: async (uid) => {
      await invalidateBookmarkRelated(uid);
      onChanged?.();
      onClose();
    },
    onError: (err: any) => {
      Alert.alert('Gagal Menyimpan Bookmark', err?.message || 'Terjadi kesalahan.');
    },
  });

  const removeMutation = useMutation({
    mutationFn: async () => {
      if (!targetUserId) throw new Error('Target tidak valid.');
      await apiClient.delete(`/bookmarks/${targetUserId}`);
      return targetUserId;
    },
    onSuccess: async (uid) => {
      await invalidateBookmarkRelated(uid);
      onChanged?.();
      onClose();
    },
    onError: (err: any) => {
      Alert.alert('Gagal Menghapus Bookmark', err?.message || 'Terjadi kesalahan.');
    },
  });

  const isBusy = saveMutation.isPending || removeMutation.isPending;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Bookmark size={18} color={colors.primary} fill={colors.primary} />
              <Text style={styles.title} numberOfLines={1}>
                Simpan Profil: {targetName}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} disabled={isBusy} style={styles.closeBtn}>
              <X size={20} color={colors.onSurfaceVariant} />
            </TouchableOpacity>
          </View>

          <View style={styles.privacyBanner}>
            <Lock size={14} color={colors.secondary} />
            <Text style={styles.privacyText}>
              100% Privat — Pemilik profil tidak diberi tahu dan tidak menerima notifikasi.
            </Text>
          </View>

          <View style={styles.labelRow}>
            <Text style={styles.label}>Catatan Pribadi (Opsional)</Text>
            <Text style={styles.counter}>
              {note.trim().length}/{MAX_BOOKMARK_NOTE_LENGTH}
            </Text>
          </View>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Mis. Backend Go — kandidat lomba Gemastik 2026"
            placeholderTextColor="#94A3B8"
            multiline
            numberOfLines={3}
            maxLength={MAX_BOOKMARK_NOTE_LENGTH}
            style={styles.input}
          />

          <View style={styles.actions}>
            {initialIsBookmarked && (
              <TouchableOpacity
                onPress={() => removeMutation.mutate()}
                disabled={isBusy}
                style={styles.deleteBtn}
                accessibilityLabel="Hapus dari Profil Tersimpan"
              >
                <Trash2 size={15} color={colors.dangerText} />
                <Text style={styles.deleteText}>Hapus</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={() => validation.isValid && saveMutation.mutate()}
              disabled={isBusy || !validation.isValid}
              style={[styles.saveBtn, (isBusy || !validation.isValid) && styles.disabledBtn]}
            >
              {saveMutation.isPending ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.saveText}>
                  {initialIsBookmarked ? 'Perbarui Catatan' : 'Simpan Profil'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
    flex: 1,
  },
  closeBtn: {
    padding: 4,
  },
  privacyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderRadius: 10,
    padding: 9,
    marginBottom: 12,
  },
  privacyText: {
    fontSize: 11.5,
    color: colors.secondary,
    flex: 1,
    lineHeight: 16,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurface,
  },
  counter: {
    fontSize: 11,
    color: '#64748B',
  },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    padding: 10,
    minHeight: 76,
    textAlignVertical: 'top',
    fontSize: 13.5,
    color: colors.onSurface,
    backgroundColor: colors.surfaceCanvas,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: colors.dangerBg,
  },
  deleteText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.dangerText,
  },
  saveBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  disabledBtn: {
    opacity: 0.5,
  },
  saveText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
